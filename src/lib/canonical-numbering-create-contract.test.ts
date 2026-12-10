import { describe, expect, it } from "vitest";
import { createIntentLabel, createResultDestination, intentToRequest, resolveCreateGoal, safeCreateReturnTo, type CanonicalNumberingCreateIntent } from "./canonical-numbering-create-contract";

describe("DEV133 intent and origin are independent", () => {
  it("keeps old explicit targets while general entrypoints use guided", () => {
    expect(resolveCreateGoal("guided", "drawing")).toBe("guided");
    expect(resolveCreateGoal("part", "drawing")).toBe("part");
    expect(resolveCreateGoal(undefined, "drawing")).toBe("drawing");
  });
  it.each(["https://evil.test", "//evil.test", "/\\evil.test", "/parts\n", "javascript:alert(1)"])("rejects unsafe return %s", value => {
    expect(safeCreateReturnTo(value)).toBe("");
  });
  it("retains filters, object and tab in a local return", () => {
    expect(safeCreateReturnTo("/numbering/drawings?detail=row#relations")).toBe("/numbering/drawings?detail=row#relations");
  });
  it("blank part allocation never auto-links M01; selected M02 and exact work stay together", () => {
    const blank: CanonicalNumberingCreateIntent = { scope: "existing_root", content: "part", rootCode: "A0054" };
    expect(intentToRequest(blank).body).toMatchObject({ linkRelationType: "none" });
    expect(intentToRequest({ ...blank, linkDrawingNumber: "A0054-M02", sourceDrawingWorkId: "work-m02" }).body)
      .toMatchObject({ linkRelationType: "primary_manufacturing", linkDrawingNumber: "A0054-M02", sourceDrawingWorkId: "work-m02", sourceEntrypoint: "drawing_workspace" });
  });
  it("new drawing opens its exact work; a new part opens its actual canonical row", () => {
    const drawing: CanonicalNumberingCreateIntent = { scope: "new_root", content: "drawing", coreName: "固定座", itemKind: "manufactured", purposeCode: "M" };
    const result = { root: { rootCode: "A0054" }, drawingNumber: { drawingNumber: "A0054-M01" }, drawingWork: { drawingId: "drawing-new", workId: "work-new" }, partNumber: { partNumber: "A0054-P01" }, partRowKey: "actual-state-row" };
    expect(createResultDestination(drawing, result, "/numbering/drawings?layout=preview")).toContain("/drawing-new/workspace?workId=work-new&returnTo=");
    const part: CanonicalNumberingCreateIntent = { scope: "existing_root", content: "part", rootCode: "A0054" };
    expect(createResultDestination(part, result)).toBe("/parts?query=A0054-P01&detail=actual-state-row");
    expect(createIntentLabel(drawing)).toBe("建立研發圖面");
    expect(createIntentLabel(part)).toBe("同根號下新增料號");
  });
  it("returns a BOM-created part to its source node without writing a BOM from the navigation URL", () => {
    const part: CanonicalNumberingCreateIntent = { scope:"existing_root",content:"part",rootCode:"A0054" };
    const result={partNumber:{id:"new-part",partNumber:"A0054-P02"}};
    const destination=createResultDestination(part,result,"/numbering/assembly-boms/workspace?workId=work&packageId=package&node=bolt&configuration=Default");
    const url=new URL(destination,"https://pdm.local");
    expect(url.searchParams.get("node")).toBe("bolt");
    expect(url.searchParams.get("createdPart")).toBe("new-part");
    expect(createResultDestination(part,result,"https://external.invalid/numbering/assembly-boms/workspace?node=bolt")).toBe("/parts?query=A0054-P02");
  });
});
