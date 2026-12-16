import { beforeEach, expect, it, vi } from "vitest";
import { dev087RequestHash } from "@/lib/pdm-canonical-command";
import type { PdmWorkReviewRequestRecord } from "@/lib/repositories/pdm-work-review-async-repository";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { legacyReturnTarget } from "./legacy-review-return";

const evaluate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/jenfu-principal-permission-service", () => ({ evaluatePrincipalWorkspacePermissionsInSnapshot: evaluate }));
const actor = { profile: { companyId: "company", pdmUserId: "assigned" },
  session: { principalId: "principal" } } as VerifiedPrincipalRequest;
const query = vi.fn();
const tx = { query } as unknown as AsyncDatabaseClient;
function item(kind: "drawing_revision" | "drawing_rd_void" | "part_change"): PdmWorkReviewRequestRecord {
  const snapshotPayload = kind === "drawing_revision" ? { revisionId: "revision", claimId: "claim", payload: { private: true } }
    : kind === "drawing_rd_void" ? { drawingId: "object", branchId: "branch", revisionId: "revision", revision: "0.1" }
    : { name: "private" };
  return { id: "review", requestKind: kind, entityType: kind === "part_change" ? "part" : "drawing",
    companyId: "company", reviewerUserId: "assigned", requestStatus: "pending", workId: kind === "drawing_rd_void" ? null : "work",
    canonicalEntityId: "object", branchId: "branch", reviewCycleId: "cycle", rowVersion: 1,
    snapshotPayload, snapshotHash: dev087RequestHash(snapshotPayload) };
}
beforeEach(() => {
  query.mockReset().mockResolvedValue([{ code: "A0001", revision_id: "revision" }]);
  evaluate.mockReset().mockImplementation((_tx, _actor, checks: { permissionCode: string }[]) =>
    checks.map(check => ({ ...check, principalId: "principal", allowed: true })));
});
it.each(["drawing_revision","part_change","drawing_rd_void"] as const)("binds %s to one assigned target, without projecting content", async kind => {
  const review = item(kind);
  expect(await legacyReturnTarget(tx, actor, review, true)).toEqual({ code: "A0001", revisionId: "revision" });
  expect(query.mock.calls[0][0]).toContain("FOR UPDATE OF s");
  expect(evaluate.mock.calls[0][2].map((p: { permissionCode: string }) => p.permissionCode))
    .toEqual(["approval.inbox.view","approval.request.decide","pdm.model.review"]);
});
it.each([{ reviewerUserId: null }, { reviewerUserId: "other" }, { companyId: "other" }, { workId: null },
  { snapshotHash: "changed" }, { entityType: "part" as const }, { requestStatus: "applying" as const }])("rejects invalid scope %j", async patch => {
  await expect(legacyReturnTarget(tx, actor, { ...item("drawing_revision"), ...patch })).rejects.toMatchObject({ status: 409 });
  expect(query).not.toHaveBeenCalled();
});
it("rechecks current role on return after a successful read", async () => {
  const review = item("drawing_revision");
  await legacyReturnTarget(tx, actor, review);
  evaluate.mockResolvedValueOnce(evaluate.mock.results[0].value.map((r: {permissionCode:string}) =>
    ({ ...r, allowed: r.permissionCode !== "pdm.model.review" })));
  await expect(legacyReturnTarget(tx, actor, review, true)).rejects.toMatchObject({ status: 403 });
  expect(query).toHaveBeenCalledTimes(1);
});
it("refuses drift and ambiguous bindings", async () => {
  const row = { code: "A0001", revision_id: "other" };
  for (const result of [[], [row], [row, row]]) {
    query.mockResolvedValueOnce(result);
    await expect(legacyReturnTarget(tx, actor, item("drawing_revision"))).rejects.toMatchObject({ status: 409 });
  }
});
