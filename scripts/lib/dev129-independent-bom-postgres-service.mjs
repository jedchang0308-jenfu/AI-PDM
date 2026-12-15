import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { IndependentBomService } from '../../src/lib/independent-bom/service.ts';
import { WorkbenchEditLease } from '../../src/lib/workbench-edit-lease.ts';

// Domain tests use explicitly synthetic, already-admitted login snapshots.
// The HTTP request guard and real actor admission are separate acceptance.
export async function checkIndependentBomService(admin, database) {
  const checks = [];
  await admin.query(`SET ROLE jenfu_ai_pdm_migrator;
    ALTER TABLE ai_pdm_core.part_numbers ADD COLUMN part_number text,ADD COLUMN part_name text,ADD COLUMN record_status text DEFAULT 'Draft';
    UPDATE ai_pdm_core.part_numbers SET part_number=CASE WHEN id='mother' THEN 'A0054-P01' ELSE 'FOREIGN-P01' END,part_name='測試母件';
    INSERT INTO ai_pdm_core.part_numbers VALUES('service-mother','company','A0100-P01','服務母件','Draft'),
      ('service-child','company','A0101-P01','潤滑脂','Draft');
    CREATE TABLE ai_pdm_core.platform_command_receipts(id text PRIMARY KEY,company_id text,command_name text,schema_version integer,
      idempotency_key text,actor_id text,principal_id text,platform_principal_id text,platform_organization_id text,
      correlation_id text,command_status text,response_json jsonb,request_hash text,effect_key text,completed_at timestamptz,
      UNIQUE(company_id,command_name,idempotency_key));
    GRANT SELECT,INSERT,UPDATE ON ai_pdm_core.platform_command_receipts TO jenfu_ai_pdm_runtime;
    GRANT UPDATE ON ai_pdm_core.part_numbers TO jenfu_ai_pdm_runtime;
    RESET ROLE;`);
  const codes = ['numbering.workspace.view','numbering.workspace.create','numbering.workspace.update','numbering.candidate.review.submit','approval.request.decide','numbering.publish'];
  const actor = (user, allowed = true) => ({ profile: { pdmUserId: user, companyId: 'company' },
    session: { contractVersion: 'jenfu.ai-pdm-session.v3', appId: 'ai-pdm', principalId: 'principal-' + user, sessionId: 'session-' + user },
    permissions: { version: 1, resolutionVersion: 2, sourceVersion: 'synthetic-service-source', assignmentVersion: 1,
      assignmentVersionId: 'synthetic', catalogVersion: 'ai-pdm.principal-role-catalog.v7', employeeName: user, scopes: [['global', null]],
      permissions: Object.fromEntries(codes.flatMap(code => ['', ':2'].map(mask => ['action:' + code + mask, [[0, allowed, 'engineer', 'synthetic-assignment']]]))) } });
  const alice = actor('alice'), bob = actor('bob');
  const context = () => ({ idempotencyKey: randomUUID() });
  const rt = (who, fn) => database.transaction(async tx => {
    await tx.execute('SET LOCAL ROLE jenfu_ai_pdm_runtime'); return fn(new IndependentBomService(tx, who), tx);
  }, { serializable: true });
  const acquire = (who, workId) => rt(who, async (_service, tx) => {
    const token = randomBytes(32).toString('base64url');
    const result = await new WorkbenchEditLease(tx).acquire({ companyId: 'company', kind: 'bom', workId }, who, token);
    assert.equal(result.owned, true); return { token, generation: result.generation };
  });
  const [first, other] = await Promise.all([
    rt(alice, service => service.create('service-mother', context())),
    rt(bob, service => service.create('service-mother', context()))]);
  assert.equal(first.bomId, other.bomId); assert.equal(first.workId, other.workId);
  const { bomId, workId } = first;
  assert.equal((await admin.query("SELECT count(*)::int n FROM ai_pdm_core.workbench_edit_leases WHERE work_id=$1", [workId])).rows[0].n, 0);
  const viewed = await rt(bob, service => service.read(bomId, { kind: 'work', id: workId }));
  assert.equal(viewed.label, '0.1'); assert.equal(viewed.payload.lines.length, 0); assert.equal(viewed.payload.source, null);
  checks.push('concurrent-create-one-independent-draft-and-view-does-not-take-lock');
  const proof = await acquire(alice, workId);
  const oil = { id: 'oil-line', parentId: null, partId: null, name: '潤滑脂', quantity: '2.500', unit: 'g', included: true, origin: 'manual', sourceKey: null };
  const body = { lines: [oil], noChildrenConfirmed: false };
  const saveContext = { ...context(), proof, expectedRowVersion: 1 };
  const saved = await rt(alice, service => service.save(bomId, workId, body, saveContext));
  assert.equal(saved.payload.lines[0].quantity, '2.5'); assert.equal(saved.rowVersion, 2);
  const replay = await rt(alice, service => service.save(bomId, workId, body, saveContext));
  assert.deepEqual(replay, saved);
  await assert.rejects(() => rt(bob, service => service.save(bomId, workId, body, { ...context(), expectedRowVersion: 2 })), { code: 'WORKBENCH_EDIT_LOCK_REQUIRED' });
  await assert.rejects(() => rt(alice, service => service.save(bomId, workId, body, { ...context(), proof, expectedRowVersion: 1 })), { code: 'WORKBENCH_ROW_VERSION_CONFLICT' });
  assert.equal((await rt(alice, service => service.work(bomId, workId))).payload.lines[0].quantity, '2.5');
  checks.push('manual-unmapped-decimal-save-idempotent-and-lock-version-enforced');
  const denied = actor('alice', false);
  await assert.rejects(() => rt(denied, service => service.save(bomId, workId, body, { ...context(), proof, expectedRowVersion: 2 })), { status: 403 });
  await assert.rejects(() => rt(alice, service => service.create('foreign-mother', context())), { status: 404 });
  checks.push('cached-native-permission-denial-and-cross-company-mother-rejected');
  const retained = await rt(alice, service => service.retainOrCancel(bomId, workId, 'retain', { ...context(), proof, expectedRowVersion: 2 }));
  assert.equal(retained.label, '0.2');
  const history = await rt(alice, service => service.history(bomId));
  const old = history.revisions.find(row => row.label === '0.1'); assert.equal(old.kind, 'retained');
  const oldView = await rt(bob, service => service.read(bomId, { kind: 'revision', id: old.id }));
  assert.equal(oldView.readonly, true); assert.equal(oldView.payload.lines[0].quantity, '2.5');
  await assert.rejects(() => rt(alice, service => service.save(bomId, workId, body, { ...context(), proof, expectedRowVersion: 3 })), { status: 409 });
  checks.push('retain-archives-exact-content-and-opens-next-only-on-explicit-action');
  const bobProof = await acquire(bob, retained.workId);
  const mapped = { lines: [{ ...oil, partId: 'service-child', name: 'untrusted label' }], noChildrenConfirmed: false };
  const mappedSave = await rt(bob, service => service.save(bomId, retained.workId, mapped, { ...context(), proof: bobProof, expectedRowVersion: 1 }));
  assert.equal(mappedSave.payload.lines[0].id, 'oil-line'); assert.equal(mappedSave.payload.lines[0].name, '潤滑脂');
  assert.equal(mappedSave.payload.lines[0].partStatus, 'Draft'); assert.equal(mappedSave.payload.lines[0].quantity, '2.5');
  await assert.rejects(() => rt(bob, service => service.save(bomId, retained.workId,
    { ...mapped, lines: [{ ...mapped.lines[0], origin: 'cad', sourceKey: 'forged-cad-source' }] },
    { ...context(), proof: bobProof, expectedRowVersion: 2 })), { status: 422 });
  await rt(bob, service => service.retainOrCancel(bomId, retained.workId, 'cancel', { ...context(), proof: bobProof, expectedRowVersion: 2 }));
  const listing = await rt(alice, service => service.list('A0100-P01')); assert.equal(listing.groups.length, 0);
  assert.equal(listing.candidate.partId, 'service-mother');
  const createdAgain = await rt(alice, service => service.create('service-mother', context()));
  assert.equal(createdAgain.label, '0.3'); assert.equal((await rt(alice, service => service.read(bomId, { kind: 'work', id: createdAgain.workId }))).payload.lines.length, 0);
  const oldAgain = await rt(alice, service => service.read(bomId, { kind: 'revision', id: old.id }));
  assert.equal(oldAgain.payload.lines[0].partId, null);
  checks.push('noncreator-maps-and-cancels-with-lock-history-preserved-cancelled-number-not-reused');
  const pageOne = await rt(alice, service => service.list('A0', '', 1));
  assert.equal(pageOne.groups[0].mother.number, 'A0054-P01'); assert.ok(pageOne.nextCursor);
  const pageTwo = await rt(alice, service => service.list('A0', pageOne.nextCursor, 1));
  assert.equal(pageTwo.groups[0].mother.number, 'A0100-P01'); assert.equal(pageTwo.nextCursor, null);
  await assert.rejects(() => rt(bob, service => service.list('A0', pageOne.nextCursor, 1)), { status: 400 });
  await assert.rejects(() => rt(alice, service => service.list('A0100', pageOne.nextCursor, 1)), { status: 400 });
  checks.push('mother-number-order-group-pagination-and-actor-filter-bound-cursor');
  return { checks, scope: 'actual service, receipts, PostgreSQL and native cached permission evaluator; synthetic admitted actors; HTTP admission and UI pending' };
}
