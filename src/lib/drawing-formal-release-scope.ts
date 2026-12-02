import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";

/** The review owner reads this set from the current drawing, never from submitted form data. */
export async function readDrawingReleaseParts(client: AsyncDatabaseClient, companyId: string, drawingId: string, lock = false) {
  return client.query<{ id: string; number: string; record_status: string }>(
    `SELECT part.id, part.part_number AS number, part.record_status
       FROM drawings drawing
       JOIN drawing_numbers number ON number.id = drawing.formal_drawing_number_id
         AND number.company_id = drawing.company_id AND number.part_root_id = drawing.part_root_id
       JOIN drawing_part_links link ON link.drawing_number_id = number.id AND link.link_type = 'primary_manufacturing'
       JOIN part_numbers part ON part.id = link.part_number_id AND part.company_id = number.company_id
         AND part.part_root_id = number.part_root_id
      WHERE drawing.id = :drawingId AND drawing.company_id = :companyId
      ORDER BY part.id${lock && client.kind === "postgres" ? " FOR UPDATE OF part" : ""}`, { drawingId, companyId }
  );
}

export async function requireDrawingReleaseParts(client: AsyncDatabaseClient, companyId: string, drawingId: string, lock = false) {
  const parts = await readDrawingReleaseParts(client, companyId, drawingId, lock);
  if (!parts.length) {
    throw new CanonicalWorkbenchError("FORMAL_MANUFACTURING_PART_REQUIRED", "請在圖料關聯加入至少一個以本圖製造的料號。", 422);
  }
  const invalid = parts.find(part => !["Draft", "Active", "Released"].includes(part.record_status));
  if (invalid) {
    throw new CanonicalWorkbenchError("FORMAL_MANUFACTURING_PART_UNAVAILABLE", `料號 ${invalid.number} 目前無法隨圖面送審，請確認其狀態。`, 409);
  }
  return parts;
}
