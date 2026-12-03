import type { AsyncDatabaseClient } from "./db-async-provider";
import { canonicalRowKey } from "@/lib/pdm-canonical-workbench-contract";

type CreatedNumbering = {
  partNumber?: { id: string; companyId: string } | null;
  drawingNumber?: { id: string; companyId: string } | null;
  drawingWork?: { drawingId: string; workId: string };
};

/** Resolve only the just-created company's objects inside the command receipt transaction. */
export async function withNumberingCreateNavigation<T extends CreatedNumbering>(client: AsyncDatabaseClient, result: T): Promise<T & {
  partRowKey?: string; drawingWork?: { drawingId: string; workId: string };
}> {
  const part = result.partNumber;
  const partState = part ? await client.queryOne<{ id: string }>(
    `SELECT id FROM canonical_workbench_states
     WHERE company_id = :companyId AND entity_type = 'part'
       AND canonical_entity_id = :partId AND data_layer = 'part_formal' LIMIT 1`,
    { companyId: part.companyId, partId: part.id }) : null;
  const drawing = result.drawingNumber;
  const work = !result.drawingWork && drawing ? await client.queryOne<{ drawing_id: string; work_id: string }>(
    `SELECT d.id AS drawing_id, s.work_id FROM drawings d
     JOIN canonical_workbench_states s ON s.company_id = d.company_id
       AND s.entity_type = 'drawing' AND s.canonical_entity_id = d.id AND s.data_layer = 'drawing_rd'
     WHERE d.company_id = :companyId AND d.formal_drawing_number_id = :drawingNumberId
       AND s.work_id IS NOT NULL LIMIT 1`,
    { companyId: drawing.companyId, drawingNumberId: drawing.id }) : null;
  return { ...result, ...(partState ? { partRowKey: canonicalRowKey(partState.id) } : {}),
    ...(work ? { drawingWork: { drawingId: work.drawing_id, workId: work.work_id } } : {}) };
}
