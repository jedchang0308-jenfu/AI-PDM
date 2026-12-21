import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import pg from 'pg'
import { installDev127ConsumerFixture } from './lib/dev127-consumer-postgres-fixture.mjs'

const temporary=mkdtempSync(join(tmpdir(),'pdm-dev021-'))
const data=join(temporary,'cluster'), bin='C:/Program Files/PostgreSQL/18/bin'
const port=await new Promise((resolve,reject)=>{
  const server=createServer();server.once('error',reject)
  server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port))})
})
function run(name,args) {
  const result=spawnSync(join(bin,name+'.exe'),args,{windowsHide:true,encoding:'utf8',
    stdio:name==='pg_ctl'?'ignore':'pipe'})
  assert.equal(result.status,0,result.stderr || result.stdout)
}
let started=false, owner, admin
const checks=[]
try {
  run('initdb',['-D',data,'-A','trust','-U','postgres','--no-locale','-E','UTF8'])
  run('pg_ctl',['-D',data,'-l',join(temporary,'pg.log'),'-o',`-h 127.0.0.1 -p ${port} -c shared_buffers=16MB`,'-w','start'])
  started=true
  console.log(JSON.stringify({project:process.cwd(),purpose:'DEV-021 standalone native session component',
    port,cluster:data,cleanup:'close clients, stop exact cluster, remove task directory'}))
  admin=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres'})
  await admin.connect()
  await admin.query('CREATE DATABASE jenfu_local_dev021_component')
  owner=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'jenfu_local_dev021_component'})
  await owner.connect()
  await owner.query(`CREATE ROLE jenfu_ai_pdm_migrator NOLOGIN;
    CREATE ROLE jenfu_ai_pdm_runtime LOGIN;
    CREATE ROLE jenfu_platform_runtime NOLOGIN; CREATE ROLE jenfu_orgmaster_runtime NOLOGIN;
    CREATE ROLE jenfu_orgmaster_migrator NOLOGIN;
    CREATE ROLE jenfu_r1_verifier NOLOGIN;`)
  await installDev127ConsumerFixture(owner,{installConsumer:false})
  await owner.query(`ALTER TABLE ai_pdm_core.users ADD COLUMN display_name text,ADD COLUMN email text,
    ADD COLUMN password_hash text,ADD COLUMN role text,ADD COLUMN account_status text,ADD COLUMN system_role_enabled integer;
    ALTER TABLE ai_pdm_core.principal_accounts ADD COLUMN minimum_assurance text DEFAULT 'aal1';
    ALTER TABLE ai_pdm_core.principal_session_records ADD COLUMN assurance_policy_hash text,
      ADD COLUMN revoke_reason text;
    GRANT SELECT ON ai_pdm_core.users,ai_pdm_core.principal_accounts TO jenfu_ai_pdm_runtime;
    GRANT SELECT,INSERT,UPDATE ON ai_pdm_core.principal_session_records TO jenfu_ai_pdm_runtime;`)
  await owner.query(`ALTER TABLE ai_pdm_core.principal_session_records
    ALTER COLUMN expires_at SET NOT NULL,
    ADD CONSTRAINT principal_session_time_order CHECK (expires_at>issued_at AND expires_at<=issued_at+interval '16 hours')`)
  const accountManager=readFileSync(new URL('../db/postgres/076_dev121_principal_account_command_grants_v4.sql',import.meta.url),'utf8')
  await owner.query('SET ROLE jenfu_ai_pdm_migrator')
  await owner.query(accountManager.slice(accountManager.indexOf('CREATE OR REPLACE FUNCTION'),accountManager.indexOf('ALTER FUNCTION')))
  await owner.query('RESET ROLE')
  const consumer=readFileSync(new URL('../db/postgres/096_dev127_platform_super_admin_consumer.sql',import.meta.url),'utf8')
  await owner.query(consumer.slice(consumer.indexOf('CREATE VIEW ai_pdm_contract.v_application_role_catalog_v3'),
    consumer.indexOf('-- Source-protected installation command:')))
  await owner.query('GRANT SELECT ON ai_pdm_contract.v_application_role_catalog_v3 TO jenfu_ai_pdm_runtime')
  await owner.query("CREATE TABLE ai_pdm_core.role_priority_versions(status text,priority_json text); ALTER TABLE ai_pdm_core.role_priority_versions OWNER TO jenfu_ai_pdm_migrator; INSERT INTO ai_pdm_core.role_priority_versions(status) VALUES('active')")
  const revocation=readFileSync(new URL('../db/postgres/104_dev121_principal_session_revocation.sql',import.meta.url),'utf8')
  await owner.query(revocation)
  const manager=readFileSync(new URL('../db/postgres/105_dev121_role_policy_session_guard.sql',import.meta.url),'utf8')
  await owner.query(manager.slice(manager.indexOf('CREATE TABLE ai_pdm_core.role_policy_session_authority'),
    manager.indexOf('CREATE FUNCTION ai_pdm_core.record_role_policy_session_authority_v1')))
  await owner.query('ALTER TABLE ai_pdm_core.role_policy_session_authority OWNER TO jenfu_ai_pdm_migrator')
  await owner.query('SET ROLE jenfu_ai_pdm_migrator')
  await owner.query(manager.slice(manager.indexOf('CREATE FUNCTION ai_pdm_core.record_role_policy_session_authority_v1'),manager.indexOf('CREATE FUNCTION ai_pdm_core.read_principal_session_authority_v2')))
  await owner.query('RESET ROLE')
  await owner.query('SET ROLE jenfu_ai_pdm_migrator')
  await owner.query(manager.slice(manager.indexOf('CREATE FUNCTION ai_pdm_core.lock_role_policy_catalog_v1'),
    manager.indexOf('CREATE FUNCTION ai_pdm_core.role_policy_lock_apply_snapshot_v1')))
  await owner.query('RESET ROLE')
  await owner.query('GRANT EXECUTE ON FUNCTION ai_pdm_core.require_role_policy_session_manager_v1(text,text,text,text) TO jenfu_ai_pdm_runtime')
  await owner.query('CREATE TABLE ai_pdm_core.principal_identity_cutovers(principal_id text PRIMARY KEY); ALTER TABLE ai_pdm_core.principal_identity_cutovers OWNER TO jenfu_ai_pdm_migrator')
  await owner.query(readFileSync(new URL('../db/postgres/113_dev121_principal_login_state.sql',import.meta.url),'utf8'))
  if (process.argv.includes('--with-probe')) await owner.query(`
    CREATE TABLE ai_pdm_core.settings_secret_probe_jobs(id text PRIMARY KEY);
    CREATE TABLE ai_pdm_core.settings_secret_activation_intents(id text PRIMARY KEY);
    ALTER TABLE ai_pdm_core.settings_secret_probe_jobs OWNER TO jenfu_ai_pdm_migrator;
    ALTER TABLE ai_pdm_core.settings_secret_activation_intents OWNER TO jenfu_ai_pdm_migrator;`)
  const install=()=>spawnSync(process.execPath,['scripts/install-local-host-people.mjs'],{encoding:'utf8',windowsHide:true,
    env:{...process.env,PDM_LOCAL_HOST_INSTALL_URL:`postgresql://postgres@127.0.0.1:${port}/jenfu_local_dev021_component`}})
  const installed=install()
  assert.equal(installed.status,0,installed.stderr)
  const identityColumns=await owner.query(`SELECT column_name FROM information_schema.columns
    WHERE table_schema='ai_pdm_core' AND table_name='principal_session_records'
      AND column_name IN ('identity_issuer','identity_subject','account_type') ORDER BY column_name`)
  assert.equal(identityColumns.rowCount,3)
  if (process.argv.includes('--with-probe')) {
    assert.equal((await owner.query(`SELECT 1 FROM information_schema.columns WHERE table_schema='ai_pdm_core'
      AND ((table_name='settings_secret_probe_jobs' AND column_name='initiator_authority_json') OR
           (table_name='settings_secret_activation_intents' AND column_name='session_id_hash'))`)).rowCount,2)
  }
  checks.push(process.argv.includes('--with-probe')?'owner-installer-114-115-probe-and-identity-schema-ready':'owner-installer-114-115-identity-schema-without-probe-feature')
  const managerGuard=(await owner.query(`SELECT pg_get_functiondef(
    'ai_pdm_core.assert_principal_account_manager_v1(text,text,text,text,text,text)'::regprocedure) AS definition`)).rows[0].definition
  assert.match(managerGuard,/session\.expires_at IS NULL/u)
  assert.match(managerGuard,/authorization_valid_until/u)
  assert.doesNotMatch(managerGuard,/orgmaster_contract|platform_contract/u)
  Object.assign(process.env,{NODE_ENV:'development',PDM_LOCAL_HOST_MODE:'standalone',
    PDM_DB_PROVIDER:'postgres',PDM_POSTGRES_URL:`postgresql://jenfu_ai_pdm_runtime:test@127.0.0.1:${port}/jenfu_local_dev021_component`,
    PDM_PUBLIC_BASE_URL:'http://localhost:12021',PDM_SESSION_REVOCATION_ENABLED:'1',PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED:'1',
    PDM_SESSION_ISSUER:'ai-pdm-local-host:standalone:http://localhost:12021',PDM_SESSION_AUDIENCE:'ai-pdm',PDM_SESSION_CURRENT_KEY_ID:'component',
    PDM_SESSION_CURRENT_SECRET:'c'.repeat(43),PDM_POSTGRES_POOLER_MODE:'off'})
  const local=await import('../src/lib/local-host.ts')
  const http=await import('../src/lib/jenfu-principal-http.ts')
  const guard=await import('../src/lib/jenfu-principal-request-guard.ts')
  const permissions=await import('../src/lib/jenfu-principal-permission-service.ts')
  globalThis.fetch=()=>{throw new Error('CENTRAL_DISABLED')}
  const request=(token='',method='POST')=>new Request('http://localhost:12021/api/auth/local-host',{method,
    headers:{origin:'http://localhost:12021',...(token?{cookie:local.localHostSessionCookie(token).split(';')[0]}:{})}})
  const authRoute=await import('../src/app/api/auth/local-host/route.ts')
  const login=async (id, measure)=>{
    const response=await authRoute.POST(new Request('http://localhost:12021/api/auth/local-host',{method:'POST',
      headers:{origin:'http://localhost:12021','content-type':'application/json'},body:JSON.stringify({id})}))
    measure?.(response.status)
    assert.equal(response.status,200)
    const cookie=response.headers.get('set-cookie'),prefix=local.localHostCookie()+'='
    assert.ok(cookie?.startsWith(prefix));return cookie.slice(prefix.length).split(';')[0]
  }
  if (process.argv.includes('--dev121-concurrent')) {
    await (await import('./qc-dev121-session-concurrent.mjs')).checkConcurrentLogins({
      owner, login, request, http, guard, local, permissions,
    })
    checks.push('ten-distinct-route-logins-admin-and-workspace-job-scope-logout-isolation')
  }
  const token=await login('engineer')
  const {verifyJenfuPrincipalSession}=await import('../src/lib/jenfu-principal-session.ts')
  const runtime=await local.localHostRuntime(request())
  const claims=verifyJenfuPrincipalSession(token,runtime.keyRing)
  assert.equal(claims.version,3)
  assert.equal(claims.expiresAt,null)
  assert.equal(claims.persistence,'local-unbounded')
  assert.equal(claims.policyVersion,'jenfu.local-session-policy.v1')
  const input=await http.principalRequestInput(token,request(token,'GET'))
  await guard.withVerifiedJenfuPrincipalRequest(input,async(tx,actor)=>{
    const {revalidateRolePolicyManager}=await import('../src/lib/role-policy-apply-authorization.ts')
    await assert.rejects(revalidateRolePolicyManager(tx,actor),{code:'ROLE_POLICY_MANAGER_REQUIRED'})
    const decisions=await permissions.evaluatePrincipalResourcePermissionsInSnapshot(tx,actor,[
      {permissionKind:'action',permissionCode:'numbering.workspace.update',resourceGroup:'drawing'}
    ],{workspaceCode:'company-jenfu'})
    assert.equal(decisions[0].allowed,true)
    const foreign=await permissions.evaluatePrincipalResourcePermissionsInSnapshot(tx,actor,[
      {permissionKind:'action',permissionCode:'numbering.workspace.update',resourceGroup:'drawing'}
    ],{workspaceCode:'another-company'})
    assert.equal(foreign[0].allowed,false)
  })
  await guard.withVerifiedJenfuPrincipalRequest({...input,nowSeconds:claims.issuedAt+700*24*60*60},async()=>true)
  checks.push('native-session-survives-700-days-within-local-eligibility')
  checks.push('native-login-reload-role-company-scope-central-disabled')
  const localRuntime=runtime
  await assert.rejects(localRuntime.database.transaction(tx=>tx.query(
    "SELECT ai_pdm_core.record_local_host_administrator_session_v1('engineer',:hash)",
    {hash:'a'.repeat(64)}),{isolationLevel:'serializable'}),{code:'42501'})
  await owner.query("UPDATE ai_pdm_core.local_host_test_people SET active=false WHERE id='engineer'")
  await assert.rejects(guard.withVerifiedJenfuPrincipalRequest(input,async()=>true),{code:'auth_session_invalid'})
  await assert.rejects(local.loginLocalHost(request(),'engineer'),/LOCAL_HOST_PERSON_DISABLED/)
  checks.push('identity-disable-revokes-native-session-and-disabled-person-denied')
  const adminToken=await login('administrator')
  const adminAuthorityInput=await http.principalRequestInput(adminToken,request(adminToken,'GET'))
  await guard.withVerifiedJenfuPrincipalRequest(adminAuthorityInput,async(tx,actor)=>{
    assert.equal(actor.permissions.canManageRolePolicy,true)
    const {revalidateRolePolicyManager}=await import('../src/lib/role-policy-apply-authorization.ts')
    await revalidateRolePolicyManager(tx,actor)
    const decisions=await permissions.evaluatePrincipalResourcePermissionsInSnapshot(tx,actor,[
      {permissionKind:'action',permissionCode:'pdm.drawing.review',resourceGroup:'drawing'},
      {permissionKind:'action',permissionCode:'pdm.drawing.publish',resourceGroup:'drawing'}
    ],{workspaceCode:'company-jenfu'})
    assert.ok(decisions.every(decision=>decision.allowed))
  },{readOnly:false,isolationLevel:'read_committed'})
  checks.push('app-administrator-business-review-publish-and-native-policy-manager')
  await owner.query("UPDATE ai_pdm_core.local_host_test_people SET role_id='role-rd',scope_kind='workspace',scope_key='company-jenfu' WHERE id='administrator'")
  await assert.rejects(guard.withVerifiedJenfuPrincipalRequest(adminAuthorityInput,async()=>true),{code:'auth_session_invalid'})
  const revocationResult=await owner.query("SELECT revoke_reason FROM ai_pdm_core.principal_session_records WHERE principal_id='pdm-standalone-administrator'")
  assert.equal(revocationResult.rows[0].revoke_reason,'standalone_assignment_changed')
  const secondToken=await login('administrator')
  const secondInput=await http.principalRequestInput(secondToken,request(secondToken,'GET'))
  await guard.withVerifiedJenfuPrincipalRequest(secondInput,async(tx,actor)=>{
    assert.notEqual(actor.permissions.canManageRolePolicy,true)
    const {revalidateRolePolicyManager}=await import('../src/lib/role-policy-apply-authorization.ts')
    await assert.rejects(revalidateRolePolicyManager(tx,actor),{code:'ROLE_POLICY_MANAGER_REQUIRED'})
  },{readOnly:false,isolationLevel:'read_committed'})
  checks.push('local-role-publication-rejects-login-A-and-login-B-uses-new-role')
  const reinstalled=install();assert.equal(reinstalled.status,0,reinstalled.stderr)
  await assert.rejects(guard.withVerifiedJenfuPrincipalRequest(adminAuthorityInput,async()=>true),{code:'auth_session_invalid'})
  await guard.withVerifiedJenfuPrincipalRequest(secondInput,async()=>true)
  checks.push('repeated-owner-installer-preserves-only-second-login')
  assert.equal((await local.logoutLocalHost(request(adminToken))).status,200)
  const adminInput=await http.principalRequestInput(adminToken,request(adminToken,'GET'))
  await assert.rejects(guard.withVerifiedJenfuPrincipalRequest(adminInput,async()=>true),{code:'auth_session_invalid'})
  await guard.withVerifiedJenfuPrincipalRequest(secondInput,async()=>true)
  checks.push('administrator-native-single-login-logout-leaves-login-B-active')
  await owner.query("UPDATE ai_pdm_core.local_host_test_people SET active=false WHERE id='administrator'")
  await assert.rejects(guard.withVerifiedJenfuPrincipalRequest(secondInput,async()=>true),{code:'auth_session_invalid'})
  checks.push('identity-disable-rejects-login-B-after-role-publication')
  console.log(JSON.stringify({status:'PASS',checks,environment:'disposable PostgreSQL component, synthetic catalog',
    productDrawingAndAttachmentJourney:'NOT_RUN'}))
} finally {
  try {
    const {closeAsyncDatabaseClient}=await import('../src/lib/db-async-provider.ts')
    await closeAsyncDatabaseClient()
  } catch (error) {
    console.error(JSON.stringify({event:'component-client-cleanup-unavailable',code:error.code ?? 'CLEANUP_IMPORT_FAILED'}))
  }
  await owner?.end()
  await admin?.end()
  if(started) run('pg_ctl',['-D',data,'-m','fast','-w','stop'])
  const evidence={checks,clusterStopped:true,taskDirectory:temporary}
  mkdirSync('.tmp',{recursive:true})
  writeFileSync(process.argv.includes('--with-probe')?'.tmp/dev021-postgres-component-probe-result.json':'.tmp/dev021-postgres-component-result.json',JSON.stringify(evidence,null,2))
  if(!temporary.startsWith(join(tmpdir(),'pdm-dev021-'))) throw new Error('CLEANUP_TARGET_INVALID')
  rmSync(temporary,{recursive:true,force:true})
}
