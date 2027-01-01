import { compareBomLines, type BomLine } from "@/lib/independent-bom/contract";

/** Read-only union: removed rows remain inspectable and a changed-only tree
 * retains both old and new ancestor paths when a material changes parent. */
export function bomComparisonTree(before: readonly BomLine[] | null, after: readonly BomLine[], changedOnly: boolean) {
  const changes = new Map((before ? compareBomLines(before, after) : []).map(diff => [diff.id, diff]));
  const removed = new Set([...changes.values()].filter(diff => !diff.after).map(diff => diff.id));
  if (before && changedOnly && !changes.size) return { lines: [], removed, changes };
  let lines = [...after, ...(before ?? []).filter(row => removed.has(row.id))];
  if (before && changedOnly) {
    const current = new Map(after.map(row => [row.id, row])), previous = new Map(before.map(row => [row.id, row]));
    const visible = new Set(changes.keys());
    for (const id of changes.keys()) for (const source of [current, previous]) {
      let parent = source.get(id)?.parentId, depth = 0;
      while (parent && source.has(parent) && depth++ < 256) { visible.add(parent); parent = source.get(parent)!.parentId; }
    }
    lines = lines.filter(row => visible.has(row.id));
  }
  return { lines, removed, changes };
}
