import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";

export type PartAttachmentRemoval = { id: string; name: string; hash: string; reason: string };
export type PartAttachmentRestoration = PartAttachmentRemoval & { deletedAt: string; category: string };
export type PartAttachmentChanges = { removals: PartAttachmentRemoval[]; restorations: PartAttachmentRestoration[] };

/** The same exact work binding selects deleted files for a review and its protected downloads. */
export const partAttachmentRestorationBindingSql = `EXISTS (
  SELECT 1 FROM part_change_works restoration_work
    CROSS JOIN LATERAL jsonb_array_elements(restoration_work.proposed_payload->'attachmentRestorations') restoration
  WHERE restoration_work.id = :restorationWorkId AND restoration_work.company_id = :companyId
    AND restoration_work.part_id = asset.linked_entity_id AND asset.linked_entity_type = 'part_number'
    AND restoration->>'id' = asset.id AND restoration->>'hash' = asset.content_hash
    AND restoration->>'category' = asset.document_category
    AND restoration->>'deletedAt' = extract(epoch FROM asset.deleted_at)::text)`;

/** Only the attachment command may add these server-resolved bindings to a work. */
export function splitPartWorkPayload(value: unknown) {
  const stored: unknown = typeof value === "string" ? JSON.parse(value) : value;
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號工作資料格式無效，請重新載入", 409);
  }
  const { attachmentRemovals = [], attachmentRestorations = [], ...fields } = stored as Record<string, unknown>;
  const validChanges = (entries: unknown): entries is PartAttachmentRemoval[] => Array.isArray(entries) && entries.every(file =>
    file && typeof file.id === "string" && typeof file.name === "string" &&
    /^[0-9a-f]{64}$/i.test(file.hash) && typeof file.reason === "string");
  if (!validChanges(attachmentRemovals) || !validChanges(attachmentRestorations) ||
    !attachmentRestorations.every(file => "deletedAt" in file && typeof file.deletedAt === "string" &&
      "category" in file && typeof file.category === "string")) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號附件變更資料無效，請重新載入", 409);
  }
  return { fields, removals: attachmentRemovals, restorations: attachmentRestorations as PartAttachmentRestoration[] };
}

export function withPartAttachmentChanges<T>(fields: T, { removals, restorations }: PartAttachmentChanges) {
  return { ...fields, ...(removals.length ? { attachmentRemovals: removals } : {}),
    ...(restorations.length ? { attachmentRestorations: restorations } : {}) };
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

export async function readRestorablePartAttachment(tx: AsyncDatabaseClient, companyId: string, partId: string, id: string, workId: string) {
  const file = await tx.queryOne<{ id: string; name: string; hash: string; category: string; deletedAt: string; duplicate: boolean }>(
    `SELECT asset.id, COALESCE(NULLIF(asset.display_name, ''), asset.file_name) AS name, asset.content_hash AS hash,
            asset.document_category AS category, extract(epoch FROM asset.deleted_at)::text AS "deletedAt",
            EXISTS (SELECT 1 FROM file_assets other WHERE other.linked_entity_type = 'part_number'
              AND other.linked_entity_id = part.id AND other.document_category = asset.document_category
              AND COALESCE(other.revision, '') = COALESCE(asset.revision, '') AND lower(other.file_name) = lower(asset.file_name)
              AND other.id <> asset.id AND (other.deleted_at IS NULL OR EXISTS (
                SELECT 1 FROM part_change_works work CROSS JOIN LATERAL jsonb_array_elements(work.proposed_payload->'attachmentRestorations') pending
                WHERE work.id = :workId AND work.company_id = :companyId AND work.part_id = part.id
                  AND pending->>'id' = other.id))) AS duplicate
       FROM file_assets asset JOIN part_numbers part ON part.id = asset.linked_entity_id
      WHERE part.company_id = :companyId AND part.id = :partId AND asset.id = :id
        AND asset.linked_entity_type = 'part_number' AND asset.deleted_at IS NOT NULL FOR UPDATE OF asset`, { companyId, partId, id, workId });
  if (!file || !/^[0-9a-f]{64}$/i.test(file.hash)) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "找不到可還原的原附件，請重新載入", 409);
  }
  if (file.duplicate) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "相同分類、版次與檔名已有有效或待還原附件", 409);
  return { id: file.id, name: file.name, hash: file.hash, category: file.category, deletedAt: file.deletedAt };
}

export async function validatePartAttachmentRestorations(tx: AsyncDatabaseClient, companyId: string, partId: string,
  workId: string, restorations: PartAttachmentRestoration[]) {
  for (const change of restorations) {
    const current = await readRestorablePartAttachment(tx, companyId, partId, change.id, workId);
    if (current.deletedAt !== change.deletedAt || current.hash !== change.hash ||
      current.name !== change.name || current.category !== change.category) {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "待還原附件已變更，請退回修改", 409);
    }
  }
}

export async function applyPartAttachmentRestorations(tx: AsyncDatabaseClient, companyId: string, partId: string,
  workId: string, restorations: PartAttachmentRestoration[]) {
  await validatePartAttachmentRestorations(tx, companyId, partId, workId, restorations);
  for (const change of restorations) {
    await tx.execute(`UPDATE file_assets SET deleted_at = NULL, deleted_by = NULL, deleted_reason = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE id = :id AND linked_entity_type = 'part_number' AND linked_entity_id = :partId`, { id: change.id, partId });
  }
}
