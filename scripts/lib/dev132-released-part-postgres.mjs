import assert from 'node:assert/strict'
import sharp from 'sharp'
import { WorkbenchEditLease } from '../../src/lib/workbench-edit-lease.ts'
import { changePartPreview } from '../../src/lib/part-preview-change.ts'
import { RelationFormalAuthorityRepository } from '../../src/lib/repositories/relation-formal-authority-async-repository.ts'
import { readPartRelationLinks } from '../../src/lib/part-work-relation-changes.ts'
import { reconcileSldasmAssemblyEvidenceForDrawing } from '../../src/lib/sldasm-assembly-evidence.ts'
import { AsyncMasterAttachmentRepository, UPDATE_ASYNC_MASTER_ATTACHMENT_RESTORE_SQL } from '../../src/lib/repositories/master-attachment-async-repository.ts'
import { readCurrentReviewTarget } from '../../src/lib/pdm-review-package.ts'
import { PartChangeWorkService } from '../../src/lib/part-change-work.ts'
import { PartChangeWorkAsyncRepository } from '../../src/lib/repositories/part-change-work-async-repository.ts'
import { expectedWorkbenchAuthorityCommit, issueCanonicalWorkbenchContract } from '../../src/lib/pdm-workbench-authority-control.ts'

// Called after the real first-release transaction in the disposable cluster.
export async function checkReleasedPartEdit(database, numbering, { companyId, userId }, { partId }) {
  const parts = new PartChangeWorkAsyncRepository(database)
  const original = await parts.readPart(database, companyId, partId)
  const { part_number: partNumber } = await database.queryOne('SELECT part_number FROM part_numbers WHERE id=:partId', { partId })
  assert.equal(original.record_status, 'Released')
  const assemblyFixture = await numbering.createNumberingRecord({companyId,createdBy:userId,coreName:'Assembly evidence boundary',
    itemKind:'manufactured',drawingPurposeCode:'M'})
  await assert.rejects(database.transaction(async tx => {
    const partId = assemblyFixture.partNumber.id
    const {drawingNumberId,revisionId} = await tx.queryOne(`SELECT drawing.id AS "drawingNumberId", state.revision_id AS "revisionId"
      FROM part_numbers part JOIN drawing_numbers drawing ON drawing.part_root_id=part.part_root_id AND drawing.company_id=part.company_id
      JOIN drawings canonical ON canonical.formal_drawing_number_id=drawing.id AND canonical.company_id=drawing.company_id
      JOIN canonical_workbench_states state ON state.canonical_entity_id=canonical.id AND state.company_id=canonical.company_id
      WHERE part.id=:partId AND part.company_id=:companyId AND state.data_layer='drawing_rd' LIMIT 1`, {partId,companyId})
    await tx.execute("UPDATE drawing_numbers SET is_primary_manufacturing=1 WHERE id=:id",{id:drawingNumberId})
    await tx.execute("UPDATE drawing_part_links SET link_type='reference' WHERE drawing_number_id=:drawingNumberId",{drawingNumberId})
    await tx.execute("UPDATE drawing_part_links SET link_type='primary_manufacturing' WHERE part_number_id=:partId AND drawing_number_id=:drawingNumberId",{partId,drawingNumberId})
    await tx.execute(`INSERT INTO file_assets(id,file_name,file_ext,content_hash,linked_entity_type,linked_entity_id)
      VALUES ('dev132-assembly-evidence','assembly.sldasm','sldasm',:hash,'drawing_revision',:revisionId)`,{hash:'f'.repeat(64),revisionId})
    await tx.execute(`INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role,role_source,is_primary)
      VALUES ('dev132-assembly-binding',:companyId,:revisionId,'dev132-assembly-evidence','cad_3d','system',1)`,{companyId,revisionId})
    const shape = () => tx.queryOne('SELECT structure_type FROM part_numbers WHERE id=:partId',{partId})
    const workBefore = await tx.query('SELECT id FROM part_change_works WHERE part_id=:partId',{partId})
    for (const recordStatus of ['Released','Active']) {
      await tx.execute("UPDATE part_numbers SET record_status=:recordStatus, structure_type='single_part' WHERE id=:partId",{recordStatus,partId})
      const result = await reconcileSldasmAssemblyEvidenceForDrawing(tx,{companyId,drawingNumberId,actorId:userId})
      assert.equal(result.status,'evidence_only')
      assert.equal((await shape()).structure_type,'single_part')
      assert.deepEqual(await tx.query('SELECT id FROM part_change_works WHERE part_id=:partId',{partId}),workBefore)
    }
    await tx.execute("UPDATE part_numbers SET record_status='Draft',structure_type='single_part' WHERE id=:partId",{partId})
    assert.equal((await reconcileSldasmAssemblyEvidenceForDrawing(tx,{companyId,drawingNumberId,actorId:userId})).status,'promoted')
    assert.equal((await shape()).structure_type,'assembly')
    await tx.execute("UPDATE file_assets SET deleted_at=CURRENT_TIMESTAMP WHERE id='dev132-assembly-evidence'")
    await tx.execute("UPDATE part_numbers SET structure_type='single_part' WHERE id=:partId",{partId})
    assert.equal((await reconcileSldasmAssemblyEvidenceForDrawing(tx,{companyId,drawingNumberId,actorId:userId})).status,'no_target')
    assert.equal((await shape()).structure_type,'single_part')
    throw new Error('DEV132_EVIDENCE_FIXTURE_ROLLBACK')
  },{isolationLevel:'serializable'}),{message:'DEV132_EVIDENCE_FIXTURE_ROLLBACK'})
  // Imported families can retain a Draft root alongside Parts of different statuses.
  const mixed = await numbering.createNumberingRecord({companyId,createdBy:userId,coreName:'Mixed status family',
    itemKind:'manufactured',drawingPurposeCode:'M'})
  const rootCode = mixed.root.rootCode
  const sibling = await numbering.addPartNumberToRoot({companyId, rootCode, createdBy:userId, idempotencyKey:'dev132-draft-sibling'})
  await database.execute("UPDATE part_numbers SET record_status='Released' WHERE id=:id",{id:mixed.partNumber.id})
  await numbering.updateDraftNumberingRecord({companyId,rootCode,coreName:'Renamed draft family',updatedBy:userId})
  assert.equal((await parts.readPart(database, companyId, sibling.partNumber.id)).part_name,'Renamed draft family')
  assert.equal((await parts.readPart(database, companyId, mixed.partNumber.id)).part_name,'Mixed status family')
  await assert.rejects(numbering.updateDraftNumberingRecord({companyId,rootCode,coreName:'Must roll back',partNumber:mixed.partNumber.partNumber,
    customSpecification:'unreviewed',updatedBy:userId}),/NUMBERING_PART_NOT_DRAFT/)
  assert.equal((await parts.readPart(database,companyId,sibling.partNumber.id)).part_name,'Renamed draft family')
  await assert.rejects(numbering.upsertPartVariantAttributes({companyId,partNumber,variantNote:'unreviewed',updatedBy:userId}),/NUMBERING_PART_NOT_DRAFT/)

  await database.execute('UPDATE pdm_workbench_state_authority_control SET expected_commit=:expected WHERE id=1',
    {expected:expectedWorkbenchAuthorityCommit()})
  const reviewerId = 'qc-dev132-reviewer'
  await database.execute("INSERT INTO users(id,display_name,role,company_id) VALUES (:id,'QC reviewer','Engineer',:companyId)",{id:reviewerId,companyId})
  await database.execute(`INSERT INTO principal_accounts
    (principal_id,pdm_user_id,company_id,employee_id,account_type,account_status,lifecycle_version,profile_version,system_role_enabled,minimum_assurance)
    VALUES ('qc-dev132-review-principal',:id,:companyId,'qc-dev132-review-employee','human_personal','active',1,1,true,'aal1')`,{id:reviewerId,companyId})
  function actor(id, principalId, actions) {
    return {profile:{companyId,pdmUserId:id},session:{appId:'ai-pdm',contractVersion:'jenfu.ai-pdm-session.v2',principalId,sessionId:'dev132-'+id},
      permissions:{catalogVersion:'ai-pdm.role-policy.dev132-test',scopes:[['global',null]],
        permissions:Object.fromEntries(actions.map(action=>['action:'+action+':2',[[0,true,'role','dev132-fixture']]]))}}
  }
  const editor = actor(userId,'qc-principal',['numbering.attachments.manage','numbering.workspace.create','numbering.workspace.update','numbering.workspace.cancel','numbering.candidate.review.submit'])
  const reviewer = actor(reviewerId,'qc-dev132-review-principal',['approval.request.decide','approval.inbox.view'])
  const transact = fn => database.transaction(tx => fn(new PartChangeWorkService(tx)),{isolationLevel:'serializable'})
  const token = await issueCanonicalWorkbenchContract(database,{companyId,actorId:userId})
  const reviewToken = await issueCanonicalWorkbenchContract(database,{companyId,actorId:reviewerId})
  const command = (key,expectedRowVersion,contractToken=token) => ({idempotencyKey:'dev132-fields-'+key,expectedRowVersion,contractToken})
  const edit = (workId, fn) => database.transaction(async tx => {
    const scope = {companyId,kind:'part',workId}
    const lease = new WorkbenchEditLease(tx)
    const proof = await lease.forTerminalCommand(scope, editor, null, true)
    const result = await fn(new PartChangeWorkService(tx), (key,version) => ({...command(key,version),proof}))
    // A save retains ownership until leaving the editor. Terminal commands already release it.
    if ((await lease.read(scope, editor, proof)).owned) await lease.release(scope, editor, proof)
    return result
  },{isolationLevel:'serializable'})
  const {row_version:formalVersion} = await database.queryOne("SELECT row_version FROM canonical_workbench_states WHERE company_id=:companyId AND canonical_entity_id=:partId AND data_layer='part_formal'", {companyId,partId})
  const currentValues = async () => {
    const [row] = await numbering.listPartModuleRecordsByIds([partId],companyId)
    return [row.partName,row.customSpecification,row.variant?.variantNote ?? null,row.recordStatus]
  }
  const before = async () => assert.deepEqual(await currentValues(),
    [original.part_name,original.custom_specification,original.variant_note,'Released'])
  const initial = await transact(service=>service.createPrincipal(partId,editor,command('open',Number(formalVersion))))
  await assert.rejects(transact(service=>service.createPrincipal(partId,editor,command('duplicate-open',Number(formalVersion)))),
    {code:'WORKBENCH_ACTIVE_WORK_EXISTS'})
  const revised = {...initial.payload,partName:'Reviewed part name',customSpecification:'Revision tolerance 0.02'}
  const first = await edit(initial.workId, (service, editCommand) => service.updatePrincipal(initial.workId,revised,editor,editCommand('first',initial.rowVersion)))
  const updateNote = {...revised,variantNote:'Awaiting review'}
  const second = await edit(initial.workId, (service, editCommand) => service.updatePrincipal(initial.workId,updateNote,editor,editCommand('second',first.rowVersion)))
  assert.equal(first.workId,second.workId)
  const attachmentId = 'dev132-approved-part-attachment'
  await database.execute(`INSERT INTO file_assets
    (id, file_name, file_ext, document_category, file_size, content_hash, linked_entity_type, linked_entity_id)
    VALUES (:id, 'instructions.pdf', 'pdf', 'other', 120, :hash, 'part_number', :partId)`,
    {id: attachmentId, partId, hash: 'e'.repeat(64)})
  const attachmentState = () => database.queryOne('SELECT deleted_at, deleted_reason FROM file_assets WHERE id=:id', {id: attachmentId})
  const removal = await transact(service => service.changeReleasedPartAttachment(editor, 'delete', partNumber, attachmentId, 'Superseded'))
  assert.equal(removal.workId, initial.workId)
  assert.equal((await attachmentState()).deleted_at, null)
  await assert.rejects(edit(initial.workId, (service, editCommand) =>  service.updatePrincipal(initial.workId,
    {...updateNote, attachmentRemovals: []}, editor, editCommand('forged-removal-list', removal.rowVersion))), {status: 422})
  await before()
  const previousShared = process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED
  process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED='1'
  try {
    const submit = (key,version) => edit(initial.workId, (service, editCommand) => service.submitPrincipal(initial.workId,editor,editCommand(key,version)))
    const firstReview = await submit('submit',removal.rowVersion)
    await before()
    await assert.rejects(transact(service=>service.decidePrincipal(firstReview.requestId,'approve',editor,
      command('forbidden',firstReview.rowVersion))),{status:403})
    await transact(service=>service.decidePrincipal(firstReview.requestId,'return_for_correction',reviewer,
      command('return',firstReview.rowVersion,reviewToken)))
    await before()
    const returned = await parts.readWork(database,companyId,initial.workId)
    const {attachmentRemovals, ...returnedFields} = returned.proposed_payload
    assert.deepEqual(returnedFields,updateNote)
    assert.deepEqual(attachmentRemovals, [{id: attachmentId, name: 'instructions.pdf', hash: 'e'.repeat(64), reason: 'Superseded'}])
    const corrected = {...updateNote,variantNote:'Reviewed note'}
    const ready = await edit(initial.workId, (service, editCommand) => service.updatePrincipal(initial.workId,corrected,editor,editCommand('correct',Number(returned.row_version))))
    const finalReview = await submit('resubmit',ready.rowVersion)
    const {snapshot_payload: reviewPackage} = await database.queryOne(
      'SELECT snapshot_payload FROM pdm_work_review_requests WHERE id=:id', {id: finalReview.requestId})
    const submitted = reviewPackage.targets.find(target => target.targetKey === reviewPackage.primaryTargetKey)
    assert.deepEqual(submitted.workspace.payload.attachmentRemovals, attachmentRemovals)
    assert.ok(submitted.workspace.attachments.some(file => file.id === attachmentId))
    assert.equal((await attachmentState()).deleted_at, null)
    await before()
    const approve = () => transact(service=>service.decidePrincipal(finalReview.requestId,'approve',reviewer,
      command('approve',finalReview.rowVersion,reviewToken)))
    await database.execute("UPDATE file_assets SET display_name='Changed since review' WHERE id=:id", {id: attachmentId})
    await assert.rejects(approve(), {code: 'WORKBENCH_SNAPSHOT_DRIFT'})
    assert.equal((await attachmentState()).deleted_at, null)
    await before()
    await database.execute("UPDATE file_assets SET display_name='' WHERE id=:id", {id: attachmentId})
    const result = await approve()
    assert.deepEqual(await approve(),result)
    assert.deepEqual(await currentValues(),[corrected.partName,corrected.customSpecification,corrected.variantNote,'Released'])
    assert.equal(await parts.readWork(database,companyId,initial.workId),null)
    const snapshots = await database.query('SELECT before_payload,after_payload FROM part_approved_change_snapshots WHERE part_id=:partId AND approval_context->>\'requestId\'=:id',
      {partId,id:finalReview.requestId})
    assert.equal(snapshots.length,1)
    assert.equal(snapshots[0].before_payload.partName,original.part_name)
    assert.deepEqual(snapshots[0].after_payload,{...corrected, attachmentRemovals})
    assert.ok((await attachmentState()).deleted_at)
    assert.equal((await attachmentState()).deleted_reason, 'Superseded')
    const next = await transact(service=>service.createPrincipal(partId,editor,command('cancel-open',Number(formalVersion)+1),
      {...corrected,variantNote:'Cancel this edit'}))
    await edit(next.workId, (service, editCommand) => service.cancelPrincipal(next.workId,editor,editCommand('cancel',next.rowVersion)))
    assert.equal(await parts.readWork(database,companyId,next.workId),null)
    assert.deepEqual(await currentValues(),[corrected.partName,corrected.customSpecification,corrected.variantNote,'Released'])
    await assert.rejects(transact(service => service.changeReleasedPartAttachment(editor, 'delete', partNumber, 'missing-attachment', '')),
      {code: 'WORKBENCH_SNAPSHOT_DRIFT'})
    assert.equal(await database.queryOne('SELECT id FROM part_change_works WHERE part_id=:partId', {partId}), null)

    const previousDeletion = await attachmentState()
    assert.equal(await database.queryOne(UPDATE_ASYNC_MASTER_ATTACHMENT_RESTORE_SQL, {
      updatedAt: new Date().toISOString(), attachmentId, entityType: 'part_number', entityId: partId
    }), null)
    const restore = () => transact(service => service.changeReleasedPartAttachment(editor, 'restore', partNumber, attachmentId, 'Use original again'))
    const proposed = await restore()
    assert.deepEqual(await attachmentState(), previousDeletion)
    const partView = {companyId, entityType: 'part', entityId: partId}
    assert.equal((await readCurrentReviewTarget(database, partView)).attachments.length, 0)
    assert.deepEqual((await readCurrentReviewTarget(database, {...partView, workId: proposed.workId})).attachments.map(file => file.id), [attachmentId])
    await database.execute(`INSERT INTO file_assets
      (id,file_name,file_ext,document_category,content_hash,linked_entity_type,linked_entity_id,deleted_at)
      VALUES ('dev132-conflicting-attachment','INSTRUCTIONS.pdf','pdf','other',:hash,'part_number',:partId,CURRENT_TIMESTAMP)`,
      {partId, hash:'d'.repeat(64)})
    await assert.rejects(transact(service => service.changeReleasedPartAttachment(editor, 'restore', partNumber,
      'dev132-conflicting-attachment', 'collision')), /待還原附件/)
    const submitRestoration = (key, version) => edit(proposed.workId, (service, editCommand) =>
      service.submitPrincipal(proposed.workId, editor, editCommand(key, version)))
    const pending = await submitRestoration('restore-submit', proposed.rowVersion)
    const frozen = await database.queryOne('SELECT snapshot_payload FROM pdm_work_review_requests WHERE id=:id', {id: pending.requestId})
    const target = frozen.snapshot_payload.targets.find(item => item.targetKey === frozen.snapshot_payload.primaryTargetKey)
    const [binding] = target.workspace.payload.attachmentRestorations
    assert.equal(binding.id, attachmentId)
    assert.equal(binding.hash, 'e'.repeat(64))
    assert.deepEqual(target.workspace.attachments.map(file => file.id), [attachmentId])
    await transact(service => service.decidePrincipal(pending.requestId, 'return_for_correction', reviewer,
      command('restore-return', pending.rowVersion, reviewToken)))
    const returnedRestore = await parts.readWork(database, companyId, proposed.workId)
    assert.deepEqual(returnedRestore.proposed_payload.attachmentRestorations, [binding])
    assert.deepEqual(await attachmentState(), previousDeletion)
    const resubmitted = await submitRestoration('restore-resubmit', Number(returnedRestore.row_version))
    const approveRestore = () => transact(service => service.decidePrincipal(resubmitted.requestId, 'approve', reviewer,
      command('restore-approve', resubmitted.rowVersion, reviewToken)))
    await database.execute("UPDATE file_assets SET deleted_at=NULL WHERE id='dev132-conflicting-attachment'")
    await assert.rejects(approveRestore(), {code: 'WORKBENCH_SNAPSHOT_DRIFT'})
    assert.deepEqual(await attachmentState(), previousDeletion)
    await database.execute("UPDATE file_assets SET deleted_at=CURRENT_TIMESTAMP WHERE id='dev132-conflicting-attachment'")
    const approved = await approveRestore()
    assert.deepEqual(await approveRestore(), approved)
    assert.deepEqual(await attachmentState(), {deleted_at: null, deleted_reason: null})
    assert.equal(await parts.readWork(database, companyId, proposed.workId), null)
    assert.deepEqual((await readCurrentReviewTarget(database, partView)).attachments.map(file => file.id), [attachmentId])
    const upload = (attachmentId, fileName, prepare = true) => database.transaction(async tx => {
      const work = prepare && await new PartChangeWorkService(tx).preparePartWorkForEdit(editor, partNumber, attachmentId)
      const attachments = new AsyncMasterAttachmentRepository(tx, undefined, undefined, {
        companyId, principalId: editor.session.principalId, profileId: userId, profileVersion: 1
      })
      const file = await attachments.createMasterAttachment({attachmentId, entityType:'part_number', entityCode:partNumber,
        workId:work?.workId, uploadedBy:userId, documentCategory:'other', deferDriveSync:true,
        file:new File(['DEV-132 work-only contents'],fileName,{type:'text/plain'})})
      assert.equal(file.fileName, fileName)
      return parts.stageAttachmentChange(tx, {...work, kind:'add', attachmentId, reason:''})
    },{isolationLevel:'serializable'})
    const uploadId = 'dev132-pending-upload'
    const currentIds = async workId => (await readCurrentReviewTarget(database,{...partView,workId})).attachments.map(file=>file.id).sort()
    await assert.rejects(upload(uploadId,'tolerance.txt',false),/MASTER_ATTACHMENT_PART_WORK_REQUIRED/)
    const added = await upload(uploadId,'tolerance.txt')
    await assert.rejects(upload('dev132-upload-duplicate','Tolerance.txt'),{code:'WORKBENCH_SNAPSHOT_DRIFT'})
    assert.deepEqual(await currentIds(null),[attachmentId])
    assert.deepEqual(await currentIds(added.workId),[attachmentId,uploadId].sort())
    const submitAddition = (key,version) => edit(added.workId, (service, editCommand) => service.submitPrincipal(added.workId,editor,editCommand(key,version)))
    const queued = await submitAddition('upload-submit',added.rowVersion)
    const uploadReview = await database.queryOne('SELECT snapshot_payload FROM pdm_work_review_requests WHERE id=:id',{id:queued.requestId})
    const uploadTarget = uploadReview.snapshot_payload.targets.find(t=>t.targetKey===uploadReview.snapshot_payload.primaryTargetKey)
    assert.ok(uploadTarget.workspace.attachments.some(f=>f.id===uploadId && f.contentHash===uploadTarget.workspace.payload.attachmentAdditions[0].hash))
    await transact(service=>service.decidePrincipal(queued.requestId,'return_for_correction',reviewer,command('upload-return',queued.rowVersion,reviewToken)))
    assert.deepEqual(await currentIds(null),[attachmentId])
    const returnedUpload = await parts.readWork(database,companyId,added.workId)
    const resent = await submitAddition('upload-resubmit',Number(returnedUpload.row_version))
    const approveUpload = () => transact(service=>service.decidePrincipal(resent.requestId,'approve',reviewer,
      command('upload-approve',resent.rowVersion,reviewToken)))
    const appliedUpload = await approveUpload()
    assert.deepEqual(await approveUpload(),appliedUpload)
    assert.deepEqual(await currentIds(null),[attachmentId,uploadId].sort())
    const pixels = await sharp({create:{width:64,height:64,channels:3,background:'#123456'}}).png().toBuffer()
    const image = new File([pixels],'part.png',{type:'image/png'})
    const preview = (key, expectedRowVersion, expectedWorkVersion, file) => database.transaction(tx =>
      changePartPreview(tx,editor,{partNumber,expectedRowVersion,expectedWorkVersion,idempotencyKey:'dev132-preview-'+key,file}),
      {isolationLevel:'serializable'})
    const setting = () => database.queryOne('SELECT source_mode,file_asset_id,row_version FROM part_preview_settings WHERE company_id=:companyId AND part_number_id=:partId',{companyId,partId})
    assert.equal(await setting(),null)
    await assert.rejects(database.transaction(tx=>changePartPreview(tx,actor(userId,'qc-principal',[]),
      {partNumber,expectedRowVersion:0,expectedWorkVersion:null,idempotencyKey:'dev132-preview-denied',file:image}),
      {isolationLevel:'serializable'}),{status:403})
    assert.equal(await database.queryOne('SELECT id FROM part_change_works WHERE part_id=:partId',{partId}),null)
    const proposal = await preview('upload',0,null,image)
    assert.equal(proposal.staged,true)
    assert.equal(await setting(),null)
    assert.deepEqual(await preview('upload',0,null,image),proposal)
    await assert.rejects(preview('stale-work',0,null,image),{code:'WORKBENCH_ROW_VERSION_CONFLICT'})
    const previewSubmit = await edit(proposal.workId, (service, editCommand) => service.submitPrincipal(proposal.workId,editor,editCommand('preview-submit',proposal.workRowVersion)))
    await transact(service=>service.decidePrincipal(previewSubmit.requestId,'return_for_correction',reviewer,
      command('preview-return',previewSubmit.rowVersion,reviewToken)))
    assert.equal(await setting(),null)
    const previewReturned = await parts.readWork(database,companyId,proposal.workId)
    const replacement = await preview('replace',0,Number(previewReturned.row_version),image)
    const replaced = await parts.readWork(database,companyId,proposal.workId)
    assert.equal(replaced.proposed_payload.attachmentAdditions.length,1)
    assert.equal(Number(replacement.workRowVersion),Number(replaced.row_version))
    const previewResent = await edit(proposal.workId, (service, editCommand) => service.submitPrincipal(proposal.workId,editor,editCommand('preview-resubmit',Number(replaced.row_version))))
    await transact(service=>service.decidePrincipal(previewResent.requestId,'approve',reviewer,command('preview-approve',previewResent.rowVersion,reviewToken)))
    const effectiveCustom = await setting()
    assert.equal(effectiveCustom.source_mode,'custom_image')
    const reset = await preview('reset',Number(effectiveCustom.row_version),null)
    assert.deepEqual(await setting(),effectiveCustom)
    const resetSubmit = await edit(reset.workId, (service, editCommand) => service.submitPrincipal(reset.workId,editor,editCommand('reset-submit',reset.workRowVersion)))
    await database.execute('UPDATE part_preview_settings SET row_version=row_version+1 WHERE company_id=:companyId AND part_number_id=:partId',{companyId,partId})
    await assert.rejects(transact(service=>service.decidePrincipal(resetSubmit.requestId,'approve',reviewer,
      command('reset-approve',resetSubmit.rowVersion,reviewToken))),{code:'WORKBENCH_ROW_VERSION_CONFLICT'})
    assert.equal((await setting()).source_mode,'custom_image')
    await database.execute('UPDATE part_preview_settings SET row_version=row_version-1 WHERE company_id=:companyId AND part_number_id=:partId',{companyId,partId})
    await transact(service=>service.decidePrincipal(resetSubmit.requestId,'approve',reviewer,command('reset-approve',resetSubmit.rowVersion,reviewToken)))
    assert.equal((await setting()).source_mode,'auto')
    assert.equal((await setting()).file_asset_id,null)
    const abandoned = await upload('dev132-cancelled-upload','cancel.txt')
    await edit(abandoned.workId, (service, editCommand) => service.cancelPrincipal(abandoned.workId,editor,editCommand('upload-cancel',abandoned.rowVersion)))
    assert.deepEqual(await currentIds(null),[attachmentId,uploadId,effectiveCustom.file_asset_id].sort())
    const { part_root_id: rootId } = await database.queryOne('SELECT part_root_id FROM part_numbers WHERE id=:partId',{partId})
    const links = () => readPartRelationLinks(database,companyId,partId)
    const beforeLinks = await links()
    assert.ok(beforeLinks.length)
    const drawingNumberId = beforeLinks[0].drawingNumberId
    const matrix = await new RelationFormalAuthorityRepository(database).getMatrix({companyId,rootId})
    await assert.rejects(database.transaction(tx=>new RelationFormalAuthorityRepository(tx).removePairInClient(tx,
      {companyId,drawingNumberId,partNumberId:partId}),{isolationLevel:'serializable'}),{code:'WORKBENCH_SNAPSHOT_DRIFT'})
    await assert.rejects(database.transaction(tx=>new RelationFormalAuthorityRepository(tx).upsertPairInClient(tx,
      {companyId,drawingNumberId,partNumberId:partId,relationType:beforeLinks[0].relationType==='reference'?'manufacturing_basis':'reference',actorId:userId}),{isolationLevel:'serializable'}),{code:'WORKBENCH_SNAPSHOT_DRIFT'})
    await database.transaction(tx=>new RelationFormalAuthorityRepository(tx).upsertPairInClient(tx,
      {companyId,drawingNumberId,partNumberId:partId,relationType:beforeLinks[0].relationType,actorId:userId}),{isolationLevel:'serializable'})
    assert.deepEqual(await links(),beforeLinks)
    const request = {companyId,rootId,changes:[{drawingNumberId,partNumberId:partId,relationType:null}],
      ifMatch:matrix.matrixEtag,idempotencyKey:'dev132-proposed-relation'}
    const saveRelation = () => database.transaction(tx=>new RelationFormalAuthorityRepository(tx).applyMatrixPrincipal(request,editor),{isolationLevel:'serializable'})
    const relationSaved = await saveRelation()
    assert.deepEqual(await saveRelation(),relationSaved)
    assert.deepEqual(await links(),beforeLinks)
    assert.ok(relationSaved.matrix.pendingPartIds.includes(partId))
    assert.equal(relationSaved.matrix.cells.some(cell=>cell.partNumberId===partId && cell.drawingNumberId===drawingNumberId),false)
    const relationWork = await database.queryOne('SELECT id,row_version FROM part_change_works WHERE company_id=:companyId AND part_id=:partId',{companyId,partId})
    const relationSubmitted = await edit(relationWork.id, (service, editCommand) => service.submitPrincipal(relationWork.id,editor,editCommand('relation-submit',Number(relationWork.row_version))))
    const relationFrozen = await database.queryOne('SELECT snapshot_payload FROM pdm_work_review_requests WHERE id=:id',{id:relationSubmitted.requestId})
    assert.ok(relationFrozen.snapshot_payload.targets.some(target=>target.workspace.payload.relationChange))
    assert.equal(relationFrozen.snapshot_payload.matrix.cells.some(cell=>cell.partNumberId===partId && cell.drawingNumberId===drawingNumberId),false)
    await transact(service=>service.decidePrincipal(relationSubmitted.requestId,'return_for_correction',reviewer,
      command('relation-return',relationSubmitted.rowVersion,reviewToken)))
    assert.deepEqual(await links(),beforeLinks)
    const relationReturned = await parts.readWork(database,companyId,relationWork.id)
    const relationResent = await edit(relationWork.id, (service, editCommand) => service.submitPrincipal(relationWork.id,editor,editCommand('relation-resubmit',Number(relationReturned.row_version))))
    const approveRelation = () => transact(service=>service.decidePrincipal(relationResent.requestId,'approve',reviewer,
      command('relation-approve',relationResent.rowVersion,reviewToken)))
    const originalLinkType = beforeLinks[0].relationType === 'manufacturing_basis' ? 'primary_manufacturing' : 'reference'
    await database.execute('UPDATE drawing_part_links SET link_type=:type WHERE part_number_id=:partId AND drawing_number_id=:drawingNumberId',
      {partId,drawingNumberId,type:originalLinkType==='reference'?'primary_manufacturing':'reference'})
    await assert.rejects(approveRelation(),{code:'WORKBENCH_SNAPSHOT_DRIFT'})
    await database.execute('UPDATE drawing_part_links SET link_type=:type WHERE part_number_id=:partId AND drawing_number_id=:drawingNumberId',
      {partId,drawingNumberId,type:originalLinkType})
    const appliedRelation = await approveRelation()
    assert.deepEqual(await approveRelation(),appliedRelation)
    assert.equal((await links()).some(link=>link.drawingNumberId===drawingNumberId),false)
    if (process.env.DEV067_BROWSER === '1') {
      const current=await database.queryOne(`SELECT state.row_version, part.id
        FROM canonical_workbench_states state JOIN part_numbers part ON part.id=state.canonical_entity_id
        WHERE state.company_id=:companyId AND state.data_layer='part_formal' AND part.part_root_id=:rootId
        AND part.record_status='Released' AND part.id<>:partId
        AND NOT EXISTS (SELECT 1 FROM part_change_works w WHERE w.part_id=part.id)
        ORDER BY part.part_number LIMIT 1`, {companyId,rootId,partId})
      assert.ok(current,'expected an idle released sibling for the reviewer fixture')
      const pending=await transact(service=>service.createPrincipal(current.id,editor,command('067-open',Number(current.row_version))))
      const changed=await edit(pending.workId,(service,cmd)=>service.updatePrincipal(pending.workId,
        {...pending.payload,variantNote:'DEV067 pending review'},editor,cmd('067-update',pending.rowVersion)))
      const submitted=await edit(pending.workId,(service,cmd)=>service.submitPrincipal(pending.workId,editor,cmd('067-submit',changed.rowVersion)))
      assert.ok(submitted.requestId)
      return submitted.requestId
    }
  } finally {
    if (previousShared===undefined) delete process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED
    else process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED=previousShared
  }
}


// Extra reviewer fixture for the signed DEV067 browser. The repository QC
// company stays separate and supplies the cross-company denial case.
export async function createBrowserReview(database) {
  const companyId='company-jenfu', userId='dev067-author-user', partId='dev067-part'
  await database.execute("INSERT INTO users(id,display_name,role,company_id) VALUES (:userId,'DEV067 author','Engineer',:companyId)",{userId,companyId})
  await database.execute(`INSERT INTO principal_accounts
    (principal_id,pdm_user_id,company_id,employee_id,account_type,account_status,lifecycle_version,profile_version,system_role_enabled,minimum_assurance)
    VALUES ('dev067-author',:userId,:companyId,'dev067-employee','human_personal','active',1,1,true,'aal1')`,{userId,companyId})
  await database.execute(`INSERT INTO part_roots
    (id,company_id,root_code,core_name,item_kind,record_status,rule_version_id,created_by)
    VALUES ('dev067-root',:companyId,'A9067','DEV067 review','manufactured','Released','numbering-rule-v3-alpha-root',:userId)`,{companyId,userId})
  await database.execute(`INSERT INTO part_numbers
    (id,company_id,part_root_id,part_number,sequence_no,sequence_code,part_name,item_kind,record_status,rule_version_id,created_by)
    VALUES (:partId,:companyId,'dev067-root','A9067-P01',1,'01','DEV067 review','manufactured','Released','numbering-rule-v3-alpha-root',:userId)`,{partId,companyId,userId})
  await database.execute(`INSERT INTO pdm_workbench_aggregates (id,company_id,entity_type,canonical_entity_id)
    VALUES ('dev067-agg',:companyId,'part',:partId)`,{companyId,partId})
  await database.execute(`INSERT INTO canonical_workbench_states (id,company_id,entity_type,canonical_entity_id,data_layer,row_version)
    VALUES ('dev067-state',:companyId,'part',:partId,'part_formal',1)`,{companyId,partId})
  function actor(id, principalId, actions) {
    return {profile:{companyId,pdmUserId:id},session:{appId:'ai-pdm',contractVersion:'jenfu.ai-pdm-session.v2',principalId,sessionId:'dev132-'+id},
      permissions:{catalogVersion:'ai-pdm.role-policy.dev132-test',scopes:[['global',null]],
        permissions:Object.fromEntries(actions.map(action=>['action:'+action+':2',[[0,true,'role','dev132-fixture']]]))}}
  }
  const editor = actor(userId,'dev067-author',['numbering.attachments.manage','numbering.workspace.create','numbering.workspace.update','numbering.workspace.cancel','numbering.candidate.review.submit'])
  const transact = fn => database.transaction(tx => fn(new PartChangeWorkService(tx)),{isolationLevel:'serializable'})
  const token = await issueCanonicalWorkbenchContract(database,{companyId,actorId:userId})

  const command = (key,expectedRowVersion,contractToken=token) => ({idempotencyKey:'dev132-fields-'+key,expectedRowVersion,contractToken})
  const edit = (workId, fn) => database.transaction(async tx => {
    const scope = {companyId,kind:'part',workId}
    const lease = new WorkbenchEditLease(tx)
    const proof = await lease.forTerminalCommand(scope, editor, null, true)
    const result = await fn(new PartChangeWorkService(tx), (key,version) => ({...command(key,version),proof}))
    // A save retains ownership until leaving the editor. Terminal commands already release it.
    if ((await lease.read(scope, editor, proof)).owned) await lease.release(scope, editor, proof)
    return result
  },{isolationLevel:'serializable'})

  const previous=process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED
  process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED='1'
  try {
      const pending=await transact(service=>service.createPrincipal(partId,editor,command('067-open',1)))
      const changed=await edit(pending.workId,(service,cmd)=>service.updatePrincipal(pending.workId,
        {...pending.payload,variantNote:'DEV067 pending review'},editor,cmd('067-update',pending.rowVersion)))
      const submitted=await edit(pending.workId,(service,cmd)=>service.submitPrincipal(pending.workId,editor,cmd('067-submit',changed.rowVersion)))
      assert.ok(submitted.requestId)
      return submitted.requestId
  } finally {
    if(previous===undefined) delete process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED
    else process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED=previous
  }
}
