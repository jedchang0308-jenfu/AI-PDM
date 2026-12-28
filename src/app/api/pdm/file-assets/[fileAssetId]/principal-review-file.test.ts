import type { VerifiedJenfuPrincipalAppSession } from "@/lib/jenfu-principal-request-guard";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withVerified: vi.fn(), evaluate: vi.fn(), getReview: vi.fn(),
  getApprovalDetail: vi.fn(), queryOne: vi.fn(), parsePackage: vi.fn(), verifyPackage: vi.fn(),
  readObject: vi.fn(), metadata: vi.fn(), audit: vi.fn(), createDownload: vi.fn(), legacyAuthorization: vi.fn(),
  dynamic: vi.fn(), dynamicAuthorize: vi.fn(), recoverPreview: vi.fn(),
  readLatestPreview: vi.fn(), enqueuePreview: vi.fn(), isVerifiedLocalTestAdmin: vi.fn()
}));
const tx = { kind: "postgres", transactionScope: "postgres", queryOne: mocks.queryOne, query: vi.fn() };
vi.mock("@/lib/db-async-provider", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/db-async-provider")>(),
  getAsyncDatabaseClient: () => tx
}));
vi.mock("@/lib/jenfu-principal-http", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/jenfu-principal-http")>(),
  principalRequestInput: (token: string) => ({ token })
}));
vi.mock("@/lib/jenfu-principal-request-guard", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/jenfu-principal-request-guard")>(),
  withVerifiedJenfuPrincipalRequest: mocks.withVerified
}));
vi.mock("@/lib/jenfu-principal-permission-service", () => ({
  evaluatePrincipalWorkspacePermissionsInSnapshot: mocks.evaluate
}));
vi.mock("@/lib/local-test-admin", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/local-test-admin")>(),
  isVerifiedLocalTestAdmin: mocks.isVerifiedLocalTestAdmin
}));
vi.mock("@/lib/repositories/pdm-work-review-async-repository", () => ({
  PdmWorkReviewAsyncRepository: class { get = mocks.getReview; }
}));
vi.mock("@/lib/repositories/approval-platform-async-repository", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/repositories/approval-platform-async-repository")>(),
  AsyncApprovalPlatformRepository: class { getRequestDetail = mocks.getApprovalDetail; }
}));
vi.mock("@/lib/pdm-review-package-contract", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-review-package-contract")>(),
  parseReviewPackageSnapshot: mocks.parsePackage
}));
vi.mock("@/lib/pdm-review-package", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-review-package")>(),
  verifyReviewPackageIntegrity: mocks.verifyPackage
}));
vi.mock("@/lib/file-storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/file-storage")>(),
  storagePointerFromRecord: () => ({ key: "object-one" }),
  createFileStorageServiceForPointer: () => ({ readObject: mocks.readObject, getObjectMetadata: mocks.metadata, createDownloadUrl: mocks.createDownload })
}));
vi.mock("@/lib/auth-async", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/auth-async")>(),
  requirePdmRouteAuthorizationAsync: mocks.legacyAuthorization
}));

vi.mock("@/lib/storage-access-audit", () => ({ auditStorageAccess: mocks.audit }));
vi.mock('@/lib/principal-resource-capability', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/principal-resource-capability')>(),
  isDynamicRolePolicyInSnapshot: mocks.dynamic,
  authorizeDynamicResourceCapabilityInSnapshot: mocks.dynamicAuthorize
}));
vi.mock("@/lib/preview-derivatives", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/preview-derivatives")>(),
  recoverStalePreviewJobsAsync: mocks.recoverPreview,
  readLatestPreviewJobForSourceAsync: mocks.readLatestPreview,
  enqueuePreviewJobForSourceAsync: mocks.enqueuePreview
}));
import { GET } from "@/app/api/pdm/file-assets/[fileAssetId]/route";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import {reviewDecisionBasisHash,reviewPackageHash,reviewPackageWorkspaceEvidenceHash} from "@/lib/pdm-review-package";
import type {ReviewPackageWorkspaceSnapshot} from "@/lib/pdm-review-package-contract";

function request(context = "review_package") {
  const header = Buffer.from(JSON.stringify({
    type: "JENFU-AI-PDM-PRINCIPAL", version: 2
  })).toString("base64url");
  const query = new URLSearchParams({ context,
    contextId: context === "drawing_revision_work" ? "work-one" :
      context === "approval_evidence" ? "approval-one" : "drawing-one",
    bindingId: "binding-one" });
  if (context === "review_package") query.set("reviewRequestId", "review-one");
  return new Request(`https://pdm.example/api/pdm/file-assets/asset-one?${query}`, {
    headers: { cookie: `__session=${header}.payload.signature` }
  });
}
function previewRequest(context = "drawing_attachment") {
  const url = new URL(request(context).url);
  url.searchParams.set("preview", "1");
  return new Request(url, { headers: request(context).headers });
}
const params = { params: Promise.resolve({ fileAssetId: "asset-one" }) };
const session: VerifiedJenfuPrincipalAppSession = {
  contractVersion: "jenfu.ai-pdm-session.v2", appId: "ai-pdm", sessionId: "review-file-login",
  identityIssuer: "https://issuer.example.test", identitySubject: "subject-one",
  principalId: "principal-one", employeeId: "employee-one", authEpoch: 0,
  profileVersion: 1, accountLifecycleVersion: 1, assuranceLevel: "aal1",
  authenticatedAt: "2026-12-11T00:00:00.000Z", issuedAt: "2026-12-11T00:00:00.000Z",
  expiresAt: "2026-12-11T01:00:00.000Z"
};

const source = { id: "asset-one", company_id: "company-one",
  linked_entity_id: "drawing-one", linked_entity_type: 'drawing_revision', content_hash: createHash("sha256").update("review-file").digest("hex"),
  storage_provider: "test", storage_key: "object-one",
  file_name: "drawing.pdf", file_ext: "pdf", mime_type: "application/pdf", file_size: 11 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isVerifiedLocalTestAdmin.mockReturnValue(false);
  mocks.dynamic.mockResolvedValue(false);
  mocks.dynamicAuthorize.mockResolvedValue(null);
  mocks.recoverPreview.mockResolvedValue(undefined);
  mocks.readLatestPreview.mockResolvedValue(null);
  mocks.enqueuePreview.mockResolvedValue(undefined);
  mocks.audit.mockResolvedValue(undefined);
  mocks.createDownload.mockResolvedValue({ provider:"local_repository", bucket:null, key:"object-one",
    mode:"server_stream", url:null, expiresAt:null, expiresInSeconds:0,
    authorizationHeaderRequired:true, auditRequired:true });
  mocks.withVerified.mockImplementation(async (_input, evaluate) => evaluate(tx, {
    profile: { pdmUserId: "profile-one", companyId: "company-one" },
    session
  }));
  mocks.evaluate.mockResolvedValue([{ allowed: true }, { allowed: true }]);
  mocks.getReview.mockResolvedValue({ requestKind: "drawing_revision",
    reviewerUserId: "profile-one", requestStatus: "pending", snapshotPayload: {},
    snapshotHash: "package-hash" });
  mocks.getApprovalDetail.mockResolvedValue({ companyId: "company-one",
    actionCode: "numbering.candidate_bundle_review",
    impactSnapshots: [{ snapshot: { candidateRevisions: [
      { files: [{ sourceFileAssetId: "asset-one" }] }
    ] } }] });
  mocks.parsePackage.mockReturnValue({ kind: "v2" });
  mocks.queryOne.mockImplementation(async (sql) => String(sql).includes("SELECT snapshot_payload")
    ? { snapshot_payload: {}, snapshot_hash: "package-hash" } : source);
  mocks.verifyPackage.mockReturnValue({ targets: [{ targetKey: "drawing:drawing-one",
    workspace: { files: [{ bindingId: "binding-one", sourceFileAssetId: "asset-one",
      contentHash: createHash("sha256").update("review-file").digest("hex") }], attachments: [] } }] });
  mocks.readObject.mockResolvedValue(Buffer.from("review-file"));
  mocks.metadata.mockResolvedValue({ bytes: 11 });
});

describe("principal review package file read", () => {
  it.each([
    { context: "review_package", frozenId: "asset-one", status: 200 },
    { context: "review_package", frozenId: "another-asset", status: 404 },
    { context: "part_attachment", frozenId: "asset-one", status: 404 },
  ])("serves proposed upload bytes only in the assigned review: %j", async ({context, frozenId, status}) => {
    const addition = { id: frozenId, name: "sheet.pdf", fileName: "sheet.pdf", revision: "", hash: source.content_hash, category: "other" };
    const file = { bindingId: source.id, sourceFileAssetId: source.id, contentHash: source.content_hash };
    mocks.getReview.mockResolvedValue({ requestKind: "part_change", canonicalEntityId: "part-one", workId: "work-one",
      reviewerUserId: "profile-one", requestStatus: "pending", snapshotPayload: {}, snapshotHash: "package-hash" });
    mocks.verifyPackage.mockReturnValue({ decisionBasis: { payload: { attachmentAdditions: [addition] } },
      targets: [{ targetKey: "part:part-one", workspace: { files: [], attachments: [file] } }] });
    mocks.queryOne.mockImplementation(async (sql, input) => {
      if (sql.includes("SELECT snapshot_payload")) return { snapshot_payload: {}, snapshot_hash: "package-hash" };
      if (sql.includes("upload_work.proposed_payload->'attachmentAdditions'") && input.uploadWorkId === "work-one" &&
          input.uploadHash === source.content_hash && input.uploadCategory === "other" && input.companyId === "company-one") {
        return { ...source, linked_entity_type: "part_number", linked_entity_id: "part-one", document_category: "other" };
      }
      return null;
    });
    const original = request(context);
    const url = new URL(original.url);
    url.searchParams.set("contextId", "part-one");
    url.searchParams.set("bindingId", source.id);
    const response = await GET(new Request(url, {headers: original.headers}), params);
    expect(response.status).toBe(status);
    if (status === 200) expect(await response.text()).toBe("review-file");
    else expect(mocks.readObject).not.toHaveBeenCalled();
  });
  it.each([
    { context: "review_package", frozenId: "asset-one", status: 200 },
    { context: "review_package", frozenId: "another-asset", status: 404 },
    { context: "part_attachment", frozenId: "asset-one", status: 404 },
  ])("reads a deleted file only for its pending restoration: %j", async ({context, frozenId, status}) => {
    const archived = { ...source, linked_entity_type: "part_number", linked_entity_id: "part-one", document_category: "other" };
    const change = { id: frozenId, name: "drawing.pdf", hash: source.content_hash, reason: "restore", category: "other", deletedAt: "125.000000" };
    const file = { bindingId: source.id, sourceFileAssetId: source.id, contentHash: source.content_hash };
    mocks.getReview.mockResolvedValue({ requestKind: "part_change", canonicalEntityId: "part-one", workId: "work-one",
      reviewerUserId: "profile-one", requestStatus: "pending", snapshotPayload: {}, snapshotHash: "package-hash" });
    mocks.verifyPackage.mockReturnValue({ decisionBasis: { payload: { attachmentRestorations: [change] } },
      targets: [{ targetKey: "part:part-one", workspace: { files: [], attachments: [file] } }] });
    mocks.queryOne.mockImplementation(async (sql, input) => {
      if (sql.includes("SELECT snapshot_payload")) return { snapshot_payload: {}, snapshot_hash: "package-hash" };
      return sql.includes("jsonb_array_elements(restoration_work.proposed_payload") && input.restorationWorkId === "work-one"
        && input.restorationDeletedAt === change.deletedAt && input.restorationHash === source.content_hash
        && input.restorationCategory === "other" && input.companyId === "company-one" ? archived : null;
    });
    const original = request(context);
    const url = new URL(original.url);
    url.searchParams.set("contextId", "part-one");
    url.searchParams.set("bindingId", source.id);
    const response = await GET(new Request(url, {headers: original.headers}), params);
    expect(response.status).toBe(status);
    if (status === 200) expect(await response.text()).toBe("review-file");
    else expect(mocks.readObject).not.toHaveBeenCalled();
  });
  it.each([
    { partReview: false, frozenType: "part", status: 404 },
    { partReview: true, frozenType: "drawing", status: 404 },
    { partReview: true, frozenType: "part", status: 200 }
  ])("checks the attachment's target in a formal drawing package ($partReview, $frozenType)", async test => {
    const file: ReviewPackageWorkspaceSnapshot["attachments"][number] = {
      id: source.id, bindingId: "binding-one", sourceFileAssetId: source.id, contentHash: source.content_hash,
      fileName: "attachment.pdf", displayName: null, role: "other", mimeType: "application/pdf",
      fileSize: 11, isPrimary: false, currentRevisionUpload: false, ordinal: 0
    };
    const workspace = (kind: "drawing" | "part", entityId: string, revisionId: string | null,
      attachments: ReviewPackageWorkspaceSnapshot["attachments"]): ReviewPackageWorkspaceSnapshot => ({
      kind, entityId, revisionId, identity: { code: kind === "drawing" ? "A0054-M01" : "A0054-P01",
        name: "review fixture", revision: revisionId ? "1" : null, purposeCode: kind === "drawing" ? "M" : null, purposeDescription: null },
      payload: {}, baselinePayload: null, recognition: null, files: [], attachments
    });
    const basis={payload:{},revisionId:"revision-one",claimId:null};
    const matrix={rootId:"root-one",rootCode:"A0054",drawings:[],parts:[],cells:[]};
    const targets=[
      {targetKey:"drawing:drawing-one",scope:"submitted",markers:{submitted:true},workspace:workspace("drawing","drawing-one","revision-one",[])},
      {targetKey:test.frozenType+":context-one",scope:"context_only",workspace:workspace(test.frozenType === "drawing" ? "drawing" : "part","context-one",null,[file])}
    ].map(target=>({...target,evidenceHash:reviewPackageWorkspaceEvidenceHash(target.workspace)}));
    const body = { schemaVersion: "pdm-review-package-v3", requestKind: "drawing_revision",root:{id:"root-one",code:"A0054"},
      primaryTargetKey: "drawing:drawing-one", decisionBasis: {...basis,hash:reviewDecisionBasisHash(basis)},
      matrix:{...matrix,evidenceHash:reviewPackageHash(matrix)},
      manufacturing:{members:[],scopeHash:reviewPackageHash({rootId:"root-one",drawing:"drawing:drawing-one",revisionId:basis.revisionId,drawingDecisionHash:reviewDecisionBasisHash(basis),members:[]})},targets};
    const envelope={...body,packageHash:reviewPackageHash(body)};
    /* The nested real resource reader verifies hashes too. Keep the parser
       fixture complete instead of returning only a discriminant. */
    mocks.parsePackage.mockReturnValue({ kind: "v3",value:envelope });
    mocks.verifyPackage.mockReturnValue(envelope);
    mocks.getReview.mockResolvedValue({ requestKind: "drawing_revision", reviewerUserId: "profile-one",
      canonicalEntityId: "drawing-one", workId: "work-one", requestStatus: "pending",
      snapshotPayload: envelope, snapshotHash: envelope.packageHash });
    tx.query.mockResolvedValue([]);
    mocks.queryOne.mockImplementation(async sql => String(sql).includes("JOIN part_numbers part")
      ? { ...source, linked_entity_type: "part_number", linked_entity_id: "context-one" } : null);
    mocks.evaluate.mockImplementation(async (_tx, verified, permissions) => permissions.map(
      (permission: { permissionCode: string; resourceGroup: string }) => ({ ...permission,
        principalId: verified.session.principalId, allowed: permission.resourceGroup !== "part" || test.partReview })));
    const url = new URL(request().url);
    url.searchParams.set("contextId", "context-one");
    const response = await GET(new Request(url, { headers: request().headers }), params);
    expect(response.status).toBe(test.status);
    if (test.status === 200) expect(await response.text()).toBe("review-file");
    else expect(mocks.readObject).not.toHaveBeenCalled();
  });

  it("rejects a legacy PDF with invalid bytes even when the caller supplies its hash as an ETag", async () => {
    mocks.queryOne.mockImplementation(async (sql) => String(sql).includes("SELECT snapshot_payload")
      ? { snapshot_payload: {}, snapshot_hash: "package-hash" } : { ...source, mime_type: "application/octet-stream" });
    const original = previewRequest("review_package");
    const conditional = new Request(original, { headers: { ...Object.fromEntries(original.headers), "if-none-match": `"${source.content_hash}"` } });
    const response = await GET(conditional, params);
    expect(response.status).toBe(422);
    expect(mocks.readObject).toHaveBeenCalledOnce();
    expect(mocks.enqueuePreview).not.toHaveBeenCalled();
  });
  it("reauthorizes a conditional PDF without sending or reading its body", async () => {
    const original = request();
    const conditional = new Request(original, { headers: { ...Object.fromEntries(original.headers), "if-none-match": `"${source.content_hash}"` } });
    const response = await GET(conditional, params);
    expect(response.status).toBe(304);
    expect(response.headers.get("content-hash")).toBe(source.content_hash);
    expect(await response.text()).toBe("");
    expect(mocks.withVerified.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(mocks.readObject).not.toHaveBeenCalled();
  });
  it("does not confirm cached PDF bytes after authorization or metadata changes", async () => {
    const original = request();
    const conditional = new Request(original, { headers: { ...Object.fromEntries(original.headers), "if-none-match": `"${source.content_hash}"` } });
    mocks.metadata.mockResolvedValueOnce(null);
    expect((await GET(conditional, params)).status).toBe(409);
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]).mockResolvedValueOnce([{ allowed: false }]);
    expect((await GET(conditional, params)).status).not.toBe(304);
    expect(mocks.readObject).not.toHaveBeenCalled();
    mocks.evaluate.mockReset();
  });
  it.each(["readObject", "audit"] as const)("maps an unknown %s fault to exact safe JSON 500", async dependency => {
    mocks[dependency].mockRejectedValueOnce(new Error("DEV122_PRIVATE_DEPENDENCY_FAULT"));
    const response = await GET(request(), params);
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json();
    expect(body).toMatchObject({ error: { code: "WORKBENCH_INTERNAL_ERROR", message: "操作失敗，請稍後再試" } });
    expect(JSON.stringify(body)).not.toContain("PRIVATE_DEPENDENCY");
  });
  it.each(["ENOENT", "ECONNRESET"])("keeps known storage dependency %s unavailable", async code => {
    mocks.readObject.mockRejectedValueOnce(Object.assign(new Error("known storage dependency"), { code }));
    const response = await GET(request(), params);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "PDM_FILE_UNAVAILABLE" } });
  });
  it("rejects missing or legacy sessions before reading any file context", async () => {
    const noSession = new Request(request().url);
    const missing = await GET(noSession, params);
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({ code: "auth_session_invalid" });

    const legacySession = new Request(request().url, {
      headers: { cookie: "__session=legacy-firebase-session" }
    });
    expect((await GET(legacySession, params)).status).toBe(401);
    expect(mocks.withVerified).not.toHaveBeenCalled();
    expect(mocks.queryOne).not.toHaveBeenCalled();
    expect(mocks.readObject).not.toHaveBeenCalled();
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("reads only an assigned v2 package file after the verified snapshot closes", async () => {
    let snapshotOpen = false;
    mocks.withVerified.mockImplementationOnce(async (_input, evaluate) => {
      snapshotOpen = true;
      const result = await evaluate(tx, {
        profile: { pdmUserId: "profile-one", companyId: "company-one" },
        session
      });
      snapshotOpen = false;
      return result;
    });
    mocks.readObject.mockImplementationOnce(async () => {
      expect(snapshotOpen).toBe(false);
      return Buffer.from("review-file");
    });
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("review-file");
    expect(mocks.withVerified).toHaveBeenCalledWith({ token: expect.any(String) },
      expect.any(Function), { readOnly: true, isolationLevel: "repeatable_read" });
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, expect.any(Object), [
      { permissionKind: "action", permissionCode: "approval.inbox.view", resourceGroup: 'drawing' },
      { permissionKind: "action", permissionCode: "approval.request.decide", resourceGroup: 'drawing' }
    ]);
    expect(mocks.queryOne.mock.calls.some(([sql]) =>
      String(sql).includes("revision.drawing_id = :contextId") &&
      String(sql).includes("file.removed_at IS NULL") &&
      String(sql).includes("asset.deleted_at IS NULL"))).toBe(true);
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("denies missing capability or a file absent from the immutable package", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }, { allowed: false }]);
    expect((await GET(request(), params)).status).toBe(404);
    expect(mocks.readObject).not.toHaveBeenCalled();
    mocks.verifyPackage.mockReturnValueOnce({ targets: [] });
    expect((await GET(request(), params)).status).toBe(404);
    expect(mocks.readObject).not.toHaveBeenCalled();
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("reads approval evidence only through principal capability, company and request snapshot", async () => {
    const response = await GET(request("approval_evidence"), params);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("review-file");
    expect(mocks.getApprovalDetail).toHaveBeenCalledWith("approval-one", "company-one");
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, expect.any(Object), [
      { permissionKind: "action", permissionCode: "approval.request.decide", resourceGroup: 'drawing' }
    ]);
    expect(mocks.queryOne.mock.calls.some(([sql]) =>
      String(sql).includes("asset.id = :bindingId") &&
      String(sql).includes("candidate_file.company_id = :companyId") &&
      String(sql).includes("revision_package.company_id = :companyId") &&
      String(sql).includes("submission.company_id = :companyId") &&
      String(sql).includes("asset.deleted_at IS NULL"))).toBe(true);
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("does not inspect the approval case when principal permission is absent", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: false }]);
    expect((await GET(request("approval_evidence"), params)).status).toBe(404);
    expect(mocks.getApprovalDetail).not.toHaveBeenCalled();
    expect(mocks.queryOne).not.toHaveBeenCalled();
    expect(mocks.readObject).not.toHaveBeenCalled();
  });

  it("never loads approval evidence outside its exact company or snapshot", async () => {
    mocks.getApprovalDetail.mockResolvedValueOnce({ companyId: "company-other",
      actionCode: "numbering.candidate_bundle_review", impactSnapshots: [] });
    expect((await GET(request("approval_evidence"), params)).status).toBe(404);
    mocks.getApprovalDetail.mockResolvedValueOnce({ companyId: "company-one",
      actionCode: "numbering.candidate_bundle_review", impactSnapshots: [] });
    expect((await GET(request("approval_evidence"), params)).status).toBe(404);
    expect(mocks.queryOne).not.toHaveBeenCalled();
    expect(mocks.readObject).not.toHaveBeenCalled();
  });

  it("hides snapshot-listed evidence without an asset-to-company relation", async () => {
    mocks.queryOne.mockResolvedValueOnce(null);
    expect((await GET(request("approval_evidence"), params)).status).toBe(404);
    expect(mocks.getApprovalDetail).toHaveBeenCalled();
    expect(mocks.readObject).not.toHaveBeenCalled();
  });

  it.each([
    ["candidate_revision", "numbering.drawings.view"],
    ["drawing_revision", "numbering.drawings.view"],
    ["drawing_revision_package", "numbering.drawings.view"],
    ["drawing_attachment", "numbering.drawings.view"],
    ["part_attachment", "numbering.search"]
  ])("reads exact %s file with its principal capability", async (context, permissionCode) => {
    const response = await GET(request(context), params);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("review-file");
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, expect.any(Object), [
      { permissionKind: "page", permissionCode, resourceGroup: context === 'part_attachment' ? 'part' : 'drawing' }
    ]);
    expect(mocks.getReview).not.toHaveBeenCalled();
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("rejects the original part attachment URL after logout without reading storage again", async () => {
    const original = request("part_attachment");
    const first = await GET(original.clone(), params);
    expect(first.status).toBe(200);
    expect(await first.text()).toBe("review-file");
    expect(mocks.readObject).toHaveBeenCalledTimes(1);

    mocks.withVerified.mockRejectedValueOnce(new JenfuPrincipalRequestError("auth_session_invalid"));
    const denied = await GET(original.clone(), params);
    expect(denied.status).toBe(401);
    expect(await denied.text()).not.toContain("review-file");
    expect(mocks.readObject).toHaveBeenCalledTimes(1);
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("does not fetch a direct file when permission or exact binding is missing", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: false }]);
    expect((await GET(request("drawing_attachment"), params)).status).toBe(404);
    mocks.queryOne.mockResolvedValueOnce(null);
    expect((await GET(request("part_attachment"), params)).status).toBe(404);
    expect(mocks.readObject).not.toHaveBeenCalled();
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("does not turn a review request parameter into direct attachment access", async () => {
    const url = new URL(request("part_attachment").url);
    url.searchParams.set("reviewRequestId", "review-one");
    const rejected = new Request(url, { headers: request("part_attachment").headers });
    expect((await GET(rejected, params)).status).toBe(503);
    expect(mocks.withVerified).not.toHaveBeenCalled();
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("lets the current principal-owned work read its exact file without a legacy role", async () => {
    mocks.queryOne.mockResolvedValue({ ...source,
      work_id: "work-one", owner_user_id: "profile-one" });
    const response = await GET(request("drawing_revision_work"), params);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("review-file");
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, expect.any(Object), [
      { permissionKind: "action", permissionCode: "numbering.workspace.view", resourceGroup: 'drawing' }
    ]);
    expect(mocks.getReview).not.toHaveBeenCalled();
    expect(mocks.legacyAuthorization).not.toHaveBeenCalled();
  });

  it("reads another owner's work file with its own granted view/download capabilities", async () => {
    mocks.queryOne.mockResolvedValue({ ...source,
      work_id: "work-one", owner_user_id: "profile-other" });
    expect((await GET(request("drawing_revision_work"), params)).status).toBe(200);
    expect(mocks.readObject).toHaveBeenCalled();
  });

  it("binds work previews and downloads to the exact work regardless of creator", async () => {
    mocks.isVerifiedLocalTestAdmin.mockReturnValue(true);
    mocks.queryOne.mockResolvedValue({ ...source, work_id: "work-one", owner_user_id: "profile-other" });
    const preview = await GET(previewRequest("drawing_revision_work"), params);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type")).toContain("application/pdf");
    expect((await GET(request("drawing_revision_work"), params)).status).toBe(200);

    mocks.queryOne.mockResolvedValue({ ...source, work_id: "work-other", owner_user_id: "profile-other" });
    expect((await GET(previewRequest("drawing_revision_work"), params)).status).toBe(404);
    expect(mocks.readObject).toHaveBeenCalledTimes(2);
  });

  it("does not load bytes for another reviewer or a legacy review package", async () => {
    mocks.getReview.mockResolvedValueOnce({ reviewerUserId: "profile-other",
      requestStatus: "pending", requestKind: "drawing_revision" });
    expect((await GET(request(), params)).status).toBe(404);
    expect(mocks.queryOne).not.toHaveBeenCalled();
    mocks.parsePackage.mockReturnValueOnce({ kind: "legacy" });
    expect((await GET(request(), params)).status).toBe(404);
    expect(mocks.queryOne).not.toHaveBeenCalled();
    expect(mocks.readObject).not.toHaveBeenCalled();
  });
});

it("refuses replaced bytes even when their length matches the authorized source", async () => {
  mocks.readObject.mockResolvedValueOnce(Buffer.from("other-file!"));
  const response = await GET(request(), params);
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("other-file!");
});

it("refuses bytes whose size differs from the owner record", async () => {
  mocks.queryOne.mockImplementation(async (sql: string) =>
    sql.includes("snapshot_payload, snapshot_hash")
      ? { snapshot_payload: {}, snapshot_hash: "package-hash" }
      : { ...source, file_size: 999 });
  expect((await GET(request(), params)).status).toBe(503);
});
it("records the verified Principal and company only after bytes match", async () => {
  expect((await GET(request(), params)).status).toBe(200);
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
    principalId:"principal-one", historicalProfileId:"profile-one", companyId:"company-one",
    accessKind:"canonical_file", fileId:"asset-one", bytes:11,
    resourceContext:expect.objectContaining({context:"review_package", bindingId:"binding-one"})
  }));
  expect(mocks.readObject.mock.invocationCallOrder[0]).toBeLessThan(mocks.audit.mock.invocationCallOrder[0]);
});

it("does not deliver bytes and returns safe500 when unknown audit persistence fails", async () => {
  mocks.audit.mockRejectedValueOnce(new Error("audit unavailable"));
  const response = await GET(request(), params);
  expect(response.status).toBe(500);
  const body = await response.json();
  expect(body).toMatchObject({ error: { code: "WORKBENCH_INTERNAL_ERROR", message: "操作失敗，請稍後再試" } });
  expect(JSON.stringify(body)).not.toMatch(/audit unavailable|review-file|SELECT|stack/u);
});

it("does not write a successful access audit for corrupt bytes", async () => {
  mocks.readObject.mockResolvedValueOnce(Buffer.from("other-file!"));
  expect((await GET(request(), params)).status).toBe(503);
  expect(mocks.audit).not.toHaveBeenCalled();
});

it("rechecks dynamic download immediately before reading original bytes", async () => {
  mocks.dynamic.mockResolvedValue(true);
  mocks.dynamicAuthorize.mockImplementation(async (_tx, _verified, _groups, action) =>
    action === 'download' ? Response.json({ code: 'permission_not_granted' }, { status: 403 }) : null);
  expect((await GET(request('drawing_attachment'), params)).status).toBe(403);
  expect(mocks.dynamicAuthorize.mock.calls.map(call => call[3])).toEqual(['view', 'download']);
  expect(mocks.readObject).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
});

it("withholds loaded bytes when the login is revoked during storage I/O", async () => {
  const { JenfuPrincipalRequestError } = await import("@/lib/jenfu-principal-request-guard");
  mocks.readObject.mockImplementationOnce(async () => {
    mocks.withVerified.mockRejectedValueOnce(new JenfuPrincipalRequestError("auth_session_invalid"));
    return Buffer.from("review-file");
  });
  const response = await GET(request("drawing_attachment"), params);
  expect(response.status).toBe(401);
  expect(await response.text()).not.toContain("review-file");
});

it("rejects a revoked parent capability at the second authorization snapshot", async () => {
  mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]).mockResolvedValueOnce([{ allowed: false }]);
  expect((await GET(request('drawing_attachment'), params)).status).toBe(404);
  expect(mocks.withVerified).toHaveBeenCalledTimes(2);
  expect(mocks.readObject).not.toHaveBeenCalled();
});

it("requires model download as well as drawing download for canonical CAD members", async () => {
  mocks.dynamic.mockResolvedValue(true);
  mocks.queryOne.mockResolvedValue({ ...source, capability_role: 'cad_3d' });
  expect((await GET(request('drawing_revision'), params)).status).toBe(200);
  expect(mocks.dynamicAuthorize).toHaveBeenLastCalledWith(tx, expect.any(Object), ['drawing', 'model'], 'download');
});

it("renders a controlled PDF inline only after a fresh dynamic download decision", async () => {
  mocks.dynamic.mockResolvedValue(true);
  const response = await GET(previewRequest(), params);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("application/pdf");
  expect(await response.text()).toBe("review-file");
  expect(mocks.dynamicAuthorize.mock.calls.map((call) => call[3])).toEqual(["view", "download", "download"]);
  expect(mocks.readLatestPreview).not.toHaveBeenCalled();
  expect(mocks.enqueuePreview).not.toHaveBeenCalled();
});

it("does not read or queue a PDF preview when the fresh download decision is denied", async () => {
  mocks.dynamic.mockResolvedValue(true);
  mocks.dynamicAuthorize.mockImplementation(async (_tx, _verified, _groups, action) =>
    action === "download" ? Response.json({ code: "permission_not_granted" }, { status: 403 }) : null);
  expect((await GET(previewRequest(), params)).status).toBe(403);
  expect(mocks.readObject).not.toHaveBeenCalled();
  expect(mocks.readLatestPreview).not.toHaveBeenCalled();
  expect(mocks.enqueuePreview).not.toHaveBeenCalled();
});

it("preserves a typed dependency failure from the fresh preview authorization", async () => {
  mocks.dynamic.mockResolvedValue(true);
  mocks.queryOne.mockResolvedValue({ ...source, file_name: "model.sldprt", file_ext: "sldprt",
    mime_type: "application/octet-stream", capability_role: "cad_3d" });
  mocks.withVerified
    .mockImplementationOnce(async (_input, evaluate) => evaluate(tx, {
      profile: { pdmUserId: "profile-one", companyId: "company-one" },
      session
    }))
    .mockRejectedValueOnce(new JenfuPrincipalRequestError("principal_dependency_unavailable"));
  const response = await GET(previewRequest("drawing_revision"), params);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ code: "principal_dependency_unavailable" });
  expect(mocks.enqueuePreview).not.toHaveBeenCalled();
  expect(mocks.readObject).not.toHaveBeenCalled();
});

it("does not create missing previews on open and requires an explicit same-origin generation request", async () => {
  mocks.dynamic.mockResolvedValue(true);
  mocks.queryOne.mockResolvedValue({ ...source, file_name: "model.sldprt", file_ext: "sldprt",
    mime_type: "application/octet-stream", capability_role: "cad_3d" });
  mocks.readLatestPreview.mockResolvedValue(null);
  const request = previewRequest("drawing_revision");
  const missing = await GET(request, params);
  expect(await missing.json()).toMatchObject({ error: { code: "PREVIEW_NOT_CREATED", retryable: false } });
  expect(mocks.enqueuePreview).not.toHaveBeenCalled();
  request.headers.set("x-pdm-generate-preview", "1");
  request.headers.set("sec-fetch-site", "same-origin");
  mocks.readLatestPreview.mockResolvedValueOnce(null).mockResolvedValueOnce({ status: "queued" });
  expect((await GET(request, params)).status).toBe(202);
  expect(mocks.enqueuePreview).toHaveBeenCalledOnce();
});

it("requeues only a legacy worker-unavailable CAD preview after fresh download authorization", async () => {
  mocks.dynamic.mockResolvedValue(true);
  mocks.queryOne.mockResolvedValue({ ...source, file_name: "model.sldprt", file_ext: "sldprt",
    mime_type: "application/octet-stream", capability_role: "cad_3d" });
  mocks.readLatestPreview
    .mockResolvedValueOnce({ status: "failed", errorCode: "preview_worker_unavailable" })
    .mockResolvedValueOnce({ status: "queued", errorCode: null });
  const response = await GET(previewRequest("drawing_revision"), params);
  expect(response.status).toBe(202);
  expect(await response.json()).toMatchObject({ error: { code: "PREVIEW_NOT_READY", retryable: true } });
  expect(mocks.dynamicAuthorize.mock.calls.map((call) => call[3])).toEqual(["view", "download"]);
  expect(mocks.enqueuePreview).toHaveBeenCalledWith(tx, expect.objectContaining({
    actorUserId: "profile-one", forceRegenerate: true, requestedKind: "native_thumbnail_png"
  }));
  expect(mocks.readObject).not.toHaveBeenCalled();
});

it("keeps a deterministic Document Manager CAD failure terminal", async () => {
  mocks.dynamic.mockResolvedValue(true);
  mocks.queryOne.mockResolvedValue({ ...source, file_name: "model.sldprt", file_ext: "sldprt",
    mime_type: "application/octet-stream", capability_role: "cad_3d" });
  mocks.readLatestPreview.mockResolvedValue({ status: "failed", errorCode: "document_manager_preview_failed" });
  const response = await GET(previewRequest("drawing_revision"), params);
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ error: { code: "PREVIEW_FAILED", retryable: false,
    jobErrorCode: "document_manager_preview_failed" } });
  expect(mocks.enqueuePreview).not.toHaveBeenCalled();
  expect(mocks.readObject).not.toHaveBeenCalled();
});
