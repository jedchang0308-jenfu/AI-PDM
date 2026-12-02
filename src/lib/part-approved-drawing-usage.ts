import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { canonicalRowKey } from "@/lib/pdm-canonical-workbench-contract";

export async function readPartApprovedDrawingUsage(client: AsyncDatabaseClient, companyId: string, partId: string) {
  if (client.kind !== "postgres") return [];
  const rows = await client.query<{ number: string; revision: string; revision_id: string; row_id: string | null }>(`
    SELECT snapshot.after_tree->>'drawingNumber' AS number, snapshot.after_tree->>'revision' AS revision,
           snapshot.after_tree->>'revisionId' AS revision_id, state.id AS row_id
    FROM relation_approved_change_snapshots snapshot
    LEFT JOIN canonical_workbench_states state ON state.company_id = snapshot.company_id
      AND state.entity_type = 'drawing' AND state.data_layer = 'drawing_production'
      AND state.canonical_entity_id = snapshot.after_tree->>'drawingId'
    WHERE snapshot.company_id = :companyId AND snapshot.after_tree->>'schemaVersion' = 'pdm-formal-drawing-part-usage-v1'
      AND snapshot.after_tree->'parts' @> CAST(:member AS jsonb)
    ORDER BY snapshot.formalized_at DESC, snapshot.id`, { companyId, member: JSON.stringify([{ partId }]) });
  return rows.map(row => ({ drawingNumber: row.number, revision: row.revision, revisionId: row.revision_id,
    href: row.row_id ? `/numbering/drawings?detail=${encodeURIComponent(canonicalRowKey(row.row_id))}&historyRevision=${encodeURIComponent(row.revision_id)}` : null }));
}
