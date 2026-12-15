import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { IndependentBomService } from '../../src/lib/independent-bom/service.ts';
import { IndependentBomCadService } from '../../src/lib/independent-bom/cad-source.ts';
import { WorkbenchEditLease } from '../../src/lib/workbench-edit-lease.ts';

export async function checkIndependentBomCad(admin, database) {
  const checks = [];
  await admin.query(`SET ROLE jenfu_ai_pdm_migrator;
    ALTER TABLE ai_pdm_core.drawing_assembly_packages ADD COLUMN status text,ADD COLUMN archive_sha256 text,
      ADD COLUMN main_entry_key text,ADD COLUMN selection_version integer DEFAULT 1,ADD COLUMN manifest_json text,
      ADD COLUMN active_at timestamptz,ADD COLUMN superseded_at timestamptz,ADD COLUMN file_name text,
      ADD COLUMN created_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    ALTER TABLE ai_pdm_core.drawing_assembly_analysis ADD COLUMN result_digest text,ADD COLUMN parser_version text;
    CREATE TABLE ai_pdm_core.drawing_revisions(id text PRIMARY KEY,company_id text,drawing_id text,revision text);
    CREATE TABLE ai_pdm_core.drawings(id text PRIMARY KEY,company_id text,drawing_number text);
    INSERT INTO ai_pdm_core.drawings VALUES('cad-drawing','company','A0200-M01');
    INSERT INTO ai_pdm_core.drawing_revisions VALUES('cad-revision','company','cad-drawing','0.1');
    INSERT INTO ai_pdm_core.part_numbers VALUES('cad-mother','company','A0200-P01','CAD 母件','Draft');
    GRANT SELECT ON ai_pdm_core.drawing_revisions,ai_pdm_core.drawings TO jenfu_ai_pdm_runtime;
    GRANT UPDATE ON ai_pdm_core.drawing_assembly_packages,ai_pdm_core.drawing_assembly_analysis TO jenfu_ai_pdm_runtime;
    RESET ROLE;`);
  const manifest = { version: 1, sha256: 'archive-original', entries: [
    { entryKey: 'main', windowsKey: 'main.sldasm' }, { entryKey: 'gear-file', windowsKey: 'gear.sldprt' },
    { entryKey: 'unpaired-file', windowsKey: 'bracket.sldprt' }] };
  const row = (id, partId) => ({ rowKey: id, parentKey: 'main', entryKey: id === 'gear' ? 'gear-file' : 'unpaired-file',
    occurrenceKey: 'main/' + id + '-1', configuration: '預設', cadPartNumber: partId ? 'A0101-P01' : null,
    componentName: id, quantity: '2', unit: '件', partId, partNumber: partId ? 'A0101-P01' : null,
    partRecordStatus: partId ? 'Draft' : null, disposition: partId ? 'matched' : 'needs_number', includedInBom: true });
  const result = { version: 1, parserVersion: 'solidworks-document-manager.assembly.v3', status: 'complete', mainEntryKey: 'main',
    configurations: [{ name: '預設', references: { status: 'passed', issues: [] }, bom: { rows: [row('gear', 'service-child'), row('unpaired', null)] } }] };
  await admin.query(`INSERT INTO ai_pdm_core.drawing_assembly_packages
    (id,company_id,work_id,revision_id,configurations_json,status,archive_sha256,main_entry_key,manifest_json,active_at,file_name)
    VALUES('cad-package','company','cad-drawing-work','cad-revision','["預設"]','accepted','archive-original','main',$1,CURRENT_TIMESTAMP,'main.sldasm')`, [JSON.stringify(manifest)]);
  await admin.query(`INSERT INTO ai_pdm_core.drawing_assembly_analysis
    (id,company_id,package_id,selection_version,draft_version,status,result_json,result_digest,overrides_json,parser_version)
    VALUES('cad-analysis','company','cad-package',1,1,'complete',$1,'original-analysis','{}','solidworks-document-manager.assembly.v3')`, [JSON.stringify(result)]);
  const codes = ['numbering.workspace.view', 'numbering.workspace.create', 'numbering.workspace.update', 'numbering.candidate.review.submit',
    'numbering.workspace.cancel', 'approval.request.decide', 'numbering.publish'];
  const actor = (user, readDrawing = true) => ({ profile: { pdmUserId: user, companyId: 'company' },
    session: { contractVersion: 'jenfu.ai-pdm-session.v3', appId: 'ai-pdm', principalId: 'principal-' + user, sessionId: 'session-' + user },
    permissions: { version: 1, resolutionVersion: 2, sourceVersion: 'synthetic-cad-source', assignmentVersion: 1,
      assignmentVersionId: 'synthetic', catalogVersion: 'ai-pdm.principal-role-catalog.v7', employeeName: user, scopes: [['global', null]],
      permissions: Object.fromEntries(codes.flatMap(code => ['', ':1', ':2'].map(mask => ['action:' + code + mask, [[0, mask === ':2' || readDrawing, 'engineer', 'synthetic-assignment']]]))) } });
  const alice = actor('alice'), bob = actor('bob'), context = () => ({ idempotencyKey: randomUUID() });
  const rt = (who, fn) => database.transaction(async tx => { await tx.execute('SET LOCAL ROLE jenfu_ai_pdm_runtime');
    const bom = new IndependentBomService(tx, who); return fn(bom, new IndependentBomCadService(bom), tx); }, { serializable: true });
  const selection = { packageId: 'cad-package', configuration: '預設' };
  await assert.rejects(() => rt(actor('alice', false), (_bom, cad) => cad.load(selection)), { status: 403 });
  await assert.rejects(() => rt(alice, (_bom, cad) => cad.load({ ...selection, packageId: 'foreign-package' })), { status: 404 });
  await assert.rejects(() => rt(alice, (_bom, cad) => cad.load({ ...selection, configuration: '不存在' })), { status: 409 });
  const listed = await rt(alice, (_bom, cad) => cad.list('A0200'));
  assert.equal(listed.sources[0].packageId, selection.packageId);
  assert.equal((await admin.query("SELECT count(*)::int n FROM ai_pdm_core.pdm_boms WHERE mother_part_id='cad-mother'")).rows[0].n, 0);
  checks.push('native-source-permission-company-and-configuration-guarded-search-does-not-create');
  const created = await rt(alice, bom => bom.create('cad-mother', context(), selection));
  const { bomId, workId } = created;
  const view = await rt(alice, bom => bom.read(bomId, { kind: 'work', id: workId }));
  assert.equal(view.label, '0.1'); assert.equal(view.payload.lines.length, 2);
  assert.equal(view.payload.source.packageId, 'cad-package'); assert.equal(view.payload.source.workId, 'cad-drawing-work');
  const gear = view.payload.lines.find(line => line.partId === 'service-child');
  assert.ok(gear); assert.ok(view.payload.lines.some(line => line.partId === null));
  const token = randomBytes(32).toString('base64url');
  const owned = await rt(alice, async (_bom, _cad, tx) => new WorkbenchEditLease(tx).acquire({ companyId: 'company', kind: 'bom', workId }, alice, token));
  const proof = { token, generation: owned.generation };
  const manual = view.payload.lines.map(line => line.id === gear.id ? { ...line, quantity: '3', included: false } : line);
  const saved = await rt(alice, bom => bom.save(bomId, workId, { lines: manual, noChildrenConfirmed: false }, { ...context(), proof, expectedRowVersion: 1 }));
  checks.push('explicit-create-imports-selected-configuration-into-01-and-manual-correction-persists');
  const before = await rt(alice, (_bom, cad) => cad.preview(bomId, workId));
  assert.equal(before.differences.length, 0);
  result.configurations[0].bom.rows[0].quantity = '4';
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_analysis SET result_json=$1,result_digest='new-analysis',draft_version=2 WHERE id='cad-analysis'", [JSON.stringify(result)]);
  const next = await rt(alice, (_bom, cad) => cad.preview(bomId, workId));
  assert.equal(next.differences.length, 1); assert.equal(next.differences[0].line.quantity, '3');
  assert.equal(next.differences[0].after.quantity, '4');
  const request = { sourceToken: next.sourceToken, resolutions: [{ key: gear.sourceKey, decision: 'adopt' }] };
  const applyContext = { ...context(), proof, expectedRowVersion: saved.rowVersion };
  await assert.rejects(() => rt(alice, (_bom, cad) => cad.apply(bomId, workId, { ...request, sourceToken: before.sourceToken }, applyContext)), { status: 409 });
  await assert.rejects(() => rt(bob, (_bom, cad) => cad.apply(bomId, workId, request, { ...context(), expectedRowVersion: saved.rowVersion })), { code: 'WORKBENCH_EDIT_LOCK_REQUIRED' });
  const applied = await rt(alice, (_bom, cad) => cad.apply(bomId, workId, request, applyContext));
  const replay = await rt(alice, (_bom, cad) => cad.apply(bomId, workId, request, applyContext));
  assert.deepEqual(applied, replay);
  assert.equal(applied.payload.lines.find(line => line.id === gear.id).quantity, '4');
  assert.equal(applied.payload.lines.find(line => line.id === gear.id).included, false);
  assert.deepEqual(applied.payload.source, view.payload.source);
  assert.equal((await rt(alice, (_bom, cad) => cad.preview(bomId, workId))).differences.length, 0);
  checks.push('source-token-and-editor-proof-guard-adoption-idempotent-manual-exclusion-opening-source-preserved');
  const restored = await rt(alice, (_bom, cad) => cad.restoreQuantity(bomId, workId, gear.sourceKey, { ...context(), proof, expectedRowVersion: applied.rowVersion }));
  assert.equal(restored.payload.lines.find(line => line.id === gear.id).quantity, '3');
  result.configurations[0].bom.rows[0].quantity = '2';
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_analysis SET result_json=$1,result_digest='returned-original-analysis',draft_version=3 WHERE id='cad-analysis'", [JSON.stringify(result)]);
  const returned = await rt(alice, (_bom, cad) => cad.preview(bomId, workId));
  assert.equal(returned.differences.length, 1); assert.equal(returned.differences[0].before.quantity, '4');
  const kept = await rt(alice, (_bom, cad) => cad.apply(bomId, workId, { sourceToken: returned.sourceToken, resolutions: [{ key: gear.sourceKey, decision: 'keep' }] },
    { ...context(), proof, expectedRowVersion: restored.rowVersion }));
  assert.equal(kept.payload.lines.find(line => line.id === gear.id).quantity, '3');
  assert.equal((await rt(alice, (_bom, cad) => cad.preview(bomId, workId))).differences.length, 0);
  checks.push('previous-manual-quantity-recovery-and-cad-reversion-detected-with-explicit-keep-record');
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_analysis SET status='running' WHERE id='cad-analysis'");
  await assert.rejects(() => rt(alice, (_bom, cad) => cad.preview(bomId, workId)), { status: 409 });
  const unchanged = await rt(alice, bom => bom.work(bomId, workId));
  assert.equal(unchanged.row_version, kept.rowVersion);
  checks.push('unready-source-reports-blocked-diff-without-rewriting-bom');
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_analysis SET status='complete' WHERE id='cad-analysis'");
  await admin.query("INSERT INTO ai_pdm_core.part_numbers VALUES('cad-manual-mother','company','A0201-P01','人工先行母件','Draft')");
  const blank = await rt(alice, bom => bom.create('cad-manual-mother', context()));
  const manualToken = randomBytes(32).toString('base64url');
  const manualLease = await rt(alice, async (_bom, _cad, tx) => new WorkbenchEditLease(tx).acquire({ companyId: 'company', kind: 'bom', workId: blank.workId }, alice, manualToken));
  const manualProof = { token: manualToken, generation: manualLease.generation };
  const manualRow = { id: 'manual-gear', parentId: null, partId: 'service-child', name: '', quantity: '3.5', unit: '件', included: true, origin: 'manual', sourceKey: null };
  const manualSaved = await rt(alice, bom => bom.save(blank.bomId, blank.workId, { lines: [manualRow], noChildrenConfirmed: false }, { ...context(), proof: manualProof, expectedRowVersion: 1 }));
  const importPreview = await rt(alice, (_bom, cad) => cad.preview(blank.bomId, blank.workId, selection));
  assert.equal(importPreview.importChoices.find(choice => choice.key === gear.sourceKey).selected, false);
  const imported = await rt(alice, (_bom, cad) => cad.apply(blank.bomId, blank.workId,
    { source: selection, sourceToken: importPreview.sourceToken, selectedKeys: importPreview.source.candidates.map(row => row.key) },
    { ...context(), proof: manualProof, expectedRowVersion: manualSaved.rowVersion }));
  assert.equal(imported.payload.lines.filter(line => line.partId === 'service-child').length, 2);
  assert.equal(imported.payload.lines.find(line => line.id === 'manual-gear').quantity, '3.5');
  checks.push('standalone-manual-draft-explicit-import-defaults-duplicate-off-and-explicit-add-keeps-both-quantities');
  const nextManifest = { ...manifest, sha256: 'archive-next' };
  const nextResult = structuredClone(result); nextResult.configurations[0].bom.rows[0].quantity = '6';
  // A second configuration's unrelated material changes must not appear in the
  // BOM bound to the original selected model configuration.
  const alternate = structuredClone(nextResult.configurations[0]);
  alternate.name = '其他';
  alternate.bom.rows[0].quantity = '9';
  nextResult.configurations.push(alternate);
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_packages SET superseded_at=CURRENT_TIMESTAMP WHERE id='cad-package'");
  await admin.query(`INSERT INTO ai_pdm_core.drawing_assembly_packages
    (id,company_id,work_id,revision_id,configurations_json,status,archive_sha256,main_entry_key,manifest_json,active_at,file_name)
    VALUES('cad-package-next','company','cad-drawing-work','cad-revision','["預設","其他"]','accepted','archive-next','main',$1,CURRENT_TIMESTAMP,'main.sldasm')`, [JSON.stringify(nextManifest)]);
  await admin.query(`INSERT INTO ai_pdm_core.drawing_assembly_analysis
    (id,company_id,package_id,selection_version,draft_version,status,result_json,result_digest,overrides_json,parser_version)
    VALUES('cad-analysis-next','company','cad-package-next',1,1,'complete',$1,'next-archive-analysis','{}','solidworks-document-manager.assembly.v3')`, [JSON.stringify(nextResult)]);
  const newArchive = await rt(alice, (_bom, cad) => cad.preview(bomId, workId));
  assert.equal(newArchive.source.packageId, 'cad-package-next'); assert.equal(newArchive.source.configuration, '預設');
  assert.equal(newArchive.differences.length, 1); assert.equal(newArchive.differences[0].key, gear.sourceKey);
  assert.equal(newArchive.differences[0].after.quantity, '6');
  const existingCreate = await rt(alice, bom => bom.create('cad-mother', context(), { packageId: 'cad-package-next', configuration: '其他' }));
  assert.equal(existingCreate.workId, workId); assert.equal(existingCreate.existing, true);
  const fixed = await rt(alice, bom => bom.work(bomId, workId));
  assert.equal(fixed.payload.source.packageId, 'cad-package'); assert.equal(fixed.payload.lines.find(line => line.id === gear.id).quantity, '3');
  checks.push('new-archive-follows-fixed-work-lineage-only-selected-configuration-and-existing-create-never-overwrites');
  await admin.query("INSERT INTO ai_pdm_core.part_numbers VALUES('cad-other-mother','company','A0200-P02','另一母件','Draft')");
  const other = await rt(alice, bom => bom.create('cad-other-mother', context(), { packageId: 'cad-package-next', configuration: '其他' }));
  const reopened = await rt(bob, bom => bom.read(other.bomId, { kind: 'work', id: other.workId }));
  assert.equal(reopened.label, '0.1');
  assert.equal(reopened.payload.source.configuration, '其他');
  assert.equal(reopened.payload.lines.length, 2);
  assert.equal(reopened.payload.lines.find(line => line.partId === 'service-child').quantity, '9');
  assert.ok(reopened.payload.lines.some(line => line.partId === null));
  assert.equal((await rt(alice, (_bom, cad) => cad.preview(other.bomId, other.workId))).differences.length, 0);
  checks.push('non-default-configuration-draft-reopens-with-selected-quantity-and-unpaired-line');
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_packages SET configurations_json='[\"其他\"]' WHERE id='cad-package-next'");
  await assert.rejects(() => rt(alice, (_bom, cad) => cad.preview(bomId, workId)), { status: 409 });
  checks.push('missing-original-model-configuration-never-silently-switches-to-another');
  await rt(alice, (_bom, _cad, tx) => new WorkbenchEditLease(tx).release({ companyId: 'company', kind: 'bom', workId }, alice, proof));
  await rt(alice, (_bom, _cad, tx) => new WorkbenchEditLease(tx).release({ companyId: 'company', kind: 'bom', workId: blank.workId }, alice, manualProof));
  return { checks, scope: 'actual PostgreSQL/native cached permission and BOM CAD domain services; synthetic admitted actors, no HTTP/UI claim' };
}
