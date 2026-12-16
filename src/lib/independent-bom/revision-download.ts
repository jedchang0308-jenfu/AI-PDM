import { bomStatusLabel, effectiveBomLines, type BomView } from "@/lib/independent-bom/contract";

function csvCell(value: string | null) {
  let text = value ?? "";
  if (/^\s*[=+@-]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function bomRevisionDownload(view: BomView) {
  if (view.selector.kind !== "revision" || !view.readonly) throw new Error("BOM_REVISION_REQUIRED");
  const { mother, lines } = view.payload;
  const effective = new Set(effectiveBomLines(lines).map(line => line.id));
  const parents = new Map(lines.map(line => [line.id, line]));
  const rows: (string | null)[][] = [
    ["母件料號", "母件品名", "BOM 版次", "發行狀態", "版次識別"],
    [mother.number, mother.name, view.label, bomStatusLabel(view.status), view.selector.id],
    [],
    ["上階料號", "用料料號", "用料品名", "用量", "單位", "納入 BOM", "用料列識別", "上階列識別"],
  ];
  for (const line of lines) {
    const parent = line.parentId ? parents.get(line.parentId)?.number ?? null : mother.number;
    const included = !effective.has(line.id) ? "否" : line.included === null ? "待確認" : "是";
    rows.push([parent, line.number, line.name, line.quantity, line.unit, included, line.id, line.parentId]);
  }
  const name = encodeURIComponent(mother.number + "-BOM-" + view.label + ".csv").replace(/'/g, "%27");
  return new Response("\ufeff" + rows.map(row => row.map(csvCell).join(",")).join("\r\n"), { headers: {
    "content-type": "text/csv; charset=utf-8", "cache-control": "private, no-store",
    "content-disposition": "attachment; filename*=UTF-8''" + name
  } });
}
