import { jointTargets, jointTransition } from '../../src/lib/drawing-joint-bom.ts'
import { IndependentBomReviewService } from '../../src/lib/independent-bom/review.ts'
import { IndependentBomService } from '../../src/lib/independent-bom/service.ts'
import assert from 'node:assert/strict'
import { DrawingRevisionWorkAsyncRepository } from '../../src/lib/repositories/drawing-revision-work-async-repository.ts'
import { PdmWorkReviewAsyncRepository } from '../../src/lib/repositories/pdm-work-review-async-repository.ts'
import { validateDrawingChangeImpactForWork } from '../../src/lib/drawing-change-impact.ts'
import { buildReviewPackage, reviewDecisionBasisHash, sealFormalDrawingReview, verifyReviewPackageIntegrity } from '../../src/lib/pdm-review-package.ts'
import { planFormalReleaseParts, prepareFormalReleaseParts, publishFormalReleaseWorks, setFormalReleaseHandling, validateFormalReleaseWorks } from '../../src/lib/drawing-formal-release-work.ts'
import { beginDev087Approval, returnDev087WorkForCorrection } from '../../src/lib/pdm-work-review.ts'
import { readPartApprovedDrawingUsage } from '../../src/lib/part-approved-drawing-usage.ts'
import { RelationFormalAuthorityRepository } from '../../src/lib/repositories/relation-formal-authority-async-repository.ts'
import { WorkbenchEditLease } from '../../src/lib/workbench-edit-lease.ts'
import { legacyReturnTarget } from '../../src/lib/legacy-review-return.ts'
import { dev087RequestHash } from '../../src/lib/pdm-canonical-command.ts'

/** Runs only in the caller's disposable native PostgreSQL fixture. */
export async function checkFormalRelease(database, allocation, bundleInput, owner) {
  const { companyId, userId } = owner
  const rd = await allocation.createNumberingRecord({ ...bundleInput, coreName: 'Batch formalization fixture', drawingOnly: true })
  const { drawingId } = rd.drawingWork
  const drawings = new DrawingRevisionWorkAsyncRepository(database)
  const reviews = new PdmWorkReviewAsyncRepository(database)
  const formal = await database.transaction(async tx => {
    const work = await drawings.readWork(tx, companyId, rd.drawingWork.workId, true)
    await drawings.formalize(tx, { companyId, work })
    const source = await tx.queryOne("SELECT id, row_version FROM canonical_workbench_states WHERE company_id=:companyId AND canonical_entity_id=:drawingId AND data_layer='drawing_rd'", { companyId, drawingId })
    return drawings.create(tx, { companyId, sourceRowId: source.id, ownerUserId: userId, expectedRowVersion: Number(source.row_version),
      target: { major: 1, minor: 0, label: '1' }, selectionMode: 'recommended', requestedMinor: null })
  })
  for (const suffix of ['a','b','c']) {
    await allocation.addPartNumberToRoot({ companyId, rootCode: rd.root.rootCode, createdBy: userId,
      linkDrawingNumber: rd.drawingNumber.drawingNumber, linkRelationType: 'primary_manufacturing', idempotencyKey: 'batch-part-' + suffix })
  }
  const matrixRepo = new RelationFormalAuthorityRepository(database)
  const scope = { companyId, rootId: rd.root.id }
  const original = await matrixRepo.getMatrix(scope)
  const selected = original.cells[0]
  const workBefore = await drawings.readWork(database, companyId, formal.workId)
  // An assigned pre-package submission must be returnable without promoting
  // any related part. Roll back the fixture before testing the modern writer.
  const rollbackLegacy = new Error('rollback legacy fixture')
  await assert.rejects(database.transaction(async tx => {
    const snapshotPayload = { payload: workBefore.proposed_payload, revisionId: workBefore.revision_id,
      claimId: workBefore.target_claim_id }
    const { id } = await reviews.create(tx, { companyId, requestKind:'drawing_revision', entityType:'drawing',
      canonicalEntityId:drawingId, workId:formal.workId, branchId:workBefore.branch_id,
      reviewerUserId:userId, snapshotPayload, snapshotHash:dev087RequestHash(snapshotPayload) })
    await tx.execute("UPDATE canonical_workbench_states SET handling='review_owner' WHERE work_id=:id", { id:formal.workId })
    const item = await reviews.get(tx, { companyId, requestId:id }, true)
    const actor = { profile:{ companyId, pdmUserId:userId }, session:{ principalId:'isolated-reviewer' },
      permissions:{ version:1, resolutionVersion:2, sourceVersion:'isolated', assignmentVersion:2,
        assignmentVersionId:'publication-2', catalogVersion:'ai-pdm.role-catalog.2026-10-10.v7',
        employeeName:null, scopes:[['global',null]], permissions:{},
        applicationAdministrator:[0,true,'application_system_admin','exact-app-grant'] } }
    const target = await legacyReturnTarget(tx,actor,item)
    assert.equal(target.revisionId,workBefore.revision_id)
    await assert.rejects(legacyReturnTarget(tx,{...actor,permissions:{...actor.permissions,applicationAdministrator:null}},item,true),{status:403})
    assert.deepEqual(await legacyReturnTarget(tx,actor,item,true),target)
    await returnDev087WorkForCorrection(tx,item,userId)
    assert.equal(await reviews.get(tx,{ companyId, requestId:id }),null)
    assert.equal((await drawings.readWork(tx,companyId,formal.workId)).handling,'owner')
    throw rollbackLegacy
  }), error => error === rollbackLegacy)
  // Bind evidence while editable; the later handoff test reuses this exact controlled file.
  await database.execute(`INSERT INTO file_assets(id,file_name,file_ext,content_hash,linked_entity_type,linked_entity_id)
    VALUES ('dev132-handoff-source','A0054-M01.SLDDRW','SLDDRW',:hash,'drawing_revision',:revisionId)`,{hash:'a'.repeat(64),revisionId:workBefore.revision_id})
  await database.execute(`INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role,role_source,is_primary)
    VALUES ('dev132-handoff-source-binding',:companyId,:revisionId,'dev132-handoff-source','drawing_2d','system',1)`,{companyId,revisionId:workBefore.revision_id})
  const verified = { profile: { companyId, pdmUserId: userId },
    session: { contractVersion: 'jenfu.ai-pdm-session.v2', appId: 'ai-pdm', principalId: 'qc-principal', sessionId: 'dev132-matrix', profileVersion:1 },
    permissions: { scopes: [['global',null]], permissions: { 'action:numbering.workspace.update:1': [[0,true,'editor','fixture']] } } }
  const editScope = { companyId, workId: workBefore.id, kind: 'drawing' }
  const drawingProof = await database.transaction(tx => new WorkbenchEditLease(tx).forTerminalCommand(editScope, verified, null, true))
  const update = { ...scope, drawingProof, changes: [{ drawingNumberId: selected.drawingNumberId,
    partNumberId: selected.partNumberId, relationType: null }], ifMatch: original.matrixEtag,
    idempotencyKey: 'dev132-clear-recognition-row', selection: { workId: workBefore.id, rowVersion: Number(workBefore.row_version),
      drawingNumberId: selected.drawingNumberId, partId: null } }
  const apply = (command, actor=verified) => database.transaction(tx =>
    new RelationFormalAuthorityRepository(tx).applyMatrixPrincipal(command, actor), {isolationLevel:'serializable'})
  await assert.rejects(apply(update, {...verified, permissions:{...verified.permissions,permissions:{}}}),{status:403})
  await assert.rejects(apply({...update,selection:{...update.selection,partId:selected.partNumberId}}),{status:422})
  assert.equal((await matrixRepo.getMatrix(scope)).matrixEtag,original.matrixEtag)
  const cleared = await apply(update)
  assert.deepEqual(await apply(update),cleared)
  const workAfter = await drawings.readWork(database, companyId, formal.workId)
  assert.deepEqual(workAfter.proposed_payload.recognitionPartSelection,{partId:null})
  assert.equal(Number(workAfter.row_version),Number(workBefore.row_version)+1)
  const restored = {...update, changes:[{...update.changes[0],relationType:selected.relationType}],
    ifMatch:cleared.matrixEtag,idempotencyKey:'dev132-select-recognition-row',
    selection:{...update.selection,partId:selected.partNumberId}}
  await assert.rejects(apply(restored),{status:409})
  assert.equal((await matrixRepo.getMatrix(scope)).matrixEtag,cleared.matrixEtag)
  await apply({...restored,selection:{...restored.selection,rowVersion:Number(workAfter.row_version)}})
  const restoredWork = await drawings.readWork(database,companyId,formal.workId)
  assert.deepEqual(restoredWork.proposed_payload.recognitionPartSelection,{partId:selected.partNumberId})
  const clearSelection = { ...update, changes:[],
    ifMatch:(await matrixRepo.getMatrix(scope)).matrixEtag, idempotencyKey:'clear-current-part-only',
    selection:{...update.selection,rowVersion:Number(restoredWork.row_version)} }
  await assert.rejects(matrixRepo.applyMatrix({...clearSelection,actorId:userId}),{status:410})
  const clearedMarker = await apply(clearSelection)
  assert.deepEqual(await apply(clearSelection),clearedMarker)
  assert.equal(clearedMarker.changedCount,0)
  const finalWork = await drawings.readWork(database,companyId,formal.workId)
  assert.deepEqual(finalWork.proposed_payload.recognitionPartSelection,{partId:null})
  assert.equal(Number(finalWork.row_version),Number(restoredWork.row_version)+1)
  await database.transaction(tx => new WorkbenchEditLease(tx).release(editScope, verified, drawingProof))
  async function submit(tx, joint = null) {
    const work = await drawings.readWork(tx, companyId, formal.workId, true)
    const plan = await planFormalReleaseParts(tx, { companyId, drawingId, ownerUserId: userId, canEditNonOwned: false, inspect: false, ...joint })
    const parts = await prepareFormalReleaseParts(tx, companyId, userId, plan.parts)
    assert.equal(parts.length, joint ? 5 : 3)
    const changeImpact = await validateDrawingChangeImpactForWork(tx, { companyId, drawingId, revisionId: work.revision_id,
      predecessorRevisionId: work.predecessor_revision_id, impact: { formState:'no_impact', fitState:'no_impact', functionState:'no_impact' }, mode:'submit' })
    const payload = { ...work.proposed_payload, changeImpact }
    await tx.execute('UPDATE drawing_revision_works SET proposed_payload=:payload WHERE id=:workId', { payload: JSON.stringify(payload), workId: work.id })
    const lifecycle = await drawings.readMasterLifecycleBasis(tx, { companyId, drawingId, targetMinor: 0, required: true })
    const basis = { payload, lifecycle, revisionId: work.revision_id, claimId: work.target_claim_id, workRowVersion: Number(work.row_version) }
    const input = { companyId, requestKind:'drawing_revision', entityType:'drawing', canonicalEntityId:drawingId, workId:work.id, branchId:work.branch_id }
    const single = await buildReviewPackage(tx, { ...input, decisionBasis: { ...basis, hash:reviewDecisionBasisHash(basis) } })
    const envelope = sealFormalDrawingReview(single, parts, plan.bom,await jointTargets(tx,companyId,plan.bom,parts))
    const result = await reviews.create(tx, { ...input, reviewerUserId: userId, snapshotPayload: envelope, snapshotHash: envelope.packageHash })
    const review = await reviews.get(tx, { companyId, requestId:result.id }, true)
    if (joint) await jointTransition(tx,joint.actor,review.id,plan.bom,"submit")
    await setFormalReleaseHandling(tx, review, envelope, false)
    await tx.execute("UPDATE canonical_workbench_states SET handling='review_owner' WHERE work_id=:id", { id:work.id })
    return { review, envelope: verifyReviewPackageIntegrity(review.snapshotPayload, review.snapshotHash) }
  }
  const actor = {...verified,permissions:{version:1,resolutionVersion:2,sourceVersion:'isolated',assignmentVersion:2,
    assignmentVersionId:'publication-2',catalogVersion:'ai-pdm.role-catalog.2026-10-10.v7',employeeName:null,
    scopes:[['global',null]],permissions:{},applicationAdministrator:[0,true,'application_system_admin','exact-app-grant']}}
  const children = []
  for (const name of ['A0030','A0033']) {
    const created = await allocation.createNumberingRecord({...bundleInput,coreName:'Joint '+name,drawingOnly:false})
    children.push(created.partNumber.id)
  }
  const complete = new Error('discard joint verification transaction')
  for (const action of ['return','approve']) await assert.rejects(database.transaction(async tx=>{
    const source={drawingId,archiveSha256:'a'.repeat(64),mainEntryKey:'entry',configuration:'default'}
    const motherId=selected.partNumberId
    const payload={version:1,mother:{partId:motherId},source,sourceDecisions:[],noChildrenConfirmed:false,
      lines:children.map((partId,i)=>({partId,id:String(i),parentId:null,quantity:String(i+1),unit:'EA',included:true,origin:'manual',sourceKey:null}))}
    await tx.execute("INSERT INTO pdm_boms(id,company_id,mother_part_id,created_by) VALUES('joint',:companyId,:motherId,:userId)",{companyId,motherId,userId})
    await tx.execute("INSERT INTO pdm_bom_works(id,company_id,bom_id,major,minor,payload,created_by,updated_by) VALUES('joint-work',:companyId,'joint',0,1,:payload,:userId,:userId)",{companyId,payload:JSON.stringify(payload),userId})
    const joint={actor,assembly:{...source,deliveryConfigurations:['default']}}
    const {review,envelope}=await submit(tx,joint)
    const scope=envelope.manufacturing.bom
    assert.deepEqual(scope.lines.map(l=>l.quantity),['1','2'])
    await assert.rejects(new IndependentBomReviewService(new IndependentBomService(tx,actor)).pending('joint',review.id,{expectedAttempt:1,expectedRowVersion:1}),/同案/u)
    if(action==='approve'){
      const parts=await validateFormalReleaseWorks(tx,companyId,drawingId,envelope)
      const work=await drawings.readWork(tx,companyId,formal.workId,true)
      await beginDev087Approval(tx,review)
      await drawings.formalize(tx,{companyId,work,expectedWorkRowVersion:Number(work.row_version),lifecycleBasis:envelope.decisionBasis.lifecycle})
      await publishFormalReleaseWorks(tx,review,envelope,parts,{reviewerProfileId:userId,reviewerPrincipalId:'qc-principal'})
    } else await setFormalReleaseHandling(tx,review,envelope,true)
    await jointTransition(tx,actor,review.id,scope,action)
    assert.equal((await tx.queryOne("SELECT status FROM pdm_bom_works WHERE id='joint-work'")).status,action==='approve'?'released':'editing')
    assert.equal(Boolean(await tx.queryOne("SELECT 1 FROM pdm_bom_effective WHERE bom_id='joint'")),action==='approve')
    throw complete
  }),e=>{if(e!==complete) throw e;return true})
  assert.equal(await database.queryOne("SELECT 1 FROM pdm_bom_effective WHERE bom_id='joint'"),null)
  const initial = await database.transaction(submit)
  const member = initial.envelope.manufacturing.members[1]
  await database.transaction(async tx => {
    await tx.execute("UPDATE drawing_part_links SET link_type='reference' WHERE part_number_id=:id", { id:member.partId })
    await assert.rejects(validateFormalReleaseWorks(tx,companyId,drawingId,initial.envelope), { code:'WORKBENCH_SNAPSHOT_DRIFT' })
    await setFormalReleaseHandling(tx,initial.review,initial.envelope,true)
    await returnDev087WorkForCorrection(tx,initial.review,userId)
    await tx.execute("UPDATE drawing_part_links SET link_type='primary_manufacturing' WHERE part_number_id=:id", { id:member.partId })
  })
  const { review,envelope } = await database.transaction(submit)
  assert.deepEqual(envelope.manufacturing.members.map(item=>item.firstRelease.workId),initial.envelope.manufacturing.members.map(item=>item.firstRelease.workId))
  const approve = () => database.transaction(async tx => {
    const work = await drawings.readWork(tx,companyId,formal.workId,true)
    const parts = await validateFormalReleaseWorks(tx,companyId,drawingId,envelope)
    await beginDev087Approval(tx,review)
    await drawings.formalize(tx,{ companyId,work,expectedWorkRowVersion:Number(work.row_version),lifecycleBasis:envelope.decisionBasis.lifecycle })
    await publishFormalReleaseWorks(tx,review,envelope,parts,{ reviewerProfileId:userId, reviewerPrincipalId:'qc-principal' })
    await reviews.recordTerminalReceipt(tx,review,{ actorId:userId,decision:'approve' })
    await tx.execute('DELETE FROM pdm_work_review_requests WHERE id=:id',{id:review.id})
  })
  // A constraint on the second member fails after the drawing and first Part were written.
  const secondId = envelope.manufacturing.members[1].partId
  assert.match(secondId,/^[a-zA-Z0-9_-]+$/u)
  await database.execute(`ALTER TABLE part_numbers ADD CONSTRAINT qc_dev132_second_part CHECK (id <> '${secondId}' OR record_status <> 'Released')`)
  await assert.rejects(approve(), /qc_dev132_second_part/u)
  const state = () => database.queryOne(`SELECT
    (SELECT count(*)::int FROM part_numbers WHERE part_root_id=:rootId AND record_status='Released') AS released,
    (SELECT count(*)::int FROM relation_approved_change_snapshots WHERE id=:reviewCycleId) AS usages,
    (SELECT count(*)::int FROM part_approved_change_snapshots WHERE approval_context->>'reviewCycleId'=:reviewCycleId) AS changes,
    (SELECT count(*)::int FROM pdm_work_review_terminal_receipts WHERE request_id=:id) AS receipts,
    (SELECT count(*)::int FROM drawing_revisions WHERE id=:revisionId AND lifecycle_state='released') AS drawings`,
    {rootId:rd.root.id,reviewCycleId:review.reviewCycleId,id:review.id,revisionId:formal.revisionId})
  assert.deepEqual(await state(),{released:0,usages:0,changes:0,receipts:0,drawings:0})
  assert.equal((await reviews.get(database,{companyId,requestId:review.id})).requestStatus,'pending')
  await database.execute('ALTER TABLE part_numbers DROP CONSTRAINT qc_dev132_second_part')
  await approve()
  assert.deepEqual(await state(),{released:3,usages:1,changes:3,receipts:1,drawings:1})
  const { after_tree: usage } = await database.queryOne('SELECT after_tree FROM relation_approved_change_snapshots WHERE id=:id',{id:review.reviewCycleId})
  assert.equal(usage.revisionId,formal.revisionId)
  assert.deepEqual(usage.parts.map(item=>item.partId),envelope.manufacturing.members.map(item=>item.partId))
  const {checkJointRevision} = await import('./dev137-joint-postgres.mjs')
  await checkJointRevision(database,{drawings,reviews,companyId,userId,actor,drawingId,rootId:rd.root.id})
  console.log('PASS DEV-137 joint save, two replacements, cancellation, return, rollback and approval')
  await database.execute("UPDATE drawing_part_links SET link_type='reference' WHERE part_number_id=:id", { id:secondId })
  const [savedUsage] = await readPartApprovedDrawingUsage(database, companyId, secondId)
  assert.equal(savedUsage.drawingNumber, rd.drawingNumber.drawingNumber)
  assert.equal(savedUsage.revision,'1')
  assert.equal(new URL(savedUsage.href, 'http://localhost').searchParams.get('historyRevision'),formal.revisionId)
  assert.deepEqual(await readPartApprovedDrawingUsage(database,'another-company',secondId),[])
  return { rootCode:rd.root.rootCode, partId:secondId }
}
