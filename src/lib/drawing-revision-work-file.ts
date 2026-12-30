import { assertRecognitionFilesUnlocked } from "@/lib/drawing-recognition-batch";
import crypto from "node:crypto";

import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { DrawingRevisionActor } from "@/lib/drawing-revision-work";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { principalRequestInput } from "@/lib/jenfu-principal-http";
import { withVerifiedJenfuPrincipalRequest, type VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { runPrincipalDev087Command } from "@/lib/pdm-principal-dev087-command";
import { buildStorageKey, createFileStorageService } from "@/lib/file-storage";
import { drawingUploadRoleForExtension } from "@/lib/pdm-file-ownership";
import { runDev087IdempotentCommand } from "@/lib/pdm-canonical-command";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { ensureAutomaticPreviewJobsForSourceAssetsAsync, isNativeSolidWorksPreviewSource } from "@/lib/preview-derivatives";
import { verifyCanonicalWorkbenchCommandContract } from "@/lib/pdm-workbench-authority-control";
import { DrawingRevisionWorkAsyncRepository } from "@/lib/repositories/drawing-revision-work-async-repository";
import { getStorageUploadPolicy, validateStorageUploadFile } from "@/lib/storage-upload-policy";
import { reconcileSldasmAssemblyEvidence } from "@/lib/sldasm-assembly-evidence";
import { principalJobInitiatorFromVerifiedRequest, type PrincipalJobInitiator } from "@/lib/principal-job-authority";
import { assertAssemblyPrimaryUpload, recordAssemblyPrimaryBinding, type AssemblyPrimaryBinding } from "@/lib/drawing-assembly-primary";

import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import type { WorkbenchEditProof } from "@/lib/workbench-edit-contract";

type CommandContext = {
  proof?: WorkbenchEditProof | null;
  idempotencyKey: string;
  contractToken: string;
  expectedRowVersion: number;
  correlationId?: string;
};
type DrawingFileActor = Pick<DrawingRevisionActor, "id" | "companyId" | "canEditNonOwned"> & {
  principalId?: string;
  permissions: Pick<DrawingRevisionActor["permissions"], "update">;
};

async function requirePrincipalFileUpdate(client: AsyncDatabaseClient,
  verified: VerifiedPrincipalRequest, workId: string, contractToken: string) {
  const [decision] = await evaluatePrincipalWorkspacePermissionsInSnapshot(client,
    verified, [{ permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "drawing" }]);
  if (!decision?.allowed) throw new CanonicalWorkbenchError(
    "WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
  const actor: DrawingFileActor = {
    id: verified.profile.pdmUserId, companyId: verified.profile.companyId,
    principalId: verified.session.principalId,
    // Only the verified drawing edit capability controls the company-scoped work.
    canEditNonOwned: true,
    permissions: { update: true }
  };
  await verifyCanonicalWorkbenchCommandContract(client,
    { companyId: actor.companyId, actorId: actor.id, token: contractToken });
  const work = await new DrawingRevisionWorkAsyncRepository(client)
    .readWork(client, actor.companyId, workId);
  if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST",
    "圖面工作資料不存在", 404);
  if (work.owner_user_id !== actor.id && !actor.canEditNonOwned) throw new CanonicalWorkbenchError(
    "WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
  return actor;
}

/** Check before staging bytes; the write snapshot repeats every security check. */
export async function uploadDrawingRevisionWorkFilePrincipal(input: {
  client: AsyncDatabaseClient; token: string; request: Request; workId: string; file: unknown;
  displayName?: unknown; description?: unknown; purpose?: unknown; context: CommandContext;
}) {
  const actor = await withVerifiedJenfuPrincipalRequest(
    { ...(await principalRequestInput(input.token, input.request)), database: input.client },
    async (tx, verified) => {
      const actor = await requirePrincipalFileUpdate(tx, verified, input.workId, input.context.contractToken);
      const lease = await new WorkbenchEditLease(tx).read({ companyId: actor.companyId, kind: "drawing",
        workId: input.workId }, verified, input.context.proof);
      if (!lease.owned) throw new CanonicalWorkbenchError("WORKBENCH_EDIT_LOCK_REQUIRED", "請重新取得編輯權後再上傳。", 409);
      return actor;
    },
    { readOnly: true, isolationLevel: "repeatable_read" });
  return executeDrawingRevisionWorkFileUpload({
    ...input, actor, principalToken: input.token
  });
}

export type DrawingRevisionWorkFileUploadCheckpoint =
  | "before_upload_stage"
  | "before_tombstone"
  | "after_binding_switch"
  | "after_relation_reconcile"
  | "before_row_version"
  | "before_readback";

function correlation(value?: string) {
  return value?.trim() || crypto.randomUUID();
}

function optionalText(value: unknown, fallback: string, maxLength: number) {
  const normalized = typeof value === "string" ? value.trim() : "";
  return (normalized || fallback).slice(0, maxLength);
}

function extension(fileName: string) {
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot + 1).toLowerCase().slice(0, 30) : "";
}

function canonicalRole(fileName: string) {
  const role = drawingUploadRoleForExtension(fileName);
  return role === "dwg" ? "dwg_dxf" : role;
}

type DrawingFileUploadInput = {
  client: AsyncDatabaseClient;
  workId: string;
  file: unknown;
  displayName?: unknown;
  description?: unknown; purpose?: unknown;
  actor: DrawingFileActor;
  /** Server-generated exact package basis; never accepted from a browser file request. */
  packageBinding?: AssemblyPrimaryBinding;
  packageInitiator?:PrincipalJobInitiator;
  validatePackageAuthority?: (client:AsyncDatabaseClient)=>Promise<void>;
  request?: Request;
  context: CommandContext;
  /** Dependency-injection seam used only by isolated transaction fault tests. */
  checkpoint?: (point: DrawingRevisionWorkFileUploadCheckpoint) => void | Promise<void>;
};

export function uploadDrawingRevisionWorkFile(input: DrawingFileUploadInput) {
  return executeDrawingRevisionWorkFileUpload(input);
}

async function executeDrawingRevisionWorkFileUpload(input: DrawingFileUploadInput & {
  principalToken?: string;
}) {
  if (!input.actor.permissions.update) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
  }
  await verifyCanonicalWorkbenchCommandContract(input.client, {
    companyId: input.actor.companyId,
    actorId: input.actor.id,
    token: input.context.contractToken
  });
  if (!(input.file instanceof File) || input.file.size < 1) {
    throw new CanonicalWorkbenchError("DRAWING_REVISION_FILE_REQUIRED", "請選擇要上傳的圖面檔案。", 400);
  }

  const policy = getStorageUploadPolicy();
  const uploadDecision = validateStorageUploadFile(input.file, policy);
  if (!uploadDecision.ok) {
    throw new CanonicalWorkbenchError(
      "DRAWING_REVISION_FILE_TOO_LARGE",
      `「${input.file.name}」超過單檔 ${policy.maxUploadFileMb.toFixed(0)} MB 的上傳上限。`,
      413
    );
  }

  const fileName = optionalText(input.file.name, "drawing-file", 255);
  const inferred = canonicalRole(fileName);
  if (input.purpose != null && (input.purpose !== "attachment" || inferred !== "pdf" || input.packageBinding)) {
    throw new CanonicalWorkbenchError("DRAWING_REVISION_FILE_ROLE_INVALID", "一般附件限 PDF。", 422);
  }
  const role = input.purpose === "attachment" ? "other" : inferred;
  if (!role) {
    throw new CanonicalWorkbenchError(
      "DRAWING_REVISION_FILE_ROLE_INVALID",
      "接受 .SLDDRW、.SLDPRT、.SLDASM、.PDF、.DWG/.DXF、.STEP/.STP、.IGES/.IGS/.IGF、.X_T/.X_B、.SAT、.STL 或 .JT。",
      422
    );
  }

  const displayName = optionalText(input.displayName, fileName, 300);
  const description = optionalText(input.description, role === "other" ? "一般附件" : "圖面進版受控原始檔", 2_000);
  const bytes = Buffer.from(await input.file.arrayBuffer());
  const contentHash = crypto.createHash("sha256").update(bytes).digest("hex");
  let mimeType = input.file.type.trim() || "application/octet-stream";
  const fileExt = extension(fileName);
  if (fileExt === "pdf" && bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new CanonicalWorkbenchError("FORMAL_PDF_REQUIRED", "PDF 內容無法讀取，請重新匯出並上傳有效 PDF。", 422, correlation(input.context.correlationId));
  }
  if (fileExt === "pdf") mimeType = "application/pdf";
  const isPrimary = role === "drawing_2d" || role === "cad_3d";
  const replacementExtension = role === "pdf" ? "pdf" : role === "dwg_dxf" && fileExt === "dwg" ? "dwg" : null;
  const replacesCurrentRole = isPrimary || replacementExtension !== null;
  const repository = new DrawingRevisionWorkAsyncRepository(input.client);
  const work = await repository.readWork(input.client, input.actor.companyId, input.workId);
  if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料不存在", 404);
  if (input.actor.id !== work.owner_user_id && !input.actor.canEditNonOwned) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
  }

  const commandCorrelation = correlation(input.context.correlationId);
  const storage = createFileStorageService();
  let cleanupTarget: { key: string; provider: string } | null = null;
  let staged: { fileAssetId: string; fileBindingId: string; storageKey: string; stored: Awaited<ReturnType<typeof storage.putObject>> } | null = null;
  try {
    // Stage bytes before opening the database transaction.  The transaction
    // only commits metadata and relation effects; a failed transaction can
    // therefore clean up one known orphan without holding a DB lock on I/O.
    const currentReplacementCount = replacesCurrentRole ? await input.client.queryOne<{ count: number | string }>(
      `SELECT COUNT(*) AS count
         FROM drawing_revision_work_files binding
         JOIN drawing_revision_files file ON file.id = binding.file_binding_id
         JOIN file_assets asset ON asset.id = file.source_file_asset_id
        WHERE binding.work_id = :workId AND file.company_id = :companyId
          AND file.drawing_revision_id = :revisionId AND file.removed_at IS NULL
          AND asset.deleted_at IS NULL AND file.role = :role
          AND (:replacementExtension = '' OR LOWER(asset.file_ext) = :replacementExtension)`,
      { workId: input.workId, companyId: input.actor.companyId, revisionId: work.revision_id, role, replacementExtension: replacementExtension ?? "" }
    ) : null;
    const existing = await input.client.queryOne<{ id: string }>(
      `SELECT file.id
         FROM drawing_revision_files file
         JOIN drawing_revision_work_files binding ON binding.file_binding_id = file.id AND binding.work_id = :workId
         JOIN file_assets asset ON asset.id = file.source_file_asset_id
        WHERE file.company_id = :companyId AND file.drawing_revision_id = :revisionId
          AND file.removed_at IS NULL AND asset.deleted_at IS NULL
          AND file.role = :role AND asset.content_hash = :contentHash AND asset.file_size = :fileSize
        LIMIT 1`,
      { workId: input.workId, companyId: input.actor.companyId, revisionId: work.revision_id, role, contentHash, fileSize: bytes.byteLength }
    );
    if (!existing || Number(currentReplacementCount?.count ?? 0) > 1) {
      await input.checkpoint?.("before_upload_stage");
      const stableSource = input.principalToken || input.packageBinding;
      const fileAssetId = stableSource
        ? `FA-${crypto.createHash("sha256").update(JSON.stringify(["drawing.file.upload", input.actor.companyId, input.actor.principalId, input.workId, input.context.idempotencyKey])).digest("hex")}`
        : `FA-${crypto.randomUUID()}`;
      const fileBindingId = crypto.randomUUID();
      // Principal retries share one immutable blob, including unknown commit outcomes.
      // Renames reuse bytes; content-addressing also prevents local fixture overwrites.
      // Changed payloads remain receipt conflicts and any unreferenced blob is reconciled.
      const storageKey = buildStorageKey(["drawing-revision-works", input.actor.companyId, input.workId,
        stableSource ? `${fileAssetId}/${contentHash}/source` : `${fileAssetId}-${fileName}`]);
      const stored = await storage.putObject({ key: storageKey, bytes, contentType: mimeType }).catch(error => {
        if (error instanceof Error && error.message === "GCS_IMMUTABLE_OBJECT_CONFLICT") {
          throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "同一上傳命令的檔案內容不同，請重新讀取目前資料。", 409, commandCorrelation);
        }
        throw error;
      });
      staged = { fileAssetId, fileBindingId, storageKey, stored };
      cleanupTarget = { key: stored.key, provider: stored.provider };
      if (stored.bytes !== bytes.byteLength || stored.sha256 !== contentHash || !(await storage.verifyObjectHash(stored.key, contentHash))) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "檔案已收到，但完整性驗證未通過，請重新上傳。", 503, commandCorrelation);
      }
    }
    const commandInput = {
      companyId: input.actor.companyId,
      actorId: input.actor.id,
      command: "drawing.file.upload",
      idempotencyKey: input.context.idempotencyKey,
      request: {
        workId: input.workId,
        expectedRowVersion: input.context.expectedRowVersion,
        fileName,
        fileSize: bytes.byteLength,
        contentHash,
        role,
        displayName,
        description
      },
      effectKey: `drawing-work:${input.workId}:file:${role}`,
      correlationId: commandCorrelation
    };
    let durablePrincipalInitiator: PrincipalJobInitiator | undefined;
    const execute = async (tx: AsyncDatabaseClient, verified?: VerifiedPrincipalRequest) => {
      const principalInitiator = verified ? principalJobInitiatorFromVerifiedRequest(verified) : input.packageInitiator;
      if (principalInitiator) durablePrincipalInitiator = principalInitiator;
      const rootScope = await tx.queryOne<{ part_root_id: string }>(
        `SELECT drawing.part_root_id
           FROM drawing_revision_works work
           JOIN drawings drawing ON drawing.id = work.drawing_id AND drawing.company_id = work.company_id
          WHERE work.id = :workId AND work.company_id = :companyId`,
        { workId: input.workId, companyId: input.actor.companyId }
      );
      if (rootScope?.part_root_id) {
        await tx.queryOne(`SELECT id FROM part_roots WHERE id = :rootId AND company_id = :companyId${tx.kind === "postgres" ? " FOR UPDATE" : ""}`, { rootId: rootScope.part_root_id, companyId: input.actor.companyId });
      }
      const locked = await repository.readWork(tx, input.actor.companyId, input.workId, true);
      if (!locked || Number(locked.row_version) !== input.context.expectedRowVersion || locked.handling !== "owner") {
        throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "重新讀取目前資料", 409, commandCorrelation);
      }
      if (locked.owner_user_id !== input.actor.id && !input.actor.canEditNonOwned) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403, commandCorrelation);
      }
      if (verified) await new WorkbenchEditLease(tx).assert({ companyId: input.actor.companyId, kind: "drawing",
        workId: input.workId }, verified, input.context.proof);
      await assertRecognitionFilesUnlocked(tx, input.actor.companyId, input.workId);
      await repository.assertWorkMutationBasis(tx, locked);
      if(role==="cad_3d") {
        await input.validatePackageAuthority?.(tx);
        await assertAssemblyPrimaryUpload(tx,{companyId:input.actor.companyId,workId:input.workId,contentHash,packageBinding:input.packageBinding});
      }

      const advanceVersion = async () => {
        await input.checkpoint?.("before_row_version");
        await tx.execute(
          `UPDATE drawing_revision_works
           SET row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
           WHERE id = :workId AND company_id = :companyId AND row_version = :expectedRowVersion`,
          {
            workId: input.workId,
            companyId: input.actor.companyId,
            expectedRowVersion: input.context.expectedRowVersion
          }
        );
        await tx.execute(
          `UPDATE canonical_workbench_states
           SET row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
           WHERE company_id = :companyId AND work_id = :workId AND handling = 'owner'`,
          { companyId: input.actor.companyId, workId: input.workId }
        );
        await input.checkpoint?.("before_readback");
        await repository.assertWorkFileSnapshot(tx, locked);
      };
      const exact = await tx.queryOne<{
        id: string;
        source_file_asset_id: string;
        display_name: string; description: string | null;
      }>(
        `SELECT file.id, file.source_file_asset_id, file.display_name, file.description
         FROM drawing_revision_work_files binding
         JOIN drawing_revision_files file ON file.id = binding.file_binding_id
         JOIN file_assets asset ON asset.id = file.source_file_asset_id
         WHERE binding.work_id = :workId
           AND file.company_id = :companyId
           AND file.drawing_revision_id = :revisionId
           AND file.removed_at IS NULL
           AND asset.deleted_at IS NULL
           AND file.role = :role
           AND asset.content_hash = :contentHash
           AND asset.file_size = :fileSize
         LIMIT 1`,
        {
          workId: input.workId,
          companyId: input.actor.companyId,
          revisionId: locked.revision_id,
          role,
          contentHash,
          fileSize: bytes.byteLength
        }
      );
      // A legacy duplicate set must still pass through replacement even when
      // one of its files has identical bytes. The work row version fences the
      // preflight count against intervening file mutations.
      if (exact && (!replacesCurrentRole || Number(currentReplacementCount?.count ?? 0) <= 1)) {
        if (role === "other" && typeof input.description === "string" && description !== exact.description) {
          await tx.execute(
            "UPDATE drawing_revision_files SET description = :description, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND company_id = :companyId AND drawing_revision_id = :revisionId AND role = 'other' AND removed_at IS NULL",
            { id: exact.id, companyId: input.actor.companyId, revisionId: locked.revision_id, description }
          );
          await advanceVersion();
          return { workId: input.workId, rowVersion: input.context.expectedRowVersion + 1, reused: true,
            file: { id: exact.id, sourceFileAssetId: exact.source_file_asset_id, role, displayName: exact.display_name } };
        }
        await recordAssemblyPrimaryBinding(tx,input.packageBinding,{id:exact.id,sourceFileAssetId:exact.source_file_asset_id});
        if (isNativeSolidWorksPreviewSource(fileExt) && principalInitiator) {
          await ensureAutomaticPreviewJobsForSourceAssetsAsync(tx, {
            companyId: input.actor.companyId,
            sourceFileAssetIds: [exact.source_file_asset_id],
            actorUserId: input.actor.id,
            principalInitiator,
            requireQueued: true,
            runFakeWorker: false
          });
        }
        return {
          workId: input.workId,
          rowVersion: input.context.expectedRowVersion,
          reused: true,
          file: { id: exact.id, sourceFileAssetId: exact.source_file_asset_id, role, displayName: exact.display_name }
        };
      }

      if (!staged) {
        // A matching object was found by the preflight query.  The exact
        // metadata row is returned above; no new physical object is needed.
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "檔案重複但資料快照不一致，請重新整理後再試。", 409, commandCorrelation);
      }
      const { fileAssetId, fileBindingId, stored } = staged;

      const currentRoleBindings = replacesCurrentRole ? await tx.query<{
        file_binding_id: string;
        ordinal: number | string;
        drawing_revision_id: string;
        source_file_asset_id: string;
      }>(
        `SELECT binding.file_binding_id, binding.ordinal, file.drawing_revision_id, file.source_file_asset_id
         FROM drawing_revision_work_files binding
         JOIN drawing_revision_files file ON file.id = binding.file_binding_id
         JOIN file_assets asset ON asset.id = file.source_file_asset_id
         WHERE binding.work_id = :workId AND file.role = :role AND file.removed_at IS NULL
           AND (:replacementExtension = '' OR LOWER(asset.file_ext) = :replacementExtension)
         ORDER BY binding.ordinal, binding.file_binding_id`,
        { workId: input.workId, role, replacementExtension: replacementExtension ?? "" }
      ) : [];
      const maxOrdinal = await tx.queryOne<{ value: number | string }>(
        `SELECT COALESCE(MAX(ordinal), -1) AS value FROM drawing_revision_work_files WHERE work_id = :workId`,
        { workId: input.workId }
      );
      const ordinal = currentRoleBindings.length > 0
        ? Math.min(...currentRoleBindings.map((entry) => Number(entry.ordinal)))
        : Number(maxOrdinal?.value ?? -1) + 1;

      await input.checkpoint?.("before_tombstone");
      for (const current of currentRoleBindings) {
        await tx.execute(
          `DELETE FROM drawing_revision_work_files WHERE work_id = :workId AND file_binding_id = :fileBindingId`,
          { workId: input.workId, fileBindingId: current.file_binding_id }
        );
        if (current.drawing_revision_id === locked.revision_id) {
          await tx.execute(
            `UPDATE drawing_revision_files
             SET removed_at = CURRENT_TIMESTAMP, removed_by = :actorId, updated_at = CURRENT_TIMESTAMP
             WHERE id = :fileBindingId AND company_id = :companyId AND removed_at IS NULL`,
            { fileBindingId: current.file_binding_id, companyId: input.actor.companyId, actorId: input.actor.id }
          );
          await tx.execute(
            `UPDATE file_assets
             SET deleted_at = CURRENT_TIMESTAMP, deleted_by = :actorId, deleted_reason = 'drawing_revision_work_file_replaced', updated_at = CURRENT_TIMESTAMP
             WHERE id = :fileAssetId AND linked_entity_type = 'drawing_revision' AND linked_entity_id = :revisionId AND deleted_at IS NULL`,
            { fileAssetId: current.source_file_asset_id, revisionId: locked.revision_id, actorId: input.actor.id }
          );
        }
      }
      await input.checkpoint?.("after_binding_switch");

      await tx.execute(
        `INSERT INTO file_assets (
           id, storage_provider, original_path, storage_bucket, storage_key, storage_generation, storage_metageneration,
           file_name, file_ext, mime_type, file_size, content_hash,
           linked_entity_type, linked_entity_id, document_category, display_name,
           description, revision, uploaded_by
         ) VALUES (
           :id, :storageProvider, :originalPath, :storageBucket, :storageKey, :storageGeneration, :storageMetageneration,
           :fileName, :fileExt, :mimeType, :fileSize, :contentHash,
           'drawing_revision', :revisionId, :documentCategory, :displayName,
           :description, :revision, :actorId
         )`,
        {
          id: fileAssetId,
          storageProvider: stored.provider,
          originalPath: stored.localPath ?? null,
          storageBucket: stored.bucket ?? null,
          storageGeneration: stored.generation ?? null,
          storageMetageneration: stored.metageneration ?? null,
          storageKey: stored.key,
          fileName,
          fileExt,
          mimeType,
          fileSize: stored.bytes,
          contentHash: stored.sha256,
          revisionId: locked.revision_id,
          documentCategory: role,
          displayName,
          description,
          revision: locked.target_label,
          actorId: input.actor.id
        }
      );
      await tx.execute(
        `INSERT INTO drawing_revision_files (
           id, company_id, drawing_revision_id, source_file_asset_id, role,
           role_source, display_name, description, sort_order, is_primary, created_by
         ) VALUES (
           :id, :companyId, :revisionId, :fileAssetId, :role,
           :roleSource, :displayName, :description, :sortOrder, :isPrimary, :actorId
         )`,
        {
          id: fileBindingId,
          companyId: input.actor.companyId,
          revisionId: locked.revision_id,
          fileAssetId,
          role,
          displayName,
          description,
          roleSource: role === "other" ? "user" : "extension", sortOrder: ordinal,
          isPrimary: isPrimary ? 1 : 0,
          actorId: input.actor.id
        }
      );
      await tx.execute(
        `INSERT INTO drawing_revision_work_files (work_id, file_binding_id, ordinal, content_hash)
         VALUES (:workId, :fileBindingId, :ordinal, :contentHash)`,
        { workId: input.workId, fileBindingId, ordinal, contentHash }
      );
      await recordAssemblyPrimaryBinding(tx,input.packageBinding,{id:fileBindingId,sourceFileAssetId:fileAssetId});
      if (isNativeSolidWorksPreviewSource(fileExt) && principalInitiator) {
        await ensureAutomaticPreviewJobsForSourceAssetsAsync(tx, {
          companyId: input.actor.companyId,
          sourceFileAssetIds: [fileAssetId],
          actorUserId: input.actor.id,
          principalInitiator,
          requireQueued: true,
          runFakeWorker: false
        });
      }
      if (role === "cad_3d" && fileExt === "sldasm") {
        await reconcileSldasmAssemblyEvidence(tx, { companyId: input.actor.companyId, workId: input.workId, actorId: input.actor.id });
        await input.checkpoint?.("after_relation_reconcile");
      }
      await advanceVersion();
      return {
        workId: input.workId,
        rowVersion: input.context.expectedRowVersion + 1,
        reused: false,
        file: { id: fileBindingId, sourceFileAssetId: fileAssetId, role, displayName }
      };
    };
    const result = input.packageBinding
      ? await input.client.transaction(execute,{isolationLevel:"serializable"})
      : input.principalToken
      ? await withVerifiedJenfuPrincipalRequest(
        { ...(await principalRequestInput(input.principalToken, input.request!)), database: input.client },
        async (tx, verified) => {
          const currentActor = await requirePrincipalFileUpdate(tx, verified,
            input.workId, input.context.contractToken);
          if (currentActor.id !== input.actor.id ||
              currentActor.companyId !== input.actor.companyId ||
              currentActor.principalId !== input.actor.principalId) {
            throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST",
              "無權限執行此操作", 403, commandCorrelation);
          }
          return runPrincipalDev087Command(tx, verified, {
            command: commandInput.command,
            idempotencyKey: commandInput.idempotencyKey,
            request: commandInput.request,
            effectKey: commandInput.effectKey,
            correlationId: commandInput.correlationId
          }, client => execute(client, verified));
        }, { readOnly: false, isolationLevel: "serializable" })
      : await runDev087IdempotentCommand(input.client, commandInput, execute);
    if (result.reused && cleanupTarget && !input.principalToken && !input.packageBinding) {
      try { await storage.deleteObject(cleanupTarget.key); } catch { /* best-effort orphan cleanup */ }
    }
    cleanupTarget = null;
    if (isNativeSolidWorksPreviewSource(fileExt) && durablePrincipalInitiator &&
        process.env.PDM_LOCAL_FAKE_PREVIEW_WORKER === "1") {
      await ensureAutomaticPreviewJobsForSourceAssetsAsync(input.client, {
        companyId: input.actor.companyId,
        sourceFileAssetIds: [result.file.sourceFileAssetId],
        actorUserId: input.actor.id,
        principalInitiator: durablePrincipalInitiator,
        runFakeWorker: true
      });
    }
    return result;
  } catch (error) {
    const target = cleanupTarget as { key: string; provider: string } | null;
    if (target && (input.principalToken || input.packageBinding)) {
      // This stable key may already belong to a committed/replayed command.
      // Preserve bytes for receipt-based reconciliation; never delete on unknown outcome.
      console.warn("Drawing Principal upload requires receipt reconciliation.", {
        correlationId: commandCorrelation, companyId: input.actor.companyId,
        principalId: input.actor.principalId, workId: input.workId,
        storageProvider: target.provider, storageKey: target.key
      });
    } else if (target) {
      try {
        await storage.deleteObject(target.key);
      } catch (cleanupError) {
        console.error("Drawing revision work orphan upload cleanup failed.", {
          correlationId: commandCorrelation,
          storageProvider: target.provider,
          storageKey: target.key,
          cleanupError
        });
      }
    }
    throw error;
  }
}
