import fs from "node:fs";
import http from "node:http";
import { handleAiApp } from "@/lib/ai-app-http";
import { signLocalAiRequest } from "../../contracts/ai-app/v1/local-workload.mjs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { chromium } from "playwright";
import { NextResponse } from "next/server";
import { createAsyncDatabaseClient, getAsyncDatabaseClient, type AsyncDatabaseClient } from "@/lib/db-async-provider";
import { issueSessionForPrincipalHandoff } from "@/lib/jenfu-principal-handoff-session-service";
import { JenfuAuthEpochRepository } from "@/lib/jenfu-auth-epoch-repository";
import { getPlatformSessionKeyRing } from "@/lib/platform-session-key-ring";
import { establishAiSession, nativeAiSessionInput, withAiSession } from "@/lib/ai-app-session";
import { withVerifiedJenfuPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { dispatchNative, findNativeOperation } from "@/lib/ai-native-dispatch";
import { verifyJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { issueCanonicalWorkbenchContract } from "@/lib/pdm-workbench-authority-control";
import { describeAiApp, invokeAiApp, invokeAiSession, readbackAiOperation } from "@/lib/ai-app-service";
import { jenfuSsoStart, jenfuSsoCallback } from "@/lib/jenfu-sso-handoff";
import { setJenfuPlatformSessionResponseCookie, clearFirebaseBffSessionResponseCookies } from "@/lib/auth-response-cookies";
import { sessionCookieNames } from "@/lib/local-auth-cookie-names";

// Explicit owner integration only. No fixture grants, account mapping shortcuts,
// upstream mocks, production URL, or local-test-admin bypass are installed here.
const record = process.env.DEV134_OWNER_PARITY_PRIVATE_RECORD;
const suite = record ? describe : describe.skip;
let db: AsyncDatabaseClient;
let platformSigningKey="";
const receipt: Record<string, unknown> = { runId: randomUUID(), startedAt: new Date().toISOString(), scope: "SYNTHETIC_NATIVE_OWNER_PARITY_NOT_REAL_ACTOR_OR_PLATFORM_WIRE", checks: [] };
const checks = receipt.checks as unknown[];
const task = path.resolve(process.env.DEV134_OWNER_PARITY_TASK_DIR ?? ".tmp/dev134-integration");
const trust = { enabled: false, domains: [], allowAal1PrivilegedPilot: false };
async function ownerSession(identity: {principalId:string;employeeId:string;identityIssuer:string;identitySubject:string}) {
    const state = await new JenfuAuthEpochRepository(db).readCanonicalPrincipalState(identity.principalId);
    const now = new Date(), expiry = new Date(now.getTime()+600_000).toISOString();
    const authentication = { authenticatedAt: now.toISOString(), assuranceLevel: "aal1" as const, email: "dev134-explicit-synthetic@example.test",
      emailVerified: true as const, signInProvider: "explicit-synthetic-native-bootstrap", secondFactor: null };
    const native = await issueSessionForPrincipalHandoff({ database: db, expectedIdentityIssuer: identity.identityIssuer,
      keyRing: getPlatformSessionKeyRing(), trustPolicy: trust,
      handoff: { contractVersion: "jenfu.sso-handoff.v2", issuer: "explicit-owner-fixture", audience: "ai-pdm", identity, authentication,
        authState: state, sourceSessionExpiresAt: expiry, issuedAt: now.toISOString(), expiresAt: new Date(now.getTime()+60_000).toISOString() } });
    const delegated = await establishAiSession(db, { contractVersion: "jenfu.ai-app.v1", appKey: "ai_pdm", environment: "local",
      loginSource: "portal", principal: identity, authEpoch: state.authEpoch, connectionId: randomUUID(), connectionGeneration: 1, expiresAt: expiry,
      authentication: { authenticatedAt: authentication.authenticatedAt, assuranceLevel: authentication.assuranceLevel, context: authentication } });
    const principal = nativeAiSessionInput(native.token,db);
    return {principal,delegated};
}
suite("DEV-134 shared disposable native owner parity", () => {
  beforeAll(async () => {
    const config = JSON.parse(fs.readFileSync(record!, "utf8"));
    if (config.format !== "jenfu.dev023.local-owner-environment.v1" || config.database !== "jenfu_local_dev023"
      || config.handle.host !== "127.0.0.1" || config.origins.ai_pdm !== "http://localhost:12025") throw Error("OWNER_TARGET_INVALID");
    const admin = new pg.Client({ host: config.handle.host, port: config.handle.port, database: config.database, user: "postgres" });
    try {
      await admin.connect();
      const result = await admin.query("SELECT current_database() AS db,current_setting('data_directory') AS dir");
      expect(result.rows[0].db).toBe(config.database);
      expect(path.resolve(result.rows[0].dir).toLowerCase()).toBe(path.resolve(config.handle.dataRoot).toLowerCase());
      const marker = await admin.query("SELECT version,complete FROM ai_pdm_core.dev134_fixture_marker");
      expect(marker.rows).toEqual([{ version: "ai-pdm.dev134.disposable-native.v1", complete: true }]);
    } finally { await admin.end(); }
    const url = new URL(`postgresql://127.0.0.1:${config.handle.port}/${config.database}`);
    url.username = "dev023_ai_pdm"; url.password = config.passwords.ai_pdm;
    db = createAsyncDatabaseClient({ kind: "postgres", connectionString: url.href, searchPath: "ai_pdm_core,pg_catalog" });
    platformSigningKey=config.keys.platform;
    const local = JSON.parse(fs.readFileSync(path.join(task, "session.private.json"), "utf8"));
    receipt.signerGeneration=local.generation;
    for (const [key,value] of Object.entries({ NODE_ENV: "development", PDM_DB_PROVIDER:"postgres", DEV010_N2_DATABASE_BOUNDARY:"required", PDM_AI_LOCAL_DIAGNOSTICS:"1", PDM_POSTGRES_URL:url.href, PDM_AI_ENABLED:"1", JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON:JSON.stringify(config.publicKeys), PDM_AUTH_MODE: "firebase_bff", PDM_JENFU_PLATFORM_AUTH_MODE: "on",
      PDM_JENFU_ENTITLEMENT_MODE: "enforce", PDM_AI_ENVIRONMENT: "local", PORTAL_AI_ENVIRONMENT: "local",
      PDM_AI_ORIGIN: config.origins.ai_pdm, PDM_SESSION_ISSUER: config.origins.ai_pdm, PDM_SESSION_AUDIENCE: "ai-pdm-dev023-local",
      PDM_SESSION_CURRENT_KEY_ID: "dev134-local", PDM_SESSION_CURRENT_SECRET: local.sessionKey,
      PDM_SESSION_REVOCATION_ENABLED: "1", PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED: "1", PDM_PUBLIC_BASE_URL: config.origins.ai_pdm,
      PDM_BUILD_COMMIT: "local-dev", PDM_STORAGE_PROVIDER: "local_repository", PDM_REPOSITORY_DIR: path.join(task,"repository"),
      PDM_DATA_DIR: path.join(task,"data"), PDM_ENABLE_GCP_SECRET_READS:"false", PDM_ENABLE_GCP_SECRET_WRITES:"false", PDM_SHARED_WORK_REVIEW_WRITE_ENABLED:"1", PDM_JENFU_SSO_HANDOFF_MODE: "on", PDM_JENFU_SSO_BROKER_ORIGIN: config.origins.platform })) vi.stubEnv(key,value);
    for (const key of ["K_SERVICE","K_REVISION","FUNCTION_TARGET","PDM_LOCAL_TEST_ADMIN","PDM_LOCAL_PRINCIPAL_SANDBOX","PDM_SESSION_PREVIOUS_KEY_ID","PDM_SESSION_PREVIOUS_SECRET"]) vi.stubEnv(key,undefined);
  });
  afterAll(async () => {
    const prefix=process.env.DEV134_OWNER_PARITY_RECEIPT_PREFIX??"native-owner-parity";
    const receiptPath=path.join(task,`${prefix}-${receipt.runId}.json`);
    fs.writeFileSync(receiptPath, JSON.stringify(receipt,null,2),{flag:"wx"});
    fs.writeFileSync(path.join(task,`${prefix}.latest.json`),JSON.stringify({receiptPath},null,2));
    console.log(JSON.stringify({ownerParityReceipt:receiptPath}));
    await db?.close(); vi.unstubAllEnvs();
  });
  it("resolves the normally published CEO grant, compares native handlers and AI, and retrieves the entire large original", async () => {
    const identity = { principalId: "principal-legacy", employeeId: "employee-legacy", identityIssuer: "issuer-legacy", identitySubject: "subject-legacy" };
    const old=await db.queryOne<{native_token:string}>("SELECT delegated.native_token FROM ai_pdm_core.ai_app_sessions delegated JOIN ai_pdm_core.principal_session_records native ON native.session_id_hash=delegated.native_session_hash AND native.principal_id=delegated.principal_id ORDER BY native.issued_at LIMIT 1");
    if(Number(receipt.signerGeneration)===1 && old) {
      const issued=JSON.parse(Buffer.from(old.native_token.split('.')[1],"base64url").toString()).issuedAt;
      expect(()=>verifyJenfuPrincipalSession(old.native_token,getPlatformSessionKeyRing(),{nowSeconds:issued+1})).toThrow();
      checks.push({name:"previous_signer_rejected_before_expiry",result:"PASS",signerGeneration:receipt.signerGeneration});
    }
    const {principal,delegated}=await ownerSession(identity);
    await withVerifiedJenfuPrincipalRequest(principal,async (_snapshot,verified) => {
      expect(verified.permissions?.applicationAdministrator?.[1]).toBe(true);
      checks.push({ name: "native_ceo_published_admin", result: "PASS", principalId: identity.principalId, role: verified.permissions?.applicationAdministrator?.[2] });
    });
    const invoke = (operation: string,input: Record<string,unknown>) => invokeAiSession(db,delegated.sessionToken,
      { contractVersion: "jenfu.ai-app.v1",requestId: randomUUID(),operation,input });
    for (const operation of ["native.parts.get","native.numbering.drawings.get"]) {
      const op = findNativeOperation(operation);
      const original = await withVerifiedJenfuPrincipalRequest(principal,(snapshot,v)=>dispatchNative(snapshot,principal,v,op,{},randomUUID()));
      const ai = await invoke(operation,{});
      expect(ai.data).toEqual(original); checks.push({ name: operation, result: "PASS", data: ai.data });
    }
    const stable=(value:unknown):unknown=>Array.isArray(value)?value.map(stable):value&&typeof value==="object"
      ?Object.fromEntries(Object.entries(value).filter(([key])=>!/(?:contractToken|correlationId|generatedAt|generated_at|queriedAt)$/u.test(key)).map(([key,item])=>[key,stable(item)])):value;
    for(const [name,input] of [
      ["native.parts.workbench.get",{}],
      ["native.parts.workbench.by_row_key.get",{path:{rowKey:"cw_13400000-0000-4000-8000-000000000101"}}],
      ["native.numbering.drawings.workbench.get",{}],
      ["native.numbering.drawings.workbench.by_row_key.get",{path:{rowKey:"cw_13400000-0000-4000-8000-000000000201"},query:{sections:"deferred"}}],
      ["native.pdm.relations.by_root_id.matrix.get",{path:{rootId:"dev134-root"}}],
    ] as [string,Record<string,unknown>][]) {
      const op=findNativeOperation(name);
      const original=await withVerifiedJenfuPrincipalRequest(principal,(snapshot,v)=>dispatchNative(snapshot,principal,v,op,input,randomUUID()));
      const ai=await invoke(name,input);expect(stable(ai.data)).toEqual(stable(original));
      checks.push({name,result:"PASS",data:stable(ai.data)});
    }
    const descriptor = await withAiSession(db,delegated.sessionToken,(snapshot,_s,_p,v)=>describeAiApp(snapshot,v));
    expect(descriptor.operations.length).toBeGreaterThan(100);
    checks.push({ name: "native_ceo_descriptor", result: "PASS", operations: descriptor.operations.length, denominator: descriptor.denominator });
    const input = { path: { fileAssetId: "dev134-large-original" }, query: { context: "drawing_revision", contextId: "dev134-revision-file", bindingId: "dev134-file-binding" }, action: "download" };
    const chunks: Buffer[]=[]; let cursor: string|undefined;
    for (let page=0;page<20;page++) {
      const result = await invoke("native.pdm.file_assets.by_file_asset_id.get", cursor ? { ...input,cursor } : input);
      const data=result.data as { content: string; totalBytes: number; sha256: string };
      chunks.push(Buffer.from(data.content,"base64")); cursor=result.completeness.nextCursor;
      if (!cursor) break;
    }
    expect(cursor).toBeUndefined();
    const bytes=Buffer.concat(chunks), hash=createHash("sha256").update(bytes).digest("hex");
    const fixture=JSON.parse(fs.readFileSync(path.join(task,"business-fixture-readback.json"),"utf8"));
    expect(bytes.length).toBe(fixture.attachment.bytes); expect(hash).toBe(fixture.attachment.sha256);
    checks.push({ name: "large_original_all_chunks", result: "PASS", bytes: bytes.length, sha256: hash, chunks: chunks.length });
  },60_000);

  it("replays the native change-work command with the original operation id",async()=>{
    const {principal,delegated}=await ownerSession({principalId:"principal-legacy",employeeId:"employee-legacy",identityIssuer:"issuer-legacy",identitySubject:"subject-legacy"});
    const invoke = (operation: string,input: Record<string,unknown>) => invokeAiSession(db,delegated.sessionToken,
      { contractVersion: "jenfu.ai-app.v1",requestId: randomUUID(),operation,input });
    const operationIds={create:randomUUID(),update:randomUUID(),cancel:randomUUID()};
    checks.push({name:"native_command_roundtrip",operationIds,stage:"STARTED"});
    const contract=await withVerifiedJenfuPrincipalRequest(principal,(snapshot,v)=>issueCanonicalWorkbenchContract(snapshot,{companyId:v.profile.companyId,actorId:v.profile.pdmUserId}));
    const headers={"if-match":"1","x-pdm-workbench-contract":contract};
    const command=(operation:string,input:Record<string,unknown>,operationId:string)=>withAiSession(db,delegated.sessionToken,
      (snapshot,session,p,v)=>invokeAiApp(snapshot,session,p,v,{requestId:randomUUID(),operation,input,operationId}));
    expect(await db.queryOne("SELECT id FROM ai_pdm_core.part_change_works WHERE part_id='dev134-parity-command-part'")).toBeNull();
    const created=await command("native.pdm.parts.by_part_id.change_works.post",{path:{partId:"dev134-parity-command-part"},headers,body:{}},operationIds.create);
    const replayCreate=await command("native.pdm.parts.by_part_id.change_works.post",{path:{partId:"dev134-parity-command-part"},headers,body:{}},operationIds.create);
    expect(replayCreate.data).toEqual(created.data);
    const workId=(created.data as {data:{workId:string}}).data.workId;
    const readInput={path:{workId}};
    const original=await withVerifiedJenfuPrincipalRequest(principal,(snapshot,v)=>dispatchNative(snapshot,principal,v,findNativeOperation("native.pdm.part_change_works.by_work_id.get"),readInput,randomUUID())) as {data:{payload:Record<string,unknown>}};
    const updateInput={...readInput,headers,body:{...original.data.payload,partName:"DEV134 native command parity"}};
    // Another editor tab, even for the same user, owns a distinct lease.
    const {WorkbenchEditLease}=await import("@/lib/workbench-edit-lease");
    const tabToken=randomUUID();
    const target={companyId:await withAiSession(db,delegated.sessionToken,async(_tx,_s,_p,v)=>v.profile.companyId),kind:"part" as const,workId};
    const tab=await withAiSession(db,delegated.sessionToken,(tx,_s,_p,v)=>
      new WorkbenchEditLease(tx).acquire(target,v,tabToken));
    expect(tab.owned).toBe(true);
    const blockedId=randomUUID();
    await expect(command("native.pdm.part_change_works.by_work_id.patch",updateInput,blockedId)).rejects.toThrow("operation_conflict");
    await withAiSession(db,delegated.sessionToken,async(tx,s,_p,v)=>{
      const lease=new WorkbenchEditLease(tx),proof={token:tabToken,generation:tab.generation};
      expect((await lease.read(target,v,proof)).owned).toBe(true);
      expect((await readbackAiOperation(tx,s,v,{operationId:blockedId})).state).toBe("not_found");
      await lease.release(target,v,proof);
    });
    const updated=await command("native.pdm.part_change_works.by_work_id.patch",updateInput,operationIds.update);
    const replayed=await command("native.pdm.part_change_works.by_work_id.patch",updateInput,operationIds.update);
    expect(replayed.data).toEqual(updated.data);
    const status=await withAiSession(db,delegated.sessionToken,(snapshot,session,_p,v)=>readbackAiOperation(snapshot,session,v,{operationId:operationIds.update}));
    expect(status.state).toBe("committed");
    const read=await invoke("native.pdm.part_change_works.by_work_id.get",readInput);
    expect((read.data as {data:{payload:{partName:string}}}).data.payload.partName).toBe("DEV134 native command parity");
    await command("native.pdm.part_change_works.by_work_id.cancel.post",{...readInput,headers:{...headers,"if-match":"2"},body:{}},operationIds.cancel);
    expect(await db.queryOne("SELECT id FROM ai_pdm_core.part_change_works WHERE part_id='dev134-parity-command-part'")).toBeNull();
    checks.push({name:"native_command_roundtrip",operationIds,result:"PASS",workId,nativeCreate:true,nativeUpdateCas:true,sameIdNoSecondWrite:true,readback:status.state,nativeCancel:true});

  },90_000);
  it("reads the normally published ordinary role and applies the same native allow and deny",async()=>{
    const identity={principalId:"principal-dev074-employee",employeeId:"employee-dev074-employee",identityIssuer:"urn:jenfu:dev023:isolated",identitySubject:"employee"};
    const previous=await db.query<{issued_at:string;revoked_at:string|null}>("SELECT issued_at,revoked_at FROM ai_pdm_core.principal_session_records WHERE principal_id=:id",{id:identity.principalId});
    const grants=await db.query<{stable_role_id:string;published_at:string}>("SELECT stable_role_id,published_at FROM orgmaster_contract.read_ai_pdm_principal_effective_grants_v6(:principalId,:employeeId)",identity);
    checks.push({name:"ordinary_before_new_native_admission",existingSessions:previous,grants,observation:"Current native metadata only; this first grant is not a scoped-revocation test"});
    expect(grants.some(g=>g.stable_role_id==="role-rd")).toBe(true);
    const {principal,delegated}=await ownerSession(identity);
    await withVerifiedJenfuPrincipalRequest(principal,async(_snapshot,v)=>expect(v.permissions?.applicationAdministrator?.[1]??false).toBe(false));
    const allowed=findNativeOperation("native.parts.get");
    const original=await withVerifiedJenfuPrincipalRequest(principal,(snapshot,v)=>dispatchNative(snapshot,principal,v,allowed,{},randomUUID()));
    const ai=await withAiSession(db,delegated.sessionToken,(snapshot,session,p,v)=>invokeAiApp(snapshot,session,p,v,{requestId:randomUUID(),operation:allowed.name,input:{}}));
    expect(ai.data).toEqual(original);
    const denied=findNativeOperation("native.admin.accounts.get");
    await expect(withVerifiedJenfuPrincipalRequest(principal,(snapshot,v)=>dispatchNative(snapshot,principal,v,denied,{},randomUUID()))).rejects.toThrow("forbidden");
    await expect(withAiSession(db,delegated.sessionToken,(snapshot,session,p,v)=>invokeAiApp(snapshot,session,p,v,{requestId:randomUUID(),operation:denied.name,input:{}}))).rejects.toThrow("forbidden");
    checks.push({name:"ordinary_native_ai_allow_deny",result:"PASS",principalId:identity.principalId,allowed:allowed.name,denied:denied.name,data:ai.data});
  },60_000);

  it("native method catalog uses actual Principal business read handlers and export chunks",async()=>{
    const identities=[{principalId:"principal-legacy",employeeId:"employee-legacy",identityIssuer:"issuer-legacy",identitySubject:"subject-legacy"},
      {principalId:"principal-dev074-employee",employeeId:"employee-dev074-employee",identityIssuer:"urn:jenfu:dev023:isolated",identitySubject:"employee"}];
    const stable=(value:unknown):unknown=>Array.isArray(value)?value.map(stable):value&&typeof value==="object"
      ?Object.fromEntries(Object.entries(value).filter(([key])=>!/(?:contractToken|correlationId|generatedAt|generated_at|queriedAt)$/u.test(key)).map(([key,item])=>[key,stable(item)])):value;
    for(const identity of identities){
      const {principal,delegated}=await ownerSession(identity);
      for(const [operation,input] of [
        ["native.integrations.procurement.releases.get",{}], ["native.technical_transfer.get",{}],
        ["native.policy.management.get",{}], ["native.submissions.get",{query:{limit:1}}],
        ["native.handoff.export.get",{action:"download",byteLength:32}],
      ] as [string,Record<string,unknown>][]){
        const op=findNativeOperation(operation);
        const original=await withVerifiedJenfuPrincipalRequest(principal,(tx,v)=>dispatchNative(tx,principal,v,op,input,randomUUID())).then(data=>({data,error:null}),error=>({data:null,error:String(error.message)}));
        const ai=await invokeAiSession(db,delegated.sessionToken,{requestId:randomUUID(),operation,input}).then(result=>({data:result.data,error:null}),error=>({data:null,error:String(error.message)}));
        expect(ai.error,operation).toBe(original.error);
        if(!original.error)expect(stable(ai.data),operation).toEqual(stable(original.data));
        checks.push({name:"native_method_read_parity",principalId:identity.principalId,operation,result:"PASS",boundary:original.error??"allowed",dataSha256:createHash("sha256").update(JSON.stringify(stable(ai.data))).digest("hex")});
        if(identity.principalId==="principal-legacy"&&original.error)throw Error(`NATIVE_OWNER_READ_${operation}_${original.error}`);
      }
    }
  },90_000);

  it("native method export continuation retrieves the complete normally authorized CSV",async()=>{
    const {principal,delegated}=await ownerSession({principalId:"principal-legacy",employeeId:"employee-legacy",identityIssuer:"issuer-legacy",identitySubject:"subject-legacy"});
    const operation="native.handoff.export.get",op=findNativeOperation(operation),input={action:"download",byteLength:32};
    const original=await withVerifiedJenfuPrincipalRequest(principal,(tx,v)=>dispatchNative(tx,principal,v,op,{action:"download"},randomUUID())) as {content:string};
    const chunks:Buffer[]=[];let cursor:string|undefined;
    for(let page=0;page<50;page++){
      const result=await invokeAiSession(db,delegated.sessionToken,{requestId:randomUUID(),operation,input:{...input,...(cursor?{cursor}:{})}});
      chunks.push(Buffer.from((result.data as {content:string}).content,"base64"));cursor=result.completeness.nextCursor;
      if(!cursor)break;
    }
    expect(cursor).toBeUndefined();expect(chunks.length).toBeGreaterThan(1);
    const complete=Buffer.concat(chunks);expect(complete.equals(Buffer.from(original.content,"base64"))).toBe(true);
    checks.push({name:"native_csv_export_complete",result:"PASS",operation,bytes:complete.length,pages:chunks.length,sha256:createHash("sha256").update(complete).digest("hex")});
  },60_000);

  it("native method commands keep real handler admission and parser failures",async()=>{
    const ceo={principalId:"principal-legacy",employeeId:"employee-legacy",identityIssuer:"issuer-legacy",identitySubject:"subject-legacy"};
    const ordinary={principalId:"principal-dev074-employee",employeeId:"employee-dev074-employee",identityIssuer:"urn:jenfu:dev023:isolated",identitySubject:"employee"};
    const missing="13400000-0000-4000-8000-999999999999";
    for(const identity of [ceo,ordinary]){
      const {principal,delegated}=await ownerSession(identity);
      const contract=await withVerifiedJenfuPrincipalRequest(principal,(tx,v)=>issueCanonicalWorkbenchContract(tx,{companyId:v.profile.companyId,actorId:v.profile.pdmUserId}));
      const commands:[string,Record<string,unknown>][]=[
        ["native.numbering.drawings.by_drawing_number.attachments.by_attachment_id.previews.post",{path:{drawingNumber:"DEV134-NOT-FOUND",attachmentId:missing},body:{}}],
        ["native.parts.by_part_number.attachments.by_attachment_id.restore.post",{path:{partNumber:"DEV134-NOT-FOUND",attachmentId:missing},body:{}}],
        ["native.parts.by_part_number.attachments.by_attachment_id.delete",{path:{partNumber:"DEV134-NOT-FOUND",attachmentId:missing},body:{reason:"DEV134 synthetic negative fixture"}}],
        ...["amendments","cancel_amendment","commit","formalize"].map(action=>[
          "native.numbering.recognition_sessions.by_session_id."+action+".post",
          {path:{sessionId:missing},body:{expectedRowVersion:1,impactToken:"explicit-invalid-synthetic-token",reason:"DEV134 synthetic negative fixture"}}
        ] as [string,Record<string,unknown>]),
        ["native.numbering.recognition_sessions.by_session_id.handoff.post",{path:{sessionId:missing},headers:{"x-pdm-workbench-contract":contract},body:{expectedRowVersion:1,expectedSourceSetFingerprint:"none",expectedRelationScopeFingerprint:"none",expectedWorkScopeFingerprint:"none",previewOnly:true}}],
        ["native.numbering.records.by_root_code.obsolete.post",{path:{rootCode:"DEV134-NOT-FOUND"},body:{reason:"DEV134 synthetic negative fixture",confirmObsolete:true}}],
        ...["drawing_part","drawings","parts"].map(action=>[
          "native.numbering.roots.by_root_code."+action+".post",{path:{rootCode:"DEV134-NOT-FOUND"},body:{itemKind:"manufactured",reason:"DEV134 synthetic negative fixture"}}
        ] as [string,Record<string,unknown>]),
        ...["publish","submit_review","withdraw_review"].map(action=>[
          "native.transfer_packages.by_id."+action+".post",{path:{id:missing},body:{expectedRowVersion:1,reason:"DEV134 synthetic negative fixture"}}
        ] as [string,Record<string,unknown>]),
      ];
      for(const [operation,input] of commands){
        const op=findNativeOperation(operation),operationId=randomUUID();
        const original=await withVerifiedJenfuPrincipalRequest(principal,(tx,v)=>dispatchNative(tx,principal,v,op,input,randomUUID(),operationId),{readOnly:false,isolationLevel:"serializable"}).then(()=>null,error=>String(error.message));
        expect(original,operation).not.toBeNull();
        expect(["invalid_request","not_found","forbidden","operation_conflict"],operation).toContain(original);
        const ai=await invokeAiSession(db,delegated.sessionToken,{requestId:randomUUID(),operation,input,operationId}).then(()=>null,error=>String(error.message));
        expect(ai,operation).toBe(original);
        const status=await withAiSession(db,delegated.sessionToken,(tx,s,_p,v)=>readbackAiOperation(tx,s,v,{operationId})).catch(error=>({state:String(error.message)}));
        expect(["not_found","forbidden"]).toContain(status.state);
        checks.push({name:"native_method_command_boundary",principalId:identity.principalId,operation,result:"PASS",boundary:original,readback:status.state,successfulBusinessEffect:false});
      }
    }
  },90_000);

  it("native method root command keeps its original operationId and persisted readback",async()=>{
    const ceo={principalId:"principal-legacy",employeeId:"employee-legacy",identityIssuer:"issuer-legacy",identitySubject:"subject-legacy"};
    const resumedFile=process.env.DEV134_OWNER_RESUME_METHOD_COMMAND;
    const resumed=resumedFile?JSON.parse(fs.readFileSync(resumedFile,"utf8")):null;
    const {principal,delegated}=await ownerSession(ceo),operation="native.numbering.roots.by_root_code.parts.post",operationId:string=resumed?.operationId??randomUUID();
    const input={path:{rootCode:"Z9134"},body:{itemKind:"manufactured",reason:"DEV134 synthetic native method command receipt"}};
    if(resumed&&(resumed.scope!=="DEV134_DISPOSABLE_NATIVE_COMMAND"||resumed.operation!==operation||JSON.stringify(resumed.input)!==JSON.stringify(input)))throw Error("NATIVE_METHOD_RESUME_INVALID");
    const ledger=resumedFile??path.join(task,"method-native-root-command-"+operationId+".json");
    const prior=await withAiSession(db,delegated.sessionToken,(tx,s,_p,v)=>readbackAiOperation(tx,s,v,{operationId}));
    if(prior.state!=="not_found"&&prior.state!=="committed")throw Error("NATIVE_METHOD_READBACK_NOT_SAFE");
    const before: {id:string}[]=resumed?.before??await db.query<{id:string}>("SELECT id FROM ai_pdm_core.part_numbers WHERE part_root_id='dev134-command-root'");
    if(prior.state==="committed"&&!resumed?.before)throw Error("NATIVE_METHOD_COMMITTED_REQUIRES_SAVED_BASIS");
    fs.writeFileSync(ledger,JSON.stringify({scope:"DEV134_DISPOSABLE_NATIVE_COMMAND",operation,operationId,input,stage:"BEFORE_WRITE",before,priorReadback:prior.state},null,2));
    const first=await invokeAiSession(db,delegated.sessionToken,{requestId:randomUUID(),operation,input,operationId});
    const after=await db.query<{id:string;part_number:string}>("SELECT id,part_number FROM ai_pdm_core.part_numbers WHERE part_root_id='dev134-command-root'");
    const created=after.filter(row=>!before.some(prior=>prior.id===row.id));expect(created).toHaveLength(1);
    const raw=await withVerifiedJenfuPrincipalRequest(principal,(tx,v)=>dispatchNative(tx,principal,v,findNativeOperation(operation),input,randomUUID(),operationId),{readOnly:false,isolationLevel:"serializable"});
    expect(JSON.stringify(raw)).toContain(created[0].id);
    expect((await invokeAiSession(db,delegated.sessionToken,{requestId:randomUUID(),operation,input,operationId})).data).toEqual(first.data);
    expect((await db.query("SELECT id FROM ai_pdm_core.part_numbers WHERE part_root_id='dev134-command-root'")).length).toBe(after.length);
    const status=await withAiSession(db,delegated.sessionToken,(tx,s,_p,v)=>readbackAiOperation(tx,s,v,{operationId}));expect(status.state).toBe("committed");
    fs.writeFileSync(ledger,JSON.stringify({scope:"DEV134_DISPOSABLE_NATIVE_COMMAND",operation,operationId,input,stage:"COMMITTED_READBACK",before,created,readback:status.state,replayNoSecondWrite:true},null,2));
    checks.push({name:"native_method_root_command",result:"PASS",operation,operationId,created,readback:status.state,replayNoSecondWrite:true,fixtureRetained:true});
  },90_000);

  it("discoverable native schema drives a real CAS lifecycle using only normal read context",async()=>{
    const {delegated}=await ownerSession({principalId:"principal-legacy",employeeId:"employee-legacy",identityIssuer:"issuer-legacy",identitySubject:"subject-legacy"});
    const invoke=(operation:string,input:Record<string,unknown>,operationId?:string)=>invokeAiSession(db,delegated.sessionToken,{requestId:randomUUID(),operation,input,...(operationId?{operationId}:{})});
    const ids={missingCas:randomUUID(),create:randomUUID(),invalidPayload:randomUUID(),update:randomUUID(),stale:randomUUID(),cancel:randomUUID()};
    const ledger=path.join(task,"schema-native-cas-"+ids.create+".json");
    fs.writeFileSync(ledger,JSON.stringify({scope:"DEV134_DISPOSABLE_SCHEMA_CAS",ids,stage:"BEFORE_WRITE"},null,2),{flag:"wx"});
    expect(await db.queryOne("SELECT id FROM ai_pdm_core.part_change_works WHERE part_id='dev134-parity-command-part'")).toBeNull();
    const descriptor=await withAiSession(db,delegated.sessionToken,(tx,_s,_p,v)=>describeAiApp(tx,v));
    const createName="native.pdm.parts.by_part_id.change_works.post",updateName="native.pdm.part_change_works.by_work_id.patch";
    const createSchema=descriptor.operations.find(op=>op.name===createName)!.inputSchema as {required:string[]};
    expect(createSchema.required).toEqual(expect.arrayContaining(["path","headers"]));
    const source=await invoke("native.parts.workbench.by_row_key.get",{path:{rowKey:"cw_13400000-0000-4000-8000-000000000104"}});
    const sourceData=source.data as {data:{row:{rowVersion:number}};meta:{contractToken:string}};
    const headers={"if-match":String(sourceData.data.row.rowVersion),"x-pdm-workbench-contract":sourceData.meta.contractToken};
    const createInput={path:{partId:"dev134-parity-command-part"},headers,body:{}};
    await expect(invoke(createName,{...createInput,headers:{"x-pdm-workbench-contract":sourceData.meta.contractToken}},ids.missingCas)).rejects.toThrow("invalid_request");
    const created=await invoke(createName,createInput,ids.create),workId=(created.data as {data:{workId:string}}).data.workId;
    fs.writeFileSync(ledger,JSON.stringify({scope:"DEV134_DISPOSABLE_SCHEMA_CAS",ids,workId,stage:"CREATED"},null,2));
    const readInput={path:{workId}},readName="native.pdm.part_change_works.by_work_id.get";
    const read=await invoke(readName,readInput),current=read.data as {data:{rowVersion:number;payload:Record<string,unknown>};meta:{contractToken:string}};
    const updateHeaders={"if-match":String(current.data.rowVersion),"x-pdm-workbench-contract":current.meta.contractToken};
    await expect(invoke(updateName,{...readInput,headers:updateHeaders,body:{...current.data.payload,isUniversal:"false"}},ids.invalidPayload)).rejects.toThrow("invalid_request");
    const updateInput={...readInput,headers:updateHeaders,body:{...current.data.payload,partName:"DEV134 schema-driven native CAS"}};
    const updated=await invoke(updateName,updateInput,ids.update);
    await expect(invoke(updateName,{...updateInput,body:{...updateInput.body,partName:"stale must not write"}},ids.stale)).rejects.toThrow("operation_conflict");
    expect((await invoke(updateName,updateInput,ids.update)).data).toEqual(updated.data);
    const status=await withAiSession(db,delegated.sessionToken,(tx,s,_p,v)=>readbackAiOperation(tx,s,v,{operationId:ids.update}));expect(status.state).toBe("committed");
    const refreshed=(await invoke(readName,readInput)).data as typeof current;
    expect(refreshed.data.payload.partName).toBe("DEV134 schema-driven native CAS");
    await invoke("native.pdm.part_change_works.by_work_id.cancel.post",{...readInput,headers:{"if-match":String(refreshed.data.rowVersion),"x-pdm-workbench-contract":refreshed.meta.contractToken},body:{}},ids.cancel);
    expect(await db.queryOne("SELECT id FROM ai_pdm_core.part_change_works WHERE part_id='dev134-parity-command-part'")).toBeNull();
    fs.writeFileSync(ledger,JSON.stringify({scope:"DEV134_DISPOSABLE_SCHEMA_CAS",ids,workId,stage:"COMPLETE_NATIVE_CANCEL",readback:status.state,normalReadContextOnly:true},null,2));
    checks.push({name:"schema_driven_native_cas",result:"PASS",ids,workId,normalReadContextOnly:true,missingCasRejected:true,invalidPayloadRejected:true,staleRejected:true,sameOperationNoRewrite:true,readback:status.state,nativeCancel:true});
  },90_000);

  it("transport finalizes a large multipart upload through the original native handler and original operationId",async()=>{
    const identity={principalId:"principal-legacy",employeeId:"employee-legacy",identityIssuer:"issuer-legacy",identitySubject:"subject-legacy"};
    const resumePath=process.env.DEV134_OWNER_RESUME_MULTIPART_READBACK;
    const resumed=resumePath?JSON.parse(fs.readFileSync(resumePath,"utf8")):null;
    if(resumed && (resumed.scope!=="READBACK_BEFORE_ANY_NATIVE_RETRY" || resumed.operations.some((row:{operation_id:string})=>row.operation_id===resumed.operationId)||resumed.work.length))throw Error("NATIVE_RETRY_READBACK_NOT_SAFE");
    const {principal,delegated}=await ownerSession(identity),operationId:string=resumed?.operationId??randomUUID();
    if(resumed) {
      const current=await withAiSession(db,delegated.sessionToken,(tx,session,_p,v)=>readbackAiOperation(tx,session,v,{operationId}));
      if(current.state!=="not_found")throw Error(`NATIVE_RESUME_${current.state.toUpperCase()}`);
    }
    const operation="native.parts.by_part_number.attachments.post",nativeInput={path:{partNumber:"Z9134-P01"},form:{document_category:"cad_3d"}};
    const bytes=fs.readFileSync(path.join(task,"repository/dev134-fixture/large-original.step")),sha256=createHash("sha256").update(bytes).digest("hex");
    checks.push({name:"large_multipart_native_attempt",operationId,bytes:bytes.length,sha256,stage:"STARTED"});
    expect(await db.queryOne("SELECT id FROM ai_pdm_core.part_change_works WHERE part_id='dev134-parity-command-part'")).toBeNull();
    const server=http.createServer((incoming,outgoing)=>{
      const chunks:Buffer[]=[];incoming.on("data",chunk=>chunks.push(chunk));incoming.on("end",()=>{
        void (async()=>{
          const response=await handleAiApp(new Request("http://localhost:12025/api/ai/v1/invoke",{method:"POST",headers:{authorization:String(incoming.headers.authorization??""),"content-type":"application/json","x-request-id":String(incoming.headers["x-request-id"]??""),"x-jenfu-ai-session":String(incoming.headers["x-jenfu-ai-session"]??"")},body:Buffer.concat(chunks)}),"invoke");
          outgoing.writeHead(response.status,Object.fromEntries(response.headers));outgoing.end(await response.text());
        })().catch(()=>{outgoing.writeHead(500);outgoing.end('{}');});
      });
    });
    await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
    const port=(server.address() as {port:number}).port;
    const invoke=(name:string,input:Record<string,unknown>,id:string=randomUUID())=>new Promise<Awaited<ReturnType<typeof invokeAiSession>>>((resolve,reject)=>{
      const requestId=randomUUID(),body=JSON.stringify({contractVersion:"jenfu.ai-app.v1",requestId,operation:name,input,operationId:id});
      const proof=signLocalAiRequest({privateKey:platformSigningKey,subject:"platform",audience:"http://localhost:12025",method:"POST",url:"http://localhost:12025/api/ai/v1/invoke",body});
      const request=http.request({hostname:"127.0.0.1",port,path:"/api/ai/v1/invoke",method:"POST",headers:{host:"localhost:12025",authorization:`JenfuLocal ${proof}`,"content-type":"application/json","x-request-id":requestId,"x-jenfu-ai-session":delegated.sessionToken}},response=>{
        let raw="";response.on("data",chunk=>raw+=chunk);response.on("end",()=>{
          const data=JSON.parse(raw);if(response.statusCode!==200)reject(Error(`APP_HTTP_${response.statusCode}_${data.error?.code??"unknown"}_${name}_${id}`));else resolve(data);
        });
      });request.on("error",reject);request.setTimeout(30000,()=>request.destroy(Error("APP_HTTP_TIMEOUT")));request.end(body);
    });
    try {
    let uploadId:string|undefined;
    if(resumed?.manifests[0]) {
      const candidate=resumed.manifests[0].id;
      if(await db.queryOne("SELECT id FROM ai_pdm_core.ai_app_query_pages WHERE id=:id AND principal_id=:principal AND expires_at>clock_timestamp() AND data->>'kind'='uploadManifest'",{id:candidate,principal:identity.principalId}))uploadId=candidate;
    }
    if(!uploadId) {
      const begin=await invoke("transport.files.begin",{operation,businessOperationId:operationId,nativeInput,field:"file",filename:`dev134-${operationId}.step`,mimeType:"application/step",totalBytes:bytes.length,sha256});
      uploadId=(begin.data as {uploadId:string}).uploadId;
      for(let offset=0;offset<bytes.length;offset+=1024*1024)await invoke("transport.files.append",{uploadId,offset,content:bytes.subarray(offset,Math.min(bytes.length,offset+1024*1024)).toString("base64")});
    }
    const input={...nativeInput,files:[{uploadId}]};
    const first=await invoke(operation,input,operationId),attachment=(first.data as {attachment:{id:string}}).attachment;
    expect((await invoke(operation,input,operationId)).data).toEqual(first.data);
    const stored=await db.queryOne<{content_hash:string;file_size:number;storage_key:string}>("SELECT content_hash,file_size,storage_key FROM ai_pdm_core.file_assets WHERE id=:id",{id:attachment.id});
    expect(stored?.content_hash).toBe(sha256);expect(Number(stored?.file_size)).toBe(bytes.length);
    expect(createHash("sha256").update(fs.readFileSync(path.join(task,"repository",stored!.storage_key))).digest("hex")).toBe(sha256);
    const status=await withAiSession(db,delegated.sessionToken,(tx,session,_p,v)=>readbackAiOperation(tx,session,v,{operationId}));expect(status.state).toBe("committed");
    const work=await db.queryOne<{id:string;row_version:number}>("SELECT id,row_version FROM ai_pdm_core.part_change_works WHERE part_id='dev134-parity-command-part'");expect(work).not.toBeNull();
    const contract=await withVerifiedJenfuPrincipalRequest(principal,(tx,v)=>issueCanonicalWorkbenchContract(tx,{companyId:v.profile.companyId,actorId:v.profile.pdmUserId}));
    await invoke("native.pdm.part_change_works.by_work_id.cancel.post",{path:{workId:work!.id},headers:{"if-match":String(work!.row_version),"x-pdm-workbench-contract":contract},body:{}});
    checks.push({name:"large_multipart_native_finalize",result:"PASS",operationId,uploadId,attachmentId:attachment.id,bytes:bytes.length,sha256,originalReadback:status.state,replayNoSecondWrite:true,syntheticOnly:true});
    checks.push({name:"large_multipart_v1_http",result:"PASS",transport:"exact shared Ed25519",socket:"task-owned ephemeral loopback test server",normalNextRuntimeTouched:false});
    } finally {await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));await getAsyncDatabaseClient().close();}
  },90_000);
  it("keeps native SSO intents and sessions independent in one real headless browser context",async()=>{
    const browser=await chromium.launch({headless:true,channel:"msedge"});
    try {
      const context=await browser.newContext(); const page=await context.newPage();
      let setCookie="";
      await page.route(/^http:\/\/localhost:(12025|1020)\//u,route=>route.fulfill({status:200,headers:{"set-cookie":setCookie},body:"fixture"}));
      const apply=async(base: string,response: NextResponse)=>{
        // Feed the actual native Set-Cookie directives to the browser.
        for(const header of response.headers.getSetCookie()) { setCookie=header; await page.goto(`${base}/dev134-cookie-check`); }
      };
      const intents: {base:string;names:ReturnType<typeof sessionCookieNames>;state:string}[]=[];
      for(const port of [12025,1020]) {
        const base=`http://localhost:${port}`;vi.stubEnv("PDM_PUBLIC_BASE_URL",base);
        const start=await jenfuSsoStart(new Request(`${base}/api/auth/jenfu-sso/start`));await apply(base,start);
        const session=NextResponse.json({});setJenfuPlatformSessionResponseCookie(session,`synthetic-${port}`);await apply(base,session);
        intents.push({base,names:sessionCookieNames(),state:new URL(start.headers.get("location")!).searchParams.get("state")!});
      }
      expect((await context.cookies()).length).toBe(6);
      for(const [index,intent] of intents.entries()) {
        vi.stubEnv("PDM_PUBLIC_BASE_URL",intent.base);
        const cookie=(await context.cookies(intent.base)).map(c=>`${c.name}=${c.value}`).join("; ");
        const url=new URL("/api/auth/jenfu-sso/callback",intent.base);
        url.search=new URLSearchParams({error:"access_denied",state:intent.state,iss:"http://localhost:12023/api/sso"}).toString();
        const cancel=await jenfuSsoCallback(new Request(url,{headers:{cookie}}));
        expect(new URL(cancel.headers.get("location")!).searchParams.get("auth_error")).toBe("sso_access_denied");await apply(intent.base,cancel);
        const logout=NextResponse.json({});clearFirebaseBffSessionResponseCookies(logout);await apply(intent.base,logout);
        const cookies=await context.cookies();expect(cookies.some(c=>c.name===intent.names.session)).toBe(false);
        if(index===0)expect(cookies.find(c=>c.name===intents[1].names.session)?.value).toBe("synthetic-1020");
      }
      expect(await context.cookies()).toEqual([]);await context.close();
      checks.push({name:"same_browser_context_candidates",result:"PASS",origins:["http://localhost:12025","http://localhost:1020"],liveUserBrowserTouched:false});
    } finally {await browser.close();}
  },30_000);
});
