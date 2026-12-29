import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DrawingRevisionWorkService } from '../../src/lib/drawing-revision-work.ts'
import { PartChangeWorkAsyncRepository } from '../../src/lib/repositories/part-change-work-async-repository.ts'
import { issueCanonicalWorkbenchContract } from '../../src/lib/pdm-workbench-authority-control.ts'
import { WorkbenchEditLease } from '../../src/lib/workbench-edit-lease.ts'
import { workbenchEditHeaders } from '../../src/lib/workbench-edit-contract.ts'
import { planFormalReleaseParts, prepareFormalReleaseParts, publishFormalReleaseWorks, setFormalReleaseHandling, validateFormalReleaseWorks } from '../../src/lib/drawing-formal-release-work.ts'
import { buildReviewPackage, reviewDecisionBasisHash, sealFormalDrawingReview, verifyReviewPackageIntegrity } from '../../src/lib/pdm-review-package.ts'
import { beginDev087Approval, returnDev087WorkForCorrection } from '../../src/lib/pdm-work-review.ts'
import { jointTargets } from '../../src/lib/drawing-joint-bom.ts'
import { validateDrawingChangeImpactForWork } from '../../src/lib/drawing-change-impact.ts'

// Reuse the three released Parts in the disposable DEV-132 cluster. Roll the
// whole scenario back so later historical cases see the same baseline.
export async function checkJointRevision(database, { drawings, reviews, companyId, userId, actor, drawingId, rootId }) {
  const done = new Error('end DEV-137 isolated scenario')
  await assert.rejects(database.transaction(async tx => {
    await tx.execute("UPDATE pdm_workbench_state_authority_control SET expected_commit='local-dev' WHERE id=1")
    const contractToken = await issueCanonicalWorkbenchContract(tx, { companyId, actorId: userId })
    const source = await tx.queryOne("SELECT id,row_version FROM canonical_workbench_states WHERE company_id=:companyId AND canonical_entity_id=:drawingId AND data_layer='drawing_production'", {companyId,drawingId})
    const next = await drawings.create(tx, {companyId,sourceRowId:source.id,ownerUserId:userId,expectedRowVersion:Number(source.row_version),
      target:{major:2,minor:0,label:'2'},selectionMode:'recommended',requestedMinor:null})
    const saved = () => drawings.readWork(tx,companyId,next.workId,true)
    const repo = new PartChangeWorkAsyncRepository(tx)
    const lease = new WorkbenchEditLease(tx)
    const acquire = (kind,workId) => lease.forTerminalCommand({companyId,kind,workId},actor,null,true)
    const scope = {companyId,kind:'drawing',workId:next.workId}
    const proof = await acquire('drawing',next.workId)
    const rows = await tx.query(`SELECT p.id,s.row_version FROM part_numbers p JOIN canonical_workbench_states s
      ON s.canonical_entity_id=p.id AND s.data_layer='part_formal' WHERE p.part_root_id=:rootId ORDER BY p.part_number`,{rootId})
    assert.equal(rows.length,3)
    const edits = []
    for (const [i,row] of rows.entries()) {
      const partId = row.id
      const original = await repo.readPart(tx,companyId,partId)
      assert.equal(original.record_status,'Released')
      await tx.execute('UPDATE part_variant_attributes SET material_label=:label WHERE part_number_id=:partId',
        {partId,label:'original-'+i})
      const work = await repo.create(tx,{companyId,partId,ownerUserId:userId,expectedFormalRowVersion:Number(row.row_version)})
      const headers = workbenchEditHeaders(await acquire('part',work.workId))
      edits.push({partId,workId:work.workId,rowVersion:1,headers,replace:i>0,
        fields:{...work.payload,materialLabel:'dev137-'+i}})
    }
    const impact = {formState:'confirmed_impact',fitState:'no_impact',functionState:'no_impact',reasonCategory:'geometry',note:'test'}
    const save = async jointEdits => {
      const current = await saved()
      return new DrawingRevisionWorkService(tx).updatePrincipal(next.workId,{changeImpact:impact,jointEdits},actor,
        {proof,contractToken,idempotencyKey:randomUUID(),expectedRowVersion:Number(current.row_version)})
    }
    const count = async () => (await tx.queryOne('SELECT count(*)::int AS n FROM part_numbers WHERE part_root_id=:rootId',{rootId})).n
    const fail = async (name,operation,condition) => {
      await tx.execute('SAVEPOINT '+name)
      await assert.rejects(operation, typeof condition === 'object' && condition.code ? error => {if (condition.code!==error.code) throw error; return true} : condition)
      await tx.execute('ROLLBACK TO SAVEPOINT '+name)
    }
    const stale = edits.toSorted((a,b)=>a.partId.localeCompare(b.partId)).map(item=>({...item}))
    stale.at(-1).rowVersion++
    await fail('partial_save',()=>save(stale),{code:'WORKBENCH_ROW_VERSION_CONFLICT'})
    assert.equal(await count(),3)
    assert.equal(Number((await saved()).row_version),1)
    for (const edit of edits) assert.equal(Number((await repo.readWork(tx,companyId,edit.workId)).row_version),1)
    // A26: a staged file belongs to the Part work until the whole case passes.
    const edited = edits[0]
    const attachmentId = randomUUID()
    await tx.execute(`INSERT INTO file_assets
      (id,file_name,file_ext,document_category,file_size,content_hash,linked_entity_type,linked_entity_id)
      VALUES (:attachmentId,'inspection.pdf','pdf','other',120,:hash,'part_change_work',:workId)`,
      {attachmentId,hash:'e'.repeat(64),workId:edited.workId})
    await repo.stageAttachmentChange(tx,{companyId,workId:edited.workId,actorId:userId,attachmentId,kind:'add',reason:'Inspection'})
    edited.rowVersion = Number((await repo.readWork(tx,companyId,edited.workId)).row_version)
    const binding = () => tx.queryOne('SELECT linked_entity_type,linked_entity_id FROM file_assets WHERE id=:attachmentId',{attachmentId})
    const staged = {linked_entity_type:'part_change_work',linked_entity_id:edited.workId}
    await save(edits.toReversed())
    const current = await saved()
    const pairs = current.proposed_payload.replacementPairs
    assert.equal(pairs.length,2)
    assert.equal(await count(),5)
    for (const pair of pairs) {
      const original = await repo.readPart(tx,companyId,pair.sourcePartNumberId)
      const replacement = await repo.readPart(tx,companyId,pair.partId)
      assert.equal(original.material_label,'original-'+rows.findIndex(row=>row.id===pair.sourcePartNumberId))
      assert.equal(replacement.material_label,original.material_label)
      assert.equal(replacement.record_status,'Draft')
      assert.ok(!String(replacement.material_label).startsWith('dev137-'))
    }
    const plan = work => planFormalReleaseParts(tx,{companyId,drawingId,ownerUserId:userId,canEditNonOwned:false,
      inspect:false,joint:work.proposed_payload.jointParts,replacements:work.proposed_payload.replacementPairs,actor})
    await tx.execute('SAVEPOINT source_change')
    const pair = pairs[0]
    const prior = await plan(current)
    assert.ok(!prior.summary.some(line=>line.includes('來源正式值已變更')))
    const {row_version} = await tx.queryOne("SELECT row_version FROM canonical_workbench_states WHERE company_id=:companyId AND canonical_entity_id=:partId AND data_layer='part_formal'", {companyId,partId:pair.partId})
    const manual = await repo.create(tx,{companyId,partId:pair.partId,ownerUserId:userId,expectedFormalRowVersion:Number(row_version)})
    await repo.update(tx,{companyId,workId:manual.workId,expectedRowVersion:1,payload:{...manual.payload,colorLabel:'手改白色'}})
    await tx.execute("UPDATE part_variant_attributes SET material_label='SUS316' WHERE part_number_id=:partId",{partId:pair.sourcePartNumberId})
    const changed = await plan({...current, proposed_payload:{...current.proposed_payload,jointParts:[]}})
    assert.notDeepEqual(changed.sourceHashes, prior.sourceHashes)
    assert.equal(changed.summary.filter(line=>line.includes('來源正式值已變更')).length,1)
    assert.ok(changed.summary.some(line=>line.includes(pair.number) && line.includes('手改白色')))
    const kept = changed.parts.find(item=>item.partId===pair.partId)
    assert.equal(kept.payload.materialLabel,pair.sourceFields.materialLabel)
    assert.equal(kept.payload.colorLabel,'手改白色')
    await tx.execute('ROLLBACK TO SAVEPOINT source_change')
    await tx.execute('SAVEPOINT cancel_one')
    const edit = edits.find(item=>item.partId===pairs[0].sourcePartNumberId)
    await save([{partId:edit.partId,workId:edit.workId,rowVersion:2,replace:false,headers:workbenchEditHeaders(await acquire('part',edit.workId))}])
    const cancelled = await saved()
    assert.deepEqual(cancelled.proposed_payload.replacementPairs,[pairs[1]])
    assert.deepEqual((await plan(cancelled)).replacementIds,[pairs[1].partId])
    assert.equal((await repo.readPart(tx,companyId,pairs[0].partId)).record_status,'Draft')
    assert.equal(await count(),5)
    await tx.execute('ROLLBACK TO SAVEPOINT cancel_one')
    await lease.release(scope,actor,proof)
    async function submit() {
      const work = await saved()
      const payload = work.proposed_payload
      await validateDrawingChangeImpactForWork(tx,{companyId,drawingId,revisionId:work.revision_id,predecessorRevisionId:work.predecessor_revision_id,impact:payload.changeImpact,mode:'submit'})
      const planned = await plan(work)
      const parts = await prepareFormalReleaseParts(tx,companyId,userId,planned.parts)
      assert.equal(parts.length,5)
      const lifecycle = await drawings.readMasterLifecycleBasis(tx,{companyId,drawingId,targetMinor:0,required:true})
      const basis = {payload,lifecycle,revisionId:work.revision_id,claimId:work.target_claim_id,workRowVersion:Number(work.row_version)}
      const input = {companyId,requestKind:'drawing_revision',entityType:'drawing',canonicalEntityId:drawingId,workId:work.id,branchId:work.branch_id}
      const single = await buildReviewPackage(tx,{...input,decisionBasis:{...basis,hash:reviewDecisionBasisHash(basis)}})
      const envelope = sealFormalDrawingReview(single,parts,planned.bom,await jointTargets(tx,companyId,planned.bom,parts,planned.replacementIds))
      const result = await reviews.create(tx,{...input,reviewerUserId:userId,snapshotPayload:envelope,snapshotHash:envelope.packageHash})
      const review = await reviews.get(tx,{companyId,requestId:result.id},true)
      await setFormalReleaseHandling(tx,review,envelope,false)
      await tx.execute("UPDATE canonical_workbench_states SET handling='review_owner' WHERE work_id=:id",{id:work.id})
      return {review,envelope:verifyReviewPackageIntegrity(review.snapshotPayload,review.snapshotHash)}
    }
    const first = await submit()
    assert.ok(first.envelope.targets.some(target => target.workspace.entityId === edited.partId &&
      target.workspace.attachments.some(file => file.id === attachmentId)))
    await setFormalReleaseHandling(tx,first.review,first.envelope,true)
    await returnDev087WorkForCorrection(tx,first.review,userId)
    assert.deepEqual(await binding(),staged)
    assert.deepEqual((await saved()).proposed_payload.replacementPairs,pairs)
    const {review,envelope} = await submit()
    assert.deepEqual(envelope.manufacturing.members.map(row=>row.firstRelease.workId),first.envelope.manufacturing.members.map(row=>row.firstRelease.workId))
    const approve = async () => {
      const work = await saved()
      const parts = await validateFormalReleaseWorks(tx,companyId,drawingId,envelope)
      await beginDev087Approval(tx,review)
      await drawings.formalize(tx,{companyId,work,expectedWorkRowVersion:Number(work.row_version),lifecycleBasis:envelope.decisionBasis.lifecycle})
      await publishFormalReleaseWorks(tx,review,envelope,parts,{reviewerProfileId:userId,reviewerPrincipalId:actor.session.principalId})
      await reviews.recordTerminalReceipt(tx,review,{actorId:userId,decision:'approve'})
      await tx.execute('DELETE FROM pdm_work_review_requests WHERE id=:id',{id:review.id})
    }
    const last = pairs.at(-1).partId
    assert.match(last,/^[a-zA-Z0-9_-]+$/u)
    await tx.execute(`ALTER TABLE part_numbers ADD CONSTRAINT qc_dev137_last CHECK (id <> '${last}' OR record_status <> 'Released')`)
    await fail('partial_approval',approve,/qc_dev137_last/)
    assert.deepEqual(await binding(),staged)
    for (const pair of pairs) assert.equal((await repo.readPart(tx,companyId,pair.partId)).record_status,'Draft')
    for (const item of edits) assert.ok(!String((await repo.readPart(tx,companyId,item.partId)).material_label).startsWith('dev137-'))
    await tx.execute('ALTER TABLE part_numbers DROP CONSTRAINT qc_dev137_last')
    await approve()
    assert.deepEqual(await binding(),{linked_entity_type:'part_number',linked_entity_id:edited.partId})
    for (const pair of pairs) assert.equal((await repo.readPart(tx,companyId,pair.partId)).record_status,'Released')
    for (const item of edits) assert.equal((await repo.readPart(tx,companyId,item.partId)).material_label,item.fields.materialLabel)
    assert.equal(await count(),5)
    throw done
  },{isolationLevel:'serializable'}),e=>{if(e!==done)throw e;return true})
}
