import { describe, expect, it } from "vitest";
import { bomCadCandidates } from "./cad-source";
import type { AssemblyArchiveManifest } from "@/lib/assembly-archive";
import type { AssemblyBomRow } from "@/lib/drawing-assembly-bom";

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
