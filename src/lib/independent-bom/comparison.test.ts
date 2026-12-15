import { expect, it } from "vitest";
import { bomComparisonTree } from "./comparison";
import type { BomLine } from "./contract";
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
