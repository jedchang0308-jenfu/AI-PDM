import assert from 'node:assert/strict';
import { createPlatformActorContext } from '../../src/lib/platform-command.ts';
import { getDrawingRecognitionPartWorkHandoffProjection, handoffDrawingRecognitionToPartWorks } from '../../src/lib/drawing-recognition-part-work-handoff.ts';
import { DrawingRecognitionAsyncRepository } from '../../src/lib/repositories/drawing-recognition-async-repository.ts';
import { PartChangeWorkAsyncRepository, validatePartChangePayload } from '../../src/lib/repositories/part-change-work-async-repository.ts';
import { splitPartWorkPayload } from '../../src/lib/part-work-attachment-changes.ts';
import { DrawingRevisionWorkAsyncRepository } from '../../src/lib/repositories/drawing-revision-work-async-repository.ts';
import { assertDrawingRecognitionSubmissionReady, assertReviewPackageRecognitionReady, buildReviewPackage, reviewDecisionBasisHash } from '../../src/lib/pdm-review-package.ts';
import { readDrawingRecognitionReviewProjections } from '../../src/lib/drawing-recognition-review-snapshot.ts';
import { isDrawingRecognitionPartWorkHandoffProjection } from '../../src/lib/drawing-recognition-review-projection.ts';
import { createDrawingRecognitionAmendment } from '../../src/lib/drawing-recognition.ts';

// Real native PostgreSQL, isolated test identity and compiled permission snapshot.
// The admitted snapshot seam is not evidence for login/token admission.
export async function checkRecognitionHandoffPostgres(database, owner, published, numbering) {
  const companyId = owner.companyId, actorId = owner.userId, partId = published.partId;
  const identity = await database.queryOne(`SELECT drawing.id AS drawing_id, drawing.formal_drawing_number_id AS number_id, revision.id AS revision_id
    FROM drawings drawing JOIN part_numbers part ON part.part_root_id=drawing.part_root_id AND part.company_id=drawing.company_id
    JOIN drawing_revisions revision ON revision.drawing_id=drawing.id AND revision.company_id=drawing.company_id AND revision.lifecycle_state='released'
    WHERE part.id=:partId AND part.company_id=:companyId LIMIT 1`, {partId,companyId});
  await database.execute(`INSERT INTO drawing_part_links(id,drawing_number_id,part_number_id,link_type,created_by)
    VALUES ('dev132-native-handoff-link',:drawingNumberId,:partId,'primary_manufacturing',:actorId)
    ON CONFLICT(drawing_number_id,part_number_id) DO UPDATE SET link_type='primary_manufacturing'`,
    {drawingNumberId:identity.number_id,partId,actorId});
  await database.execute(`INSERT INTO part_variant_attributes(id,part_number_id,material_label) VALUES ('dev132-native-material',:partId,'SUS304')
    ON CONFLICT(part_number_id) DO UPDATE SET material_label='SUS304',material_code=NULL`,{partId});
  const repo = new PartChangeWorkAsyncRepository(database);
  const formal = await database.queryOne("SELECT row_version FROM canonical_workbench_states WHERE canonical_entity_id=:partId AND data_layer='part_formal'",{partId});
  const created = await database.transaction(tx=>repo.create(tx,{companyId,partId,ownerUserId:actorId,expectedFormalRowVersion:Number(formal.row_version)}),{isolationLevel:'serializable'});
  const getWork = () => repo.readWork(database,companyId,created.workId);
  const initial = validatePartChangePayload(splitPartWorkPayload((await getWork()).proposed_payload).fields);
  await database.transaction(tx=>repo.update(tx,{companyId,workId:created.workId,expectedRowVersion:1,payload:{...initial,materialLabel:'SUS316'}}),{isolationLevel:'serializable'});
  const token = Buffer.from(JSON.stringify({type:'JENFU-AI-PDM-PRINCIPAL',version:2})).toString('base64url') + '.isolated-fixture';
  const verified = {session:{principalId:'qc-principal',employeeId:'qc-employee',identityIssuer:'fixture-issuer',identitySubject:'fixture-subject',
    contractVersion:'jenfu.ai-pdm-session.v2',appId:'ai-pdm',sessionId:'dev132-native-handoff-session',
    authEpoch:0,profileVersion:1,accountLifecycleVersion:1,authenticatedAt:'2026-12-11T00:00:00.000Z',
    issuedAt:'2026-12-11T00:00:00.000Z',expiresAt:new Date(Date.now()+3600000).toISOString(),assuranceLevel:'aal1'},
    profile:{companyId,pdmUserId:actorId},permissions:{catalogVersion:'dev132-native-fixture',scopes:[['global',null]],
      permissions:Object.fromEntries(['numbering.recognition.review','numbering.recognition.formalize','numbering.workspace.create','numbering.workspace.update'].map(code=>['action:'+code,[[0,true,'rd','dev132-fixture']]]))}};
  const actor = createPlatformActorContext({pdmUserId:actorId,organizationId:companyId,authorizationActor:{
    principalId:'qc-principal',employeeId:'qc-employee',identityIssuer:'fixture-issuer',identitySubject:'fixture-subject',localPrincipalId:actorId,companyId,sessionSchemaVersion:2}});
  async function session(id, unowned = false) {
    const basis = await new DrawingRecognitionAsyncRepository(database).readCurrentSourceBasis({companyId,sourceContextType:'drawing_revision',sourceContextId:identity.revision_id});
    await database.execute(`INSERT INTO drawing_recognition_sessions(id,company_id,source_context_type,source_context_id,source_lineage_key,
      drawing_id,drawing_revision_id,source_set_fingerprint,deduplication_key,status,created_by,initiator_principal_id)
      VALUES (:id,:companyId,'drawing_revision',:revisionId,:lineage,:drawingId,:revisionId,:fingerprint,:id,'review_ready',:actorId,'qc-principal')`,
      {id,companyId,revisionId:identity.revision_id,lineage:'drawing_revision:'+identity.revision_id,drawingId:identity.drawing_id,fingerprint:basis.sourceSetFingerprint,actorId});
    await database.execute(`INSERT INTO drawing_recognition_sources(id,session_id,company_id,file_asset_id,content_hash,file_name,file_ext,mime_type,
      file_size,source_role,sort_order,adapter_plan_json)
      VALUES (:sourceId,:id,:companyId,'dev132-handoff-source',:hash,'A0054-M01.SLDDRW','SLDDRW','application/octet-stream',0,'drawing_2d',0,'[]')`,{sourceId:id+'-source',id,companyId,hash:'a'.repeat(64)});
    await database.execute(`INSERT INTO drawing_recognition_candidates(id,session_id,company_id,category,field_key,field_label,proposed_value,
      normalized_value,proposed_owner_type,proposed_owner_id,applicability_scope,variant_status,confidence_band,review_state,group_key)
      VALUES (:candidateId,:id,:companyId,'part_attribute','material','材質','SUS304','SUS304','part_number',:candidateOwner,'per_part','changed','high',:reviewState,:id)`,
      {candidateId:id+'-candidate',id,companyId,candidateOwner:unowned?null:partId,reviewState:unowned?'proposed':'accepted'});
    return getDrawingRecognitionPartWorkHandoffProjection({sessionId:id,companyId,client:database});
  }
  async function apply(id, projection, faultInjector, ownerAssignments) {
    const request = new Request('https://ai-pdm.test/api/numbering/recognition-sessions/'+id+'/handoff', {method:'POST',headers:{cookie:'pdm_session='+token}});
    return handoffDrawingRecognitionToPartWorks({sessionId:id,companyId,actorId,expectedRowVersion:1,
      expectedSourceSetFingerprint:(await new DrawingRecognitionAsyncRepository(database).getProjection(id,companyId)).sourceSetFingerprint,
      expectedRelationScopeFingerprint:projection.applicationScope.relationScopeFingerprint,
      expectedWorkScopeFingerprint:projection.applicationScope.workScopeFingerprint,
      draft:{commonValues:[],overrides:[{partId,fieldKey:'material',intent:'value',value:'SUS304',conflictResolution:'use_recognition'}],ownerAssignments},
      metadata:{actor,idempotencyKey:id,principalRequest:{token},principalAuthorization:{request,
        routePath:'src/app/api/numbering/recognition-sessions/[sessionId]/handoff/route.ts',method:'POST',permissionCode:'numbering.recognition.formalize'},
        inVerifiedSnapshot:(_input,fn)=>database.transaction(tx=>fn(tx,verified),{isolationLevel:'serializable'})},client:database,faultInjector});
  }
  const restore = await session('dev132-pg-restore');
  const result = await apply('dev132-pg-restore',restore);
  assert.equal((await database.queryOne('SELECT actor_principal_id FROM drawing_recognition_formalization_events WHERE id=:id',{id:result.eventId})).actor_principal_id,verified.session.principalId);
  assert.equal(splitPartWorkPayload((await getWork()).proposed_payload).fields.materialLabel,'SUS304');
  const unlinked = await numbering.createNumberingRecord({companyId,createdBy:actorId,coreName:'RD original evidence without Part',
    itemKind:'manufactured',drawingPurposeCode:'M',drawingOnly:true});
  const drawing = unlinked.drawingWork;
  const drawingRepo = new DrawingRevisionWorkAsyncRepository(database);
  const dw = await drawingRepo.readWork(database,companyId,drawing.workId);
  const sourceBasis = await new DrawingRecognitionAsyncRepository(database).readCurrentSourceBasis({companyId,sourceContextType:'drawing_revision',sourceContextId:dw.revision_id});
  await database.execute(`INSERT INTO drawing_recognition_sessions(id,company_id,source_context_type,source_context_id,source_lineage_key,
    drawing_id,drawing_revision_id,source_set_fingerprint,deduplication_key,status,created_by,initiator_principal_id)
    VALUES ('dev132-pg-source-only',:companyId,'drawing_revision',:revisionId,:lineage,:drawingId,:revisionId,:fingerprint,'dev132-pg-source-only','review_ready',:actorId,'qc-principal')`,
    {companyId,revisionId:dw.revision_id,lineage:'drawing_revision:'+dw.revision_id,drawingId:drawing.drawingId,fingerprint:sourceBasis.sourceSetFingerprint,actorId});
  await database.execute(`INSERT INTO drawing_recognition_candidates(id,session_id,company_id,category,field_key,field_label,proposed_value,
    normalized_value,proposed_owner_type,applicability_scope,variant_status,confidence_band,review_state,group_key)
    VALUES ('dev132-pg-source-text','dev132-pg-source-only',:companyId,'part_attribute','material','材質','不鏽鋼SUS304','不鏽鋼SUS304','part_number','per_part','changed','high','proposed','dev132-pg-source')`,{companyId});
  const sourceEnvelope = await database.transaction(async tx => {
    await assertDrawingRecognitionSubmissionReady(tx,{companyId,drawingId:drawing.drawingId,revisionId:dw.revision_id});
    const basis = {payload:dw.proposed_payload,revisionId:dw.revision_id,claimId:dw.target_claim_id,workRowVersion:Number(dw.row_version)};
    return buildReviewPackage(tx,{companyId,requestKind:'drawing_revision',entityType:'drawing',canonicalEntityId:drawing.drawingId,
      workId:dw.id,branchId:dw.branch_id,decisionBasis:{...basis,hash:reviewDecisionBasisHash(basis)}});
  },{isolationLevel:'serializable'});
  assertReviewPackageRecognitionReady(sourceEnvelope);
  const sourceSnapshot = sourceEnvelope.targets.find(target=>target.scope==='submitted').workspace.recognition;
  assert.equal(sourceSnapshot.session.evidenceOnly,true);
  assert.equal(sourceSnapshot.candidateDecisions[0].proposedValue,'不鏽鋼SUS304');
  assert.equal(sourceSnapshot.session.status,'review_ready');
  assert.equal(sourceEnvelope.matrix.parts.length,0);
  assert.equal(result.targets.find(target=>target.partId===partId).result,'updated');
  assert.deepEqual(await database.queryOne(`SELECT before_value,after_value FROM drawing_recognition_formalization_links
    WHERE event_id=:id AND target_id=:partId`,{id:result.eventId,partId}),{before_value:'SUS316',after_value:'SUS304'});
  const noOp = await session('dev132-pg-noop');
  assert.equal((await apply('dev132-pg-noop',noOp)).workMutationCount,0);
  const drift = await session('dev132-pg-drift');
  let work = await getWork();
  await database.transaction(tx=>repo.update(tx,{companyId,workId:created.workId,expectedRowVersion:Number(work.row_version),payload:{...initial,materialLabel:'SUS430'}}),{isolationLevel:'serializable'});
  await assert.rejects(()=>apply('dev132-pg-drift',drift),error=>error.code==='RECOGNITION_HANDOFF_WORK_CONFLICT');
  assert.equal(splitPartWorkPayload((await getWork()).proposed_payload).fields.materialLabel,'SUS430');
  const rollback = await session('dev132-pg-rollback');
  work = await getWork();
  await assert.rejects(()=>apply('dev132-pg-rollback',rollback,point=>{if(point==='before_session')throw new Error('DEV132_PG_ROLLBACK');}),/DEV132_PG_ROLLBACK/);
  assert.deepEqual(await getWork(),work);
  assert.equal(Number((await database.queryOne("SELECT COUNT(*) count FROM drawing_recognition_formalization_events WHERE session_id='dev132-pg-rollback'")).count),0);
  const lateId = 'dev132-pg-controlled-late';
  const late = await session(lateId,true);
  assert.equal((await database.queryOne('SELECT lifecycle_state FROM drawing_revisions WHERE id=:id',{id:identity.revision_id})).lifecycle_state,'released');
  const beforeCandidate = await database.queryOne('SELECT * FROM drawing_recognition_candidates WHERE id=:id',{id:lateId+'-candidate'});
  const ownerAssignments = [{candidateId:lateId+'-candidate',partId}];
  const preview = await getDrawingRecognitionPartWorkHandoffProjection({sessionId:lateId,companyId,client:database,
    draft:{commonValues:[],overrides:[],ownerAssignments}});
  assert.equal(preview.ownerConflicts.length,0);
  assert.equal((await getWork()).row_version,work.row_version);
  await apply(lateId,late,undefined,ownerAssignments);
  assert.equal(splitPartWorkPayload((await getWork()).proposed_payload).fields.materialLabel,'SUS304');
  assert.deepEqual(await database.queryOne('SELECT * FROM drawing_recognition_candidates WHERE id=:id',{id:lateId+'-candidate'}),beforeCandidate);
  assert.equal((await database.queryOne('SELECT lifecycle_state FROM drawing_revisions WHERE id=:id',{id:identity.revision_id})).lifecycle_state,'released');
  const readLateSnapshot = async () => [...(await readDrawingRecognitionReviewProjections(database,{companyId,
    targets:[{drawingId:identity.drawing_id,revisionId:identity.revision_id}],selection:'formalized'})).values()].find(value=>value.session.id===lateId);
  const lateSnapshot = await readLateSnapshot();
  assert.ok(lateSnapshot);
  assert.equal(lateSnapshot.candidateDecisions[0].proposedOwnerId,null,'source candidate is preserved');
  assert.equal(lateSnapshot.fields[0].blockingReason,null,'effective ownership comes from the exact handoff');
  assert.equal(lateSnapshot.handoff.ownerAssignments[0].partId,partId);
  assert.equal(lateSnapshot.handoff.ownerAssignments[0].candidateId,lateId+'-candidate');
  assert.equal(isDrawingRecognitionPartWorkHandoffProjection(lateSnapshot.handoff),true);
  assert.equal(isDrawingRecognitionPartWorkHandoffProjection({...lateSnapshot.handoff,
    ownerAssignments:[{...lateSnapshot.handoff.ownerAssignments[0],recordStatus:''}]}),false);
  await database.transaction(async tx=>{
    await tx.execute('DELETE FROM drawing_part_links WHERE drawing_number_id=:id AND part_number_id=:partId',{id:identity.number_id,partId});
    const withoutLiveLink = [...(await readDrawingRecognitionReviewProjections(tx,{companyId,
      targets:[{drawingId:identity.drawing_id,revisionId:identity.revision_id}],selection:'formalized'})).values()].find(value=>value.session.id===lateId);
    assert.deepEqual(withoutLiveLink.handoff,lateSnapshot.handoff);
    assert.equal(withoutLiveLink.fields[0].blockingReason,null,'historical ownership is not rebuilt from current relations');
    // Restore within this isolated fixture transaction for the remaining Draft case.
    await tx.execute(`INSERT INTO drawing_part_links(id,drawing_number_id,part_number_id,link_type,created_by)
      VALUES ('dev132-native-handoff-link',:drawingNumberId,:partId,'primary_manufacturing',:actorId)`,
      {drawingNumberId:identity.number_id,partId,actorId});
  },{isolationLevel:'serializable'});
  const lateSession = await database.queryOne('SELECT row_version FROM drawing_recognition_sessions WHERE id=:id',{id:lateId});
  const amendmentRequest = new Request('https://ai-pdm.test/api/numbering/recognition-sessions/'+lateId+'/amendments', {method:'POST',headers:{cookie:'pdm_session='+token}});
  const amendmentInput = {sessionId:lateId,companyId,actorId,roles:['rd'],expectedRowVersion:Number(lateSession.row_version),destination:'part_work',client:database,
    metadata:{actor,idempotencyKey:lateId+'-amendment',principalRequest:{token},principalAuthorization:{request:amendmentRequest,
      routePath:'src/app/api/numbering/recognition-sessions/[sessionId]/amendments/route.ts',method:'POST',permissionCode:'numbering.recognition.review'},
      inVerifiedSnapshot:(_input,fn)=>database.transaction(tx=>fn(tx,verified),{isolationLevel:'serializable'})}};
  await assert.rejects(()=>createDrawingRecognitionAmendment({...amendmentInput,destination:undefined}),error=>error.code==='RECOGNITION_SESSION_NOT_REVIEWABLE');
  const amendment = await createDrawingRecognitionAmendment(amendmentInput);
  assert.equal(amendment.session.evidenceOriginSessionId,lateId);
  assert.equal(amendment.session.status,'ready_to_formalize');
  assert.equal((await createDrawingRecognitionAmendment(amendmentInput)).session.id,amendment.session.id,'same receipt reuses the private successor');
  const amendmentProjection = await new DrawingRecognitionAsyncRepository(database).getProjection(amendment.session.id,companyId);
  assert.equal(amendmentProjection.candidates[0].proposedOwnerId,null);
  await assert.rejects(()=>new DrawingRecognitionAsyncRepository(database).saveDecisions({sessionId:amendment.session.id,companyId,actorId,
    actorPrincipalId:verified.session.principalId,expectedRowVersion:1,decisions:[{candidateId:amendmentProjection.candidates[0].id,action:'accept'}]}),error=>error.code==='RECOGNITION_SESSION_NOT_REVIEWABLE');
  await new DrawingRecognitionAsyncRepository(database).cancelAmendment({sessionId:amendment.session.id,companyId,actorId,expectedRowVersion:1});
  assert.deepEqual(await database.queryOne('SELECT * FROM drawing_recognition_candidates WHERE id=:id',{id:lateId+'-candidate'}),beforeCandidate);
  work = await getWork();
  await database.transaction(tx=>repo.update(tx,{companyId,workId:created.workId,expectedRowVersion:Number(work.row_version),payload:{...initial,materialLabel:'SUS430'}}),{isolationLevel:'serializable'});
  await database.execute("UPDATE part_numbers SET record_status='Draft' WHERE id=:partId",{partId});
  await database.execute("DELETE FROM canonical_workbench_states WHERE canonical_entity_id=:partId AND data_layer='part_formal'",{partId});
  const draft = await session('dev132-pg-draft');
  assert.ok(draft.applicationScope.eligibleParts.some(part=>part.id===partId));
  assert.equal((await apply('dev132-pg-draft',draft)).targets.find(target=>target.partId===partId).result,'updated');
  assert.equal(splitPartWorkPayload((await getWork()).proposed_payload).fields.materialLabel,'SUS304');
}
