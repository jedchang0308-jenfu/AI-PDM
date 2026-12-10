// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AssemblyReferencePicker } from "./assembly-reference-picker";
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/assembly-package-upload-client", () => ({ assemblyRequest: request }));
let root: Root, host: HTMLDivElement;
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("React", React);
afterEach(async () => { await act(async () => root?.unmount()); host?.remove(); request.mockReset(); vi.useRealTimers(); });

it("requires explicit version confirmation and sends the saved asset fingerprint, keeping retries on the same command", async () => {
  vi.useFakeTimers();
  const candidate = { bindingId: "binding", assetId: "asset-A", contentHash: "a".repeat(64), fileName: "Child.SLDPRT",
    drawingNumber: "A0030-M01", revision: "0.2", lifecycleState: "preparing" };
  request.mockImplementation(async (_url, options) => {
    if (options?.method === "PATCH") throw new Error("暫時無法讀回");
    return { data: [candidate] };
  });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<AssemblyReferencePicker url="/package" configuration="Default" rowKey="missing"
    reference="Child.SLDPRT" selectionVersion={2} draftVersion={3} onAdopted={() => {}} />));
  await act(async () => host.querySelector<HTMLButtonElement>("button")!.click());
  await act(async () => vi.advanceTimersByTimeAsync(250));
  expect(host.textContent).toContain("A0030-M01 · 0.2");
  expect(request.mock.calls.filter(call => call[1]?.method === "PATCH")).toHaveLength(0);
  await act(async () => host.querySelector<HTMLInputElement>('input[type="radio"]')!.click());
  const confirm = [...host.querySelectorAll("button")].find(button => button.textContent === "確認採用此版本")!;
  await act(async () => confirm.click());
  expect(host.textContent).toContain("暫時無法讀回");
  await act(async () => confirm.click());
  const writes = request.mock.calls.filter(call => call[1]?.method === "PATCH");
  expect(writes).toHaveLength(2);
  expect(writes[0][1].headers["idempotency-key"]).toBe(writes[1][1].headers["idempotency-key"]);
  expect(JSON.parse(writes[0][1].body)).toMatchObject({ action: "adopt-reference", assetId: "asset-A",
    bindingId: "binding", contentHash: candidate.contentHash, selectionVersion: 2, draftVersion: 3, rowKey: "missing" });
});
