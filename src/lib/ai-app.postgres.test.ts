import fs from "node:fs";
import http from "node:http";
import { createHash, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { createAsyncDatabaseClient, getAsyncDatabaseClient, type AsyncDatabaseClient } from "@/lib/db-async-provider";
import { issueJenfuPrincipalSession, verifyJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { hashJenfuPrincipalSessionId, JenfuPrincipalSessionRegistry } from "@/lib/jenfu-principal-session-registry";
import { principalAssurancePolicyHash } from "@/lib/jenfu-principal-assurance";
import { hashAiToken, lockAiConnection, revokeAiConnection, withAiSession } from "@/lib/ai-app-session";
import { describeAiApp, invokeAiApp, invokeAiSession, readbackAiOperation } from "@/lib/ai-app-service";
import type { PrincipalSessionPermissions } from "@/lib/principal-session-permission-snapshot";
import { resolveAiStagedFiles,finishAiStagedFiles,readAiUpload } from "@/lib/ai-upload-store";
import { handlePdmSessionRevocation } from "@/lib/pdm-session-revocation";
import { digestPdmRevocation, type PdmRevocationPayload } from "@/lib/pdm-session-revocation-contract";
import { signLocalAiRequest } from "../../contracts/ai-app/v1/local-workload.mjs";
import { aiNativeCatalog } from "@/lib/ai-native-dispatch";
import { withAiNativeDatabase } from "@/lib/ai-native-context";
import { POST as readbackPost } from "@/app/api/ai/v1/operations/readback/route";
import { POST as checkedPost } from "@/app/api/ai/v1/invoke-checked/route";
import { GET as describeGet } from "@/app/api/ai/v1/describe/route";

const native = vi.hoisted(() => ({ dispatch: vi.fn(), visible: vi.fn(async () => true) }));
vi.mock("@/lib/ai-native-dispatch", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/ai-native-dispatch")>();
  return { ...actual, dispatchNative: native.dispatch, nativeOperationVisible: native.visible };
});
const url = process.env.DEV134_TEST_POSTGRES_URL;
const suite = url ? describe : describe.skip;
const keyRing = { issuer: "http://localhost:12025", audience: "dev134-test", currentKeyId: "test", keys: { test: randomBytes(48).toString("hex") } };
const issuer = "https://securetoken.google.com/dev134-test";
const trust = { enabled: false, domains: [], allowAal1PrivilegedPilot: false };
let db: AsyncDatabaseClient, admin: pg.Client;
function permissions(admin = false): PrincipalSessionPermissions {
  return { version: 1, resolutionVersion: 2, grantsExpireAt: null, sourceVersion: "native-source-v1", assignmentVersion: 1,
    assignmentVersionId: "version-one", catalogVersion: "native-catalog-v1", employeeName: "合成測試本人",
    scopes: [["global", null]], permissions: { "action:numbering.workspace.update": [[0, true, "rd", "test-assignment"]] },
    ...(admin ? { applicationAdministrator: [0, true, "application_system_admin", "native-test-app-admin"] as [number, boolean, string, string] } : {}) };
}
async function session(principalId: string, connectionId = randomUUID(), administrator = false, override?:PrincipalSessionPermissions) {
  const effective=override??permissions(administrator);
  const token = randomBytes(32).toString("base64url"), now = Math.floor(Date.now() / 1000);
  const signed = issueJenfuPrincipalSession({ principalId, employeeId: `employee-${principalId}`,
    identityIssuer: issuer, identitySubject: `provider-${principalId}`, authEpoch: 1, accountLifecycleVersion: 1,
    profileVersion: 1, companyId: "company-test", authenticatedAt: now - 5, assuranceLevel: "aal1", secondFactor: null,
    assurancePolicyHash: principalAssurancePolicyHash(trust), maxAgeSeconds: 600 }, keyRing, now);
  const claims = verifyJenfuPrincipalSession(signed, keyRing);
  await admin.query("INSERT INTO platform_contract.test_login VALUES($1,$2) ON CONFLICT DO NOTHING",[principalId,claims.authEpoch]);
  await db.transaction(async snapshot => {
    await snapshot.execute(`INSERT INTO ai_pdm_core.users(id,company_id) VALUES(:principalId,'company-test') ON CONFLICT DO NOTHING`, { principalId });
    await snapshot.execute(`INSERT INTO ai_pdm_core.principal_accounts
      (principal_id,pdm_user_id,company_id,employee_id) VALUES(:principalId,:principalId,'company-test',:employeeId) ON CONFLICT DO NOTHING`,
    { principalId, employeeId: `employee-${principalId}` });
    await new JenfuPrincipalSessionRegistry(snapshot).register(claims, effective);
    await lockAiConnection(snapshot, connectionId, 1);
    if (claims.expiresAt === null) throw new Error("Expected a bounded AI session");
    await snapshot.execute(`INSERT INTO ai_pdm_core.ai_app_sessions
      (token_hash,connection_id,generation,environment,principal_id,native_session_hash,native_token,expires_at,authorization_version)
      VALUES(:hash,:connectionId,1,'local',:principalId,:nativeHash,:signed,:expiresAt,:authorizationVersion)`,
    { hash: hashAiToken(token), connectionId, principalId, nativeHash: hashJenfuPrincipalSessionId(claims.sessionId), signed,
      expiresAt: new Date(claims.expiresAt * 1000).toISOString(), authorizationVersion: `${effective.sourceVersion}:${effective.catalogVersion}` });
  });
  return { token, connectionId, claims };
}
suite("DEV-134 real PostgreSQL / synthetic native identities (not human acceptance)", () => {
  beforeAll(async () => {
    const target = new URL(url!);
    expect(target.hostname).toBe("127.0.0.1"); expect(target.pathname).toBe("/dev134_native_guard_test");
    admin = new pg.Client({ connectionString: url }); await admin.connect();
    const marker = (await admin.query(`SELECT shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database') AS marker`)).rows[0].marker;
    expect(marker).toBe(`ai-pdm.dev134.synthetic-native-test.v1:${process.env.DEV134_TEST_NONCE}`);
    await admin.query(`CREATE ROLE jenfu_ai_pdm_migrator; CREATE ROLE jenfu_ai_pdm_runtime;
      CREATE SCHEMA platform_contract;
      CREATE TABLE platform_contract.test_login(principal text PRIMARY KEY, epoch bigint);
      CREATE FUNCTION platform_contract.login_active_v1(text,bigint,text) RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
          SELECT $3='portal' AND EXISTS (SELECT FROM platform_contract.test_login WHERE principal=$1 AND epoch=$2)
        $$;
      GRANT USAGE ON SCHEMA platform_contract TO jenfu_ai_pdm_runtime,jenfu_ai_pdm_migrator;
      CREATE SCHEMA ai_pdm_core AUTHORIZATION jenfu_ai_pdm_migrator;
      GRANT USAGE ON SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;
      SET ROLE jenfu_ai_pdm_migrator;
      CREATE TABLE ai_pdm_core.users(id text PRIMARY KEY,company_id text);
      CREATE TABLE ai_pdm_core.principal_accounts(principal_id text PRIMARY KEY,pdm_user_id text,company_id text,employee_id text,
        account_type text DEFAULT 'human_personal',lifecycle_version integer DEFAULT 1,profile_version integer DEFAULT 1,account_status text DEFAULT 'active',system_role_enabled boolean DEFAULT true,session_invalid_before timestamptz);
      CREATE TABLE ai_pdm_core.principal_session_records(principal_id text,session_id_hash text,principal_auth_epoch integer,lifecycle_version integer,
        profile_version integer,authenticated_at timestamptz,issued_at timestamptz,expires_at timestamptz,revoked_at timestamptz,revoke_reason text,
        assurance_level text,assurance_policy_hash text,PRIMARY KEY(principal_id,session_id_hash));
      CREATE TABLE ai_pdm_core.dev134_effects(id uuid PRIMARY KEY,value text);
      CREATE TABLE ai_pdm_core.role_catalog_publications(application_id text,catalog_version text,status text);
      INSERT INTO ai_pdm_core.role_catalog_publications VALUES('ai-pdm','native-catalog-v1','active');
      CREATE TABLE ai_pdm_core.role_priority_versions(status text,priority_json text);
      INSERT INTO ai_pdm_core.role_priority_versions VALUES('active','[]');
      GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;
      RESET ROLE`);
    await admin.query(fs.readFileSync("db/postgres/104_dev121_principal_session_revocation.sql", "utf8"));
    await admin.query(fs.readFileSync("db/postgres/115_dev121_job_original_login.sql", "utf8"));
    await admin.query(fs.readFileSync("db/postgres/112_dev134_ai_app_sessions.sql", "utf8"));
    db = createAsyncDatabaseClient({ kind: "postgres", connectionString: url!, searchPath: "ai_pdm_core,pg_catalog", maxConnections: 8 });
    for (const [name, value] of Object.entries({ PDM_AI_ENVIRONMENT: "local", PDM_AI_ORIGIN: keyRing.issuer, PORTAL_AI_ENVIRONMENT: "local",
      PDM_SESSION_ISSUER: keyRing.issuer, PDM_SESSION_AUDIENCE: keyRing.audience, PDM_SESSION_CURRENT_KEY_ID: "test", PDM_SESSION_CURRENT_SECRET: keyRing.keys.test,
      PDM_AUTH_MODE: "firebase_bff", PDM_JENFU_PLATFORM_AUTH_MODE: "on", JENFU_FIREBASE_PROJECT_ID: "dev134-test", PDM_FIREBASE_PROJECT_ID: "dev134-test",
      JENFU_IDENTITY_ISSUER: issuer, JENFU_IDENTITY_AUDIENCE: "dev134-test", PDM_SESSION_REVOCATION_ENABLED: "1", PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED: "1" })) vi.stubEnv(name, value);
    vi.stubEnv("NODE_ENV", "development");
  });
  afterAll(async () => { await db?.close(); await admin?.end(); vi.unstubAllEnvs(); });
  it("uses the real native snapshot guard with no upstream authorization objects present", async () => {
    const ceo = await session("ceo", undefined, true), employee = await session("employee");
    for (const current of [ceo, employee]) {
      await withAiSession(db, current.token, async (_snapshot, _delegated, _input, verified) => {
        expect(verified.session.principalId).toBe(current.claims.principalId);
        expect(verified.permissions?.employeeName).toBe("合成測試本人");
      });
    }
    await admin.query("UPDATE ai_pdm_core.principal_accounts SET account_status='suspended' WHERE principal_id='employee'");
    await expect(withAiSession(db, employee.token, async () => true)).rejects.toThrow("auth_session_invalid");
  });
  it("checks descriptor, visibility and kind over signed HTTP before any effect, including attachments",async()=>{
    const actor=await session("checked-writer"),origin=keyRing.issuer,operationId=randomUUID();
    const keys=generateKeyPairSync("ed25519");
    const privateKey=keys.privateKey.export({format:"pem",type:"pkcs8"}).toString();
    const publicKey=keys.publicKey.export({format:"pem",type:"spki"}).toString();
    vi.stubEnv("JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON",JSON.stringify({platform:publicKey}));
    vi.stubEnv("PDM_AI_ENABLED","1");
    const call=async(payload?:Record<string,unknown>,route="invoke-checked",sessionToken=actor.token)=>{
      const requestId=String(payload?.requestId??randomUUID()),method=payload?"POST":"GET",url=origin+"/api/ai/v1/"+(payload?route:"describe");
      const body=payload?JSON.stringify({contractVersion:"jenfu.ai-app.v1",requestId,...payload}):"";
      const proof=signLocalAiRequest({privateKey,subject:"platform",audience:origin,method,url,body});
      const req=new Request(url,{method,headers:{authorization:"JenfuLocal "+proof,"content-type":"application/json",
        "x-request-id":requestId,"x-jenfu-ai-session":sessionToken},body:payload?body:undefined});
      const response=await withAiNativeDatabase(db,()=>!payload?describeGet(req):route==="operations/readback"?readbackPost(req):checkedPost(req));
      return {status:response.status,body:await response.json()};
    };
    const description=await call();
    expect(description).toMatchObject({status:200,body:{checkedInvoke:true}});
    const expectedDescriptorVersion=description.body.descriptorVersion;
    expect(expectedDescriptorVersion).toMatch(/^ai-pdm\.checked\.v2\.[a-f0-9]{64}$/);
    const command={operation:"native.numbering.records.post",input:{body:{coreName:"checked"}},operationId,
      expectedKind:"command",expectedDescriptorVersion};
    const attachment={operation:"native.handoff.export.get",input:{action:"download"},expectedKind:"attachment",expectedDescriptorVersion};
    native.visible.mockResolvedValue(false);
    const hidden=await call();
    expect(hidden.body).toMatchObject({descriptorVersion:expectedDescriptorVersion,operations:[],coverage:{data:[],operations:[]}});
    native.visible.mockResolvedValue(true);
    native.dispatch.mockClear();
    vi.stubEnv("PDM_AI_ENABLED","0");
    expect((await call(command)).status).toBe(503);
    vi.stubEnv("PDM_AI_ENABLED","1");
    for(const expectedDescriptorVersion of [undefined,"","x".repeat(129)]){
      expect((await call({...command,expectedDescriptorVersion})).status).toBe(400);
    }
    for(const change of [{expectedDescriptorVersion:expectedDescriptorVersion.replace(".v2.",".v1.")},{expectedDescriptorVersion:"previous"},{expectedKind:"query"},{operation:"retired.command"}]){
      expect(await call({...command,...change})).toMatchObject({status:409,body:{error:{code:"descriptor_changed",retryable:false}}});
    }
    native.visible.mockResolvedValueOnce(false);
    expect((await call(command)).status).toBe(403);
    native.visible.mockResolvedValueOnce(false);
    expect((await call(attachment)).status).toBe(403);
    expect((await call({...attachment,expectedKind:"query"})).status).toBe(409);
    expect(native.dispatch).not.toHaveBeenCalled();
    expect((await admin.query("SELECT 1 FROM ai_pdm_core.ai_app_operations WHERE operation_id=$1",[operationId])).rowCount).toBe(0);
    native.dispatch.mockResolvedValueOnce({mimeType:"application/pdf",base64:"AQ=="});
    expect(await call(attachment)).toMatchObject({status:200,body:{data:{base64:"AQ=="}}});
    const legacyPermissions=permissions();
    delete legacyPermissions.grantsExpireAt;
    const legacy=await session("legacy-reader",randomUUID(),false,legacyPermissions);
    const end=Date.now()+1500;
    const timed=await session("timed-reader",randomUUID(),false,{...permissions(),grantsExpireAt:new Date(end).toISOString()});
    native.dispatch.mockResolvedValueOnce({mimeType:"application/pdf",base64:"AQ=="});
    expect(await call(attachment,"invoke-checked",timed.token)).toMatchObject({status:200,body:{data:{base64:"AQ=="}}});
    const callsBeforeExpiry=native.dispatch.mock.calls.length;
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,end-Date.now()+10)));
    for(const token of [timed.token,legacy.token]){
      const denied=await call(attachment,"invoke-checked",token);
      expect(denied.status).toBe(401);
      expect(JSON.stringify(denied.body)).not.toContain("AQ==");
    }
    expect(native.dispatch.mock.calls.length).toBe(callsBeforeExpiry);
    native.dispatch.mockImplementation(async(snapshot:AsyncDatabaseClient,_input,_verified,op,_raw,_requestId,id)=>{
      if(op.kind==="command")await snapshot.execute("INSERT INTO ai_pdm_core.dev134_effects VALUES(:id,'checked')",{id});
      return {id,applied:true};
    });
    const platform=process.env.DEV023_PLATFORM_QA_ROOT;
    if(process.env.DEV023_LOST_FINAL_CHECK==="1"){
      if(!platform)throw Error("DEV023_PLATFORM_QA_ROOT required");
      const {lostFinalCheck}=await import(/* @vite-ignore */ platform.replaceAll("\\","/")+"/scripts/dev023-lost-final-check.ts");
      const id=randomUUID(),before=native.dispatch.mock.calls.length;
      await lostFinalCheck({appKey:"ai_pdm",principalId:actor.claims.principalId,employeeId:actor.claims.employeeId,
        command:{...command,operationId:id,requestId:randomUUID(),contractVersion:"jenfu.ai-app.v1"},
        dispatch:(route:string,body:Record<string,unknown>)=>call(body,route)});
      expect(native.dispatch.mock.calls.length).toBe(before+1);
      expect((await admin.query("SELECT 1 FROM ai_pdm_core.dev134_effects WHERE id=$1",[id])).rowCount).toBe(1);
    }
    expect((await call(command)).status).toBe(200);
    expect((await call(command)).status).toBe(200);
    native.visible.mockResolvedValueOnce(false);
    expect((await call(command)).status).toBe(403);
    expect((await admin.query("SELECT 1 FROM ai_pdm_core.dev134_effects WHERE id=$1",[operationId])).rowCount).toBe(1);
    const audit=randomUUID();
    native.dispatch.mockImplementationOnce(async(snapshot:AsyncDatabaseClient)=>{
      await snapshot.execute("INSERT INTO ai_pdm_core.dev134_effects VALUES(:id,'storage-audit')",{id:audit});
      return {base64:"AQ==",nextOffset:1,sha256:"a".repeat(64)};
    });
    const first=await call(attachment);
    expect(first.status).toBe(200);
    const cursor=first.body.completeness.nextCursor;
    expect(cursor).toMatch(/:1$/);
    expect((await admin.query("SELECT 1 FROM ai_pdm_core.dev134_effects WHERE id=$1",[audit])).rowCount).toBe(1);
    const next={...attachment,input:{...attachment.input,cursor}};
    native.dispatch.mockResolvedValueOnce({base64:"Ag=="});
    const beforeChunk=native.dispatch.mock.calls.length;
    expect(await call(next)).toMatchObject({status:200,body:{data:{base64:"Ag=="}}});
    expect(native.dispatch.mock.calls.length).toBe(beforeChunk+1);
    expect(native.dispatch.mock.calls.at(-1)?.[4]).toMatchObject({byteOffset:1,attachmentSha256:"a".repeat(64)});
    await admin.query("DELETE FROM ai_pdm_core.ai_app_query_pages WHERE token_hash=$1",[hashAiToken(actor.token)]);
    expect((await call(next)).status).toBe(409);
    // DEV-136: the owner read completed, but the caller lost access before delivery.
    const beforeRead=native.dispatch.mock.calls.length;
    native.dispatch.mockImplementationOnce(async()=>{
      await revokeAiConnection(db,actor.connectionId,1);
      return {mimeType:"application/pdf",base64:"AQ==",thumbnail:"private-preview",nextOffset:1,sha256:"a".repeat(64)};
    });
    const denied=await call(attachment);
    expect(native.dispatch.mock.calls.length).toBe(beforeRead+1);
    expect(denied.status).toBe(401);
    expect(JSON.stringify(denied.body)).not.toMatch(/AQ==|private-preview|nextCursor|nextOffset/);
    expect((await admin.query("SELECT 1 FROM ai_pdm_core.ai_app_query_pages WHERE token_hash=$1",[hashAiToken(actor.token)])).rowCount).toBe(0);
    expect((await call(attachment)).status).toBe(401);
  },process.env.DEV023_LOST_FINAL_CHECK==="1"?90000:undefined);
  it("serializes duplicate commands, rejects input conflict, and reads status without replay", async () => {
    const actor = await session("writer"), operationId = randomUUID(), operation = "native.numbering.records.post";
    native.dispatch.mockImplementation(async (snapshot: AsyncDatabaseClient, _input, _verified, op, _raw, _requestId, id) => {
      if (op.kind === "command") await snapshot.execute("INSERT INTO ai_pdm_core.dev134_effects VALUES(:id,'once')", { id });
      return { id, applied: true };
    });
    const invoke = (input = { body: { coreName: "original" } }) => withAiSession(db, actor.token,
      (snapshot, session, principal, verified) => invokeAiApp(snapshot, session, principal, verified,
        { requestId: randomUUID(), operation, input, operationId }));
    await invoke(); await invoke();
    expect((await admin.query("SELECT count(*)::integer AS n FROM ai_pdm_core.dev134_effects WHERE id=$1", [operationId])).rows[0].n).toBe(1);
    await expect(invoke({ body: { coreName: "changed" } })).rejects.toThrow("operation_conflict");
    const calls = native.dispatch.mock.calls.length;
    const status = await withAiSession(db, actor.token, (snapshot, session, _principal, verified) =>
      readbackAiOperation(snapshot, session, verified, { operationId }));
    expect(status.state).toBe("committed"); expect(native.dispatch.mock.calls.length).toBe(calls);
    const other = await session("other-writer");
    expect((await withAiSession(db, other.token, (snapshot, session, _principal, verified) =>
      readbackAiOperation(snapshot, session, verified, { operationId }))).state).toBe("not_found");
  });
  it("rolls back the receipt and effect together on a native failure", async () => {
    const actor = await session("failure-writer"), operationId = randomUUID();
    native.dispatch.mockImplementationOnce(async (snapshot: AsyncDatabaseClient) => {
      await snapshot.execute("INSERT INTO ai_pdm_core.dev134_effects VALUES(:id,'rollback')", { id: operationId }); throw Error("native failure");
    });
    await expect(withAiSession(db, actor.token, (snapshot, session, principal, verified) => invokeAiApp(snapshot, session, principal, verified,
      { requestId: randomUUID(), operation: "native.numbering.records.post", input: {}, operationId }))).rejects.toThrow("native failure");
    expect((await admin.query("SELECT count(*)::integer AS n FROM ai_pdm_core.dev134_effects WHERE id=$1", [operationId])).rows[0].n).toBe(0);
    expect((await admin.query("SELECT count(*)::integer AS n FROM ai_pdm_core.ai_app_operations WHERE operation_id=$1", [operationId])).rows[0].n).toBe(0);
  });
  it("re-authorizes an action receipt through the original native parent read without replaying its mutation", async () => {
    const actor = await session("action-writer"), operationId = randomUUID();
    native.dispatch.mockImplementation(async (snapshot: AsyncDatabaseClient, _input, _verified, op, _raw, _requestId, id) => {
      if (op.kind === "command") await snapshot.execute("INSERT INTO ai_pdm_core.dev134_effects VALUES(:id,'action')", { id });
      return { id: "work-one", rowVersion: 2 };
    });
    const invoke = () => withAiSession(db, actor.token, (snapshot, session, principal, verified) => invokeAiApp(snapshot, session, principal, verified,
      { requestId: randomUUID(), operation: "native.pdm.drawing_revision_works.by_work_id.cancel.post",
        input: { path: { workId: "work-one" }, body: { expectedVersion: 1 } }, operationId }));
    expect((await invoke()).data).toMatchObject({ id: "work-one", rowVersion: 2 });
    expect((await invoke()).data).toMatchObject({ id: "work-one", rowVersion: 2 });
    expect(native.dispatch.mock.calls.at(-1)?.[3].path).toBe("/api/pdm/drawing-revision-works/[workId]");
    expect((await admin.query("SELECT count(*)::integer AS n FROM ai_pdm_core.dev134_effects WHERE id=$1", [operationId])).rows[0].n).toBe(1);
  });
  it("fences revoke against a real in-flight transaction, rejects late generation, leaves another connection valid", async () => {
    const first = await session("revoked-person"), second = await session("revoked-person");
    let release!: () => void, entered!: () => void;
    const ready = new Promise<void>(resolve => { entered = resolve; }), barrier = new Promise<void>(resolve => { release = resolve; });
    const inFlight = withAiSession(db, first.token, async () => { entered(); await barrier; return "authorized-before-barrier"; });
    await ready;
    let acknowledged = false;
    const revocation = revokeAiConnection(db, first.connectionId, 1).then(value => { acknowledged = true; return value; });
    for (let count = 0; count < 100; count++) {
      const waiting = (await admin.query("SELECT count(*)::integer AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()" )).rows[0].n;
      if (waiting > 0) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(acknowledged).toBe(false); release(); await inFlight;
    const receipt = await revocation;
    expect(receipt.state).toBe("revoked");
    expect((await revokeAiConnection(db, first.connectionId, 1)).receiptId).toBe(receipt.receiptId);
    await expect(withAiSession(db, first.token, async () => true)).rejects.toThrow("connection_revoked");
    await expect(db.transaction(snapshot => lockAiConnection(snapshot, first.connectionId, 1))).rejects.toThrow("connection_revoked");
    expect(await withAiSession(db, second.token, async () => true)).toBe(true);
  });
  it("binds query cursors to the same session, query and still-visible native snapshot", async () => {
    const actor = await session("pager"), other = await session("pager");
    native.dispatch.mockResolvedValue({ drawings: [{ id: "first", revision: "1.0" }, { id: "second", revision: "2.0" }, { id: "third", revision: "3.0" }] });
    const invoke = (token: string, input: Record<string, unknown>) => withAiSession(db, token,
      (snapshot, session, principal, verified) => invokeAiApp(snapshot, session, principal, verified,
        { requestId: randomUUID(), operation: "native.numbering.drawings.get", input }));
    const first = await invoke(actor.token, { pageSize: 1 });
    expect(first.completeness.state).toBe("page"); expect((first.data as { drawings: unknown[] }).drawings).toHaveLength(1);
    const cursor = first.completeness.nextCursor;
    expect((await invoke(actor.token, { pageSize: 1, cursor })).data).toMatchObject({ drawings: [{ id: "second" }] });
    await expect(invoke(other.token, { pageSize: 1, cursor })).rejects.toThrow("cursor_stale");
    await expect(invoke(actor.token, { pageSize: 1, cursor, query: { query: "changed" } })).rejects.toThrow("cursor_stale");
    native.dispatch.mockResolvedValue({ drawings: [{ id: "now-hidden" }] });
    await expect(invoke(actor.token, { pageSize: 1, cursor })).rejects.toThrow("cursor_stale");
    expect(aiNativeCatalog.denominator.routes).toBe(new Set(aiNativeCatalog.operations.map(entry => entry.file)).size);
  });
  it("authenticates real native revoke HTTP and persists its barrier and stable receipt in a separate cluster",async()=>{
    const actor=await session("native-central-revoke"),other=await session("native-central-other");
    const keys=generateKeyPairSync("ed25519"),privateKey=keys.privateKey.export({format:"pem",type:"pkcs8"}).toString(),publicKey=keys.publicKey.export({format:"pem",type:"spki"}).toString();
    const server=http.createServer((incoming,outgoing)=>{
      const chunks:Buffer[]=[];
      incoming.on("data",x=>chunks.push(x));incoming.on("end",()=>{
        void (async()=>{
          const request=new Request(`http://localhost:${port}${incoming.url}`,{method:"POST",headers:{"content-type":"application/json",authorization:String(incoming.headers.authorization??"")},body:Buffer.concat(chunks)});
          const response=await handlePdmSessionRevocation(request,incoming.url?.endsWith("/readback")??false);
          outgoing.writeHead(response.status,Object.fromEntries(response.headers));outgoing.end(await response.text());
        })().catch(()=>{outgoing.writeHead(500);outgoing.end('{}');});
      });
    });
    await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
    const port=(server.address() as {port:number}).port,origin=`http://localhost:${port}`;
    vi.stubEnv("PDM_AI_ORIGIN",origin);vi.stubEnv("PDM_DB_PROVIDER","postgres");vi.stubEnv("PDM_POSTGRES_URL",url!);
    vi.stubEnv("JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON",JSON.stringify({platform:publicKey}));
    const payload: PdmRevocationPayload={contractVersion:"jenfu.pdm-session-revocation.v1",sourceApp:"orgmaster",targetApp:"ai-pdm",eventId:randomUUID(),operationId:randomUUID(),principalIds:[actor.claims.principalId],phase:"prepare",baselineVersion:"1",publicationVersion:"2",sourceEpoch:null,revokedBefore:null};
    const wire={...payload,digest:digestPdmRevocation(payload)};
    const call=(raw:Record<string,unknown>,readback=false)=>new Promise<{status:number;data:Record<string,unknown>}>((resolve,reject)=>{
      const endpoint="/api/internal/pdm-session-revocation/v1"+(readback?"/readback":""),body=JSON.stringify(raw);
      const proof=signLocalAiRequest({privateKey,subject:"platform",audience:origin,method:"POST",url:origin+endpoint,body});
      const request=http.request({hostname:"127.0.0.1",port,path:endpoint,method:"POST",headers:{host:`localhost:${port}`,authorization:`JenfuLocal ${proof}`,"content-type":"application/json"}},response=>{
        let text="";response.on("data",chunk=>text+=chunk);response.on("end",()=>resolve({status:response.statusCode!,data:JSON.parse(text)}));
      });request.on("error",reject);request.setTimeout(15000,()=>request.destroy(Error("NATIVE_HTTP_TIMEOUT")));request.end(body);
    });
    try {
      let release!:()=>void,entered!:()=>void;
      const ready=new Promise<void>(resolve=>entered=resolve),barrier=new Promise<void>(resolve=>release=resolve);
      const inFlight=withAiSession(db,actor.token,async()=>{entered();await barrier;return true;});await ready;
      let acknowledged=false;const pending=call(wire).then(value=>{acknowledged=true;return value;});
      let observed=false;
      for(let attempt=0;attempt<100;attempt++) {
        const waiting=await admin.query("SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
        if(waiting.rows.length){observed=true;break;} await new Promise(resolve=>setTimeout(resolve,10));
      }
      const acknowledgedBeforeRelease=acknowledged;release();await inFlight;
      expect(observed).toBe(true);expect(acknowledgedBeforeRelease).toBe(false);
      const first=await pending;expect(first.status).toBe(200);
      const repeated=await call(wire),readback=await call(wire,true);
      expect(repeated).toEqual(first);expect(readback).toEqual(first);
      await expect(withAiSession(db,actor.token,async()=>true)).rejects.toThrow("auth_session_invalid");
      await expect(session(actor.claims.principalId)).rejects.toThrow("AIPDM_PRINCIPAL_SESSION_ISSUANCE_BLOCKED");
      expect(await withAiSession(db,other.token,async()=>true)).toBe(true);
      const cancelPayload={...payload,eventId:randomUUID(),phase:"cancelled" as const};
      expect((await call({...cancelPayload,digest:digestPdmRevocation(cancelPayload)})).status).toBe(200);
      const proof={scope:"ISOLATED_SYNTHETIC_NATIVE_CENTRAL_REVOCATION_NOT_SHARED_GOVERNANCE_EVENT",database:"dev134_native_guard_test",endpoint:origin+"/api/internal/pdm-session-revocation/v1",
        checks:{exactSignedHttp:"PASS",persistentBarrier:"PASS",inFlightWait:"PASS",sameEventStableReceipt:"PASS",nativeHttpReadback:"PASS",oldSessionRejected:"PASS",lateSessionBlocked:"PASS",otherPrincipalUnaffected:"PASS"},receipt:first.data,
        sourceHashes:Object.fromEntries(["src/lib/pdm-session-revocation.ts","src/lib/pdm-session-revocation-contract.ts","db/postgres/104_dev121_principal_session_revocation.sql"].map(file=>[file,createHash("sha256").update(fs.readFileSync(file)).digest("hex")]))};
      fs.mkdirSync(".tmp/dev134-integration",{recursive:true});
      const proofPath=`.tmp/dev134-integration/native-central-revoke-isolated-${payload.eventId}.json`;
      fs.writeFileSync(proofPath,JSON.stringify(proof,null,2),{flag:"wx"});console.log(JSON.stringify({nativeSupportProof:proofPath}));
    } finally {
      await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
      await getAsyncDatabaseClient().close();vi.stubEnv("PDM_AI_ORIGIN",keyRing.issuer);
    }
  },30_000);

  it("denies stale AI access even while the native session and connection remain registered", async () => {
    const actor = await session("central-login-only");
    const run = vi.fn(async () => "allowed");
    await expect(withAiSession(db, actor.token, run)).resolves.toBe("allowed");
    await admin.query("UPDATE platform_contract.test_login SET epoch=epoch+1 WHERE principal=$1",[actor.claims.principalId]);
    await expect(withAiSession(db, actor.token, run)).rejects.toThrow("auth_session_invalid");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("serves native RO queries with pool=1 and refuses results revoked during that read",async()=>{
    const single=createAsyncDatabaseClient({kind:"postgres",connectionString:url!,searchPath:"ai_pdm_core,pg_catalog",maxConnections:1,connectionTimeoutMillis:250});
    try {
      const actor=await session("one-pool-query"),revoked=await session("one-pool-revoked");
      const operation="native.parts.workbench.get",input={pageSize:1};
      native.dispatch.mockImplementation(async(snapshot:AsyncDatabaseClient)=>{
        expect((await snapshot.queryOne<{value:string}>("SELECT current_setting('transaction_read_only') AS value"))?.value).toBe("on");
        return {data:{groups:[{id:"group-a"}],nextCursor:"native-next"}};
      });
      const {descriptorVersion}=await withAiSession(single,actor.token,(client,_session,_input,verified)=>describeAiApp(client,verified));
      const checked={requestId:randomUUID(),operation,input,expectedKind:"query",expectedDescriptorVersion:descriptorVersion};
      native.visible.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      await expect(invokeAiSession(single,actor.token,checked,true)).rejects.toThrow("forbidden");
      const success=await invokeAiSession(single,actor.token,checked,true);
      expect(success.completeness.state).toBe("page");expect(success.completeness.nextCursor).toBeDefined();
      native.dispatch.mockImplementation(async()=>{
        await revokeAiConnection(db,revoked.connectionId,1);
        return {data:{groups:[{id:"must-not-disclose"}],nextCursor:null}};
      });
      await expect(invokeAiSession(single,revoked.token,{requestId:randomUUID(),operation,input})).rejects.toThrow("connection_revoked");
      expect((await admin.query("SELECT count(*)::integer AS n FROM ai_pdm_core.ai_app_query_pages WHERE token_hash=$1",[hashAiToken(revoked.token)])).rows[0].n).toBe(0);
    } finally {await single.close();}
  },10_000);

  it("transport continues beyond 100 native pages and 8 MiB, rejects business drift and other sessions",async()=>{
    const actor=await session("large-workbench"),other=await session("large-workbench");
    const operation="native.parts.workbench.get",payload="X".repeat(80*1024);
    native.dispatch.mockImplementation(async(_snapshot,_p,_v,_op,raw)=>{
      const page=Number(raw.query?.cursor??0);
      return {data:{groups:[{id:`group-${page}`,payload}],nextCursor:page<120?String(page+1):null}};
    });
    let cursor:string|undefined,total=0;
    for(let page=0;page<121;page++) {
      const result=await invokeAiSession(db,actor.token,{requestId:randomUUID(),operation,input:{pageSize:1,...(cursor?{cursor}:{})}});
      const rows=(result.data as {data:{groups:{id:string;payload:string}[]}}).data.groups;
      expect(rows[0].id).toBe(`group-${page}`);total+=rows[0].payload.length;
      if(page===0)await expect(invokeAiSession(db,other.token,{requestId:randomUUID(),operation,input:{pageSize:1,cursor:result.completeness.nextCursor}})).rejects.toThrow("cursor_stale");
      cursor=result.completeness.nextCursor;
    }
    expect(total).toBeGreaterThan(8*1024*1024);expect(cursor).toBeUndefined();
    const first=await invokeAiSession(db,actor.token,{requestId:randomUUID(),operation,input:{pageSize:1}});
    await admin.query("INSERT INTO ai_pdm_core.dev134_effects VALUES($1,'business-drift')",[randomUUID()]);
    await expect(invokeAiSession(db,actor.token,{requestId:randomUUID(),operation,input:{pageSize:1,cursor:first.completeness.nextCursor}})).rejects.toThrow("cursor_stale");
  },90_000);

  it("native offset pagination never claims complete after app slicing the last cached row",async()=>{
    const actor=await session("native-offset-pagination");
    let reads=0;
    native.dispatch.mockImplementation(async()=>({submissions:[{id:"one"},{id:"two"}],pagination:{hasMore:true,nextOffset:2},generated_at:new Date(++reads*1000).toISOString()}));
    const input={pageSize:1,query:{limit:2}},operation="native.submissions.get";
    const first=await invokeAiSession(db,actor.token,{requestId:randomUUID(),operation,input});
    expect(first.completeness.state).toBe("page");
    const last=await invokeAiSession(db,actor.token,{requestId:randomUUID(),operation,input:{...input,cursor:first.completeness.nextCursor}});
    expect(last.completeness.state).toBe("partial");
    expect(last.completeness).toMatchObject({reason:expect.stringContaining("pagination.nextOffset")});
  });

  it("transport stages a large multipart file, binds original intent/owner, and finalizes once with readback",async()=>{
    const actor=await session("multipart-owner"),other=await session("multipart-other"),businessOperationId=randomUUID();
    const operation="native.parts.by_part_number.attachments.post",nativeInput={path:{partNumber:"Z9134-P01"},form:{document_category:"cad_3d"}};
    const bytes=Buffer.alloc(9*1024*1024+17,73),sha256=createHash("sha256").update(bytes).digest("hex");
    const invoke=(name:string,input:Record<string,unknown>,id=randomUUID(),token=actor.token)=>invokeAiSession(db,token,{requestId:randomUUID(),operation:name,input,operationId:id});
    const beginInput={businessOperationId,operation,nativeInput,field:"file",filename:"synthetic.step",mimeType:"application/step",totalBytes:bytes.length,sha256};
    await expect(invoke("transport.files.begin",beginInput,businessOperationId)).rejects.toThrow("invalid_request");
    const stagingOperationId=randomUUID();
    const begun=await invoke("transport.files.begin",beginInput,stagingOperationId),uploadId=(begun.data as {uploadId:string}).uploadId;
    const recovered=await invoke("transport.files.status",{stagingOperationId});
    expect((recovered.data as {uploadId:string}).uploadId).toBe(uploadId);
    expect((recovered.data as {nativeOperationPending:boolean}).nativeOperationPending).toBe(true);
    await expect(invoke("transport.files.status",{stagingOperationId:"bad-id"})).rejects.toThrow("invalid_request");
    await expect(invoke("transport.files.begin",{...beginInput,totalBytes:String(bytes.length)})).rejects.toThrow("invalid_request");
    await expect(invoke("transport.files.begin",{...beginInput,totalBytes:50*1024*1024+1})).rejects.toThrow("limit_exceeded");
    for(let offset=0;offset<bytes.length;offset+=1024*1024) {
      const input={uploadId,offset,content:bytes.subarray(offset,Math.min(bytes.length,offset+1024*1024)).toString("base64")},id=randomUUID();
      const result=await invoke("transport.files.append",input,id);
      expect((await invoke("transport.files.append",input,id)).data).toEqual(result.data);
      if(offset===0)await expect(invoke("transport.files.append",{...input,content:"AA=="},id)).rejects.toThrow("operation_conflict");
    }
    await expect(invoke("transport.files.append",{uploadId,offset:0,content:"AA=="},randomUUID(),other.token)).rejects.toThrow("not_found");
    const progress=await invoke("transport.files.status",{uploadId});
    expect((progress.data as {state:string}).state).toBe("staged");
    await expect(invoke("transport.files.status",{stagingOperationId},randomUUID(),other.token)).rejects.toThrow("not_found");
    const input={...nativeInput,files:[{uploadId}]};
    await expect(db.transaction(tx=>resolveAiStagedFiles(tx,actor.claims.principalId,operation,{...input,path:{partNumber:"OTHER"}},businessOperationId))).rejects.toThrow("operation_conflict");
    await expect(db.transaction(tx=>resolveAiStagedFiles(tx,other.claims.principalId,operation,input,businessOperationId))).rejects.toThrow("not_found");
    const resolved=await db.transaction(tx=>resolveAiStagedFiles(tx,actor.claims.principalId,operation,input,businessOperationId));
    expect(createHash("sha256").update(resolved.get(uploadId)!.bytes).digest("hex")).toBe(sha256);
    const badOperationId=randomUUID();
    const bad=await invoke("transport.files.begin",{...beginInput,businessOperationId:badOperationId,totalBytes:2,sha256:createHash("sha256").update(Buffer.from([0,0])).digest("hex")});
    const badId=(bad.data as {uploadId:string}).uploadId;
    await invoke("transport.files.append",{uploadId:badId,offset:0,content:"AA=="});
    await expect(db.transaction(tx=>resolveAiStagedFiles(tx,actor.claims.principalId,operation,{...nativeInput,files:[{uploadId:badId}]},badOperationId))).rejects.toThrow("operation_conflict");
    await invoke("transport.files.append",{uploadId:badId,offset:1,content:"AQ=="});
    await expect(db.transaction(tx=>resolveAiStagedFiles(tx,actor.claims.principalId,operation,{...nativeInput,files:[{uploadId:badId}]},badOperationId))).rejects.toThrow("operation_conflict");
    let writes=0;
    native.dispatch.mockImplementation(async(tx:AsyncDatabaseClient,_p,_v,op,raw,_requestId,id)=>{
      if(op.kind!=="command")return {attachments:[{id:"fixture-file"}]};
      const files=await resolveAiStagedFiles(tx,actor.claims.principalId,op.name,raw,id);
      expect(files.get(uploadId)!.bytes.length).toBe(bytes.length);
      await tx.execute("INSERT INTO ai_pdm_core.dev134_effects VALUES(:id,'multipart-finalize')",{id});writes++;
      await finishAiStagedFiles(tx,actor.claims.principalId,files.keys());
      return {attachment:{id:"fixture-file",sha256}};
    });
    const first=await invoke(operation,input,businessOperationId);
    expect((await invoke(operation,input,businessOperationId)).data).toEqual(first.data);expect(writes).toBe(1);
    const renewed=await session("multipart-owner",undefined,false,{...permissions(),sourceVersion:"native-source-v2"});
    expect((await invoke(operation,input,businessOperationId,renewed.token)).data).toEqual(first.data);expect(writes).toBe(1);
    const changedPermissions=permissions();changedPermissions.sourceVersion="native-source-v3";
    changedPermissions.permissions["action:numbering.workspace.update"]=[[0,false,"rd","new-native-assignment"]];
    const changed=await session("multipart-owner",undefined,false,changedPermissions);
    await expect(invoke(operation,input,businessOperationId,changed.token)).rejects.toThrow("operation_unknown");expect(writes).toBe(1);
    const readback=await withAiSession(db,actor.token,(tx,s,_p,v)=>readbackAiOperation(tx,s,v,{operationId:businessOperationId}));
    expect(readback.state).toBe("committed");
    const stored=await db.transaction(tx=>readAiUpload(tx,actor.claims.principalId,uploadId));
    expect(stored.data.finalized).toBe(true);expect(stored.data.chunks).toEqual([]);
    expect(((await invoke("transport.files.status",{uploadId})).data as {state:string}).state).toBe("finalized");
    expect((await admin.query("SELECT count(*)::integer AS n FROM ai_pdm_core.ai_app_query_pages WHERE data->>'kind'='uploadChunk' AND data->>'uploadId'=$1",[uploadId])).rows[0].n).toBe(0);
  },60_000);

});
