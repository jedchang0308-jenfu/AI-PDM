// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ApprovalRequestWorkspace } from "./approval-request-workspace";

const { push, decide } = vi.hoisted(() => ({ push: vi.fn(), decide: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/pdm-permission-client", () => ({ pdmPermissionFetch: decide }));
vi.mock("@/lib/pdm-current-user-client", () => ({ notifyPdmApprovalInboxChanged: vi.fn() }));
vi.mock("@/components/canonical-review-package-workspace", () => ({ CanonicalReviewPackageWorkspace: () => <div>核准</div> }));

it("offers only return for an assigned narrow review and sends its exact version", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: {
    schemaVersion: "legacy-v1", code: "A0001-M01", requestId: "request", rowVersion: 3,
    entityType: "drawing", requestKind: "drawing_revision"
  }, meta: { contractToken: "test" } })));
  decide.mockResolvedValue(Response.json({ data: { acknowledged: true } }));
  const el = document.createElement("div"), root = createRoot(el);
  try {
    await act(async () => root.render(<ApprovalRequestWorkspace requestId="request" />));
    expect(el.textContent).toContain("A0001-M01");
    expect(el.textContent).not.toContain("核准");
    await act(async () => el.querySelector<HTMLButtonElement>(".primary-button")!.click());
    expect(decide).toHaveBeenCalledWith("/api/pdm/review-requests/request/decisions", expect.objectContaining({
      headers: expect.objectContaining({ "if-match": '"3"' }), body: JSON.stringify({ decision: "return_for_correction" })
    }));
    expect(push).toHaveBeenCalledOnce();
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals(); }
});
