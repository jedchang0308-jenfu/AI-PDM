import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";

export type PartAttachmentRemoval = { id: string; name: string; hash: string; reason: string };

/** Only the attachment command may add these server-resolved bindings to a work. */
export function splitPartWorkPayload(value: unknown) {
  const stored: unknown = typeof value === "string" ? JSON.parse(value) : value;
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號工作資料格式無效，請重新載入", 409);
  }
  const { attachmentRemovals = [], ...fields } = stored as Record<string, unknown>;
  if (!Array.isArray(attachmentRemovals) || !attachmentRemovals.every((file) =>
    file && typeof file.id === "string" && typeof file.name === "string" &&
    /^[0-9a-f]{64}$/i.test(file.hash) && typeof file.reason === "string")) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號附件變更資料無效，請重新載入", 409);
  }
  return { fields, removals: attachmentRemovals as PartAttachmentRemoval[] };
}

export function withPartAttachmentRemovals<T>(fields: T, removals: PartAttachmentRemoval[]) {
  return removals.length ? { ...fields, attachmentRemovals: removals } : fields;
}

export async function readRemovablePartAttachment(tx: AsyncDatabaseClient, companyId: string, partId: string, id: string) {
  const file = await tx.queryOne<{ id: string; name: string; hash: string; active_preview: boolean }>(
    `SELECT asset.id, COALESCE(NULLIF(asset.display_name, ''), asset.file_name) AS name, asset.content_hash AS hash,
            EXISTS (SELECT 1 FROM part_preview_settings preview WHERE preview.company_id = part.company_id
              AND preview.part_number_id = part.id AND preview.file_asset_id = asset.id) AS active_preview
       FROM file_assets asset JOIN part_numbers part ON part.id = asset.linked_entity_id
      WHERE part.company_id = :companyId AND part.id = :partId AND asset.id = :id
        AND asset.linked_entity_type = 'part_number' AND asset.deleted_at IS NULL FOR UPDATE OF asset`,
    { companyId, partId, id });
  if (!file || !/^[0-9a-f]{64}$/i.test(file.hash)) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "附件已變更，請重新載入", 409);
  }
  if (file.active_preview) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "請先恢復使用主要製造圖或更換預覽圖", 409);
  return { id: file.id, name: file.name, hash: file.hash };
}

export async function applyPartAttachmentRemovals(tx: AsyncDatabaseClient, companyId: string, partId: string,
  actorId: string, removals: PartAttachmentRemoval[]) {
  for (const change of removals) {
    const file = await readRemovablePartAttachment(tx, companyId, partId, change.id);
    if (file.hash !== change.hash || file.name !== change.name) {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "送審附件已變更，請退回修改", 409);
    }
    await tx.execute(`UPDATE file_assets SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP,
      deleted_by = :actorId, deleted_reason = :reason WHERE id = :id AND linked_entity_type = 'part_number'
      AND linked_entity_id = :partId AND deleted_at IS NULL`, { id: file.id, partId, actorId, reason: change.reason || null });
  }
}
