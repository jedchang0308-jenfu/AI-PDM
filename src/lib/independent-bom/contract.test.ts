import { describe, expect, it } from "vitest";
import { bomSubmissionIssues, compareBomLines, effectiveBomLines, parseBomLineEdits, type BomLine, type BomPayload } from "./contract";
import { addAssemblyQuantities } from "@/lib/bom-quantity";

const line = (id: string, patch: Partial<BomLine> = {}): BomLine => ({ id, parentId: null, partId: "part-" + id,
  number: id, name: id, partStatus: "Released", quantity: "2", unit: "件", included: true, origin: "manual", sourceKey: null, ...patch });
const payload = (lines: BomLine[]): BomPayload => ({ version: 1, mother: { partId: "mother", number: "A0054-P01", name: "組立", status: "Released" },
  lines, noChildrenConfirmed: false, source: null, sourceDecisions: [] });

describe("independent BOM editable and submission contract", () => {
  it("rejects a zero-child declaration that contradicts included materials", () => {
    expect(bomSubmissionIssues({ ...payload([line("bearing")]), noChildrenConfirmed: true }, "formal"))
      .toContainEqual({ lineId: null, field: "noChildrenConfirmed", message: "已有納入用料，請取消無下階用料的確認" });
  });
  it("keeps positive decimal precision without floating point and strips untrusted mapped names", () => {
    const rows = parseBomLineEdits([line("oil", { quantity: "12345678901234567890.1234500", name: "潤滑脂" })]);
    expect(rows[0].quantity).toBe("12345678901234567890.12345");
    expect(rows[0].number).toBeNull(); expect(rows[0].partStatus).toBeNull();
    expect(addAssemblyQuantities("99999999999999999999.99999", "0.00001")).toBe("100000000000000000000");
  });
  it("rejects duplicate line identities and structural cycles while retaining an orphan for correction", () => {
    expect(() => parseBomLineEdits([line("a"), line("a")])).toThrow("BOM_LINE_ID_DUPLICATE");
    expect(() => parseBomLineEdits([line("a", { parentId: "b" }), line("b", { parentId: "a" })])).toThrow("BOM_TREE_CYCLE");
    const rows = parseBomLineEdits([line("oil", { parentId: "removed-parent", partId: null })]);
    expect(rows[0].parentId).toBe("removed-parent");
    expect(bomSubmissionIssues(payload(rows), "research").map(issue => issue.field)).toEqual(["partId", "parentId"]);
  });
  it("allows unmapped named manual lines in a draft and reports their exact row on submission", () => {
    const rows = parseBomLineEdits([line("oil", { partId: null, quantity: "2.5", unit: "g", name: "潤滑脂" })]);
    expect(rows[0]).toMatchObject({ id: "oil", quantity: "2.5", unit: "g", name: "潤滑脂", origin: "manual" });
    expect(bomSubmissionIssues(payload(rows), "research")).toEqual([{ lineId: "oil", field: "partId", message: "待指定料號" }]);
  });
  it("permits valid Draft mother/children for research but requires Released identities for formal", () => {
    const value = payload([line("bearing", { partStatus: "Draft" })]); value.mother.status = "Draft";
    expect(bomSubmissionIssues(value, "research")).toEqual([]);
    expect(bomSubmissionIssues(value, "formal").map(issue => [issue.lineId, issue.message])).toEqual([[null, "母件料號尚未發行"], ["bearing", "料號尚未發行"]]);
  });
  it("excludes the complete excluded subtree from quantities and material requirements", () => {
    const rows = [line("fixture", { included: false, partId: null }), line("bolt", { parentId: "fixture", partId: null }), line("bearing")];
    expect(effectiveBomLines(rows).map(row => row.id)).toEqual(["bearing"]);
    expect(bomSubmissionIssues(payload(rows), "formal")).toEqual([]);
    expect(rows).toHaveLength(3);
  });
  it("does not mistake undecided items for an empty BOM declaration", () => {
    const value = payload([line("unknown", { included: null })]); value.noChildrenConfirmed = true;
    expect(bomSubmissionIssues(value, "formal")).toContainEqual({ lineId: "unknown", field: "included", message: "請決定是否納入用料" });
    expect(bomSubmissionIssues(payload([]), "formal")[0].field).toBe("noChildrenConfirmed");
    expect(bomSubmissionIssues({ ...payload([]), noChildrenConfirmed: true }, "formal")).toEqual([]);
  });
  it("rejects material recursion and keeps identical parts under different parents as separate positions", () => {
    const rows = [line("parent", { partId: "bearing" }), line("child", { partId: "bearing", parentId: "parent" })];
    expect(bomSubmissionIssues(payload(rows), "formal")).toContainEqual({ lineId: "child", field: "partId", message: "同一路徑不可重複引用相同料號" });
    expect(bomSubmissionIssues(payload([line("one", { partId: "bearing" }), line("two", { partId: "bearing" })]), "formal")).toEqual([]);
  });
  it("compares stable positions including removals, exclusion and exact quantity changes", () => {
    const changes = compareBomLines([line("a"), line("b"), line("same")], [line("a", { quantity: "3" }), line("c"), line("same")]);
    expect(changes.map(item => [item.id, item.before?.quantity ?? null, item.after?.quantity ?? null])).toEqual([["a", "2", "3"], ["b", "2", null], ["c", null, "2"]]);
  });
});
