import assert from 'node:assert/strict'
import { DrawingRevisionWorkAsyncRepository } from '../../src/lib/repositories/drawing-revision-work-async-repository.ts'
import { PdmWorkReviewAsyncRepository } from '../../src/lib/repositories/pdm-work-review-async-repository.ts'
import { validateDrawingChangeImpactForWork } from '../../src/lib/drawing-change-impact.ts'
import { buildReviewPackage, reviewDecisionBasisHash, sealFormalDrawingReview, verifyReviewPackageIntegrity } from '../../src/lib/pdm-review-package.ts'
import { prepareFormalReleaseParts, publishFormalReleaseWorks, setFormalReleaseHandling, validateFormalReleaseWorks } from '../../src/lib/drawing-formal-release-work.ts'
import { beginDev087Approval, returnDev087WorkForCorrection } from '../../src/lib/pdm-work-review.ts'
import { readPartApprovedDrawingUsage } from '../../src/lib/part-approved-drawing-usage.ts'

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
  async function submit(tx) {
    const work = await drawings.readWork(tx, companyId, formal.workId, true)
    const parts = await prepareFormalReleaseParts(tx, { companyId, drawingId, ownerUserId: userId, canEditNonOwned: false })
    assert.equal(parts.length, 3)
    const changeImpact = await validateDrawingChangeImpactForWork(tx, { companyId, drawingId, revisionId: work.revision_id,
      predecessorRevisionId: work.predecessor_revision_id, impact: { formState:'no_impact', fitState:'no_impact', functionState:'no_impact' }, mode:'submit' })
    const payload = { changeImpact }
    await tx.execute('UPDATE drawing_revision_works SET proposed_payload=:payload WHERE id=:workId', { payload: JSON.stringify(payload), workId: work.id })
    const lifecycle = await drawings.readMasterLifecycleBasis(tx, { companyId, drawingId, targetMinor: 0, required: true })
    const basis = { payload, lifecycle, revisionId: work.revision_id, claimId: work.target_claim_id, workRowVersion: Number(work.row_version) }
    const input = { companyId, requestKind:'drawing_revision', entityType:'drawing', canonicalEntityId:drawingId, workId:work.id, branchId:work.branch_id }
    const single = await buildReviewPackage(tx, { ...input, decisionBasis: { ...basis, hash:reviewDecisionBasisHash(basis) } })
    const envelope = sealFormalDrawingReview(single, parts)
    const result = await reviews.create(tx, { ...input, reviewerUserId: userId, snapshotPayload: envelope, snapshotHash: envelope.packageHash })
    const review = await reviews.get(tx, { companyId, requestId:result.id }, true)
    await setFormalReleaseHandling(tx, review, envelope, false)
    await tx.execute("UPDATE canonical_workbench_states SET handling='review_owner' WHERE work_id=:id", { id:work.id })
    return { review, envelope: verifyReviewPackageIntegrity(review.snapshotPayload, review.snapshotHash) }
  }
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
  await database.execute("UPDATE drawing_part_links SET link_type='reference' WHERE part_number_id=:id", { id:secondId })
  const [savedUsage] = await readPartApprovedDrawingUsage(database, companyId, secondId)
  assert.equal(savedUsage.drawingNumber, rd.drawingNumber.drawingNumber)
  assert.equal(savedUsage.revision,'1')
  assert.equal(new URL(savedUsage.href, 'http://localhost').searchParams.get('historyRevision'),formal.revisionId)
  assert.deepEqual(await readPartApprovedDrawingUsage(database,'another-company',secondId),[])
}
