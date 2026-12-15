import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withVerified: vi.fn(), evaluate: vi.fn(), getReview: vi.fn(),
  issueContract: vi.fn(), legacyActor: vi.fn(), parsePackage: vi.fn(), verifyPackage: vi.fn(),
  readPrimary: vi.fn(), readWork: vi.fn(), resolveWorkBasis: vi.fn(), reviewResources: vi.fn()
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
vi.mock("@/lib/pdm-principal-review-resource", () => ({
  requirePrincipalReviewResourceCapabilitiesInSnapshot: mocks.reviewResources
}));
vi.mock("@/lib/pdm-workbench-authority-control", () => ({
  issueCanonicalWorkbenchContract: mocks.issueContract
}));
vi.mock("@/lib/repositories/pdm-work-review-async-repository", () => ({
  PdmWorkReviewAsyncRepository: class { get = mocks.getReview; }
}));
vi.mock("@/lib/repositories/drawing-revision-work-async-repository", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/repositories/drawing-revision-work-async-repository")>(),
  DrawingRevisionWorkAsyncRepository: class {
    readWork = mocks.readWork;
    resolveWorkBasis = mocks.resolveWorkBasis;
  }
}));
vi.mock("@/lib/pdm-dev087-route", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-dev087-route")>(),
  resolveDev087RouteActor: mocks.legacyActor
}));
vi.mock("@/lib/pdm-review-package-contract", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-review-package-contract")>(),
  parseReviewPackageSnapshot: mocks.parsePackage
}));
vi.mock("@/lib/pdm-review-package", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-review-package")>(),
  verifyReviewPackageIntegrity: mocks.verifyPackage
}));

vi.mock("@/lib/pdm-principal-review-target", () => ({ readPrincipalReviewTarget: mocks.readPrimary }));

import { GET } from "@/app/api/pdm/review-requests/[requestId]/route";
import { dev087RequestHash } from "@/lib/pdm-canonical-command";

const verified = {
  profile: { pdmUserId: "profile-one", companyId: "company-jenfu" },
  session: { principalId: "principal-one", assuranceLevel: "aal1" }
};
const tx = {
  kind: "postgres", transactionScope: "postgres",
  queryOne: vi.fn(), query: vi.fn()
};
function request() {
  const header = Buffer.from(JSON.stringify({ type: "JENFU-AI-PDM-PRINCIPAL", version: 2 }))
    .toString("base64url");
  return new Request("https://pdm.example/api/pdm/review-requests/review-one", {
    headers: { cookie: `__session=${header}.payload.signature` }
  });
}
const params = { params: Promise.resolve({ requestId: "review-one" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withVerified.mockImplementation(async (_input, evaluate) => evaluate(tx, verified));
  mocks.evaluate.mockResolvedValue([
    { allowed: true, decisionCode: "allowed" },
    { allowed: true, decisionCode: "allowed" }
  ]);
  mocks.getReview.mockResolvedValue({
    id: "review-one", requestKind: "part_change", requestStatus: "pending",
    reviewerUserId: "profile-one", entityType: "part", canonicalEntityId: "part-one",
    snapshotPayload: { requestedChange: "name" }, rowVersion: 3
  });
  mocks.issueContract.mockResolvedValue("contract-one");
  mocks.parsePackage.mockReturnValue({ kind: "v2" });
  mocks.verifyPackage.mockReturnValue({
    schemaVersion: "pdm-review-package-v2", requestKind: "part_change", decisionBasis: { version: 1 },
    primaryTargetKey: "part:part-one",
    packageHash: "package-hash", submittedAt: "2026-09-25T00:00:00Z",
    root: { id: "root-one", code: "R-001" }, matrix: {}, targets: []
  });
  mocks.readWork.mockResolvedValue({ id: "work-one" });
  mocks.resolveWorkBasis.mockResolvedValue({ basisState: "current" });
  tx.queryOne.mockResolvedValue({ code: "P-001", name: "Part one" });
  tx.query.mockResolvedValue([]);
});

describe("principal DEV-087 review detail", () => {
  it("returns the authorized primary target with the shell when requested", async () => {
    const target = { targetKey: "part:part-one", scope: "submitted", evidenceHash: "evidence",
      markers: {}, workspace: { kind: "part", identity: { code: "P-001", revision: null }, files: [], attachments: [] } };
    mocks.verifyPackage.mockReturnValueOnce({
      schemaVersion: "pdm-review-package-v2", requestKind: "part_change", decisionBasis: { version: 1 },
      primaryTargetKey: target.targetKey, root: {}, matrix: {}, targets: [target] });
    mocks.readPrimary.mockResolvedValueOnce({ target, current: null });
    const initial = request();
    const response = await GET(new Request(initial.url + "?includePrimary=true", { headers: initial.headers }), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data.initialTarget).toMatchObject({
      targetKey: target.targetKey, drift: { status: "missing" } });
    expect(mocks.readPrimary).toHaveBeenCalledWith(tx, verified, {
      requestId: "review-one", entityType: "part", entityId: "part-one" });
  });

  it("rejects missing Principal session before reading an assigned request", async () => {
    const response = await GET(new Request(request().url), params);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: "auth_session_invalid" });
    expect(mocks.withVerified).not.toHaveBeenCalled();
    expect(mocks.getReview).not.toHaveBeenCalled();
    expect(mocks.legacyActor).not.toHaveBeenCalled();
  });

  it("reads the assigned part request and contract from the verified principal snapshot", async () => {
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.meta.contractToken).toBe("contract-one");
    expect(body.data.requestId).toBe("review-one");
    expect(mocks.withVerified).toHaveBeenCalledWith({ token: expect.any(String) },
      expect.any(Function), { readOnly: true, isolationLevel: "repeatable_read" });
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, verified, [
      { permissionKind: "action", permissionCode: "approval.inbox.view" },
      { permissionKind: "action", permissionCode: "approval.request.decide" }
    ]);
    expect(mocks.issueContract).toHaveBeenCalledWith(tx, {
      companyId: "company-jenfu", actorId: "profile-one"
    });
    expect(mocks.legacyActor).not.toHaveBeenCalled();
  });

  it("accepts AAL1 for the assigned reviewer and rejects a missing capability", async () => {
    mocks.withVerified.mockImplementationOnce(async (_input, evaluate) =>
      evaluate(tx, { ...verified, session: { ...verified.session, assuranceLevel: "aal1" } }));
    expect((await GET(request(), params)).status).toBe(200);
    expect(mocks.getReview).toHaveBeenCalledOnce();

    mocks.evaluate.mockResolvedValueOnce([
      { allowed: true, decisionCode: "allowed" },
      { allowed: false, decisionCode: "permission_not_granted" }
    ]);
    expect((await GET(request(), params)).status).toBe(403);
    expect(mocks.issueContract).toHaveBeenCalledOnce();
    expect(mocks.legacyActor).not.toHaveBeenCalled();
  });

  it("reads a shared part review without leaking the drawing context to a part-only reviewer", async () => {
    mocks.getReview.mockResolvedValueOnce({ id: "review-one", requestKind: "part_change",
      requestStatus: "pending", reviewerUserId: null, entityType: "part", canonicalEntityId: "part-one",
      snapshotPayload: {}, rowVersion: 3, submission: { userId: "submitter" } });
    mocks.reviewResources.mockResolvedValueOnce(["part"]);
    const workspace = (kind: string, code: string) => ({
      kind, identity: { code, revision: null }, files: [], attachments: []
    });
    const drawing = { targetKey: "drawing:drawing-one", workspace: workspace("drawing", "DRAWING-HIDDEN") };
    const part = { targetKey: "part:part-one", workspace: workspace("part", "PART-VISIBLE") };
    mocks.verifyPackage.mockReturnValueOnce({
      requestKind: "part_change", primaryTargetKey: "part:part-one", decisionBasis: { version: 1 },
      targets: [drawing, part], matrix: { drawings: [drawing], parts: [part],
        cells: [{ drawingNumber: "DRAWING-HIDDEN", partNumber: "PART-VISIBLE" }] }
    });
    mocks.evaluate.mockImplementationOnce(async (_tx, _verified, checks) =>
      checks.map((check: { permissionCode: string }) => ({
        principalId: "principal-one", permissionCode: check.permissionCode, allowed: false
      })));

    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(JSON.stringify(body)).not.toContain("DRAWING-HIDDEN");
    expect(body.data.targets.map((target: { targetKey: string }) => target.targetKey)).toEqual(["part:part-one"]);
    expect(body.data.matrix).toMatchObject({ drawings: [], cells: [] });
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, verified, [
      { permissionKind: "action", permissionCode: "approval.inbox.view", resourceGroup: "drawing" },
      { permissionKind: "action", permissionCode: "approval.request.decide", resourceGroup: "drawing" }
    ]);
  });

  it("hides other reviewers' requests and rejects unmigrated review kinds", async () => {
    mocks.getReview.mockResolvedValueOnce({
      requestKind: "part_change", requestStatus: "pending", reviewerUserId: "other-profile"
    });
    expect((await GET(request(), params)).status).toBe(404);
    mocks.getReview.mockResolvedValueOnce({
      requestKind: "relation_change", requestStatus: "pending", reviewerUserId: "profile-one"
    });
    expect((await GET(request(), params)).status).toBe(503);
    expect(mocks.issueContract).not.toHaveBeenCalled();
    expect(mocks.legacyActor).not.toHaveBeenCalled();
  });

  it("exposes an assigned v2 RD-void package and its decision actions", async () => {
    mocks.getReview.mockResolvedValueOnce({
      id: "review-one", requestKind: "drawing_rd_void", requestStatus: "pending",
      reviewerUserId: "profile-one", entityType: "drawing",
      canonicalEntityId: "drawing-one", branchId: "branch-one",
      workId: null, rowVersion: 2, snapshotPayload: {}, snapshotHash: "package-hash"
    });
    mocks.verifyPackage.mockReturnValueOnce({
      schemaVersion: "pdm-review-package-v2", requestKind: "drawing_rd_void",
      primaryTargetKey: "drawing:drawing-one", packageHash: "package-hash",
      decisionBasis: { kind: "drawing_rd_void",
        hash: dev087RequestHash({ drawingId: "drawing-one", branchId: "branch-one",
          revisionId: "revision-one", revision: "1.1" }) },
      submittedAt: "2026-09-25T00:00:00Z",
      root: { id: "root-one", code: "R-001" }, matrix: {}, targets: []
    });
    tx.queryOne.mockResolvedValueOnce({
      drawing_id: "drawing-one", branch_id: "branch-one",
      revision_id: "revision-one", revision: "1.1",
      branch_status: "open", latest_approved_revision_id: "revision-one"
    });
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toMatchObject({ requestKind: "drawing_rd_void",
      interaction: { canApprove: true, canReturn: true } });
    expect(body.data.actions.map((action: { key: string }) => action.key))
      .toEqual(["approve", "return_for_correction"]);
    expect(mocks.readWork).not.toHaveBeenCalled();
    expect(mocks.legacyActor).not.toHaveBeenCalled();
  });

  it("does not advertise approval when the RD branch is no longer current", async () => {
    mocks.getReview.mockResolvedValueOnce({
      id: "review-one", requestKind: "drawing_rd_void", requestStatus: "pending",
      reviewerUserId: "profile-one", entityType: "drawing",
      canonicalEntityId: "drawing-one", branchId: "branch-one",
      workId: null, rowVersion: 2, snapshotPayload: {}, snapshotHash: "package-hash"
    });
    mocks.verifyPackage.mockReturnValueOnce({
      schemaVersion: "pdm-review-package-v2", requestKind: "drawing_rd_void",
      primaryTargetKey: "drawing:drawing-one", packageHash: "package-hash",
      decisionBasis: { kind: "drawing_rd_void", hash: "old-basis" },
      submittedAt: "2026-09-25T00:00:00Z",
      root: { id: "root-one", code: "R-001" }, matrix: {}, targets: []
    });
    tx.queryOne.mockResolvedValueOnce({
      drawing_id: "drawing-one", branch_id: "branch-one",
      revision_id: "revision-two", revision: "1.2",
      branch_status: "open", latest_approved_revision_id: "revision-two"
    });
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.interaction).toMatchObject({ canApprove: false, canReturn: true });
    expect(body.data.actions.map((action: { key: string }) => action.key))
      .toEqual(["return_for_correction"]);
  });

  it("reads a principal drawing review and prevents stale-basis approval", async () => {
    mocks.getReview.mockResolvedValue({
      id: "review-one", requestKind: "drawing_revision", requestStatus: "pending",
      reviewerUserId: "profile-one", entityType: "drawing", canonicalEntityId: "drawing-one",
      workId: "work-one", snapshotPayload: {}, rowVersion: 3
    });
    mocks.verifyPackage.mockReturnValue({
      schemaVersion: "pdm-review-package-v2", requestKind: "drawing_revision", decisionBasis: { version: 1 },
      primaryTargetKey: "drawing:drawing-one",
      packageHash: "package-hash", submittedAt: "2026-09-25T00:00:00Z",
      root: { id: "root-one", code: "R-001" }, matrix: {}, targets: []
    });
    const current = await GET(request(), params);
    expect(current.status).toBe(200);
    expect((await current.json()).data.interaction.canApprove).toBe(true);
    mocks.resolveWorkBasis.mockResolvedValueOnce({ basisState: "stale" });
    const stale = await GET(request(), params);
    expect(stale.status).toBe(200);
    expect((await stale.json()).data.interaction).toMatchObject({
      canApprove: false, canReturn: true,
      reasonCode: "DRAWING_PRODUCTION_BASE_STALE"
    });
    expect(mocks.readWork).toHaveBeenCalledWith(tx, "company-jenfu", "work-one");
    expect(mocks.legacyActor).not.toHaveBeenCalled();
  });

  it("shows only identification and return for a verified assigned v1 request", async () => {
    const snapshotPayload = { partName: "private-test" };
    mocks.getReview.mockResolvedValueOnce({ id: "review-one", companyId: "company-jenfu", entityType: "part",
      canonicalEntityId: "part-one", reviewerUserId: "profile-one", requestStatus: "pending", requestKind: "part_change",
      workId: "work-one", rowVersion: 3, snapshotPayload, snapshotHash: dev087RequestHash(snapshotPayload) });
    mocks.parsePackage.mockReturnValueOnce({ kind: "legacy", value: snapshotPayload });
    mocks.evaluate.mockImplementation(async (_tx, _actor, checks) => checks.map((check: object) =>
      ({ ...check, allowed: true, principalId: "principal-one" })));
    tx.query.mockResolvedValueOnce([{ code: "A0001-P01", revision_id: null }]);
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const {data} = await response.json();
    expect(data.actions).toEqual([{ key: "return_for_correction", label: "退回修改" }]);
    expect(data.code).toBe("A0001-P01");
    expect(JSON.stringify(data)).not.toContain("private-test");
    expect(mocks.readPrimary).not.toHaveBeenCalled();
  });

  it("rejects an invalid old review snapshot without issuing a new principal contract", async () => {
    mocks.parsePackage.mockReturnValueOnce({ kind: "legacy", value: {} });
    expect((await GET(request(), params)).status).toBe(409);
    expect(mocks.verifyPackage).not.toHaveBeenCalled();
    expect(mocks.issueContract).not.toHaveBeenCalled();
  });
});
