import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/** DDL invariants only. Domain authorization, import/adoption and browser flows
 * are verified by their own tests, never inferred from this schema fixture. */
export async function checkIndependentBomSchema(admin) {
  const checks = [];
  await admin.query(`SET ROLE jenfu_ai_pdm_migrator;
    CREATE TABLE ai_pdm_core.part_numbers(id text PRIMARY KEY,company_id text NOT NULL);
    CREATE TABLE ai_pdm_core.canonical_workbench_states(id text PRIMARY KEY,company_id text NOT NULL,
      entity_type text NOT NULL,canonical_entity_id text NOT NULL,data_layer text NOT NULL);
    GRANT SELECT ON ai_pdm_core.canonical_workbench_states TO jenfu_ai_pdm_runtime;
    INSERT INTO ai_pdm_core.part_numbers VALUES ('mother','company'),('foreign-mother','other-company');
    CREATE TABLE ai_pdm_core.drawing_assembly_packages(id text PRIMARY KEY,company_id text,work_id text,revision_id text,configurations_json text);
    CREATE TABLE ai_pdm_core.drawing_assembly_analysis(id text,company_id text,package_id text,draft_version integer,
      result_json text,overrides_json text,comparison_json text,selection_version integer,status text);
    INSERT INTO ai_pdm_core.drawing_assembly_packages VALUES('package','company','drawing-work','drawing-revision','["Folded"]');
    INSERT INTO ai_pdm_core.drawing_assembly_analysis VALUES('analysis','company','package',7,
      '{"rows":[]}','{"Folded":{"$mother":null,"row-1":{"quantity":"2.500","includedInBom":false}}}',
      '{"manual":"preserve"}',3,'complete');
    GRANT SELECT ON ai_pdm_core.part_numbers,ai_pdm_core.drawing_assembly_packages,ai_pdm_core.drawing_assembly_analysis TO jenfu_ai_pdm_runtime;
    RESET ROLE;`);
  const migration = readFileSync(new URL('../../db/postgres/119_dev129_independent_bom.sql', import.meta.url), 'utf8');
  await admin.query(migration);
  const rt = async fn => {
    await admin.query('BEGIN'); await admin.query('SET LOCAL ROLE jenfu_ai_pdm_runtime');
    try { const result = await fn(); await admin.query('COMMIT'); return result; }
    catch (error) { await admin.query('ROLLBACK'); throw error; }
  };
  const query = (text, values) => rt(() => admin.query(text, values));
  const preserved = (await query('SELECT raw_source FROM ai_pdm_core.pdm_bom_legacy_sources')).rows[0].raw_source;
  assert.equal(preserved.overrides, '{"Folded":{"$mother":null,"row-1":{"quantity":"2.500","includedInBom":false}}}');
  assert.equal(preserved.configurations, '["Folded"]'); assert.equal(preserved.selectionVersion, 3);
  assert.equal((await query('SELECT count(*)::int n FROM ai_pdm_core.pdm_boms')).rows[0].n, 0);
  // Re-run the same source preservation statement; no duplicate, no invented mother/release.
  const copy = migration.slice(migration.indexOf('INSERT INTO ai_pdm_core.pdm_bom_legacy_sources'), migration.indexOf('CREATE TABLE ai_pdm_core.pdm_bom_legacy_adoptions'));
  await query(copy);
  assert.equal((await query('SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_legacy_sources')).rows[0].n, 1);
  await assert.rejects(() => query("UPDATE ai_pdm_core.pdm_bom_legacy_sources SET raw_source='{}'"), { code: '42501' });
  checks.push('legacy-raw-manual-quantity-exclusion-unresolved-mother-preserved-and-replay-safe');

  await query("INSERT INTO ai_pdm_core.pdm_boms(id,company_id,mother_part_id,created_by) VALUES('bom','company','mother','alice')");
  await assert.rejects(() => query("UPDATE ai_pdm_core.pdm_boms SET id=id WHERE id='bom'"), { code: '23514' });
  await assert.rejects(() => query("INSERT INTO ai_pdm_core.pdm_boms(id,company_id,mother_part_id,created_by) VALUES('foreign','company','foreign-mother','alice')"), { code: '23514' });
  await assert.rejects(() => query("INSERT INTO ai_pdm_core.pdm_boms(id,company_id,mother_part_id,created_by) VALUES('duplicate','company','mother','alice')"), { code: '23505' });
  const insertWork = (id, minor) => query(`INSERT INTO ai_pdm_core.pdm_bom_works
    (id,company_id,bom_id,major,minor,payload,created_by,updated_by) VALUES($1,'company','bom',0,$2,'{"lines":[]}','alice','alice')`, [id, minor]);
  await insertWork('work-1', 1);
  await assert.rejects(() => insertWork('duplicate-work', 2), { code: '23505' });
  checks.push('one-mother-one-bom-and-one-open-draft-with-company-boundary');
  const digest = 'a'.repeat(64);
  await query(`INSERT INTO ai_pdm_core.pdm_bom_revisions
    (id,company_id,bom_id,kind,major,minor,payload,content_hash,created_by)
    VALUES('retained','company','bom','retained',0,1,'{"lines":[]}',$1,'alice')`, [digest]);
  await query("UPDATE ai_pdm_core.pdm_bom_works SET status='retained',row_version=row_version+1 WHERE id='work-1'");
  await assert.rejects(() => query("UPDATE ai_pdm_core.pdm_bom_works SET payload='{}',row_version=row_version+1 WHERE id='work-1'"), { code: '23514' });
  await assert.rejects(() => query("UPDATE ai_pdm_core.pdm_bom_revisions SET payload='{}' WHERE id='retained'"), { code: '42501' });
  await assert.rejects(() => query("DELETE FROM ai_pdm_core.pdm_bom_revisions WHERE id='retained'"), { code: '42501' });
  await insertWork('work-2', 2);
  checks.push('retained-history-and-terminal-work-immutable-next-draft-independent');
  await assert.rejects(() => query(`INSERT INTO ai_pdm_core.pdm_bom_effective VALUES('company','bom','retained')`), { code: '23514' });
  await assert.rejects(() => query(`INSERT INTO ai_pdm_core.pdm_bom_revisions
    (id,company_id,bom_id,kind,major,minor,payload,content_hash,created_by)
    VALUES('no-review','company','bom','formal',1,0,'{}',$1,'alice')`, [digest]), { code: '23514' });
  checks.push('effective-requires-formal-and-issued-version-requires-review');

  const createReview = async (id, purpose, minor, workId = 'work-2') => rt(async () => {
    await admin.query(`INSERT INTO ai_pdm_core.pdm_bom_reviews
      (id,company_id,bom_id,purpose,status,source_work_id,source_major,source_minor,current_attempt,submitted_by,updated_by)
      VALUES($1,'company','bom',$2,'reviewing',$4,0,$3,1,'alice','alice')`, [id, purpose, minor, workId]);
    await admin.query(`INSERT INTO ai_pdm_core.pdm_bom_review_attempts
      (company_id,review_id,attempt,payload,content_hash,submitted_by) VALUES('company',$1,1,'{"lines":[]}',$2,'alice')`, [id, digest]);
  });
  await createReview('formal-review', 'formal', 2);
  await assert.rejects(() => createReview('wrong-source', 'formal', 3), { code: '23514' });
  await assert.rejects(() => createReview('duplicate-formal', 'formal', 2), { code: '23505' });
  await query("UPDATE ai_pdm_core.pdm_bom_works SET status='retained',row_version=row_version+1 WHERE id='work-2'");
  await insertWork('work-3', 3);
  await createReview('research-review', 'research', 3, 'work-3');
  assert.equal((await query("SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_reviews WHERE status='reviewing'")).rows[0].n, 2);
  await assert.rejects(() => query("UPDATE ai_pdm_core.pdm_bom_review_attempts SET payload='{}' WHERE review_id='formal-review'"), { code: '42501' });
  await assert.rejects(() => query("UPDATE ai_pdm_core.pdm_bom_reviews SET source_minor=5,row_version=row_version+1 WHERE id='formal-review'"), { code: '23514' });
  checks.push('single-formal-review-independent-research-and-fixed-attempts');
  const publish = async fail => rt(async () => {
    await admin.query(`INSERT INTO ai_pdm_core.pdm_bom_revisions
      (id,company_id,bom_id,kind,major,minor,payload,content_hash,review_id,review_attempt,created_by)
      VALUES('formal-1','company','bom','formal',1,0,'{"lines":[]}',$1,'formal-review',1,'bob')`, [digest]);
    await admin.query("INSERT INTO ai_pdm_core.pdm_bom_effective VALUES('company','bom','formal-1')");
    if (fail) throw new Error('injected-rollback');
    await admin.query("UPDATE ai_pdm_core.pdm_bom_reviews SET status='released',row_version=row_version+1 WHERE id='formal-review'");
  });
  await assert.rejects(() => publish(true), /injected-rollback/u);
  assert.equal((await query("SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_revisions WHERE kind='formal'")).rows[0].n, 0);
  await publish(false);
  assert.equal((await query('SELECT revision_id FROM ai_pdm_core.pdm_bom_effective')).rows[0].revision_id, 'formal-1');
  checks.push('formal-number-and-effective-pointer-commit-or-rollback-together');
  return { migrationSha256: createHash('sha256').update(migration).digest('hex'), checks };
}
