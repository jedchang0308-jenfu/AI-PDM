import { describe, expect, it } from "vitest";
import { projectCanonicalWorkbenchRow, projectCanonicalWorkbenchRows, type CanonicalWorkbenchActor, type CanonicalWorkbenchStateRecord } from "./pdm-canonical-workbench-state";

const owner: CanonicalWorkbenchActor = {
  id: "owner", companyId: "company", canEditNonOwned: false,
  permissions: {
    createWork: true, updateWork: true, submitWork: true, cancelWork: true,
    decideReview: false, obsoleteDrawing: false
  }
};

const draft: CanonicalWorkbenchStateRecord = {
  id: "row", aggregateId: "aggregate", companyId: owner.companyId, entityType: "drawing",
  canonicalEntityId: "drawing", code: "A0001-M01", name: "驗證圖面",
  dataLayer: "drawing_rd", branchId: "branch", branchStatus: "open",
  revisionId: "revision-02", revision: "0.2", approvedBranchRevision: { id: "revision-01", revision: "0.1" },
  dataState: "editing", workId: "work-02", workOwnerId: owner.id, handling: "owner",
  reviewRequestId: null, reviewerUserId: null, blockerReason: null, rowVersion: 2, openBranchCount: 1,
  baseProductionRevisionId: null, currentProductionRevisionId: null, currentProductionRowId: null,
  basisState: "preproduction", updatedAt: "2026-11-27T00:00:00Z"
};

describe("drawing workbench versions", () => {
  it.each([["editing", "owner"], ["reviewing", "review_owner"], ["publishing", "system"]] as const)(
    "presents approved and work revisions separately during %s", (dataState, handling) => {
      const rows = projectCanonicalWorkbenchRows({ ...draft, dataState, handling }, owner);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        rowKey: "cw_row_approved", revision: "0.1", dataState: "available",
        actions: [], versionView: { kind: "approved", sourceRowKey: "cw_row", revisionId: "revision-01" }
      });
      expect(rows[1]).toMatchObject({
        rowKey: "cw_row", revision: "0.2", dataState,
        versionView: { kind: "work", sourceRowKey: "cw_row", revisionId: null }
      });
    });

  it("shows one approved row after the work takes effect", () => {
    const rows = projectCanonicalWorkbenchRows({
      ...draft, approvedBranchRevision: { id: "revision-02", revision: "0.2" },
      workId: null, dataState: "available", handling: "none"
    }, owner);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ revision: "0.2", versionView: { kind: "approved", revisionId: "revision-02" } });
  });
  it.each([
    ["editing", "owner"], ["reviewing", "review_owner"], ["publishing", "system"]
  ] as const)("keeps 0.1 available while 0.2 is %s", (dataState, handling) => {
    const row = projectCanonicalWorkbenchRow({ ...draft, dataState, handling }, owner);
    expect(row).toMatchObject({
      rowKey: "cw_row", revision: "0.2", dataState,
      drawingVersions: { available: { id: "revision-01", label: "研發版 0.1" }, inProgress: true }
    });
    expect(row.actions.some((action) => action.key === "edit")).toBe(dataState === "editing");
  });

  it("keeps the row key as 0.2 becomes available", () => {
    const row = projectCanonicalWorkbenchRow({
      ...draft, approvedBranchRevision: { id: "revision-02", revision: "0.2" },
      workId: null, workOwnerId: null, handling: "none", dataState: "available", rowVersion: 3
    }, owner);
    expect(row).toMatchObject({
      rowKey: "cw_row",
      drawingVersions: { available: { id: "revision-02", label: "研發版 0.2" }, inProgress: false }
    });
  });

  it("leaves the available version empty before a first approval", () => {
    const row = projectCanonicalWorkbenchRow({ ...draft, approvedBranchRevision: null }, owner);
    expect(row.drawingVersions).toEqual({ available: null, inProgress: true });
  });
});
