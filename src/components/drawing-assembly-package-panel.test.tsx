// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DrawingAssemblyPackagePanel } from "./drawing-assembly-package-panel";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/assembly-package-upload-client", () => ({ assemblyRequest: request, AssemblyHttpError: Error }));
vi.mock("./drawing-assembly-bom-draft", () => ({
  AssemblyBomDraft: ({ reparseAction }: { reparseAction: React.ReactNode }) => <div>{reparseAction}</div>
}));

let root: Root;
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  request.mockReset();
});

async function mount(editable: boolean, active: boolean, frozen: boolean) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  request.mockResolvedValue({ data: { packageId: "pack", status: "blocked", active,
    diagnostic: "assembly_document_open_failed", bomConfigurations: [{ name: "Default" }] } });
  const element = document.createElement("div");
  root = createRoot(element);
  await act(async () => root.render(<DrawingAssemblyPackagePanel base="/packs" editable={editable} frozen={frozen} />));
  return element;
}

it("places one reparse action beside the failure reason even when a draft is shown", async () => {
  const element = await mount(true, true, false);
  const status = element.querySelector('[role="status"]')!;
  expect(status.textContent).toContain("無法開啟包內的 CAD 檔案");
  expect(status.parentElement?.querySelector("button")?.textContent).toBe("重新分析組立結構");
  expect(element.querySelectorAll("button")).toHaveLength(1);
});

it.each([[false, true, false], [true, false, false], [true, true, true]])(
  "keeps the diagnostic without retry when editable=%s active=%s frozen=%s", async (editable, active, frozen) => {
    const element = await mount(editable, active, frozen);
    expect(element.textContent).toContain("無法開啟包內的 CAD 檔案");
    expect(element.querySelector("button")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
