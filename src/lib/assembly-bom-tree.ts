export type BomTreeRow = {
  rowKey: string;
  parentKey: string | null;
  entryKey?: string | null;
  configuration: string;
  reference?: string;
  componentName?: string;
  occurrenceKey?: string;
  occurrences?: unknown[];
  cadPartNumber?: string | null;
  drawingNumber?: string | null;
  quantity: string | null;
  unit: string | null;
  partNumber?: string | null;
  partRecordStatus?: string | null;
  disposition: string;
  includedInBom?: boolean | null;
  fileStatus?: "found" | "missing" | "embedded" | "suppressed";
  referenceKind?: "geometry";
  instanceCount?: number;
  instanceKeys?: string[];
  virtual?: boolean;
  quantityChange?: { reason: string; resolved?: boolean } | null;
};

/** Localize the CAD unit abbreviation for BOM screens without changing stored source units. */
export function bomUnitLabel(unit: string | null | undefined) {
  const value = unit?.trim();
  return value?.toLocaleUpperCase() === "EA" ? "件" : value ?? "";
}

/** Keep the original CAD unit when the editor still shows its localized label. */
export function bomUnitEditValue(value: string, sourceUnit: string | null) {
  const edited = value.trim();
  if (edited === bomUnitLabel(sourceUnit)) return sourceUnit;
  return edited || null;
}

export function bomRowLabel(row: BomTreeRow) {
  if (row.fileStatus) return row.reference?.split(/[\\/]/u).at(-1) || row.componentName || "內嵌件";
  const cadNumber = row.cadPartNumber?.trim();
  const placeholder = cadNumber && /^(?:TBD|TBC|N\/A|NA|未定|待定)$/iu.test(cadNumber);
  const fileName = row.reference?.split(/[\\/]/u).at(-1);
  return row.partNumber || (placeholder ? fileName : cadNumber) || row.drawingNumber ||
    (!row.occurrences?.length && row.componentName) || fileName || row.occurrenceKey || "內嵌件";
}

export function bomNeedsAttention(row: BomTreeRow) {
  if(row.includedInBom===false)return false;
  return row.includedInBom===null || !["matched", "excluded"].includes(row.disposition) || (row.quantityChange?.reason === "needs_review" && !row.quantityChange.resolved);
}

/** Keep unresolved parents and cycles visible without inventing an assembly edge. */
export function buildBomTree(rows: BomTreeRow[], mainEntryKey?: string | null) {
  const byKey = new Map(rows.map(row => [row.rowKey, row]));
  const children = new Map<string, BomTreeRow[]>();
  const roots: BomTreeRow[] = [];
  const unresolved: BomTreeRow[] = [];
  for (const row of rows) {
    if (!row.parentKey || row.parentKey === mainEntryKey) roots.push(row);
    else if (byKey.has(row.parentKey)) {
      const siblings = children.get(row.parentKey) ?? [];
      siblings.push(row);
      children.set(row.parentKey, siblings);
    } else unresolved.push(row);
  }
  const reachable = new Set<string>();
  const pending = [...roots, ...unresolved];
  while (pending.length) {
    const row = pending.pop()!;
    if (reachable.has(row.rowKey)) continue;
    reachable.add(row.rowKey);
    pending.push(...children.get(row.rowKey) ?? []);
  }
  for (const row of rows) {
    if (reachable.has(row.rowKey)) continue;
    unresolved.push(row);
    const stack = [row];
    while (stack.length) {
      const next = stack.pop()!;
      if (reachable.has(next.rowKey)) continue;
      reachable.add(next.rowKey);
      stack.push(...children.get(next.rowKey) ?? []);
    }
  }
  return { byKey, children, roots, unresolved };
}
