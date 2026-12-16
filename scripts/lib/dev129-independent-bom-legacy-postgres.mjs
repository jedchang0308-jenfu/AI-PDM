import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { IndependentBomService } from '../../src/lib/independent-bom/service.ts';
import { IndependentBomAssemblyEntry } from '../../src/lib/independent-bom/assembly-entry.ts';
import { IndependentBomLegacyService } from '../../src/lib/independent-bom/legacy.ts';
import { compareBomCad, resolveBomCad, restoreBomCadManualQuantity } from '../../src/lib/independent-bom/cad.ts';

export async function checkIndependentBomLegacy(admin, database) {
  const checks = [];
  await admin.query(`SET ROLE jenfu_ai_pdm_migrator;
    ALTER TABLE ai_pdm_core.drawing_assembly_analysis ADD COLUMN created_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    INSERT INTO ai_pdm_core.part_numbers VALUES('legacy-mother','company','A0400-P01','舊草稿母件','Draft'),
      ('legacy-alternate','company','A0401-P01','人工指定母件','Draft'),('legacy-racing','company','A0402-P01','另一指定母件','Draft');
    RESET ROLE;`);
  const native = JSON.parse((await admin.query("SELECT result_json FROM ai_pdm_core.drawing_assembly_analysis WHERE id='cad-analysis'")).rows[0].result_json);
  native.configurations[0].bom.rows[0].quantity = '2';
  const overrides = { 預設: { $mother: { partId: 'legacy-mother' }, gear: { quantity: '3.500', unit: '件', includedInBom: false },
    unpaired: { quantity: '0.125', unit: 'kg', includedInBom: true } } };
  const comparison = { version: 1, source: null, changes: { 預設: { gear: { previousCadQuantity: '1', previousQuantity: '3.5', previousUnit: '件', reason: 'needs_review' } } } };
  async function seed(id, selection, edits, changes = null) {
    await admin.query(`INSERT INTO ai_pdm_core.drawing_assembly_analysis
      (id,company_id,package_id,draft_version,result_json,overrides_json,comparison_json,selection_version,status,result_digest,parser_version)
      VALUES($1,'company','cad-package',7,$2,$3,$4,$5,'complete','legacy-result','solidworks-document-manager.assembly.v3')`,
    [id, JSON.stringify(native), JSON.stringify(edits), changes ? JSON.stringify(changes) : null, selection]);
  }
  await seed('legacy-analysis', 2, overrides, comparison);
  await seed('legacy-unassigned', 3, { 預設: { gear: { quantity: '2.75' } } });
  await seed('legacy-existing-bom', 4, { 預設: { $mother: { partId: 'review-mother' }, gear: { quantity: '9' } } });
  const codes = ['numbering.workspace.view', 'numbering.workspace.create', 'numbering.workspace.update', 'numbering.workspace.cancel', 'numbering.candidate.review.submit'];
  const actor = (user, allowed = true) => ({ profile: { pdmUserId: user, companyId: 'company' },
    session: { contractVersion: 'jenfu.ai-pdm-session.v3', appId: 'ai-pdm', principalId: 'principal-' + user, sessionId: 'session-' + user },
    permissions: { version: 1, resolutionVersion: 2, sourceVersion: 'synthetic-legacy-source', assignmentVersion: 1,
      assignmentVersionId: 'synthetic', catalogVersion: 'ai-pdm.principal-role-catalog.v7', employeeName: user, scopes: [['global', null]],
      permissions: Object.fromEntries(codes.flatMap(code => ['', ':1', ':2'].map(mask => ['action:' + code + mask, [[0, allowed, 'engineer', 'synthetic-assignment']]]))) } });
  const alice = actor('alice'), bob = actor('bob'), context = () => ({ idempotencyKey: randomUUID() });
  const rt = (who, fn) => database.transaction(async tx => { await tx.execute('SET LOCAL ROLE jenfu_ai_pdm_runtime');
    const bom = new IndependentBomService(tx, who); return fn(bom, new IndependentBomLegacyService(bom)); }, { serializable: true });
  const selection = { sourceId: 'legacy-analysis', sourceVersion: 7, configuration: '預設' };
  const beforeCount = (await admin.query('SELECT count(*)::int n FROM ai_pdm_core.pdm_boms')).rows[0].n;
  const beforeCapture = (await admin.query('SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_legacy_sources')).rows[0].n;
  const list = await rt(alice, (_bom, legacy) => legacy.list('A0200-M01'));
  assert.ok(list.sources.some(source => source.sourceId === 'legacy-analysis'));
  const preview = await rt(alice, (_bom, legacy) => legacy.preview(selection));
  assert.equal(preview.captured, false); assert.equal(preview.mother.partId, 'legacy-mother');
  assert.equal(preview.lines.find(line => line.partId === 'service-child').quantity, '3.500');
  assert.equal((await admin.query('SELECT count(*)::int n FROM ai_pdm_core.pdm_boms')).rows[0].n, beforeCount);
  assert.equal((await admin.query('SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_legacy_sources')).rows[0].n, beforeCapture);
  await assert.rejects(() => rt(actor('alice', false), (_bom, legacy) => legacy.preview(selection)), { status: 403 });
  await assert.rejects(() => rt(alice, (_bom, legacy) => legacy.preview({ ...selection, sourceId: 'foreign-source' })), { status: 404 });
  checks.push('legacy-live-and-frozen-list-preview-native-scope-do-not-create-or-capture');
  await assert.rejects(() => rt(alice, (_bom, legacy) => legacy.adopt(selection, 'legacy-mother', 'stale', context())), { status: 409 });
  const adopted = await rt(alice, (_bom, legacy) => legacy.adopt(selection, 'legacy-mother', preview.sourceToken, context()));
  assert.equal(adopted.label, '0.1');
  const adoptedView = await rt(bob, bom => bom.read(adopted.bomId, { kind: 'work', id: adopted.workId }));
  const gear = adoptedView.payload.lines.find(line => line.partId === 'service-child');
  assert.equal(gear.quantity, '3.5'); assert.equal(gear.included, false);
  assert.equal(adoptedView.payload.lines.find(line => line.partId === null).quantity, '0.125');
  assert.equal(adoptedView.payload.lines.find(line => line.partId === null).unit, 'kg');
  assert.equal(adoptedView.payload.source.selectionVersion, 2); assert.equal(adoptedView.payload.source.legacy.sourceVersion, 7);
  const pending = compareBomCad(adoptedView.payload, adoptedView.payload.source);
  assert.equal(pending.length, 1); assert.ok(pending[0].fields.includes('quantity')); assert.ok(pending[0].reason);
  const resolved = resolveBomCad(adoptedView.payload, adoptedView.payload.source, [{ key: gear.sourceKey, decision: 'keep' }], () => randomUUID());
  assert.equal(compareBomCad(resolved, adoptedView.payload.source).length, 0);
  assert.equal(restoreBomCadManualQuantity(resolved, gear.sourceKey).lines.find(line => line.id === gear.id).quantity, '3.5');
  checks.push('explicit-adoption-preserves-exact-decimal-exclusion-unpaired-lines-and-unresolved-cad-review');
  const again = await rt(bob, (_bom, legacy) => legacy.adopt(selection, 'legacy-alternate', preview.sourceToken, context()));
  assert.equal(again.bomId, adopted.bomId); assert.equal(again.workId, adopted.workId); assert.equal(again.existing, true);
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_analysis SET draft_version=8,overrides_json=$1 WHERE id='legacy-analysis'", [JSON.stringify({ 預設: { gear: { quantity: '99' } } })]);
  const frozen = await rt(alice, (_bom, legacy) => legacy.preview(selection));
  assert.equal(frozen.captured, true); assert.equal(frozen.lines.find(line => line.partId === 'service-child').quantity, '3.500');
  const versions = (await rt(alice, (_bom, legacy) => legacy.list('A0200-M01'))).sources.filter(source => source.sourceId === selection.sourceId);
  assert.deepEqual(versions.map(source => source.sourceVersion), [8, 7]);
  assert.equal(versions[1].configurations[0].adoption.bom_id, adopted.bomId);
  checks.push('adoption-replay-opens-same-work-and-later-legacy-edits-never-rewrite-frozen-source');
  const unresolved = { sourceId: 'legacy-unassigned', sourceVersion: 7, configuration: '預設' };
  const unresolvedPreview = await rt(alice, (_bom, legacy) => legacy.preview(unresolved));
  assert.equal(unresolvedPreview.mother, null);
  const attempts = await Promise.allSettled([
    rt(alice, (_bom, legacy) => legacy.adopt(unresolved, 'legacy-alternate', unresolvedPreview.sourceToken, context())),
    rt(bob, (_bom, legacy) => legacy.adopt(unresolved, 'legacy-racing', unresolvedPreview.sourceToken, context()))]);
  const accepted = attempts.filter(result => result.status === 'fulfilled').map(result => result.value);
  assert.ok(accepted.length >= 1); assert.equal(new Set(accepted.map(result => result.bomId)).size, 1);
  for (const result of attempts) if (result.status === 'rejected') assert.ok([409, '40001'].includes(result.reason.status ?? result.reason.code));
  assert.equal((await admin.query("SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_legacy_adoptions WHERE source_id='legacy-unassigned'")).rows[0].n, 1);
  assert.equal((await admin.query("SELECT count(*)::int n FROM ai_pdm_core.pdm_boms WHERE mother_part_id IN ('legacy-alternate','legacy-racing')")).rows[0].n, 1);
  checks.push('unassigned-mother-remains-pending-until-explicit-selection-and-concurrent-adoption-commits-only-one-bom');
  const collision = { sourceId: 'legacy-existing-bom', sourceVersion: 7, configuration: '預設' };
  const collisionPreview = await rt(alice, (_bom, legacy) => legacy.preview(collision));
  const existing = (await rt(alice, bom => bom.list('A0300-P01'))).groups[0];
  const old = await rt(alice, bom => bom.read(existing.bomId));
  await assert.rejects(() => rt(alice, (_bom, legacy) => legacy.adopt(collision, 'review-mother', collisionPreview.sourceToken, context())), { status: 409 });
  assert.deepEqual(await rt(alice, bom => bom.read(existing.bomId)), old);
  assert.ok((await rt(alice, (_bom, legacy) => legacy.list('A0200-M01'))).sources.some(source => source.sourceId === collision.sourceId));
  assert.equal((await admin.query("SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_legacy_adoptions WHERE source_id='legacy-existing-bom'")).rows[0].n, 0);
  checks.push('existing-independent-bom-is-never-overwritten-and-unadopted-source-stays-discoverable');
  await admin.query(`SET ROLE jenfu_ai_pdm_migrator;
    ALTER TABLE ai_pdm_core.drawings ADD COLUMN formal_drawing_number_id text;
    UPDATE ai_pdm_core.drawings SET formal_drawing_number_id='drawing-number' WHERE id='cad-drawing';
    CREATE TABLE ai_pdm_core.drawing_part_links(drawing_number_id text,part_number_id text,link_type text);
    GRANT SELECT ON ai_pdm_core.drawing_part_links TO jenfu_ai_pdm_runtime;
    INSERT INTO ai_pdm_core.part_numbers VALUES('entry-mother','company','A0500-P01','新母件','Draft'),
      ('entry-other','company','A0500-P02','另一母件','Released'),('entry-inactive','company','A0500-P03','停用','Obsolete');
    INSERT INTO ai_pdm_core.drawing_part_links VALUES('drawing-number','entry-mother','primary_manufacturing'),
      ('drawing-number','entry-other','primary_manufacturing');
    RESET ROLE;`);
  const entrySelection = { packageId: 'cad-package-next', configuration: '其他' };
  const enter = (selection, extra) => rt(alice, bom => new IndependentBomAssemblyEntry(bom).read(selection, extra));
  const count = async () => (await admin.query('SELECT count(*)::int n FROM ai_pdm_core.pdm_boms')).rows[0].n;
  const initialCount = await count();
  const choices = await enter(entrySelection);
  assert.ok(choices.mothers.some(item => item.part.partId === 'entry-other' && !item.bom));
  assert.equal(choices.suggestedMotherId, null);
  assert.equal((await enter({ ...entrySelection, configuration: '' })).selection.configuration, '預設');
  assert.deepEqual((await enter(entrySelection, 'entry-mother')).selection, entrySelection);
  await assert.rejects(() => enter(entrySelection, 'entry-inactive'), { status: 404 });
  await assert.rejects(() => enter({ ...entrySelection, configuration: 'missing' }), { status: 404 });
  await assert.rejects(() => rt(actor('denied-entry', false), bom => new IndependentBomAssemblyEntry(bom).read(entrySelection)), { status: 403 });
  assert.equal(await count(), initialCount);
  checks.push('assembly-entry-lists-multiple-mothers-without-creating-and-validates-config-part-and-permissions');
  const created = await rt(alice, bom => bom.create('entry-mother', context(), entrySelection));
  const entry = await enter(entrySelection);
  const master = entry.mothers.find(item => item.part.partId === 'entry-mother').bom;
  assert.equal(master.bomId, created.bomId);
  assert.deepEqual(master.rows[0].selector, { kind: 'work', id: created.workId });
  const read = await rt(alice, bom => bom.read(master.bomId, master.rows[0].selector));
  assert.equal(read.payload.source.configuration, '其他');
  assert.equal(await count(), initialCount + 1);
  checks.push('assembly-explicit-create-and-reopen-same-independent-work-with-fixed-configuration');
  return { checks, scope: 'actual PostgreSQL/legacy and independent BOM services with native cached permissions; synthetic admitted actors; source drawing works intentionally absent' };
}
