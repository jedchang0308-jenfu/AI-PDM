import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

// Only synthetic identities in the fresh DEV-132 cluster. Never accept a roster,
// database URL, destination or role from the command line.
const seats = [
  ['01','role-rd','company-jenfu'],
  ['02','role-rd-manager','company-jenfu'],
  ['03','role-procurement','company-jenfu'],
  ['04','role-procurement','outside-fixture'],
  ['05','role-rd','company-jenfu'],
];
const id = seat => 'pilot'+seat;
const principal = seat => 'pdm-standalone-'+id(seat);

async function guard(admin,sandboxId,ready) {
  assert.match(sandboxId,/^dev132-[a-f0-9]{16}$/);
  const {rows:[target]}=await admin.query(`SELECT current_database() AS db,host(inet_server_addr()) AS address,
    shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database') AS marker`);
  assert.equal(target.address,'127.0.0.1');
  assert.equal(target.db,'jenfu_local_'+sandboxId.replace('-','_'));
  if (ready) {
    assert.ok(target.marker.startsWith('jenfu.local-principal-bootstrap.v1:'+sandboxId+':'));
  } else assert.equal(target.marker,'ai-pdm.dev132-api-fixture.v1:'+sandboxId);
}

export async function installSchema(admin,sql,sandboxId) {
  await guard(admin,sandboxId,false);
  await admin.query('ALTER ROLE jenfu_ai_pdm_runtime SET search_path TO ai_pdm_core, pg_catalog');
  await admin.query(sql('104_dev121_principal_session_revocation.sql'));
  // Same partial catalog fixture as DEV-132. Exclude the central authority
  // wrappers which depend on other applications' contracts.
  const manager=sql('105_dev121_role_policy_session_guard.sql');
  const offsets=['read_principal_session_authority_v2','lock_role_policy_catalog_v1','role_policy_lock_apply_snapshot_v1']
    .map(name=>manager.indexOf('CREATE FUNCTION ai_pdm_core.'+name));
  assert.ok(offsets[0]>0 && offsets[0]<offsets[1] && offsets[1]<offsets[2]);
  await admin.query(manager.slice(0,offsets[0])+manager.slice(offsets[1],offsets[2])+
    'GRANT EXECUTE ON FUNCTION ai_pdm_core.require_role_policy_session_manager_v1(text,text,text,text) TO jenfu_ai_pdm_runtime; COMMIT;');
  await admin.query(sql('106_dev121_reviewer_authority.sql'));
}

export async function prepare(admin,sql) {
  await admin.query(`INSERT INTO ai_pdm_core.role_priority_versions(id,version_code,priority_json)
    SELECT 'dev137-local','dev137-local','["rd_manager","rd","procurement"]'
    WHERE NOT EXISTS(SELECT 1 FROM ai_pdm_core.role_priority_versions WHERE status='active')`);
  for (const name of ['090_dev125_windows_device_owner_principal.sql','local/111_dev021_standalone_people.sql','114_dev121_login_snapshot_lifetime.sql',
    'local/117_dev121_local_unbounded_snapshot_schema.sql','local/116_dev121_login_snapshot_lifetime.sql',
    'local/120_dev135_local_assignment_revocation.sql']) await admin.query(sql(name));
}

export const businessGrants=`DO $acl$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='ai_pdm_core' AND tablename NOT IN
    ('local_host_test_people','role_policy_session_authority','principal_session_revocation_events',
     'principal_session_issuance_controls','reviewer_authority_state','reviewer_authority','reviewer_authority_intervals')
  LOOP EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON ai_pdm_core.%I TO jenfu_ai_pdm_runtime',t); END LOOP;
END $acl$;`;

export function configure(env,origin) {
  for (const key of Object.keys(env)) if (key.startsWith('JENFU_LOCAL_SANDBOX_') ||
    ['PDM_LOCAL_PRINCIPAL_SANDBOX','PDM_LOCAL_TEST_ADMIN'].includes(key)) delete env[key];
  Object.assign(env,{PDM_SHARED_WORK_REVIEW_WRITE_ENABLED:'1',PDM_LOCAL_HOST_MODE:'standalone',
    PDM_PUBLIC_BASE_URL:origin,PDM_SESSION_REVOCATION_ENABLED:'1',PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED:'1',
    PDM_SESSION_ISSUER:'ai-pdm-local-host:standalone:'+origin,PDM_SESSION_AUDIENCE:'ai-pdm',
    PDM_SESSION_CURRENT_KEY_ID:'dev137',PDM_SESSION_CURRENT_SECRET:randomBytes(32).toString('base64url')});
}

async function assign(admin,seat,role,scope) {
  const label='TEST-'+seat;
  await admin.query(`INSERT INTO ai_pdm_core.users(id,display_name,email,password_hash,role,company_id,account_status,system_role_enabled)
    VALUES($1,$2,$3,NULL,'Engineer','company-jenfu','active',1)`,[principal(seat)+'-user',label,id(seat)+'@local.invalid']);
  await admin.query(`INSERT INTO ai_pdm_core.principal_accounts(principal_id,pdm_user_id,company_id,employee_id,account_type,
    account_status,lifecycle_version,profile_version,system_role_enabled,minimum_assurance)
    VALUES($1,$2,'company-jenfu',$3,'human_personal','active',1,1,true,'aal1')`,
    [principal(seat),principal(seat)+'-user','pdm-standalone-employee-'+id(seat)]);
  const assigned=await admin.query(`INSERT INTO ai_pdm_core.local_host_test_people(id,label,role_id,scope_kind,scope_key)
    SELECT $1,$2,stable_role_id,'workspace',$4 FROM ai_pdm_contract.v_application_role_catalog_v3
    WHERE stable_role_id=$3 RETURNING version`,[id(seat),label,role,scope]);
  assert.equal(assigned.rowCount,1,label+' catalog mismatch');
  return assigned.rows[0].version;
}

export async function run({admin,database,origin,browser,sandboxId}) {
  await guard(admin,sandboxId,true);
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const contexts=new Map(),owned=new Map(),failures=[];
  async function revoke(seat) {
    const changed=await admin.query(`UPDATE ai_pdm_core.local_host_test_people SET active=false
      WHERE id=$1 AND active AND version=$2 RETURNING version`,[id(seat),owned.get(seat)]);
    assert.equal(changed.rowCount,1,'assignment changed for TEST-'+seat);
    owned.delete(seat);
  }
  const login=(ctx,seat)=>ctx.request.post('/api/auth/local-host',{data:{id:id(seat)},headers:{origin}});
  try {
    for (const [seat,role,scope] of seats) {
      owned.set(seat,await assign(admin,seat,role,scope));
      const ctx=await browser.newContext({baseURL:origin,viewport:{width:1440,height:900}});
      contexts.set(seat,ctx);
      assert.equal((await login(ctx,seat)).status(),200,'login TEST-'+seat);
      const who=await ctx.request.get('/api/auth/me');
      assert.equal(who.status(),200);
      assert.equal((await who.json()).session.principalId,principal(seat));
      console.log('DEV137 assigned TEST-'+seat,role,scope);
    }
    const {exercise}=await import('./dev137-browser.mjs');
    await exercise({origin,database,contexts,revoke,login});
  } catch (error) { failures.push(error); }
  finally {
    for (const seat of [...owned.keys()]) {
      try { await revoke(seat); } catch (error) { failures.push(error); }
    }
    for (const [seat,ctx] of contexts) {
      try {
        assert.equal((await ctx.request.get('/api/auth/me')).status(),401,'old session TEST-'+seat);
        assert.equal((await login(ctx,seat)).status(),403,'relogin TEST-'+seat);
        assert.ok((await ctx.request.post('/api/auth/logout',{headers:{origin}})).ok());
      } catch (error) { failures.push(error); }
      finally { await ctx.close().catch(e=>failures.push(e)); }
    }
    const {rows:[left]}=await admin.query(`SELECT
      (SELECT count(*)::int FROM ai_pdm_core.local_host_test_people WHERE active AND id=ANY($1)) AS grants,
      (SELECT count(*)::int FROM ai_pdm_core.principal_session_records WHERE revoked_at IS NULL AND principal_id=ANY($2)) AS sessions,
      (SELECT count(*)::int FROM ai_pdm_core.workbench_edit_leases
        WHERE expires_at>clock_timestamp() AND holder_user_id=ANY($3)) AS leases`,
      [seats.map(([s])=>id(s)),seats.map(([s])=>principal(s)),seats.map(([s])=>principal(s)+'-user')]);
    console.log('DEV137 residual',left);
    try { assert.deepEqual(left,{grants:0,sessions:0,leases:0}); } catch (error) { failures.push(error); }
  }
  if (failures.length) {
    for (const error of failures) console.error(error.stack);
    throw new AggregateError(failures,'DEV137 acceptance or cleanup failed');
  }
  console.log(JSON.stringify({pilot:'DEV-137',environment:'disposable-local',seats:contexts.size,
    scenarios:['review-access','scope','deny-no-change','exclusive-edit','withdrawal','pdf-recognition','preview-unclaimed'],
    cleanup:{activeAssignments:0,activeSessions:0,editLeases:0},status:'PASS'}));
}
