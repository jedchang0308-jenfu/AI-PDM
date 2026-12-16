export type WorkbenchFieldConflict = { key: string; current: unknown; mine: unknown };
const equal = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

/** Three-way merge of domain-supplied fields. Unchanged local fields adopt the
 * server value; independently edited fields survive; same-field edits require a choice. */
export function mergeWorkbenchFields(base: Record<string, unknown>, current: Record<string, unknown>, mine: Record<string, unknown>) {
  const merged: Record<string, unknown> = {}, conflicts: WorkbenchFieldConflict[] = [];
  for (const key of new Set([...Object.keys(base), ...Object.keys(current), ...Object.keys(mine)])) {
    if (equal(mine[key], base[key])) merged[key] = current[key];
    else if (equal(current[key], base[key]) || equal(current[key], mine[key])) merged[key] = mine[key];
    else { merged[key] = mine[key]; conflicts.push({ key, current: current[key], mine: mine[key] }); }
  }
  return { merged, conflicts };
}
