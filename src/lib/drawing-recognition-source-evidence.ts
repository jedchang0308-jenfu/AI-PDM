import type { AsyncDatabaseClient } from "@/lib/db-async-provider";

/** Source-only recognition never grants permission to write any Part. */
export async function readRecognitionManufacturingDrawingIds(client: AsyncDatabaseClient, companyId: string, drawingIds: string[]) {
  if (!drawingIds.length) return new Set<string>();
  const params = { companyId, ...Object.fromEntries(drawingIds.map((id,index) => [`drawing${index}`,id])) };
  const rows = await client.query<{ id: string }>(`SELECT DISTINCT drawing.id
    FROM drawings drawing JOIN drawing_part_links link ON link.drawing_number_id=drawing.formal_drawing_number_id
      AND link.link_type='primary_manufacturing'
    JOIN part_numbers part ON part.id=link.part_number_id AND part.company_id=drawing.company_id
      AND part.part_root_id=drawing.part_root_id AND part.record_status NOT IN ('Obsolete','Merged','MainDrawingInvalid')
    WHERE drawing.company_id=:companyId AND drawing.id IN (${drawingIds.map((_,index)=>`:drawing${index}`).join(',')})`,params);
  return new Set(rows.map(row=>row.id));
}

export function isRecognitionPartEvidenceOnly(candidates: Array<{ category: string; reviewState: string }>) {
  return !candidates.some(candidate => ["accepted", "corrected", "mapped"].includes(candidate.reviewState)
    && !["part_attribute", "unclassified", "identity_relation", "engineering_evidence"].includes(candidate.category));
}
