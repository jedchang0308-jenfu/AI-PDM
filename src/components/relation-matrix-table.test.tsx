// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { RelationMatrixTable, type RelationMatrixCell } from "./relation-matrix-table";

afterEach(() => vi.unstubAllGlobals());

it("shows an empty relationship consistently and reuses the index until the cells change", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const axis = Array.from({ length: 10 }, (_, i) => ({ id: String(i), number: String(i), detailHref: null }));
  const readPart = vi.fn((number: string) => number);
  const cells: RelationMatrixCell[] = axis.flatMap(part => axis.map(drawing => ({
    get partNumber() { return readPart(part.number); },
    drawingNumber: drawing.number,
    relationType: null
  })));
  const render = (matrix: RelationMatrixCell[], query: string) => act(() => {
    root.render(<RelationMatrixTable rootCode="TEST" drawings={axis} parts={axis} matrix={matrix} query={query} />);
  });
  try {
    await render(cells, "");
    const initialReads = readPart.mock.calls.length;
    expect(initialReads).toBeGreaterThan(0);
    expect.soft(host.querySelector("td")?.textContent).toBe("");
    expect.soft(host.querySelector("td")?.getAttribute("aria-label")).toBe("0 與 0：無關係");
    await render(cells, "0");
    expect(readPart.mock.calls.length - initialReads).toBe(0);
    await render([{ partNumber: "0", drawingNumber: "0", relationType: "reference" }], "0");
    expect(host.querySelector("td")?.textContent).toBe("參考");
  } finally {
    await act(() => root.unmount());
  }
});
