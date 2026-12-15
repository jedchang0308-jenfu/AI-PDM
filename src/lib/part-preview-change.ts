import type { PartWorkEdit } from "@/lib/workbench-edit-contract";
import crypto from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { PartChangeWorkService } from "@/lib/part-change-work";
import { PartChangeWorkAsyncRepository } from "@/lib/repositories/part-change-work-async-repository";
import { PdmPartPreviewAsyncRepository } from "@/lib/repositories/pdm-part-preview-async-repository";
import { normalizePartPreviewImage, PART_PREVIEW_IMAGE_MAX_BYTES } from "@/lib/part-preview-image";
import { buildStorageKey, createFileStorageService } from "@/lib/file-storage";
import { resolvePartPreviewsAsync, type PartPreviewMutationResult } from "@/lib/pdm-part-preview";
import { runPrincipalDev087Command } from "@/lib/pdm-principal-dev087-command";
import { assertPartPreviewVersion } from "@/lib/part-work-attachment-changes";
import { assertPdmEntityWriteAllowedAsync } from "@/lib/pdm-review-lock";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";

export async function changePartPreview(tx: AsyncDatabaseClient, verified: VerifiedPrincipalRequest, input: {
  partNumber: string; expectedRowVersion: number; expectedWorkVersion: number | null;
  idempotencyKey: string; file?: File; edit?: PartWorkEdit | null;
}): Promise<PartPreviewMutationResult> {
  const companyId = verified.profile.companyId;
  const actorId = verified.profile.pdmUserId;
  const [manage] = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, verified,
    [{ permissionKind: "action", permissionCode: "numbering.attachments.manage", resourceGroup: "part" }]);
  if (!manage?.allowed) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "沒有管理附件權限", 403);
  if (!Number.isSafeInteger(input.expectedRowVersion) || input.expectedRowVersion < 0 ||
    input.expectedWorkVersion !== null && (!Number.isSafeInteger(input.expectedWorkVersion) || input.expectedWorkVersion < 1)) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "缺少有效的預覽圖版本", 422);
  }
  if (input.file && (!input.file.size || input.file.size > PART_PREVIEW_IMAGE_MAX_BYTES)) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請選擇 10 MiB 以內的 PNG 或 JPEG", 422);
  }
  const image = input.file ? await normalizePartPreviewImage({ bytes: Buffer.from(await input.file.arrayBuffer()),
    fileName: input.file.name, declaredMimeType: input.file.type }) : null;
  const repository = new PdmPartPreviewAsyncRepository(tx);
  const part = await repository.findPart({ companyId, partNumber: input.partNumber, lock: true });
  if (!part) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "料號不存在", 404);
  return runPrincipalDev087Command(tx, verified, {
    command: "part.preview", idempotencyKey: input.idempotencyKey,
    request: { partId: part.id, ...(input.edit ? {workId: input.edit.workId} : {}), expectedRowVersion: input.expectedRowVersion, expectedWorkVersion: input.expectedWorkVersion,
      fileName: input.file?.name ?? null, imageHash: image?.sha256 ?? null },
    effectKey: `part-preview:${part.id}`, correlationId: crypto.randomUUID()
  }, async () => {
    await assertPdmEntityWriteAllowedAsync(tx, { companyId, targetIds: [part.id], targetRefs: [{ type: "part_number", id: part.id }] });
    await assertPartPreviewVersion(tx, companyId, part.id, input.expectedRowVersion);
    const id = crypto.randomUUID();
    const work = await new PartChangeWorkService(tx).preparePartWorkForEdit(verified, input.partNumber, id, input.edit ?? null);
    let fileAssetId: string | null = null;
    if (image) {
      const storage = createFileStorageService();
      const stored = await storage.putObject({ key: buildStorageKey(["part-previews", companyId, part.id, id, image.sha256 + image.extension]),
        bytes: image.bytes, contentType: image.mimeType, cacheControl: "private, no-store" });
      if (!await storage.verifyObjectHash(stored.key, image.sha256)) throw new Error("PART_PREVIEW_STORED_CONTENT_MISMATCH");
      fileAssetId = await repository.insertCustomAsset({ id, partId: part.id, workId: work?.workId,
        storageProvider: stored.provider, originalPath: stored.localPath, storageBucket: stored.bucket ?? null,
        storageKey: stored.key, storageGeneration: stored.generation, storageMetageneration: stored.metageneration,
        fileName: "part-preview" + image.extension, fileExt: image.extension.slice(1), mimeType: image.mimeType,
        fileSize: image.bytes.length, contentHash: image.sha256, actorId });
    }
    let staged;
    if (work) {
      staged = await new PartChangeWorkAsyncRepository(tx).stagePreviewChange(tx, { ...work,
        expectedWorkVersion: input.expectedWorkVersion, change: { baseVersion: input.expectedRowVersion, fileAssetId } });
    } else if (fileAssetId) await repository.setCustom({ companyId, partId: part.id, actorId, fileAssetId });
    else await repository.resetAuto({ companyId, partId: part.id, actorId });
    const preview = (await resolvePartPreviewsAsync(tx, { companyId, partIds: [part.id],
      rowKeysByPartId: { [part.id]: ["mutation"] } }))["mutation"];
    if (!preview) throw new Error("PART_PREVIEW_READBACK_MISSING");
    const setting = await repository.getSetting({ companyId, partId: part.id });
    return { preview, settingRowVersion: Number(setting?.row_version ?? 0),
      ...(staged ? { staged: true, pendingSource: fileAssetId ? "custom_image" as const : "auto" as const,
        workId: staged.workId, workRowVersion: staged.rowVersion } : {}) };
  });
}
