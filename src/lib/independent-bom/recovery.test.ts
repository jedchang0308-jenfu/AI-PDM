import { describe, expect, it } from "vitest";
import { mergeBomDraft, resolveBomDraftConflict } from "@/lib/independent-bom/recovery";
import type { BomLine, BomPayload } from "@/lib/independent-bom/contract";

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
