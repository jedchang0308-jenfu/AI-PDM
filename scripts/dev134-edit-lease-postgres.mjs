import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import pg from 'pg';

// Disposable native PostgreSQL, actual migration and runtime grants; no primary DB.
const temporary = mkdtempSync(join(tmpdir(), 'pdm-dev134-edit-'));
const data = join(temporary, 'cluster');
const bin = process.env.PDM_POSTGRES_BIN ?? process.env.PGBIN ?? (process.platform === 'win32' ? 'C:/Program Files/PostgreSQL/18/bin' : '');
process.env.PDM_DATA_DIR = join(temporary, 'data');
process.env.PDM_REPOSITORY_DIR = join(temporary, 'repository');
const port = await new Promise((resolvePort, reject) => {
  const server = createServer(); server.once('error', reject);
  server.listen(0, '127.0.0.1', () => { const address = server.address(); server.close(() => resolvePort(address.port)); });
});
function run(name, args) {
  const result = spawnSync(join(bin, name + (process.platform === 'win32' ? '.exe' : '')), args,
    { windowsHide: true, encoding: 'utf8', stdio: name === 'pg_ctl' ? 'ignore' : 'pipe', timeout: 30_000 });
  assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.code || name + ' failed');
}
const freshToken = () => randomBytes(32).toString('base64url');
const actor = (id, sessionId = id + '-login') => ({ profile: { pdmUserId: id, companyId: 'company' },
  session: { sessionId, principalId: 'principal-' + id } });
const scope = kind => ({ companyId: 'company', kind, workId: 'same-work' });
let started = false, admin, client;
const checks = [];
try {
  run('initdb', ['-D', data, '-A', 'trust', '-U', 'postgres', '--no-locale', '-E', 'UTF8']);
  run('pg_ctl', ['-D', data, '-l', join(temporary, 'pg.log'), '-o', `-h 127.0.0.1 -p ${port} -c shared_buffers=16MB`, '-w', 'start']);
  started = true;
  console.log(JSON.stringify({ project: process.cwd(), purpose: 'DEV-134 edit lease transactions', port, cluster: data,
    cleanup: 'stop this exact cluster and remove its temporary directory' }));
  const connectionString = `postgres://postgres@127.0.0.1:${port}/postgres`;
  admin = new pg.Client({ connectionString }); await admin.connect();
  await admin.query(`CREATE ROLE jenfu_ai_pdm_migrator NOLOGIN; CREATE ROLE jenfu_ai_pdm_runtime NOLOGIN;
    CREATE SCHEMA ai_pdm_core AUTHORIZATION jenfu_ai_pdm_migrator;
    SET ROLE jenfu_ai_pdm_migrator;
    CREATE TABLE ai_pdm_core.companies(id text PRIMARY KEY);
    CREATE TABLE ai_pdm_core.users(id text PRIMARY KEY,company_id text NOT NULL,display_name text,email text);
    INSERT INTO ai_pdm_core.companies VALUES ('company'),('other-company');
    INSERT INTO ai_pdm_core.users VALUES ('alice','company','甲工程師'),('bob','company','乙工程師');
    GRANT USAGE ON SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;
    CREATE TABLE ai_pdm_core.drawing_recognition_sessions(id text PRIMARY KEY,company_id text NOT NULL,drawing_revision_id text);
    GRANT SELECT,UPDATE ON ai_pdm_core.drawing_recognition_sessions TO jenfu_ai_pdm_runtime;
    GRANT SELECT ON ai_pdm_core.users TO jenfu_ai_pdm_runtime; RESET ROLE;`);
  const migrationPath = resolve('db/postgres/118_dev134_workbench_edit_leases.sql');
  const migration = readFileSync(migrationPath, 'utf8'); await admin.query(migration);
  for (const name of ['122_dev137_recognition_batches.sql','123_dev137_recognition_layout.sql'])
    await admin.query(readFileSync(resolve('db/postgres',name),'utf8'));
  const { createAsyncDatabaseClient } = await import('../src/lib/db-async-provider.ts');
  const { WorkbenchEditLease } = await import('../src/lib/workbench-edit-lease.ts');
  client = createAsyncDatabaseClient({ kind: 'postgres', connectionString, searchPath: 'ai_pdm_core,pg_catalog', maxConnections: 4,
    statementTimeoutMillis: 5000, connectionTimeoutMillis: 3000 });
  const transact = fn => client.transaction(async tx => { await tx.execute('SET LOCAL ROLE jenfu_ai_pdm_runtime'); return fn(new WorkbenchEditLease(tx), tx); }, { serializable: true });
  const rejected = fn => assert.rejects(fn, { code: 'WORKBENCH_EDIT_LOCK_REQUIRED', status: 409 });

  const { checkIndependentBomSchema } = await import('./lib/dev129-independent-bom-postgres-schema.mjs');
  const bom = await checkIndependentBomSchema(admin);
  for (const id of ['same-work','another-work']) {
    await admin.query("INSERT INTO ai_pdm_core.part_numbers VALUES ($1,'company')",[id]);
    await admin.query("INSERT INTO ai_pdm_core.pdm_boms(id,company_id,mother_part_id,created_by) VALUES($1,'company',$1,'alice')",[id]);
    await admin.query(`INSERT INTO ai_pdm_core.pdm_bom_works(id,company_id,bom_id,major,minor,payload,created_by,updated_by)
      VALUES ($1,'company',$1,0,1,'{"lines":[]}','alice','alice')`,[id]);
  }
  for (const kind of ['drawing', 'part', 'bom']) {
    const work = scope(kind), alice = actor('alice'), bob = actor('bob'), a = freshToken(), b = freshToken();
    const empty = await transact(lease => lease.read(work, alice));
    assert.equal(empty.editor, null); assert.equal(empty.generation, 0);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM ai_pdm_core.workbench_edit_leases WHERE work_kind=$1', [kind])).rows[0].n, 0);
    checks.push(kind + ': view-does-not-acquire');
    const [one, two] = await Promise.all([
      transact(lease => lease.acquire(work, alice, a)), transact(lease => lease.acquire(work, bob, b))]);
    assert.equal([one, two].filter(result => result.owned).length, 1);
    const winner = one.owned ? alice : bob, loser = one.owned ? bob : alice;
    const token = one.owned ? a : b, otherToken = one.owned ? b : a;
    const won = one.owned ? one : two, proof = { token, generation: won.generation };
    assert.equal(won.editor.id, winner.profile.pdmUserId); assert.ok(won.editor.name.endsWith('工程師'));
    await rejected(() => transact(lease => lease.assert(work, loser, { token: otherToken, generation: proof.generation })));
    await rejected(() => transact(lease => lease.assert(work, winner, null)));
    await rejected(() => transact(lease => lease.assert(work, actor(winner.profile.pdmUserId, 'other-login'), proof)));
    await rejected(() => transact(lease => lease.assert(work, winner, { token: freshToken(), generation: proof.generation })));
    checks.push(kind + ': concurrent-single-holder-and-session-tab-fencing');
    assert.equal((await transact(lease => lease.acquire(work, winner, token))).generation, proof.generation);
    await transact(lease => lease.assert(work, winner, proof));
    assert.equal((await transact(lease => lease.renew(work, winner, proof))).owned, true);
    assert.equal((await transact(lease => lease.acquire(work, loser, otherToken))).owned, false);
    checks.push(kind + ': safe-acquire-retry-and-renew-retain-lock');
    // Different work and different domain remain independent.
    assert.equal((await transact(lease => lease.acquire({ ...work, workId: 'another-work' }, loser, otherToken))).owned, true);
    await transact(lease => lease.release(work, winner, proof));
    const next = await transact(lease => lease.acquire(work, loser, otherToken));
    assert.equal(next.owned, true); assert.equal(next.generation, proof.generation + 1);
    await transact(lease => lease.release(work, winner, proof));
    await rejected(() => transact(lease => lease.renew(work, winner, proof)));
    assert.equal((await transact(lease => lease.read(work, loser, { token: otherToken, generation: next.generation }))).owned, true);
    checks.push(kind + ': release-takeover-and-stale-release-denied');
    await admin.query(`UPDATE ai_pdm_core.workbench_edit_leases SET expires_at=clock_timestamp()-interval '1 second' WHERE work_kind=$1`, [kind]);
    await rejected(() => transact(lease => lease.renew(work, loser, { token: otherToken, generation: next.generation })));
    const resumed = await transact(lease => lease.acquire(work, loser, otherToken));
    assert.equal(resumed.generation, next.generation + 1);
    await rejected(() => transact(lease => lease.assert(work, loser, { token: otherToken, generation: next.generation })));
    checks.push(kind + ': expired-tab-requires-explicit-acquire-and-new-generation');
  }
  await assert.rejects(() => transact(lease => lease.acquire({ ...scope('bom'), companyId: 'other-company' }, actor('alice'), freshToken())), /WORKBENCH_EDIT_CONTEXT_INVALID/u);
  await assert.rejects(() => transact(lease => lease.acquire(scope('bom'), actor('alice'), 'guessable')), { status: 400 });
  assert.equal((await admin.query(`SELECT has_table_privilege('jenfu_ai_pdm_runtime','ai_pdm_core.workbench_edit_leases','DELETE') AS allowed`)).rows[0].allowed, false);
  checks.push('company-context-and-token-validation-runtime-no-delete');
  const { PartChangeWorkService } = await import('../src/lib/part-change-work.ts');
  const partWork = {companyId: 'company', kind: 'part', workId: 'attachment-work'};
  const editor = actor('alice'), token = freshToken();
  const held = await transact(lease => lease.acquire(partWork, editor, token));
  const edit = {workId: partWork.workId, proof: {token, generation: held.generation}};
  async function prepareAttachment(user, context) {
    return transact(async (_lease, tx) => {
      await tx.execute('CREATE TEMP TABLE part_numbers(id text, company_id text, part_number text, record_status text) ON COMMIT DROP');
      await tx.execute('CREATE TEMP TABLE part_change_works(id text, company_id text, part_id text) ON COMMIT DROP');
      await tx.execute("INSERT INTO part_numbers VALUES ('p','company','P01','Draft')");
      await tx.execute("INSERT INTO part_change_works VALUES ('attachment-work','company','p')");
      return new PartChangeWorkService(tx).preparePartWorkForEdit(user, 'P01', 'asset', context);
    });
  }
  assert.equal(await prepareAttachment(editor, edit), null);
  await rejected(() => prepareAttachment(editor, null));
  await rejected(() => prepareAttachment(actor('bob'), edit));
  await rejected(() => prepareAttachment(editor, {...edit, workId: 'other-work'}));
  await transact(lease => lease.release(partWork, editor, edit.proof));
  await rejected(() => prepareAttachment(editor, edit));
  assert.equal(await prepareAttachment(editor, null), null);
  assert.equal((await transact(lease => lease.read(partWork, editor))).editor, null);
  checks.push('part-attachment: held-page-only, wrong-work and stale-page rejected, idle standalone command releases');
  const { checkIndependentBomService } = await import('./lib/dev129-independent-bom-postgres-service.mjs');
  const bomService = await checkIndependentBomService(admin, client);
  const { checkIndependentBomCad } = await import('./lib/dev129-independent-bom-cad-postgres.mjs');
  const bomCad = await checkIndependentBomCad(admin, client);
  // The independent BOM reviewer rejects IDs that also belong to pending shared reviews.
  const source=readFileSync('db/postgres/042_status_data_rebuild.sql','utf8').replaceAll('\r\n','\n');
  const ddl=source.match(/CREATE TABLE IF NOT EXISTS pdm_work_review_requests \([\s\S]*?\n\);/u);
  assert.ok(ddl);
  await admin.query(`BEGIN; SET LOCAL ROLE jenfu_ai_pdm_migrator; SET LOCAL search_path=ai_pdm_core,pg_catalog;
    CREATE TABLE IF NOT EXISTS drawing_rd_branches(id text PRIMARY KEY);
    ${ddl[0]}
    GRANT SELECT ON pdm_work_review_requests TO jenfu_ai_pdm_runtime; COMMIT;`);
  const { checkIndependentBomReview } = await import('./lib/dev129-independent-bom-review-postgres.mjs');
  const bomReview = await checkIndependentBomReview(admin, client);
  const { checkIndependentBomLegacy } = await import('./lib/dev129-independent-bom-legacy-postgres.mjs');
  const bomLegacy = await checkIndependentBomLegacy(admin, client);
  const report = { status: 'PASS', migrationSha256: createHash('sha256').update(migration).digest('hex'), checks,
    scope: 'actual PostgreSQL lease repository only; domain permission, UI and write adapters remain separate acceptance' };
  console.log(JSON.stringify({ ...report, independentBomSchema: bom, independentBomService: bomService, independentBomCad: bomCad, independentBomReview: bomReview, independentBomLegacy: bomLegacy }, null, 2));
} finally {
  await Promise.allSettled([client?.close(), admin?.end()].filter(Boolean));
  if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
  const target = resolve(temporary), temporaryRoot = resolve(tmpdir());
  assert.ok(target.startsWith(temporaryRoot + (process.platform === 'win32' ? '\\' : '/')) && target.includes('pdm-dev134-edit-'));
  rmSync(target, { recursive: true, force: true });
}
