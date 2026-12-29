import { readFile } from "node:fs/promises";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requireRecognitionJobAuthority } from "./principal-recognition-capability";
import { DrawingRecognitionError } from "./drawing-recognition-contract";
import { createAsyncDatabaseClient } from "./db-async-provider";
import { BROWSER_PDF_OCR_ADAPTER_CODE, SOLIDWORKS_NATIVE_ADAPTER_CODE } from "./drawing-recognition-adapters";
import { DrawingRecognitionAsyncRepository } from "./repositories/drawing-recognition-async-repository";

vi.mock("@/lib/principal-recognition-capability", () => ({
  requireRecognitionJobAuthority: vi.fn(async () => true),
  requireRecognitionImpactCapabilities: vi.fn(async () => undefined)
}));

const connectionString = process.env.DEV129_TEST_PG;
const hasEphemeralPostgres = /^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/postgres$/.test(connectionString ?? "");
const client = hasEphemeralPostgres
  ? createAsyncDatabaseClient({ kind: "postgres", connectionString: connectionString!, searchPath: "ai_pdm_core,pg_catalog" })
  : null;
const nativePlan = JSON.stringify(["filename.v1", SOLIDWORKS_NATIVE_ADAPTER_CODE]);
const pdfPlan = JSON.stringify([BROWSER_PDF_OCR_ADAPTER_CODE]);
const nativeOwner = "principal-one";
const lockedAt = "2026-11-30T00:00:00.000Z";
const prototype = DrawingRecognitionAsyncRepository.prototype as any;

describe.skipIf(!hasEphemeralPostgres)("mixed native and browser PDF recognition on isolated PostgreSQL", () => {
beforeAll(async () => {
  if (!client) throw new Error("ephemeral PG required");
  await client.execute(`CREATE ROLE jenfu_ai_pdm_migrator;
    CREATE SCHEMA ai_pdm_core AUTHORIZATION jenfu_ai_pdm_migrator;
    CREATE TABLE file_assets(id text,original_path text,storage_provider text,storage_key text);
    CREATE TABLE windows_service_devices(id text,company_id text,owner_principal_id text,status text,is_company_parser boolean,instance_id text,last_seen_at timestamptz);
    CREATE TABLE worker_capability_heartbeats(worker_id text,capability_code text,status text,last_seen_at timestamptz);
    CREATE TABLE workbench_edit_leases(company_id text,work_id text,work_kind text,generation bigint,expires_at timestamptz);
    SET ROLE jenfu_ai_pdm_migrator;
    CREATE TABLE drawing_recognition_sessions (
      id text PRIMARY KEY, company_id text NOT NULL, source_context_type text, source_context_id text, source_lineage_key text,
      drawing_id text, drawing_revision_id text, source_set_fingerprint text, deduplication_key text, session_purpose text,
      evidence_origin_session_id text, status text, priority integer, not_before timestamptz, attempt_count integer,
      locked_by text, locked_at timestamptz, heartbeat_at timestamptz, supersedes_session_id text, row_version integer,
      warning_count integer, conflict_count integer, unclassified_count integer, error_code text, error_summary text,
      created_by text, initiator_principal_id text, created_at timestamptz, updated_at timestamptz,
      formalized_by text, formalized_at timestamptz, worker_completion_json jsonb, company_dispatch boolean,
      company_dispatch_lease_generation bigint
    );
    CREATE TABLE drawing_recognition_sources (
      id text PRIMARY KEY, session_id text, company_id text, file_asset_id text, content_hash text, storage_generation text,
      file_name text, file_ext text, mime_type text, file_size bigint, source_role text, sort_order integer, adapter_plan_json jsonb
    );
    CREATE TABLE drawing_recognition_adapter_results (
      id text PRIMARY KEY, session_id text, source_id text, company_id text, adapter_code text, adapter_version text,
      status text, observation_count integer, diagnostics_json text, started_at timestamptz, completed_at timestamptz
    );
    CREATE TABLE drawing_recognition_observations (id text PRIMARY KEY, session_id text, company_id text);
    CREATE TABLE drawing_recognition_candidates (id text, session_id text, company_id text, review_state text, current_formal_value text, category text);
    RESET ROLE;
  `);
  for (const name of ["122_dev137_recognition_batches.sql","123_dev137_recognition_layout.sql"])
    await client.execute(await readFile("db/postgres/"+name,"utf8"));
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => client?.close());

beforeEach(() => {
  vi.spyOn(prototype, "assertCurrentSourceSet" as never).mockResolvedValue(undefined as never);
  vi.spyOn(prototype, "assertDrawingRevisionWorkBasis" as never).mockResolvedValue(undefined as never);
  vi.spyOn(prototype, "listPartOwnerTargets" as never).mockResolvedValue([] as never);
  vi.spyOn(DrawingRecognitionAsyncRepository.prototype, "getProjection").mockResolvedValue({ id: "projection", pendingClientAdapters: [] } as never);
});

async function seedSession(id: string) {
  if (!client) throw new Error("ephemeral PG required");
  const fingerprint = `fingerprint-${id}`;
  await client.execute(`INSERT INTO drawing_recognition_sessions (
      id,company_id,source_context_type,source_context_id,source_lineage_key,drawing_id,drawing_revision_id,source_set_fingerprint,
      deduplication_key,session_purpose,evidence_origin_session_id,status,priority,not_before,attempt_count,locked_by,locked_at,
      heartbeat_at,supersedes_session_id,row_version,warning_count,conflict_count,unclassified_count,error_code,error_summary,
      created_by,initiator_principal_id,created_at,updated_at,formalized_by,formalized_at,worker_completion_json,company_dispatch,
      company_dispatch_lease_generation
    ) VALUES (:id,'test-company','drawing_number','drawing-one','lineage',NULL,NULL,:fingerprint,'dedupe','recognition',NULL,
      'extracting',1,NULL,1,'native-worker',:lockedAt,:lockedAt,NULL,1,0,0,0,NULL,NULL,'profile-one',:principal,:lockedAt,:lockedAt,NULL,NULL,NULL,true,4)`,
    { id, fingerprint, lockedAt, principal: nativeOwner });
  await client.execute(`INSERT INTO drawing_recognition_sources (
      id,session_id,company_id,file_asset_id,content_hash,storage_generation,file_name,file_ext,mime_type,file_size,source_role,sort_order,adapter_plan_json
    ) VALUES
      (:nativeId,:id,'test-company','asset-native',:nativeHash,NULL,'part.sldprt','sldprt','application/octet-stream',100,'native_3d',0,CAST(:nativePlan AS jsonb)),
      (:pdfId,:id,'test-company','asset-pdf',:pdfHash,NULL,'drawing.pdf','pdf','application/pdf',200,'drawing_pdf',1,CAST(:pdfPlan AS jsonb))`,
    { id, nativeId: `${id}-native`, pdfId: `${id}-pdf`, nativeHash: "a".repeat(64), pdfHash: "b".repeat(64), nativePlan, pdfPlan });
  await client.execute(`INSERT INTO drawing_recognition_adapter_results (
      id,session_id,source_id,company_id,adapter_code,adapter_version,status,observation_count,diagnostics_json,started_at,completed_at
    ) VALUES (:resultId,:id,:sourceId,'test-company','filename.v1','1','succeeded',1,'[]',:lockedAt,:lockedAt)`,
    { resultId: `${id}-filename`, id, sourceId: `${id}-native`, lockedAt });
  await client.execute("INSERT INTO drawing_recognition_observations(id,session_id,company_id) VALUES(:id,:sessionId,'test-company')",
    { id: `${id}-seed-observation`, sessionId: id });
  return fingerprint;
}

async function completeNative(id: string, fingerprint: string) {
  if (!client) throw new Error("ephemeral PG required");
  return new DrawingRecognitionAsyncRepository(client).completeJob({
    workerId: "native-worker", ownerPrincipalId: nativeOwner,
    sessionId: id,
    leaseBasis: { companyId: "test-company", sourceSetFingerprint: fingerprint, attemptCount: 1, lockedAt },
    results: [{ sourceId: `${id}-native`, adapterCode: SOLIDWORKS_NATIVE_ADAPTER_CODE, adapterVersion: "1", status: "succeeded", observations: [] }]
  });
}

async function appendPdf(id: string, expectedRowVersion: number) {
  if (!client) throw new Error("ephemeral PG required");
  return new DrawingRecognitionAsyncRepository(client).appendClientAdapterResult({
    sessionId: id, companyId: "test-company", actorId: "profile-one", expectedRowVersion,
    result: { sourceId: `${id}-pdf`, contentHash: "b".repeat(64), expectedRowVersion, adapterCode: BROWSER_PDF_OCR_ADAPTER_CODE,
      adapterVersion: "browser-1", status: "partial", observations: [], diagnostics: ["controlled-fixture"] }
  });
}

it.each(["expired", "successor"])("rejects both late sources for a %s batch", async id=>{
  if(!client) throw new Error("ephemeral PG required");
  const fingerprint=await seedSession(id);
  await client.execute(`INSERT INTO workbench_edit_leases VALUES ('test-company',:id,'drawing',2,clock_timestamp()+interval '1 minute')`,{id});
  await client.execute(`UPDATE drawing_recognition_sessions SET batch_generation=:generation,batch_work_id=:id,
    batch_deadline=clock_timestamp()+make_interval(secs=>:seconds) WHERE id=:id`,
    {id,generation:id==="expired"?2:1,seconds:id==="expired"?-1:60});
  await expect(appendPdf(id,1)).rejects.toMatchObject({code:"RECOGNITION_BATCH_ENDED"});
  await expect(completeNative(id,fingerprint)).rejects.toMatchObject({code:"RECOGNITION_BATCH_ENDED"});
  expect(await client.queryOne("SELECT row_version FROM drawing_recognition_sessions WHERE id=:id",{id})).toEqual({row_version:1});
});
it("keeps a personal mixed batch for its online owner and preserves its native lease across PDF completion", async () => {
  if (!client) throw new Error("ephemeral PG required");
  const id = "personal-batch";
  const fingerprint = await seedSession(id);
  await client.execute("INSERT INTO workbench_edit_leases VALUES ('test-company',:id,'drawing',2,clock_timestamp()+interval '1 minute')",{id});
  await client.execute(`UPDATE drawing_recognition_sessions SET company_dispatch=false,company_dispatch_lease_generation=NULL,
    batch_generation=2,batch_work_id=:id,batch_deadline=clock_timestamp()+interval '1 minute',
    status='queued',attempt_count=0,locked_by=NULL,locked_at=NULL,heartbeat_at=NULL WHERE id=:id`, {id});
  await client.execute("INSERT INTO windows_service_devices VALUES ('device','test-company',:owner,'active',false,'instance',clock_timestamp())",{owner:nativeOwner});
  const repo = new DrawingRecognitionAsyncRepository(client);
  const baseline = () => repo.claimJob({workerId:"browser-baseline-personal",companyId:"test-company",
    targetSessionId:id,targetCompanyId:"test-company",allowNativeSources:false,maxAttempts:2});
  expect(await baseline()).toBeNull();
  await client.execute("UPDATE drawing_recognition_sessions SET status='extracting',attempt_count=1,locked_by='native-worker',locked_at=:at,heartbeat_at=:at WHERE id=:id",{at:lockedAt,id});
  await appendPdf(id,1);
  expect(await client.queryOne("SELECT status,locked_by,batch_end FROM drawing_recognition_sessions WHERE id=:id",{id}))
    .toEqual({status:"extracting",locked_by:"native-worker",batch_end:null});
  await completeNative(id,fingerprint);
  expect(await client.queryOne("SELECT batch_end FROM drawing_recognition_sessions WHERE id=:id",{id})).toEqual({batch_end:"completed"});
});

it.each(["other-owner","offline","blocked","revoked","no-download"])("keeps the PDF fallback for a %s personal device", async reason => {
  if (!client) throw new Error("ephemeral PG required");
  const id = "fallback-" + reason;
  await seedSession(id);
  await client.execute("INSERT INTO workbench_edit_leases VALUES ('test-company',:id,'drawing',2,clock_timestamp()+interval '1 minute')",{id});
  await client.execute(`UPDATE drawing_recognition_sessions SET company_dispatch=false,company_dispatch_lease_generation=NULL,
    batch_generation=2,batch_work_id=:id,batch_deadline=clock_timestamp()+interval '1 minute',
    status='queued',attempt_count=0,locked_by=NULL,locked_at=NULL,heartbeat_at=NULL,initiator_principal_id=:id WHERE id=:id`,{id});
  await client.execute(`INSERT INTO windows_service_devices VALUES (:id,'test-company',:owner,:status,false,'instance',
    clock_timestamp()-make_interval(secs=>:age))`,{id,owner:reason==="other-owner"?"unrelated":id,status:reason==="revoked"?"revoked":"active",age:reason==="offline"?60:0});
  if(reason==="blocked") await client.execute(`INSERT INTO worker_capability_heartbeats VALUES (:worker,'solidworks_document_manager','blocked',clock_timestamp())`,{worker:id+":instance"});
  if (reason==="no-download") vi.mocked(requireRecognitionJobAuthority).mockResolvedValueOnce(false).mockRejectedValueOnce(new DrawingRecognitionError("RECOGNITION_INITIATOR_AUTHORITY_DENIED","denied",403));
  const job = await new DrawingRecognitionAsyncRepository(client).claimJob({workerId:"browser-baseline-fallback",companyId:"test-company",
    targetSessionId:id,targetCompanyId:"test-company",allowNativeSources:false,maxAttempts:2});
  expect(job?.sessionId).toBe(id);
});

it("atomically excludes mixed sessions from browser-baseline claims", async () => {
  if (!client) throw new Error("ephemeral PG required");
  await seedSession("claim-guard");
  await client.execute("UPDATE drawing_recognition_sessions SET status='queued',attempt_count=0,locked_by=NULL,locked_at=NULL,heartbeat_at=NULL WHERE id='claim-guard'");
  const claimed = await new DrawingRecognitionAsyncRepository(client).claimJob({
    workerId: "browser-baseline-claim-guard", companyId: "test-company",
    targetSessionId: "claim-guard", targetCompanyId: "test-company",
    allowNativeSources: false, maxAttempts: 2
  });
  expect(claimed).toBeNull();
  expect(await client.queryOne("SELECT status,attempt_count,locked_by FROM drawing_recognition_sessions WHERE id='claim-guard'"))
    .toEqual({ status: "queued", attempt_count: 0, locked_by: null });
});

it("preserves the native lease when PDF arrives first, then summarizes both results", async () => {
  if (!client) throw new Error("ephemeral PG required");
  const fingerprint = await seedSession("browser-first");
  await appendPdf("browser-first", 1);
  await appendPdf("browser-first", 1);
  expect(await client.queryOne("SELECT status,locked_by,attempt_count,row_version FROM drawing_recognition_sessions WHERE id='browser-first'"))
    .toEqual({ status: "extracting", locked_by: "native-worker", attempt_count: 1, row_version: 2 });
  expect(prototype.assertCurrentSourceSet).toHaveBeenCalled();

  await completeNative("browser-first", fingerprint);
  expect(await client.queryOne("SELECT status,locked_by,attempt_count,warning_count FROM drawing_recognition_sessions WHERE id='browser-first'"))
    .toEqual({ status: "extraction_partial", locked_by: null, attempt_count: 1, warning_count: 1 });
  const browserFirstPdfCount = await client.queryOne<{ count: number | string }>("SELECT COUNT(*) AS count FROM drawing_recognition_adapter_results WHERE session_id='browser-first' AND adapter_code='browser-pdf-ocr.v1'");
  expect(Number(browserFirstPdfCount?.count)).toBe(1);
});

it("summarizes native first, then recomputes the same status when PDF is retried", async () => {
  if (!client) throw new Error("ephemeral PG required");
  const fingerprint = await seedSession("native-first");
  await completeNative("native-first", fingerprint);
  expect(await client.queryOne("SELECT status,locked_by,attempt_count,warning_count FROM drawing_recognition_sessions WHERE id='native-first'"))
    .toEqual({ status: "review_ready", locked_by: null, attempt_count: 1, warning_count: 0 });
  const row = await client.queryOne<{ row_version: number }>("SELECT row_version FROM drawing_recognition_sessions WHERE id='native-first'");

  await appendPdf("native-first", Number(row?.row_version));
  expect(await client.queryOne("SELECT status,locked_by,attempt_count,warning_count FROM drawing_recognition_sessions WHERE id='native-first'"))
    .toEqual({ status: "extraction_partial", locked_by: null, attempt_count: 1, warning_count: 1 });
  const nativeFirstPdfCount = await client.queryOne<{ count: number | string }>("SELECT COUNT(*) AS count FROM drawing_recognition_adapter_results WHERE session_id='native-first' AND adapter_code='browser-pdf-ocr.v1'");
  expect(Number(nativeFirstPdfCount?.count)).toBe(1);
});
});
