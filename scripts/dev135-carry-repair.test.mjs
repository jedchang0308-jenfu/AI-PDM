import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import pg from 'pg'
import { repair } from './dev135-carry-repair.mjs'

async function fixture(db) {
  await db.query(`
    CREATE SCHEMA ai_pdm_core;
    SET search_path=ai_pdm_core;
    CREATE TABLE drawings AS SELECT 'd' AS id,'c' AS company_id,'A0001-M01' AS drawing_number;
    CREATE TABLE drawing_revision_works AS SELECT 'w' AS id,'d' AS drawing_id,'c' AS company_id,'b' AS branch_id,'claim' AS target_claim_id,1 AS row_version;
    CREATE TABLE drawing_revision_claims AS SELECT 'claim' AS id,'d' AS drawing_id,'c' AS company_id,'b' AS branch_id,'src' AS predecessor_revision_id,'work' AS claim_state,'1' AS target_label;
    CREATE TABLE canonical_workbench_states AS SELECT 's' AS id,'w' AS work_id,'c' AS company_id,'b' AS branch_id,'drawing' AS entity_type,'d' AS canonical_entity_id,'dst' AS revision_id,'owner' AS handling,1 AS row_version;
    CREATE TABLE pdm_work_review_requests(work_id text);
    CREATE TABLE file_assets AS SELECT 'a'||i AS id,repeat(i::text,64) AS content_hash,NULL::text AS deleted_at FROM generate_series(0,2) i;
    CREATE TABLE drawing_revision_files AS SELECT v||i AS id,'c' AS company_id,v AS drawing_revision_id,'a'||i AS source_file_asset_id,
      (ARRAY['cad_3d','drawing_2d','pdf'])[i+1] AS role,'system' AS role_source,i AS sort_order,(i=0)::int AS is_primary,NULL::text AS removed_at
      FROM generate_series(0,2) i CROSS JOIN unnest(ARRAY['src','dst']) v;
    CREATE TABLE drawing_revision_work_files AS SELECT 'w' AS work_id,f.id AS file_binding_id,f.sort_order AS ordinal,a.content_hash
      FROM drawing_revision_files f JOIN file_assets a ON a.id=f.source_file_asset_id;
    INSERT INTO drawing_revision_work_files SELECT 'other',file_binding_id,ordinal,content_hash FROM drawing_revision_work_files WHERE file_binding_id='src0';
    CREATE TABLE drawing_revisions AS SELECT 'src' AS id,'c' AS company_id,'d' AS drawing_id,'0.2' AS revision,'rd_controlled' AS lifecycle_state,NULL::text AS approval_request_id,1 AS row_version,'{}' AS policy_snapshot_json;
    INSERT INTO drawing_revisions SELECT 'dst','c','d','1','preparing',NULL,1,
      json_build_object('carryForwardReceipt',json_build_object('schemaVersion',1,'targetWorkId','w','sourceRevisionId','src','targetRevisionId','dst',
        'bindings',json_agg(json_build_object('sourceBindingId',f.id,'role',f.role,'sourceFileAssetId',a.id,'contentHash',a.content_hash) ORDER BY f.id)))::text
      FROM drawing_revision_files f JOIN file_assets a ON a.id=f.source_file_asset_id WHERE drawing_revision_id='src';
  `)
}

test('DEV135 local carry repair on a disposable PostgreSQL cluster', async () => {
  const port = await new Promise((resolve,reject) => {
    const server = createServer().once('error',reject)
    server.listen(0,'127.0.0.1',() => { const p = server.address().port; server.close(() => resolve(p)) })
  })
  const root = mkdtempSync(join(tmpdir(),'dev135-carry-'))
  const data = join(root,'cluster')
  const run = (name,...args) => execFileSync(name,['-D',data,...args],{windowsHide:true,stdio:name==='pg_ctl'?'ignore':'pipe'})
  let started = false
  const db = new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres',ssl:false})
  try {
    run('initdb','-A','trust','-U','postgres','--no-locale','-E','UTF8')
    run('pg_ctl','-l',join(root,'server.log'),'-o',`-h 127.0.0.1 -p ${port}`,'-w','start')
    started = true
    console.log({project:'AI_PDM',purpose:'DEV135 isolated repair',port,data,cleanup:'stop exact cluster on exit'})
    await db.connect()
    const {rows:[server]} = await db.query("SELECT oid::text,pg_postmaster_start_time() AS boot,current_setting('data_directory') AS path FROM pg_database WHERE datname=current_database()")
    assert.equal(server.path.replaceAll('\\','/'),data.replaceAll('\\','/'))
    const identity = {name:'postgres',port,oid:server.oid,started:server.boot.toISOString()}
    await fixture(db)
    const check = apply => repair(db,'w',apply,identity)
    const count = async () => (await db.query('SELECT * FROM drawing_revision_work_files')).rowCount
    const preview = await check()
    assert.deepEqual(preview.detach,['src0','src1','src2'])
    assert.equal(await count(),7)
    await assert.rejects(repair(db,'w',preview.fingerprint,{...identity,oid:'0'}),/DATABASE_MISMATCH/)
    await db.query('UPDATE drawing_revision_works SET row_version=2')
    await assert.rejects(check(preview.fingerprint),/FINGERPRINT_CHANGED/)
    await db.query("INSERT INTO pdm_work_review_requests VALUES ('w')")
    await assert.rejects(check(),/WORK_SCOPE_OR_REVIEW/)
    await db.query("DELETE FROM pdm_work_review_requests; UPDATE file_assets SET content_hash='bad' WHERE id='a0'")
    await assert.rejects(check(),/ASSET_HASH/)
    await db.query("UPDATE file_assets SET content_hash=repeat('0',64) WHERE id='a0'; UPDATE drawing_revision_files SET source_file_asset_id='a0',role='cad_3d' WHERE id='dst1'")
    await assert.rejects(check(),/TARGET_BINDING/)
    await db.query("UPDATE drawing_revision_files SET source_file_asset_id='a1',role='drawing_2d' WHERE id='dst1'")
    const {fingerprint} = await check()
    await db.query(`CREATE FUNCTION drift() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN
      UPDATE ai_pdm_core.drawing_revision_works SET row_version=3; RETURN NULL; END$$;
      CREATE TRIGGER drift AFTER DELETE ON drawing_revision_work_files FOR EACH STATEMENT EXECUTE FUNCTION drift()`)
    await assert.rejects(check(fingerprint),/POSTCONDITION/)
    assert.equal(await count(),7)
    await db.query('DROP TRIGGER drift ON drawing_revision_work_files')
    assert.equal((await check(fingerprint)).applied,3)
    assert.deepEqual((await check()).detach,[])
    assert.equal((await check(fingerprint)).applied,0)
    assert.equal(await count(),4)
    assert.equal((await db.query('SELECT * FROM drawing_revision_files')).rowCount,6)
    assert.equal((await db.query('SELECT * FROM file_assets')).rowCount,3)
  } finally {
    await db.end()
    if (started) run('pg_ctl','-m','fast','-w','stop')
    rmSync(root,{recursive:true,force:true})
  }
})
