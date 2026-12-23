import { describe, expect, it, afterEach, vi } from "vitest";
import { bomSubmissionIssues, compareBomLines, effectiveBomLines, parseBomLineEdits, type BomLine, type BomPayload } from "./contract";
import { addAssemblyQuantities } from "../bom-quantity";
import { bomCadCandidates } from "./cad-source";
import type { AssemblyArchiveManifest } from "../assembly-archive";
import type { AssemblyBomRow } from "../drawing-assembly-bom";
import { bomRequest } from "./client";
import { productionSliceDeniedPayload } from "../production-slice";
import { bomComparisonTree } from "./comparison";
import { mergeBomDraft, resolveBomDraftConflict } from "./recovery";

// contract
{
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
}

// cad-source
{
  const manifest = { entries: [{ entryKey: "file", windowsKey: "parts/gear.sldprt" }, { entryKey: "sub", windowsKey: "sub.sldasm" }] } as AssemblyArchiveManifest;
  const row = (id: string, patch: Partial<AssemblyBomRow> = {}): AssemblyBomRow => ({ rowKey: id, parentKey: "root", entryKey: "file", configuration: "預設",
    occurrenceKey: "root/gear-1", partId: "gear", partNumber: "A0033-P01", cadPartNumber: "A0033-P01", disposition: "matched", quantity: "2", unit: "件", includedInBom: true, ...patch });
  describe("native CAD projection to stable independent BOM candidates", () => {
    it("does not use archive-bound row IDs, quantity or mapped part as the row identity", () => {
      const before = bomCadCandidates([row("old-archive-row")], manifest)[0];
      const after = bomCadCandidates([row("new-archive-row", { quantity: "3", partId: "new-part", occurrenceKey: "new-root/gear-1",
        occurrences: [{ occurrenceKey: "new-root/gear-1" }, { occurrenceKey: "new-root/gear-2" }] })], manifest)[0];
      expect(after.key).toBe(before.key); expect(after.quantity).toBe("3"); expect(after.partId).toBe("new-part");
    });
    it("keeps separate direct parents and same-file sibling placements distinct", () => {
      const rows = bomCadCandidates([row("parent", { entryKey: "sub", partId: "sub", occurrenceKey: "root/sub-1" }),
        row("root-gear"), row("nested-gear", { parentKey: "parent" })], manifest);
      expect(rows[1].key).not.toBe(rows[2].key); expect(rows[2].parentKey).toBe(rows[0].key);
      const siblings = bomCadCandidates([row("left", { occurrenceKey: "root/gear-left" }), row("right", { occurrenceKey: "root/gear-right" })], manifest);
      expect(siblings[0].key).not.toBe(siblings[1].key);
    });
    it("does not turn suggestions into mapped material identities", () => {
      const result = bomCadCandidates([row("suggested", { disposition: "suggested", partId: null, partNumber: null, suggestedPartId: "gear", suggestedPartNumber: "A0033-P01" })], manifest);
      expect(result[0]).toMatchObject({ partId: null, number: null });
    });
    it("passes only verified reference evidence with actual matched material", () => {
      const evidence = { matchBasis: "confirmed_reference", sourceKind: "drawing" };
      expect(bomCadCandidates([row("item", { sourceEvidence: evidence })], manifest)[0])
        .toMatchObject({ ...evidence, partId:"gear", number:"A0033-P01", quantity:"2", included:true });
      expect(bomCadCandidates([row("pending", { sourceEvidence: evidence, disposition:"conflict", partId:null })], manifest)[0])
        .not.toHaveProperty("matchBasis");
    });
    it("rejects ambiguous or cyclic native parent structures instead of flattening their quantities", () => {
      expect(() => bomCadCandidates([row("a", { parentKey: "b" }), row("b", { parentKey: "a" })], manifest)).toThrow("循環");
      expect(() => bomCadCandidates([row("a"), row("b")], manifest)).toThrow("無法唯一對應");
    });
  });
}

describe("client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [productionSliceDeniedPayload("POST /api/pdm/boms", "official-numbering-draft"), "feature_not_open_in_production_slice", "正式環境尚未開放"],
    [{ error: "permission_not_granted" }, "permission_not_granted", "權限"],
    [{ error: { code: "WORKBENCH_BAD_REQUEST", message: "無法編輯此用料" } }, "WORKBENCH_BAD_REQUEST", "無法編輯此用料"],
  ] as const)("preserves a 403 reason for %s", async (body, code, message) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status: 403 })));
    await expect(bomRequest("/api/pdm/boms", { method: "POST" })).rejects.toMatchObject({
      status: 403, code, message: expect.stringContaining(message),
    });
  });
});

// comparison
{
  const row = (id: string, parentId: string | null = null, quantity = "1"): BomLine => ({ id, parentId, quantity,
    unit: "件", included: true, name: id, number: id, partId: id, partStatus: "Released", origin: "manual", sourceKey: null });
  it("keeps removed nested material inspectable without changing the current snapshot", () => {
    const before = [row("parent"), row("removed", "parent")], after = [row("parent")];
    const result = bomComparisonTree(before, after, false);
    expect(result.lines.map(line => line.id)).toEqual(["parent", "removed"]); expect(result.removed.has("removed")).toBe(true);
    expect(after).toHaveLength(1); expect(result.changes.get("removed")?.after).toBeNull();
  });
  it("retains both parent paths for a changed-only tree when a use is moved", () => {
    const before = [row("left"), row("right"), row("gear", "left"), row("unrelated")];
    const after = [row("left"), row("right"), row("gear", "right"), row("unrelated")];
    expect(bomComparisonTree(before, after, true).lines.map(line => line.id)).toEqual(["left", "right", "gear"]);
  });
  it("uses one first-creation state instead of marking every initial material as newly changed", () => {
    const result = bomComparisonTree(null, [row("a"), row("b", "a")], true);
    expect(result.lines).toHaveLength(2); expect(result.changes.size).toBe(0);
    expect(bomComparisonTree([row("a")], [row("a")], true).lines).toEqual([]);
  });
}

// recovery
{
  const row = (id: string, quantity = "2"): BomLine => ({ id, parentId: null, partId: "part-" + id, number: id, name: id, partStatus: "Released", quantity, unit: "件", included: true, origin: "manual", sourceKey: null });
  const payload = (lines: BomLine[]): BomPayload => ({ version: 1, mother: { partId: "mother", number: "A0054-P01", name: "母件", status: "Released" }, lines, source: null, sourceDecisions: [], noChildrenConfirmed: false });
  describe("BOM three-way takeover recovery", () => {
    it("compares 3 saved versus 4 typed in the same quantity and retains another local edit", () => {
      const base = payload([row("bearing"), row("oil")]), current = payload([row("bearing", "3"), row("oil")]), mine = payload([row("bearing", "4"), row("oil", "2.5")]);
      const merged = mergeBomDraft(base, current, mine);
      expect(merged.conflicts).toHaveLength(1); expect(merged.conflicts[0]).toMatchObject({ lineId: "bearing", field: "quantity", current: "3", mine: "4" });
      const saved = resolveBomDraftConflict(merged.payload, merged.conflicts[0], "current"), own = resolveBomDraftConflict(merged.payload, merged.conflicts[0], "mine");
      expect(saved.lines.map(line => line.quantity)).toEqual(["3", "2.5"]); expect(own.lines.map(line => line.quantity)).toEqual(["4", "2.5"]);
    });
    it("merges independent server and local fields without discarding either side", () => {
      const base = payload([row("bearing")]), current = payload([{ ...row("bearing"), unit: "組" }, row("pin", "1")]), mine = payload([row("bearing", "4"), row("oil", "0.01")]);
      const merged = mergeBomDraft(base, current, mine);
      expect(merged.conflicts).toEqual([]); expect(merged.payload.lines[0]).toMatchObject({ quantity: "4", unit: "組" });
      expect(merged.payload.lines.map(line => line.id)).toEqual(["bearing", "pin", "oil"]);
    });
    it("does not silently delete an edited row removed by another editor", () => {
      const base = payload([row("bearing")]), current = payload([]), mine = payload([row("bearing", "4")]);
      const merged = mergeBomDraft(base, current, mine); expect(merged.conflicts[0].field).toBe("line");
      expect(resolveBomDraftConflict(merged.payload, merged.conflicts[0], "current").lines).toEqual([]);
      expect(resolveBomDraftConflict(merged.payload, merged.conflicts[0], "mine").lines[0].quantity).toBe("4");
    });
  });
}
