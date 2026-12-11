import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import pg from 'pg';
const temporary=mkdtempSync(join(tmpdir(),'pdm-dev121-login-'));
const data=join(temporary,'cluster');
const bin=process.env.PDM_POSTGRES_BIN??process.env.PGBIN??(process.platform==='win32'?'C:/Program Files/PostgreSQL/18/bin':'');
const port=await new Promise((resolve,reject)=>{const server=createServer();server.once('error',reject);
 server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port));});});
function run(name,args){const result=spawnSync(join(bin,name+(process.platform==='win32'?'.exe':'')),args,{windowsHide:true,encoding:'utf8',stdio:name==='pg_ctl'?'ignore':'pipe'});
 assert.equal(result.status,0,result.stderr||result.stdout||result.error?.code);
 return result.stdout?.trim();}
const sql=name=>readFileSync(new URL('../db/postgres/'+name,import.meta.url),'utf8');
let started=false,admin,db,writer,revoker,racingLogin,racingPublisher,freshLogin;
const checks=[];
try{
 console.log(JSON.stringify({postgresVersion:run('postgres',['--version']),platform:process.platform}));
 run('initdb',['-D',data,'-A','trust','-U','postgres','--no-locale','-E','UTF8']);
 run('pg_ctl',['-D',data,'-l',join(temporary,'pg.log'),'-o',`-h 127.0.0.1 -p ${port} -c shared_buffers=16MB`,'-w','start']);started=true;
 console.log(JSON.stringify({project:process.cwd(),purpose:'DEV121 login snapshot DB semantics',port,cluster:data,cleanup:'stop exact task cluster and remove temporary directory'}));
 const config={host:'127.0.0.1',port,user:'postgres',database:'postgres'};
 admin=new pg.Client(config);await admin.connect();await admin.query('CREATE DATABASE jenfu_local_dev121_login');
 config.database='jenfu_local_dev121_login';db=new pg.Client(config);await db.connect();
 await db.query(`CREATE ROLE jenfu_ai_pdm_migrator NOLOGIN;CREATE ROLE jenfu_ai_pdm_runtime NOLOGIN;
 CREATE SCHEMA ai_pdm_core AUTHORIZATION jenfu_ai_pdm_migrator;CREATE SCHEMA ai_pdm_contract AUTHORIZATION jenfu_ai_pdm_migrator;
 SET ROLE jenfu_ai_pdm_migrator;
 CREATE TABLE ai_pdm_core.users(id text PRIMARY KEY,company_id text);
 CREATE TABLE ai_pdm_core.principal_accounts(principal_id text PRIMARY KEY,employee_id text,pdm_user_id text,company_id text,
 account_status text,system_role_enabled boolean,account_type text,lifecycle_version bigint,profile_version bigint,session_invalid_before timestamptz);
 CREATE TABLE ai_pdm_core.principal_session_records(principal_id text,session_id_hash text,principal_auth_epoch bigint,
 authenticated_at timestamptz,issued_at timestamptz,expires_at timestamptz,revoked_at timestamptz,revoke_reason text,
 assurance_level text,lifecycle_version bigint,profile_version bigint,authorization_valid_until timestamptz,PRIMARY KEY(principal_id,session_id_hash));
 CREATE TABLE ai_pdm_core.role_catalog_publications(application_id text,catalog_version text,status text);
 CREATE TABLE ai_pdm_core.role_priority_versions(status text,priority_json text);
 CREATE TABLE ai_pdm_core.active_role_catalog(application_id text,catalog_version text);
 CREATE TABLE ai_pdm_core.role_policy_session_authority(principal_id text,session_id_hash text,identity_issuer text,identity_subject text,source_boundary timestamptz,PRIMARY KEY(principal_id,session_id_hash));
 CREATE TABLE ai_pdm_core.command_writes(id text);
 CREATE TABLE ai_pdm_core.test_catalog(stable_role_id text,role_code text,subject_kind text,allowed_scope_kinds jsonb,permissions jsonb);
 CREATE VIEW ai_pdm_contract.v_application_role_catalog_v1 AS SELECT 'jenfu.platform-entitlement.v1'::text contract_version,
 'ai-pdm'::text application_id,true assignable,test_catalog.* FROM ai_pdm_core.test_catalog;
 CREATE FUNCTION ai_pdm_core.lock_role_policy_catalog_v1() RETURNS void LANGUAGE sql AS $$SELECT$$;
 GRANT USAGE ON SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;
 GRANT SELECT,INSERT,UPDATE ON ai_pdm_core.principal_session_records TO jenfu_ai_pdm_runtime;
 GRANT INSERT ON ai_pdm_core.command_writes TO jenfu_ai_pdm_runtime;
 RESET ROLE;`);
 await db.query(sql('104_dev121_principal_session_revocation.sql'));
 const account=sql('076_dev121_principal_account_command_grants_v4.sql');await db.query(account);
 const manager=sql('105_dev121_role_policy_session_guard.sql');
 await db.query(manager.slice(manager.indexOf('CREATE FUNCTION ai_pdm_core.record_role_policy_session_authority_v1'),manager.indexOf('CREATE FUNCTION ai_pdm_core.read_principal_session_authority_v2')));
 await db.query('ALTER FUNCTION ai_pdm_core.record_role_policy_session_authority_v1(jsonb,text,text,text,text,text) OWNER TO jenfu_ai_pdm_migrator');
 await db.query(`INSERT INTO ai_pdm_core.users VALUES('profile','company-jenfu');
 INSERT INTO ai_pdm_core.principal_accounts VALUES('person','employee','profile','company-jenfu','active',true,'human_privileged',1,1,NULL);
 INSERT INTO ai_pdm_core.role_catalog_publications VALUES('ai-pdm','old','active');
 INSERT INTO ai_pdm_core.role_priority_versions VALUES('active','[]');
 INSERT INTO ai_pdm_core.active_role_catalog VALUES('ai-pdm','old');`);
 await db.query(sql('114_dev121_login_snapshot_lifetime.sql'));
 const snapshot={version:1,resolutionVersion:2,sourceVersion:'1',catalogVersion:'old',canManageRolePolicy:true};
 const session=async(hash,permissions=snapshot)=>db.query(`INSERT INTO ai_pdm_core.principal_session_records
 (principal_id,session_id_hash,principal_auth_epoch,authenticated_at,issued_at,expires_at,assurance_level,lifecycle_version,profile_version,permission_snapshot)
 VALUES('person',$1,0,now(),now(),now()+interval '1 hour','aal1',1,1,$2)`,[hash,permissions]);
 const a='a'.repeat(64),b='b'.repeat(64);await session(a);await session(b,{...snapshot,canManageRolePolicy:false});
 await db.query(`INSERT INTO ai_pdm_core.role_policy_session_authority VALUES('person',$1,'issuer','subject',now()-interval '1 day')`,[a]);
 await db.query(`UPDATE ai_pdm_core.role_catalog_publications SET status='retired';UPDATE ai_pdm_core.role_priority_versions SET priority_json='["rd"]';UPDATE ai_pdm_core.active_role_catalog SET catalog_version='new'`);
 assert.equal((await db.query('SELECT count(*)::int count FROM ai_pdm_core.principal_session_records WHERE revoked_at IS NULL')).rows[0].count,2);
 assert.ok((await db.query('SELECT ai_pdm_core.require_role_policy_session_manager_v1($1,$2,$3,$4) deadline',['person',a,'issuer','subject'])).rows[0].deadline);
 await assert.rejects(db.query('SELECT ai_pdm_core.require_role_policy_session_manager_v1($1,$2,$3,$4)',['person',b,'issuer','subject']),{code:'42501'});
 checks.push('catalog-priority-publication-and-grant-boundary-preserve-existing-sessions-and-exact-manager');
 const operation=randomUUID(),digest='1'.repeat(64),opHash='2'.repeat(64),event=randomUUID();
 const apply=(e,phase,operationId=operation,baseline=1)=>db.query('SELECT ai_pdm_core.apply_principal_session_publication_v2($1,$2,$3,$4,$5,$6,$7,$8) receipt',[e,operationId,phase,digest,opHash,['person'],baseline,baseline+1]).then(r=>r.rows[0].receipt);
 const prepared=await apply(event,'prepare');assert.equal(prepared.sessionsPreserved,true);assert.deepEqual(await apply(event,'prepare'),prepared);
 await assert.rejects(apply(randomUUID(),'prepare'),{code:'23505'});
 const terminal=randomUUID();const published=await apply(terminal,'published');assert.equal(published.contractVersion,'ai-pdm.session-publication-receipt.v2');
 assert.deepEqual(await apply(terminal,'published'),published);await assert.rejects(apply(randomUUID(),'cancelled'),{code:'23505'});
 const cancelledOperation=randomUUID();await apply(randomUUID(),'prepare',cancelledOperation,2);await apply(randomUUID(),'cancelled',cancelledOperation,2);
 assert.equal((await db.query('SELECT count(*)::int count FROM ai_pdm_core.principal_session_records WHERE revoked_at IS NULL')).rows[0].count,2);
 checks.push('v2-prepare-publish-cancel-replay-preserves-sessions-and-conflicts-fail-closed');
 // A separate source fixture models the existing OrgMaster authority reader's
 // one MVCC source snapshot. Login uses SERIALIZABLE and the real runtime ACL;
 // publication and login synchronize only through the installed native fence.
 const race='race-person';
 await db.query(`CREATE TABLE ai_pdm_core.test_login_source(principal_id text PRIMARY KEY,source_version bigint,allowed boolean);
   GRANT SELECT ON ai_pdm_core.test_login_source TO jenfu_ai_pdm_runtime;
   INSERT INTO ai_pdm_core.test_login_source VALUES('race-person',1,true);
   INSERT INTO ai_pdm_core.users VALUES('race-profile','company-jenfu');
   INSERT INTO ai_pdm_core.principal_accounts VALUES('race-person','race-employee','race-profile','company-jenfu','active',true,'human_personal',1,1,NULL);`);
 racingLogin=new pg.Client({...config,statement_timeout:5000});racingPublisher=new pg.Client({...config,statement_timeout:5000});freshLogin=new pg.Client({...config,statement_timeout:5000});
 await Promise.all([racingLogin,racingPublisher,freshLogin].map(async client=>{await client.connect();await client.query('SET ROLE jenfu_ai_pdm_runtime');}));
 const hash=()=>randomUUID().replaceAll('-','').repeat(2);
 const resolveSource=async client=>{
   const source=(await client.query('SELECT source_version,allowed FROM ai_pdm_core.test_login_source WHERE principal_id=$1',[race])).rows[0];
   return {...snapshot,sourceVersion:source.source_version,scopes:[['global',null]],
     permissions:{'action:pdm.drawing.view':[[0,source.allowed,'rd','assignment']]}};
 };
 const register=(client,id,permission,principal=race)=>client.query(`INSERT INTO ai_pdm_core.principal_session_records
   (principal_id,session_id_hash,principal_auth_epoch,authenticated_at,issued_at,expires_at,assurance_level,lifecycle_version,profile_version,permission_snapshot)
   VALUES($1,$2,0,now(),now(),now()+interval '1 hour','aal1',1,1,$3)`,[principal,id,permission]);
 const v2=(client,eventId,operationId,phase,baseline=1,principals=[race],operationDigest=opHash)=>client.query(
   'SELECT ai_pdm_core.apply_principal_session_publication_v2($1,$2,$3,$4,$5,$6,$7,$8) receipt',
   [eventId,operationId,phase,digest,operationDigest,principals,baseline,baseline+1]).then(result=>result.rows[0].receipt);
 const v1=(client,eventId,operationId,phase,baseline=1,principals=[race])=>client.query(
   'SELECT ai_pdm_core.apply_principal_session_revocation_v1($1,$2,$3,$4,$5,$6,NULL,NULL,$7,$8) receipt',
   [eventId,operationId,phase,digest,opHash,principals,baseline,baseline+1]).then(result=>result.rows[0].receipt);
 const waitForLock=async client=>{
   for(let attempt=0;attempt<100;attempt++){
     if((await db.query('SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1',[client.processID])).rows[0].wait_event_type==='Lock')return;
     await new Promise(resolve=>setTimeout(resolve,10));
   }
   assert.fail('expected actual PostgreSQL fence lock wait');
 };
 const loginA=hash(),sourceA=await resolveSource(freshLogin);await register(freshLogin,loginA,sourceA);
 const firstRace=randomUUID();
 await racingLogin.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 const oldSource=await resolveSource(racingLogin);
 const racePrepare=await v2(racingPublisher,randomUUID(),firstRace,'prepare');assert.equal(racePrepare.sessionsPreserved,true);
 await assert.rejects(register(freshLogin,hash(),await resolveSource(freshLogin)),{code:'42501'});
 assert.equal((await freshLogin.query('SELECT ai_pdm_core.lock_principal_session_for_command_v1($1,$2) active',[race,loginA])).rows[0].active,true);
 await db.query('UPDATE ai_pdm_core.test_login_source SET source_version=2,allowed=false WHERE principal_id=$1',[race]);
 const raceTerminal=randomUUID();const racePublished=await v2(racingPublisher,raceTerminal,firstRace,'published');
 assert.deepEqual(await v2(racingPublisher,raceTerminal,firstRace,'published'),racePublished);
 await assert.rejects(register(racingLogin,hash(),oldSource),{code:'40001'});await racingLogin.query('ROLLBACK');
 const loginB=hash(),sourceB=await resolveSource(freshLogin);await register(freshLogin,loginB,sourceB);
 assert.equal(sourceB.sourceVersion,'2');assert.equal(sourceB.permissions['action:pdm.drawing.view'][0][1],false);
 assert.deepEqual((await db.query('SELECT permission_snapshot FROM ai_pdm_core.principal_session_records WHERE session_id_hash=$1',[loginA])).rows[0].permission_snapshot,sourceA);
 assert.equal((await freshLogin.query('SELECT ai_pdm_core.lock_principal_session_for_command_v1($1,$2) active',[race,loginA])).rows[0].active,true);
 for(const stale of [oldSource,{...sourceB,sourceVersion:undefined},{...sourceB,sourceVersion:'unknown'},
   {...sourceB,sourceVersion:'9999999999999999999'},{...sourceB,resolutionVersion:1}]){
   await assert.rejects(register(freshLogin,hash(),stale),{code:'42501'});
 }
 checks.push('published-receipt-fences-in-flight-old-login-and-stale-fresh-source-while-login-A-stays-valid');
 // A login which has already registered may finish before prepare. Prepare
 // waits for that commit, and preserves that login's old snapshot afterwards.
 await racingLogin.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 const beforeFence=await resolveSource(racingLogin),admitted=hash();await register(racingLogin,admitted,beforeFence);
 const secondRace=randomUUID();const waitingPrepare=v2(racingPublisher,randomUUID(),secondRace,'prepare',2);void waitingPrepare.catch(()=>{});
 await waitForLock(racingPublisher);await racingLogin.query('COMMIT');await waitingPrepare;
 await db.query('UPDATE ai_pdm_core.test_login_source SET source_version=3,allowed=true WHERE principal_id=$1',[race]);
 await v2(racingPublisher,randomUUID(),secondRace,'published',2);
 assert.equal((await db.query("SELECT permission_snapshot->>'sourceVersion' version,revoked_at FROM ai_pdm_core.principal_session_records WHERE session_id_hash=$1",[admitted])).rows[0].version,'2');
 assert.equal((await freshLogin.query('SELECT ai_pdm_core.lock_principal_session_for_command_v1($1,$2) active',[race,admitted])).rows[0].active,true);
 checks.push('prepare-drains-admitted-login-before-ack-without-revoking-its-frozen-snapshot');
 // Cancellation changes the same row too: an earlier MVCC snapshot must retry,
 // while a fresh login may use the unchanged committed source after cancellation.
 const cancelRace=randomUUID();await racingLogin.query('BEGIN ISOLATION LEVEL SERIALIZABLE');const cancellationSource=await resolveSource(racingLogin);
 const cancellationPrepare=randomUUID();await v2(racingPublisher,cancellationPrepare,cancelRace,'prepare',3);
 await assert.rejects(register(freshLogin,hash(),cancellationSource),{code:'42501'});
 const cancellationTerminal=randomUUID();const cancelled=await v2(racingPublisher,cancellationTerminal,cancelRace,'cancelled',3);
 assert.deepEqual(await v2(racingPublisher,cancellationTerminal,cancelRace,'cancelled',3),cancelled);
 await assert.rejects(register(racingLogin,hash(),cancellationSource),{code:'40001'});await racingLogin.query('ROLLBACK');
 await register(freshLogin,hash(),await resolveSource(freshLogin));
 assert.equal((await db.query('SELECT minimum_permission_source_version FROM ai_pdm_core.principal_session_issuance_controls WHERE principal_id=$1',[race])).rows[0].minimum_permission_source_version,'3');
 await assert.rejects(v2(racingPublisher,randomUUID(),randomUUID(),'prepare',2),{code:'23505'});
 await assert.rejects(v1(racingPublisher,randomUUID(),randomUUID(),'prepare',2),{code:'23505'});
 checks.push('cancelled-publication-requires-in-flight-login-retry-and-keeps-monotonic-source-floor');
 // Even identical operation UUIDs cannot cross protocol ownership or alter
 // the prepared version. Old or foreign terminal events leave issuance blocked.
 const protocolRace=randomUUID();await racingPublisher.query('BEGIN');await v2(racingPublisher,randomUUID(),protocolRace,'prepare',3);
 const competingLegacyPrepare=assert.rejects(v1(freshLogin,randomUUID(),protocolRace,'prepare',3),{code:'23505'});
 await waitForLock(freshLogin);await racingPublisher.query('COMMIT');await competingLegacyPrepare;
 // Replaying an older completed v2 event is a historical readback, not an
 // instruction to release the newer operation currently blocking issuance.
 assert.deepEqual(await v2(racingPublisher,raceTerminal,firstRace,'published'),racePublished);
 assert.equal((await db.query('SELECT pending_publication_v2_operation_id FROM ai_pdm_core.principal_session_issuance_controls WHERE principal_id=$1',[race])).rows[0].pending_publication_v2_operation_id,protocolRace);
 await assert.rejects(v1(racingPublisher,randomUUID(),protocolRace,'prepare',3),{code:'23505'});
 await assert.rejects(v1(racingPublisher,randomUUID(),protocolRace,'cancelled',3),{code:'23505'});
 await assert.rejects(v2(racingPublisher,randomUUID(),protocolRace,'cancelled',4),{code:'23505'});
 await assert.rejects(v2(racingPublisher,randomUUID(),protocolRace,'cancelled',3,['other-principal']),{code:'23505'});
 await assert.rejects(register(freshLogin,hash(),await resolveSource(freshLogin)),{code:'42501'});
 await v2(racingPublisher,randomUUID(),protocolRace,'cancelled',3);
 const legacy='legacy-person',legacyOperation=randomUUID();await v1(racingPublisher,randomUUID(),legacyOperation,'prepare',3,[legacy]);
 await assert.rejects(v2(racingPublisher,randomUUID(),legacyOperation,'prepare',3,[legacy]),{code:'23505'});
 await assert.rejects(v2(racingPublisher,randomUUID(),legacyOperation,'cancelled',3,[legacy]),{code:'23505'});
 assert.equal((await db.query('SELECT pending_operation_id FROM ai_pdm_core.principal_session_issuance_controls WHERE principal_id=$1',[legacy])).rows[0].pending_operation_id,legacyOperation);
 await v1(racingPublisher,randomUUID(),legacyOperation,'published',3,[legacy]);
 await assert.rejects(v2(racingPublisher,randomUUID(),randomUUID(),'prepare',3,[legacy]),{code:'23505'});
 const adoptLegacy=randomUUID();await v2(racingPublisher,randomUUID(),adoptLegacy,'prepare',4,[legacy]);
 await v2(racingPublisher,randomUUID(),adoptLegacy,'published',4,[legacy]);
 const newerLegacy=randomUUID();await v1(racingPublisher,randomUUID(),newerLegacy,'prepare',5,[legacy]);
 await v1(racingPublisher,randomUUID(),newerLegacy,'published',5,[legacy]);
 await assert.rejects(register(freshLogin,hash(),{...snapshot,sourceVersion:'5'},legacy),{code:'42501'});
 await register(freshLogin,hash(),{...snapshot,sourceVersion:'6'},legacy);
 checks.push('v2-adopted-login-also-obeys-newer-genuine-v1-publication-source-floor');
 checks.push('v1-v2-and-mismatched-version-scope-terminals-cannot-release-another-fence');
 // A v2 terminal must not clear an independently pending global logout fence.
 const globalTarget='global-person',globalPending=randomUUID(),ordinaryPending=randomUUID();
 await racingPublisher.query(`SELECT ai_pdm_core.apply_principal_session_revocation_v1($1,$2,'global_prepare',$3,$4,$5,0,NULL,NULL,NULL)`,[randomUUID(),globalPending,digest,opHash,[globalTarget]]);
 await v2(racingPublisher,randomUUID(),ordinaryPending,'prepare',1,[globalTarget]);await v2(racingPublisher,randomUUID(),ordinaryPending,'cancelled',1,[globalTarget]);
 assert.equal((await db.query('SELECT pending_global_count FROM ai_pdm_core.principal_session_issuance_controls WHERE principal_id=$1',[globalTarget])).rows[0].pending_global_count,1);
 await assert.rejects(freshLogin.query(`INSERT INTO ai_pdm_core.principal_session_records
   (principal_id,session_id_hash,principal_auth_epoch,authenticated_at,issued_at,expires_at,assurance_level,lifecycle_version,profile_version,permission_snapshot)
   VALUES($1,$2,0,now(),now(),now()+interval '1 hour','aal1',1,1,$3)`,[globalTarget,hash(),snapshot]),{code:'42501'});
 await racingPublisher.query(`SELECT ai_pdm_core.apply_principal_session_revocation_v1($1,$2,'global_cancelled',$3,$4,$5,0,NULL,NULL,NULL)`,[randomUUID(),globalPending,digest,opHash,[globalTarget]]);
 checks.push('ordinary-cancellation-cannot-release-independent-global-logout-fence');
 // Record exact lower-tier account permissions through the trusted login recorder.
 await db.query(`INSERT INTO ai_pdm_core.test_catalog VALUES('role-pdm-admin','pdm_admin','employee','["workspace"]',
 '[{"kind":"action","code":"accounts.lifecycle.manage","allowed":true},{"kind":"action","code":"accounts.session.revoke","allowed":false}]')`);
 const c='c'.repeat(64);
 await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 await db.query(`SELECT ai_pdm_core.record_role_policy_session_authority_v1(jsonb_build_object(
 'contract_version','orgmaster.ai-pdm-session-authority.v1','source_version','7','evaluated_at',transaction_timestamp(),
 'accounts',jsonb_build_array(jsonb_build_object('contract_version','organization.active-principal.v1','principal_id','person','employee_id','employee',
 'principal_issuer','issuer','principal_subject','subject','employee_status','active','account_type','human_privileged')),
 'grants',jsonb_build_array(jsonb_build_object('contract_version','jenfu.orgmaster.ai-pdm-principal-grants.v6','application_id','ai-pdm',
 'principal_id','person','employee_id','employee','stable_role_id','role-pdm-admin','role_code','pdm_admin','subject_kind','employee',
 'scope_kind','workspace','scope_key','current','assignment_version_id','version','assignment_version',7,'published_at',transaction_timestamp(),
 'valid_from',transaction_timestamp(),'valid_until',transaction_timestamp()+interval '1 second'))), 'person','employee','issuer','subject',$1)`,[c]);
 await session(c,{...snapshot,sourceVersion:'7'});await db.query('COMMIT');
 await new Promise(resolve=>setTimeout(resolve,1100));
 await db.query('SELECT ai_pdm_core.assert_principal_account_manager_v1($1,$2,$3,$4,$5,$6)',['person','issuer','subject',c,'company-jenfu','accounts.lifecycle.manage']);
 await assert.rejects(db.query('SELECT ai_pdm_core.assert_principal_account_manager_v1($1,$2,$3,$4,$5,$6)',['person','issuer','subject',c,'company-jenfu','accounts.session.revoke']),{code:'42501'});
 await assert.rejects(db.query('SELECT ai_pdm_core.assert_principal_account_manager_v1($1,$2,$3,$4,$5,$6)',['person','issuer','wrong',c,'company-jenfu','accounts.lifecycle.manage']),{code:'42501'});
 checks.push('native-account-proof-preserves-precise-lower-tier-allow-deny-and-issuer');
 await db.query("UPDATE ai_pdm_core.principal_accounts SET account_status='suspended'");
 await assert.rejects(db.query('SELECT ai_pdm_core.require_role_policy_session_manager_v1($1,$2,$3,$4)',['person',a,'issuer','subject']),{code:'42501'});
 await db.query("UPDATE ai_pdm_core.principal_accounts SET account_status='active'");
 await db.query("UPDATE ai_pdm_core.principal_session_records SET expires_at=now()-interval '1 second' WHERE session_id_hash=$1",[b]);
 assert.equal((await db.query('SELECT ai_pdm_core.lock_principal_session_for_command_v1($1,$2) active',['person',b])).rows[0].active,false);
 checks.push('disable-and-own-session-expiry-reject');
 // A real in-flight writer drains before global logout acknowledges.
 writer=new pg.Client(config);revoker=new pg.Client(config);await writer.connect();await revoker.connect();
 await writer.query('BEGIN');assert.equal((await writer.query('SELECT ai_pdm_core.lock_principal_session_for_command_v1($1,$2) active',['person',a])).rows[0].active,true);
 const globalOperation=randomUUID();const revoke=revoker.query(`SELECT ai_pdm_core.apply_principal_session_revocation_v1($1,$2,'global_prepare',$3,$4,$5,0,NULL,NULL,NULL)`,[randomUUID(),globalOperation,digest,opHash,['person']]);
 let waiting=false;for(let attempt=0;attempt<100;attempt++) {const row=(await db.query('SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1',[revoker.processID])).rows[0];if(row.wait_event_type==='Lock'){waiting=true;break;}await new Promise(resolve=>setTimeout(resolve,10));}
 assert.equal(waiting,true);await writer.query("INSERT INTO ai_pdm_core.command_writes VALUES('before-logout')");await writer.query('COMMIT');await revoke;
 assert.equal((await writer.query('SELECT ai_pdm_core.lock_principal_session_for_command_v1($1,$2) active',['person',a])).rows[0].active,false);
 checks.push('real-global-logout-drains-in-flight-write-and-rejects-subsequent-command');
 console.log(JSON.stringify({status:'PASS',checks}));
}finally{
 await Promise.allSettled([racingLogin,racingPublisher,freshLogin,writer,revoker,db,admin].filter(Boolean).map(client=>client.end()));
 if(started)run('pg_ctl',['-D',data,'-m','immediate','-w','stop']);
 rmSync(temporary,{recursive:true,force:true});
}
