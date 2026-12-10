// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SharedNativePdfOcrStatus, useDrawingRecognitionBrowserOcr, type DrawingRecognitionBrowserOcrSession } from "./drawing-recognition-pdf-ocr";

const ocr = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("@/lib/browser-pdf-ocr", () => ({ runBrowserPdfOcr: ocr.run }));
const session: DrawingRecognitionBrowserOcrSession = { id: "session", status: "review", rowVersion: 3,
  pendingClientAdapters: [{ sourceId: "source", fileName: "drawing.pdf", contentHash: "hash", adapterCode: "browser-pdf-ocr.v1" }] };
let root: Root, container: HTMLDivElement;
const fetchMock = vi.fn<typeof fetch>(), onError = vi.fn(), onProjection = vi.fn();
function Harness({ value = session }: { value?: DrawingRecognitionBrowserOcrSession }) { useDrawingRecognitionBrowserOcr({ session: value, onError, onProjection }); return null; }
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetchMock);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  ocr.run.mockResolvedValue({ adapterCode: "browser-pdf-ocr.v1", adapterVersion: "1", status: "succeeded", diagnostics: [], observations: [] });
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
it("keeps the PDF retry visible after native CAD has finished", async () => {
  const retry = vi.fn();
  await act(async () => root.render(<SharedNativePdfOcrStatus session={{ ...session, sharedNativeWorkPending: false }} activity={null}
    pendingFailure={{ sourceId: "source", fileName: "drawing.pdf", message: "下載中斷" }} onRetryPending={retry} />));
  expect(container.textContent).toContain("下載中斷");
  await act(async () => container.querySelector("button")!.click());
  expect(retry).toHaveBeenCalledOnce();
});
it.each(["pending", "partial", "failed", "succeeded"] as const)("renders compact PDF %s independently of native CAD", async status => {
  await act(async () => root.render(<SharedNativePdfOcrStatus session={{ ...session, sharedNativeWorkPending: false,
    pdfOcrSources: [{ sourceId: "source", fileName: "drawing.pdf", status, observationCount: 0, diagnostics: [], requiredOutcomes: [] }] }}
    activity={null} pendingFailure={null} onRetryPending={vi.fn()} onRerun={vi.fn()} />));
  if (status === "succeeded") expect(container.textContent).toBe("");
  else if (status === "pending") expect(container.querySelector(".spin")).not.toBeNull();
  else { expect(container.textContent).toContain("未完整完成"); expect(container.textContent).toContain("重新辨識"); }
});
it("resumes an interrupted current PDF on remount but does not rerun a terminal source", async () => {
  fetchMock.mockImplementation(async (_url, init) => init?.method === "POST" || String(_url).endsWith("/session")
    ? Response.json({ session: { ...session, pendingClientAdapters: [] } })
    : new Response("%PDF-source", { headers: { "content-type": "application/pdf", "content-hash": "hash" } }));
  ocr.run.mockRejectedValueOnce(new DOMException("interrupted", "AbortError"));
  await act(async () => root.render(<Harness />));
  expect(ocr.run).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  await act(async () => root.unmount()); root = createRoot(container);
  await act(async () => root.render(<Harness />));
  expect(ocr.run).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  await act(async () => root.unmount()); root = createRoot(container);
  await act(async () => root.render(<Harness value={{ ...session, pendingClientAdapters: [] }} />));
  expect(ocr.run).toHaveBeenCalledTimes(2);
});

it.each(["queued", "extracting"] as const)("runs PDF OCR during shared native %s work only when the server marks the mixed lease", async (status) => {
  const mixedSession = { ...session, status, sharedNativeWorkPending: true };
  fetchMock.mockImplementation(async (_url, init) => init?.method === "POST" || String(_url).endsWith("/session")
    ? Response.json({ session: { ...mixedSession, pendingClientAdapters: [], pdfOcrSources: [] } })
    : new Response("%PDF-source", { headers: { "content-type": "application/pdf", "content-hash": "hash" } }));
  await act(async () => root.render(<Harness value={mixedSession} />));
  expect(ocr.run).toHaveBeenCalledOnce();
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);

  await act(async () => root.unmount()); root = createRoot(container);
  vi.clearAllMocks();
  await act(async () => root.render(<Harness value={{ ...session, status }} />));
  expect(ocr.run).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("rebases a PDF result on the latest rowVersion after native work wins the first write", async () => {
  const mixedSession = { ...session, status: "extracting", sharedNativeWorkPending: true };
  let resolveOcr!: (value: { adapterCode: "browser-pdf-ocr.v1"; adapterVersion: string; status: "succeeded"; diagnostics: string[]; observations: never[] }) => void;
  ocr.run.mockImplementationOnce(() => new Promise((resolve) => { resolveOcr = resolve; }));
  const latest = { ...mixedSession, rowVersion: 3 };
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/client-adapter-results") && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as { expectedRowVersion: number };
      if (body.expectedRowVersion !== 3) return Response.json({ code: "RECOGNITION_SESSION_STALE", message: "辨識內容已更新。" }, { status: 409 });
      return Response.json({ session: { ...latest, pendingClientAdapters: [], pdfOcrSources: [] } });
    }
    if (url.endsWith("/sources/source/content")) return new Response("%PDF-source", { headers: { "content-type": "application/pdf", "content-hash": "hash" } });
    return Response.json({ session: latest });
  });
  await act(async () => root.render(<Harness value={mixedSession} />));
  expect(ocr.run).toHaveBeenCalledOnce();
  await act(async () => root.render(<Harness value={{ ...mixedSession, rowVersion: 2 }} />));
  await act(async () => {
    resolveOcr({ adapterCode: "browser-pdf-ocr.v1", adapterVersion: "1", status: "succeeded", diagnostics: [], observations: [] });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(ocr.run).toHaveBeenCalledOnce();
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2);
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(String(init?.body)).expectedRowVersion)).toEqual([2, 3]);
  expect(onProjection).toHaveBeenCalledOnce();
  expect(onError).not.toHaveBeenCalled();
});
it.each([
  [" Application/PDF ; charset=binary ", "hash", true],
  ["application/pdfx", "hash", false],
  ["application/octet-stream", "hash", false],
  ["application/pdf; charset=binary", "changed-hash", false]
])("checks response media type and content hash before OCR or submission: %s / %s", async (mimeType, hash, accepted) => {
  fetchMock.mockImplementation(async (_url, init) => init?.method === "POST" || String(_url).endsWith("/session")
    ? Response.json({ session: { ...session, pendingClientAdapters: [] } })
    : new Response("%PDF-source", { headers: { "content-type": mimeType, "content-hash": hash } }));
  await act(async () => root.render(<Harness />));
  if (accepted) {
    expect(ocr.run).toHaveBeenCalledOnce(); expect(onProjection).toHaveBeenCalledOnce(); expect(onError).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  } else {
    expect(ocr.run).not.toHaveBeenCalled(); expect(onProjection).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(hash === "hash" ? "伺服器回傳的來源不是 PDF。" : "PDF 內容已變更，請重新整理後再辨識。");
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  }
});

it("refreshes derived review fields after PDF candidates are written", async () => {
  const projection = { ...session, rowVersion: 4, pendingClientAdapters: [],
    reviewFields: [{ fieldKey: "title", proposedValue: "從動軸組_BS_3xX" }] };
  fetchMock.mockImplementation(async (input, init) => {
    if (init?.method === "POST") return Response.json({ session: { ...session, rowVersion: 4, pendingClientAdapters: [] } });
    if (String(input).endsWith("/session")) return Response.json({ session: projection, meta: { contractToken: "fresh-contract" } });
    return new Response("%PDF-source", { headers: { "content-type": "application/pdf", "content-hash": "hash" } });
  });
  await act(async () => root.render(<Harness />));
  expect(onProjection).toHaveBeenCalledWith({ ...projection, contractToken: "fresh-contract" });
  expect(onError).not.toHaveBeenCalled();
});
