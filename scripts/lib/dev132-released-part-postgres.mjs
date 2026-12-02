import assert from 'node:assert/strict'
import { PartChangeWorkService } from '../../src/lib/part-change-work.ts'
import { PartChangeWorkAsyncRepository } from '../../src/lib/repositories/part-change-work-async-repository.ts'
import { expectedWorkbenchAuthorityCommit, issueCanonicalWorkbenchContract } from '../../src/lib/pdm-workbench-authority-control.ts'

// Called after the real first-release transaction in the disposable cluster.
export async function checkReleasedPartEdit(database, numbering, { companyId, userId }, { partId }) {
  const parts = new PartChangeWorkAsyncRepository(database)
  const original = await parts.readPart(database, companyId, partId)
  const { part_number: partNumber } = await database.queryOne('SELECT part_number FROM part_numbers WHERE id=:partId', { partId })
  assert.equal(original.record_status, 'Released')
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
    return {profile:{companyId,pdmUserId:id},session:{appId:'ai-pdm',contractVersion:'jenfu.ai-pdm-session.v2',principalId},
      permissions:{catalogVersion:'ai-pdm.role-policy.dev132-test',scopes:[['global',null]],
        permissions:Object.fromEntries(actions.map(action=>['action:'+action+':2',[[0,true,'role','dev132-fixture']]]))}}
  }
  const editor = actor(userId,'qc-principal',['numbering.workspace.create','numbering.workspace.update','numbering.workspace.cancel','numbering.candidate.review.submit'])
  const reviewer = actor(reviewerId,'qc-dev132-review-principal',['approval.request.decide','approval.inbox.view'])
  const transact = fn => database.transaction(tx => fn(new PartChangeWorkService(tx)),{isolationLevel:'serializable'})
  const token = await issueCanonicalWorkbenchContract(database,{companyId,actorId:userId})
  const reviewToken = await issueCanonicalWorkbenchContract(database,{companyId,actorId:reviewerId})
  const command = (key,expectedRowVersion,contractToken=token) => ({idempotencyKey:'dev132-fields-'+key,expectedRowVersion,contractToken})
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
  const first = await transact(service=>service.updatePrincipal(initial.workId,revised,editor,command('first',initial.rowVersion)))
  const updateNote = {...revised,variantNote:'Awaiting review'}
  const second = await transact(service=>service.updatePrincipal(initial.workId,updateNote,editor,command('second',first.rowVersion)))
  assert.equal(first.workId,second.workId)
  await before()
  const previousShared = process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED
  process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED='1'
  try {
    const submit = (key,version) => transact(service=>service.submitPrincipal(initial.workId,editor,command(key,version)))
    const firstReview = await submit('submit',second.rowVersion)
    await before()
    await assert.rejects(transact(service=>service.decidePrincipal(firstReview.requestId,'approve',editor,
      command('forbidden',firstReview.rowVersion))),{status:403})
    await transact(service=>service.decidePrincipal(firstReview.requestId,'return_for_correction',reviewer,
      command('return',firstReview.rowVersion,reviewToken)))
    await before()
    const returned = await parts.readWork(database,companyId,initial.workId)
    assert.deepEqual(returned.proposed_payload,updateNote)
    const corrected = {...updateNote,variantNote:'Reviewed note'}
    const ready = await transact(service=>service.updatePrincipal(initial.workId,corrected,editor,command('correct',Number(returned.row_version))))
    const finalReview = await submit('resubmit',ready.rowVersion)
    await before()
    const approve = () => transact(service=>service.decidePrincipal(finalReview.requestId,'approve',reviewer,
      command('approve',finalReview.rowVersion,reviewToken)))
    const result = await approve()
    assert.deepEqual(await approve(),result)
    assert.deepEqual(await currentValues(),[corrected.partName,corrected.customSpecification,corrected.variantNote,'Released'])
    assert.equal(await parts.readWork(database,companyId,initial.workId),null)
    const snapshots = await database.query('SELECT before_payload,after_payload FROM part_approved_change_snapshots WHERE part_id=:partId AND approval_context->>\'requestId\'=:id',
      {partId,id:finalReview.requestId})
    assert.equal(snapshots.length,1)
    assert.equal(snapshots[0].before_payload.partName,original.part_name)
    assert.deepEqual(snapshots[0].after_payload,corrected)
    const next = await transact(service=>service.createPrincipal(partId,editor,command('cancel-open',Number(formalVersion)+1),
      {...corrected,variantNote:'Cancel this edit'}))
    await transact(service=>service.cancelPrincipal(next.workId,editor,command('cancel',next.rowVersion)))
    assert.equal(await parts.readWork(database,companyId,next.workId),null)
    assert.deepEqual(await currentValues(),[corrected.partName,corrected.customSpecification,corrected.variantNote,'Released'])
  } finally {
    if (previousShared===undefined) delete process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED
    else process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED=previousShared
  }
}
