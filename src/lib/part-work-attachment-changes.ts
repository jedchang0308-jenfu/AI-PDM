import type { ClearedFields } from "@/lib/drawing-recognition-work-conflict";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { PdmPartPreviewAsyncRepository } from "@/lib/repositories/pdm-part-preview-async-repository";
import { validatePartRelationChange, type PartRelationChange } from "@/lib/part-work-relation-changes";

export type PartAttachmentRemoval = { id: string; name: string; hash: string; reason: string };
export type PartAttachmentRestoration = PartAttachmentRemoval & { deletedAt: string; category: string };
export type PartAttachmentAddition = { id: string; name: string; hash: string; category: string; fileName: string; revision: string };
export type PartPreviewChange = { baseVersion: number; fileAssetId: string | null };
export type PartAttachmentChanges = { clearedFields?: ClearedFields; removals: PartAttachmentRemoval[]; restorations: PartAttachmentRestoration[]; additions: PartAttachmentAddition[]; previewChange?: PartPreviewChange; relationChange?: PartRelationChange };

/** Resolve a staged upload only inside its owning review, with its frozen file identity. */
export const proposedAttachmentPartIdSql = `(SELECT upload_work.part_id FROM part_change_works upload_work
  WHERE asset.linked_entity_type = 'part_change_work' AND asset.deleted_at IS NULL
    AND upload_work.id = asset.linked_entity_id AND upload_work.id = :uploadWorkId AND upload_work.company_id = :companyId
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(upload_work.proposed_payload->'attachmentAdditions') addition
      WHERE addition->>'id' = asset.id AND addition->>'hash' = asset.content_hash AND addition->>'category' = asset.document_category))`;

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
  const { clearedFields, attachmentRemovals = [], attachmentRestorations = [], attachmentAdditions = [], previewChange, relationChange, ...fields } = stored as Record<string, unknown>;
  const validChanges = (entries: unknown): entries is PartAttachmentRemoval[] => Array.isArray(entries) && entries.every(file =>
    file && typeof file.id === "string" && typeof file.name === "string" &&
    /^[0-9a-f]{64}$/i.test(file.hash) && typeof file.reason === "string");
  if (!Array.isArray(attachmentAdditions) || !attachmentAdditions.every(file => file && typeof file.id === "string" &&
      typeof file.name === "string" && typeof file.category === "string" && typeof file.fileName === "string" &&
      typeof file.revision === "string" && /^[0-9a-f]{64}$/i.test(file.hash)) ||
    !validChanges(attachmentRemovals) || !validChanges(attachmentRestorations) ||
    !attachmentRestorations.every(file => "deletedAt" in file && typeof file.deletedAt === "string" &&
      "category" in file && typeof file.category === "string")) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號附件變更資料無效，請重新載入", 409);
  }
  if (previewChange !== undefined && (!previewChange || typeof previewChange !== "object" ||
    !("baseVersion" in previewChange) || typeof previewChange.baseVersion !== "number" || !Number.isSafeInteger(previewChange.baseVersion) || previewChange.baseVersion < 0 ||
    !("fileAssetId" in previewChange) || (previewChange.fileAssetId !== null &&
      !(typeof previewChange.fileAssetId === "string" && attachmentAdditions.some(file => file.id === previewChange.fileAssetId && file.category === "part_preview_image"))))) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "預覽圖變更資料無效，請重新載入", 409);
  }
  return { fields, clearedFields: clearedFields as ClearedFields | undefined, removals: attachmentRemovals, restorations: attachmentRestorations as PartAttachmentRestoration[], additions: attachmentAdditions as PartAttachmentAddition[],
    previewChange: previewChange as PartPreviewChange | undefined, relationChange: validatePartRelationChange(relationChange) };
}

export function withPartAttachmentChanges<T>(fields: T, { clearedFields, removals, restorations, additions, previewChange, relationChange }: PartAttachmentChanges) {
  return { ...fields, ...(clearedFields ? { clearedFields } : {}), ...(removals.length ? { attachmentRemovals: removals } : {}),
    ...(restorations.length ? { attachmentRestorations: restorations } : {}),
    ...(additions.length ? { attachmentAdditions: additions } : {}), ...(previewChange ? { previewChange } : {}),
    ...(relationChange ? { relationChange } : {}) };
}

/** A newly uploaded file belongs to this work until the approval transaction publishes it. */
export async function readProposedPartAttachment(tx: AsyncDatabaseClient, companyId: string, partId: string, workId: string, id: string, previewAssetId?: string | null) {
  const row = await tx.queryOne<PartAttachmentAddition & { duplicate: boolean }>(
    `SELECT asset.id, COALESCE(NULLIF(asset.display_name, ''), asset.file_name) AS name, asset.file_name AS "fileName",
      COALESCE(asset.revision, '') AS revision, asset.content_hash AS hash, asset.document_category AS category,
      EXISTS (SELECT 1 FROM file_assets other WHERE other.id <> asset.id
        AND other.document_category = asset.document_category AND lower(other.file_name) = lower(asset.file_name)
        AND COALESCE(other.revision, '') = COALESCE(asset.revision, '')
        AND ((other.linked_entity_type = 'part_change_work' AND other.linked_entity_id = work.id AND other.deleted_at IS NULL)
          OR (other.linked_entity_type = 'part_number' AND other.linked_entity_id = work.part_id AND
            (other.deleted_at IS NULL OR EXISTS (SELECT 1 FROM jsonb_array_elements(work.proposed_payload->'attachmentRestorations') pending
                WHERE pending->>'id' = other.id))))) AS duplicate
      FROM part_change_works work JOIN file_assets asset ON asset.linked_entity_type = 'part_change_work' AND asset.linked_entity_id = work.id
      WHERE work.id = :workId AND work.company_id = :companyId AND work.part_id = :partId AND asset.id = :id
        AND asset.deleted_at IS NULL FOR UPDATE OF asset`, { companyId, partId, workId, id });
  if (!row || !/^[0-9a-f]{64}$/i.test(row.hash)) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "找不到待新增的附件，請重新載入", 409);
  const { duplicate, ...file } = row;
  if (previewAssetId === id && file.category !== "part_preview_image") throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "指定檔案不是預覽圖", 409);
  if (duplicate && previewAssetId !== id) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "相同分類與版次已有同名附件", 409);
  return file;
}

export async function validatePartAttachmentAdditions(tx: AsyncDatabaseClient, companyId: string, partId: string,
  workId: string, additions: PartAttachmentAddition[], previewChange?: PartPreviewChange) {
  if (previewChange) await assertPartPreviewVersion(tx, companyId, partId, previewChange.baseVersion);
  for (const change of additions) {
    const file = await readProposedPartAttachment(tx, companyId, partId, workId, change.id, previewChange?.fileAssetId);
    if (file.hash !== change.hash || file.fileName !== change.fileName || file.revision !== change.revision ||
      file.name !== change.name || file.category !== change.category) {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "待新增附件已變更，請退回修改", 409);
    }
  }
}

export async function assertPartPreviewVersion(tx: AsyncDatabaseClient, companyId: string, partId: string, expected: number) {
  const setting = await new PdmPartPreviewAsyncRepository(tx).getSetting({ companyId, partId, lock: true });
  if (Number(setting?.row_version ?? 0) !== expected) {
    throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "有效預覽圖已變更，請重新載入後再確認", 409);
  }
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
            EXISTS (SELECT 1 FROM file_assets other WHERE other.document_category = asset.document_category
              AND COALESCE(other.revision, '') = COALESCE(asset.revision, '') AND lower(other.file_name) = lower(asset.file_name)
              AND other.id <> asset.id AND ((other.linked_entity_type = 'part_change_work' AND other.linked_entity_id = :workId AND other.deleted_at IS NULL)
                OR (other.linked_entity_type = 'part_number' AND other.linked_entity_id = part.id AND (other.deleted_at IS NULL OR EXISTS (
                SELECT 1 FROM part_change_works work CROSS JOIN LATERAL jsonb_array_elements(work.proposed_payload->'attachmentRestorations') pending
                WHERE work.id = :workId AND work.company_id = :companyId AND work.part_id = part.id
                  AND pending->>'id' = other.id))))) AS duplicate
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
