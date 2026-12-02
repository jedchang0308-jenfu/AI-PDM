import crypto from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";

export type PartRelationLink = { drawingNumberId: string; relationType: "manufacturing_basis" | "reference" };
export type PartRelationChange = { baseline: PartRelationLink[]; proposed: PartRelationLink[] };

export function validatePartRelationChange(value: unknown): PartRelationChange | undefined {
  if (value === undefined) return undefined;
  const valid = (links: unknown): links is PartRelationLink[] => Array.isArray(links) && links.length <= 2500 &&
    links.every(link => link && typeof link.drawingNumberId === "string" && Boolean(link.drawingNumberId.trim()) &&
      ["manufacturing_basis", "reference"].includes(link.relationType)) &&
    new Set(links.map(link => link.drawingNumberId)).size === links.length &&
    links.filter(link => link.relationType === "manufacturing_basis").length <= 1;
  if (!value || typeof value !== "object" || !("baseline" in value) || !("proposed" in value) ||
    !valid(value.baseline) || !valid(value.proposed)) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號關聯變更資料無效，請重新載入", 409);
  }
  return { baseline: value.baseline, proposed: value.proposed };
}

export async function readPartRelationLinks(tx: AsyncDatabaseClient, companyId: string, partId: string): Promise<PartRelationLink[]> {
  return tx.query<PartRelationLink>(`SELECT link.drawing_number_id AS "drawingNumberId",
    CASE link.link_type WHEN 'primary_manufacturing' THEN 'manufacturing_basis' ELSE 'reference' END AS "relationType"
    FROM drawing_part_links link JOIN part_numbers part ON part.id = link.part_number_id
    JOIN drawing_numbers drawing ON drawing.id = link.drawing_number_id
    WHERE part.id = :partId AND part.company_id = :companyId AND drawing.company_id = part.company_id
      AND drawing.part_root_id = part.part_root_id ORDER BY link.drawing_number_id`, { companyId, partId });
}

export async function validatePartRelationBasis(tx: AsyncDatabaseClient, companyId: string, partId: string, change: PartRelationChange) {
  const invalid = await tx.queryOne(`SELECT link.id FROM drawing_part_links link JOIN part_numbers part ON part.id = link.part_number_id
    LEFT JOIN drawing_numbers drawing ON drawing.id = link.drawing_number_id
    WHERE part.id = :partId AND part.company_id = :companyId AND (drawing.id IS NULL OR drawing.company_id <> part.company_id
      OR drawing.part_root_id <> part.part_root_id OR link.link_type NOT IN ('reference','primary_manufacturing')) LIMIT 1`,
    { companyId, partId });
  if (invalid) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "有效圖料關聯範圍異常，請先確認原關聯", 409);
  const order = (links: PartRelationLink[]) => JSON.stringify([...links].sort((a,b) => a.drawingNumberId.localeCompare(b.drawingNumberId))
    .map(link => [link.drawingNumberId, link.relationType]));
  const current = await readPartRelationLinks(tx, companyId, partId);
  if (order(current) !== order(change.baseline)) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "有效圖料關聯已變更，請退回後重新確認", 409);
  }
  for (const link of change.proposed) {
    const scoped = await tx.queryOne(`SELECT drawing.id FROM drawing_numbers drawing JOIN part_numbers part
      ON part.part_root_id = drawing.part_root_id AND part.company_id = drawing.company_id
      WHERE part.id = :partId AND part.company_id = :companyId AND drawing.id = :drawingId`,
      { companyId, partId, drawingId: link.drawingNumberId });
    if (!scoped) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "待核准圖號已移出目前圖料根號", 409);
  }
}

export async function applyPartRelationChange(tx: AsyncDatabaseClient, companyId: string, partId: string,
  actorId: string, change: PartRelationChange) {
  await validatePartRelationBasis(tx, companyId, partId, change);
  await tx.execute("DELETE FROM drawing_part_links WHERE part_number_id = :partId", { partId });
  for (const link of change.proposed) {
    await tx.execute(`INSERT INTO drawing_part_links (id,drawing_number_id,part_number_id,link_type,created_by)
      VALUES (:id,:drawingId,:partId,:linkType,:actorId)`, { id: crypto.randomUUID(), partId,
      drawingId: link.drawingNumberId, linkType: link.relationType === "manufacturing_basis" ? "primary_manufacturing" : "reference", actorId });
  }
}
