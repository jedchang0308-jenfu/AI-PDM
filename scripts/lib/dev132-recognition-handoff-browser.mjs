import assert from 'node:assert/strict';
import { createFixtureDatabase, ids } from '../qc-dev-087-fixtures.mjs';
import { createAsyncDatabaseClient } from '../../src/lib/db-async-provider.ts';
import { createPlatformActorContext } from '../../src/lib/platform-command.ts';
import { DrawingRecognitionAsyncRepository } from '../../src/lib/repositories/drawing-recognition-async-repository.ts';
import { getDrawingRecognitionPartWorkHandoffProjection, handoffDrawingRecognitionToPartWorks } from '../../src/lib/drawing-recognition-part-work-handoff.ts';
import { sha256Canonical } from '../../src/lib/drawing-recognition-hash.ts';

// Mounted application UI -> captured HTTP body -> real domain transaction -> persisted readback.
// The transport and historical SQLite identity are fixtures; this is not Principal/Next-route acceptance.
export async function checkRecognitionHandoff(page, origin, work, mode, screenshotPath) {
  const db = createFixtureDatabase({ canonical: true });
  const client = createAsyncDatabaseClient({ kind: 'sqlite', database: db });
  const actor = createPlatformActorContext({ pdmUserId: ids.owner, organizationId: ids.company,
    roles: ['Engineer'], scopes: ['numbering.recognition.formalize'], requestId: 'dev132-browser', correlationId: 'dev132-browser' });
  const sessionId = 'dev132-browser-handoff';
  const revisionId = 'dev132-browser-source-revision';
  const workId = 'dev132-browser-part-work';
  const requests = [];
  let failure;
  try {
    db.prepare(`INSERT INTO platform_principal_mappings(platform_principal_id,pdm_user_id,mapping_source,mapping_status)
      VALUES (?,?,'current_pdm','active')`).run(actor.principalId, ids.owner);
    db.prepare(`INSERT INTO platform_organization_mappings(platform_organization_id,pdm_company_id,mapping_source,mapping_status)
      VALUES ('dev132-browser-organization',?,'current_pdm','active')`).run(ids.company);
    db.prepare("INSERT INTO part_variant_attributes(part_number_id,material_label) VALUES (?, 'SUS201')").run(ids.part);
    const payload = { partName: '本體_BS_右_Xx5', itemKind: 'manufactured', customSpecification: '保留規格', isUniversal: false,
      materialCode: null, materialLabel: 'SUS316', colorCode: null, colorLabel: null, surfaceTreatment: null, variantNote: null };
    db.prepare(`INSERT INTO part_change_works(id,company_id,part_id,owner_user_id,proposed_payload,base_formal_row_version,base_hash,row_version)
      VALUES (?,?,?,?,?,1,?,1)`).run(workId, ids.company, ids.part, ids.owner, JSON.stringify(payload), sha256Canonical(payload));
    db.prepare(`INSERT INTO canonical_workbench_states(id,company_id,entity_type,canonical_entity_id,data_layer,work_id,handling)
      VALUES ('dev132-browser-part-state',?,'part',?,'part_work',?,'owner')`).run(ids.company, ids.part, workId);
    db.prepare(`INSERT INTO drawing_revisions(id,company_id,drawing_id,revision,lifecycle_state,created_by)
      VALUES (?,?,?,'2.1','preparing',?)`).run(revisionId, ids.company, ids.drawing, ids.owner);
    for (const file of work.files) {
      const hash = sha256Canonical(file.id);
      db.prepare(`INSERT INTO file_assets(id,file_name,file_ext,mime_type,file_size,content_hash,linked_entity_type,linked_entity_id)
        VALUES (?,?,?,'application/octet-stream',1,?,'drawing_revision',?)`).run(file.id,file.file_name,file.file_ext,hash,revisionId);
      db.prepare(`INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role,role_source,is_primary)
        VALUES (?,?,?,?,?,'system',1)`).run('binding-' + file.id,ids.company,revisionId,file.id,file.role);
    }
    const sourceBasis = await new DrawingRecognitionAsyncRepository(client).readCurrentSourceBasis({companyId:ids.company,sourceContextType:'drawing_revision',sourceContextId:revisionId});
    db.prepare(`INSERT INTO drawing_recognition_sessions(id,company_id,source_context_type,source_context_id,source_lineage_key,drawing_id,drawing_revision_id,
      source_set_fingerprint,deduplication_key,status,created_by)
      VALUES (?,?,'drawing_revision',?,?,?,?,?,'dev132-browser-session','review_ready',?)`)
      .run(sessionId, ids.company, revisionId, 'drawing_revision:' + revisionId, ids.drawing, revisionId, sourceBasis.sourceSetFingerprint, ids.owner);
    for (const file of work.files) {
      db.prepare(`INSERT INTO drawing_recognition_sources(id,session_id,company_id,file_asset_id,content_hash,file_name,file_ext,mime_type,file_size,source_role,sort_order)
        VALUES (?,?,?,?,?,?,?,'application/octet-stream',1,?,0)`)
        .run('source-' + file.id,sessionId,ids.company,file.id,sha256Canonical(file.id),file.file_name,file.file_ext,file.role);
    }
    for (const [index, value] of (['source_choice','zero_parts'].includes(mode) ? ['SUS304', 'TBD'] : ['SUS304']).entries()) {
      db.prepare(`INSERT INTO drawing_recognition_candidates(id,session_id,company_id,category,field_key,field_label,proposed_value,
        normalized_value,applicability_scope,variant_status,confidence_band,review_state,group_key)
        VALUES (?,?,?,'part_attribute','material','材質',?,?,'overall','changed','high','accepted',?)`)
        .run('candidate-' + index, sessionId, ids.company, value, value, 'group-' + index);
    }
    if (['assign_owner','controlled_source'].includes(mode)) db.prepare("UPDATE drawing_recognition_candidates SET proposed_owner_type='part_number',proposed_owner_id=NULL,applicability_scope='per_part',review_state='proposed'").run();
    if (mode === 'controlled_source') db.prepare("UPDATE drawing_revisions SET lifecycle_state='rd_controlled',controlled_at=CURRENT_TIMESTAMP WHERE id=?").run(revisionId);
    if (mode === 'zero_parts') db.prepare("UPDATE drawing_part_links SET link_type='reference' WHERE drawing_number_id=?").run(ids.drawingNumber);
    async function projection(id = sessionId) {
      return { session: { ...await new DrawingRecognitionAsyncRepository(client).getProjection(id, ids.company),
        ...await getDrawingRecognitionPartWorkHandoffProjection({ sessionId:id, companyId: ids.company, client }) }, meta: { contractToken: 'fixture-contract' } };
    }
    if (mode === 'reopen') {
      const before = (await projection()).session;
      await handoffDrawingRecognitionToPartWorks({sessionId,companyId:ids.company,actorId:ids.owner,expectedRowVersion:before.rowVersion,
        expectedSourceSetFingerprint:before.sourceSetFingerprint,expectedRelationScopeFingerprint:before.applicationScope.relationScopeFingerprint,
        expectedWorkScopeFingerprint:before.applicationScope.workScopeFingerprint,
        draft:{commonValues:[],overrides:[{partId:ids.part,fieldKey:'material',intent:'value',value:'SUS304',conflictResolution:'use_recognition'}]},
        metadata:{actor,idempotencyKey:'dev132-browser-initial'},access:{canCreate:true,canUpdate:true,canEditNonOwned:false},client});
    }
    await page.route('**/api/pdm/drawing-revision-works/work', route => route.fulfill({ json: { data: { ...work, revisionId,
      ...(mode==='controlled_source'?{readonly:true,interaction:{mode:'owner_edit',basisState:'current',canMutateContent:false,canSubmit:false,canCancel:false,canApprove:false,canReturn:false,reasonCode:null}}:{}) }, meta: { contractToken: 'fixture-contract' } } }));
    await page.route('**/api/numbering/**/recognition-session', async route => {
      const body = await projection();
      // The summary endpoint carries the source IDs separately from full evidence.
      body.session.sourceAssetIds = body.session.sources.map(source => source.fileAssetId);
      await route.fulfill({ json: body });
    });
    await page.route('**/api/numbering/recognition-sessions/' + sessionId, async route => route.fulfill({ json: await projection() }));
    await page.route('**/api/numbering/recognition-sessions/' + sessionId + '/amendments', async route => {
      const successor = await new DrawingRecognitionAsyncRepository(client).createSession({companyId:ids.company,actorId:ids.owner,
        sourceContextType:'drawing_revision',sourceContextId:revisionId,drawingId:ids.drawing,drawingRevisionId:revisionId,
        sessionPurpose:'amendment',supersedesSessionId:sessionId,evidenceOriginSessionId:sessionId});
      await page.route('**/api/numbering/recognition-sessions/' + successor.id, async next => next.fulfill({json:await projection(successor.id)}));
      await route.fulfill({json:{session:successor}});
    });
    await page.route('**/api/numbering/recognition-sessions/' + sessionId + '/decisions', async route => {
      const body = route.request().postDataJSON();
      const session = await new DrawingRecognitionAsyncRepository(client).saveDecisions({sessionId,companyId:ids.company,actorId:ids.owner,
        expectedRowVersion:body.expectedRowVersion,decisions:body.decisions});
      await route.fulfill({json:{session}});
    });
    await page.route('**/api/numbering/recognition-sessions/' + sessionId + '/handoff', async route => {
      const body = route.request().postDataJSON();
      try {
        const draft = {commonValues:body.commonValues,overrides:body.overrides,ownerAssignments:body.ownerAssignments};
        if (body.previewOnly) {
          const preview = await getDrawingRecognitionPartWorkHandoffProjection({sessionId,companyId:ids.company,client,draft,
            expected:{rowVersion:body.expectedRowVersion,sourceSetFingerprint:body.expectedSourceSetFingerprint,
              relationScopeFingerprint:body.expectedRelationScopeFingerprint,workScopeFingerprint:body.expectedWorkScopeFingerprint}});
          assert.equal(db.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events").get().count,0);
          return await route.fulfill({json:{preview}});
        }
        requests.push(body);
        const handoff = await handoffDrawingRecognitionToPartWorks({ sessionId, companyId: ids.company, actorId: ids.owner,
          ...body, draft,
          metadata: { actor, idempotencyKey: route.request().headers()['idempotency-key'] },
          access: { canCreate: true, canUpdate: true, canEditNonOwned: false }, client });
        await route.fulfill({ json: { handoff } });
      } catch (error) {
        failure = error;
        await route.fulfill({ status: error.httpStatus ?? 409, json: { error: { code: error.code, message: error.message } } });
      }
    });
    await page.goto(origin + '/?part-sync=1&view=two-d');
    const save = page.getByRole('button', { name: '儲存並帶入料號工作', exact: true });
    if (mode === 'reopen') {
      const edit = page.getByRole('button',{name:'編輯辨識',exact:true});
      await edit.waitFor();
      assert.equal(await page.getByLabel('材質帶入值',{exact:true}).getAttribute('readonly'),'');
      assert.equal(await save.count(),0);
      await edit.click();
      await save.waitFor();
      assert.equal(await page.getByLabel('材質帶入值',{exact:true}).getAttribute('readonly'),null);
      const successor = db.prepare("SELECT evidence_origin_session_id FROM drawing_recognition_sessions WHERE session_purpose='amendment'").get();
      assert.equal(successor.evidence_origin_session_id,sessionId);
      assert.equal(db.prepare('SELECT COUNT(*) count FROM drawing_recognition_formalization_events').get().count,1);
      if (screenshotPath) await page.locator('[data-recognition-field-key="material"]').screenshot({path:screenshotPath});
      return {mode,eventCount:1,newAmendment:true};
    }
    if (mode === 'zero_parts') await page.getByText('辨識原文已儲存',{exact:true}).waitFor();
    else await save.waitFor();
    if (['assign_owner','controlled_source'].includes(mode)) {
      if(mode==='controlled_source') assert.equal(await page.getByRole('button',{name:'上傳 PDF 以辨識圖框與文字',exact:true}).count(),0);
      await page.getByLabel('材質 SUS304適用料號',{exact:true}).selectOption(ids.part);
      await page.getByLabel('A0002-P01 材質工作值衝突').waitFor();
      const owner = db.prepare("SELECT proposed_owner_id,review_state FROM drawing_recognition_candidates WHERE id='candidate-0'").get();
      assert.equal(owner.proposed_owner_id,null);
      assert.equal(owner.review_state,'proposed');
    }
    if (mode === 'zero_parts') {
      assert.equal(await page.getByLabel('材質帶入值',{exact:true}).inputValue(),'SUS304 ／ TBD');
      assert.equal(await save.count(),0);
      await page.reload();
      await page.getByText('辨識原文已儲存',{exact:true}).waitFor();
      assert.equal(await page.getByLabel('材質帶入值',{exact:true}).inputValue(),'SUS304 ／ TBD');
      if (screenshotPath) await page.locator('[data-recognition-field-key="material"]').screenshot({path:screenshotPath});
      assert.equal(requests.length,0);
      assert.equal(db.prepare('SELECT COUNT(*) count FROM drawing_recognition_formalization_events').get().count,0);
      return {mode,rawValues:'SUS304 / TBD',eligiblePartCount:0};
    }
    if (mode === 'source_choice') await page.getByLabel('共用 材質辨識選值').selectOption('TBD');
    const conflict = page.getByLabel('A0002-P01 材質工作值衝突');
    await conflict.waitFor();
    assert.equal(await save.isDisabled(), true, 'no unresolved work conflict can be submitted');
    const choice = mode === 'keep_work' ? 'keep_work' : 'use_recognition';
    await conflict.selectOption(choice);
    assert.equal(await save.isEnabled(), true);
    await conflict.scrollIntoViewIfNeeded();
    const dimensions = await page.evaluate(() => ({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
    assert.ok(dimensions.scroll <= dimensions.viewport + 1, JSON.stringify(dimensions));
    if (screenshotPath) await page.locator('[data-recognition-field-key="material"]').screenshot({path:screenshotPath});
    if (mode === 'stale_work') {
      db.prepare("UPDATE part_change_works SET proposed_payload=json_set(proposed_payload,'$.materialLabel','SUS430'),row_version=row_version+1 WHERE id=?").run(workId);
    }
    await Promise.all([page.waitForResponse(response => response.url().endsWith('/handoff')), save.click()]);
    await page.waitForTimeout(100);
    const stored = JSON.parse(db.prepare('SELECT proposed_payload FROM part_change_works WHERE id=?').get(workId).proposed_payload);
    assert.equal(stored.customSpecification, '保留規格');
    const override = requests[0].overrides.find(entry => entry.partId === ids.part && entry.fieldKey === 'material');
    assert.equal(override.conflictResolution, choice);
    if (['assign_owner','controlled_source'].includes(mode)) {
      assert.deepEqual(requests[0].ownerAssignments,[{candidateId:'candidate-0',partId:ids.part}]);
      assert.equal(db.prepare("SELECT proposed_owner_id FROM drawing_recognition_candidates WHERE id='candidate-0'").get().proposed_owner_id,null);
    }
    assert.ok(requests[0].expectedWorkScopeFingerprint);
    if (mode === 'stale_work') {
      assert.equal(failure?.code, 'RECOGNITION_HANDOFF_WORK_CONFLICT');
      assert.equal(stored.materialLabel, 'SUS430');
      assert.equal(db.prepare('SELECT COUNT(*) count FROM drawing_recognition_formalization_events').get().count, 0);
      await page.getByRole('alert').filter({ hasText: '料號工作已更新' }).waitFor();
    } else {
      assert.equal(failure, undefined);
      assert.equal(stored.materialLabel, mode === 'keep_work' ? 'SUS316' : mode === 'source_choice' ? 'TBD' : 'SUS304');
      assert.equal(db.prepare('SELECT COUNT(*) count FROM drawing_recognition_formalization_events').get().count, 1);
    }
    return { mode, persistedMaterial: stored.materialLabel, transmittedResolution: override.conflictResolution };
  } finally {
    await page.unrouteAll({ behavior: 'wait' });
    await client.close();
    db.close();
  }
}
