import { mergeWorkbenchFields } from "@/lib/workbench-draft-merge";
import type { BomLine, BomPayload } from "@/lib/independent-bom/contract";

export type BomDraftConflict = { lineId: string | null; label: string; field: string; current: unknown; mine: unknown };
const labels: Record<string, string> = { parentId: "父件", part: "料號與品名", quantity: "用量", unit: "單位", included: "納入用料", line: "用料列", noChildrenConfirmed: "無下階用料確認" };
function fields(row: BomLine) {
  return { parentId: row.parentId, part: { partId: row.partId, number: row.number, name: row.name, partStatus: row.partStatus },
    quantity: row.quantity, unit: row.unit, included: row.included };
}
function apply(row: BomLine, key: string, value: unknown): BomLine {
  if (key === "part") return { ...row, ...value as Pick<BomLine, "partId" | "number" | "name" | "partStatus"> };
  return { ...row, [key]: value };
}
export function mergeBomDraft(base: BomPayload, current: BomPayload, mine: BomPayload) {
  const left = new Map(base.lines.map(row => [row.id, row])), saved = new Map(current.lines.map(row => [row.id, row])), own = new Map(mine.lines.map(row => [row.id, row]));
  const lines: BomLine[] = [], conflicts: BomDraftConflict[] = [];
  for (const id of new Set([...saved.keys(), ...own.keys(), ...left.keys()])) {
    const a = left.get(id), b = saved.get(id), c = own.get(id), label = c?.number || b?.number || c?.name || b?.name || "用料";
    if (a && b && c) {
      const result = mergeWorkbenchFields(fields(a), fields(b), fields(c));
      let row = { ...b };
      for (const [key, value] of Object.entries(result.merged)) row = apply(row, key, value);
      lines.push(row);
      conflicts.push(...result.conflicts.map(item => ({ lineId: id, label: `${label} · ${labels[item.key]}`, field: item.key, current: item.current, mine: item.mine })));
    } else {
      const result = mergeWorkbenchFields({ line: a ?? null }, { line: b ?? null }, { line: c ?? null });
      if (result.merged.line) lines.push(result.merged.line as BomLine);
      conflicts.push(...result.conflicts.map(item => ({ lineId: id, label: `${label} · 用料列`, field: "line", current: item.current, mine: item.mine })));
    }
  }
  const root = mergeWorkbenchFields({ noChildrenConfirmed: base.noChildrenConfirmed }, { noChildrenConfirmed: current.noChildrenConfirmed }, { noChildrenConfirmed: mine.noChildrenConfirmed });
  conflicts.push(...root.conflicts.map(item => ({ lineId: null, label: labels[item.key], field: item.key, current: item.current, mine: item.mine })));
  return { payload: { ...current, lines, noChildrenConfirmed: root.merged.noChildrenConfirmed as boolean }, conflicts };
}
export function resolveBomDraftConflict(payload: BomPayload, conflict: BomDraftConflict, choice: "current" | "mine") {
  const value = conflict[choice];
  if (conflict.lineId === null) return { ...payload, [conflict.field]: value };
  if (conflict.field === "line") {
    const without = payload.lines.filter(row => row.id !== conflict.lineId);
    const line = value as BomLine | null;
    // A removed CAD row can be explicitly restored as a new manual use. Its
    // former parser identity must not masquerade as a current source binding.
    const restored = line && choice === "mine" && !conflict.current && line.origin === "cad" ? { ...line, origin: "manual" as const, sourceKey: null } : line;
    return { ...payload, lines: restored ? [...without, restored] : without };
  }
  return { ...payload, lines: payload.lines.map(row => row.id === conflict.lineId ? apply(row, conflict.field, value) : row) };
}
export function bomConflictValue(value: unknown): string {
  if (value == null) return "已移除／空白";
  if (typeof value === "boolean") return value ? "納入／已確認" : "不納入／未確認";
  if (typeof value === "object") { const row = value as Partial<BomLine>; return [row.number, row.name, row.quantity, row.unit].filter(Boolean).join(" · ") || "空白"; }
  return String(value);
}
