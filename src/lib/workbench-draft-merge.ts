export type WorkbenchFieldConflict = { key: string; current: unknown; mine: unknown };

/** Three-way merge of domain-supplied fields. Unchanged local fields adopt the
 * server value; independently edited fields survive; same-field edits require a choice. */
export function mergeWorkbenchFields(base: Record<string, unknown>, current: Record<string, unknown>, mine: Record<string, unknown>) {
  const merged: Record<string, unknown> = {}, conflicts: WorkbenchFieldConflict[] = [];
  for (const key of new Set([...Object.keys(base), ...Object.keys(current), ...Object.keys(mine)])) {
    const local = JSON.stringify(mine[key]), original = JSON.stringify(base[key]);
    merged[key] = local === original ? current[key] : mine[key];
    if (local === original) continue;
    const remote = JSON.stringify(current[key]);
    if (remote !== original && remote !== local) conflicts.push({ key, current: current[key], mine: mine[key] });
  }
  return { merged, conflicts };
}
