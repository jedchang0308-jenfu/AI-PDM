// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IndependentBomWorkbench } from "@/components/independent-bom-workbench";
import { PdmWorkbenchList } from "@/components/pdm-workbench-list";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

let root: Root, container: HTMLDivElement;
const result = (nextCursor: string | null) => Response.json({
  data: { groups: [], candidate: null, nextCursor, rights: { create: false } }
});
const fetcher = vi.fn(async (url: string, _init?: RequestInit) => result(url.endsWith("cursor=") ? "next" : null));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetcher.mockClear());
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function search(value: string) {
  const input = container.querySelector<HTMLInputElement>(".canonical-search input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("requests the initial query and each cursor once without the typing delay", async () => {
  await act(async () => root.render(<React.StrictMode><IndependentBomWorkbench initialQuery="M" /></React.StrictMode>));
  await tick(0);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/pdm/boms?query=M&cursor="]);
  for (const page of ["下一頁", "上一頁"]) {
    const button = [...container.querySelectorAll("nav button")].find(item => item.textContent === page);
    await act(async () => (button as HTMLButtonElement).click());
    await tick(0);
  }
  await tick(200);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    "/api/pdm/boms?query=M&cursor=", "/api/pdm/boms?query=M&cursor=next", "/api/pdm/boms?query=M&cursor="
  ]);
});

it("cancels stale reads and debounces typing for 200 ms even when returning to the first page", async () => {
  await act(async () => root.render(<IndependentBomWorkbench />));
  await tick(200);
  await act(async () => container.querySelector<HTMLButtonElement>("nav button:last-child")!.click());
  await tick(200);
  const signal = fetcher.mock.calls[1][1]?.signal;
  await search("M");
  expect(signal?.aborted).toBe(true);
  await tick(150);
  await search("M1");
  await tick(199);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await tick(1);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls[2][0]).toBe("/api/pdm/boms?query=M1&cursor=");
  await act(async () => container.querySelector<HTMLButtonElement>("nav button:last-child")!.click());
  await tick(0);
  expect(fetcher.mock.calls[3]?.[0]).toBe("/api/pdm/boms?query=M1&cursor=next");
});

it("preserves first-seen groups, row order and local indices with one key lookup per row", async () => {
  const rows = ["B1", "A1", "B2", "A2", "B3"];
  const key = vi.fn((row: string) => row[0]);
  const open = vi.fn();
  await act(async () => root.render(<PdmWorkbenchList rows={rows} ariaLabel="BOM" selectedKey="B2"
    columns={[{ key: "id", header: "版次", render: (row, index) => row + "-" + index }]}
    getRowKey={row => row} getGroupKey={key} getGroupAriaLabel={row => row[0]} onOpenRow={open} />));
  const groups = [...container.querySelectorAll("tbody")];
  expect(groups.map(group => group.getAttribute("aria-label"))).toEqual(["B", "A"]);
  expect(groups.map(group => group.textContent)).toEqual(["B1-0B2-1B3-2", "A1-0A2-1"]);
  container.querySelector<HTMLTableRowElement>('tr[aria-selected="true"]')!.click();
  expect(open).toHaveBeenCalledWith("B2", 1);
  expect(key).toHaveBeenCalledTimes(rows.length);
});
