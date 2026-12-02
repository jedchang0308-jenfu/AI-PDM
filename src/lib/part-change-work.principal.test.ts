import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";

const mocks = vi.hoisted(() => ({
  evaluate: vi.fn(), verifyContract: vi.fn(), runPrincipal: vi.fn(),
  getReview: vi.fn(), returnForCorrection: vi.fn(), parsePackage: vi.fn(), verifyPackage: vi.fn(),
  getWork: vi.fn(), createReview: vi.fn(), selectLegacyReviewer: vi.fn(),
  selectPrincipalReviewer: vi.fn(), buildPackage: vi.fn(),
  createWork: vi.fn(), updateWork: vi.fn(), cancelWork: vi.fn(), issueContract: vi.fn(),
  readLifecycle: vi.fn(), formalize: vi.fn(), beginApproval: vi.fn(), terminal: vi.fn(), assertPrimaryRoot: vi.fn(),
  resolveReviewResources: vi.fn(), checkReviewResources: vi.fn()
}));
vi.mock("@/lib/jenfu-principal-permission-service", () => ({
  evaluatePrincipalWorkspacePermissionsInSnapshot: mocks.evaluate
}));
vi.mock("@/lib/pdm-workbench-authority-control", () => ({
  verifyCanonicalWorkbenchCommandContract: mocks.verifyContract,
  issueCanonicalWorkbenchContract: mocks.issueContract
}));
vi.mock("@/lib/pdm-principal-dev087-command", () => ({
  runPrincipalDev087Command: mocks.runPrincipal
}));
vi.mock("@/lib/repositories/pdm-work-review-async-repository", () => ({
  PdmWorkReviewAsyncRepository: class {
    get = mocks.getReview;
    create = mocks.createReview;
    selectReviewer = mocks.selectLegacyReviewer;
    recordTerminalReceipt = mocks.terminal;
  }
}));
vi.mock("@/lib/repositories/part-change-work-async-repository", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/repositories/part-change-work-async-repository")>(),
  PartChangeWorkAsyncRepository: class {
    readWork = mocks.getWork;
    readLifecycleBasis = mocks.readLifecycle;
    formalize = mocks.formalize;
    create = mocks.createWork;
    update = mocks.updateWork;
    cancel = mocks.cancelWork;
  }
}));
vi.mock("@/lib/repositories/pdm-principal-reviewer-selector", () => ({
  selectPrincipalReviewerInSnapshot: mocks.selectPrincipalReviewer
}));
vi.mock("@/lib/pdm-principal-review-resource", () => ({
  resolvePrincipalReviewResourceGroupsInSnapshot: mocks.resolveReviewResources,
  requirePrincipalReviewResourceCapabilitiesInSnapshot: mocks.checkReviewResources,
  sharedWorkReviewAssignment: async (_tx: AsyncDatabaseClient, _input: unknown, submittedBy: string) => ({
    reviewerUserId: null, submittedBy, requiresModelReview: false, requiresPublish: false
  })
}));
vi.mock("@/lib/pdm-work-review", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-work-review")>(),
  returnDev087WorkForCorrection: mocks.returnForCorrection,
  beginDev087Approval: mocks.beginApproval
}));
vi.mock("@/lib/pdm-review-package-contract", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-review-package-contract")>(),
  parseReviewPackageSnapshot: mocks.parsePackage
}));
vi.mock("@/lib/pdm-review-package", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/pdm-review-package")>(),
  verifyReviewPackageIntegrity: mocks.verifyPackage,
  assertReviewPackagePrimaryRoot: mocks.assertPrimaryRoot,
  buildReviewPackage: mocks.buildPackage,
  reviewPackageV2WriteEnabled: () => false
}));

import { PartChangeWorkService } from "@/lib/part-change-work";

const tx = { kind: "postgres", transactionScope: "postgres",
  execute: vi.fn(), queryOne: vi.fn(), query: vi.fn() } as unknown as AsyncDatabaseClient;
const verified = { profile: { pdmUserId: "profile-one", companyId: "company-jenfu" },
  session: { principalId: "principal-one", assuranceLevel: "aal1" } } as VerifiedPrincipalRequest;
const context = { idempotencyKey: "decision-one", contractToken: "contract-one",
  expectedRowVersion: 3 };
const payload = {
  partName: "Updated part", itemKind: "manufactured", customSpecification: null,
  isUniversal: false, materialCode: null, materialLabel: null, colorCode: null,
  colorLabel: null, surfaceTreatment: null, variantNote: null
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(tx.queryOne).mockImplementation(async sql => sql.includes("RETURNING id") ? { id: "part-work-state" } : null);
  mocks.resolveReviewResources.mockImplementation(async (_tx, input) => [input.entityType]);
  mocks.evaluate.mockResolvedValue([{ allowed: true }]);
  mocks.verifyContract.mockResolvedValue(undefined);
  mocks.getReview.mockResolvedValue({ id: "review-one", requestKind: "part_change",
    reviewerUserId: "profile-one", requestStatus: "pending", rowVersion: 3,
    workId: "work-one", reviewCycleId: "cycle-one", snapshotPayload: { previous: "legacy review content" } });
  mocks.returnForCorrection.mockResolvedValue({ acknowledged: true });
  mocks.getWork.mockResolvedValue({
    id: "work-one", part_id: "part-one", owner_user_id: "profile-one",
    row_version: 3, proposed_payload: { name: "Updated part" }
  });
  mocks.readLifecycle.mockResolvedValue({ intent: "edit", masterId: "part-one", masterStatus: "Draft", masterHash: "b".repeat(64), formalRowVersion: 1 });
  mocks.formalize.mockResolvedValue({ snapshotId: "snapshot-one", partId: "part-one" });
  mocks.createReview.mockResolvedValue({
    id: "review-created", reviewCycleId: "cycle-one", rowVersion: 1
  });
  mocks.selectPrincipalReviewer.mockResolvedValue("reviewer-profile");
  mocks.buildPackage.mockResolvedValue({ packageHash: "a".repeat(64) });
  mocks.createWork.mockResolvedValue({ workId: "work-one", rowVersion: 1 });
  mocks.updateWork.mockResolvedValue({ workId: "work-one", rowVersion: 4 });
  mocks.cancelWork.mockResolvedValue({ cancelled: true });
  mocks.issueContract.mockResolvedValue("contract-one");
  mocks.parsePackage.mockReturnValue({ kind: "v2" });
  mocks.verifyPackage.mockReturnValue({ decisionBasis: { hash: "canonical-hash" } });
  mocks.runPrincipal.mockImplementation(async (client, _actor, _input, execute) => execute(client));
});

describe("principal part-review decision", () => {
  it("uses current principal capability and assigned reviewer in the same command snapshot", async () => {
    const result = await new PartChangeWorkService(tx)
      .decidePrincipal("review-one", "return_for_correction", verified, context);
    expect(result).toEqual({ acknowledged: true });
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, verified,
      [{ permissionKind: "action", permissionCode: "approval.request.decide", resourceGroup: "part" }]);
    expect(mocks.verifyContract).toHaveBeenCalledWith(tx,
      { companyId: "company-jenfu", actorId: "profile-one", token: "contract-one" });
    expect(mocks.runPrincipal).toHaveBeenCalledWith(tx, verified,
      expect.objectContaining({ command: "review.decision", effectKey: "review:review-one" }),
      expect.any(Function));
    expect(mocks.returnForCorrection).toHaveBeenCalledWith(tx,
      expect.objectContaining({ reviewerUserId: "profile-one" }), "profile-one");
  });

  it("lets the submitter return a shared case when the case permissions allow it", async () => {
    mocks.getReview.mockResolvedValueOnce({
      id: "review-one", requestKind: "part_change", reviewerUserId: null,
      submission: { userId: "profile-one", submittedAt: "2026-11-16T01:00:00Z" },
      requestStatus: "pending", rowVersion: 3, workId: "work-one", snapshotPayload: {}
    });
    await expect(new PartChangeWorkService(tx)
      .decidePrincipal("review-one", "return_for_correction", verified, context))
      .resolves.toEqual({ acknowledged: true });
    expect(mocks.returnForCorrection).toHaveBeenCalledWith(tx,
      expect.objectContaining({ reviewerUserId: null }), "profile-one");
  });

  it("denies a revoked capability or changed reviewer before any business mutation", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: false }]);
    await expect(new PartChangeWorkService(tx)
      .decidePrincipal("review-one", "return_for_correction", verified, context))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.runPrincipal).not.toHaveBeenCalled();
    mocks.getReview.mockResolvedValueOnce({ id: "review-one", requestKind: "part_change",
      reviewerUserId: "other-profile", requestStatus: "pending", rowVersion: 3,
      snapshotPayload: {} });
    await expect(new PartChangeWorkService(tx)
      .decidePrincipal("review-one", "return_for_correction", verified, context))
      .rejects.toMatchObject({ status: 409 });
    expect(mocks.returnForCorrection).not.toHaveBeenCalled();
  });

  it("rejects a legacy review package under a principal session", async () => {
    mocks.parsePackage.mockReturnValueOnce({ kind: "legacy", value: {} });
    await expect(new PartChangeWorkService(tx)
      .decidePrincipal("review-one", "return_for_correction", verified, context))
      .rejects.toMatchObject({ status: 409 });
    expect(mocks.returnForCorrection).not.toHaveBeenCalled();
  });
});

describe("principal part-review submission", () => {
  it("makes a shared request without reading candidates when enabled", async () => {
    vi.stubEnv("PDM_SHARED_WORK_REVIEW_WRITE_ENABLED", "1");
    try {
      await new PartChangeWorkService(tx).submitPrincipal("work-one", verified, context);
      expect(mocks.selectPrincipalReviewer).not.toHaveBeenCalled();
      expect(mocks.selectLegacyReviewer).not.toHaveBeenCalled();
      expect(mocks.createReview).toHaveBeenCalledWith(tx, expect.objectContaining({
        reviewerUserId: null, submittedBy: "profile-one", snapshotHash: "a".repeat(64)
      }));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("selects a principal reviewer and writes only an immutable v2 package", async () => {
    const result = await new PartChangeWorkService(tx)
      .submitPrincipal("work-one", verified, context);
    expect(result).toEqual({
      requestId: "review-created", reviewCycleId: "cycle-one", rowVersion: 1
    });
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, verified,
      [{ permissionKind: "action", permissionCode: "numbering.candidate.review.submit", resourceGroup: "part" }]);
    expect(mocks.runPrincipal).toHaveBeenCalledWith(tx, verified,
      expect.objectContaining({ command: "part.submit", effectKey: "part-work:work-one:review" }),
      expect.any(Function));
    expect(mocks.selectPrincipalReviewer).toHaveBeenCalledWith(tx,
      { companyId: "company-jenfu", ownerUserId: "profile-one", resourceGroup: "part",
        resourceGroups: ["part"] });
    expect(mocks.selectLegacyReviewer).not.toHaveBeenCalled();
    expect(mocks.buildPackage).toHaveBeenCalledWith(tx,
      expect.objectContaining({ requestKind: "part_change", workId: "work-one" }));
    expect(mocks.createReview).toHaveBeenCalledWith(tx,
      expect.objectContaining({ reviewerUserId: "reviewer-profile",
        snapshotHash: "a".repeat(64) }));
  });

  it("rejects a different owner inside the command before reviewer selection", async () => {
    mocks.getWork.mockResolvedValueOnce({
      owner_user_id: "other-profile", row_version: 3
    });
    await expect(new PartChangeWorkService(tx)
      .submitPrincipal("work-one", verified, context))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.runPrincipal).toHaveBeenCalled();
    expect(mocks.selectPrincipalReviewer).not.toHaveBeenCalled();
  });
});

describe("principal part-work commands", () => {
  it("marks a view-only owner read-only without granting an edit operation", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }])
      .mockResolvedValueOnce([{ allowed: false }]);
    const result = await new PartChangeWorkService(tx)
      .readPrincipal("work-one", verified);
    expect(result.data.readonly).toBe(true);
    expect(mocks.evaluate).toHaveBeenNthCalledWith(2, tx, verified,
      [{ permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "part" }]);
  });

  it("creates a work with the verified profile and canonical receipt", async () => {
    const result = await new PartChangeWorkService(tx)
      .createPrincipal("part-one", verified, context, payload);
    expect(result).toEqual({ workId: "work-one", rowVersion: 1 });
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, verified,
      [{ permissionKind: "action", permissionCode: "numbering.workspace.create", resourceGroup: "part" }]);
    expect(mocks.runPrincipal).toHaveBeenCalledWith(tx, verified,
      expect.objectContaining({ command: "part.create" }), expect.any(Function));
    expect(mocks.createWork).toHaveBeenCalledWith(tx,
      expect.objectContaining({ ownerUserId: "profile-one", companyId: "company-jenfu" }));
  });

  it("requires current owner for updates and cancels inside the transaction", async () => {
    mocks.getWork.mockResolvedValueOnce({ owner_user_id: "other-profile" });
    await expect(new PartChangeWorkService(tx)
      .updatePrincipal("work-one", payload, verified, context))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.updateWork).not.toHaveBeenCalled();
    mocks.getWork.mockResolvedValueOnce({ owner_user_id: "other-profile" });
    await expect(new PartChangeWorkService(tx)
      .cancelPrincipal("work-one", verified, context))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.cancelWork).not.toHaveBeenCalled();
  });

  it("does not execute a write when the published capability is revoked", async () => {
    mocks.evaluate.mockResolvedValueOnce([{ allowed: false }]);
    await expect(new PartChangeWorkService(tx)
      .createPrincipal("part-one", verified, context))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.runPrincipal).not.toHaveBeenCalled();
    expect(mocks.createWork).not.toHaveBeenCalled();
  });
});


describe("Part explicit first release", () => {
  const lifecycle = { intent: "first_release" as const, masterId: "part-one",
    masterStatus: "Draft", masterHash: "b".repeat(64), formalRowVersion: 1 };
  async function releaseReview() {
    const { reviewDecisionBasisHash } = await import("@/lib/pdm-review-package");
    mocks.getWork.mockResolvedValue({ id: "work-one", part_id: "part-one",
      owner_user_id: "owner-profile", row_version: 3, proposed_payload: payload,
      lifecycle_intent: "first_release" });
    mocks.verifyPackage.mockReturnValue({ packageHash: "a".repeat(64), decisionBasis: {
      version: 2, lifecycle, payload, workRowVersion: 3,
      hash: reviewDecisionBasisHash({ payload, lifecycle, workRowVersion: 3 }) } });
  }
  it("selects a different published reviewer with both decide and publish for release-only submission", async () => {
    mocks.readLifecycle.mockResolvedValue(lifecycle);
    await new PartChangeWorkService(tx).submitPrincipal("work-one", verified, context);
    expect(mocks.selectPrincipalReviewer).toHaveBeenCalledWith(tx,
      { companyId: "company-jenfu", ownerUserId: "profile-one", requirePublish: true,
        resourceGroup: "part", resourceGroups: ["part"] });
    expect(mocks.buildPackage).toHaveBeenCalledWith(tx, expect.objectContaining({
      decisionBasis: expect.objectContaining({ lifecycle, workRowVersion: 3 }) }));
  });
  it("rechecks the live publisher capability and persists the approved snapshot in the receipt result", async () => {
    await releaseReview();
    const result = await new PartChangeWorkService(tx).decidePrincipal("review-one", "approve", verified, context);
    expect(result).toMatchObject({ acknowledged: true, snapshotId: "snapshot-one" });
    expect(mocks.evaluate).toHaveBeenCalledWith(tx, verified,
      [{ permissionKind: "action", permissionCode: "numbering.publish", resourceGroup: "part" }]);
    expect(mocks.formalize).toHaveBeenCalledWith(tx, expect.objectContaining({ lifecycle, expectedWorkRowVersion: 3,
      approval: expect.objectContaining({ reviewerPrincipalId: "principal-one" }) }));
  });
  it("denies a reviewer whose publish capability was revoked", async () => {
    await releaseReview();
    mocks.evaluate.mockResolvedValueOnce([{ allowed: true }]).mockResolvedValueOnce([{ allowed: false }]);
    await expect(new PartChangeWorkService(tx).decidePrincipal("review-one", "approve", verified, context))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.formalize).not.toHaveBeenCalled();
  });
  it("rejects an old lifecycle package without a frozen work counter before approval effects", async () => {
    await releaseReview();
    mocks.verifyPackage.mockReturnValue({ decisionBasis: { version: 2, lifecycle, payload, hash: "old-hash" } });
    await expect(new PartChangeWorkService(tx).decidePrincipal("review-one", "approve", verified, context))
      .rejects.toMatchObject({ status: 409, code: "WORKBENCH_REVIEW_PACKAGE_INVALID" });
    expect(mocks.beginApproval).not.toHaveBeenCalled(); expect(mocks.formalize).not.toHaveBeenCalled();
  });
  it("rejects work counter drift independently of unchanged payload before approval effects", async () => {
    await releaseReview();
    mocks.getWork.mockResolvedValue({ id: "work-one", part_id: "part-one", row_version: 4,
      proposed_payload: payload, lifecycle_intent: "first_release" });
    await expect(new PartChangeWorkService(tx).decidePrincipal("review-one", "approve", verified, context))
      .rejects.toMatchObject({ status: 409, code: "WORKBENCH_SNAPSHOT_DRIFT" });
    expect(mocks.beginApproval).not.toHaveBeenCalled(); expect(mocks.formalize).not.toHaveBeenCalled();
  });
  it("keeps return-for-correction from executing any release or publisher mutation", async () => {
    await releaseReview();
    await new PartChangeWorkService(tx).decidePrincipal("review-one", "return_for_correction", verified, context);
    expect(mocks.formalize).not.toHaveBeenCalled();
    expect(mocks.evaluate).toHaveBeenCalledTimes(1);
  });
});
