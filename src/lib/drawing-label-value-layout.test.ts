import { describe, expect, it } from "vitest";
import { buildDrawingPdfTextLayerBlocks } from "./drawing-pdf-text-layout";
import { buildDrawingOcrSpatialLayoutBlocks } from "./drawing-ocr-spatial-layout";
import { selectDrawingOcrObservations } from "./drawing-ocr-priority-policy";

const item = (str: string, x: number, y: number, width = 20, height = 8) => ({ str, transform: [1, 0, 0, 1, x, y], width, height });
function pdf(items: ReturnType<typeof item>[]) {
  return buildDrawingPdfTextLayerBlocks({ items, pageNumber: 2, pageWidth: 900, pageHeight: 800 });
}
function raster(items: ReturnType<typeof item>[]) {
  return buildDrawingOcrSpatialLayoutBlocks({ pageNumber: 2, canvasWidth: 900, canvasHeight: 800, fallbackConfidence: 95,
    blocks: [{ paragraphs: [{ lines: items.map(value => ({ text: value.str, confidence: 95,
      bbox: { x0: value.transform[4], y0: 800 - value.transform[5] - value.height, x1: value.transform[4] + value.width, y1: 800 - value.transform[5] } })) }] }] });
}
describe.each([["PDF text", pdf], ["raster OCR", raster]] as const)("%s spatial pairing", (_name, build) => {
  it("leaves an empty material cell empty rather than borrowing the company name", () => {
    const result = build([item("材質", 200, 100), item("鉦富機械有限公司", 300, 90, 100)]);
    expect(result.some(block => block.text.startsWith("材質:"))).toBe(false);
  });
  it.each([[230, 100], [200, 88]])("pairs a nearby literal value at %i,%i with locatable geometry", (x, y) => {
    const match = build([item("材質", 200, 100), item("TBD", x, y)]).find(block => block.text === "材質: TBD");
    expect(match).toMatchObject({ pageNumber: 2, geometry: { coordinateSpace: "normalized_page", origin: "top_left" } });
    expect(match!.confidence).toBeLessThan(100);
    expect(selectDrawingOcrObservations([match!]).observations[0]).toMatchObject({ rawValue: "TBD", fieldKey: "material", confidenceBand: "medium" });
    const box = match!.geometry!;
    expect(Number(box.x) + Number(box.width)).toBeLessThanOrEqual(1);
    expect(Number(box.y) + Number(box.height)).toBeLessThanOrEqual(1);
  });
  it("does not cross the next label row into its value", () => {
    const result = build([item("材質", 200, 100), item("熱處理", 200, 88), item("無", 200, 76)]);
    expect(result.some(block => block.text.startsWith("材質:"))).toBe(false);
    expect(result.some(block => block.text === "熱處理: 無")).toBe(true);
  });
  it("leaves equally plausible values unpaired", () => {
    const result = build([item("材質", 200, 100), item("SUS304", 200, 88), item("SUS316", 206, 88)]);
    expect(result.some(block => block.text.startsWith("材質:"))).toBe(false);
  });
  it("pairs the original A0054 title while leaving its empty material and designer cells empty", () => {
    // Positions from the original PDF title block, translated into this page.
    const result = selectDrawingOcrObservations(build([
      item("品名", 620.4, 65.88, 12, 6), item("從動軸組_BS_3xX", 677.88, 59.76, 86.77, 11.04),
      item("圖號", 620.4, 46.56, 12, 6), item("TBD", 658.2, 38.52, 21.4, 11.04),
      item("材質", 223.56, 105.48, 12, 6), item("鉦富機械有限公司", 673.32, 95.04, 96, 12),
      item("設計", 296.4, 46.32, 12, 6), item("用途", 423.48, 46.32, 12, 6),
      item("製作圖", 448.68, 37.92, 33.34, 11.04),
    ]));
    expect(result.observations).toContainEqual(expect.objectContaining({fieldKey: "title", rawValue: "從動軸組_BS_3xX"}));
    expect(result.observations.some(value => value.fieldKey != null && ["material", "drawn_by"].includes(value.fieldKey))).toBe(false);
  });
  it("does not reach across a following label in a wide row", () => {
    const result = build([item("材質", 200, 100), item("圖號", 240, 100), item("TBD", 260, 100)]);
    expect(result.some(block => block.text.startsWith("材質:"))).toBe(false);
  });
});
it("preserves explicit inline labels without guessing a neighbouring value", () => {
  expect(selectDrawingOcrObservations(pdf([item("材質: SUS304", 200, 100, 80)])).observations[0])
    .toMatchObject({ fieldKey: "material", rawValue: "SUS304", confidenceBand: "high" });
});
