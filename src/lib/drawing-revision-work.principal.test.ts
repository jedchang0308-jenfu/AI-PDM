import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  evaluate: vi.fn(), readWork: vi.fn(), readInspectionWorks: vi.fn(), resolveWorkBasis: vi.fn(),
  readSourceState: vi.fn(), listCandidates: vi.fn(), create: vi.fn(),
  update: vi.fn(), cancel: vi.fn(), assertWorkMutationBasis: vi.fn(),
  readMasterLifecycleBasis: vi.fn(),
  hydrate: vi.fn(), issueContract: vi.fn(), verifyContract: vi.fn(),
  runPrincipal: vi.fn(), runLegacy: vi.fn(), requiredFiles: vi.fn(), evaluateFileReadiness: vi.fn(),
  selectPrincipalReviewer: vi.fn(), selectLegacyReviewer: vi.fn(),
  buildReviewPackage: vi.fn(), reviewCreate: vi.fn(), reviewGet: vi.fn(),
  recordTerminalReceipt: vi.fn(), appendTrace: vi.fn(),
  parsePackage: vi.fn(), verifyPackage: vi.fn(),
  sealBatch: vi.fn(), publishBatch: vi.fn(), validateBatch: vi.fn(),
  assertPackageRecognition: vi.fn(), assertFormalizationAllowed: vi.fn(),
  formalize: vi.fn(), beginApproval: vi.fn(), assertPrimaryRoot: vi.fn(),
  withVerified: vi.fn(), deleteObject: vi.fn(), readObject: vi.fn(), assertWorkFileSnapshot: vi.fn(),
  resolveReviewResources: vi.fn(), checkReviewResources: vi.fn()
}));
vi.mock("@/lib/jenfu-principal-http", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/jenfu-principal-http")>(),
  principalRequestInput: (token: string) => ({ token })
}));
vi.mock("@/lib/jenfu-principal-request-guard", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/jenfu-principal-request-guard")>(),
  withVerifiedJenfuPrincipalRequest: mocks.withVerified
}));
vi.mock("@/lib/file-storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/file-storage")>(),
  createFileStorageServiceForPointer: () => ({ readObject: mocks.readObject }),
  createFileStorageService: () => ({ deleteObject: mocks.deleteObject })
}));

vi.mock("@/lib/jenfu-principal-permission-service", () => ({
  evaluatePrincipalWorkspacePermissionsInSnapshot: mocks.evaluate
}));
vi.mock("@/lib/repositories/drawing-revision-work-async-repository", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/repositories/drawing-revision-work-async-repository")>(),
  DrawingRevisionWorkAsyncRepository: class {
    readWork = mocks.readWork;
    readInspectionWorks = mocks.readInspectionWorks;
    resolveWorkBasis = mocks.resolveWorkBasis;
    readSourceState = mocks.readSourceState;
    listCandidates = mocks.listCandidates;
    create = mocks.create;
    update = mocks.update;
    cancel = mocks.cancel;
    assertWorkMutationBasis = mocks.assertWorkMutationBasis;
    readMasterLifecycleBasis = mocks.readMasterLifecycleBasis;
    assertFormalizationAllowed = mocks.assertFormalizationAllowed;
    formalize = mocks.formalize;
    assertWorkFileSnapshot = mocks.assertWorkFileSnapshot;
  }
}));
vi.mock("@/lib/drawing-change-impact", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/drawing-change-impact")>(),
  hydrateDrawingChangeImpactForWork: mocks.hydrate
}));
vi.mock("@/lib/pdm-workbench-authority-control", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-workbench-authority-control")>(),
  issueCanonicalWorkbenchContract: mocks.issueContract,
  verifyCanonicalWorkbenchCommandContract: mocks.verifyContract
}));
vi.mock("@/lib/pdm-principal-dev087-command", () => ({
  runPrincipalDev087Command: mocks.runPrincipal
}));
vi.mock("@/lib/pdm-canonical-command", async original => ({
  ...await original<typeof import("@/lib/pdm-canonical-command")>(),
  runDev087IdempotentCommand: mocks.runLegacy
}));
vi.mock("@/lib/pdm-file-ownership", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-file-ownership")>(),
  assertDrawingRevisionFileReadiness: mocks.requiredFiles,
  evaluateDrawingRevisionFileReadiness: mocks.evaluateFileReadiness
}));
vi.mock("@/lib/drawing-formal-release-work", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/drawing-formal-release-work")>(),
  publishFormalReleaseWorks: mocks.publishBatch,
  validateFormalReleaseWorks: mocks.validateBatch
}));
vi.mock("@/lib/pdm-review-package", async (importOriginal) => ({
  // The native transaction suite exercises the real sealed envelope.
  ...await importOriginal<typeof import("@/lib/pdm-review-package")>(),
  buildReviewPackage: mocks.buildReviewPackage,
  verifyReviewPackageIntegrity: mocks.verifyPackage, sealFormalDrawingReview: mocks.sealBatch,
  assertReviewPackagePrimaryRoot: mocks.assertPrimaryRoot,
  assertReviewPackageRecognitionReady: mocks.assertPackageRecognition
}));
vi.mock("@/lib/pdm-review-package-contract", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-review-package-contract")>(),
  parseReviewPackageSnapshot: mocks.parsePackage
}));
vi.mock("@/lib/pdm-work-review", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-work-review")>(),
  beginDev087Approval: mocks.beginApproval
}));
vi.mock("@/lib/repositories/pdm-principal-reviewer-selector", () => ({
  selectPrincipalReviewerInSnapshot: mocks.selectPrincipalReviewer
}));
vi.mock("@/lib/pdm-principal-review-resource", () => ({
  resolvePrincipalReviewResourceGroupsInSnapshot: mocks.resolveReviewResources,
  requirePrincipalReviewResourceCapabilitiesInSnapshot: mocks.checkReviewResources
}));
vi.mock("@/lib/repositories/pdm-work-review-async-repository", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/repositories/pdm-work-review-async-repository")>(),
  PdmWorkReviewAsyncRepository: class {
    selectReviewer = mocks.selectLegacyReviewer;
    create = mocks.reviewCreate;
    get = mocks.reviewGet;
    appendTrace = mocks.appendTrace;
    recordTerminalReceipt = mocks.recordTerminalReceipt;
  }
}));

import Database from "better-sqlite3";
import crypto from "node:crypto";
import { createAsyncDatabaseClient } from "@/lib/db-async-provider";
import { DrawingRevisionWorkService } from "@/lib/drawing-revision-work";
import { dev087RequestHash } from "@/lib/pdm-canonical-command";
import { reviewDecisionBasisHash } from "@/lib/pdm-review-package";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";

const proof = { token: "d".repeat(32), generation: 4 };
const proofHash = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const verified = {
  session: { sessionId: "drawing-session-test", contractVersion: "jenfu.ai-pdm-session.v2", assuranceLevel: "aal1" },
  profile: { pdmUserId: "profile-one", companyId: "company-one" }
} as VerifiedPrincipalRequest;

it("checks a batch in one snapshot without writing, locking or building a review package", async () => {
  const work = await mocks.readWork();
  mocks.readInspectionWorks.mockResolvedValueOnce(new Map([["work-one", work]]));
  mocks.evaluateFileReadiness.mockReturnValueOnce({ warnings: [] });
  const ids = ["missing", "work-one"];
  const results = await new DrawingRevisionWorkService(client).checkSubmissions(ids, verified,
    vi.fn().mockReturnValue({ allowed: true }));
  expect(mocks.readInspectionWorks).toHaveBeenCalledExactlyOnceWith(client, "company-one", ids);
  expect(results[0].error?.status).toBe(404);
  expect(results[1].check?.rowVersion).toBe(2);
  expect(mocks.assertWorkFileSnapshot).toHaveBeenCalledWith(client, work);
  expect(client.execute).not.toHaveBeenCalled();
  expect(mocks.buildReviewPackage).not.toHaveBeenCalled();
  for (const [sql] of [...vi.mocked(client.query).mock.calls, ...vi.mocked(client.queryOne).mock.calls])
    expect(sql).not.toMatch(/FOR (UPDATE|SHARE)|INSERT INTO|SAVEPOINT/i);
  expect(mocks.reviewCreate).not.toHaveBeenCalled();
});
const client = { kind: "postgres", transactionScope: "postgres",
  queryOne: vi.fn(async (sql:unknown) => String(sql).includes("ai_pdm_core.workbench_edit_leases")
    ? { holder_user_id:"profile-one", session_hash:proofHash("drawing-session-test"), token_hash:proofHash(proof.token), generation:4, active:true, expires_at:"2099-01-01T00:00:00Z" }
    : String(sql).includes("drawing_assembly_") ? null : ({ code: "DRAWING-ONE" })),
  query: vi.fn(async (sql: string) => sql.includes("link.link_type = 'primary_manufacturing'")
    ? [{ id: "part-one", number: "A0001-P01", record_status: "Released" }] : []), execute: vi.fn(async () => undefined)
} as unknown as AsyncDatabaseClient;

beforeEach(() => {
  mocks.sealBatch.mockImplementation((envelope, members) => ({ ...envelope,
    schemaVersion: "pdm-review-package-v3", manufacturing: { members: members.map((part: { partId: string }) => ({ ...part, firstRelease: null })) } }));
  vi.clearAllMocks();
  mocks.evaluate.mockResolvedValue([
    { allowed: true }, { allowed: false }, { allowed: true }, { allowed: false }
  ]);
  mocks.readWork.mockResolvedValue({ owner_user_id: "profile-one",
    drawing_id: "drawing-one", id: "work-one", revision_id: "revision-one",
    predecessor_revision_id: null, target_claim_id: null,
    proposed_payload: {}, target_label: "1.1",
    target_major: 1, target_minor: 1,
    row_version: 2, handling: "owner" });
  mocks.resolveWorkBasis.mockResolvedValue({ basisState: "current" });
  mocks.hydrate.mockResolvedValue({ changeImpactRequired: false,
    changeImpact: null, relatedParts: [], affectedParts: [] });
  mocks.issueContract.mockResolvedValue("contract-one");
  mocks.verifyContract.mockResolvedValue(undefined);
  mocks.readSourceState.mockResolvedValue({
    drawing_id: "drawing-one", handling: "none", work_id: null,
    data_layer: "drawing_production", base_production_revision_id: null,
    current_production_revision_id: null, revision: "1",
    current_production_revision: "1", current_production_row_id: null,
    row_version: 1
  });
  mocks.listCandidates.mockResolvedValue([{ kind: "rd", enabled: true, reason: null,
    target: { major: 1, minor: 1, label: "1.1" } }]);
  mocks.create.mockResolvedValue({ workId: "work-created" });
  mocks.update.mockResolvedValue({ workId: "work-one", rowVersion: 3 });
  mocks.cancel.mockResolvedValue({ workId: "work-one", cancelled: true });
  mocks.readMasterLifecycleBasis.mockReset().mockResolvedValue(null);
  mocks.evaluateFileReadiness.mockReturnValue({ targetKind: "research", ready: true,
    slots: { drawing_2d: { present: true, count: 1, fileIds: [] }, cad_3d: { present: true, count: 1, fileIds: [] }, pdf: { present: false, count: 0, fileIds: [] }, dwg: { present: false, count: 0, fileIds: [] } },
    blockers: [], warnings: [] });
  mocks.selectPrincipalReviewer.mockResolvedValue("reviewer-principal-profile");
  mocks.selectLegacyReviewer.mockResolvedValue("reviewer-legacy-profile");
  mocks.buildReviewPackage.mockResolvedValue({ packageHash: "review-package-hash" });
  mocks.resolveReviewResources.mockImplementation(async (_tx, input) => [input.entityType]);
  mocks.reviewCreate.mockResolvedValue({ id: "request-one", reviewCycleId: "cycle-one",
    rowVersion: 1 });
  mocks.reviewGet.mockResolvedValue({ id: "request-one", requestKind: "drawing_revision",
    reviewerUserId: "profile-one", requestStatus: "pending", rowVersion: 1,
    companyId: "company-one", canonicalEntityId: "drawing-one",
    workId: "work-one", snapshotPayload: {}, snapshotHash: "package-hash" });
  mocks.parsePackage.mockReturnValue({ kind: "v2" });
  mocks.verifyPackage.mockReturnValue({
    requestKind: "drawing_revision", primaryTargetKey: "drawing:drawing-one",
    decisionBasis: { kind: "drawing_revision_work", hash: "irrelevant-for-return" }
  });
  mocks.runPrincipal.mockImplementation(async (_tx, _verified, _input, execute) => execute(client));
  mocks.withVerified.mockImplementation(async (_input, evaluate) => evaluate(client, verified));
});

describe("principal drawing revision work read", () => {
  it.each(["pending", "partial", "failed", "timeout", "not_started"])("blocks missing formal files and preserves %s recognition plus warnings in the submission transaction", async status => {
    const pg = process.env.DEV130_TEST_PG;
    if (pg && !/^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/postgres$/u.test(pg)) throw new Error("TASK_OWNED_PG_REQUIRED");
    const database = pg ? null : new Database(":memory:");
    const actual = pg ? createAsyncDatabaseClient({ kind: "postgres", connectionString: pg, searchPath: "ai_pdm_core,pg_catalog" }) : createAsyncDatabaseClient({ kind: "sqlite", database: database! });
    const policy = await vi.importActual<typeof import("@/lib/pdm-file-ownership")>("@/lib/pdm-file-ownership");
    mocks.requiredFiles.mockImplementation(policy.assertDrawingRevisionFileReadiness);
    mocks.evaluateFileReadiness.mockImplementation(policy.evaluateDrawingRevisionFileReadiness);
    // Storage and actor admission are fixtures; readiness, PDF parser, snapshot
    // queries and database commit/rollback execute the real application code.
    const schema = `
      CREATE TABLE drawing_revision_works(id TEXT, company_id TEXT, proposed_payload TEXT, updated_at TEXT);
      CREATE TABLE drawings(id TEXT, company_id TEXT, formal_drawing_number_id TEXT, part_root_id TEXT);
      CREATE TABLE drawing_numbers(id TEXT, company_id TEXT, part_root_id TEXT);
      CREATE TABLE part_numbers(id TEXT, company_id TEXT, part_root_id TEXT, part_number TEXT, record_status TEXT);
      CREATE TABLE drawing_part_links(drawing_number_id TEXT, part_number_id TEXT, link_type TEXT);
      INSERT INTO drawings VALUES('drawing-one','company-one','drawing-num','root');
      INSERT INTO drawing_numbers VALUES('drawing-num','company-one','root');
      CREATE TABLE drawing_revisions(id TEXT, company_id TEXT, lifecycle_state TEXT, updated_at TEXT);
      CREATE TABLE canonical_workbench_states(company_id TEXT,work_id TEXT,handling TEXT,row_version INTEGER,updated_at TEXT);
      CREATE TABLE drawing_revision_work_files(work_id TEXT,file_binding_id TEXT,ordinal INTEGER);
      CREATE TABLE drawing_revision_files(id TEXT,company_id TEXT,drawing_revision_id TEXT,source_file_asset_id TEXT,role TEXT,is_primary INTEGER,removed_at TEXT);
      CREATE TABLE file_assets(id TEXT,file_name TEXT,file_ext TEXT,mime_type TEXT,file_size INTEGER,content_hash TEXT,storage_provider TEXT,original_path TEXT,storage_bucket TEXT,storage_key TEXT,storage_generation TEXT,storage_metageneration TEXT,deleted_at TEXT);
      CREATE TABLE drawing_recognition_sessions(id TEXT,company_id TEXT,drawing_id TEXT,drawing_revision_id TEXT,source_context_type TEXT,source_context_id TEXT,status TEXT,warning_count INTEGER,error_code TEXT,error_summary TEXT,created_at TEXT,updated_at TEXT);
      CREATE TABLE drawing_recognition_sources(company_id TEXT,session_id TEXT,file_asset_id TEXT);
      CREATE TABLE drawing_recognition_adapter_results(id TEXT,company_id TEXT,session_id TEXT,source_id TEXT,adapter_code TEXT,status TEXT,diagnostics_json TEXT,completed_at TEXT);
      CREATE TABLE drawing_recognition_candidates(id TEXT,company_id TEXT,session_id TEXT,field_key TEXT,field_label TEXT,proposed_value TEXT,review_state TEXT,sort_order INTEGER);
      INSERT INTO drawing_recognition_candidates VALUES ('a','company-one','session','drawing_number','圖號','TBD','proposed',1), ('b','company-one','other','drawing_number','圖號','wrong','proposed',2);
      CREATE TABLE drawing_assembly_packages(id TEXT,company_id TEXT,work_id TEXT,status TEXT,active_at TEXT,superseded_at TEXT);
      INSERT INTO drawing_revision_works VALUES('work-one','company-one','{}',NULL);
      INSERT INTO drawing_revisions VALUES('revision-one','company-one','preparing',NULL);
      INSERT INTO canonical_workbench_states VALUES('company-one','work-one','owner',2,NULL);
    `;
    if (pg) { await actual.execute("CREATE SCHEMA ai_pdm_core"); await actual.execute(schema); }
    else database!.exec(schema);
    const rows = [["2d", "A.SLDDRW", "slddrw", "drawing_2d"], ["3d", "A.SLDPRT", "sldprt", "cad_3d"]];
    for (const [index, [id, name, ext, role]] of rows.entries()) {
      await actual.execute("INSERT INTO file_assets(id,file_name,file_ext,file_size,content_hash) VALUES(:id,:name,:ext,1,:hash)", { id,name,ext,hash:crypto.createHash("sha256").update(id).digest("hex") });
      await actual.execute("INSERT INTO drawing_revision_files VALUES(:id,'company-one','revision-one',:id,:role,1,NULL)", { id,role });
      await actual.execute("INSERT INTO drawing_revision_work_files VALUES('work-one',:id,:index)", { id,index });
    }
    mocks.evaluate.mockResolvedValue([{ allowed: true }]);
    mocks.runLegacy.mockImplementation(async (_tx, _input, execute) => actual.transaction(execute));
    const actor = { id: "profile-one", companyId: "company-one", permissions: { submit: true } } as Parameters<DrawingRevisionWorkService["submit"]>[1];
    const locked = { owner_user_id: "profile-one", company_id: "company-one", drawing_id: "drawing-one", id: "work-one", revision_id: "revision-one", predecessor_revision_id: null, target_claim_id: null, proposed_payload: {}, target_label: "1", target_minor: 0, row_version: 2, handling: "owner" };
    mocks.readWork.mockResolvedValue(locked);
    try {
      await expect(new DrawingRevisionWorkService(actual).submit("work-one", actor, { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: `missing-${status}` }))
        .rejects.toMatchObject({ code: "FORMAL_PDF_REQUIRED", status: 422 });
      expect(await actual.queryOne("SELECT proposed_payload FROM drawing_revision_works")).toEqual({ proposed_payload: "{}" });
      expect(await actual.queryOne("SELECT lifecycle_state FROM drawing_revisions")).toEqual({ lifecycle_state: "preparing" });
      // Research may submit the same native files with any recognition state.
      mocks.readWork.mockResolvedValue({ ...locked, target_label: "1.1", target_minor: 1 });
      if (status !== "not_started") {
        await actual.execute("INSERT INTO drawing_recognition_sessions VALUES('session','company-one','drawing-one','revision-one','drawing_revision','revision-one',:status,1,NULL,'fixture diagnostic','2026-11-23','2026-11-23')", { status });
        for (const [id] of rows) await actual.execute("INSERT INTO drawing_recognition_sources VALUES('company-one','session',:id)", { id });
      }
      await new DrawingRevisionWorkService(actual).submit("work-one", actor, { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: `research-${status}` });
      const stored = JSON.parse((await actual.queryOne<{ proposed_payload: string }>("SELECT proposed_payload FROM drawing_revision_works"))!.proposed_payload);
      expect(stored.dev130RecognitionSnapshot.status).toBe(status);
      expect(stored.dev130RecognitionSnapshot.fields.map((field: { proposed_value: string }) => field.proposed_value)).toEqual(status === "not_started" ? [] : ["TBD"]);
      expect(stored.dev130RecognitionSnapshot.pdf).toEqual({ provided: false, adapterStatus: "not_applicable" });
      expect(stored.dev130FileReadinessSnapshot).toMatchObject({ targetKind: "research", ready: true, warnings: [] });
      expect(await actual.queryOne("SELECT lifecycle_state FROM drawing_revisions")).toEqual({ lifecycle_state: "in_review" });
      expect(await actual.queryOne("SELECT handling FROM canonical_workbench_states")).toEqual({ handling: "review_owner" });
      // Reset the isolated work for the formal variant of this same source set.
      await actual.execute("UPDATE drawing_revisions SET lifecycle_state='preparing'");
      await actual.execute("UPDATE canonical_workbench_states SET handling='owner',row_version=2");
      mocks.readWork.mockResolvedValue(locked);
      const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> >>\nendobj\ntrailer\n<< /Root 1 0 R /Size 4 >>\n%%EOF");
      mocks.readObject.mockResolvedValue(pdf);
      for (const [id, name, ext, role] of [["pdf","B.pdf","pdf","pdf"],["dwg","C.dwg","dwg","dwg_dxf"]]) {
        await actual.execute("INSERT INTO file_assets(id,file_name,file_ext,file_size,content_hash,storage_provider,storage_key) VALUES(:id,:name,:ext,:size,:hash,'local_repository','fixture.pdf')", { id,name,ext,size:pdf.length,hash:crypto.createHash("sha256").update(pdf).digest("hex") });
        await actual.execute("INSERT INTO drawing_revision_files VALUES(:id,'company-one','revision-one',:id,:role,0,NULL)", { id,role });
        await actual.execute("INSERT INTO drawing_revision_work_files VALUES('work-one',:id,3)", { id });
        if (status !== "not_started") await actual.execute("INSERT INTO drawing_recognition_sources VALUES('company-one','session',:id)", { id });
      }
      if (["partial","failed","timeout"].includes(status)) await actual.execute("INSERT INTO drawing_recognition_adapter_results VALUES('adapter','company-one','session','pdf','browser-pdf-ocr.v1',:status,'[\"fixture diagnostic\"]','2026-11-23')", { status });
      await actual.execute("INSERT INTO part_numbers VALUES('part-one','company-one','root','A0001-P01','Released')");
      await actual.execute("INSERT INTO drawing_part_links VALUES('drawing-num','part-one','reference')");
      await expect(new DrawingRevisionWorkService(actual).submit("work-one", actor, { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: `reference-${status}` }))
        .rejects.toMatchObject({ code: "FORMAL_MANUFACTURING_PART_REQUIRED" });
      expect(await actual.queryOne("SELECT handling FROM canonical_workbench_states")).toEqual({ handling: "owner" });
      await actual.execute("UPDATE drawing_part_links SET link_type='primary_manufacturing' WHERE part_number_id='part-one'");
      await new DrawingRevisionWorkService(actual).submit("work-one", actor, { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: `formal-${status}` });
      const formal = JSON.parse((await actual.queryOne<{ proposed_payload: string }>("SELECT proposed_payload FROM drawing_revision_works"))!.proposed_payload);
      expect(formal.dev130FileReadinessSnapshot).toMatchObject({ targetKind: "formal", ready: true, warnings: [{ code: "FORMAL_2D_FILENAME_MISMATCH" }] });
      expect(formal.dev130RecognitionSnapshot.status).toBe(status);
      expect(formal.dev130RecognitionSnapshot.pdf.adapterStatus).toBe(["partial","failed","timeout"].includes(status) ? status : status === "not_started" ? "not_started" : "pending");
      const sent = mocks.reviewCreate.mock.calls.at(-1)?.[1].snapshotPayload;
      expect(sent.payload.dev130FileReadinessSnapshot).toEqual(formal.dev130FileReadinessSnapshot);
      expect(sent.payload.dev130RecognitionSnapshot).toEqual(formal.dev130RecognitionSnapshot);
    } finally { if (pg) await actual.execute("DROP SCHEMA ai_pdm_core CASCADE"); await actual.close(); database?.close(); mocks.requiredFiles.mockReset(); }
  }, 30_000);
  it("rejects a missing view grant before reading domain data", async () => {
    mocks.evaluate.mockResolvedValueOnce([
      { allowed: false }, { allowed: true }, { allowed: true }, { allowed: true }
    ]);
    await expect(new DrawingRevisionWorkService(client).readPrincipal("work-one", verified))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.readWork).not.toHaveBeenCalled();
  });

  it("reads another owner's work using the view capability rather than role names", async () => {
    const work = await mocks.readWork();
    mocks.readWork.mockResolvedValue({ ...work, owner_user_id: "profile-other" });
    mocks.evaluate.mockResolvedValueOnce([
      { allowed: true, roleCode: "custom-reader" }, { allowed: false }, { allowed: false }, { allowed: false }
    ]);
    const result = await new DrawingRevisionWorkService(client).readPrincipal("work-one", verified);
    expect(result.data.readonly).toBe(true);
  });

  it("projects only granted interactions for the verified principal and owner", async () => {
    const result = await new DrawingRevisionWorkService(client).readPrincipal("work-one", verified);
    expect(mocks.evaluate).toHaveBeenCalledWith(client, verified, [
      { permissionKind: "action", permissionCode: "numbering.workspace.view", resourceGroup: "drawing" },
      { permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "drawing" },
      { permissionKind: "action", permissionCode: "numbering.candidate.review.submit", resourceGroup: "drawing" },
      { permissionKind: "action", permissionCode: "numbering.workspace.cancel", resourceGroup: "drawing" }
    ]);
    expect(result.data.readonly).toBe(true);
    expect(result.data.interaction).toMatchObject({
      canMutateContent: false, canSubmit: true, canCancel: false,
      canApprove: false, canReturn: false
    });
    expect(mocks.issueContract).toHaveBeenCalledWith(client,
      { companyId: "company-one", actorId: "profile-one" });
  });

  it("binds target proof and create receipt to the same verified profile", async () => {
    const rowKey = "cw_11111111-1111-4111-8111-111111111111";
    const service = new DrawingRevisionWorkService(client);
    const target = await service.targetsPrincipal("drawing-one", rowKey, verified);
    const candidateToken = target.data.candidates[0].candidateToken;
    expect(candidateToken).toMatch(/^[^.]+\.[^.]+$/u);
    const result = await service.createPrincipal("drawing-one", {
      sourceRowKey: rowKey, selectionMode: "recommended", candidateToken
    }, verified, { contractToken: "contract-one", expectedRowVersion: 1,
      idempotencyKey: "create-one" });
    expect(result).toEqual({ workId: "work-created" });
    expect(mocks.runPrincipal).toHaveBeenCalledWith(client, verified,
      expect.objectContaining({ command: "drawing.create",
        idempotencyKey: "create-one", effectKey: "drawing:drawing-one:1.1" }),
      expect.any(Function));
    expect(mocks.create).toHaveBeenCalledWith(client, expect.objectContaining({
      companyId: "company-one", ownerUserId: "profile-one",
      sourceRowId: "11111111-1111-4111-8111-111111111111"
    }));
  });

  it("never creates a work from a source row belonging to another company or drawing", async () => {
    mocks.readSourceState.mockResolvedValueOnce({ drawing_id: "drawing-other" });
    await expect(new DrawingRevisionWorkService(client).createPrincipal("drawing-one", {
      sourceRowKey: "cw_11111111-1111-4111-8111-111111111111",
      selectionMode: "manual_minor", requestedMinor: 2
    }, verified, { contractToken: "contract-one", expectedRowVersion: 1,
      idempotencyKey: "create-one" })).rejects.toMatchObject({ status: 409 });
    expect(mocks.runPrincipal).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each([null, { ...proof, generation: 3 }])("rejects a missing or stale page lease before saving drawing content", async invalidProof => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed:true }]);
    await expect(new DrawingRevisionWorkService(client).updatePrincipal("work-one", {}, verified, {
      proof:invalidProof, contractToken:"contract-one", expectedRowVersion:2, idempotencyKey:"stale-page"
    })).rejects.toMatchObject({code:"WORKBENCH_EDIT_LOCK_REQUIRED",status:409});
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("updates only a locked work owned by the verified principal profile", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    const result = await new DrawingRevisionWorkService(client).updatePrincipal(
      "work-one", { purposeCode: "RD" }, verified,
      { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: "update-one", proof });
    expect(result).toEqual({ workId: "work-one", rowVersion: 3 });
    expect(mocks.readWork).toHaveBeenCalledWith(client, "company-one", "work-one", true);
    expect(mocks.runPrincipal).toHaveBeenCalledWith(client, verified,
      expect.objectContaining({ command: "drawing.update", idempotencyKey: "update-one" }),
      expect.any(Function));
    expect(mocks.update).toHaveBeenCalledWith(client,
      expect.objectContaining({ companyId: "company-one", workId: "work-one",
        expectedRowVersion: 2 }));
  });

  it.each([null, "linked-part"])("preserves a relation owner's stored selection %s on ordinary draft saves", async partId => {
    mocks.readWork.mockResolvedValueOnce({owner_user_id:"profile-one", predecessor_revision_id:null,
      proposed_payload:{recognitionPartSelection:{partId}}});
    await new DrawingRevisionWorkService(client).updatePrincipal("work-one",
      {purposeCode:"RD", recognitionPartSelection:{partId:"other-part"}}, verified,
      {contractToken:"contract-one",expectedRowVersion:2,idempotencyKey:"save-fields",proof});
    expect(mocks.update).toHaveBeenCalledWith(client,expect.objectContaining({
      payload:{purposeCode:"RD",recognitionPartSelection:{partId}}
    }));
  });

  it.each(["update", "cancel"] as const)("allows a custom role's granted %s on another owner's work", async (command) => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true, roleCode: "custom-drawing-operator" }]);
    const work = await mocks.readWork();
    mocks.readWork.mockResolvedValue({ ...work, owner_user_id: "profile-other" });
    const service = new DrawingRevisionWorkService(client);
    const context = { contractToken: "contract-one", expectedRowVersion: 2,
      proof, idempotencyKey: `${command}-one` };
    const action = command === "update"
      ? service.updatePrincipal("work-one", {}, verified, context)
      : service.cancelPrincipal("work-one", verified, context);
    await expect(action).resolves.toMatchObject({ workId: "work-one" });
    expect(command === "update" ? mocks.update : mocks.cancel).toHaveBeenCalled();
  });
  it.each(["update", "cancel", "submit"] as const)("rejects %s without its own capability before reading or writing work", async command => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: false, roleCode: "custom-editor" }]);
    const service = new DrawingRevisionWorkService(client);
    const context = { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: "denied-command" };
    const action = command === "update" ? service.updatePrincipal("work-one", {}, verified, context)
      : command === "cancel" ? service.cancelPrincipal("work-one", verified, context)
      : service.submitPrincipal("work-one", verified, context);
    await expect(action).rejects.toMatchObject({ status: 403 });
    expect(mocks.readWork).not.toHaveBeenCalled();
    expect(mocks.runPrincipal).not.toHaveBeenCalled();
  });

  it("keeps a saved drawing when a stale editor tries to cancel it", async () => {
    await expect(new DrawingRevisionWorkService(client).cancelPrincipal("work-one", verified,
      { proof:{...proof,generation:proof.generation+1}, contractToken:"contract-one",expectedRowVersion:2,idempotencyKey:"stale-cancel" }))
      .rejects.toMatchObject({code:"WORKBENCH_EDIT_LOCK_REQUIRED"});
    expect(mocks.cancel).not.toHaveBeenCalled();
  });

  it("cancels a locked owned work with a principal-bound receipt", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    const result = await new DrawingRevisionWorkService(client).cancelPrincipal(
      "work-one", verified, { contractToken: "contract-one", expectedRowVersion: 2,
        proof, idempotencyKey: "cancel-one" });
    expect(result).toEqual({ workId: "work-one", cancelled: true });
    expect(mocks.runPrincipal).toHaveBeenCalledWith(client, verified,
      expect.objectContaining({ command: "drawing.cancel", idempotencyKey: "cancel-one" }),
      expect.any(Function));
    expect(mocks.cancel).toHaveBeenCalledWith(client,
      { companyId: "company-one", workId: "work-one", expectedRowVersion: 2 });
  });

  it("keeps a saved-work drawer from submitting while a page holds the edit lease", async () => {
    await expect(new DrawingRevisionWorkService(client).submitPrincipal("work-one", verified,
      { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: "drawer-submit", fromSavedWork: true }))
      .rejects.toMatchObject({ code: "WORKBENCH_EDIT_LOCK_REQUIRED" });
    expect(mocks.reviewCreate).not.toHaveBeenCalled();
  });

  it("accepts a saved-work drawer submission on an idle drawing and releases its lease", async () => {
    const queryOne = vi.mocked(client.queryOne);
    const normal = queryOne.getMockImplementation()!;
    let acquiredTokenHash: unknown;
    queryOne.mockImplementation(async (sql, params) => {
      if (sql.includes("INSERT INTO ai_pdm_core.workbench_edit_leases")) {
        acquiredTokenHash = (params as Record<string, unknown>).tokenHash;
        return { generation: 5 } as never;
      }
      if (sql.includes("FROM ai_pdm_core.workbench_edit_leases")) return {
        holder_user_id: "profile-one", session_hash: proofHash("drawing-session-test"), token_hash: acquiredTokenHash,
        generation: 5, expires_at: "2099-01-01T00:00:00Z", active: true
      } as never;
      return normal(sql, params);
    });
    try {
      await expect(new DrawingRevisionWorkService(client).submitPrincipal("work-one", verified,
        { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: "drawer-idle", fromSavedWork: true }))
        .resolves.toMatchObject({ requestId: "request-one" });
      expect(client.execute).toHaveBeenCalledWith(expect.stringContaining("SET expires_at=clock_timestamp()"),
        expect.objectContaining({ generation: 5, tokenHash: acquiredTokenHash }));
    } finally { queryOne.mockImplementation(normal); }
  });

  it.each([null, { ...proof, generation: 2 }])("refuses a workspace submission with a missing or stale lease", async pageProof => {
    await expect(new DrawingRevisionWorkService(client).submitPrincipal("work-one", verified,
      { contractToken: "contract-one", expectedRowVersion: 2, idempotencyKey: "workspace-submit", proof: pageProof }))
      .rejects.toMatchObject({ code: "WORKBENCH_EDIT_LOCK_REQUIRED" });
    expect(mocks.reviewCreate).not.toHaveBeenCalled();
  });

  it("allows AAL1 drawing submission only after the published permission decision", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    const result = await new DrawingRevisionWorkService(client).submitPrincipal(
      "work-one", verified, { contractToken: "contract-one",
        expectedRowVersion: 2, proof, idempotencyKey: "submit-one" });
    expect(result.requestId).toBe("request-one");
    expect(mocks.evaluate).toHaveBeenCalledWith(client, verified, [
      { permissionKind: "action", permissionCode: "numbering.candidate.review.submit", resourceGroup: "drawing" }
    ]);
    expect(mocks.selectPrincipalReviewer).toHaveBeenCalledWith(client,
      { companyId: "company-one", ownerUserId: "profile-one", resourceGroup: "drawing",
        resourceGroups: ["drawing"] });
  });

  it("submits through the principal reviewer and v2 package without legacy role selection", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    const result = await new DrawingRevisionWorkService(client).submitPrincipal(
      "work-one", verified, { contractToken: "contract-one",
        expectedRowVersion: 2, proof, idempotencyKey: "submit-one" });
    expect(result).toEqual({ requestId: "request-one", reviewCycleId: "cycle-one",
      rowVersion: 1 });
    expect(mocks.readWork).toHaveBeenCalledWith(client, "company-one", "work-one", true);
    expect(mocks.selectPrincipalReviewer).toHaveBeenCalledWith(client,
      { companyId: "company-one", ownerUserId: "profile-one", resourceGroup: "drawing",
        resourceGroups: ["drawing"] });
    expect(mocks.selectLegacyReviewer).not.toHaveBeenCalled();
    expect(mocks.buildReviewPackage).toHaveBeenCalledWith(client,
      expect.objectContaining({ companyId: "company-one",
        requestKind: "drawing_revision", workId: "work-one" }));
    expect(mocks.reviewCreate).toHaveBeenCalledWith(client,
      expect.objectContaining({ reviewerUserId: "reviewer-principal-profile",
        snapshotHash: "review-package-hash" }));
  });
  it("seals PostgreSQL adapter timestamps as JSON strings before computing the review decision hash", async () => {
    const original = vi.mocked(client.query).getMockImplementation()!;
    vi.mocked(client.query).mockImplementation(async (sql, params) => {
      if (sql.includes("FROM drawing_recognition_sessions")) return [{ id: "session-date", status: "complete", warning_count: 0, error_code: null, error_summary: null }] as never;
      if (sql.includes("SELECT source_id, adapter_code")) return [{ source_id: "source-date", adapter_code: "cad.v1", status: "complete", diagnostics_json: [], completed_at: new Date("2026-12-08T00:00:00.000Z") }] as never;
      return original(sql, params);
    });
    try {
      mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
      await new DrawingRevisionWorkService(client).submitPrincipal("work-one", verified,
        { contractToken: "contract-one", expectedRowVersion: 2, proof, idempotencyKey: "submit-postgres-date" });
      const basis = mocks.buildReviewPackage.mock.calls.at(-1)![1].decisionBasis;
      expect(basis.payload.dev130RecognitionSnapshot.adapters[0].completed_at).toBe("2026-12-08T00:00:00.000Z");
      expect(reviewDecisionBasisHash(basis)).toBe(reviewDecisionBasisHash(JSON.parse(JSON.stringify(basis))));
    } finally { vi.mocked(client.query).mockImplementation(original); }
  });

  it("rejects a manufacturing transfer after inspection even if the drawing version did not change", async () => {
    const work = { ...await mocks.readWork(), target_label: "1", target_minor: 0 };
    mocks.readInspectionWorks.mockResolvedValueOnce(new Map([["work-one", work]]));
    const service = new DrawingRevisionWorkService(client);
    const [result] = await service.checkSubmissions(["work-one"], verified, vi.fn().mockReturnValue({ allowed: true }));
    expect(result.check?.formal).toBe(true);
    expect(result.check?.basis).toBeTruthy();
    const query = vi.mocked(client.query);
    const normal = query.getMockImplementation()!;
    query.mockImplementation(async (sql, params) => sql.includes("link.link_type = 'primary_manufacturing'")
      ? [{ id: "part-two", number: "A0001-P02", record_status: "Released" }] as never : normal(sql, params));
    try {
      mocks.readWork.mockResolvedValueOnce(work);
      await expect(service.submitPrincipal("work-one", verified, { proof, expectedRowVersion: 2,
        contractToken: "contract-one", idempotencyKey: "changed-member", checkedBasis: result.check?.basis }))
        .rejects.toMatchObject({ status: 409, message: "送審內容已變更，請重新檢查" });
      expect(mocks.reviewCreate).not.toHaveBeenCalled();
      expect(mocks.buildReviewPackage).not.toHaveBeenCalled();
    } finally { query.mockImplementation(normal); }
  });

  it("freezes the mapped master and requires a publish-capable reviewer for major submission", async () => {
    const lifecycle = { intent: "production_release" as const,
      masterId: "drawing-master-one", masterStatus: "Draft",
      masterHash: "a".repeat(64), formalRowVersion: null };
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one",
      drawing_id: "drawing-one", id: "work-one", revision_id: "revision-one",
      predecessor_revision_id: null, target_claim_id: "claim-one",
      proposed_payload: {}, target_label: "1", target_major: 1, target_minor: 0,
      row_version: 2, handling: "owner" });
    mocks.readMasterLifecycleBasis.mockResolvedValueOnce(lifecycle);
    await new DrawingRevisionWorkService(client).submitPrincipal(
      "work-one", verified, { contractToken: "contract-one",
        expectedRowVersion: 2, proof, idempotencyKey: "submit-major" });
    expect(mocks.readMasterLifecycleBasis).toHaveBeenCalledWith(client, {
      companyId: "company-one", drawingId: "drawing-one", targetMinor: 0,
      required: true
    });
    expect(mocks.selectPrincipalReviewer).toHaveBeenCalledWith(client, {
      companyId: "company-one", ownerUserId: "profile-one", requirePublish: true,
      resourceGroup: "drawing", resourceGroups: ["drawing"]
    });
    const packageInput = mocks.buildReviewPackage.mock.calls[0]?.[1] as {
      decisionBasis: { payload: Record<string, unknown>; hash: string;
        revisionId: string; claimId: string; lifecycle: typeof lifecycle; workRowVersion: number };
    };
    expect(packageInput.decisionBasis.lifecycle).toEqual(lifecycle);
    expect(mocks.sealBatch).toHaveBeenCalledWith(expect.anything(), [{ partId: "part-one", masterStatus: "Released" }]);
    expect(mocks.reviewCreate).toHaveBeenCalledWith(client, expect.objectContaining({
      snapshotPayload: expect.objectContaining({ schemaVersion: "pdm-review-package-v3" })
    }));
    expect(packageInput.decisionBasis.workRowVersion).toBe(2);
    expect(packageInput.decisionBasis.hash).toBe(reviewDecisionBasisHash({
      payload: packageInput.decisionBasis.payload,
      revisionId: "revision-one", claimId: "claim-one", lifecycle, workRowVersion: 2
    }));
  });

  it("submits an exact RD-branch void through a principal reviewer and v2 package", async () => {
    const rowKey = "cw_11111111-1111-4111-8111-111111111111";
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readSourceState.mockResolvedValueOnce({
      drawing_id: "drawing-one", branch_id: "branch-one",
      data_layer: "drawing_rd", handling: "none", work_id: null,
      branch_status: "open", latest_approved_revision_id: "revision-one",
      revision_id: "revision-one", revision: "1.1", row_version: 2
    });
    const result = await new DrawingRevisionWorkService(client).requestVoidPrincipal(
      "branch-one", rowKey, verified, { contractToken: "contract-one",
        expectedRowVersion: 2, idempotencyKey: "void-one" });
    expect(result).toEqual({ requestId: "request-one", reviewCycleId: "cycle-one",
      rowVersion: 1 });
    expect(mocks.readSourceState).toHaveBeenCalledWith(client, "company-one",
      "11111111-1111-4111-8111-111111111111", true);
    expect(mocks.selectPrincipalReviewer).toHaveBeenCalledWith(client,
      { companyId: "company-one", ownerUserId: "profile-one", resourceGroup: "drawing",
        resourceGroups: ["drawing"] });
    expect(mocks.selectLegacyReviewer).not.toHaveBeenCalled();
    expect(mocks.buildReviewPackage).toHaveBeenCalledWith(client,
      expect.objectContaining({ companyId: "company-one",
        requestKind: "drawing_rd_void", branchId: "branch-one", workId: null }));
    expect(mocks.reviewCreate).toHaveBeenCalledWith(client,
      expect.objectContaining({ reviewerUserId: "reviewer-principal-profile",
        snapshotHash: "review-package-hash" }));
    expect(mocks.runPrincipal).toHaveBeenCalledWith(client, verified,
      expect.objectContaining({ command: "drawing.void",
        effectKey: "drawing-branch:branch-one:void" }), expect.any(Function));
  });

  it("rejects an stale or cross-branch void before reviewer selection or writes", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readSourceState.mockResolvedValueOnce({
      drawing_id: "drawing-one", branch_id: "branch-other",
      data_layer: "drawing_rd", handling: "none", work_id: null,
      branch_status: "open", latest_approved_revision_id: "revision-one",
      revision_id: "revision-one", row_version: 2
    });
    await expect(new DrawingRevisionWorkService(client).requestVoidPrincipal(
      "branch-one", "cw_11111111-1111-4111-8111-111111111111", verified,
      { contractToken: "contract-one", expectedRowVersion: 2,
        idempotencyKey: "void-one" })).rejects.toMatchObject({ status: 409 });
    expect(mocks.selectPrincipalReviewer).not.toHaveBeenCalled();
    expect(mocks.reviewCreate).not.toHaveBeenCalled();
    expect(client.execute).not.toHaveBeenCalled();
  });

  it("allows an AAL1 RD-void request after the published permission decision", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readSourceState.mockResolvedValueOnce({
      drawing_id: "drawing-one", branch_id: "branch-one",
      data_layer: "drawing_rd", handling: "none", work_id: null,
      branch_status: "open", latest_approved_revision_id: "revision-one",
      revision_id: "revision-one", revision: "1.1", row_version: 2
    });
    await expect(new DrawingRevisionWorkService(client).requestVoidPrincipal(
      "branch-one", "cw_11111111-1111-4111-8111-111111111111", verified,
      { contractToken: "contract-one", expectedRowVersion: 2,
        idempotencyKey: "void-one" })).resolves.toMatchObject({ requestId: "request-one" });
    expect(mocks.evaluate).toHaveBeenCalledWith(client, verified, [
      { permissionKind: "action", permissionCode: "numbering.draft.obsolete", resourceGroup: "drawing" }
    ]);
  });

  it("rejects a review assigned to another profile before principal drawing effects", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.reviewGet.mockResolvedValueOnce({
      requestKind: "drawing_revision", reviewerUserId: "profile-other",
      requestStatus: "pending", rowVersion: 1, workId: "work-one"
    });
    await expect(new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "decision-one" }))
      .rejects.toMatchObject({ status: 409 });
    expect(mocks.beginApproval).not.toHaveBeenCalled();
    expect(mocks.formalize).not.toHaveBeenCalled();
  });

  it("returns the assigned v1 drawing without approving any context part", async () => {
    const snapshotPayload = { payload: { note: "original" }, revisionId: "revision-one", claimId: "claim-one" };
    mocks.reviewGet.mockResolvedValueOnce({ id: "request-one", requestKind: "drawing_revision",
      reviewerUserId: "profile-one", requestStatus: "pending", rowVersion: 1, entityType: "drawing",
      companyId: "company-one", canonicalEntityId: "drawing-one", branchId: "branch-one",
      workId: "work-one", snapshotPayload, snapshotHash: dev087RequestHash(snapshotPayload) });
    mocks.parsePackage.mockReturnValueOnce({ kind: "legacy", value: snapshotPayload });
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]).mockResolvedValueOnce(
      ["approval.inbox.view", "approval.request.decide", "pdm.model.review"].map(permissionCode =>
        ({ permissionCode, principalId: "principal-one", allowed: true })));
    vi.mocked(client.query).mockResolvedValueOnce([{ code: "A0001-M01", revision_id: "revision-one" }]);
    const actor = { ...verified, session: { ...verified.session, principalId: "principal-one" } };
    const result = await new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "return_for_correction", actor, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "return-legacy" });
    expect(result).toEqual({ acknowledged: true });
    expect(mocks.appendTrace).toHaveBeenCalledOnce();
    expect(mocks.recordTerminalReceipt).toHaveBeenCalledOnce();
    expect(mocks.formalize).not.toHaveBeenCalled();
    expect(mocks.publishBatch).not.toHaveBeenCalled();
  });

  it("requires a v2 review package before drawing approval", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.parsePackage.mockReturnValueOnce({ kind: "legacy" });
    await expect(new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "decision-one" }))
      .rejects.toMatchObject({ status: 409 });
    expect(mocks.verifyPackage).not.toHaveBeenCalled();
    expect(mocks.formalize).not.toHaveBeenCalled();
  });

  it("approves the exact legacy v2 minor basis without publishing its context parts", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.verifyPackage.mockReturnValueOnce({
      schemaVersion: "pdm-review-package-v2",
      targets: [
        { targetKey: "drawing:drawing-one", scope: "submitted" },
        { targetKey: "part:part-one", scope: "context_only" },
        { targetKey: "part:part-two", scope: "context_only" }
      ],
      requestKind: "drawing_revision", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_revision_work",
        hash: dev087RequestHash({ payload: {}, revisionId: "revision-one", claimId: null }) }
    });
    const result = await new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "decision-one" });
    expect(result).toEqual({ acknowledged: true });
    expect(mocks.assertPackageRecognition).toHaveBeenCalled();
    expect(mocks.assertFormalizationAllowed).toHaveBeenCalledWith(client,
      expect.objectContaining({ owner_user_id: "profile-one" }));
    expect(mocks.formalize).toHaveBeenCalledWith(client,
      expect.objectContaining({ companyId: "company-one" }));
    expect(mocks.recordTerminalReceipt).toHaveBeenCalled();
    expect(mocks.selectLegacyReviewer).not.toHaveBeenCalled();
    expect(mocks.readMasterLifecycleBasis).not.toHaveBeenCalled();
    expect(mocks.validateBatch).not.toHaveBeenCalled();
    expect(mocks.publishBatch).not.toHaveBeenCalled();
    expect(mocks.evaluate).toHaveBeenCalledTimes(1);
  });

  it("freezes the locked work counter even for a truly unmapped minor submission", async () => {
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one", drawing_id: "drawing-one", id: "work-one",
      revision_id: "revision-one", predecessor_revision_id: null, target_claim_id: "claim-one", proposed_payload: {},
      target_label: "1.1", target_major: 1, target_minor: 1, row_version: 2, handling: "owner" });
    mocks.readMasterLifecycleBasis.mockResolvedValueOnce(null);
    await new DrawingRevisionWorkService(client).submitPrincipal("work-one", verified, {
      contractToken: "contract-one", expectedRowVersion: 2, proof, idempotencyKey: "submit-unmapped-minor" });
    const input = mocks.buildReviewPackage.mock.calls[0]?.[1];
    expect(input.decisionBasis).toMatchObject({ workRowVersion: 2 });
    expect(input.decisionBasis.lifecycle).toBeUndefined();
    expect(input.decisionBasis.hash).toBe(reviewDecisionBasisHash({ payload: input.decisionBasis.payload,
      revisionId: "revision-one", claimId: "claim-one", workRowVersion: 2 }));
  });

  it("requires a frozen master lifecycle basis for an old major package before any approval effect", async () => {
    mocks.evaluate.mockResolvedValue([{ allowed: true }]);
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one", drawing_id: "drawing-one",
      id: "work-one", revision_id: "revision-one", predecessor_revision_id: null,
      target_claim_id: null, proposed_payload: {}, target_label: "1", target_major: 1,
      target_minor: 0, row_version: 2, handling: "owner" });
    mocks.verifyPackage.mockReturnValueOnce({ requestKind: "drawing_revision", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_revision_work", hash: dev087RequestHash({ payload: {}, revisionId: "revision-one", claimId: null }) } });
    await expect(new DrawingRevisionWorkService(client).decidePrincipal("request-one", "approve", verified,
      { contractToken: "contract-one", expectedRowVersion: 1, idempotencyKey: "old-major" }))
      .rejects.toMatchObject({ code: "WORKBENCH_REVIEW_PACKAGE_INVALID", status: 409 });
    expect(mocks.beginApproval).not.toHaveBeenCalled();
    expect(mocks.formalize).not.toHaveBeenCalled();
    expect(mocks.recordTerminalReceipt).not.toHaveBeenCalled();
  });

  it("rechecks publish authority and the frozen master before adopting a major", async () => {
    const lifecycle = { intent: "production_release" as const,
      masterId: "drawing-master-one", masterStatus: "Draft",
      masterHash: "b".repeat(64), formalRowVersion: null };
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one",
      drawing_id: "drawing-one", id: "work-one", revision_id: "revision-one",
      predecessor_revision_id: "revision-zero", target_claim_id: "claim-one",
      proposed_payload: {}, target_label: "2", target_major: 2, target_minor: 0,
      row_version: 2, handling: "review_owner" });
    mocks.readMasterLifecycleBasis.mockResolvedValueOnce(lifecycle);
    mocks.verifyPackage.mockReturnValueOnce({
      requestKind: "drawing_revision", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_revision_work", lifecycle, workRowVersion: 2,
        hash: reviewDecisionBasisHash({
          payload: {}, revisionId: "revision-one", claimId: "claim-one",
          lifecycle, workRowVersion: 2
        }) }
    });
    await new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "approve-major" });
    expect(mocks.evaluate).toHaveBeenNthCalledWith(2, client, verified, [
      { permissionKind: "action", permissionCode: "numbering.publish", resourceGroup: "drawing" }
    ]);
    expect(mocks.formalize).toHaveBeenCalledWith(client,
      expect.objectContaining({ companyId: "company-one",
        lifecycleBasis: lifecycle, expectedWorkRowVersion: 2 }));
  });

  it("leaves a major review unchanged when publish authority is revoked", async () => {
    const lifecycle = { intent: "production_release" as const,
      masterId: "drawing-master-one", masterStatus: "Draft",
      masterHash: "c".repeat(64), formalRowVersion: null };
    mocks.evaluate.mockReset()
      .mockResolvedValueOnce([{ allowed: true }])
      .mockResolvedValueOnce([{ allowed: false }]);
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one",
      drawing_id: "drawing-one", id: "work-one", revision_id: "revision-one",
      predecessor_revision_id: "revision-zero", target_claim_id: "claim-one",
      proposed_payload: {}, target_label: "2", target_major: 2, target_minor: 0,
      row_version: 2, handling: "review_owner" });
    mocks.verifyPackage.mockReturnValueOnce({
      requestKind: "drawing_revision", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_revision_work", lifecycle, workRowVersion: 2,
        hash: reviewDecisionBasisHash({
          payload: {}, revisionId: "revision-one", claimId: "claim-one",
          lifecycle, workRowVersion: 2
        }) }
    });
    await expect(new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "approve-major-denied" }))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.beginApproval).not.toHaveBeenCalled();
    expect(mocks.readMasterLifecycleBasis).not.toHaveBeenCalled();
    expect(mocks.formalize).not.toHaveBeenCalled();
    expect(mocks.recordTerminalReceipt).not.toHaveBeenCalled();
  });

  it("rejects stale formal-master evidence before approval writes", async () => {
    const frozen = { intent: "production_release" as const,
      masterId: "drawing-master-one", masterStatus: "Draft",
      masterHash: "d".repeat(64), formalRowVersion: null };
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one",
      drawing_id: "drawing-one", id: "work-one", revision_id: "revision-one",
      predecessor_revision_id: "revision-zero", target_claim_id: "claim-one",
      proposed_payload: {}, target_label: "2", target_major: 2, target_minor: 0,
      row_version: 2, handling: "review_owner" });
    mocks.readMasterLifecycleBasis.mockResolvedValueOnce({
      ...frozen, masterStatus: "Active", masterHash: "e".repeat(64)
    });
    mocks.verifyPackage.mockReturnValueOnce({
      requestKind: "drawing_revision", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_revision_work", lifecycle: frozen, workRowVersion: 2,
        hash: reviewDecisionBasisHash({
          payload: {}, revisionId: "revision-one", claimId: "claim-one",
          lifecycle: frozen, workRowVersion: 2
        }) }
    });
    await expect(new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "approve-major-stale" }))
      .rejects.toMatchObject({ status: 409 });
    expect(mocks.beginApproval).not.toHaveBeenCalled();
    expect(mocks.formalize).not.toHaveBeenCalled();
    expect(mocks.recordTerminalReceipt).not.toHaveBeenCalled();
  });

  it.each([undefined, 1])("rejects missing or drifted lifecycle work counter %s before approval effects", async counter => {
    const lifecycle = { intent: "production_release" as const, masterId: "drawing-master-one", masterStatus: "Draft",
      masterHash: "a".repeat(64), formalRowVersion: null };
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one", drawing_id: "drawing-one", id: "work-one",
      revision_id: "revision-one", predecessor_revision_id: null, target_claim_id: "claim-one", proposed_payload: {},
      target_label: "1", target_major: 1, target_minor: 0, row_version: 2, handling: "review_owner" });
    mocks.verifyPackage.mockReturnValueOnce({ requestKind: "drawing_revision", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_revision_work", lifecycle, ...(counter === undefined ? {} : { workRowVersion: counter }),
        hash: reviewDecisionBasisHash({ payload: {}, revisionId: "revision-one", claimId: "claim-one", lifecycle, workRowVersion: counter }) } });
    await expect(new DrawingRevisionWorkService(client).decidePrincipal("request-one", "approve", verified, {
      contractToken: "contract-one", expectedRowVersion: 1, idempotencyKey: "counter-major-" + counter }))
      .rejects.toMatchObject({ status: 409, code: counter === undefined ? "WORKBENCH_REVIEW_PACKAGE_INVALID" : "WORKBENCH_SNAPSHOT_DRIFT" });
    expect(mocks.beginApproval).not.toHaveBeenCalled(); expect(mocks.formalize).not.toHaveBeenCalled();
  });

  it("checks publish but rejects a historical later-major package without its frozen lifecycle basis", async () => {
    const payload = {};
    const hash = dev087RequestHash({ payload, revisionId: "revision-one",
      claimId: "claim-one" });
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one",
      drawing_id: "drawing-one", id: "work-one", revision_id: "revision-one",
      predecessor_revision_id: "revision-zero", target_claim_id: "claim-one",
      proposed_payload: payload, target_label: "2", target_major: 2, target_minor: 0,
      row_version: 2, handling: "review_owner" });
    mocks.verifyPackage.mockReturnValueOnce({
      requestKind: "drawing_revision", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_revision_work", hash }
    });
    await expect(new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "approve-major-v1" }))
      .rejects.toMatchObject({ code: "WORKBENCH_REVIEW_PACKAGE_INVALID", status: 409 });
    expect(mocks.evaluate).toHaveBeenNthCalledWith(2, client, verified, [
      { permissionKind: "action", permissionCode: "numbering.publish", resourceGroup: "drawing" }
    ]);
    expect(mocks.readMasterLifecycleBasis).not.toHaveBeenCalled();
    expect(mocks.beginApproval).not.toHaveBeenCalled();
    expect(mocks.formalize).not.toHaveBeenCalled();
    expect(mocks.recordTerminalReceipt).not.toHaveBeenCalled();
  });

  it("approves an assigned v2 RD-void review only against the locked branch basis", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.reviewGet.mockResolvedValueOnce({
      id: "request-one", companyId: "company-one",
      requestKind: "drawing_rd_void", reviewerUserId: "profile-one",
      requestStatus: "pending", rowVersion: 1, workId: null,
      branchId: "branch-one", canonicalEntityId: "drawing-one",
      snapshotPayload: {}, snapshotHash: "package-hash"
    });
    const basis = { drawingId: "drawing-one", branchId: "branch-one",
      revisionId: "revision-one", revision: "1.1" };
    mocks.verifyPackage.mockReturnValueOnce({
      requestKind: "drawing_rd_void", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_rd_void", revisionId: "revision-one",
        hash: dev087RequestHash(basis) }
    });
    vi.mocked(client.queryOne).mockResolvedValueOnce({
      drawing_id: "drawing-one", branch_id: "branch-one",
      revision_id: "revision-one", revision: "1.1",
      branch_status: "open", latest_approved_revision_id: "revision-one"
    });
    const result = await new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "decision-void" });
    expect(result).toEqual({ acknowledged: true });
    expect(mocks.beginApproval).toHaveBeenCalled();
    expect(mocks.assertPackageRecognition).toHaveBeenCalled();
    expect(vi.mocked(client.execute).mock.calls.map(([sql]) => sql)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("UPDATE drawing_rd_branches"),
        expect.stringContaining("DELETE FROM canonical_workbench_states")
      ]));
    expect(mocks.recordTerminalReceipt).toHaveBeenCalled();
    expect(mocks.formalize).not.toHaveBeenCalled();
  });

  it("rejects an RD-void approval when the branch basis has changed", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.reviewGet.mockResolvedValueOnce({
      id: "request-one", companyId: "company-one",
      requestKind: "drawing_rd_void", reviewerUserId: "profile-one",
      requestStatus: "pending", rowVersion: 1, workId: null,
      branchId: "branch-one", canonicalEntityId: "drawing-one",
      snapshotPayload: {}, snapshotHash: "package-hash"
    });
    mocks.verifyPackage.mockReturnValueOnce({
      requestKind: "drawing_rd_void", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_rd_void", revisionId: "revision-one",
        hash: dev087RequestHash({ drawingId: "drawing-one",
          branchId: "branch-one", revisionId: "revision-one", revision: "1.1" }) }
    });
    vi.mocked(client.queryOne).mockResolvedValueOnce({
      drawing_id: "drawing-one", branch_id: "branch-one",
      revision_id: "revision-two", revision: "1.2",
      branch_status: "open", latest_approved_revision_id: "revision-two"
    });
    await expect(new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "approve", verified, { contractToken: "contract-one",
        expectedRowVersion: 1, idempotencyKey: "decision-void" }))
      .rejects.toMatchObject({ status: 409 });
    expect(vi.mocked(client.execute).mock.calls.some(([sql]) =>
      sql.includes("UPDATE drawing_rd_branches"))).toBe(false);
  });

  it("returns an RD-void review without changing the historical branch", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.reviewGet.mockResolvedValueOnce({
      id: "request-one", companyId: "company-one",
      requestKind: "drawing_rd_void", reviewerUserId: "profile-one",
      requestStatus: "pending", rowVersion: 1, workId: null,
      branchId: "branch-one", canonicalEntityId: "drawing-one",
      snapshotPayload: {}, snapshotHash: "package-hash"
    });
    mocks.verifyPackage.mockReturnValueOnce({
      requestKind: "drawing_rd_void", primaryTargetKey: "drawing:drawing-one",
      decisionBasis: { kind: "drawing_rd_void", revisionId: "revision-one",
        hash: "basis-hash" }
    });
    const result = await new DrawingRevisionWorkService(client).decidePrincipal(
      "request-one", "return_for_correction", verified,
      { contractToken: "contract-one", expectedRowVersion: 1,
        idempotencyKey: "decision-void-return" });
    expect(result).toEqual({ acknowledged: true });
    expect(mocks.appendTrace).toHaveBeenCalled();
    expect(mocks.recordTerminalReceipt).toHaveBeenCalled();
    expect(vi.mocked(client.execute).mock.calls.map(([sql]) => sql)).toEqual(
      expect.arrayContaining([expect.stringContaining("handling = 'none'")]));
    expect(vi.mocked(client.execute).mock.calls.some(([sql]) =>
      sql.includes("UPDATE drawing_rd_branches"))).toBe(false);
  });

  it("rejects file removal by a previous editor before changing bindings or deleting bytes", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one",
      row_version: 2, handling: "owner", revision_id: "revision-one" });
    vi.mocked(client.queryOne).mockResolvedValueOnce({
      holder_user_id: "profile-one", session_hash: proofHash("drawing-session-test"),
      token_hash: proofHash(proof.token), active: true, generation: proof.generation + 1
    });
    await expect(new DrawingRevisionWorkService(client).removeFilePrincipal(
      "work-one", "binding-one", "v2-token", new Request("http://127.0.0.1/api/pdm/drawing-revision-works/work-one/files/binding-one", { method: "DELETE" }),
      { contractToken: "contract-one", expectedRowVersion: 2, proof, idempotencyKey: "remove-stale" }
    )).rejects.toMatchObject({ code: "WORKBENCH_EDIT_LOCK_REQUIRED" });
    expect(client.execute).not.toHaveBeenCalled();
    expect(mocks.deleteObject).not.toHaveBeenCalled();
  });

  it("commits a principal file tombstone before deleting owned storage bytes", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]);
    mocks.readWork.mockResolvedValueOnce({ owner_user_id: "profile-one",
      row_version: 2, handling: "owner", revision_id: "revision-one" });
    vi.mocked(client.queryOne).mockResolvedValueOnce({
      holder_user_id:"profile-one", session_hash:proofHash("drawing-session-test"), token_hash:proofHash(proof.token),
      active:true, generation:proof.generation
    }).mockResolvedValueOnce(null).mockResolvedValueOnce({
      file_binding_id: "binding-one", drawing_revision_id: "revision-one",
      source_file_asset_id: "asset-one", storage_key: "owned-file-key",
      linked_entity_type: "drawing_revision", linked_entity_id: "revision-one"
    });
    let committed = false;
    mocks.withVerified.mockImplementationOnce(async (_input, evaluate) => {
      const result = await evaluate(client, verified);
      committed = true;
      return result;
    });
    mocks.deleteObject.mockImplementationOnce(async () => {
      expect(committed).toBe(true);
    });
    const result = await new DrawingRevisionWorkService(client).removeFilePrincipal(
      "work-one", "binding-one", "v2-token", new Request("http://127.0.0.1:12000/api/pdm/drawing-revision-works/work-one/files/binding-one", { method: "DELETE" }), {
        contractToken: "contract-one", expectedRowVersion: 2,
        proof, idempotencyKey: "remove-one" });
    expect(result).toMatchObject({ removed: true, rowVersion: 3 });
    expect(mocks.runPrincipal).toHaveBeenCalledWith(client, verified,
      expect.objectContaining({ command: "drawing.file.remove" }), expect.any(Function));
    expect(mocks.deleteObject).toHaveBeenCalledWith("owned-file-key");
  });
});
