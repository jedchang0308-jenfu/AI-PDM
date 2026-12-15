// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IndependentBomCadPanel } from "./independent-bom-cad-panel";
import { importBomCad } from "@/lib/independent-bom/cad";
import type { BomCadSource, BomPayload } from "@/lib/independent-bom/contract";

const source: BomCadSource = { packageId: "pkg", analysisId: "analysis", drawingId: "drawing", revisionId: "revision", revisionLabel: "0.1",
  configuration: "預設", selectionVersion: 1, draftVersion: 1, archiveSha256: "archive", analysisDigest: "digest", mainEntryKey: "main",
  candidates: [{ key: "gear", parentKey: null, partId: "gear", number: "A0033-P01", name: "齒輪", partStatus: "Released", quantity: "2", unit: "件", included: true }] };
const empty: BomPayload = { version: 1, mother: { partId: "mother", number: "A0054-P01", name: "組立", status: "Released" },
  lines: [], source: null, sourceDecisions: [], noChildrenConfirmed: false };
let root: Root, container: HTMLDivElement, fetcher: ReturnType<typeof vi.fn>;
const apply = vi.fn(async () => false);
const response = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fetcher = vi.fn(async () => response({ source: { ...source, candidates: [{ ...source.candidates[0], quantity: "4" }] }, sourceToken: "new-token", rowVersion: 1 }));
  vi.stubGlobal("fetch", fetcher); container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const button = (label: string) => [...container.querySelectorAll("button")].find(item => item.textContent === label)!;
async function render(payload: BomPayload, editable = true) {
  await act(async () => root.render(<IndependentBomCadPanel bomId="bom" workId="work" payload={payload} editable={editable} busy={false} onApply={apply} />));
}
it("reads differences without writes, shows the current manual quantity and submits only explicitly selected decisions", async () => {
  const payload = importBomCad(empty, source, ["gear"], key => key); payload.lines[0].quantity = "3";
  await render(payload); expect(button("查看用料差異")).toBeDefined();
  expect(fetcher.mock.calls.every(call => !call[1]?.method)).toBe(true); expect(apply).not.toHaveBeenCalled();
  await act(async () => button("查看用料差異").click());
  expect(container.textContent).toContain("現有 3 件 → CAD 4 件");
  expect(button("套用並儲存").disabled).toBe(true);
  await act(async () => container.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click());
  await act(async () => button("套用並儲存").click());
  expect(apply).toHaveBeenCalledWith({ operation: "apply", source: undefined, sourceToken: "new-token", resolutions: [{ key: "gear", decision: "keep" }] });
  // A same-source refresh must not clear an engineer's unfinished choices.
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].checked).toBe(true);
});
it("opens the first unresolved CAD row on a submission error without adopting it", async () => {
  const payload = importBomCad(empty, source, ["gear"], key => key);
  await render(payload);
  await act(async () => root.render(<IndependentBomCadPanel bomId="bom" workId="work" payload={payload} editable
    busy={false} onApply={apply} openDifferences={1} />));
  expect(document.activeElement?.querySelector("strong")?.textContent).toBe("A0033-P01");
  expect(container.querySelector("input:checked")).toBeNull();
  expect(apply).not.toHaveBeenCalled();
});
it("defaults same-parent manual duplicates to unchecked and leaves the manual quantity visible", async () => {
  const payload = structuredClone(empty); payload.lines = [{ id: "manual-gear", parentId: null, partId: "gear", number: "A0033-P01", name: "齒輪",
    partStatus: "Released", quantity: "3.5", unit: "件", included: true, origin: "manual", sourceKey: null }];
  fetcher.mockImplementation(async url => String(url).includes("cad-sources") ? response({ sources: [{ packageId: "pkg", drawingNumber: "A0054-M01", fileName: "main.sldasm",
    revisionLabel: "0.1", configurations: ["預設"], status: "complete" }], nextCursor: null }) : response({ source, sourceToken: "token", rowVersion: 1 }));
  await render(payload); expect(fetcher).not.toHaveBeenCalled();
  await act(async () => button("從 CAD 帶入用料").click());
  await act(async () => button("預設").click());
  expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);
  expect(container.textContent).toContain("3.5 件");
  await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await act(async () => button("套用並儲存").click());
  expect(apply).toHaveBeenCalledWith({ operation: "apply", source: { packageId: "pkg", configuration: "預設" }, sourceToken: "token", selectedKeys: ["gear"] });
});
it("allows read-only inspection of CAD changes without adoption controls", async () => {
  await render(importBomCad(empty, source, ["gear"], key => key), false);
  await act(async () => button("查看用料差異").click());
  expect(container.querySelector("fieldset")?.disabled).toBe(true);
  expect(button("套用並儲存")).toBeUndefined(); expect(apply).not.toHaveBeenCalled();
});
it("does not show a difference entry for a version-only source update", async () => {
  fetcher.mockImplementation(async () => response({ source: { ...source, revisionLabel: "0.2" }, sourceToken: "version-only", rowVersion: 1 }));
  await render(importBomCad(empty, source, ["gear"], key => key));
  expect(button("查看用料差異")).toBeUndefined();
});
