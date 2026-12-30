import { IndependentBomService } from "./independent-bom/service";
import { IndependentBomCadService } from "./independent-bom/cad-source";
import pg from "pg";
import {beforeAll,beforeEach,afterAll,afterEach,describe,it,expect,vi} from "vitest";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {execFileSync} from "node:child_process";
import {createAsyncDatabaseClient,type AsyncDatabaseClient} from "./db-async-provider";
import { WorkbenchEditLease } from "./workbench-edit-lease";
import { workbenchEditHeaders, type WorkbenchEditProof } from "./workbench-edit-contract";
import {assemblyCrc32} from "./assembly-archive";
import {DrawingAssemblyPackageService,readAssemblyPackage,bindAssemblyPackageMain,assemblyJson} from "./drawing-assembly-package";
import {projectAssemblyAnalysisResult,addAssemblyQuantities,type AssemblyAnalysisResult} from "./drawing-assembly-bom";
import {applyReferenceMaterials} from "./assembly-reference-material";
import {assemblySubmitAvailability,currentAssemblySubmission,freezeAssemblyReview,approveAssemblyReview,readAssemblyReviewSnapshot,readAssemblyEffectiveSnapshot,assemblyFrozenResponse} from "./drawing-assembly-review";
import type {DrawingWorkRow,DrawingRevisionWorkAsyncRepository as CanonicalWorkRepository} from "./repositories/drawing-revision-work-async-repository";
import type {VerifiedPrincipalRequest} from "./jenfu-principal-request-guard";
import {principalJobInitiatorFromVerifiedRequest} from "./principal-job-authority";
import type {AssemblyPackageRow} from "./drawing-assembly-package";
import {GET as collectionGET,POST as collectionPOST} from "../app/api/pdm/drawing-revision-works/[workId]/assembly-packages/route";
import {PUT as contentPUT} from "../app/api/pdm/drawing-revision-works/[workId]/assembly-packages/[id]/content/route";
import {POST as finalizePOST} from "../app/api/pdm/drawing-revision-works/[workId]/assembly-packages/[id]/finalize/route";
import {claimAssemblyAnalysis,assemblyJobContent,assemblyJobReceipt,finishAssembly,pulseAssembly,verifyAssemblyLease,readAssemblyLease} from "./assembly-analysis-jobs";
import { readCompanyParserLeaseGeneration, readCompanyParserWorkStatus } from "./windows-service-company-dispatch";
import { GET as bomGET, PATCH as bomPATCH } from "../app/api/pdm/drawing-revision-works/[workId]/assembly-packages/[id]/bom/route";
import { GET as packageGET, PATCH as packagePATCH } from "../app/api/pdm/drawing-revision-works/[workId]/assembly-packages/[id]/route";
import { createFileStorageService } from "./file-storage";
import { extractAssemblyArchiveEntry, validateAssemblyArchive } from "./assembly-archive";
import type { ReferenceManifest } from "./assembly-reference";
import type { CompanyParserInstance } from "./windows-service-company-dispatch";

const state=vi.hoisted(()=>({client:null as unknown as AsyncDatabaseClient,allowed:true,bytes:true,revoked:false,updateAllowed:true,realWorkRepo:false,numberingFixture:false,deviceToken:"",workerId:"test-device:instance",companyParser:undefined as CompanyParserInstance|undefined}));
const verified={session:{sessionId:"assembly-pg-original-login",contractVersion:"jenfu.ai-pdm-session.v2",appId:"ai-pdm",principalId:"principal",employeeId:"employee",identityIssuer:"fixture-issuer",identitySubject:"fixture-subject",profileVersion:1,accountLifecycleVersion:1,authEpoch:0,authenticatedAt:"2026-11-19T00:00:00Z",issuedAt:"2026-11-19T00:00:00Z"},profile:{pdmUserId:"user",companyId:"company"}} as VerifiedPrincipalRequest;
vi.mock("@/lib/db-async-provider",async original=>({...await original<typeof import("./db-async-provider")>(),getAsyncDatabaseClient:()=>state.client}));
vi.mock("@/lib/jenfu-principal-http",async original=>({...await original<typeof import("./jenfu-principal-http")>(),principalRequestInput:async(token:string)=>({fixtureToken:token}),principalSessionTokenFromRequest:(request:Request)=>request.headers.get("x-fixture-principal")}));
vi.mock("@/lib/jenfu-principal-request-guard",async original=>({...await original<typeof import("./jenfu-principal-request-guard")>(),withVerifiedJenfuPrincipalRequest:async(input:{database?:AsyncDatabaseClient;fixtureToken?:string},execute:(tx:AsyncDatabaseClient,actor:VerifiedPrincipalRequest)=>unknown,options:unknown)=>{
  const actor=input.fixtureToken==='reviewer'?{...verified,session:{...verified.session,principalId:'reviewer-principal',sessionId:'assembly-reviewer-login'},profile:{...verified.profile,pdmUserId:'reviewer'}}:verified;
  return (input.database??state.client).transaction(tx=>execute(tx,actor),options as never);
}}));
vi.mock("@/lib/jenfu-principal-permission-service",()=>({evaluatePrincipalWorkspacePermissionsInSnapshot:async(_tx:unknown,actor:VerifiedPrincipalRequest,permissions:{permissionCode:string}[])=>permissions.map(p=>{
  const allowed=state.allowed && (state.updateAllowed || !['numbering.workspace.update','numbering.candidate.review.submit'].includes(p.permissionCode));
  return {...p,allowed,roleCode:"Engineer",principalId:actor.session.principalId,decisionCode:allowed?'allowed':'permission_not_granted'};
}),evaluateAdmittedPrincipalWorkspacePermissionsInSnapshot:async()=>[{allowed:!state.revoked,roleCode:"Engineer"}]}));
vi.mock("@/lib/principal-resource-capability",()=>({authorizeDynamicResourceCapabilityInSnapshot:async()=>state.bytes?null:new Response(null,{status:403}),isDynamicRolePolicyInSnapshot:async()=>false}));
vi.mock("@/lib/repositories/pdm-principal-reviewer-selector",()=>({selectPrincipalReviewerInSnapshot:async()=>"reviewer"}));
vi.mock("@/lib/principal-job-authority",async original=>({...await original<typeof import("./principal-job-authority")>(),requirePrincipalJobPermissions:async()=>{if(state.revoked)throw Object.assign(new Error("REVOKED"),{status:403});},requireCurrentPrincipalJobAuthority:async()=>{if(state.revoked)throw Object.assign(new Error("REVOKED"),{status:403});}}));
vi.mock("@/lib/pdm-workbench-authority-control",()=>({verifyCanonicalWorkbenchCommandContract:async()=>{},issueCanonicalWorkbenchContract:async()=>"fixture-contract"}));
vi.mock("@/lib/platform-command-context",async original=>{
  const source=await original<typeof import("./platform-command-context")>();
  return {...source,requireNumberingPlatformCommandAsync:async(request:Request,input:Parameters<typeof source.requireNumberingPlatformCommandAsync>[1])=>{
    if(!state.numberingFixture)return source.requireNumberingPlatformCommandAsync(request,input);
    if(!state.allowed)return {response:Response.json({code:"permission_not_granted"},{status:403})};
    const {createPlatformActorContext}=await import("./platform-command");
    const {createJenfuVerifiedAuthorizationActor}=await import("./jenfu-entitlement-contract");
    const authorizationActor=createJenfuVerifiedAuthorizationActor({identityIssuer:verified.session.identityIssuer,identitySubject:verified.session.identitySubject,
      principalId:verified.session.principalId,employeeId:verified.session.employeeId,localPrincipalId:verified.profile.pdmUserId,companyId:verified.profile.companyId,sessionSchemaVersion:2})!;
    const actor=createPlatformActorContext({pdmUserId:"user",organizationId:"company",authorizationActor,scopes:["numbering.create"]});
    return {response:null,company:{companyId:"company"},actor,metadata:{actor,idempotencyKey:request.headers.get("idempotency-key")!,
      principalRequest:{token:"fixture",fixtureToken:"fixture"},principalAuthorization:{request,routePath:"src/app/api/numbering/records/route.ts",method:"POST",permissionCode:"numbering.create"}}};
  }};
});
vi.mock("@/lib/principal-numbering-read",async original=>{
  const source=await original<typeof import("./principal-numbering-read")>();
  return {...source,withPrincipalNumberingCompanyRead:async(...args:Parameters<typeof source.withPrincipalNumberingCompanyRead>)=>state.numberingFixture
    ?state.client.transaction(tx=>args[2](tx,{companyId:"company"} as Parameters<typeof args[2]>[1],verified),{readOnly:true,isolationLevel:"repeatable_read"})
    :source.withPrincipalNumberingCompanyRead(...args)};
});
vi.mock("@/lib/jenfu-principal-account-repository",async original=>{
  const source=await original<typeof import("./jenfu-principal-account-repository")>();
  return {...source,JenfuPrincipalAccountRepository:class extends source.JenfuPrincipalAccountRepository {
    async requireActive(principalId:string){return state.numberingFixture?{principalId,pdmUserId:"user",employeeId:"employee",companyId:"company",accountType:"human_personal" as const,
      lifecycleVersion:1,profileVersion:1,accountStatus:"active" as const,systemRoleEnabled:true,minimumAssurance:"aal1" as const,sessionInvalidBefore:null}:super.requireActive(principalId);}
  }};
});
vi.mock("@/lib/preview-derivatives",()=>({isNativeSolidWorksPreviewSource:(ext:string)=>ext==="sldasm",ensureAutomaticPreviewJobsForSourceAssetsAsync:async()=>{}}));
vi.mock("@/lib/sldasm-assembly-evidence",()=>({reconcileSldasmAssemblyEvidence:async()=>{}}));
vi.mock("@/lib/windows-service-device-auth",async original=>({...await original<typeof import("./windows-service-device-auth")>(),authenticateWindowsServiceDevice:async(request:Request)=>{
  if(state.revoked || !state.deviceToken || request.headers.get("authorization")!==`Bearer ${state.deviceToken}` || request.headers.get("x-pdm-worker-id")!==state.workerId)return {response:Response.json({error:"FIXTURE_DEVICE_UNAUTHORIZED"},{status:403})};
  return {actor:{kind:"windows_service_device",id:state.workerId,deviceId:state.companyParser?.deviceId??"test-device",companyId:"company",
    ownerPrincipalId:state.companyParser?undefined:"principal",instanceId:state.companyParser?.instanceId??"instance",companyParser:state.companyParser}};
}}));
vi.mock("@/lib/repositories/drawing-revision-work-async-repository",async original=>{
  const source=await original<typeof import("./repositories/drawing-revision-work-async-repository")>();
  return {...source,DrawingRevisionWorkAsyncRepository:class extends source.DrawingRevisionWorkAsyncRepository {
    async readWork(tx:AsyncDatabaseClient,companyId:string,id:string,lock=false){return state.realWorkRepo?super.readWork(tx,companyId,id,lock):tx.queryOne<import("./repositories/drawing-revision-work-async-repository").DrawingWorkRow>(`SELECT * FROM drawing_revision_works WHERE company_id=:companyId AND id=:id${lock?" FOR UPDATE":""}`,{companyId,id});}
    async assertWorkMutationBasis(...args:Parameters<CanonicalWorkRepository['assertWorkMutationBasis']>){if(state.realWorkRepo)return super.assertWorkMutationBasis(...args);if('handling' in args[1] && args[1].handling!=="owner")throw new Error("WORK_NOT_EDITABLE");return undefined as never;}
    async assertWorkFileSnapshot(...args:Parameters<CanonicalWorkRepository['assertWorkFileSnapshot']>){if(state.realWorkRepo)return super.assertWorkFileSnapshot(...args);}
  }};
});

function zip(main="first-main",size=0) {
  const files=[{name:"Assembly/Main.SLDASM",bytes:Buffer.from(main)},...(size?[{name:"Assets/padding.bin",bytes:Buffer.alloc(size,37)}]:[])];
  const locals:Buffer[]=[],centrals:Buffer[]=[];let offset=0;
  for(const file of files) {
    const name=Buffer.from(file.name),crc=assemblyCrc32(file.bytes),local=Buffer.alloc(30),central=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(file.bytes.length,18);local.writeUInt32LE(file.bytes.length,22);local.writeUInt16LE(name.length,26);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt32LE(crc,16);central.writeUInt32LE(file.bytes.length,20);central.writeUInt32LE(file.bytes.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);
    locals.push(local,name,file.bytes);centrals.push(central,name);offset+=local.length+name.length+file.bytes.length;
  }
  const cd=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,cd,end]);
}
const fixtureEditToken = crypto.randomUUID();
let editHeaders:Record<string,string>={};
const heldEdits = new Map<string,{actor:VerifiedPrincipalRequest; proof:WorkbenchEditProof}>();
async function acquireFixtureEdit(workId:string, actor=verified, token=fixtureEditToken) {
  const status=await state.client.transaction(tx=>new WorkbenchEditLease(tx).acquire(
    {companyId:actor.profile.companyId,kind:"drawing",workId},actor,token));
  const proof={token,generation:status.generation};
  expect(status.owned).toBe(true);
  heldEdits.set(workId,{actor,proof});
  editHeaders=workbenchEditHeaders(proof);
  return proof;
}
async function releaseFixtureEdit(workId:string, actor:VerifiedPrincipalRequest, proof:WorkbenchEditProof) {
  await state.client.transaction(tx=>new WorkbenchEditLease(tx).release(
    {companyId:actor.profile.companyId,kind:"drawing",workId},actor,proof));
}
const request=(method="GET",url="http://localhost/api/pdm/drawing-revision-works/work/assembly-packages",body?:BodyInit,headers:Record<string,string>={})=>new Request(url,{method,body,headers:{"x-fixture-principal":"fixture",...editHeaders,...headers}});
function expectSameArchive(actual:Buffer,expected:Buffer){expect(actual.length).toBe(expected.length);expect(crypto.createHash("sha256").update(actual).digest("hex")).toBe(crypto.createHash("sha256").update(expected).digest("hex"));}
const bomTx=<T>(run:(bom:IndependentBomService,cad:IndependentBomCadService)=>Promise<T>)=>state.client.transaction(tx=>{
  const bom=new IndependentBomService(tx,verified);
  return run(bom,new IndependentBomCadService(bom));
},{serializable:true});
async function independentDraft(prefix:string,packageId:string,configuration:string) {
  if(!(await state.client.queryOne<{installed:string|null}>("SELECT to_regclass('ai_pdm_core.pdm_boms') AS installed"))?.installed){
    await state.client.execute(await fs.readFile("db/postgres/119_dev129_independent_bom.sql","utf8"));
  }
  const mother=prefix+"-mother";
  await state.client.execute("INSERT INTO part_numbers(id,company_id,part_number,record_status) VALUES(:id,'company',:code,'Released')",{id:mother,code:prefix.toUpperCase()+"-M01"});
  const result=await bomTx(bom=>bom.create(mother,{idempotencyKey:crypto.randomUUID()},{packageId,configuration}));
  if(!("workId" in result) || !result.workId)throw new Error("Expected independent work");
  const {bomId,workId}=result;
  const read=()=>bomTx(bom=>bom.work(bomId,workId!));
  return {bomId,workId:workId!,read};
}
async function dispatchIndependent(req:Request, draft:{bomId:string;workId:string}){
  const {bomId,workId}=draft, pathName=new URL(req.url).pathname;
  const base="/api/pdm/boms/"+bomId;
  const routes:Record<string,string>={
    "/api/pdm/boms/assembly-entry":"boms/assembly-entry","/api/pdm/boms/legacy-sources":"boms/legacy-sources",
    [base]:"boms/[bomId]",[base+"/works/"+workId]:"boms/[bomId]/works/[workId]",
    [base+"/works/"+workId+"/cad"]:"boms/[bomId]/works/[workId]/cad",
    ["/api/pdm/edit-sessions/bom/"+workId]:"edit-sessions/[kind]/[workId]"
  };
  if(!routes[pathName])return new Response(null,{status:404});
  const route=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("src/app/api/pdm/"+routes[pathName]+"/route.ts")).href);
  return route[req.method](req,{params:Promise.resolve({bomId,workId,kind:"bom"})});
}
const service=()=>new DrawingAssemblyPackageService(state.client);
let firstId:string;let firstBytes:Buffer;let firstAccepted=false,mainBound=false;
describe.skipIf(!process.env.DEV129_TEST_PG)("DEV-129 native PostgreSQL package paths (fixture admission)",()=>{
  beforeAll(async()=>{
    if(!/^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/postgres$/u.test(process.env.DEV129_TEST_PG??""))throw new Error("TASK_OWNED_PG_REQUIRED");
    state.client=createAsyncDatabaseClient({kind:"postgres",connectionString:process.env.DEV129_TEST_PG,searchPath:"ai_pdm_core,pg_catalog"});
    await state.client.execute(`CREATE ROLE jenfu_ai_pdm_migrator;CREATE ROLE jenfu_ai_pdm_runtime;CREATE SCHEMA ai_pdm_core AUTHORIZATION jenfu_ai_pdm_migrator;GRANT USAGE ON SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;
      CREATE TABLE companies(id text PRIMARY KEY);CREATE TABLE users(id text PRIMARY KEY,company_id text);CREATE TABLE part_roots(id text PRIMARY KEY,company_id text);CREATE TABLE drawings(id text PRIMARY KEY,company_id text,part_root_id text);
      CREATE TABLE drawing_revisions(id text PRIMARY KEY,company_id text,drawing_id text);
      CREATE TABLE drawing_revision_works(id text PRIMARY KEY,company_id text,drawing_id text,revision_id text,owner_user_id text,handling text,row_version integer,target_label text,updated_at timestamptz);
      CREATE TABLE canonical_workbench_states(company_id text,work_id text,handling text,row_version integer,updated_at timestamptz);
      CREATE TABLE file_assets(id text PRIMARY KEY,storage_provider text,original_path text,storage_bucket text,storage_key text,storage_generation text,storage_metageneration text,file_name text,file_ext text,mime_type text,file_size bigint,content_hash text,linked_entity_type text,linked_entity_id text,document_category text,display_name text,description text,revision text,uploaded_by text,deleted_at timestamptz,deleted_by text,deleted_reason text,updated_at timestamptz);
      CREATE TABLE drawing_revision_files(id text PRIMARY KEY,company_id text,drawing_revision_id text,source_file_asset_id text,role text,role_source text,display_name text,description text,sort_order integer,is_primary integer,created_by text,removed_at timestamptz,removed_by text,updated_at timestamptz);
      CREATE TABLE drawing_revision_work_files(work_id text,file_binding_id text,ordinal integer,content_hash text);
      CREATE TABLE platform_command_receipts(id text PRIMARY KEY,company_id text,command_name text,schema_version integer,idempotency_key text,actor_id text,principal_id text,platform_principal_id text,platform_organization_id text,correlation_id text,command_status text,response_json text,request_hash text,effect_key text,completed_at timestamptz,UNIQUE(company_id,command_name,idempotency_key));
      CREATE TABLE part_numbers(id text PRIMARY KEY,company_id text,part_number text,record_status text,part_name text DEFAULT '');
      CREATE TABLE drawing_numbers(id text PRIMARY KEY,company_id text,drawing_number text);
      CREATE TABLE drawing_part_links(part_number_id text,drawing_number_id text,link_type text DEFAULT 'primary_manufacturing');
      CREATE TABLE pdm_work_review_requests(id text,company_id text,request_kind text,entity_type text,canonical_entity_id text,work_id text,branch_id text,reviewer_user_id text,review_cycle_id text,snapshot_payload text,snapshot_hash text,request_status text,row_version integer);
      INSERT INTO companies VALUES('company'),('other');INSERT INTO users VALUES('user','company');INSERT INTO part_roots VALUES('root','company');INSERT INTO drawings VALUES('drawing','company','root');INSERT INTO drawing_revisions VALUES('revision','company','drawing');ALTER TABLE drawing_revisions ADD COLUMN policy_snapshot_json text;
      INSERT INTO drawing_revision_works VALUES('work','company','drawing','revision','user','owner',1,'1.1',CURRENT_TIMESTAMP);
      INSERT INTO canonical_workbench_states VALUES('company','work','owner',1,CURRENT_TIMESTAMP);
      GRANT ALL ON ALL TABLES IN SCHEMA ai_pdm_core TO jenfu_ai_pdm_migrator;`);
    await state.client.execute(`ALTER TABLE drawings ADD COLUMN drawing_number text DEFAULT 'D1';
      ALTER TABLE drawings ADD COLUMN formal_drawing_number_id text DEFAULT 'd1';
      ALTER TABLE part_roots ADD COLUMN core_name text DEFAULT 'Assembly';
      ALTER TABLE drawing_revisions ADD COLUMN revision text DEFAULT '0.1';`);
    await state.client.execute("ALTER TABLE users ADD COLUMN display_name text DEFAULT 'Fixture editor'");
    await state.client.execute(await fs.readFile("db/postgres/118_dev134_workbench_edit_leases.sql","utf8"));
    await state.client.execute(await fs.readFile("db/postgres/109_dev129_assembly_packages.sql","utf8"));
    await state.client.execute(await fs.readFile("db/postgres/112_dev129_bom_source_comparison.sql","utf8"));
    await state.client.execute(await fs.readFile("db/postgres/120_dev129_assembly_job_login.sql","utf8"));
    await state.client.execute(`CREATE ROLE jenfu_platform_runtime; CREATE ROLE jenfu_orgmaster_runtime;
      CREATE ROLE jenfu_r1_verifier; SET ROLE jenfu_ai_pdm_migrator;
      CREATE TABLE principal_accounts(principal_id text PRIMARY KEY);
      CREATE TABLE preview_jobs(id text PRIMARY KEY, company_id text NOT NULL);
      CREATE TABLE drawing_recognition_sessions(id text PRIMARY KEY, company_id text NOT NULL, drawing_revision_id text);
      CREATE TABLE settings_secret_probe_jobs(id text PRIMARY KEY);
      CREATE TABLE worker_capability_heartbeats(worker_id text, capability_code text, status text, last_seen_at timestamptz);
      RESET ROLE;`);
    await state.client.execute(await fs.readFile("db/postgres/089_dev125_windows_service_devices.sql","utf8"));
    // Fixture admission stubs account lifecycle; model the owner column used
    // by queue diagnostics while native device authorization is tested separately.
    await state.client.execute("ALTER TABLE windows_service_devices ADD COLUMN owner_principal_id text");
    await state.client.execute(await fs.readFile("db/postgres/111_dev131_shared_windows_cad_parser.sql","utf8"));
    await state.client.execute(await fs.readFile("db/postgres/122_dev137_recognition_batches.sql","utf8"));
    await state.client.execute(await fs.readFile("db/postgres/123_dev137_recognition_layout.sql","utf8"));
  },30000);
  afterEach(async()=>{
    for (const [workId,{actor,proof}] of heldEdits) await releaseFixtureEdit(workId,actor,proof);
    heldEdits.clear(); editHeaders={};
  });
  afterAll(async()=>{await state.client?.close();});
  beforeEach(async()=>{await acquireFixtureEdit("work");state.allowed=true;state.bytes=true;state.revoked=false;state.updateAllowed=true;state.realWorkRepo=false;state.numberingFixture=false;state.companyParser=undefined;});
  it("preserves personal jobs, reports offline recovery and fences a paused or replaced shared parser", async () => {
    const companyId = "dispatch-fixture", deviceId = crypto.randomUUID(), instanceId = crypto.randomUUID();
    const instance = { companyId, deviceId, instanceId, credentialHash: "e".repeat(64) };
    await state.client.transaction(async tx => {
      await tx.execute("INSERT INTO companies(id) VALUES(:companyId)", { companyId });
      await tx.execute("INSERT INTO principal_accounts(principal_id) VALUES('dispatch-admin')");
      await tx.execute(`INSERT INTO windows_service_devices(id,company_id,name,credential_hash,status,instance_id,
        service_version,protocol_version,registered_by,is_company_parser) VALUES
        (:deviceId,:companyId,'Fixture',:credentialHash,'active',:instanceId,'fixture',1,'dispatch-admin',true)`, instance);
      await tx.execute("INSERT INTO preview_jobs VALUES('before-dispatch',:companyId)", { companyId });
      await tx.execute("INSERT INTO windows_service_company_dispatch(company_id,device_id,enabled) VALUES(:companyId,:deviceId,true)", instance);
      await tx.execute("INSERT INTO preview_jobs(id,company_id) VALUES('after-dispatch',:companyId)", { companyId });
      expect(await tx.query("SELECT id,company_dispatch FROM preview_jobs ORDER BY id")).toEqual([
        { id: "after-dispatch", company_dispatch: true }, { id: "before-dispatch", company_dispatch: false }
      ]);
      const input = { companyId, reference: "after-dispatch", capability: "solidworks_2d_preview_png" };
      const offline = await readCompanyParserWorkStatus(tx, input);
      expect(offline).toEqual({ state: "offline", reference: input.reference, lastSeenAt: null, checkedAt: expect.any(String) });
      await tx.execute("UPDATE windows_service_devices SET last_seen_at=CURRENT_TIMESTAMP WHERE id=:deviceId", instance);
      expect(await readCompanyParserWorkStatus(tx, input)).toBeNull();
      await tx.execute(`INSERT INTO worker_capability_heartbeats VALUES(:worker,:capability,'blocked',CURRENT_TIMESTAMP)`,
        { worker: deviceId + ":" + instanceId, capability: input.capability });
      expect((await readCompanyParserWorkStatus(tx, input))?.state).toBe("capability_unavailable");
      expect(await readCompanyParserWorkStatus(tx, { ...input, capability: "solidworks_3d_preview_png" })).toBeNull();
      expect(await readCompanyParserLeaseGeneration(tx, instance, true)).toBe("1");
      expect(await readCompanyParserLeaseGeneration(tx, { ...instance, companyId: "other" }, false)).toBeNull();
      await tx.execute("UPDATE windows_service_company_dispatch SET enabled=false,generation=generation+1 WHERE company_id=:companyId", instance);
      expect(await readCompanyParserLeaseGeneration(tx, instance, true)).toBeNull();
      expect((await readCompanyParserWorkStatus(tx, input))?.state).toBe("paused");
      await tx.execute("UPDATE windows_service_company_dispatch SET enabled=true,generation=generation+1 WHERE company_id=:companyId", instance);
      expect(await readCompanyParserLeaseGeneration(tx, instance, true)).toBe("3");
      await tx.execute("UPDATE windows_service_devices SET instance_id=:replacement WHERE id=:deviceId", { deviceId, replacement: crypto.randomUUID() });
      expect(await readCompanyParserLeaseGeneration(tx, instance, false)).toBeNull();
    });
  });
  it("rejects no session and denied workspace permission through normal route handlers",async()=>{
    expect((await collectionGET(new Request("http://localhost/api/pdm/drawing-revision-works/work/assembly-packages"),{params:Promise.resolve({workId:"work"})})).status).toBe(401);
    state.allowed=false;expect((await collectionGET(request(),{params:Promise.resolve({workId:"work"})})).status).toBe(403);state.allowed=true;
  });
  it("fences stale assembly upload commands after an editor handoff",async()=>{
    const workId="work", payload=zip(), workScope={params:Promise.resolve({workId})};
    const oldProof=await acquireFixtureEdit(workId);
    const oldHeaders=workbenchEditHeaders(oldProof);
    const declaration=JSON.stringify({fileName:"handoff.zip",byteSize:payload.length});
    const ref=(await service().start("fixture",request(),workId,JSON.parse(declaration),"reference:fixture")).data!;
    await expect(service().finalize("fixture",request(),workId,ref.packageId)).rejects.toMatchObject({status:403});
    expect((await service().get("fixture",request(),workId)).data).toMatchObject({canFinalize:false,transferBusy:false});
    await service().cancel("fixture",request(),workId,ref.packageId);
    const start=await collectionPOST(request("POST",undefined,declaration,{"idempotency-key":"handoff-start"}),workScope);
    expect(start.status).toBe(201);
    const id=(await start.json()).data.packageId;
    const scope={params:Promise.resolve({workId,id})};
    const url="http://localhost/api/pdm/drawing-revision-works/work/assembly-packages/"+id;
    const range={"content-range":`bytes 0-${payload.length-1}/${payload.length}`};
    await releaseFixtureEdit(workId,verified,oldProof);
    const nextProof=await acquireFixtureEdit(workId,verified,crypto.randomUUID());
    try {
      expect(nextProof.generation).toBeGreaterThan(oldProof.generation);
      const stale=await contentPUT(request("PUT",url+"/content",new Uint8Array(payload),{...range,...oldHeaders}),scope);
      expect(stale.status).toBe(409);
      expect((await stale.json()).error.code).toBe("WORKBENCH_EDIT_LOCK_REQUIRED");
      for(const response of [
        await finalizePOST(request("POST",url+"/finalize",undefined,oldHeaders),scope),
        await packagePATCH(request("PATCH",url,JSON.stringify({selectionVersion:1}),{...oldHeaders,"idempotency-key":"old-selection"}),scope)
      ]) expect(response.status).toBe(409);
      const pending=await service().get("fixture",request(),"work",id);
      expect(pending.data).toMatchObject({status:"uploading",nextOffset:0});
      const resumed=await contentPUT(request("PUT",url+"/content",new Uint8Array(payload),range),scope);
      expect(resumed.status).toBe(200);
      expect((await resumed.json()).nextOffset).toBe(payload.length);
      expect((await service().get("fixture",request(),workId)).data?.canFinalize).toBe(true);
      await state.client.execute("UPDATE drawing_assembly_packages SET upload_lease_token='other',upload_lease_expires_at=CURRENT_TIMESTAMP+INTERVAL '1 minute' WHERE id=:id",{id});
      await expect(service().cancel("fixture",request(),workId,id)).rejects.toMatchObject({status:409});
      expect((await service().get("fixture",request(),workId)).data?.transferBusy).toBe(true);
      await state.client.execute("UPDATE drawing_assembly_packages SET upload_lease_expires_at=CURRENT_TIMESTAMP-INTERVAL '1 second' WHERE id=:id",{id});
      await state.client.execute("UPDATE drawing_assembly_packages SET next_offset=0,storage_object_json=NULL,updated_at=CURRENT_TIMESTAMP - INTERVAL '25 hours' WHERE id=:id",{id});
      expect((await service().get("fixture",request(),workId)).data).toMatchObject({stalled:true,canFinalize:false});
      await expect(service().cancel("fixture",request(),workId,id)).rejects.toMatchObject({code:"UPLOAD_SOURCE_CHANGED"});
      expect((await service().get("fixture",request(),workId)).data).toMatchObject({stalled:false,canFinalize:true,nextOffset:payload.length});
      await releaseFixtureEdit(workId,verified,nextProof);
      await state.client.execute("INSERT INTO users(id,company_id) VALUES('reviewer','company') ON CONFLICT DO NOTHING");
      const otherEditor={...verified,session:{...verified.session,principalId:"reviewer-principal",sessionId:"assembly-reviewer-login"},
        profile:{...verified.profile,pdmUserId:"reviewer"}};
      await acquireFixtureEdit(workId,otherEditor,crypto.randomUUID());
      await expect(service().cancel("fixture",request("DELETE",url+"/upload",undefined,workbenchEditHeaders(nextProof)),workId,id))
        .rejects.toMatchObject({code:"WORKBENCH_EDIT_LOCK_REQUIRED"});
      await expect(service().content("reviewer",request(),workId,id,`bytes 0-${payload.length-1}/${payload.length}`,payload))
        .rejects.toMatchObject({status:403});
      expect(await service().cancel("reviewer",request(),workId,id)).toMatchObject({status:"cancelled"});
      expect(await service().cancel("reviewer",request(),workId,id)).toMatchObject({status:"cancelled"});
    } finally { await releaseFixtureEdit(workId,verified,nextProof); }
  });
  it("matches exact same-company materials, retains multi-material drawing ambiguity and unknown purpose",async()=>{
    await state.client.execute(`INSERT INTO part_numbers VALUES('p1','company','P1','Draft'),('p2','company','P2','Released'),('foreign','other','P1','Released');
      INSERT INTO drawing_numbers VALUES('d1','company','D1');INSERT INTO drawing_part_links(part_number_id,drawing_number_id) VALUES('p1','d1'),('p2','d1');`);
    const pkg={id:"mapping-fixture",company_id:"company",archive_sha256:"a".repeat(64),main_entry_key:"main",initiator_authority_json:JSON.stringify(principalJobInitiatorFromVerifiedRequest(verified))} as AssemblyPackageRow;
    const row=(key:string,cadPartNumber:string|null,drawingNumber:string|null)=>({occurrenceKey:key,parentKey:"root",entryKey:key,configuration:"Default",quantity:"1",unit:"EA",disposition:"material",cadPartNumber,drawingNumber});
    const result=await projectAssemblyAnalysisResult(state.client,pkg,{version:1,parserVersion:"solidworks-document-manager.assembly.v2",status:"complete",mainEntryKey:"main",mainCandidates:["main"],configurationNames:["Default"],configurations:[{name:"Default",references:{status:"passed",issues:[]},bom:{rows:[row("one","P1",null),row("many",null,"D1"),row("unknown",null,null)]}}]});
    expect(result.configurations[0].bom.rows.find(row=>row.entryKey==="one")).toMatchObject({partId:"p1",disposition:"matched"});
    expect(result.configurations[0].bom.rows.find(row=>row.entryKey==="many")).toMatchObject({partId:null,disposition:"conflict"});
    expect(result.configurations[0].bom.rows.find(row=>row.entryKey==="unknown")).toMatchObject({partId:null,disposition:"needs_purpose"});
  });
  it("uploads >32 MiB sequentially, reads offset on replay, finalizes once, downloads exact bytes",async()=>{
    firstBytes=zip("first-main",33*1024*1024);
    const start=await collectionPOST(request("POST",undefined,JSON.stringify({fileName:"pack.zip",byteSize:firstBytes.length,activePackageId:null}),{"Idempotency-Key":"upload-first"}),{params:Promise.resolve({workId:"work"})});expect(start.status).toBe(201);
    const created=await start.json();firstId=created.data.packageId;expect(created.data.nextOffset).toBe(0);expect(JSON.stringify(created)).not.toContain("sessionUri");
    const again=await service().start("fixture",request(),"work",{fileName:"pack.zip",byteSize:firstBytes.length,activePackageId:null},"upload-first");expect(again.data?.packageId).toBe(firstId);
    await expect(service().start("fixture",request(),"work",{fileName:"changed.zip",byteSize:firstBytes.length},"upload-first")).rejects.toMatchObject({status:409});
    let offset=0;const url=`http://localhost/api/pdm/drawing-revision-works/work/assembly-packages/${firstId}/content`;
    while(offset<firstBytes.length){const chunk=firstBytes.subarray(offset,Math.min(firstBytes.length,offset+8*1024*1024));const args={params:Promise.resolve({workId:"work",id:firstId})};const res=await contentPUT(request("PUT",url,new Uint8Array(chunk),{"Content-Range":`bytes ${offset}-${offset+chunk.length-1}/${firstBytes.length}`}),args);expect(res.status).toBe(200);const received=await res.json();expect(received.nextOffset).toBe(offset+chunk.length);
      if(offset===0){const replay=await contentPUT(request("PUT",url,new Uint8Array(chunk),{"Content-Range":`bytes 0-${chunk.length-1}/${firstBytes.length}`}),args);expect((await replay.json()).nextOffset).toBe(chunk.length);}offset+=chunk.length;}
    const finalized=await finalizePOST(request("POST",url.replace(/content$/u,"finalize")),{params:Promise.resolve({workId:"work",id:firstId})});expect(finalized.status).toBe(202);expect((await finalized.json()).data.status).toBe("queued");
    await service().finalize("fixture",request(),"work",firstId);
    firstAccepted=true;
    expect((await state.client.queryOne<{n:string}>("SELECT count(*) AS n FROM drawing_assembly_analysis"))?.n).toBe("1");
    const download=await service().download("fixture",request(),"work",firstId);expectSameArchive(Buffer.from(await download.arrayBuffer()),firstBytes);
    state.bytes=false;await expect(service().download("fixture",request(),"work",firstId)).rejects.toMatchObject({status:403});state.bytes=true;
    await expect(service().get("fixture",request(),"other-work",firstId)).rejects.toMatchObject({status:404});
  },60000);
  it("binds one controlled main, survives completion retry and freezes the exact review archive",async context=>{
    if(!firstAccepted){console.log("NOT_RUN main/freeze: package intake prerequisite failed");context.skip();return;}
    let pkg=(await readAssemblyPackage(state.client,"company",firstId))!;
    expect(await bindAssemblyPackageMain({client:state.client,companyId:"company",packageId:firstId,selectionVersion:1,mainEntryKey:pkg.main_entry_key!})).toEqual({bound:true,conflict:false});
    mainBound=true;
    expect(await bindAssemblyPackageMain({client:state.client,companyId:"company",packageId:firstId,selectionVersion:1,mainEntryKey:pkg.main_entry_key!})).toEqual({bound:true,conflict:false});
    expect((await state.client.queryOne<{n:string}>("SELECT count(*) AS n FROM drawing_revision_files WHERE role='cad_3d' AND removed_at IS NULL"))?.n).toBe("1");
    const result={version:1,parserVersion:"solidworks-document-manager.assembly.v2",status:"complete",mainEntryKey:pkg.main_entry_key,mainCandidates:[pkg.main_entry_key],configurationNames:["Default"],configurations:[{name:"Default",references:{status:"passed",issues:[]},bom:{rows:[{rowKey:"row",parentKey:null,entryKey:pkg.main_entry_key,configuration:"Default",quantity:"1",unit:"EA",disposition:"needs_number"}]}}]};
    await state.client.execute(`UPDATE drawing_assembly_packages SET configurations_json='["Default"]' WHERE id=:id`,{id:firstId});
    await state.client.execute(`UPDATE drawing_assembly_analysis SET status='complete',result_json=:result,result_digest='digest' WHERE package_id=:id`,{id:firstId,result:JSON.stringify(result)});
    const work=(await state.client.queryOne<DrawingWorkRow>("SELECT * FROM drawing_revision_works WHERE id='work'"))!;
    expect((await currentAssemblySubmission(state.client,work))?.archiveSha256).toBe(crypto.createHash("sha256").update(firstBytes).digest("hex"));
    await state.client.execute(`INSERT INTO pdm_work_review_requests VALUES('review','company','drawing_revision','drawing','drawing','work',NULL,'reviewer','cycle','{}','review-hash','pending',1)`);
    await state.client.transaction(tx=>freezeAssemblyReview(tx,work,"review"));
    const frozen=await readAssemblyReviewSnapshot(state.client,"company","review");expect(frozen?.result.configurations.find(c=>c.name==="Default")?.bom.rows[0].quantity).toBe("1");
    await expect(service().bom("fixture",request(),"work",firstId,"Default",{rowKey:"row",quantity:"2.50"})).rejects.toMatchObject({status:410});
    const legacyOverrides = {Default:{row:{quantity:"3"}}};
    await state.client.execute("UPDATE drawing_assembly_analysis SET overrides_json=:overrides WHERE package_id=:id",
      {overrides:JSON.stringify(legacyOverrides),id:firstId});
    const legacy = await service().bom("fixture",request(),"work",firstId,"Default");
    expect(legacy.data.rows[0].quantity).toBe("3");
    expect((await currentAssemblySubmission(state.client,work))?.result.configurations.find(c=>c.name==="Default")?.bom.rows[0].quantity).toBe("1");
    const listing=await service().list("fixture",request("GET","http://localhost/api/pdm/assembly-boms?query=P1"));
    expect(listing.data.map(item=>item.packageId)).toContain(firstId);
    state.bytes=false;
    expect((await service().list("fixture",request("GET","http://localhost/api/pdm/assembly-boms?query=P1"))).data).toEqual([]);
    state.bytes=true;
    state.allowed=false;
    await expect(service().list("fixture",request())).rejects.toMatchObject({status:403});
    state.allowed=true;
    expect((await readAssemblyReviewSnapshot(state.client,"company","review"))?.result.configurations.find(c=>c.name==="Default")?.bom.rows[0].quantity).toBe("1");
    const review={...frozen!.reviewAssignment!};await state.client.transaction(tx=>approveAssemblyReview(tx,work,review));
    expect(await state.client.queryOne("SELECT id FROM drawing_assembly_review_snapshots WHERE effective_at IS NOT NULL")).toBeTruthy();
    await expect(state.client.execute("UPDATE drawing_assembly_review_snapshots SET snapshot_json='{}'")).rejects.toThrow(/IMMUTABLE/u);
  },120000);
  it("keeps the source tree and drawing review independent of the legacy BOM selections",async context=>{
    if(!mainBound){context.skip();return;}
    const pkg=(await readAssemblyPackage(state.client,"company",firstId))!;
    const analysis=await state.client.queryOne<{result_json:string}>("SELECT result_json FROM drawing_assembly_analysis WHERE package_id=:id",{id:firstId});
    const result=JSON.parse(analysis!.result_json);
    const source={...result.configurations[0].bom.rows[0],parentKey:pkg.main_entry_key,occurrenceKey:"source-one",reference:"Assembly/Main.SLDASM"};
    result.configurations[0].bom.rows[0].occurrenceKey=source.occurrenceKey;
    result.configurations[0].structure={rows:[source],externalReferences:[]};
    await state.client.execute("UPDATE drawing_assembly_analysis SET result_json=:result WHERE package_id=:id",{id:firstId,result:JSON.stringify(result)});
    await state.client.execute("INSERT INTO part_numbers VALUES('mother','company','MOTHER-ONLY','Draft')");
    const current=(await service().bom("fixture",request(),"work",firstId,"Default")).data;
    expect(current.motherCandidates).toHaveLength(2);
    const params = {params:Promise.resolve({workId:"work",id:firstId})};
    const url = "http://localhost/api/pdm/drawing-revision-works/work/assembly-packages/"+firstId+"/bom?configuration=Default";
    const attempted = await bomPATCH(request("PATCH",url,JSON.stringify({rowKey:"$mother",configuration:"Default",selectionVersion:1,draftVersion:current.draftVersion,partId:"mother"})),params);
    expect(attempted.status).toBe(410);
    const read = await bomGET(request("GET",url),params);
    expect(read.status).toBe(200);
    expect((await read.json()).data.structure).toEqual(current.structure);
    expect((await readAssemblyReviewSnapshot(state.client,"company","review"))?.result.configurations.find(c=>c.name==="Default")?.bom.rows[0].quantity).toBe("1");
    await state.client.execute(`INSERT INTO pdm_work_review_requests VALUES('review-target','company','drawing_revision','drawing','drawing','work',NULL,'reviewer','cycle','{}','target-hash','pending',1)`);
    const work=(await state.client.queryOne<DrawingWorkRow>("SELECT * FROM drawing_revision_works WHERE id='work'"))!;
    await state.client.transaction(tx=>freezeAssemblyReview(tx,work,"review-target"));
    const frozen=await readAssemblyReviewSnapshot(state.client,"company","review-target");
    expect(frozen?.result.configurations.find(c=>c.name==="Default")?.bom.parentPart).toBeUndefined();
    expect(frozen?.result.configurations[0].structure).toEqual(current.structure);
    expect(frozen?.result.configurations.find(c=>c.name==="Default")?.bom.rows[0].quantity).toBe("1");
  },120000);
  it("keeps previous active download during replacement and rejects stale submission after new intake",async context=>{
    if(!mainBound){console.log("NOT_RUN replacement conflict: controlled main prerequisite failed");context.skip();return;}
    const bytes=zip("second-main");const start=await service().start("fixture",request(),"work",{fileName:"new.zip",byteSize:bytes.length,activePackageId:firstId},"second");const id=start.data!.packageId;
    const collection=await service().get("fixture",request(),"work");expect(collection.data?.packageId).toBe(id);expect(collection.previousActive?.packageId).toBe(firstId);
    const work=(await state.client.queryOne<DrawingWorkRow>("SELECT * FROM drawing_revision_works WHERE id='work'"))!;await expect(currentAssemblySubmission(state.client,work)).rejects.toMatchObject({status:409});
    await service().content("fixture",request(),"work",id,`bytes 0-${bytes.length-1}/${bytes.length}`,bytes);await service().finalize("fixture",request(),"work",id);
    expectSameArchive(Buffer.from(await (await service().download("fixture",request(),"work",firstId)).arrayBuffer()),firstBytes);
    const pkg=(await readAssemblyPackage(state.client,"company",id))!;expect(await bindAssemblyPackageMain({client:state.client,companyId:"company",packageId:id,selectionVersion:1,mainEntryKey:pkg.main_entry_key!})).toEqual({bound:false,conflict:true});
    await expect(service().select("fixture",request(),"work",id,{
      selectionVersion:1,acceptPrimaryReplacement:true,conflictingPrimaryBindingId:"stale-main"
    },"stale-binding")).rejects.toMatchObject({status:409});
    await expect(currentAssemblySubmission(state.client,work)).rejects.toMatchObject({status:409});
    state.revoked=true;await expect(bindAssemblyPackageMain({client:state.client,companyId:"company",packageId:id,selectionVersion:1,mainEntryKey:pkg.main_entry_key!,confirmPrimaryReplacement:true})).rejects.toMatchObject({status:403});state.revoked=false;
    expect(await bindAssemblyPackageMain({client:state.client,companyId:"company",packageId:id,selectionVersion:1,mainEntryKey:pkg.main_entry_key!,confirmPrimaryReplacement:true})).toEqual({bound:true,conflict:false});
    expect((await state.client.queryOne<{n:string}>("SELECT count(*) AS n FROM drawing_revision_files WHERE role='cad_3d' AND removed_at IS NULL"))?.n).toBe("1");
  });
  it("retains frozen review and effective ZIP bytes after the real owning work is deleted",async()=>{
    await state.client.execute(`INSERT INTO drawings(id,company_id,part_root_id) VALUES('history-drawing','company','root');INSERT INTO drawing_revisions(id,company_id,drawing_id) VALUES('history-revision','company','history-drawing');
      INSERT INTO drawing_revision_works VALUES('history-work','company','history-drawing','history-revision','user','owner',1,'2.1',CURRENT_TIMESTAMP);
      INSERT INTO canonical_workbench_states VALUES('company','history-work','owner',1,CURRENT_TIMESTAMP);`);
    await acquireFixtureEdit("history-work");
    const bytes=zip("history-main"),started=await service().start("fixture",request(),"history-work",{fileName:"history.zip",byteSize:bytes.length,activePackageId:null},"history-upload");
    const id=started.data!.packageId;
    await service().content("fixture",request(),"history-work",id,`bytes 0-${bytes.length-1}/${bytes.length}`,bytes);await service().finalize("fixture",request(),"history-work",id);
    const pkg=(await readAssemblyPackage(state.client,"company",id))!;
    await bindAssemblyPackageMain({client:state.client,companyId:"company",packageId:id,selectionVersion:1,mainEntryKey:pkg.main_entry_key!});
    const result={version:1,parserVersion:"solidworks-document-manager.assembly.v2",status:"complete",mainEntryKey:pkg.main_entry_key,mainCandidates:[pkg.main_entry_key],configurationNames:["Default"],configurations:[{name:"Default",references:{status:"passed",issues:[]},bom:{rows:[]}}]};
    await state.client.execute(`UPDATE drawing_assembly_packages SET configurations_json='["Default"]' WHERE id=:id`,{id});
    await state.client.execute(`UPDATE drawing_assembly_analysis SET status='complete',result_json=:result,result_digest='history-digest' WHERE package_id=:id`,{id,result:JSON.stringify(result)});
    const work=(await state.client.queryOne<DrawingWorkRow>("SELECT * FROM drawing_revision_works WHERE id='history-work'"))!;
    await state.client.execute(`INSERT INTO pdm_work_review_requests VALUES('history-review','company','drawing_revision','drawing','history-drawing','history-work',NULL,'reviewer','history-cycle','{}','history-review-hash','pending',1)`);
    await state.client.transaction(tx=>freezeAssemblyReview(tx,work,"history-review"));
    const review=(await readAssemblyReviewSnapshot(state.client,"company","history-review"))!.reviewAssignment!;
    await state.client.transaction(tx=>approveAssemblyReview(tx,work,review));
    await state.client.execute(`UPDATE canonical_workbench_states SET work_id=NULL,handling='none' WHERE work_id='history-work';DELETE FROM pdm_work_review_requests WHERE id='history-review';DELETE FROM drawing_revision_works WHERE id='history-work'`);
    expect((await state.client.queryOne<{active_work_id:string|null}>("SELECT active_work_id FROM drawing_assembly_packages WHERE id=:id",{id}))?.active_work_id).toBeNull();
    const history=(await readAssemblyEffectiveSnapshot(state.client,"company","history-revision"))!;expect(history.packageId).toBe(id);
    expect((await readAssemblyReviewSnapshot(state.client,"company","history-review"))?.archiveSha256).toBe(history.archiveSha256);
    const download=await assemblyFrozenResponse(state.client,verified,history,"download","");expectSameArchive(Buffer.from(await (await download()).arrayBuffer()),bytes);
  });
  it.skipIf(!process.env.DEV129_BROWSER_ZIP)("uploads and downloads the supplied ZIP through the real panel and route handlers",async()=>{
    const helperPath=process.cwd().replaceAll("\\","/")+"/scripts/qc-dev129-assembly-browser.mjs";
    const {verifyAssemblyPackageBrowser}=await import(/* webpackIgnore: true */ helperPath);
    const dispatch=async(request:Request)=>{
      const base="/api/pdm/drawing-revision-works/work/assembly-packages";
      const suffix=new URL(request.url).pathname.slice(base.length).split("/").filter(Boolean);
      const id=suffix[0]??"";
      const file=suffix.length===0?"route":suffix.length===1?"[id]/route":`[id]/${suffix[1]}/route`;
      const routePath=process.cwd().replaceAll("\\","/")+`/src/app/api/pdm/drawing-revision-works/[workId]/assembly-packages/${file}.ts`;
      const handlers=await import(/* webpackIgnore: true */ routePath);
      const handler=handlers[request.method];if(!handler)return new Response(null,{status:405});
      return handler(request,{params:Promise.resolve({workId:"work",id})});
    };
    const fileName=process.env.DEV129_BROWSER_FILE_NAME??"UJoint-browser.zip";
    const receipt=await verifyAssemblyPackageBrowser(dispatch,process.env.DEV129_BROWSER_ZIP,{fileName,editHeaders,receivedArchivePath:process.env.DEV129_BROWSER_RECEIVED_ARCHIVE??null});
    const current=await service().get("fixture",request(),"work");
    expect(current.data).toMatchObject({fileName,active:true,status:"queued",downloadAvailable:true,
      archiveSha256:receipt.downloadSha256,byteSize:receipt.uploadedBytes,nextOffset:receipt.uploadedBytes});
    console.log(JSON.stringify({browserReceipt:receipt}));
  },90000);
  it("reissues a blocked A0053 selection under the new editor without changing the original job",async()=>{
    const current=await service().get("fixture",request(),"work");
    const bytes=zip("reparse-main");
    const start=await service().start("fixture",request(),"work",{fileName:"A0053-M01.zip",byteSize:bytes.length,activePackageId:current.data?.packageId??null},"reparse-start");
    const id=start.data!.packageId;
    await service().content("fixture",request(),"work",id,`bytes 0-${bytes.length-1}/${bytes.length}`,bytes);
    await service().finalize("fixture",request(),"work",id);
    await state.client.execute("UPDATE drawing_assembly_packages SET configurations_json=:configs WHERE id=:id",{id,configs:JSON.stringify(["預設"])});
    await state.client.execute("UPDATE drawing_assembly_analysis SET status='blocked' WHERE package_id=:id",{id});
    await expect(state.client.execute("UPDATE drawing_assembly_analysis SET initiator_authority_json=NULL WHERE package_id=:id",{id})).rejects.toThrow();
    const proof=await acquireFixtureEdit("work");
    await releaseFixtureEdit("work",verified,proof);
    const next={...verified,session:{...verified.session,principalId:"reviewer-principal",sessionId:"assembly-reviewer-login"},profile:{...verified.profile,pdmUserId:"reviewer"}};
    await acquireFixtureEdit("work",next);
    const input={selectionVersion:1,retryAnalysis:true};
    const retry=(key:string,extra={})=>service().select("reviewer",request(),"work",id,{...input,...extra},key);
    await expect(retry("unknown",{deliveryConfigurations:["forged"]})).rejects.toMatchObject({status:422});
    state.bytes=false;
    await expect(retry("denied")).rejects.toMatchObject({status:403});
    state.bytes=true;
    await retry("retry-ok");
    await expect(retry("stale")).rejects.toMatchObject({status:409});
    const jobs=await state.client.query<{initiator_principal_id:string;initiator_authority_json:string}>("SELECT * FROM drawing_assembly_analysis WHERE package_id=:id ORDER BY selection_version",{id});
    expect(jobs.map(j=>j.initiator_principal_id)).toEqual(["principal","reviewer-principal"]);
    expect(JSON.parse(jobs[1].initiator_authority_json)).toEqual(principalJobInitiatorFromVerifiedRequest(next));
    expect((await readAssemblyPackage(state.client,"company",id))?.initiator_principal_id).toBe("principal");
    const owner={id:"test-device:instance",companyId:"company",ownerPrincipalId:"reviewer-principal"};
    const job=await claimAssemblyAnalysis(owner,"solidworks-document-manager.assembly.v2");
    expect(job?.packageId).toBe(id);
    const lease={...job!.leaseBasis,archiveSha256:job!.archiveSha256!};
    state.revoked=true;
    await pulseAssembly(owner,job!.jobId,lease);
    await expect(verifyAssemblyLease(owner,job!.jobId,lease)).rejects.toThrow("REVOKED");
    state.revoked=false;
  });
  it("limits a claimed ZIP to the current device lease and preserves completion readback",async()=>{
    const current=await service().get("fixture",request(),"work");
    const bytes=zip("worker-fixture");
    const started=await service().start("fixture",request(),"work",{fileName:"worker.zip",byteSize:bytes.length,activePackageId:current.data?.packageId??null},"worker-zip");
    const id=started.data!.packageId;
    await service().content("fixture",request(),"work",id,`bytes 0-${bytes.length-1}/${bytes.length}`,bytes);
    await service().finalize("fixture",request(),"work",id);
    const owner={id:"test-device:instance",companyId:"company",ownerPrincipalId:"principal"};
    await expect(claimAssemblyAnalysis(owner,"solidworks-document-manager.assembly.v1")).rejects.toMatchObject({status:426});
    await expect(claimAssemblyAnalysis(owner,"unrecognized-parser")).rejects.toMatchObject({status:426});
    expect(await claimAssemblyAnalysis({...owner,ownerPrincipalId:"other"},"solidworks-document-manager.assembly.v2")).toBeNull();
    const first=await claimAssemblyAnalysis(owner,"solidworks-document-manager.assembly.v2");
    expect(first?.packageId).toBe(id);
    const initialLease={...first!.leaseBasis,archiveSha256:first!.archiveSha256!};
    await expect(pulseAssembly({...owner,id:"other-device"},first!.jobId,initialLease)).rejects.toMatchObject({status:403});
    await state.client.execute("UPDATE drawing_assembly_analysis SET lease_expires_at=CURRENT_TIMESTAMP-interval '1 second' WHERE id=:id",{id:first!.jobId});
    const reclaimed=await claimAssemblyAnalysis(owner,"solidworks-document-manager.assembly.v2");
    expect(reclaimed?.leaseBasis.version).toBe(initialLease.version+1);
    const lease={...reclaimed!.leaseBasis,archiveSha256:reclaimed!.archiveSha256!};
    await expect(assemblyJobContent(owner,first!.jobId,initialLease)).rejects.toMatchObject({status:403});
    await pulseAssembly(owner,first!.jobId,lease);
    expectSameArchive(Buffer.from(await (await assemblyJobContent(owner,first!.jobId,lease)).arrayBuffer()),bytes);
    const main=reclaimed!.mainEntryKey!;
    const raw={version:1,parserVersion:"solidworks-document-manager.assembly.v2",status:"complete",mainEntryKey:main,mainCandidates:[main],configurationNames:["Default"],
      configurations:[{name:"Default",references:{status:"passed",issues:[]},bom:{rows:[]}}]};
    const completed=await finishAssembly(owner,first!.jobId,lease,raw);
    expect((await assemblyJobReceipt(owner,first!.jobId)).completion?.resultDigest).toBe(completed.resultDigest);
    await expect(assemblyJobContent(owner,first!.jobId,lease)).rejects.toMatchObject({status:403});
  });
  it("processes two submitters' ZIPs on one shared station and fences stale bytes and completion after pause", async () => {
    const companyId = "company", deviceId = crypto.randomUUID(), instanceId = crypto.randomUUID();
    const companyParser = { companyId, deviceId, instanceId, credentialHash: "f".repeat(64) };
    const station = { id: deviceId + ":" + instanceId, companyId, companyParser, ownerPrincipalId: undefined };
    const version = "solidworks-document-manager.assembly.v2";
    await state.client.execute("INSERT INTO principal_accounts VALUES('station-admin')");
    await state.client.execute("INSERT INTO users VALUES('reviewer','company') ON CONFLICT DO NOTHING");
    await state.client.execute(`INSERT INTO windows_service_devices(id,company_id,name,credential_hash,status,instance_id,
      service_version,protocol_version,registered_by,is_company_parser) VALUES
      (:deviceId,:companyId,'Fixture',:credentialHash,'active',:instanceId,'fixture',1,'station-admin',true)`, companyParser);
    await state.client.execute("INSERT INTO windows_service_company_dispatch(company_id,device_id,enabled) VALUES(:companyId,:deviceId,true)", companyParser);
    const trace = process.env.DEV121_MEASURE_ASSEMBLY === "1" ? vi.spyOn(pg.Client.prototype, "query") : null;
    try {
      const submitterActor={...verified,session:{...verified.session,principalId:"reviewer-principal",sessionId:"assembly-reviewer-login"},profile:{...verified.profile,pdmUserId:"reviewer"}};
      const sessionProof=await acquireFixtureEdit("work");
      for (const token of ["fixture", "reviewer"]) {
        if (token==="reviewer") {
          await releaseFixtureEdit("work",verified,sessionProof);
          await acquireFixtureEdit("work",submitterActor);
        }
        const current = await service().get(token, request(), "work");
        const bytes = zip("shared-" + token);
        const started = await service().start(token, request(), "work", { fileName: token + ".zip", byteSize: bytes.length,
          activePackageId: current.data?.packageId ?? null }, "shared-" + token);
        const id = started.data!.packageId;
        await service().content(token, request(), "work", id, `bytes 0-${bytes.length-1}/${bytes.length}`, bytes);
        await service().finalize(token, request(), "work", id);
        const queuedAt = performance.now(), queuedCalls = trace?.mock.calls.length ?? 0;
        const submitter = token === "reviewer" ? "reviewer-principal" : "principal";
        expect((await readAssemblyPackage(state.client, companyId, id))?.initiator_principal_id).toBe(submitter);
        expect(await claimAssemblyAnalysis({ id: "personal:fixture", companyId, ownerPrincipalId: submitter }, version)).toBeNull();
        let claim = (await claimAssemblyAnalysis(station, version))!;
        const claimedAt = performance.now(), claimedCalls = trace?.mock.calls.length ?? 0;
        expect(claim.packageId).toBe(id);
        let lease = { ...claim.leaseBasis, archiveSha256: claim.archiveSha256! };
        expectSameArchive(Buffer.from(await (await assemblyJobContent(station, claim.jobId, lease)).arrayBuffer()), bytes);
        const receivedAt = performance.now(), receivedCalls = trace?.mock.calls.length ?? 0;
        const main = claim.mainEntryKey!;
        const result = { version: 1, parserVersion: version, status: "complete", mainEntryKey: main, mainCandidates: [main],
          configurationNames: ["Default"], configurations: [{ name: "Default", references: { status: "passed", issues: [] }, bom: { rows: [] } }] };
        if (token === "fixture") {
          await state.client.execute("UPDATE windows_service_company_dispatch SET enabled=false,generation=generation+1 WHERE company_id=:companyId", {companyId});
          await expect(assemblyJobContent(station, claim.jobId, lease)).rejects.toMatchObject({ status: 403 });
          await state.client.execute("UPDATE windows_service_company_dispatch SET enabled=true,generation=generation+1 WHERE company_id=:companyId", {companyId});
          await expect(finishAssembly(station, claim.jobId, lease, result)).rejects.toMatchObject({ status: 403 });
          await state.client.execute("UPDATE drawing_assembly_analysis SET lease_expires_at=CURRENT_TIMESTAMP WHERE id=:id", {id: claim.jobId});
          const newClaim = (await claimAssemblyAnalysis(station, version))!;
          expect(newClaim.jobId).toBe(claim.jobId);
          expect(newClaim.leaseBasis.version).toBe(lease.version + 1);
          claim = newClaim;
          lease = { ...claim.leaseBasis, archiveSha256: claim.archiveSha256! };
        }
        const completed = await finishAssembly(station, claim.jobId, lease, result);
        if (trace) {
          const elapsed = (time: number) => +(time - queuedAt).toFixed(3);
          const directory = path.resolve("output/health121");
          await fs.mkdir(directory, { recursive: true });
          await fs.appendFile(path.join(directory, "assembly-" + process.pid + ".jsonl"), JSON.stringify({kind: "assembly", paused: token === "fixture",
            picked: elapsed(claimedAt), received: elapsed(receivedAt), completed: elapsed(performance.now()),
            sql: [claimedCalls - queuedCalls, receivedCalls - claimedCalls, trace.mock.calls.length - receivedCalls]}) + "\n");
          trace.mockClear();
        }
        expect((await assemblyJobReceipt(station, claim.jobId)).completion?.resultDigest).toBe(completed.resultDigest);
      }
    } finally {
      trace?.mockRestore();
      await state.client.execute("DELETE FROM windows_service_company_dispatch WHERE company_id=:companyId AND device_id=:deviceId", {companyId,deviceId});
      await state.client.execute("DELETE FROM windows_service_devices WHERE company_id=:companyId AND id=:deviceId", {companyId,deviceId});
    }
  });
  it.skipIf(!process.env.DEV129_LIVE_ARCHIVE)("runs a live CAD package through the real UI, installed background worker, draft persistence and historical download",async()=>{
    const archivePath=path.resolve(process.env.DEV129_LIVE_ARCHIVE!);
    const extractorPath=path.resolve(process.env.DEV129_LIVE_EXTRACTOR??".tmp/dev129-native/AipdmAssemblyAnalyzer.exe");
    const keyReaderPath=process.env.DEV129_LIVE_DM_KEY_MODULE;
    if(!keyReaderPath)throw new Error("DEV129_LIVE_DM_KEY_MODULE_REQUIRED");
    const readKeyModule=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve(keyReaderPath)).href);
    if(typeof readKeyModule.readAuthorizedDocumentManagerKey!=="function")throw new Error("DEV129_LIVE_KEY_READER_INVALID");
    const evidence=path.resolve(process.env.DEV129_LIVE_OUTPUT??path.join("output/qa/dev129-live-worker",new Date().toISOString().replace(/[:.]/gu,"-")));
    await fs.mkdir(evidence,{recursive:true});
    const source=await fs.readFile(archivePath),sourceHash=crypto.createHash("sha256").update(source).digest("hex");
    if(process.env.DEV129_LIVE_ARCHIVE_SHA256)expect(sourceHash).toBe(process.env.DEV129_LIVE_ARCHIVE_SHA256);
    const {installDev129SubmitFixture}=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/lib/dev129-submit-postgres-fixture.mjs")).href);
    await installDev129SubmitFixture(state.client,"live");state.realWorkRepo=true;
    let liveDraft:Awaited<ReturnType<typeof independentDraft>>|undefined;
    const canonical=process.env.DEV129_UPLOAD_CANONICAL==="1";
    if (!canonical) await acquireFixtureEdit("live-work");
    const dispatch=async(request:Request)=>{
      const pathname=new URL(request.url).pathname;
      const base="/api/pdm/drawing-revision-works/live-work/assembly-packages";
      if(pathname==="/api/pdm/edit-sessions/drawing/live-work"){
        const route=await import("../app/api/pdm/edit-sessions/[kind]/[workId]/route");
        return route[request.method as "GET"|"POST"|"DELETE"|"PATCH"](request,{params:Promise.resolve({kind:"drawing",workId:"live-work"})});
      }
      if(liveDraft && (pathname.startsWith("/api/pdm/boms/") || pathname.startsWith("/api/pdm/edit-sessions/bom/"))) return dispatchIndependent(request,liveDraft);
      if (!canonical && pathname.startsWith(base)) for(const [key,value] of Object.entries(editHeaders))request.headers.set(key,value);
      let routePath:string,params:Record<string,string>;
      if(pathname.startsWith(base)) {
        const suffix=pathname.slice(base.length).split("/").filter(Boolean),id=suffix[0]??"";
        const file=suffix.length===0?"route":suffix.length===1?"[id]/route":`[id]/${suffix[1]}/route`;
        routePath=`src/app/api/pdm/drawing-revision-works/[workId]/assembly-packages/${file}.ts`;params={workId:"live-work",id};
      } else if(pathname==="/api/pdm/drawing-revision-works/live-work") {
        routePath="src/app/api/pdm/drawing-revision-works/[workId]/route.ts";params={workId:"live-work"};
      } else if(pathname==="/api/pdm/drawing-revision-works/live-work/files") {
        routePath="src/app/api/pdm/drawing-revision-works/[workId]/files/route.ts";params={workId:"live-work"};
      } else if(pathname.startsWith("/api/assembly-analysis-jobs/")) {
        const suffix=pathname.slice("/api/assembly-analysis-jobs/".length).split("/");
        routePath=suffix[0]==="claim"?"src/app/api/assembly-analysis-jobs/claim/route.ts":`src/app/api/assembly-analysis-jobs/[jobId]/${suffix[1]}/route.ts`;params={jobId:suffix[0]};
      } else if(pathname.startsWith("/api/windows-service/jobs/assembly_analysis/")) {
        routePath="src/app/api/windows-service/jobs/[kind]/[jobId]/route.ts";params={kind:"assembly_analysis",jobId:pathname.split("/").at(-1)!};
      } else return new Response(null,{status:404});
      const handlers=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve(routePath)).href);
      const handler=handlers[request.method];return handler?handler(request,{params:Promise.resolve(params)}):new Response(null,{status:405});
    };
    const helperPath=path.resolve("scripts/qc-dev129-assembly-live-worker.mjs"),browserPath=path.resolve("scripts/qc-dev129-assembly-browser.mjs");
    const {verifyAssemblyLiveWorker}=await import(/* webpackIgnore: true */ pathToFileURL(helperPath).href);
    const {verifyAssemblyPackageBrowser}=await import(/* webpackIgnore: true */ pathToFileURL(browserPath).href);
    const deviceToken = crypto.randomBytes(32).toString("base64url");
    if (process.env.DEV131_LIVE_SHARED === "1") {
      const companyParser = { companyId:"company",deviceId:crypto.randomUUID(),instanceId:crypto.randomUUID(),
        credentialHash:crypto.createHash("sha256").update(deviceToken).digest("hex") };
      await state.client.execute("INSERT INTO principal_accounts VALUES('pilot-admin')");
      await state.client.execute(`INSERT INTO windows_service_devices(id,company_id,name,credential_hash,status,instance_id,
        service_version,protocol_version,registered_by,is_company_parser,last_seen_at) VALUES
        (:deviceId,:companyId,'Isolated pilot',:credentialHash,'active',:instanceId,'fixture',1,'pilot-admin',true,CURRENT_TIMESTAMP)`,companyParser);
      await state.client.execute("INSERT INTO windows_service_company_dispatch(company_id,device_id,enabled) VALUES(:companyId,:deviceId,true)",companyParser);
      state.companyParser=companyParser;
    }
    const actor={id:state.companyParser ? state.companyParser.deviceId+":"+state.companyParser.instanceId : "test-device:instance",
      companyId:"company",ownerPrincipalId:state.companyParser ? undefined : "principal",companyParser:state.companyParser};
    let native: {result:{status:string;configurations:{name:string;references:{status:string;issues:unknown[]};bom:{rows:unknown[]}}[]};nativeExecutableSha256:string;layer:string}|null=null;
    const browserReceipt=await verifyAssemblyPackageBrowser(dispatch,archivePath,{workId:"live-work",fileName:path.basename(archivePath),
      inputDirectory:process.env.DEV129_UPLOAD_DIRECTORY??null,inputFiles:process.env.DEV129_UPLOAD_FILES?JSON.parse(process.env.DEV129_UPLOAD_FILES):null,
      canonical:process.env.DEV129_UPLOAD_CANONICAL==="1",
      receivedArchivePath:path.resolve(process.env.DEV129_LIVE_RECEIVED_ARCHIVE??".tmp/dev129-desktop-oracle/received.zip"),
      afterUpload:async({page}:{page:import("playwright").Page})=>{
        const runNative=(outputDirectory:string)=>verifyAssemblyLiveWorker({archivePath,extractorPath,dispatch,workerId:actor.id,token:deviceToken,readDocumentManagerKey:readKeyModule.readAuthorizedDocumentManagerKey,
          onDeviceCredential:(token:string,workerId:string)=>{state.deviceToken=token;state.workerId=workerId;},
          validateKeyLease:async(request:Request,jobId:string)=>verifyAssemblyLease(actor,jobId,readAssemblyLease(request)),outputDirectory});
        if(process.env.DEV129_LIVE_SELECT_MAIN) {
          const discovery=await runNative(path.join(evidence,"discovery"));
          if(discovery.result.status==="needs_input") {
            const selection=page.getByLabel("主組立");
            try {await selection.waitFor({timeout:25000});}
            catch(error){throw new Error(JSON.stringify({stage:"native-main-ui",body:await page.locator("body").innerText(),reason:error instanceof Error?error.message:"unknown"}));}
            const selected=page.waitForResponse(response=>response.request().method()==="PATCH" && response.url().includes("/assembly-packages/"));
            await selection.selectOption({label:process.env.DEV129_LIVE_SELECT_MAIN});expect((await selected).status()).toBe(200);
            native=await runNative(evidence);
          } else {
            expect(discovery.result.status).toBe("complete");native=discovery;
            for(const name of ["native-result.json","worker-requests.json"]) await fs.copyFile(path.join(evidence,"discovery",name),path.join(evidence,name),fs.constants.COPYFILE_EXCL);
          }
        } else native=await runNative(evidence);
        const summary=(await service().get("fixture",request(),"live-work")).data!;
        const configuration=summary.deliveryConfigurations[0];expect(configuration).toBeTruthy();
        const draft=await service().bom("fixture",request(),"live-work",summary.packageId,configuration);
        expect(draft.data.rows.length).toBeGreaterThan(0);
        if(process.env.DEV129_LIVE_EXPECTED_BOM) {
          const oracle=JSON.parse(await fs.readFile(process.env.DEV129_LIVE_EXPECTED_BOM,"utf8")) as {sourceSha256:string;topConfiguration:string;components:{relativePath:string;configuration:string;quantity:string}[]};
          expect(sourceHash).toBe(oracle.sourceSha256);expect(configuration).toBe(oracle.topConfiguration);
          const stored=(await readAssemblyPackage(state.client,"company",summary.packageId))!;
          const manifest=assemblyJson<{entries:{entryKey:string;relativePath:string}[]}>(stored.manifest_json,{entries:[]});
          const entryNames=new Map(manifest.entries.map(entry=>[entry.entryKey,entry.relativePath]));
          const totals=new Map<string,string>();
          for(const row of draft.data.rows) {
            const entry=row.entryKey?entryNames.get(row.entryKey):null;expect(entry,"CAD occurrence must resolve to the received package").toBeTruthy();
            expect(row.quantity,"independent CAD count must have a known quantity").not.toBeNull();expect(row.unit).toBe("EA");
            const key=JSON.stringify([entry,row.configuration]);totals.set(key,totals.has(key)?addAssemblyQuantities(totals.get(key)!,row.quantity!):row.quantity!);
          }
          const actual=[...totals].map(([key,quantity])=>{const [relativePath,configuration]=JSON.parse(key) as string[];return {relativePath,configuration,quantity};}).sort((a,b)=>a.relativePath.localeCompare(b.relativePath));
          expect(actual).toEqual([...oracle.components].sort((a,b)=>a.relativePath.localeCompare(b.relativePath)));
          await fs.writeFile(path.join(evidence,"independent-bom-comparison.json"),JSON.stringify({expected:oracle,actual,match:true},null,2)+"\n",{flag:"wx"});
        }
        if(canonical) {
          const files=page.getByRole("tab",{name:"圖檔結構",exact:true});
          await files.click();expect(await files.getAttribute("aria-selected")).toBe("true");
          await page.locator("[data-select]").first().click();
          const sourceDetail=page.getByRole("complementary",{name:"圖檔明細"});
          await sourceDetail.waitFor();expect(await sourceDetail.locator("input,select").count()).toBe(0);
          await page.screenshot({path:path.join(evidence,"file-structure.png"),fullPage:true});
          await page.getByRole("button",{name:"關閉明細",exact:true}).click();
        }
        liveDraft=await independentDraft("live",summary.packageId,configuration);
        const payload=(await liveDraft.read()).payload;
        expect(payload.lines).toHaveLength(draft.data.rows.length);
        await page.getByRole("button",{name:/^開啟用料 BOM/}).click();
        const entry=page.getByRole("region",{name:"組立來源的獨立 BOM"});
        await entry.getByRole("combobox",{name:"模型組態"}).selectOption(configuration);
        const openedAt=Date.now();
        await entry.getByRole("button",{name:/^開啟 BOM 草稿/}).click();
        await page.getByLabel("顯示未納入項目",{exact:true}).check();
        await page.waitForFunction(expected=>document.querySelectorAll("[data-bom-key]").length===expected,payload.lines.length,{timeout:15000});
        let hierarchyProbe;
        if(process.env.DEV129_LIVE_EXPECT_NESTED==="1") {
          const openMs=Date.now()-openedAt;
          const keys=new Set(payload.lines.map(row=>row.id));
          const child=payload.lines.find(row=>row.parentId && keys.has(row.parentId));expect(child).toBeTruthy();
          const search=child!.name;expect(search).toBeTruthy();
          const searchAt=Date.now();await page.getByRole("textbox",{name:"搜尋 BOM 組件"}).fill(search);
          await page.getByRole("button",{name:"定位",exact:true}).click();
          await page.locator(`[data-bom-key="${child!.id}"] [data-select][aria-pressed="true"]`).waitFor();
          const searchMs=Date.now()-searchAt;
          await page.getByRole("button",{name:"關閉明細",exact:true}).click();
          const parent=page.locator(`[data-bom-key="${child!.parentId}"]`),collapseAt=Date.now();
          await parent.locator('button[aria-expanded="true"]').first().click();
          expect(await page.locator(`[data-bom-key="${child!.id}"]`).count()).toBe(0);
          hierarchyProbe={source:"real native CAD and PostgreSQL projection",rows:draft.data.rows.length,openMs,searchMs,collapseMs:Date.now()-collapseAt};
        }
        await page.screenshot({path:path.join(evidence,"persisted-bom.png"),fullPage:true});
        await fs.writeFile(path.join(evidence,"persisted-bom.json"),JSON.stringify(payload,null,2)+"\n",{flag:"wx"});
        return {status:summary.status,configuration,rows:draft.data.rows.length,primaryBindingId:summary.primaryBindingId,hierarchyProbe};
      }});
    if(!native)throw new Error("LIVE_WORKER_DID_NOT_RUN");
    const outcome=native as {result:{status:string;configurations:{name:string;references:{status:string;issues:unknown[]};bom:{rows:unknown[]}}[]};nativeExecutableSha256:string;layer:string};
    const pkg=(await service().get("fixture",request(),"live-work")).data!;
    expect(pkg.archiveSha256).toBe(sourceHash);expect(pkg.primaryBindingId).toBeTruthy();
    const accepted=(await readAssemblyPackage(state.client,"company",pkg.packageId))!;
    const mainManifest=assemblyJson<{entries:{entryKey:string;relativePath:string}[]}>(accepted.manifest_json,{entries:[]});
    const mainPath=mainManifest.entries.find(entry=>entry.entryKey===pkg.mainEntryKey)?.relativePath;
    if(process.env.DEV129_LIVE_EXPECTED_MAIN || process.env.DEV129_LIVE_SELECT_MAIN)expect(mainPath).toBe(process.env.DEV129_LIVE_EXPECTED_MAIN??process.env.DEV129_LIVE_SELECT_MAIN);
    const bindInput={client:state.client,companyId:"company",packageId:pkg.packageId,selectionVersion:pkg.selectionVersion,mainEntryKey:pkg.mainEntryKey!};
    expect(await bindAssemblyPackageMain(bindInput)).toEqual({bound:true,conflict:false});
    expect(await bindAssemblyPackageMain(bindInput)).toEqual({bound:true,conflict:false});
    expect((await readAssemblyPackage(state.client,"company",pkg.packageId))?.primary_binding_id).toBe(pkg.primaryBindingId);
    const configurations=outcome.result.configurations.map(config=>({name:config.name,references:config.references.status,issues:config.references.issues.length,nativeRows:config.bom.rows.length}));
    const referencesPassed=configurations.length>0&&configurations.every(config=>config.references==="passed");
    const work=(await state.client.queryOne<DrawingWorkRow>("SELECT * FROM drawing_revision_works WHERE id='live-work'"))!;
    const persistence=await state.client.queryOne<{status:string;raw_result_json:string;result_json:string;result_digest:string}>(`SELECT status,raw_result_json,result_json,result_digest FROM drawing_assembly_analysis WHERE package_id=:id AND selection_version=:version`,{id:pkg.packageId,version:pkg.selectionVersion});
    expect(persistence?.result_digest).toBeTruthy();expect(persistence?.raw_result_json).toBeTruthy();expect(persistence?.result_json).toBeTruthy();
    let frozenDownload=false;
    if(referencesPassed) {
      expect((await currentAssemblySubmission(state.client,work))?.archiveSha256).toBe(sourceHash);
      await state.client.execute(`INSERT INTO pdm_work_review_requests(id,company_id,request_kind,entity_type,canonical_entity_id,work_id,branch_id,reviewer_user_id,review_cycle_id,snapshot_payload,snapshot_hash,request_status,row_version) VALUES('live-review','company','drawing_revision','drawing','live-drawing','live-work',NULL,'reviewer','live-cycle','{}','live-review-hash','pending',1)`);
      await state.client.transaction(tx=>freezeAssemblyReview(tx,work,"live-review"));
      const review=(await readAssemblyReviewSnapshot(state.client,"company","live-review"))!.reviewAssignment!;
      await state.client.transaction(tx=>approveAssemblyReview(tx,work,review));
      await state.client.execute(`UPDATE canonical_workbench_states SET work_id=NULL,handling='none' WHERE work_id='live-work';DELETE FROM pdm_work_review_requests WHERE id='live-review';DELETE FROM drawing_revision_works WHERE id='live-work'`);
      const frozen=(await readAssemblyEffectiveSnapshot(state.client,"company","live-revision"))!;
      const download=await assemblyFrozenResponse(state.client,verified,frozen,"download","");expectSameArchive(Buffer.from(await (await download()).arrayBuffer()),source);frozenDownload=true;
    } else await expect(currentAssemblySubmission(state.client,work)).rejects.toMatchObject({status:409});
    const receipt={sourceArchive:path.basename(archivePath),sourceSha256:sourceHash,byteSize:source.length,nativeExecutableSha256:outcome.nativeExecutableSha256,
      nativeStatus:outcome.result.status,configurations,referencesPassed,originalDownloadEqual:true,frozenDownload,browserReceipt,
      realCanonicalRepository:true,mainPath,samePackageBindingReplayStable:true,evidenceLayer:outcome.layer,fullSubmitApproval:"NOT_RUN: isolated fixture does not replace existing 2D/reviewer/human admission acceptance"};
    await fs.writeFile(path.join(evidence,"receipt.json"),JSON.stringify(receipt,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify({liveCadReceipt:receipt,evidenceDirectory:evidence}));
    if(process.env.DEV129_LIVE_REQUIRE_PASSED==="1")expect(referencesPassed,"native reference checks remain unresolved; receipt and draft retained").toBe(true);
  },300000);
  it.skipIf(!process.env.DEV129_SUBMIT_ARCHIVE)("runs canonical UI submit transaction with missing 2D, stale package rejection and immutable review freeze",async()=>{
    const archivePath=path.resolve(process.env.DEV129_SUBMIT_ARCHIVE!);
    const nativePath=path.resolve(process.env.DEV129_SUBMIT_NATIVE_RESULT??"output/qa/dev129-live-worker/a0054-v2-20261119-1342/native-result.json");
    const nativeReceiptPath=path.join(path.dirname(nativePath),"receipt.json");
    const original=await fs.readFile(archivePath),hash=crypto.createHash("sha256").update(original).digest("hex");
    const nativeReceipt=JSON.parse(await fs.readFile(nativeReceiptPath,"utf8")) as {sourceSha256:string;nativeExecutableSha256:string;referencesPassed:boolean};
    expect(hash).toBe(nativeReceipt.sourceSha256);expect(nativeReceipt.referencesPassed).toBe(true);
    const raw=JSON.parse(await fs.readFile(nativePath,"utf8"));
    expect(raw.parserVersion).toBe(process.env.DEV129_SUBMIT_V3==="1"?"solidworks-document-manager.assembly.v3":"solidworks-document-manager.assembly.v2");
    const fixtureModulePath=path.resolve("scripts/lib/dev129-submit-postgres-fixture.mjs");
    const {installDev129SubmitFixture}=await import(/* webpackIgnore: true */ pathToFileURL(fixtureModulePath).href);await installDev129SubmitFixture(state.client);
    state.realWorkRepo=true;
    const priorShared=process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED;process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED="0";
    const evidence=path.resolve(process.env.DEV129_SUBMIT_OUTPUT??path.join("output/qa/dev129-submit",new Date().toISOString().replace(/[:.]/gu,"-")));
    await fs.mkdir(evidence,{recursive:true});
    const actor={id:"test-device:instance",companyId:"company",ownerPrincipalId:"principal"};
    const base="/api/pdm/drawing-revision-works/submit-work",unselectedPaths=new Set<string>();
    const dispatch=async(request:Request)=>{
      const pathname=new URL(request.url).pathname;let routePath:string,params:Record<string,string>;
      if(pathname==="/api/pdm/edit-sessions/drawing/submit-work"){
        const route=await import("../app/api/pdm/edit-sessions/[kind]/[workId]/route");
        const result=await route[request.method as "GET"|"POST"|"DELETE"|"PATCH"](request,{params:Promise.resolve({kind:"drawing",workId:"submit-work"})});
        if(request.method==="POST"&&result.ok){
          const {data}=await result.clone().json();
          expect(data.owned).toBe(true);
          editHeaders=workbenchEditHeaders({token:request.headers.get("x-pdm-edit-token")!,generation:data.generation});
        }
        return result;
      }
      if(pathname.startsWith("/api/pdm/drawing-revision-works/")) {
        const suffix=pathname.slice("/api/pdm/drawing-revision-works/".length).split("/");const workId=suffix.shift()!;
        const tail=suffix[0]==="assembly-packages"?suffix.length===1?"assembly-packages/route":suffix.length===2?"assembly-packages/[id]/route":`assembly-packages/[id]/${suffix[2]}/route`:suffix.length?`${suffix[0]}/route`:"route";
        routePath=`src/app/api/pdm/drawing-revision-works/[workId]/${tail}.ts`;params={workId,id:suffix[1]??""};
      } else if(pathname.startsWith("/api/pdm/review-requests/")) {
        const suffix=pathname.slice("/api/pdm/review-requests/".length).split("/");const requestId=suffix.shift()!;
        const tail=suffix.length===0?"route":suffix.length===1?"assembly-package/route":`assembly-package/${suffix[1]}/route`;
        routePath=`src/app/api/pdm/review-requests/[requestId]/${tail}.ts`;params={requestId};
      } else {
        unselectedPaths.add(pathname);return Response.json({code:"NOT_IN_SELECTED_FIXTURE_SCOPE"},{status:503});
      }
      const handlers=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve(routePath)).href),handler=handlers[request.method];
      return handler?handler(request,{params:Promise.resolve(params)}):new Response(null,{status:405});
    };
    const initialProof=await acquireFixtureEdit("submit-work");
    const workRequest=(method="GET",tail="",body?:BodyInit,headers:Record<string,string>={})=>request(method,"http://localhost"+base+tail,body,headers);
    const upload=async(key:string,activePackageId:string|null)=>{
      const started=await service().start("fixture",workRequest(),"submit-work",{fileName:path.basename(archivePath),byteSize:original.length,activePackageId},key);
      const id=started.data!.packageId;
      for(let offset=0;offset<original.length;offset+=8*1024*1024){const bytes=original.subarray(offset,Math.min(original.length,offset+8*1024*1024));await service().content("fixture",workRequest(),"submit-work",id,`bytes ${offset}-${offset+bytes.length-1}/${original.length}`,bytes);}
      await service().finalize("fixture",workRequest(),"submit-work",id);return id;
    };
    const complete=async(id:string)=>{
      const job=await claimAssemblyAnalysis(actor,raw.parserVersion);expect(job?.packageId).toBe(id);
      await finishAssembly(actor,job!.jobId,{...job!.leaseBasis,archiveSha256:job!.archiveSha256!},raw);
    };
    try {
      const first=await upload("submit-initial",null);await complete(first);
      const initial=await dispatch(workRequest());
      expect(initial.status,JSON.stringify(await initial.clone().json())).toBe(200);
      const {verifyAssemblySubmitBrowser}=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/qc-dev129-assembly-submit-browser.mjs")).href);
      const {extractAssemblyArchiveEntry}=await import("./assembly-archive");const {createAssemblyStorageService}=await import("./assembly-storage");
      const pkg=(await readAssemblyPackage(state.client,"company",first))!;
      const manifest=assemblyJson<import("./assembly-archive").AssemblyArchiveManifest>(pkg.manifest_json,null!);
      const twoD=manifest.entries.find(entry=>entry.relativePath.toLowerCase().endsWith(".slddrw"));if(!twoD)throw new Error("AUTHORIZED_2D_ROLE_FIXTURE_MISSING");
      const object=assemblyJson<import("./assembly-storage").AssemblyStoredObject>(pkg.storage_object_json,null!);
      const twoDBytes=await extractAssemblyArchiveEntry(await createAssemblyStorageService().openObject(object),manifest,twoD.entryKey,10*1024*1024);
      await releaseFixtureEdit("submit-work",verified,initialProof);
      heldEdits.delete("submit-work");
      editHeaders={};
      const receipt=await verifyAssemblySubmitBrowser({dispatch,workId:"submit-work",drawingId:(await initial.json()).data.entityId,outputDirectory:evidence,
        exercise:async({page,origin,calls}:{page:import("playwright").Page;origin:string;calls:{method:string;path:string;status:number}[]})=>{
          const submit=page.getByRole("button",{name:"送審",exact:true});await submit.waitFor({timeout:15000});
          await submit.click();await page.getByText("請補齊本版 2D 與 3D 主檔。",{exact:true}).waitFor();
          expect(calls.filter(call=>call.method==="POST"&&call.path===base+"/submit")).toHaveLength(0);
          const initialData=await (await page.request.get(origin+base)).json();
          const commandHeaders={...editHeaders,"if-match":`"${initialData.data.rowVersion}"`,"idempotency-key":crypto.randomUUID(),"x-pdm-workbench-contract":initialData.meta.contractToken,"content-type":"application/json"};
          const denied=await page.request.post(origin+base+"/submit",{headers:commandHeaders,data:"{}"});expect(denied.status()).toBe(422);expect((await denied.json()).error.code).toBe("DRAWING_2D_REQUIRED");
          expect((await state.client.queryOne<{n:string}>("SELECT count(*) AS n FROM pdm_work_review_requests WHERE work_id='submit-work'"))?.n).toBe("0");
          state.updateAllowed=false;expect((await page.request.get(origin+base+"/assembly-packages")).status()).toBe(200);
          expect((await page.request.post(origin+base+"/assembly-packages",{headers:{"idempotency-key":"denied"},data:{fileName:"denied.zip",byteSize:original.length,activePackageId:first}})).status()).toBe(403);
          state.bytes=false;expect((await page.request.get(origin+base+`/assembly-packages/${first}/download`)).status()).toBe(403);state.bytes=true;state.updateAllowed=true;
          expect((await page.request.get(origin+"/api/pdm/drawing-revision-works/foreign-work/assembly-packages/"+first)).status()).toBe(404);
          await page.getByLabel("加入本版檔案",{exact:true}).setInputFiles({name:twoD.relativePath,mimeType:"application/octet-stream",buffer:twoDBytes});
          await page.getByText(path.basename(twoD.relativePath),{exact:true}).waitFor({timeout:15000});
          expect(await page.locator(".dev079-workspace-file-requirement").count()).toBe(0);
          const supplemented=(await service().get("fixture",workRequest(),"submit-work")).data!;
          expect(supplemented.packageId).not.toBe(first);
          const fresh=await upload("submit-replacement",supplemented.packageId);expect(fresh).not.toBe(first);
          const before=await (await page.request.get(origin+base)).json();
          const stale=await page.request.post(origin+base+"/submit",{headers:{...commandHeaders,"if-match":`"${before.data.rowVersion}"`,"idempotency-key":crypto.randomUUID()},data:"{}"});expect(stale.status()).toBe(409);
          expect((await state.client.queryOne<{n:string}>("SELECT count(*) AS n FROM pdm_work_review_requests WHERE work_id='submit-work'"))?.n).toBe("0");
          await complete(fresh);
          expect((await page.request.delete(origin+"/api/pdm/edit-sessions/drawing/submit-work",{headers:editHeaders})).status()).toBe(200);
          await page.reload();await submit.waitFor({timeout:15000});await page.waitForFunction(()=>!(document.querySelector('button.primary-button') as HTMLButtonElement|null)?.disabled);
          expect(await submit.isEnabled()).toBe(true);await page.screenshot({path:path.join(evidence,"ready-for-submit.png"),fullPage:true});
          const [submitted]=await Promise.all([page.waitForResponse(response=>response.url()===origin+base+"/submit"&&response.request().method()==="POST"),submit.click()]);
          const body=await submitted.json();expect(submitted.status(),JSON.stringify(body)).toBe(200);const requestId=body.data.requestId;expect(requestId).toBeTruthy();
          const review=await state.client.queryOne<{snapshot_payload:string;snapshot_hash:string;work_id:string}>("SELECT snapshot_payload,snapshot_hash,work_id FROM pdm_work_review_requests WHERE id=:id",{id:requestId});
          const {verifyReviewPackageIntegrity}=await import("./pdm-review-package");const envelope=verifyReviewPackageIntegrity(JSON.parse(review!.snapshot_payload),review!.snapshot_hash);expect(envelope.schemaVersion).toBe("pdm-review-package-v2");
          const frozen=(await readAssemblyReviewSnapshot(state.client,"company",requestId))!;expect(frozen.packageId).toBe(fresh);expect(frozen.packageId).not.toBe(first);expect(frozen.archiveSha256).toBe(hash);expect(frozen.reviewSnapshotHash).toBe(review!.snapshot_hash);
          expect((await state.client.queryOne<{handling:string}>("SELECT handling FROM canonical_workbench_states WHERE work_id='submit-work'"))?.handling).toBe("review_owner");
          expect((await page.request.get(origin+`/api/pdm/review-requests/${requestId}/assembly-package`)).status()).toBe(404);
          const reviewSummary=await page.request.get(origin+`/api/pdm/review-requests/${requestId}/assembly-package`,{headers:{"x-fixture-principal":"reviewer"}});expect(reviewSummary.status()).toBe(200);expect((await reviewSummary.json()).data.packageId).toBe(fresh);
          const frozenDownload=await page.request.get(origin+`/api/pdm/review-requests/${requestId}/assembly-package/download`,{headers:{"x-fixture-principal":"reviewer"}});expect(frozenDownload.status()).toBe(200);expectSameArchive(Buffer.from(await frozenDownload.body()),original);
          await fs.writeFile(path.join(evidence,"review-package.json"),JSON.stringify(envelope,null,2)+"\n",{flag:"wx"});await fs.writeFile(path.join(evidence,"assembly-freeze.json"),JSON.stringify(frozen,null,2)+"\n",{flag:"wx"});
          return {missing2dUiGuidedBeforeRequest:true,missing2dApiStatus:denied.status(),replacementBeforeScanStatus:stale.status(),submitStatus:submitted.status(),requestId,previousPackageId:first,submittedPackageId:fresh,packageHash:review!.snapshot_hash,strictV2:true,reviewerFrozenDownloadEqual:true,actualSubmitCalls:calls.filter(call=>call.method==="POST"&&call.path===base+"/submit").length};
        }});
      await fs.writeFile(path.join(evidence,"receipt.json"),JSON.stringify({sourceSha256:hash,reusedNativeExecutableSha256:nativeReceipt.nativeExecutableSha256,...receipt,
        evidenceBoundary:"real canonical workspace, work repository, required-file checks, submit transaction, strict v2 package and sidecar; fixture Principal/role/reviewer providers; 2D sample validates existing role gate only",unselectedPaths:[...unselectedPaths]},null,2)+"\n",{flag:"wx"});
      console.log(JSON.stringify({submitIntegrationReceipt:receipt,evidenceDirectory:evidence}));
    } finally {if(priorShared===undefined)delete process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED;else process.env.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED=priorShared;state.realWorkRepo=false;}
  },120000);
  it.skipIf(!process.env.DEV129_COMPARE_SOURCE)("persists native source quantity comparison across replacement packages and preserves a frozen snapshot",async()=>{
    const source=path.resolve(process.env.DEV129_COMPARE_SOURCE!);
    const evidence=JSON.parse(await fs.readFile(path.join(source,"result.json"),"utf8"));
    expect(evidence.status).toBe("PASS");
    const {installDev129SubmitFixture}=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/lib/dev129-submit-postgres-fixture.mjs")).href);
    await installDev129SubmitFixture(state.client,"compare");state.realWorkRepo=true;
    await state.client.execute(`INSERT INTO part_roots(id,company_id,root_code) VALUES('quantity-root','company','A0033');
      INSERT INTO part_numbers(id,company_id,part_number,record_status,part_root_id) VALUES('quantity-part','company','A0033-P01','Draft','quantity-root');`);
    const actor={id:"test-device:instance",companyId:"company",ownerPrincipalId:"principal"};
    await acquireFixtureEdit("compare-work");
    const workId="compare-work",configuration="預設";
    const req=(method="GET",key="")=>request(method,"http://localhost/api/pdm/drawing-revision-works/compare-work/assembly-packages",undefined,{"idempotency-key":key});
    async function upload(name:string,activePackageId:string|null) {
      const archive=await fs.readFile(path.join(source,name+".zip"));
      if(name!=="unchanged") expect(crypto.createHash("sha256").update(archive).digest("hex")).toBe(evidence[name==="before"?"beforeSha256":"afterSha256"]);
      const raw=JSON.parse(await fs.readFile(path.join(source,name+"-native.json"),"utf8"));
      const response=await service().start("fixture",req(),workId,{fileName:name+".zip",byteSize:archive.length,activePackageId},"quantity-"+name);
      const id=response.data!.packageId;
      await service().content("fixture",req(),workId,id,`bytes 0-${archive.length-1}/${archive.length}`,archive);
      await service().finalize("fixture",req(),workId,id);
      const job=await claimAssemblyAnalysis(actor,raw.parserVersion);expect(job?.packageId).toBe(id);
      await finishAssembly(actor,job!.jobId,{...job!.leaseBasis,archiveSha256:job!.archiveSha256!},raw);
      return id;
    }
    async function read(id:string) {return (await service().bom("fixture",req(),workId,id,configuration)).data;}
    const first=await upload("before",null),initial=await read(first);
    // A0033.SLDPRT has no CAD part or drawing number. The filename only suggests a part.
    const suggestions=initial.rows.filter(row=>row.suggestedPartId==="quantity-part");
    expect(suggestions).toHaveLength(1);
    const suggested=suggestions[0];
    expect(suggested).toMatchObject({partId:null,partNumber:null,disposition:"suggested",suggestedPartNumber:"A0033-P01",
      sourceEvidence:{matchBasis:"exact_manifest_filename",matchedFilename:"A0033"},quantity:"2",cadQuantity:"2"});
    expect(suggested).toHaveProperty("occurrences.length",2);
    const independent=await independentDraft("quantity",first,configuration);
    const {bomId,workId:bomWorkId}=independent;
    const token=crypto.randomUUID();
    const lease=await bomTx(bom=>new WorkbenchEditLease(bom.tx).acquire({companyId:"company",kind:"bom",workId:bomWorkId},verified,token));
    expect(lease.owned).toBe(true);
    const command=(expectedRowVersion:number)=>({expectedRowVersion,idempotencyKey:crypto.randomUUID(),proof:{token,generation:lease.generation}});
    const before=await independent.read();
    const candidates=before.payload.lines.filter(line=>line.name.toUpperCase().includes("A0033") && !line.partId);
    expect(candidates).toHaveLength(1);
    const line=candidates[0];
    expect(line.quantity).toBe("2");
    const lines=before.payload.lines.map(row=>row.id===line.id?{...row,partId:"quantity-part",quantity:"3"}:row);
    await bomTx(bom=>bom.save(bomId,bomWorkId,{lines,noChildrenConfirmed:false},command(1)));
    const target=async()=> (await independent.read()).payload.lines.find(row=>row.id===line.id);
    const unchanged=await upload("unchanged",first);
    expect(await target()).toMatchObject({quantity:"3",partId:"quantity-part"});
    expect((await bomTx((_,cad)=>cad.preview(bomId,bomWorkId))).differences).toEqual([]);
    const changed=await upload("after",unchanged);
    const next=await bomTx((_,cad)=>cad.preview(bomId,bomWorkId));
    expect(next.differences.find(diff=>diff.key===line.sourceKey)).toMatchObject({line:{quantity:"3"},after:{quantity:"4"}});
    expect(await target()).toMatchObject({quantity:"3"});
    const work=(await new (await import("./repositories/drawing-revision-work-async-repository")).DrawingRevisionWorkAsyncRepository(state.client).readWork(state.client,"company",workId))!;
    await state.client.execute(`INSERT INTO pdm_work_review_requests(id,company_id,request_kind,entity_type,canonical_entity_id,work_id,branch_id,reviewer_user_id,review_cycle_id,snapshot_payload,snapshot_hash,request_status,row_version)
      VALUES('quantity-review','company','drawing_revision','drawing','compare-drawing','compare-work',NULL,'reviewer','quantity-cycle','{}','quantity-hash','pending',1)`);
    await state.client.transaction(tx=>freezeAssemblyReview(tx,work,"quantity-review"));
    await bomTx((_,cad)=>cad.apply(bomId,bomWorkId,{sourceToken:next.sourceToken,resolutions:[{key:line.sourceKey!,decision:"adopt"}]},command(next.rowVersion)));
    expect(await target()).toMatchObject({quantity:"4"});
    await bomTx((_,cad)=>cad.restoreQuantity(bomId,bomWorkId,line.sourceKey!,command(next.rowVersion+1)));
    expect(await target()).toMatchObject({quantity:"3"});
    const frozen=(await readAssemblyReviewSnapshot(state.client,"company","quantity-review"))!;
    expect(frozen).not.toHaveProperty("bom");
    const rawRows=frozen.result.configurations.find(c=>c.name===configuration)!.bom.rows;
    expect(rawRows.some(row=>row.partId==="quantity-part")).toBe(false);
    const frozenRows=rawRows.filter(row=>row.reference?.toUpperCase().includes("A0033"));
    expect(frozenRows.reduce((sum,row)=>sum+Number(row.quantity),0)).toBe(4);
    await state.client.execute("UPDATE canonical_workbench_states SET handling='review_owner' WHERE work_id=:workId",{workId});
    expect((await service().get("fixture",req(),workId,changed)).data?.editable).toBe(false);
  },45000);
  it.skipIf(!process.env.DEV129_CREATE_SOURCE)("completes the BOM Part creation round trip through the actual form, numbering transaction and draft routes",async()=>{
    const source=path.resolve(process.env.DEV129_CREATE_SOURCE!);
    const {installDev129SubmitFixture,installDev129NumberingCreateFixture}=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/lib/dev129-submit-postgres-fixture.mjs")).href);
    await installDev129SubmitFixture(state.client,"create");await installDev129NumberingCreateFixture(state.client);
    state.realWorkRepo=true;state.numberingFixture=true;
    const archive=await fs.readFile(path.join(source,"before.zip")),raw=JSON.parse(await fs.readFile(path.join(source,"before-native.json"),"utf8"));
    await acquireFixtureEdit("create-work");
    const started=await service().start("fixture",request(),"create-work",{fileName:"before.zip",byteSize:archive.length,activePackageId:null},"create-round-trip");
    const packageId=started.data!.packageId;
    await service().content("fixture",request(),"create-work",packageId,`bytes 0-${archive.length-1}/${archive.length}`,archive);
    await service().finalize("fixture",request(),"create-work",packageId);
    const actor={id:"test-device:instance",companyId:"company",ownerPrincipalId:"principal"},job=(await claimAssemblyAnalysis(actor,raw.parserVersion))!;
    await finishAssembly(actor,job.jobId,{...job.leaseBasis,archiveSha256:job.archiveSha256!},raw);
    const configuration="預設",draft=await independentDraft("create",packageId,configuration);
    const node=(await draft.read()).payload.lines.find(row=>!row.partId)!.id;
    const evidence=path.resolve(process.env.DEV129_CREATE_OUTPUT??"output/qa/dev129-bom-create-"+Date.now());
    const dispatch=async(req:Request)=>{
      const url=new URL(req.url);
      if(url.pathname==="/api/auth/me")return Response.json({session:{principalId:"principal",companyId:"company"},user:{id:"user"}});
      if(url.pathname==="/api/numbering/series-codes")return Response.json({seriesCodeOptions:[]});
      const files:Record<string,string>={"/api/numbering/records":"src/app/api/numbering/records/route.ts","/api/numbering/records/preview":"src/app/api/numbering/records/preview/route.ts"};
      if(url.pathname==="/api/numbering/search"){
        const results=await state.client.query('SELECT id AS "entityId",part_number AS "displayCode",part_name AS "displayName" FROM part_numbers WHERE company_id=:company AND part_number=:number',{company:'company',number:url.searchParams.get("query")});
        return Response.json({results});
      }
      if(!files[url.pathname])return dispatchIndependent(req,draft);
      const route=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve(files[url.pathname])).href);
      return route[req.method](req,{params:Promise.resolve({workId:"create-work",id:packageId})});
    };
    try {
      const {verifyAssemblySubmitBrowser}=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/qc-dev129-assembly-submit-browser.mjs")).href);
      const receipt=await verifyAssemblySubmitBrowser({dispatch,workId:"create-work",createContext:{bomId:draft.bomId,kind:"work",id:draft.workId},outputDirectory:evidence,
        exercise:async({page,origin}:{page:import("playwright").Page;origin:string})=>{
          page.setDefaultTimeout(6500);
          const row=page.locator('[data-bom-key="'+node+'"] > div > [data-select]');
          await row.click();
          const [form]=await Promise.all([page.waitForEvent("popup"),page.getByRole("link",{name:/建新料件及編號/}).click()]);
          form.setDefaultTimeout(6500);
          await form.getByLabel("料件類型",{exact:true}).selectOption("purchased");
          await form.getByLabel("主要名詞",{exact:true}).fill("DEV129 回程零件");
          await form.getByRole("button",{name:"套用此品名",exact:true}).click();
          const creation=form.waitForResponse(response=>response.url()===origin+"/api/numbering/records"&&response.request().method()==="POST");
          await form.getByRole("button",{name:"建立",exact:true}).click();
          const createdResponse=await creation,body=await createdResponse.json();expect(createdResponse.status(),JSON.stringify(body)).toBe(201);
          const part=body.partNumber;expect(part.id).toBeTruthy();
          await form.close();
          expect(await row.getAttribute("aria-pressed")).toBe("true");
          expect((await draft.read()).payload.lines.find(item=>item.id===node)?.partId).toBeNull();
          await page.getByLabel("查找料號",{exact:true}).fill(part.partNumber);
          await page.getByRole("button",{name:new RegExp("^"+part.partNumber)}).click();
          const saved=page.waitForResponse(response=>response.request().method()==="PATCH"&&new URL(response.url()).pathname.endsWith("/works/"+draft.workId));
          await page.getByRole("button",{name:"儲存",exact:true}).click();
          expect((await saved).status()).toBe(200);
          await page.reload();await row.getByText(part.partNumber,{exact:true}).waitFor();
          const current=(await draft.read()).payload;
          expect(current.source?.configuration).toBe(configuration);
          expect(current.lines.find(item=>item.id===node)?.partId).toBe(part.id);
          const key=createdResponse.request().headers()["idempotency-key"];expect(key).toBeTruthy();
          const repeated=await page.request.post(origin+"/api/numbering/records",{headers:{"content-type":"application/json","idempotency-key":key},data:createdResponse.request().postData()!});
          expect(repeated.status()).toBe(201);expect((await repeated.json()).partNumber.id).toBe(part.id);
          expect((await state.client.queryOne<{n:string}>("SELECT count(*) AS n FROM part_numbers WHERE id=:id",{id:part.id}))?.n).toBe("1");
          expect((await state.client.queryOne<{n:string}>("SELECT count(*) AS n FROM platform_outbox_events WHERE aggregate_id=:id",{id:body.root.id}))?.n).toBe("1");
          await page.screenshot({path:path.join(evidence,"created-part-linked.png"),fullPage:true});
          return {configuration,node,partId:part.id,partNumber:part.partNumber,realNumberAllocation:true,realCommandReceipt:true,outboxRows:1,reloadRetained:true};
        }});
      await fs.writeFile(path.join(evidence,"receipt.json"),JSON.stringify({...receipt,scope:"actual form and numbering route, serializable numbering repository/receipt/outbox, BOM routes; fixture Principal admission"},null,2)+"\n",{flag:"wx"});
    } finally {state.numberingFixture=false;state.realWorkRepo=false;}
  },60000);
  it.skipIf(!process.env.DEV129_HIERARCHY_SOURCE)("keeps multi-parent BOM editing isolated across configurations and locates every missing-reference parent",async()=>{
    const source=path.resolve(process.env.DEV129_HIERARCHY_SOURCE!);
    const {installDev129SubmitFixture}=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/lib/dev129-submit-postgres-fixture.mjs")).href);
    await installDev129SubmitFixture(state.client,"hierarchy");state.realWorkRepo=true;
    const archive=await fs.readFile(path.join(source,"ujoint-learn-workspace.zip"));
    await state.client.execute(`INSERT INTO part_numbers(id,company_id,part_number,record_status) VALUES('shared-bolt','company','A9000-P01','Draft')`);
    await acquireFixtureEdit("hierarchy-work");
    const workId="hierarchy-work",started=await service().start("fixture",request(),workId,{fileName:"hierarchy.zip",byteSize:archive.length,activePackageId:null},"hierarchy-source");
    const packageId=started.data!.packageId;
    await service().content("fixture",request(),workId,packageId,`bytes 0-${archive.length-1}/${archive.length}`,archive);await service().finalize("fixture",request(),workId,packageId);
    const pkg=(await readAssemblyPackage(state.client,"company",packageId))!;
    const manifest=assemblyJson<import("./assembly-archive").AssemblyArchiveManifest>(pkg.manifest_json,null!);
    const main=manifest.entries.find(entry=>entry.relativePath.toLowerCase()==="ujoint.sldasm")!,sub=manifest.entries.find(entry=>entry.relativePath.toLowerCase()==="crank sub.sldasm")!;
    const bolt=manifest.entries.find(entry=>entry.relativePath.toLowerCase().endsWith(".sldprt"))!;
    const makeConfig=(name:string,left:string,right:string,missing=false)=>({name,references:missing?{status:"blocked",issues:[{code:"assembly_reference_missing",parentKey:sub.entryKey,reference:"MissingBolt.SLDPRT"}]}:{status:"passed",issues:[]},bom:{rows:[
      {occurrenceKey:main.entryKey+"/L",parentKey:main.entryKey,entryKey:sub.entryKey,configuration:"Default",componentName:"左子組立",reference:sub.relativePath,quantity:"1",unit:"EA",disposition:"material"},
      {occurrenceKey:main.entryKey+"/R",parentKey:main.entryKey,entryKey:sub.entryKey,configuration:"Default",componentName:"右子組立",reference:sub.relativePath,quantity:"1",unit:"EA",disposition:"material"},
      {occurrenceKey:main.entryKey+"/L/1",parentKey:main.entryKey+"/L",entryKey:bolt.entryKey,configuration:"Default",reference:bolt.relativePath,cadPartNumber:"A9000-P01",quantity:left,unit:"EA",disposition:"material"},
      {occurrenceKey:main.entryKey+"/R/1",parentKey:main.entryKey+"/R",entryKey:bolt.entryKey,configuration:"Default",reference:bolt.relativePath,cadPartNumber:"A9000-P01",quantity:right,unit:"EA",disposition:"material"},
    ]}});
    const raw={version:1,parserVersion:"solidworks-document-manager.assembly.v2",status:"needs_input",mainEntryKey:main.entryKey,mainCandidates:[main.entryKey],configurationNames:["標準","維修"],configurations:[makeConfig("標準","1","2"),makeConfig("維修","4","6",true)]};
    const actor={id:"test-device:instance",companyId:"company",ownerPrincipalId:"principal"},job=(await claimAssemblyAnalysis(actor,raw.parserVersion))!;
    expect(job.packageId).toBe(packageId);
    await finishAssembly(actor,job.jobId,{...job.leaseBasis,archiveSha256:job.archiveSha256!},raw);
    // Only this hand-authored example models one bolt per EA. The v2 result has
    // no file tree. Replay the same synthetic counts as individual v3 instances
    // when the operator requests a reparse, keeping file issues out of BOM issues.
    async function completeFileTreeReparse() {
      const parserVersion="solidworks-document-manager.assembly.v3";
      const next=await claimAssemblyAnalysis(actor,parserVersion);
      expect(next).toMatchObject({packageId,archiveSha256:job.archiveSha256,deliveryConfigurations:raw.configurationNames});
      const configurations=raw.configurations.map(config=>{
        const rows=config.bom.rows.flatMap(row=>row.entryKey!==bolt.entryKey ? [row] :
          Array.from({length:Number(row.quantity)},(_,i)=>({...row,quantity:"1",occurrenceKey:row.parentKey+"/"+(i+1)})));
        return {...config,structure:{rows,externalReferences:[]},bom:{rows,issues:[]}};
      });
      await finishAssembly(actor,next!.jobId,{...next!.leaseBasis,archiveSha256:next!.archiveSha256!},{...raw,parserVersion,configurations});
    }
    const base=`/api/pdm/drawing-revision-works/${workId}/assembly-packages/${packageId}`;
    const read=async(configuration:string)=>(await service().bom("fixture",request(),workId,packageId,configuration)).data;
    const standard=await read("標準"),maintenance=await read("維修");
    const find=(draft:typeof standard,name:string)=>{const parent=draft.rows.find(row=>row.componentName===name)!;return {parent,child:draft.rows.find(row=>row.parentKey===parent.rowKey)!};};
    expect(find(standard,"左子組立").child.quantity).toBe("1");
    const draft=await independentDraft("hierarchy",packageId,"標準");
    const children=async()=>{
      const {lines}= (await draft.read()).payload;
      const child=(name:string)=>{const parent=lines.find(row=>row.name===name)!;return lines.find(row=>row.parentId===parent.id)!;};
      return [child("左子組立"),child("右子組立")];
    };
    const [left,right]=await children();
    expect(left.id).not.toBe(right.id);
    const dispatch=async(req:Request)=>{
      const pathname=new URL(req.url).pathname;
      if(pathname!==base && pathname!==base+"/bom")return dispatchIndependent(req,draft);
      const route=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("src/app/api/pdm/drawing-revision-works/[workId]/assembly-packages/[id]/"+(pathname.endsWith("/bom")?"bom/route.ts":"route.ts"))).href);
      for(const [key,value] of Object.entries(editHeaders)) req.headers.set(key,value);
      return route[req.method](req,{params:Promise.resolve({workId,id:packageId})});
    };
    const evidence=path.resolve(process.env.DEV129_HIERARCHY_OUTPUT??"output/qa/dev129-bom-hierarchy-"+Date.now());
    try {
      const {verifyAssemblySubmitBrowser}=await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/qc-dev129-assembly-submit-browser.mjs")).href);
      const receipt=await verifyAssemblySubmitBrowser({dispatch,workId,createContext:{bomId:draft.bomId,kind:"work",id:draft.workId},outputDirectory:evidence,
        exercise:async({page}:{page:import("playwright").Page})=>{
          page.setDefaultTimeout(7000);
          const workspace=page.url(),component=page.locator('[data-bom-key="'+left.id+'"] > div > [data-select]');
          const quantity=page.getByRole("textbox",{name:"用量",exact:true});
          const workPath="/api/pdm/boms/"+draft.bomId+"/works/"+draft.workId;
          const save=async(value:string)=>{
            await quantity.fill(value);
            const response=page.waitForResponse(res=>res.request().method()==="PATCH"&&new URL(res.url()).pathname===workPath);
            await page.getByRole("button",{name:"儲存",exact:true}).click();
            return response;
          };
          await component.click();
          expect((await save("3")).status()).toBe(200);
          expect((await children()).map(row=>row.quantity)).toEqual(["3","2"]);
          const files=new URL(workspace);
          files.searchParams.set("files",base+"/bom");files.searchParams.set("main",main.entryKey);files.searchParams.set("packageId",packageId);
          await page.goto(files.href);
          const [reparse]=await Promise.all([
            page.waitForResponse(response=>response.request().method()==="PATCH" && new URL(response.url()).pathname===base),
            page.getByRole("button",{name:"重新分析組立結構",exact:true}).click()
          ]);
          expect(reparse.status()).toBe(200);
          await completeFileTreeReparse();
          await page.reload();
          const missing=page.getByRole("region",{name:"參照待處理"});await missing.getByText("MissingBolt.SLDPRT",{exact:false}).waitFor();
          const missingParentChoices=await missing.getByRole("button").count();
          expect(missingParentChoices).toBe(2);
          await missing.getByRole("button",{name:"父件 左子組立",exact:true}).waitFor();
          await missing.getByRole("button",{name:"父件 右子組立",exact:true}).click();
          const maintenanceRight=find(maintenance,"右子組立");
          const selectedParent=page.locator(`[data-bom-key="${maintenanceRight.parent.occurrenceKey}"] > div > [data-select]`);
          expect(await selectedParent.getAttribute("aria-pressed")).toBe("true");
          await page.getByRole("button",{name:"階層表",exact:true}).click();
          expect(await selectedParent.getAttribute("aria-pressed")).toBe("true");
          const repairedTree=await read("維修");
          const maintenanceLeftQty=find(repairedTree,"左子組立").child.quantity,maintenanceRightQty=find(repairedTree,"右子組立").child.quantity;
          expect(maintenanceLeftQty).toBe("4");expect(maintenanceRightQty).toBe("6");
          await page.getByRole("combobox",{name:"目前編輯的 SOLIDWORKS 組態"}).selectOption("標準");
          await page.getByRole("button",{name:/^開啟用料 BOM/}).click();
          const entry=page.getByRole("region",{name:"組立來源的獨立 BOM"});
          await entry.getByRole("button",{name:/^開啟 BOM 草稿/}).click();
          await component.click();
          expect(await quantity.inputValue()).toBe("3");
          // Send a stale version with the editor's own valid lease, never bypassing a competing editor.
          await page.route("**"+workPath,route=>route.continue({headers:{...route.request().headers(),"if-match":"1"}}),{times:1});
          expect((await save("5")).status()).toBe(409);
          await page.getByText(/已儲存內容有變更/).first().waitFor();
          expect(await quantity.inputValue()).toBe("5");
          expect((await children())[0].quantity).toBe("3");
          expect((await save("4")).status()).toBe(200);
          expect((await save("3")).status()).toBe(200);
          const release=page.waitForResponse(response=>response.request().method()==="DELETE" && response.url().endsWith("/edit-sessions/bom/"+draft.workId));
          await page.getByRole("button",{name:"返回組立圖",exact:true}).click();
          expect((await release).status()).toBe(200);
          await page.getByRole("button",{name:/^開啟用料 BOM/}).waitFor();
          expect(await page.getByRole("combobox",{name:"目前編輯的 SOLIDWORKS 組態"}).inputValue()).toBe("標準");
          const summary=(await service().get("fixture",request(),workId,packageId)).data!;
          const cached=(await service().select("fixture",request("PATCH","http://localhost"+base,undefined,{"idempotency-key":"cached-standard"}),workId,packageId,
            {selectionVersion:summary.selectionVersion,deliveryConfigurations:["標準"]},"cached-standard")).data!;
          expect(cached.status).toBe("complete");expect(cached.selectionVersion).toBe(summary.selectionVersion+1);
          expect((await children())[0].quantity).toBe("3");
          state.updateAllowed=false;
          await page.goto(workspace);await component.click();
          expect(await quantity.isDisabled()).toBe(true);
          const current=await draft.read();
          const denied=await page.request.patch(new URL(workPath,page.url()).href,{headers:{"idempotency-key":"readonly-attempt","if-match":String(current.row_version)},data:{lines:current.payload.lines,noChildrenConfirmed:false}});
          expect(denied.status()).toBe(403);
          const [lastLeft,lastRight]=await children();
          expect(lastLeft).toMatchObject({partId:"shared-bolt",quantity:"3"});
          expect(lastRight).toMatchObject({partId:"shared-bolt",quantity:"2"});
          await page.screenshot({path:path.join(evidence,"multi-parent-editing.png"),fullPage:true});
          return {samePartId:lastLeft.partId,standardLeft:lastLeft.quantity,standardRight:lastRight.quantity,
            maintenanceLeft:maintenanceLeftQty,maintenanceRight:maintenanceRightQty,missingParentChoices,selectionRetainedOnTable:true,
            conflictPreservesInput:true,cacheHitRetainsManualQuantity:true,readOnlyUi:true,readOnlyPatchStatus:denied.status()};
        }});
      await fs.writeFile(path.join(evidence,"receipt.json"),JSON.stringify({...receipt,scope:"synthetic v2 BOM and v3 file-tree reparse over the same archive manifest; job completion, PostgreSQL projection and BOM UI GET/PATCH; fixture Principal admission; no native geometry claim"},null,2)+"\n",{flag:"wx"});
    } finally {state.realWorkRepo=false;}
  },60000);
  it("adopts an authorized saved research draft into immutable package bytes and rejects stale or denied references", async () => {
    const { installDev129SubmitFixture } = await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/lib/dev129-submit-postgres-fixture.mjs")).href);
    await installDev129SubmitFixture(state.client, "reference");
    await installDev129SubmitFixture(state.client, "child");
    await state.client.execute("ALTER TABLE drawings ADD COLUMN IF NOT EXISTS lifecycle_state text DEFAULT 'building'");
    await state.client.execute(`ALTER TABLE part_roots ADD COLUMN IF NOT EXISTS record_status text DEFAULT 'Draft';
      CREATE TABLE shared_cad_model_versions(id text PRIMARY KEY,company_id text,owner_scope text,owner_id text,
        part_root_id text,part_number_id text,source_file_asset_id text,content_hash text,model_revision text,status text)`);
    state.realWorkRepo = true;
    try {
      const base = "/api/pdm/drawing-revision-works/reference-work/assembly-packages";
      const req = (method = "GET", suffix = "", body?: unknown, key = "") => request(method, "http://localhost" + base + suffix,
        body === undefined ? undefined : JSON.stringify(body), { "content-type": "application/json", "Idempotency-Key": key });
      const nativeInput = process.env.DEV129_REFERENCE_NATIVE_INPUT;
      const nativeReceipt = nativeInput ? JSON.parse(await fs.readFile(path.join(nativeInput, "receipt.json"), "utf8")) : null;
      const configuration = nativeReceipt?.configuration ?? "Default";
      const original = nativeInput ? await fs.readFile(path.join(nativeInput, "missing.zip")) : zip("reference main");
      await acquireFixtureEdit("reference-work");
      const started = await service().start("fixture", req(), "reference-work", { fileName: "reference.zip", byteSize: original.length }, "reference-original");
      const id = started.data!.packageId;
      await service().content("fixture", req(), "reference-work", id, `bytes 0-${original.length - 1}/${original.length}`, original);
      await service().finalize("fixture", req(), "reference-work", id);
      const pkg = (await readAssemblyPackage(state.client, "company", id))!;
      const manifest = assemblyJson<ReferenceManifest>(pkg.manifest_json, null!);
      const fixtureRaw = { occurrenceKey: "missing-child", parentKey: pkg.main_entry_key, entryKey: null, reference: "Child.SLDPRT", configuration: "Default", quantity: "1", unit: "EA", disposition: "material" };
      const fixtureResult = { version: 1, parserVersion: "solidworks-document-manager.assembly.v3", status: "blocked", mainEntryKey: pkg.main_entry_key,
        mainCandidates: [pkg.main_entry_key], configurationNames: ["Default"], configurations: [{ name: "Default",
          references: { status: "blocked", issues: [{ parentKey: pkg.main_entry_key, reference: fixtureRaw.reference, code: "assembly_reference_missing" }] },
          structure: { rows: [fixtureRaw], externalReferences: [] }, bom: { rows: [{ ...fixtureRaw, rowKey: fixtureRaw.occurrenceKey }] } }] };
      const dispatchNative = async (incoming: Request) => {
        const pathname = new URL(incoming.url).pathname;
        let routePath: string, values: Record<string, string>;
        if (pathname.startsWith("/api/assembly-analysis-jobs/")) {
          const suffix = pathname.slice("/api/assembly-analysis-jobs/".length).split("/");
          routePath = suffix[0] === "claim" ? "src/app/api/assembly-analysis-jobs/claim/route.ts" : `src/app/api/assembly-analysis-jobs/[jobId]/${suffix[1]}/route.ts`; values = { jobId: suffix[0] };
        } else if (pathname.startsWith("/api/windows-service/jobs/assembly_analysis/")) {
          routePath = "src/app/api/windows-service/jobs/[kind]/[jobId]/route.ts"; values = { kind: "assembly_analysis", jobId: pathname.split("/").at(-1)! };
        } else return new Response(null, { status: 404 });
        const handlers = await import(/* webpackIgnore: true */ pathToFileURL(path.resolve(routePath)).href);
        return handlers[incoming.method](incoming, { params: Promise.resolve(values) });
      };
      let runNative: ((archivePath: string, label: string) => Promise<unknown>) | null = null;
      const evidence = path.resolve(process.env.DEV129_REFERENCE_OUTPUT ?? "output/qa/dev129-reference-" + Date.now());
      await fs.mkdir(evidence, { recursive: true });
      if (nativeInput) {
        const tools = path.join(process.env.PDM_DATA_DIR!, "reference-native-tools"); await fs.mkdir(tools, { recursive: true });
        const reader = path.join(tools, "AipdmAssemblyAnalyzer.exe");
        execFileSync("C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe", ["/nologo", "/platform:x64", "/target:exe", "/out:" + reader,
          "/reference:System.dll", "/reference:System.Core.dll", "/reference:System.Security.dll", "/reference:System.Web.Extensions.dll",
          path.resolve("windows-service/tools/SolidWorksDocumentManagerRuntime.cs"), path.resolve("windows-service/tools/AipdmAssemblyAnalyzer.cs")], { windowsHide: true, stdio: "pipe" });
        const { verifyAssemblyLiveWorker } = await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/qc-dev129-assembly-live-worker.mjs")).href);
        const keyReader = await import(/* webpackIgnore: true */ pathToFileURL(path.resolve(".tmp/dev131-pilot/local-fixture-key.mjs")).href);
        const actor = { id: "test-device:instance", companyId: "company", ownerPrincipalId: "principal" };
        runNative = (archivePath, label) => verifyAssemblyLiveWorker({ archivePath, extractorPath: reader, dispatch: dispatchNative,
          workerId: actor.id, readDocumentManagerKey: keyReader.readAuthorizedDocumentManagerKey,
          onDeviceCredential: (token: string, workerId: string) => { state.deviceToken = token; state.workerId = workerId; },
          validateKeyLease: async (incoming: Request, jobId: string) => verifyAssemblyLease(actor, jobId, readAssemblyLease(incoming)), outputDirectory: path.join(evidence, label) });
        await runNative(path.join(nativeInput, "missing.zip"), "missing-worker");
      } else {
        await state.client.execute("UPDATE drawing_assembly_packages SET configurations_json='[\"Default\"]' WHERE id=:id", { id });
        await state.client.execute("UPDATE drawing_assembly_analysis SET status='blocked',result_json=:result,raw_result_json=:result WHERE package_id=:id", { id, result: JSON.stringify(fixtureResult) });
      }
      let current = (await service().bom("fixture", req(), "reference-work", id, configuration)).data;
      let correctedEntry: string | null = null;
      if (nativeInput) {
        await state.client.execute("INSERT INTO part_numbers(id,company_id,part_number,record_status) VALUES('reference-mother','company','REF-P01','Draft')");
        // A pre-cutover override is fixture data. The retired PATCH must never create new decisions.
        const editableRow = current.rows.find(row => row.entryKey && row.quantity !== null && row.disposition !== "excluded");
        expect(editableRow).toBeTruthy(); correctedEntry = editableRow!.entryKey;
        await state.client.execute("UPDATE drawing_assembly_analysis SET overrides_json=:edits WHERE package_id=:id",{
          id,edits:JSON.stringify({[configuration]:{$mother:{partId:"reference-mother",partNumber:"REF-P01"},[editableRow!.rowKey]:{quantity:"7"}}})
        });
        current = (await service().bom("fixture", req(), "reference-work", id, configuration)).data;
        expect(current.parentPart?.partId).toBe("reference-mother");
        expect(current.rows.find(row=>row.entryKey===correctedEntry)?.quantity).toBe("7");
      }
      const raw = current.structure!.rows.find(row => !row.entryKey && /\.sldprt$/iu.test(String(row.reference??"")))!;
      expect(raw).toBeTruthy();
      const fileName = String(raw.reference).split(/[\\/]/u).at(-1)!;
      const targetPath = nativeReceipt?.missingReference ?? "Assembly/Child.SLDPRT";
      const sourceBytes = nativeInput ? await fs.readFile(path.join(nativeInput, "source-entry.bin")) : Buffer.from("saved draft child A");
      const source = await createFileStorageService().putObject({ key: "reference-child-A.sldprt", bytes: sourceBytes });
      for (const sql of [`INSERT INTO file_assets(id,storage_provider,original_path,storage_key,file_name,file_ext,file_size,content_hash,linked_entity_type,linked_entity_id,document_category)
        VALUES('reference-child-A','local_repository',:filePath,:storageKey,:fileName,'sldprt',:size,:hash,'drawing_revision','child-revision','cad_3d')`,
        `INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role,is_primary,sort_order)
        VALUES('reference-child-binding','company','child-revision','reference-child-A','cad_3d',1,0)`,
        `INSERT INTO drawing_revision_work_files VALUES('child-work','reference-child-binding',0,:hash)`]) await state.client.execute(sql,
        { filePath: source.localPath, storageKey: source.key, size: sourceBytes.length, hash: source.sha256, fileName });
      // A same-name foreign binding must not appear or be accepted, even when
      // its immutable bytes happen to be deduplicated with our own file.
      await state.client.execute(`INSERT INTO drawings(id,company_id,drawing_number) VALUES('reference-foreign-drawing','other','FOREIGN-M01');
        INSERT INTO drawing_revisions(id,company_id,drawing_id,revision) VALUES('reference-foreign-revision','other','reference-foreign-drawing','0.1');
        INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role)
        VALUES('reference-foreign-binding','other','reference-foreign-revision','reference-child-A','cad_3d')`);
      const params = { params: Promise.resolve({ workId: "reference-work", id }) };
      const lookup = { action: "reference-candidates", selectionVersion: String(current.selectionVersion), configuration, rowKey: raw.occurrenceKey, query: fileName };
      const find = () => packageGET(req("GET", "/" + id + "?" + new URLSearchParams(lookup)), params);
      const response = await find(); expect(response.status).toBe(200);
      const candidates = (await response.json()).data;
      await state.client.execute(`INSERT INTO part_numbers(id,company_id,part_number,record_status,part_root_id)
        VALUES ('cad-owner','company','CAD-P01','Draft','child-root'),('foreign-cad','other','CAD-P02','Draft','child-root');
        INSERT INTO file_assets(id,file_name,file_size,content_hash,linked_entity_type,linked_entity_id,document_category)
        VALUES ('cad-part','A0033.SLDPRT',274042,repeat('a',64),'part_number','cad-owner','other'),
               ('cad-pdf','A0033.SLDPRT.pdf',8,repeat('a',64),'part_number','cad-owner','other'),
               ('cad-blank','A0033.SLDPRT',8,NULL,'part_number','cad-owner','other'),
               ('cad-foreign','CAD.SLDPRT',8,repeat('a',64),'part_number','foreign-cad','cad_3d'),
               ('cad-root','CAD.SLDPRT',8,repeat('b',64),'part_root','child-root','cad_3d');
        INSERT INTO shared_cad_model_versions VALUES
          ('cad-model','company','part_root','child-root','child-root',NULL,'cad-root',repeat('b',64),'R2','Released'),
          ('cad-stale','company','part_root','child-root','child-root',NULL,'cad-root',repeat('c',64),'R3','Released'),
          ('cad-obsolete','company','part_root','child-root','child-root',NULL,'cad-root',repeat('b',64),'R1','Obsolete')`);
      const searchCad = async () => {
        const result = await packageGET(req("GET", "/" + id + "?" + new URLSearchParams({...lookup, query:"SLDPRT"})), params);
        expect(result.status).toBe(200);
        return (await result.json()).data.filter((row: {assetId:string}) => row.assetId.startsWith("cad-"));
      };
      const cad = await searchCad();
      expect(cad).toHaveLength(2);
      expect(cad).toEqual(expect.arrayContaining([
        expect.objectContaining({sourceKind:"part_attachment",bindingId:"part:cad-part",drawingNumber:"CAD-P01",fileName:"A0033.SLDPRT",byteSize:274042,revision:"料號附件"}),
        expect.objectContaining({sourceKind:"shared_model",bindingId:"model:cad-model",revision:"共用模型 R2"})
      ]));
      await state.client.execute("UPDATE file_assets SET deleted_at=CURRENT_TIMESTAMP WHERE id IN ('cad-root','cad-part')");
      expect(await searchCad()).toEqual([]);
      expect(candidates).toHaveLength(1); expect(candidates[0]).toMatchObject({ assetId: "reference-child-A", revision: "0.1", lifecycleState: "preparing" });
      expect(candidates[0]).not.toHaveProperty("storage_key");
      await state.client.execute(`INSERT INTO drawing_revisions(id,company_id,drawing_id,revision)
        SELECT 'reference-page-'||i,'company','child-drawing','0.'||(9000+i) FROM generate_series(1,42) AS i;
        INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role)
        SELECT 'reference-page-binding-'||i,'company','reference-page-'||i,'reference-child-A','cad_3d' FROM generate_series(1,42) AS i`);
      const pageOne = await (await find()).json();
      expect(pageOne.data).toHaveLength(40); expect(pageOne.nextCursor).toBeTruthy();
      const pageTwo = await (await packageGET(req("GET", "/" + id + "?" + new URLSearchParams({ ...lookup, cursor: pageOne.nextCursor })), params)).json();
      expect(new Set([...pageOne.data, ...pageTwo.data].map(value => value.bindingId)).size).toBe(43);
      expect(pageTwo.nextCursor).toBeNull();
      await state.client.execute("DELETE FROM drawing_revision_files WHERE id LIKE 'reference-page-binding-%'; DELETE FROM drawing_revisions WHERE id LIKE 'reference-page-%'");
      state.bytes = false; expect((await find()).status).toBe(403); state.bytes = true;
      const proposal = { action: "adopt-reference", selectionVersion: current.selectionVersion, draftVersion: current.draftVersion, configuration, rowKey: raw.occurrenceKey,
        bindingId: candidates[0].bindingId, assetId: candidates[0].assetId, contentHash: candidates[0].contentHash };
      let adoptionKey = "reference-adopt";
      const adopt = (body = proposal, key = adoptionKey) => packagePATCH(req("PATCH", "/" + id, body, key), params);
      expect((await adopt({ ...proposal, selectionVersion: current.selectionVersion + 1 }, "reference-stale")).status).toBe(409);
      expect((await adopt({ ...proposal, draftVersion: current.draftVersion + 1 }, "reference-stale-edit")).status).toBe(409);
      expect((await adopt({ ...proposal, contentHash: "0".repeat(64) }, "reference-changed")).status).toBe(409);
      expect((await adopt({ ...proposal, bindingId: "reference-foreign-binding" }, "reference-foreign")).status).toBe(409);
      await state.client.execute("UPDATE drawing_revision_files SET removed_at=CURRENT_TIMESTAMP WHERE id='reference-child-binding'");
      expect((await adopt(proposal, "reference-unavailable")).status).toBe(409);
      await state.client.execute("UPDATE drawing_revision_files SET removed_at=NULL WHERE id='reference-child-binding'");
      state.updateAllowed = false; expect((await adopt()).status).toBe(403); state.updateAllowed = true;
      let nextId = "";
      const dispatch = async (incoming: Request) => {
        const suffix = new URL(incoming.url).pathname.slice(base.length).split("/").filter(Boolean);
        const file = suffix.length === 1 ? "[id]/route" : `[id]/${suffix[1]}/route`;
        const handlers = await import(/* webpackIgnore: true */ pathToFileURL(path.resolve(`src/app/api/pdm/drawing-revision-works/[workId]/assembly-packages/${file}.ts`)).href);
        const response: Response = await handlers[incoming.method](incoming, { params: Promise.resolve({ workId: "reference-work", id: suffix[0] }) });
        if (incoming.method === "PATCH" && response.ok) {
          adoptionKey = incoming.headers.get("idempotency-key")!;
          nextId = (await response.clone().json()).data.packageId;
          const stored = (await readAssemblyPackage(state.client, "company", nextId))!;
          const imported = assemblyJson<ReferenceManifest>(stored.manifest_json, null!).entries.find(entry => entry.relativePath === targetPath)!;
          // Typed parser fixture for the browser/transaction lane. The native
          // CAD lane below uses the actual reader against the same fixed bytes.
          const completed = { ...fixtureResult, status: "complete", configurations: [{ ...fixtureResult.configurations[0],
            references: { status: "passed", issues: [] }, structure: { rows: [{ ...raw, entryKey: imported.entryKey }], externalReferences: [] },
            bom: { rows: [{ ...raw, rowKey: raw.occurrenceKey, entryKey: imported.entryKey, includedInBom:true,
              disposition:"suggested",sourceEvidence:{ packageId:stored.id, archiveSha256:stored.archive_sha256,
                mainEntryKey:stored.main_entry_key,configuration,matchBasis:"exact_manifest_filename" } }] } }] };
          if (runNative) {
            const receivedPath = path.join(process.env.PDM_REPOSITORY_DIR!, "reference-repaired.zip");
            await fs.writeFile(receivedPath, Buffer.from(await (await service().download("fixture", req(), "reference-work", nextId)).arrayBuffer()));
            await runNative(receivedPath, "repaired-worker");
          } else {
            await state.client.execute("UPDATE drawing_assembly_analysis SET status='complete',result_json=:result,raw_result_json=:result,parser_version=:parser,result_digest='reference-fixture' WHERE package_id=:id", { id: nextId, parser: completed.parserVersion, result: JSON.stringify(completed) });
            await bindAssemblyPackageMain({ client: state.client, companyId: "company", packageId: nextId, selectionVersion: 1, mainEntryKey: stored.main_entry_key! });
          }
        }
        return response;
      };
      const archivePath = path.join(process.env.PDM_REPOSITORY_DIR!, "reference-browser-source.zip");
      await fs.writeFile(archivePath, original);
      const { verifyAssemblyPackageBrowser } = await import(/* webpackIgnore: true */ pathToFileURL(path.resolve("scripts/qc-dev129-assembly-browser.mjs")).href);
      const browser = await verifyAssemblyPackageBrowser(dispatch, archivePath, { workId: "reference-work", referenceWorkspace: { packageId: id, configuration, editHeaders, mainEntryKey:pkg.main_entry_key,
        verify: async ({ page }: { page: import("playwright").Page }) => {
          await page.setViewportSize({ width: 1242, height: 678 });
          await page.getByRole("button", { name: "開啟明細 " + fileName, exact: true }).first().click();
          const radio = page.getByRole("radio").first(); await radio.waitFor(); await radio.check();
          await page.screenshot({ path: path.join(evidence, "select-draft.png"), fullPage: true });
          const applying = page.waitForResponse(response => response.request().method() === "PATCH");
          await page.getByRole("button", { name: "確認採用此版本", exact: true }).click();
          expect((await applying).status()).toBe(200);
          await page.waitForFunction(id => document.querySelector("[data-reference-package]")?.getAttribute("data-reference-package") === id, nextId);
          await page.getByRole("button", { name: "開啟明細 " + fileName, exact: true }).first().click();
          await page.getByText("引用 PDM 檔案", { exact: true }).click();
          await page.getByText("CHILD-M01 · 0.1", { exact: true }).waitFor();
          await page.getByText("已固定引用時的內容", { exact: true }).waitFor();
          expect(await page.getByText(/3D 必要參照 已齊/u).count()).toBe(0);
          await page.locator("[data-bom-root]").waitFor();
          await page.screenshot({ path: path.join(evidence, "fixed-source.png"), fullPage: true });
          const download = await page.request.get(new URL(base + "/" + nextId + "/download", page.url()).toString());
          expect(download.status()).toBe(200);
          return { confirmedDraft: true, sourceShown: true, downloadedSha256: crypto.createHash("sha256").update(await download.body()).digest("hex") };
        } } });
      expect(nextId).not.toBe(id);
      const next = (await readAssemblyPackage(state.client, "company", nextId))!;
      if (nativeInput) {
        const preserved = (await service().bom("fixture", req(), "reference-work", nextId, configuration)).data;
        expect(preserved.parentPart?.partId).toBe("reference-mother");
        expect(preserved.rows.find(row => row.entryKey === correctedEntry)?.quantity).toBe("7");
      }
      expect(next.main_entry_key).toBe(pkg.main_entry_key); expect(next.configurations_json).toBe(JSON.stringify([configuration]));
      expect((await state.client.queryOne<{ status: string }>("SELECT status FROM drawing_assembly_analysis WHERE package_id=:id", { id: nextId }))?.status).toBe("complete");
      const downloaded = Buffer.from(await (await service().download("fixture", req(), "reference-work", nextId)).arrayBuffer());
      const sourceOf = (bytes: Buffer) => ({ byteSize: bytes.length, readRange: async (start: number, end: number) => bytes.subarray(start, end),
        stream: async function* (start = 0, end = bytes.length) { yield bytes.subarray(start, end); } });
      const nextManifest = await validateAssemblyArchive(sourceOf(downloaded));
      const imported = nextManifest.entries.find(entry => entry.relativePath === targetPath)!;
      expect(await extractAssemblyArchiveEntry(sourceOf(downloaded), nextManifest, imported.entryKey, sourceBytes.length)).toEqual(sourceBytes);
      expect(nextManifest.entries.find(entry => entry.entryKey === pkg.main_entry_key)?.sha256).toBe(manifest.entries.find(entry=>entry.entryKey===pkg.main_entry_key)?.sha256);
      expect(assemblyJson<ReferenceManifest>(next.manifest_json, null!).referenceImports?.[0]).toMatchObject({ assetId: "reference-child-A", lifecycleState: "preparing", contentHash: source.sha256 });
      if (!nativeInput) {
        await state.client.execute(`INSERT INTO part_numbers(id,company_id,part_number,record_status) VALUES
          ('ref-parent','company','A0053-P01','Draft'),('ref-child','company','A0029-P01','Draft');
          INSERT INTO drawing_part_links(part_number_id,drawing_number_id) VALUES
          ('ref-parent','reference-number'),('ref-child','child-number')`);
        const readMaterials = async () => (await service().bom("fixture", req(), "reference-work", nextId, configuration)).data;
        const bom = await readMaterials();
        expect(bom.parentPart).toMatchObject({partNumber:"A0053-P01",sourceEvidence:{matchBasis:"unique_manufacturing"}});
        expect(bom.rows).toMatchObject([{partId:"ref-child",partNumber:"A0029-P01",quantity:"1",unit:"EA",includedInBom:true,
          disposition:"matched",sourceEvidence:{matchBasis:"confirmed_reference"}}]);
        expect(await readMaterials()).toEqual(bom);
        // Exercise both SQL branches in one batch with an already aggregated attachment row.
        await state.client.execute(`INSERT INTO part_numbers(id,company_id,part_number,record_status)
          VALUES ('ref-purchased','company','A0033-P01','Draft');
          INSERT INTO file_assets(id,file_name,file_size,content_hash,linked_entity_type,linked_entity_id,document_category)
          VALUES ('ref-asset','A0033.SLDPRT',274042,repeat('b',64),'part_number','ref-purchased','other')`);
        const pair = assemblyJson<ReferenceManifest>(next.manifest_json, null!);
        const attachment = { ...pair.referenceImports![0], sourceKind:"part_attachment" as const, drawingId:"ref-purchased",
          drawingNumber:"A0033-P01",workId:null,bindingId:"part:ref-asset",revisionId:"ref-asset",assetId:"ref-asset",
          entryKey:"3".repeat(64),relativePath:"Assembly/A0033.SLDPRT",fileName:"A0033.SLDPRT",contentHash:"b".repeat(64) };
        pair.referenceImports!.push(attachment);
        pair.entries.push({...imported,entryKey:attachment.entryKey,relativePath:attachment.relativePath,sha256:attachment.contentHash});
        const saved = (await state.client.queryOne<{result_json:string}>("SELECT result_json FROM drawing_assembly_analysis WHERE package_id=:id",{id:nextId}))!;
        const parsed = assemblyJson<AssemblyAnalysisResult>(saved.result_json,null!);
        const rows = parsed.configurations[0].bom.rows;
        rows.push({...rows[0],rowKey:"second",entryKey:attachment.entryKey,quantity:"2",reference:attachment.fileName});
        const resolved = await applyReferenceMaterials(state.client,{...next,manifest_json:JSON.stringify(pair)},parsed,configuration);
        expect(resolved.configurations[0].bom.rows).toMatchObject([
          {partNumber:"A0029-P01",quantity:"1",unit:"EA",disposition:"matched"},
          {partNumber:"A0033-P01",quantity:"2",unit:"EA",disposition:"matched"}]);
        await state.client.execute("UPDATE part_numbers SET record_status='Obsolete' WHERE id IN ('ref-parent','ref-child')");
        const invalid = await readMaterials();
        expect(invalid.parentPart).toBeNull();
        expect(invalid.rows[0]).toMatchObject({partId:null,disposition:"conflict"});
      }
      expectSameArchive(Buffer.from(await (await service().download("fixture", req(), "reference-work", id)).arrayBuffer()), original);
      await state.client.execute(`INSERT INTO pdm_work_review_requests VALUES('reference-review','company','drawing_revision','drawing','reference-drawing','reference-work',NULL,'reviewer','cycle','{}','reference-review-hash','pending',1)`);
      const work = (await state.client.queryOne<DrawingWorkRow>("SELECT * FROM drawing_revision_works WHERE id='reference-work'"))!;
      work.revision_id = "reference-revision";
      await state.client.transaction(tx => freezeAssemblyReview(tx, work, "reference-review"));
      const snapshot = await readAssemblyReviewSnapshot(state.client, "company", "reference-review");
      expect(snapshot?.referenceImports?.[0].contentHash).toBe(source.sha256);
      await state.client.execute("UPDATE drawing_revision_files SET removed_at=CURRENT_TIMESTAMP WHERE id='reference-child-binding'; DELETE FROM drawing_revision_work_files WHERE file_binding_id='reference-child-binding'");
      const replacement = await createFileStorageService().putObject({ key: "reference-child-B.sldprt", bytes: Buffer.from("later draft child B") });
      for (const sql of [`INSERT INTO file_assets(id,storage_provider,original_path,storage_key,file_name,file_ext,file_size,content_hash,document_category)
        VALUES('reference-child-B','local_repository',:filePath,:storageKey,'Child.SLDPRT','sldprt',:size,:hash,'cad_3d')`,
        `INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role,is_primary,sort_order)
        VALUES('reference-child-new-binding','company','child-revision','reference-child-B','cad_3d',1,0)`,
        `INSERT INTO drawing_revision_work_files VALUES('child-work','reference-child-new-binding',0,:hash)`]) await state.client.execute(sql,
        { filePath: replacement.localPath, storageKey: replacement.key, size: replacement.bytes, hash: replacement.sha256 });
      expectSameArchive(Buffer.from(await (await service().download("fixture", req(), "reference-work", nextId)).arrayBuffer()), downloaded);
      expect((await (await adopt()).json()).data.packageId).toBe(nextId);
      expect((await state.client.queryOne<{ lifecycle_state: string }>("SELECT lifecycle_state FROM drawing_revisions WHERE id='child-revision'"))?.lifecycle_state).toBe("preparing");
      expect((await state.client.queryOne<{ lifecycle_state: string }>("SELECT lifecycle_state FROM drawing_revisions WHERE id='reference-revision'"))?.lifecycle_state).toBe("preparing");
      const frozen = await state.client.transaction(tx => assemblyFrozenResponse(tx, verified, snapshot!, "download", ""), { readOnly: true });
      expectSameArchive(Buffer.from(await (await frozen()).arrayBuffer()), downloaded);
      await state.client.transaction(tx=>approveAssemblyReview(tx,work,snapshot!.reviewAssignment!));
      // Complete the fixture's source branch. Use the owning repository for both
      // creation and cancellation so an accidental tombstone of shared bytes is observable.
      await state.client.execute(`ALTER TABLE drawing_revisions ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
        ALTER TABLE drawing_revision_works ALTER COLUMN row_version SET DEFAULT 1;
        CREATE TABLE IF NOT EXISTS shared_cad_model_versions(source_file_asset_id text,status text);
        UPDATE drawing_rd_branches SET latest_approved_revision_id='reference-revision' WHERE id='reference-branch';
        UPDATE drawing_revision_claims SET claim_state='approved' WHERE id='reference-claim';
        UPDATE canonical_workbench_states SET handling='none',work_id=NULL WHERE id='reference-state';
        DELETE FROM drawing_revision_work_files WHERE work_id='reference-work';
        DELETE FROM drawing_revision_works WHERE id='reference-work';`);
      const repo=new (await import("./repositories/drawing-revision-work-async-repository")).DrawingRevisionWorkAsyncRepository(state.client);
      const advance=async(withActor:boolean)=>{
        const basis=(await repo.readSourceState(state.client,"company","reference-state"))!;
        const created=await state.client.transaction(tx=>repo.create(tx,{companyId:"company",ownerUserId:"user",
          sourceRowId:basis.id,expectedRowVersion:basis.row_version,selectionMode:"recommended",requestedMinor:null,
          target:{major:1,minor:0,label:"1"},assemblyActor:withActor?principalJobInitiatorFromVerifiedRequest(verified):undefined}));
        return (await repo.readWork(state.client,"company",created.workId))!;
      };
      const cancel=(row:DrawingWorkRow)=>state.client.transaction(tx=>repo.cancel(tx,{companyId:"company",workId:row.id,expectedRowVersion:Number(row.row_version)}));
      const missing=await advance(false);
      expect(await assemblySubmitAvailability(state.client,missing)).toMatchObject({applicable:true,canSubmit:false});
      await expect(currentAssemblySubmission(state.client,missing)).rejects.toThrow(/缺少本版組立包/);
      await cancel(missing);
      const draft=await advance(true);
      const target={workId:draft.id,revisionId:draft.revision_id,sourceRevisionId:work.revision_id,assetId:snapshot!.primaryAssetId};
      const carried=(await currentAssemblySubmission(state.client,draft))!;
      expect(carried.packageId).not.toBe(nextId);
      expect(carried).toMatchObject({workId:target.workId,revisionId:target.revisionId,primaryBindingId:expect.any(String),
        primaryAssetId:target.assetId,storageObject:snapshot!.storageObject,archiveSha256:snapshot!.archiveSha256,
        mainEntryKey:snapshot!.mainEntryKey,deliveryConfigurations:snapshot!.deliveryConfigurations,
        selectionVersion:snapshot!.selectionVersion,referenceDigest:snapshot!.referenceDigest});
      expect(carried.primaryBindingId).not.toBe(snapshot!.primaryBindingId);
      expect(carried.referenceImports).toEqual(snapshot!.referenceImports);
      expect(carried.referenceImports![0].contentHash).toBe(source.sha256);
      expect(carried).not.toHaveProperty("bom");
      const analysis=await state.client.queryOne("SELECT status,lease_token,overrides_json FROM drawing_assembly_analysis WHERE package_id=:id",{id:carried.packageId});
      expect(analysis).toMatchObject({status:"complete",lease_token:null,overrides_json:"{}"});
      if(carried.storageObject.provider==="local_repository"){
        const archivePath=path.join(process.env.PDM_REPOSITORY_DIR!,carried.storageObject.key);
        const hidden=archivePath+".missing-"+crypto.randomUUID();
        await fs.rename(archivePath,hidden);
        try{
          await expect(currentAssemblySubmission(state.client,draft)).rejects.toThrow(/原檔無法讀取/);
          expect((await assemblySubmitAvailability(state.client,draft)).canSubmit).toBe(false);
        }finally{await fs.rename(hidden,archivePath);}
      }
      expect((await assemblySubmitAvailability(state.client,draft)).canSubmit).toBe(true);
      await state.client.execute("UPDATE drawing_assembly_packages SET selection_version=selection_version+1 WHERE id=:id",{id:carried.packageId});
      await expect(currentAssemblySubmission(state.client,draft)).rejects.toThrow(/必要參照/);
      await cancel(draft);
      expect(await state.client.queryOne("SELECT deleted_at FROM file_assets WHERE id=:assetId",target)).toEqual({deleted_at:null});
      expect(await state.client.queryOne("SELECT removed_at FROM drawing_revision_files WHERE id=:id",{id:snapshot!.primaryBindingId})).toEqual({removed_at:null});
      const effective=(await readAssemblyEffectiveSnapshot(state.client,"company",target.sourceRevisionId))!;
      expect(effective.packageId).toBe(nextId);
      expect(effective.referenceImports).toEqual(snapshot!.referenceImports);
      const historical=await assemblyFrozenResponse(state.client,verified,effective,"download","");
      expectSameArchive(Buffer.from(await (await historical()).arrayBuffer()),downloaded);
      await fs.writeFile(path.join(evidence, "receipt.json"), JSON.stringify({ browser, carryRetainsReferenceAndArchive:true,repositoryCancelPreservesSource:true,missingArchiveBlocked:true, originalRetained: true, draftReplacementRetainsBytes: true,
        frozenDownloadRetainsBytes: true, staleSelectionRejected: true, staleDraftRejected: true, deniedReadRejected: true, deniedWriteRejected: true,
        adoptionReplaySamePackage: true, adoptedContentHash: source.sha256,
        foreignCandidateRejected: true, unavailableCandidateRejected: true,
        all43CandidateVersionsReachable: true,
        ...(nativeInput ? { manualQuantityRetained: true, motherPartRetained: true } : {}),
        scope: nativeInput ? "actual native CAD and installed Windows worker before/after adoption; actual routes, fixed storage, isolated PostgreSQL, headless Edge; fixture Principal/device admission"
          : "actual routes, fixed storage, isolated PostgreSQL, headless Edge; typed CAD result fixture; no native geometry claim" }, null, 2) + "\n", { flag: "wx" });
    } finally { state.realWorkRepo = false; }
  }, 60000);
});
