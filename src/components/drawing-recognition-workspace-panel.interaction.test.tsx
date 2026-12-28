// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const ocr = vi.hoisted(() => ({ input: null as any }));
vi.mock("./drawing-recognition-pdf-ocr", () => ({ SharedNativePdfOcrStatus: () => null,
  useDrawingRecognitionBrowserOcr: (input: unknown) => { ocr.input = input; return {}; } }));
import { DrawingRecognitionWorkspacePanel } from "./drawing-recognition-workspace-panel";

const evidence = (id: string, pdf = true) => ({ id, sourceId: pdf ? "pdf" : "cad", sourceFileName: pdf ? "A0054.pdf" : "A0054.SLDASM",
  sourceRole: pdf ? "pdf" : "cad_3d", rawText: id, confidenceBand: "high", pageNumber: pdf ? 2 : null,
  geometry: pdf ? { coordinateSpace: "normalized_page", origin: "top_left", x: .4, y: .8, width: .1, height: .02 } : null });
function session(version = 1) {
  return { id: "session", status: "review_ready", rowVersion: version, warningCount: 0, conflictCount: 0, errorSummary: null,
    sourceContextType: "drawing_revision", sourceContextId: "revision", sourceAssetIds: ["asset"],
    sources: [{ id: "pdf", fileName: "A0054.pdf", sourceRole: "pdf" }, { id: "cad", fileName: "A0054.SLDASM", sourceRole: "cad_3d" }],
    candidates: [ ["drawing_number", "圖號", "identity_relation"], ["revision", "版次", "identity_relation"], ["part_number", "料號", "identity_relation"],
      ["material", "材質", "part_attribute"], ["color", "顏色", "part_attribute"] ].map(([fieldKey, fieldLabel, category]) => ({
      id: fieldKey, fieldKey, fieldLabel, category, proposedValue: `${fieldKey}-${version}`, reviewState: "accepted", confidenceBand: "high",
      proposedOwnerType: "drawing_revision", proposedOwnerId: "revision", currentFormalValue: null,
      observations: [evidence(`${fieldKey}-cad`, false), evidence(`${fieldKey}-pdf`)] })),
    applicationScope: { eligibleParts: [{ id: "p1", partNumber: "A0054-P01" }, { id: "p2", partNumber: "A0054-P02" }], eligiblePartCount: 2, relationScopeFingerprint: "relations" },
    commonFields: [{ fieldKey: "material", value: `material-${version}` }, { fieldKey: "color", value: `color-${version}` }],
    exceptions: [{ partId: "p1", fieldKey: "material", value: "exception" }], handoffControl: { state: "ready", blockers: [] }
  };
}
let root: Root, host: HTMLDivElement;
const locate = vi.fn();
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  locate.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith("/recognition-session")
    ? { feature: { enabled: true }, session: { id: "session", sourceContextType: "drawing_revision", sourceContextId: "revision", sourceAssetIds: ["asset"] } }
    : { session: session() }), { status: 200, headers: { "content-type": "application/json" } })));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });
async function mount() {
  await act(async () => root.render(<DrawingRecognitionWorkspacePanel drawingNumber="A0054-M01" sourceContextType="drawing_revision"
    sourceContextId="revision" sourceAssetIds={["asset"]} onEvidenceSelect={locate} partSelection={{ value: "A0054-P01", options: [], editable: true,
      edit: vi.fn(), compositionStart: vi.fn(), compositionEnd: vi.fn() } as any} />));
}
function input(name: string) {
  const element = host.querySelector<HTMLInputElement>(`input[aria-label^="${name}"]`);
  if (!element) throw Error(`Missing field: ${name}`);
  return element;
}
async function edit(name: string, value: string) {
  await act(async () => {
    const field = input(name);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
it("keeps manual candidate, common and exception edits while untouched values follow new OCR", async () => {
  await mount();
  await edit("圖號辨識／修正值", "manual drawing"); await edit("材質帶入值", "manual material");
  await edit("A0054-P01 材質例外值", "manual exception");
  await act(async () => ocr.input.onProjection(session(2)));
  expect(input("圖號辨識／修正值").value).toBe("manual drawing");
  expect(input("版次辨識／修正值").value).toBe("revision-2");
  expect(input("材質帶入值").value).toBe("manual material");
  expect(input("顏色帶入值").value).toBe("color-2");
  expect(input("A0054-P01 材質例外值").value).toBe("manual exception");
  await act(async () => ocr.input.onProjection(session(1)));
  expect(input("版次辨識／修正值").value).toBe("revision-2");
});
it.each(["圖號辨識／修正值", "材質帶入值", "顏色帶入值", "A0054-P01 材質例外值", "關聯料號"])("focus on %s selects PDF coordinates rather than CAD attributes", async name => {
  await mount(); await act(async () => input(name).focus());
  expect(locate).toHaveBeenLastCalledWith(expect.objectContaining({ sourceId: "pdf", pageNumber: 2, locatable: true,
    geometry: expect.objectContaining({ x: .4, y: .8 }) }));
});
it("preserves edits across the polling read path and updates untouched values", async () => {
  await mount(); await edit("圖號辨識／修正值", "manual drawing"); await edit("材質帶入值", "manual material");
  vi.useFakeTimers();
  await act(async () => ocr.input.onProjection({ ...session(2), status: "extracting" }));
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ session: session(3) }), { status: 200 }));
  await act(async () => vi.advanceTimersByTimeAsync(2500));
  expect(input("圖號辨識／修正值").value).toBe("manual drawing");
  expect(input("材質帶入值").value).toBe("manual material");
  expect(input("版次辨識／修正值").value).toBe("revision-3");
});
it("does not carry one session's edits into another session", async () => {
  await mount(); await edit("材質帶入值", "manual material");
  await act(async () => ocr.input.onProjection({ ...session(2), id: "replacement-session" }));
  expect(input("材質帶入值").value).toBe("material-2");
});
it("clears the previous location when the next field has no source", async () => {
  await mount(); await act(async () => input("材質帶入值").focus());
  await act(async () => input("表面處理帶入值").focus());
  expect(locate).toHaveBeenLastCalledWith(expect.objectContaining({ sourceId: null, geometry: null, locatable: false }));
});

it("shows one localized ownership warning per field and removes it when resolved", async () => {
  await mount();
  const warning = "欄位「material」缺少可驗證的料號歸屬";
  await act(async () => ocr.input.onProjection({ ...session(2),
    handoffControl: { state: "blocked", blockers: [warning, warning] } }));
  expect(host.textContent?.match(/欄位「材質」缺少可驗證的料號歸屬/g)).toHaveLength(1);
  await act(async () => ocr.input.onProjection(session(3)));
  expect(host.textContent).not.toContain("缺少可驗證的料號歸屬");
});
