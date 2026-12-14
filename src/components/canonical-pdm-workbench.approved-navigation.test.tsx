// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPdmWorkbenchCache } from "@/lib/pdm-workbench-cache";

const harness = vi.hoisted(() => ({ cache: null as ReturnType<typeof createPdmWorkbenchCache> | null }));
vi.mock("@/components/pdm-permission-provider", () => ({
  usePdmPermissions: () => ({ allowsAction: () => false, workbenchCache: harness.cache })
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./canonical-workbench-drawer", () => ({
  CanonicalWorkbenchDrawer: ({ detail, historyRevisionId, error }: any) =>
    <aside data-testid="detail" data-revision={historyRevisionId ?? "work"}>{detail?.data.row.code}{error}</aside>
}));
vi.mock("@/components/pdm-detail-drawer", () => ({ useRememberedDrawerWidth: () => ({ drawerWidth: 480, startDrawerResize: vi.fn() }) }));
vi.mock("@/components/canonical-numbering-create-action", () => ({ CanonicalNumberingCreateAction: () => null }));
vi.mock("@/components/canonical-pdm-preview-gallery", () => ({ CanonicalEntityPreviewGallery: () => null, CanonicalPreviewThumbnail: () => null }));
import { CanonicalPdmWorkbench } from "./canonical-pdm-workbench";

const key = "cw_f708662e-e8ce-43cd-a4bf-d069cb8c395c";
const revisionId = "approved-revision-01";
const work = {
  rowKey: key, entityType: "drawing", entityId: "drawing", code: "A0054-M01", name: "組立圖",
  layer: "rd", layerLabel: "研發版 0.2", revision: "0.2", dataState: "draft", dataStateLabel: "編輯中",
  handling: "owner", handlingLabel: "處理中", blockerReason: null, detailHref: `/numbering/drawings?detail=${key}`,
  rowVersion: 1, basisState: "current", actions: [],
  drawingVersions: { available: { id: revisionId, label: "研發版 0.1" }, inProgress: true },
  versionView: { kind: "work", sourceRowKey: key, revisionId: null }
};
const approved = { ...work, rowKey: `${key}_approved`, revision: "0.1", layerLabel: "研發版 0.1",
  versionView: { kind: "approved", sourceRowKey: key, revisionId } };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
let root: Root, container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  harness.cache = createPdmWorkbenchCache();
  window.history.replaceState(null, "", "/numbering/drawings");
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

function setup(available = true) {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), window.location.origin);
    if (url.pathname === "/api/numbering/series-codes") return json({ seriesCodeOptions: [] });
    if (url.pathname === `/api/numbering/drawings/workbench/${key}`) return json({
      data: { row: available ? work : { ...work, drawingVersions: { available: null, inProgress: true } }, presentation: { kind: "drawing" } },
      meta: { contractToken: "fixture" }
    });
    if (url.pathname === "/api/numbering/drawings/workbench") return json({
      data: { groups: [{ groupKey: "drawing", rows: [approved, work] }], nextCursor: null, previousCursor: null,
        totalGroups: 1, totalRows: 2, previewEnabled: false }, meta: { contractToken: "fixture" }
    });
    return json({ error: { message: "unexpected request" } }, 404);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
async function render() {
  await act(async () => { root.render(<CanonicalPdmWorkbench entityType="drawing" />); });
  // The restored filters and initial list are coalesced into one zero-delay task.
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}
async function clickRow(rowKey: string) {
  await act(async () => {
    container.querySelector<HTMLButtonElement>(`[data-row-key="${rowKey}"] .canonical-row-open`)!.click();
    await vi.dynamicImportSettled();
  });
}

it("opens the approved revision using its source key and returns to the editable revision", async () => {
  const fetcher = setup(); await render(); await clickRow(approved.rowKey);
  expect(new URL(window.location.href).searchParams.get("detail")).toBe(key);
  expect(new URL(window.location.href).searchParams.get("historyRevision")).toBe(revisionId);
  expect(container.querySelector('[data-testid="detail"]')?.getAttribute("data-revision")).toBe(revisionId);
  expect(fetcher.mock.calls.some(([url]) => String(url).includes("_approved"))).toBe(false);
  await clickRow(key);
  expect(new URL(window.location.href).searchParams.has("historyRevision")).toBe(false);
  expect(container.querySelector('[data-testid="detail"]')?.getAttribute("data-revision")).toBe("work");
});

it("normalizes an existing approved display-key link without fetching that display key", async () => {
  window.history.replaceState(null, "", `/numbering/drawings?detail=${key}_approved`);
  const fetcher = setup(); await render(); await act(async () => { await vi.dynamicImportSettled(); });
  expect(new URL(window.location.href).searchParams.get("detail")).toBe(key);
  expect(new URL(window.location.href).searchParams.get("historyRevision")).toBe(revisionId);
  expect(container.querySelector('[data-testid="detail"]')?.getAttribute("data-revision")).toBe(revisionId);
  expect(fetcher.mock.calls.some(([url]) => String(url).includes("_approved"))).toBe(false);
});

it("keeps the specified approved revision on a normalized link after reload", async () => {
  window.history.replaceState(null, "", `/numbering/drawings?detail=${key}&historyRevision=${revisionId}`);
  setup(); await render(); await act(async () => { await vi.dynamicImportSettled(); });
  expect(container.querySelector('[data-testid="detail"]')?.getAttribute("data-revision")).toBe(revisionId);
});

it("does not fall back to the editable revision when an old approved link has no approved revision", async () => {
  window.history.replaceState(null, "", `/numbering/drawings?detail=${key}_approved`);
  setup(false); await render(); await act(async () => { await vi.dynamicImportSettled(); });
  expect(container.textContent).toContain("目前沒有可開啟的核准版");
  expect(container.querySelector('[data-testid="detail"]')?.textContent).not.toContain("A0054-M01");
});
