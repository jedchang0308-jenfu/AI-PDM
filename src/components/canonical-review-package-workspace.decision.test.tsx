// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CanonicalReviewPackageWorkspace, type CanonicalReviewPackageShell } from "./canonical-review-package-workspace";

const mocks = vi.hoisted(() => ({ request: vi.fn(), notify: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/pdm-permission-client", () => ({ pdmPermissionFetch: mocks.request }));
vi.mock("@/lib/pdm-current-user-client", () => ({ notifyPdmApprovalInboxChanged: mocks.notify }));
vi.mock("next/navigation", () => ({ useRouter: () => mocks, usePathname: () => "/approvals/test",
  useSearchParams: () => new URLSearchParams("activeTarget=drawing:d") }));
vi.mock("./canonical-review-target-workspace", () => ({ CanonicalReviewTargetWorkspace: () => null }));

function shell(): CanonicalReviewPackageShell {
  const part = (number: string, submitted: boolean): CanonicalReviewPackageShell["targets"][number] => ({
    targetKey: `part:${number}`, targetId: number, entityType: "part", number, identity: {}, revision: null,
    scope: submitted ? "submitted" : "context_only", markers: { submitted, change: null, risk: null },
    evidenceHash: "hash", fileCount: 0, attachmentCount: 0 });
  const drawing = { ...part("d", true), targetKey: "drawing:d" as const, entityType: "drawing" as const };
  return { schemaVersion: "pdm-review-package-v3", requestId: "request", requestKind: "drawing_revision",
    entityType: "drawing", entityId: "d", rowVersion: 3, packageHash: "sealed", submittedAt: "2026-12-02",
    primaryTargetKey: drawing.targetKey, root: { id: "root", code: "A0054" },
    matrix: { rootId: "root", rootCode: "A0054", evidenceHash: "hash", drawings: [], parts: [], cells: [] },
    targets: [drawing, part("P01", true), part("P02", true), part("P03", true), part("released", false), part("ref", false)],
    actions: [{ key: "approve", label: "核准" }, { key: "return_for_correction", label: "退回修改" }],
    initialTarget: { axisId: "d", targetKey: drawing.targetKey, scope: "submitted", evidenceHash: "hash",
      markers: drawing.markers, drift: { changed: false, status: "unchanged", changedSections: [], currentEvidenceHash: "hash" },
      workspace: { kind: "drawing", entityId: "d", revisionId: "revision", identity: { code: "d",
        name: "圖面", revision: "1", purposeCode: null, purposeDescription: null },
        payload: {}, baselinePayload: {}, files: [], attachments: [], recognition: null } } };
}

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); });

it("counts only first releases, prevents duplicate clicks and retries an unconfirmed decision with the same key", async () => {
  await act(async () => root.render(<CanonicalReviewPackageWorkspace requestId="request" initialShell={shell()} initialContractToken="contract" />));
  expect(host.querySelector("summary")?.textContent).toBe("核准範圍（4）");
  expect([...host.querySelectorAll("details button")].map(button => button.textContent)).toEqual(["d", "P01", "P02", "P03"]);
  const approve = host.querySelector<HTMLButtonElement>("footer .primary-button")!;
  expect(approve.textContent).toBe("核准圖面及 3 個料號");
  mocks.request.mockRejectedValueOnce(new TypeError("network"))
    .mockResolvedValueOnce(new Response("{}"))
    .mockResolvedValueOnce(Response.json({ data: { acknowledged: true } }));
  await act(async () => { approve.click(); approve.click(); });
  expect(mocks.request).toHaveBeenCalledTimes(1);
  await act(async () => approve.click());
  expect(host.querySelector("[role=alert]")?.textContent).toContain("尚未收到審核結果");
  expect(mocks.notify).not.toHaveBeenCalled();
  expect(mocks.push).not.toHaveBeenCalled();
  await act(async () => approve.click());
  const keys = mocks.request.mock.calls.map(([, options]) => options.headers["idempotency-key"]);
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0], keys[0]]);
  expect(mocks.notify).toHaveBeenCalledOnce();
  expect(mocks.push).toHaveBeenCalledOnce();
});

it("offers only return when the server marks the submitted basis stale", async () => {
  const stale = shell();
  stale.actions = [{ key: "return_for_correction", label: "退回修改" }];
  await act(async () => root.render(<CanonicalReviewPackageWorkspace requestId="request" initialShell={stale} />));
  expect(host.querySelector("footer .primary-button")).toBeNull();
  expect(host.querySelector("footer")?.textContent).toContain("退回修改");
});
