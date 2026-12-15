// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IndependentBomReviewPanel } from "./independent-bom-review-panel";
import type { BomView } from "@/lib/independent-bom/contract";

const base: BomView = { bomId: "bom", selector: { kind: "review", id: "review" }, label: "0.2", status: "reviewing", rowVersion: 3,
  reviewId: "review", reviewAttempt: 2, purpose: "formal", readonly: true, openingRevisionId: null,
  rights: { edit: true, create: true, submit: true, review: true, publish: true },
  payload: { version: 1, mother: { partId: "mother", number: "A0054-P01", name: "母件", status: "Released" }, lines: [], source: null, sourceDecisions: [], noChildrenConfirmed: true },
  review: { rowVersion: 3, currentAttempt: 2, editableWorkId: "correction", sourceRevisionId: "issued", attempts: [
    { attempt: 1, actor_name: "甲", created_at: "2026-12-11" }, { attempt: 2, actor_name: "乙", created_at: "2026-12-12" }],
    opinions: [{ event_type: "returned", detail: { reason: "軸承用量請修正" }, actor_name: "主管", created_at: "2026-12-12" }],
    currentParts: [], comparison: null, cadAfterSubmission: { available: true, changes: [] } } };
const navigate = vi.fn(), changeAttempt = vi.fn(), reload = vi.fn();
let root: Root, container: HTMLDivElement, fetcher: ReturnType<typeof vi.fn>;
const button = (label: string) => [...container.querySelectorAll("button")].find(item => item.textContent === label);
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fetcher = vi.fn(async () => new Response(JSON.stringify({ data: { revisionId: "formal-1" } }), { status: 200 })); vi.stubGlobal("fetch", fetcher);
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
async function render(view: BomView = base) { await act(async () => root.render(<IndependentBomReviewPanel view={view} onNavigate={navigate} onAttempt={changeAttempt} onReload={reload} />)); }
it("binds approval to the exact current attempt and opens the acknowledged issued revision", async () => {
  await render(); expect(container.textContent).toContain("正式發行 · 來源 0.2");
  expect(container.textContent).toContain("已確認本母件無下階用料");
  expect(button("退回更正")?.disabled).toBe(true);
  await act(async () => button("核准並發行")!.click());
  const [url, init] = fetcher.mock.calls[0]; expect(url).toContain("/reviews/review/decision");
  expect(JSON.parse(init.body)).toMatchObject({ operation: "approve", attempt: 2 }); expect(init.headers["if-match"]).toBe("3");
  expect(navigate).toHaveBeenCalledWith({ kind: "revision", id: "formal-1" });
});
it("offers no mutation actions on a historical attempt even if the case itself is still pending", async () => {
  await render({ ...base, reviewAttempt: 1 });
  expect(container.textContent).toContain("先前送審快照"); expect(button("核准並發行")).toBeUndefined(); expect(button("撤回送審")).toBeUndefined();
  await act(async () => { const select = container.querySelector("select")!; select.value = "2"; select.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(changeAttempt).toHaveBeenCalledWith(2); expect(fetcher).not.toHaveBeenCalled();
});
it("preserves the return reason and sends the user to the same-label correction work", async () => {
  await render({ ...base, status: "returned" });
  expect(container.textContent).toContain("軸承用量請修正");
  await act(async () => button("更正 0.2 並重送")!.click());
  expect(navigate).toHaveBeenCalledWith({ kind: "work", id: "correction" }); expect(fetcher).not.toHaveBeenCalled();
});
it("requires both review and publish rights for the final approval button", async () => {
  await render({ ...base, rights: { ...base.rights, publish: false } });
  expect(button("核准並發行")).toBeUndefined(); expect(container.textContent).toContain("同時具備審核與發行權限");
});
it("shows later CAD changes as information while retaining the current snapshot approval action", async () => {
  const candidate = { key: "gear", parentKey: null, partId: "gear", number: "A0033-P01", name: "齒輪", partStatus: "Released", quantity: "2", unit: "件", included: true };
  await render({ ...base, review: { ...base.review!, cadAfterSubmission: { available: true, changes: [{ key: "gear", lineId: "gear", before: candidate, after: { ...candidate, quantity: "3" } }] } } });
  expect(container.textContent).toContain("送審時 CAD 2 件，新 CAD 3 件"); expect(button("核准並發行")?.disabled).toBe(false);
});
