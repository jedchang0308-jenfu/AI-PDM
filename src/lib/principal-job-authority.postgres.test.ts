import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { createAsyncDatabaseClient, type AsyncDatabaseClient } from "./db-async-provider";
import { requireCurrentPrincipalJobAuthority, type PrincipalJobInitiator } from "./principal-job-authority";
import { AsyncSettingsSecretRepository, requireSettingsSecretProbeJobAuthority } from "./repositories/settings-secret-async-repository";
import type { VerifiedWorkloadActor } from "./worker-service-auth";
import { windowsServiceCredentialHash } from "./windows-service-devices";
import { requireOriginalSettingsSecretActivationAuthority } from "./settings-secret-activation-authority";
import type { SettingsSecretActivationIntent } from "./repositories/settings-secret-async-repository";
import { POST as claimRoute } from "../app/api/settings-secret-probe-jobs/claim/route";
import { POST as heartbeatRoute } from "../app/api/settings-secret-probe-jobs/[jobId]/heartbeat/route";
vi.mock("./db-async-provider",async original=>({...await original<typeof import("./db-async-provider")>(),getAsyncDatabaseClient:()=>runtime}));
vi.mock("./windows-service-owner-authorization", () => ({ requireWindowsServiceOwnerAuthorization: vi.fn(async () => undefined) }));
const initiator: PrincipalJobInitiator = { kind:"verified_principal",principalId:"p",employeeId:"e",pdmUserId:"u",companyId:"c",
  identityIssuer:"issuer",identitySubject:"subject",profileVersion:1,accountLifecycleVersion:1,authEpoch:0,
  authenticatedAt:"2026-12-11T00:00:00Z",sessionIssuedAt:"2026-12-11T00:00:00Z",sessionIdHash:"a".repeat(64) };
const permissions={version:1,resolutionVersion:2, grantsExpireAt: null,scopes:[["global",null]],permissions:{
  "action:settings.secret.manage":[[0,true,"role","a"]],"action:pdm.drawing.view":[[0,true,"role","a"]]}};
const owner={principalId:"p",companyId:"c",employeeId:"e",pdmUserId:"u",identityIssuer:"issuer",identitySubject:"subject"};
const token=Buffer.alloc(32,17).toString("base64url");
const worker={kind:"windows_service_device",id:"device:instance",deviceId:"device",instanceId:"instance",companyId:"c",
  credentialHash:windowsServiceCredentialHash(token),ownerPrincipalId:"p",owner:null,purposes:["settings_secret_probe"],
  capabilities:["solidworks_document_manager"],device:{}} as unknown as VerifiedWorkloadActor;
let admin:AsyncDatabaseClient,runtime:AsyncDatabaseClient,revoker:AsyncDatabaseClient;
describe.skipIf(!process.env.DEV121_JOBS_TEST_PG)("jobs with actual runtime-equivalent PostgreSQL ACL",()=>{
  beforeAll(async()=>{
    const connectionString=process.env.DEV121_JOBS_TEST_PG!;
    if(!/^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/postgres$/u.test(connectionString))throw new Error("TASK_OWNED_PG_REQUIRED");
    const config={kind:"postgres" as const,connectionString,searchPath:"ai_pdm_core,pg_catalog",maxConnections:1};
    admin=createAsyncDatabaseClient(config);runtime=createAsyncDatabaseClient(config);revoker=createAsyncDatabaseClient(config);
    await admin.execute(`CREATE ROLE jenfu_ai_pdm_migrator;CREATE ROLE jenfu_ai_pdm_runtime;
      CREATE SCHEMA ai_pdm_core AUTHORIZATION jenfu_ai_pdm_migrator;
      CREATE SCHEMA platform_contract;
      CREATE TABLE platform_contract.test_login(principal text PRIMARY KEY, epoch bigint NOT NULL, source text NOT NULL DEFAULT 'portal');
      CREATE FUNCTION platform_contract.login_active_v1(text,bigint,text) RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
        SELECT EXISTS (SELECT FROM platform_contract.test_login WHERE principal=$1 AND epoch=$2 AND source=$3)
        $$;
      REVOKE ALL ON FUNCTION platform_contract.login_active_v1(text,bigint,text) FROM PUBLIC;
      GRANT USAGE ON SCHEMA platform_contract TO jenfu_ai_pdm_runtime;
      GRANT EXECUTE ON FUNCTION platform_contract.login_active_v1(text,bigint,text) TO jenfu_ai_pdm_runtime;
      GRANT USAGE ON SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;
      CREATE TABLE users(id text PRIMARY KEY,company_id text);
      CREATE TABLE principal_accounts(principal_id text PRIMARY KEY,pdm_user_id text,company_id text,employee_id text,
        lifecycle_version bigint,profile_version bigint,account_status text,system_role_enabled boolean,session_invalid_before timestamptz,account_type text);
      CREATE TABLE principal_session_records(principal_id text,session_id_hash text,principal_auth_epoch bigint,lifecycle_version bigint,
        profile_version bigint,authenticated_at timestamptz,issued_at timestamptz,expires_at timestamptz,revoked_at timestamptz,
        permission_snapshot jsonb,PRIMARY KEY(principal_id,session_id_hash));
      CREATE TABLE local_host_test_people(id text PRIMARY KEY,active boolean);
      CREATE TABLE windows_service_devices(id text PRIMARY KEY,company_id text,credential_hash text,instance_id text,
        owner_principal_id text,status text,revoked_at timestamptz,protocol_version int,is_company_parser boolean,last_seen_at timestamptz);
      CREATE TABLE test_job_writes(id text PRIMARY KEY);
      CREATE TABLE settings_secret_activation_intents(id text,secret_reference_id text,state text,requested_at timestamptz);
      CREATE TABLE secret_references(id text PRIMARY KEY,vault_provider text,version int,fingerprint text);
      CREATE TABLE settings_secret_probe_jobs(id text PRIMARY KEY,secret_reference_id text,kind text,status text,locked_by text,locked_at timestamptz,
        heartbeat_at timestamptz,attempt_count int,max_attempts int,result_code text,reader_version text,created_by text,created_at timestamptz,
        completed_at timestamptz,updated_at timestamptz,company_id text,initiator_principal_id text,initiator_profile_version bigint,
        purpose text,worker_completion_json jsonb,completion_digest text,completion_test_run_id text);
      GRANT ALL ON ALL TABLES IN SCHEMA ai_pdm_core TO jenfu_ai_pdm_migrator;
      GRANT SELECT ON ALL TABLES IN SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;
      GRANT UPDATE(revoked_at) ON principal_session_records TO jenfu_ai_pdm_runtime;
      GRANT UPDATE(last_seen_at) ON windows_service_devices TO jenfu_ai_pdm_runtime;
      GRANT INSERT ON test_job_writes TO jenfu_ai_pdm_runtime;
      GRANT SELECT,INSERT,UPDATE ON settings_secret_probe_jobs TO jenfu_ai_pdm_runtime;`);
    await admin.execute(`ALTER TABLE settings_secret_probe_jobs OWNER TO jenfu_ai_pdm_migrator;
      ALTER TABLE settings_secret_activation_intents OWNER TO jenfu_ai_pdm_migrator;
      ALTER TABLE principal_session_records OWNER TO jenfu_ai_pdm_migrator;`);
    await admin.execute(await readFile(new URL("../../db/postgres/115_dev121_job_original_login.sql",import.meta.url),"utf8"));
    await runtime.execute("SET ROLE jenfu_ai_pdm_runtime");
  });
  beforeEach(async()=>{
    await admin.execute("TRUNCATE platform_contract.test_login; INSERT INTO platform_contract.test_login VALUES('p',0)");
    await admin.execute("TRUNCATE test_job_writes,settings_secret_probe_jobs,principal_session_records,principal_accounts,users,local_host_test_people,windows_service_devices,secret_references");
    await admin.execute("INSERT INTO secret_references VALUES('reference','google_secret_manager',1,'fingerprint')");
    await admin.execute("INSERT INTO users VALUES('u','c');INSERT INTO principal_accounts VALUES('p','u','c','e',1,1,'active',true,NULL,'human_personal')");
    await admin.execute(`INSERT INTO windows_service_devices VALUES('device','c',:hash,'instance','p','active',NULL,1,false,NULL)`,{hash:worker.credentialHash});
    await admin.execute(`INSERT INTO principal_session_records VALUES('p',:hash,0,1,1,:at,:at,clock_timestamp()+interval '1 hour',NULL,:permissions,'issuer','subject','human_personal')`,
      {hash:initiator.sessionIdHash,at:initiator.sessionIssuedAt,permissions:JSON.stringify(permissions)});
    await admin.execute(`INSERT INTO settings_secret_probe_jobs(id,secret_reference_id,kind,status,attempt_count,max_attempts,created_by,created_at,updated_at,
      company_id,initiator_principal_id,initiator_profile_version,purpose,initiator_authority_json)
      VALUES('probe','reference','solidworks_document_manager','pending',0,2,'u',clock_timestamp(),clock_timestamp(),'c','p',1,'settings_secret_probe',:authority)`,
      {authority:JSON.stringify(initiator)});
  });
  afterAll(async()=>{await runtime?.close();await revoker?.close();await admin?.close();});
  it("requires fresh authorization when the old snapshot has no grant boundary",async()=>{
    const check=()=>runtime.transaction(tx=>requireCurrentPrincipalJobAuthority(tx,initiator,{linkedEntityType:"drawing_revision"}));
    await check();
    await admin.execute("UPDATE principal_session_records SET permission_snapshot=permission_snapshot-'grantsExpireAt'");
    await expect(check()).rejects.toMatchObject({status:403});
  });
  it("rejects an expired permission snapshot while the original login stays active",async()=>{
    const check=()=>runtime.transaction(tx=>requireCurrentPrincipalJobAuthority(tx,initiator,{linkedEntityType:"drawing_revision"}));
    await admin.execute("UPDATE principal_session_records SET permission_snapshot=permission_snapshot || jsonb_build_object('grantsExpireAt',clock_timestamp()+interval '1 minute')");
    await check();
    await admin.execute("UPDATE principal_session_records SET permission_snapshot=permission_snapshot || jsonb_build_object('grantsExpireAt',clock_timestamp())");
    await expect(check()).rejects.toMatchObject({status:403});
  });
  it("requires the original server-selected login even with the same person and epoch",async()=>{
    const check=()=>runtime.transaction(tx=>requireCurrentPrincipalJobAuthority(tx,initiator,{linkedEntityType:"drawing_revision"}));
    await admin.execute(`UPDATE principal_session_records SET permission_snapshot=permission_snapshot || '{"verifiedAiLoginSource":"projed"}'::jsonb`);
    await expect(check()).rejects.toMatchObject({status:403});
    await admin.execute("UPDATE platform_contract.test_login SET source='projed'");
    await check();
    await admin.execute("UPDATE principal_session_records SET permission_snapshot=permission_snapshot-'verifiedAiLoginSource'");
    await expect(check()).rejects.toMatchObject({status:403});
  });
  it("claims, renews and rejects wrong owner/attempt using real lease predicates",async()=>{
    const repository=new AsyncSettingsSecretRepository(runtime);
    expect(await repository.claimProbeJob(worker.id,"c",new Date().toISOString(),2,{...owner,principalId:"other"},worker)).toBeNull();
    const claimed=await repository.claimProbeJob(worker.id,"c",new Date().toISOString(),2,owner,worker);
    expect(claimed).toMatchObject({status:"running",attemptCount:1});
    expect(await repository.heartbeatProbeJob("probe","wrong-device","c",new Date().toISOString(),1,owner,worker)).toBe(false);
    expect(await repository.heartbeatProbeJob("probe",worker.id,"c",new Date().toISOString(),2,owner,worker)).toBe(false);
    expect(await repository.heartbeatProbeJob("probe",worker.id,"c",new Date().toISOString(),1,owner,worker)).toBe(true);
    await runtime.transaction(async tx=>{await requireSettingsSecretProbeJobAuthority(tx,claimed!);
      expect(await new AsyncSettingsSecretRepository(tx).completeProbeJob({id:"probe",workerId:worker.id,companyId:"c",owner,
        status:"passed",resultCode:null,readerVersion:"fixture",completedAt:new Date().toISOString(),leaseAttempt:1,workerCompletionJson:"{}"})).toBe(true);});
  });
  it("termination rejects claim and cannot be replaced by another login",async()=>{
    await admin.execute("UPDATE principal_session_records SET revoked_at=clock_timestamp()");
    await admin.execute(`INSERT INTO principal_session_records SELECT principal_id,:hash,principal_auth_epoch,lifecycle_version,profile_version,
      authenticated_at,issued_at,expires_at,NULL,permission_snapshot,identity_issuer,identity_subject,account_type FROM principal_session_records`,{hash:"b".repeat(64)});
    const repository=new AsyncSettingsSecretRepository(runtime);
    expect(await repository.claimProbeJob(worker.id,"c",new Date().toISOString(),2,owner,worker)).toBeNull();
    expect((await admin.queryOne<{status:string;result_code:string}>("SELECT status,result_code FROM settings_secret_probe_jobs")))
      .toEqual({status:"blocked",result_code:"probe_original_login_retry_required"});
    await expect(runtime.transaction(tx=>requireSettingsSecretProbeJobAuthority(tx,
      {initiatorPrincipalId:"p",initiatorProfileVersion:1,createdBy:"u",companyId:"c",initiatorAuthorityJson:initiator} as never))).rejects.toMatchObject({status:403});
    const successor=await repository.enqueueProbeJob({id:"fresh-probe",secretReferenceId:"fresh-reference",kind:"solidworks_document_manager",
      createdBy:"u",createdAt:new Date().toISOString(),companyId:"c",initiatorPrincipalId:"p",initiatorProfileVersion:1,
      purpose:"settings_secret_probe",initiator:{...initiator,sessionIdHash:"b".repeat(64)}});
    expect((await repository.claimProbeJob(worker.id,"c",new Date().toISOString(),2,owner,worker))?.id).toBe(successor.id);
  });
  it("supports local unbounded login without re-evaluating a changed local role",async()=>{
    await admin.execute(`INSERT INTO principal_session_records SELECT principal_id,:hash,principal_auth_epoch,lifecycle_version,profile_version,
      authenticated_at,issued_at,NULL,NULL,permission_snapshot,:localIssuer,identity_subject,account_type FROM principal_session_records`,
      {hash:"d".repeat(64),localIssuer:"urn:ai-pdm:standalone-test"});
    await admin.execute("INSERT INTO local_host_test_people VALUES('subject',true)");
    const local={...initiator,sessionIdHash:"d".repeat(64),identityIssuer:"urn:ai-pdm:standalone-test"};
    await runtime.transaction(tx=>requireCurrentPrincipalJobAuthority(tx,local,{linkedEntityType:"drawing_revision"}));
    await admin.execute("UPDATE local_host_test_people SET active=false");
    await expect(runtime.transaction(tx=>requireCurrentPrincipalJobAuthority(tx,local,{linkedEntityType:"drawing_revision"}))).rejects.toMatchObject({status:403});
  });
  const consent={consentPrincipalId:"p",consentEmployeeId:"e",consentPdmUserId:"u",companyId:"c",
    identityIssuer:"issuer",identitySubject:"subject",profileVersion:1,accountLifecycleVersion:1,authEpoch:0,
    authenticatedAt:initiator.authenticatedAt,sessionIssuedAt:initiator.sessionIssuedAt,sessionIdHash:initiator.sessionIdHash} as SettingsSecretActivationIntent;
  it("denies the original job after central logout even when local records are unchanged",async()=>{
    const check=()=>runtime.transaction(tx=>requireCurrentPrincipalJobAuthority(tx,initiator,{linkedEntityType:"drawing_revision"}));
    await check();
    await admin.execute("UPDATE platform_contract.test_login SET epoch=epoch+1");
    await expect(check()).rejects.toMatchObject({status:403});
  });
  it("proves original consent with local authority and only the shared login predicate available",async()=>{
    expect(await runtime.transaction(tx=>requireOriginalSettingsSecretActivationAuthority(tx,consent))).toEqual({principalId:"p",pdmUserId:"u",companyId:"c"});
    await admin.execute("UPDATE principal_accounts SET account_status='suspended'");
    await expect(runtime.transaction(tx=>requireOriginalSettingsSecretActivationAuthority(tx,consent))).rejects.toMatchObject({code:"consent_auth_barrier"});
  });
  it.each([{identityIssuer:"other"},{identitySubject:"other"},{authEpoch:1},{profileVersion:2},
    {accountLifecycleVersion:2},{consentEmployeeId:"other"},{consentPdmUserId:"other"},{companyId:"other"},
    {sessionIdHash:"b".repeat(64)}])("rejects independent local consent identity drift %o",async change=>{
    await expect(runtime.transaction(tx=>requireOriginalSettingsSecretActivationAuthority(tx,{...consent,...change}))).rejects.toMatchObject({code:"consent_identity_changed"});
  });
  it("makes typed login identity immutable and rejects historical missing proof",async()=>{
    await expect(admin.execute("UPDATE principal_session_records SET identity_subject='other'")).rejects.toMatchObject({code:"23514"});
    await admin.execute(`INSERT INTO principal_session_records SELECT principal_id,:hash,principal_auth_epoch,lifecycle_version,profile_version,
      authenticated_at,issued_at,expires_at,NULL,permission_snapshot,NULL,NULL,NULL FROM principal_session_records`,{hash:"b".repeat(64)});
    await expect(runtime.transaction(tx=>requireOriginalSettingsSecretActivationAuthority(tx,{...consent,sessionIdHash:"b".repeat(64)}))).rejects.toMatchObject({code:"consent_identity_changed"});
  });
  it("runs normal claim/heartbeat routes through device-only auth and original-login repo checks",async()=>{
    const request=(body:unknown,path="claim")=>new Request("https://pdm.test/api/settings-secret-probe-jobs/"+path,{method:"POST",
      headers:{authorization:"Bearer "+token,"x-pdm-worker-id":worker.id,"content-type":"application/json"},body:JSON.stringify(body)});
    expect((await claimRoute(request({workerId:worker.id}))).status).toBe(200);
    expect((await heartbeatRoute(request({workerId:worker.id,leaseAttempt:1},"probe/heartbeat"),{params:Promise.resolve({jobId:"probe"})})).status).toBe(200);
    expect((await heartbeatRoute(request({workerId:worker.id,leaseAttempt:2},"probe/heartbeat"),{params:Promise.resolve({jobId:"probe"})})).status).toBe(409);
    await admin.execute("UPDATE windows_service_devices SET status='revoked'");
    expect((await claimRoute(request({workerId:worker.id}))).status).toBe(403);
  });
  it("runs an hour of legacy empty polling without permission to read any human state",async()=>{
    await admin.execute("DELETE FROM settings_secret_probe_jobs;REVOKE SELECT ON principal_session_records,principal_accounts FROM jenfu_ai_pdm_runtime");
    try {
      for(let i=0;i<360;i++){
        const request=new Request("https://pdm.test/api/settings-secret-probe-jobs/claim",{method:"POST",
          headers:{authorization:"Bearer "+token,"x-pdm-worker-id":worker.id,"content-type":"application/json"},body:JSON.stringify({workerId:worker.id})});
        expect((await claimRoute(request)).status).toBe(204);
      }
    } finally {await admin.execute("GRANT SELECT ON principal_session_records,principal_accounts TO jenfu_ai_pdm_runtime");}
  }, 30_000); // 360 sequential real DB claims. The outer isolated runner still enforces 90 seconds.
  it("serializes completion before confirmed logout and rejects every later write",async()=>{
    let release!:()=>void,locked!:()=>void;
    const held=new Promise<void>(resolve=>{release=resolve;});const acquired=new Promise<void>(resolve=>{locked=resolve;});
    const write=runtime.transaction(async tx=>{await requireCurrentPrincipalJobAuthority(tx,initiator,{linkedEntityType:"drawing_revision"});
      locked();await held;await tx.execute("INSERT INTO test_job_writes VALUES('before-logout')");});
    await acquired;
    const pid=(await revoker.queryOne<{pid:number}>("SELECT pg_backend_pid() AS pid"))!.pid;
    const logout=revoker.execute("UPDATE principal_session_records SET revoked_at=clock_timestamp()");
    let waiting=false;
    for(let i=0;i<100;i++){if((await admin.queryOne<{wait_event_type:string}>("SELECT wait_event_type FROM pg_stat_activity WHERE pid=:pid",{pid}))?.wait_event_type==="Lock"){waiting=true;break;}await new Promise(resolve=>setTimeout(resolve,10));}
    expect(waiting).toBe(true);release();await write;await logout;
    await expect(runtime.transaction(async tx=>{await requireCurrentPrincipalJobAuthority(tx,initiator,{linkedEntityType:"drawing_revision"});
      await tx.execute("INSERT INTO test_job_writes VALUES('after-logout')");})).rejects.toMatchObject({status:403});
    expect(await admin.query("SELECT id FROM test_job_writes")).toEqual([{id:"before-logout"}]);
  });
});
