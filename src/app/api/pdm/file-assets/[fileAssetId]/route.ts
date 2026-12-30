import { canAccessWorkReviewAssignment } from "@/lib/pdm-work-review";
import { partAttachmentRestorationBindingSql, proposedAttachmentPartIdSql, splitPartWorkPayload } from "@/lib/part-work-attachment-changes";
import { auditStorageAccess } from "@/lib/storage-access-audit";
import { readApprovalEvidenceFileSource } from "@/lib/pdm-approval-evidence-file-source";
import { getAsyncDatabaseClient, type AsyncDatabaseClient } from "@/lib/db-async-provider";
import { drawingPreviewMimeType, resolveDrawingPreviewAsync, type DrawingPreviewSource } from "@/lib/drawing-preview-asset";
import { isPdfMediaCandidate, normalizeMediaType } from "@/lib/media-type";
import { isReadableDrawingPdf } from "@/lib/drawing-pdf-validity";
import { protectedFileResponseHeaders } from "@/lib/file-response";
import { assertStoredFileIntegrity, createFileStorageServiceForPointer, storagePointerFromRecord } from "@/lib/file-storage";
import { isPdmFileReadContext, type PdmFileReadContext } from "@/lib/pdm-file-read-contract";
import type { PdmEntityKey } from "@/lib/pdm-entity-detail-contract";
import { resolvePdmReviewScopeReceiptAsync } from "@/lib/pdm-review-scope";
import { canonicalPreviewJobResponse, enqueuePreviewJobForSourceAsync, isRecoverableUnavailablePreviewJob, readLatestPreviewJobForSourceAsync, recoverStalePreviewJobsAsync, requestedPreviewKindForSource } from "@/lib/preview-derivatives";
import { parseReviewPackageSnapshot, reviewPackageTargetKey } from "@/lib/pdm-review-package-contract";
import { verifyReviewPackageIntegrity } from "@/lib/pdm-review-package";
import { resolveJenfuRouteAuthorization, type JenfuRouteDiscriminator } from "@/lib/jenfu-route-permission-map";
import { principalRequestFailure, principalRequestInput, principalSessionTokenFromRequest } from "@/lib/jenfu-principal-http";
import { JenfuPrincipalRequestError, withVerifiedJenfuPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { PdmWorkReviewAsyncRepository } from "@/lib/repositories/pdm-work-review-async-repository";
import { requirePrincipalReviewResourceCapabilitiesInSnapshot } from "@/lib/pdm-principal-review-resource";
import { AsyncApprovalPlatformRepository } from "@/lib/repositories/approval-platform-async-repository";
import { dev087RouteError } from "@/lib/pdm-dev087-route";
import { authorizeDynamicResourceCapabilityInSnapshot, canonicalCapabilityGroups,
  isDynamicRolePolicyInSnapshot } from "@/lib/principal-resource-capability";
import { principalJobInitiatorFromVerifiedRequest, type PrincipalJobInitiator } from "@/lib/principal-job-authority";

export const runtime = "nodejs";

type CanonicalFileSource = DrawingPreviewSource & {
  company_id: string;
  storage_generation: string | null;
  file_size: number | string | null;
  hash_algorithm: string;
  linked_entity_type: string;
  linked_entity_id: string;
  workspace_id: string | null;
  drawing_number_id: string | null;
  part_root_id: string | null;
  source_submission_id: string | null;
  owner_user_id: string | null;
  work_id: string | null;
  document_category?: string | null;
  capability_role?: string | null;
};

function jsonError(code: string, message: string, status: number) {
  return Response.json(
    { error: { code, message, retryable: false } },
    { status, headers: { "cache-control": "private, no-store" } }
  );
}

function fileReadDiscriminator(context: PdmFileReadContext, reviewRequestId: string | null): JenfuRouteDiscriminator {
  if (context === "approval_evidence") return "file_read:approval_evidence";
  if (context === "drawing_revision_work") return "file_read:drawing_revision_work";
  if (reviewRequestId) return "file_read:review_request";
  if (context === "part_attachment") return "file_read:part_attachment";
  return "file_read:drawing_read";
}

async function resolveSource(input: {
  client: AsyncDatabaseClient;
  context: PdmFileReadContext;
  contextId: string;
  bindingId: string;
  fileAssetId: string;
  companyId: string;
  restorationWorkId?: string;
  restorationDeletedAt?: string;
  restorationHash?: string;
  restorationCategory?: string;
  uploadWorkId?: string;
  uploadHash?: string;
  uploadCategory?: string;
}) {
  if (input.context === "candidate_revision") {
    return input.client.queryOne<CanonicalFileSource>(
      `SELECT asset.id, asset.storage_provider, asset.storage_bucket, asset.storage_key,
              asset.original_path, asset.storage_generation, asset.file_name, asset.file_ext,
              asset.mime_type, asset.file_size, asset.content_hash, asset.hash_algorithm, asset.document_category,
              file.role AS capability_role, revision.company_id, 'drawing_revision' AS linked_entity_type,
              revision.id AS linked_entity_id, NULL AS workspace_id,
              revision.drawing_id AS drawing_number_id, drawing.part_root_id, NULL AS source_submission_id,
              work.owner_user_id, work.id AS work_id
         FROM drawing_revision_files file
         JOIN drawing_revisions revision ON revision.id = file.drawing_revision_id
         JOIN drawings drawing ON drawing.id = revision.drawing_id
         LEFT JOIN canonical_workbench_states state ON state.company_id=revision.company_id
           AND state.entity_type='drawing' AND state.revision_id=revision.id AND state.data_layer='drawing_rd'
         LEFT JOIN drawing_revision_works work ON work.id=state.work_id AND work.company_id=state.company_id
         JOIN file_assets asset ON asset.id = file.source_file_asset_id
        WHERE revision.id = :contextId AND file.id = :bindingId AND asset.id = :fileAssetId
          AND revision.company_id = :companyId AND file.company_id = :companyId
          AND drawing.company_id = :companyId AND file.removed_at IS NULL AND asset.deleted_at IS NULL`,
      input
    );
  }
  if (input.context === "drawing_revision" || input.context === "drawing_revision_work") {
    const workJoin = input.context === "drawing_revision_work"
      ? "JOIN drawing_revision_work_files work_file ON work_file.file_binding_id = file.id AND work_file.work_id = :contextId JOIN drawing_revision_works work ON work.id = work_file.work_id"
      : "LEFT JOIN drawing_revision_works work ON 1 = 0";
    const contextPredicate = input.context === "drawing_revision_work"
      ? "work.id = :contextId"
      : "revision.id = :contextId";
    return input.client.queryOne<CanonicalFileSource>(
      `SELECT asset.id, asset.storage_provider, asset.storage_bucket, asset.storage_key,
              asset.original_path, asset.storage_generation, asset.file_name, asset.file_ext,
              asset.mime_type, asset.file_size, asset.content_hash, asset.hash_algorithm, asset.document_category,
              file.role AS capability_role, revision.company_id, '${input.context}' AS linked_entity_type,
              revision.id AS linked_entity_id, NULL AS workspace_id,
              revision.drawing_id AS drawing_number_id, drawing.part_root_id,
              NULL AS source_submission_id, work.owner_user_id, work.id AS work_id
         FROM drawing_revision_files file
         JOIN drawing_revisions revision ON revision.id = file.drawing_revision_id
         JOIN drawings drawing ON drawing.id = revision.drawing_id
         ${workJoin}
         JOIN file_assets asset ON asset.id = file.source_file_asset_id
        WHERE ${contextPredicate} AND file.id = :bindingId AND asset.id = :fileAssetId
          AND revision.company_id = :companyId AND file.company_id = :companyId
          AND drawing.company_id = :companyId
          ${input.context === "drawing_revision_work" ? "AND work.company_id = :companyId" : ""}
          AND file.removed_at IS NULL AND asset.deleted_at IS NULL`,
      input
    );
  }
  if (input.context === "review_package") {
    const drawingSource = await input.client.queryOne<CanonicalFileSource>(
      `SELECT asset.id, asset.storage_provider, asset.storage_bucket, asset.storage_key,
              asset.original_path, asset.storage_generation, asset.file_name, asset.file_ext,
              asset.mime_type, asset.file_size, asset.content_hash, asset.hash_algorithm, asset.document_category,
              file.role AS capability_role, revision.company_id, 'drawing_revision' AS linked_entity_type,
              :contextId AS linked_entity_id, NULL AS workspace_id,
              revision.drawing_id AS drawing_number_id, drawing.part_root_id,
              NULL AS source_submission_id, NULL AS owner_user_id, NULL AS work_id
        FROM drawing_revision_files file
        JOIN drawing_revisions revision ON revision.id = file.drawing_revision_id
        JOIN drawings drawing ON drawing.id = revision.drawing_id
        JOIN file_assets asset ON asset.id = file.source_file_asset_id
        WHERE file.id = :bindingId AND asset.id = :fileAssetId
          AND revision.company_id = :companyId AND drawing.company_id = :companyId
          AND revision.drawing_id = :contextId
          AND file.removed_at IS NULL AND asset.deleted_at IS NULL`, input
    );
    if (drawingSource) return drawingSource;
    return input.client.queryOne<CanonicalFileSource>(
      `SELECT asset.id, asset.storage_provider, asset.storage_bucket, asset.storage_key,
              asset.original_path, asset.storage_generation, asset.file_name, asset.file_ext,
              asset.mime_type, asset.file_size, asset.content_hash, asset.hash_algorithm, asset.document_category,
              part.company_id, 'part_number' AS linked_entity_type,
              part.id AS linked_entity_id, NULL AS workspace_id, NULL AS drawing_number_id,
              part.part_root_id, NULL AS source_submission_id, NULL AS owner_user_id, NULL AS work_id
         FROM file_assets asset JOIN part_numbers part ON ${input.uploadWorkId ? `part.id = ${proposedAttachmentPartIdSql}` : "part.id = asset.linked_entity_id"}
        WHERE asset.id = :fileAssetId AND asset.id = :bindingId
          AND ${input.uploadWorkId ? "asset.content_hash = :uploadHash AND asset.document_category = :uploadCategory" : "asset.linked_entity_type = 'part_number'"} AND part.id = :contextId
          AND part.company_id = :companyId AND (asset.deleted_at IS NULL
            ${input.restorationWorkId ? `OR (extract(epoch FROM asset.deleted_at)::text = :restorationDeletedAt
              AND asset.content_hash = :restorationHash AND asset.document_category = :restorationCategory
              AND ${partAttachmentRestorationBindingSql})` : ""})`, input
    );
  }
  if (input.context === "drawing_attachment" || input.context === "part_attachment") {
    const entityType = input.context === "drawing_attachment" ? "drawing_number" : "part_number";
    const entityTable = input.context === "drawing_attachment" ? "drawing_numbers" : "part_numbers";
    const entityAlias = input.context === "drawing_attachment" ? "drawing" : "part";
    return input.client.queryOne<CanonicalFileSource>(
      `SELECT asset.id, asset.storage_provider, asset.storage_bucket, asset.storage_key,
              asset.original_path, asset.storage_generation, asset.file_name, asset.file_ext,
              asset.mime_type, asset.file_size, asset.content_hash, asset.hash_algorithm, asset.document_category,
              ${entityAlias}.company_id, '${entityType}' AS linked_entity_type,
              ${entityAlias}.id AS linked_entity_id, NULL AS workspace_id,
              ${input.context === "drawing_attachment" ? `${entityAlias}.id` : "NULL"} AS drawing_number_id,
              ${input.context === "drawing_attachment" ? `${entityAlias}.part_root_id` : `${entityAlias}.part_root_id`} AS part_root_id,
              NULL AS source_submission_id, NULL AS owner_user_id, NULL AS work_id
         FROM file_assets asset
         JOIN ${entityTable} ${entityAlias} ON ${entityAlias}.id = asset.linked_entity_id
        WHERE asset.id = :fileAssetId AND asset.id = :bindingId
          AND asset.linked_entity_type = '${entityType}' AND asset.linked_entity_id = :contextId
          AND ${entityAlias}.company_id = :companyId AND asset.deleted_at IS NULL`,
      input
    );
  }
  if (input.context === "approval_evidence") {
    return readApprovalEvidenceFileSource<CanonicalFileSource>(input.client, input);
  }
  return input.client.queryOne<CanonicalFileSource>(
    `SELECT asset.id, asset.storage_provider, asset.storage_bucket, asset.storage_key,
            asset.original_path, asset.storage_generation, asset.file_name, asset.file_ext,
            asset.mime_type, asset.file_size, asset.content_hash, asset.hash_algorithm, asset.document_category,
            file.role AS capability_role, revision_package.company_id, 'drawing_revision_package' AS linked_entity_type,
            revision_package.id AS linked_entity_id, NULL AS workspace_id,
            revision_package.drawing_number_id, drawing_number.part_root_id,
            revision_package.source_submission_id, NULL AS owner_user_id, NULL AS work_id
       FROM drawing_revision_package_files file
       JOIN drawing_revision_packages revision_package ON revision_package.id = file.package_id
       JOIN drawing_numbers drawing_number ON drawing_number.id = revision_package.drawing_number_id
       JOIN file_assets asset ON asset.id = file.source_file_asset_id
      WHERE revision_package.id = :contextId AND file.id = :bindingId AND asset.id = :fileAssetId
        AND revision_package.company_id = :companyId AND drawing_number.company_id = :companyId
        AND asset.deleted_at IS NULL`,
    input
  );
}

function reviewFileGroup(source: CanonicalFileSource) {
  if (source.linked_entity_type === "drawing_revision") return "drawing";
  if (source.linked_entity_type === "part_number") return "part";
  return null;
}

async function verifyReviewScope(input: {
  client: AsyncDatabaseClient;
  source: CanonicalFileSource;
  context: PdmFileReadContext;
  contextId: string;
  bindingId: string;
  reviewRequestId: string;
  companyId: string;
  actorId: string;
}) {
  if (input.context === "candidate_revision") {
    const review = await input.client.queryOne<{
      id: string;
      request_kind: string;
      canonical_entity_id: string;
      work_id: string | null;
      snapshot_payload: string | Record<string, unknown>;
      snapshot_hash: string;
    }>(
      `SELECT id, request_kind, canonical_entity_id, work_id, snapshot_payload, snapshot_hash
         FROM pdm_work_review_requests
        WHERE id=:requestId AND company_id=:companyId
          AND reviewer_user_id=:actorId AND request_status='pending'`,
      { requestId: input.reviewRequestId, companyId: input.companyId, actorId: input.actorId }
    );
    if (!review) return null;
    if (review.request_kind === "drawing_revision") {
      return input.source.work_id && review.work_id === input.source.work_id ? { id: review.id } : null;
    }
    if (review.request_kind !== "drawing_rd_void"
      || review.work_id !== null
      || review.canonical_entity_id !== input.source.drawing_number_id) return null;

    let snapshotPayload: unknown = review.snapshot_payload;
    if (typeof snapshotPayload === "string") {
      try { snapshotPayload = JSON.parse(snapshotPayload) as unknown; } catch { return null; }
    }
    const parsedSnapshot = parseReviewPackageSnapshot(snapshotPayload);
    if (parsedSnapshot.kind === "invalid" || parsedSnapshot.kind === "v3") return null;
    if (parsedSnapshot.kind === "v2") {
      let packageValue;
      try { packageValue = verifyReviewPackageIntegrity(snapshotPayload, review.snapshot_hash); } catch { return null; }
      if (packageValue.requestKind !== "drawing_rd_void" || packageValue.decisionBasis.revisionId !== input.contextId) return null;
      const target = packageValue.targets.find((candidate) => candidate.scope === "submitted"
        && candidate.workspace.kind === "drawing"
        && candidate.workspace.entityId === review.canonical_entity_id
        && candidate.workspace.revisionId === input.contextId);
      const file = target?.workspace.files.find((candidate) => candidate.bindingId === input.bindingId
        && candidate.sourceFileAssetId === input.source.id
        && (!candidate.contentHash || candidate.contentHash === input.source.content_hash));
      return file ? { id: review.id } : null;
    }
    if (!snapshotPayload || typeof snapshotPayload !== "object" || Array.isArray(snapshotPayload)) return null;
    const legacy = snapshotPayload as Record<string, unknown>;
    return legacy.drawingId === review.canonical_entity_id && legacy.revisionId === input.contextId
      ? { id: review.id }
      : null;
  }
  if (input.context === "drawing_revision_work") {
    return input.client.queryOne<{ id: string }>(
      `SELECT id FROM pdm_work_review_requests
        WHERE id = :requestId AND company_id = :companyId AND work_id = :workId
          AND reviewer_user_id = :actorId AND request_status = 'pending'`,
      { requestId: input.reviewRequestId, companyId: input.companyId, workId: input.contextId, actorId: input.actorId }
    );
  }
  if (input.context === "review_package") {
    const review = await input.client.queryOne<{ snapshot_payload: string | Record<string, unknown>; snapshot_hash: string }>(
      `SELECT snapshot_payload, snapshot_hash FROM pdm_work_review_requests
       WHERE id = :reviewRequestId AND company_id = :companyId AND reviewer_user_id = :actorId AND request_status IN ('pending', 'applying')`,
      input
    );
    if (!review) return null;
    try {
      const snapshotPayload = typeof review.snapshot_payload === "string" ? JSON.parse(review.snapshot_payload) as unknown : review.snapshot_payload;
      const packageValue = verifyReviewPackageIntegrity(snapshotPayload, review.snapshot_hash);
      const group = reviewFileGroup(input.source);
      if (!group) return null;
      const target = packageValue.targets.find(candidate =>
        candidate.targetKey === reviewPackageTargetKey(group, input.source.linked_entity_id));
      if (!target) return null;
      const file = [...target.workspace.files, ...target.workspace.attachments].find((candidate) => candidate.bindingId === input.bindingId && candidate.sourceFileAssetId === input.source.id);
      if (!file || (file.contentHash && file.contentHash !== input.source.content_hash)) return null;
      return { id: input.reviewRequestId };
    } catch { return null; }
  }
  if (input.context === "approval_evidence") return { id: input.reviewRequestId };
  const linkedParts = input.source.drawing_number_id
    ? await input.client.query<{ part_number_id: string }>(
        "SELECT part_number_id FROM drawing_part_links WHERE drawing_number_id = :drawingNumberId",
        { drawingNumberId: input.source.drawing_number_id }
      )
    : [];
  return resolvePdmReviewScopeReceiptAsync({
    client: input.client,
    requestId: input.reviewRequestId,
    companyId: input.companyId,
    actorId: input.actorId,
    entityKey: `${input.context === "part_attachment" ? "part" : "drawing"}:${input.source.drawing_number_id ?? input.source.linked_entity_id}` as PdmEntityKey,
    targetRefs: [
      { type: input.source.linked_entity_type, id: input.contextId },
      ...(input.source.drawing_number_id ? [{ type: "drawing_number", id: input.source.drawing_number_id }] : []),
      ...(input.source.part_root_id ? [{ type: "part_root", id: input.source.part_root_id }] : []),
      ...linkedParts.map((part) => ({ type: "part_number", id: part.part_number_id })),
      ...(input.source.source_submission_id
        ? [{ type: "submission", id: input.source.source_submission_id }]
        : [])
    ],
    access: "review_evidence"
  });
}

function evidenceBelongsToRequest(detail: {
  actionCode: string;
  impactSnapshots: Array<{ snapshot: Record<string, unknown> }>;
}, sourceFileAssetId: string) {
  const isCandidateBundle = detail.actionCode === "numbering.candidate_bundle_review";
  const isDrawingRevision = detail.actionCode === "numbering.drawing_revision_impact_review"
    || detail.actionCode === "numbering.drawing_revision_lifecycle_review";
  if (!isCandidateBundle && !isDrawingRevision) return false;
  for (const impact of detail.impactSnapshots) {
    const snapshot = impact.snapshot;
    if (isCandidateBundle) {
      const candidates = Array.isArray(snapshot.candidateRevisions) ? snapshot.candidateRevisions : [];
      for (const candidate of candidates) {
        if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
        const files = (candidate as Record<string, unknown>).files;
        if (Array.isArray(files) && files.some((file) => snapshotFileMatches(file, sourceFileAssetId))) return true;
      }
    }
    if (isDrawingRevision) {
      const files = Array.isArray(snapshot.files) ? snapshot.files : [];
      if (files.some((file) => snapshotFileMatches(file, sourceFileAssetId))) return true;
    }
  }
  return false;
}

function snapshotFileMatches(file: unknown, sourceFileAssetId: string) {
  if (!file || typeof file !== "object" || Array.isArray(file)) return false;
  const value = file as Record<string, unknown>;
  return value.sourceFileAssetId === sourceFileAssetId || value.assetId === sourceFileAssetId;
}

async function serveFileSource(client: AsyncDatabaseClient, source: CanonicalFileSource,
  input: { wantsPreview: boolean; derivativeId: string | null; actorId: string; initiatorPrincipalId: string;
    principalInitiator: PrincipalJobInitiator;
    context: PdmFileReadContext; contextId: string; bindingId: string; requireSafePreview: boolean;
    generatePreview: boolean;
    ifNoneMatch?: string | null;
    beforeRead: (original: boolean) => Promise<Response | null> }) {
  try {
    const legacyPdf = isPdfMediaCandidate(source.file_ext, source.mime_type) && normalizeMediaType(source.mime_type) !== "application/pdf";
    const sourceMimeType = legacyPdf ? "application/pdf" : normalizeMediaType(source.mime_type);
    const originalCanRenderInline = sourceMimeType === "application/pdf" || sourceMimeType.startsWith("image/");
    const requireDerivative = input.requireSafePreview && !originalCanRenderInline;
    const resolved = input.wantsPreview
      ? await resolveDrawingPreviewAsync(client, source, {
          derivativeId: input.derivativeId,
          requireDerivative
        })
      : {
          record: source,
          fileName: source.file_name || "圖面附件",
          mimeType: source.mime_type || drawingPreviewMimeType(source.file_ext)
        };
    if (!resolved) {
      try {
        // A native preview causes a worker to retrieve controlled source CAD.
        // Recheck download capability before creating or recovering that work.
        const authorizationFailure = await input.beforeRead(true);
        if (authorizationFailure) return authorizationFailure;
        const scope = { companyId: source.company_id, sourceFileAssetId: source.id,
          sourceContentHash: source.content_hash ?? "", requestedKind: requestedPreviewKindForSource(source.file_ext) };
        await recoverStalePreviewJobsAsync(client, { companyId: source.company_id, sourceFileAssetIds: [source.id] });
        let job = await readLatestPreviewJobForSourceAsync(client, scope);
        if ((!job && input.generatePreview) || isRecoverableUnavailablePreviewJob(job)) {
          await enqueuePreviewJobForSourceAsync(client, {
            source: {
              ...source,
              storage_provider: source.storage_provider ?? "local_repository",
              linked_entity_type: source.linked_entity_type,
              linked_entity_id: source.linked_entity_id
            },
            actorUserId: input.actorId,
            principalInitiator: input.principalInitiator,
            requestedKind: requestedPreviewKindForSource(source.file_ext),
            forceRegenerate: Boolean(job)
          });
          job = await readLatestPreviewJobForSourceAsync(client, scope);
          if (!job) throw new Error("PREVIEW_ENQUEUE_READBACK_MISSING");
        }
        const response = canonicalPreviewJobResponse(job);
        return Response.json(response.body, { status: response.status, headers: response.headers });
      } catch (error) {
        return error instanceof JenfuPrincipalRequestError
          ? principalRequestFailure(error)
          : dev087RouteError(error, { route: "pdm_file_asset", stage: "preview_recovery" });
      }
    }
    if (input.wantsPreview && requireDerivative && resolved.record.id === source.id) {
      return jsonError("SAFE_PREVIEW_UNAVAILABLE", "無可用預覽。", 404);
    }
    const authorizationFailure = await input.beforeRead(!input.wantsPreview || resolved.record.id === source.id);
    if (authorizationFailure) return authorizationFailure;
    const pointer = storagePointerFromRecord(resolved.record);
    const storage = createFileStorageServiceForPointer(pointer);
    const contentHash = resolved.record.content_hash?.toLowerCase();
    if (!legacyPdf && resolved.record.id === source.id && normalizeMediaType(resolved.mimeType) === "application/pdf"
      && contentHash && input.ifNoneMatch === `"${contentHash}"`) {
      const metadata = await storage.getObjectMetadata(pointer.key);
      if (!metadata || metadata.bytes !== Number(source.file_size)) return jsonError("PDM_FILE_NOT_FOUND", "檔案狀態已改變，請重新讀取。", 409);
      const denied = await input.beforeRead(true);
      if (denied) return denied;
      return new Response(null, { status: 304, headers: { "cache-control": "private, no-store", "content-type": "application/pdf", "content-hash": contentHash, etag: `"${contentHash}"` } });
    }
    const bytes = await storage.readObject(pointer.key);
    assertStoredFileIntegrity(bytes, resolved.record);
    if (input.wantsPreview && legacyPdf && resolved.record.id === source.id && !await isReadableDrawingPdf(bytes)) {
      return jsonError("PDM_PDF_INVALID", "PDF 內容無法讀取，請重新上傳有效 PDF。", 422);
    }
    const responseHeaders = protectedFileResponseHeaders(input.wantsPreview ? "inline" : "attachment",
      resolved.fileName, resolved.mimeType || "application/octet-stream");
    const disposition = responseHeaders["content-disposition"].startsWith("inline;") ? "inline" : "attachment";
    const access = await storage.createDownloadUrl({ key: pointer.key, filename: resolved.fileName,
      forceDownload: disposition === "attachment", purpose: input.wantsPreview ? "preview" : "download" });
    await auditStorageAccess({ principalId: input.initiatorPrincipalId, historicalProfileId: input.actorId,
      companyId: source.company_id, submissionId: source.source_submission_id,
      accessKind: input.wantsPreview ? "canonical_file_preview" : "canonical_file",
      fileId: source.id, filename: resolved.fileName, bytes: bytes.length, disposition,
      provider: access.provider, storageKey: pointer.key, bucket: access.bucket, generation: pointer.generation, access,
      route: "/api/pdm/file-assets/[fileAssetId]", resourceContext: {
        context: input.context, contextId: input.contextId, bindingId: input.bindingId,
        derivativeId: resolved.record.id === source.id ? null : resolved.record.id
      } });
    // The storage read and audit may outlive the login or the resource grant.
    const deliveryFailure = await input.beforeRead(!input.wantsPreview || resolved.record.id === source.id);
    if (deliveryFailure) return deliveryFailure;
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": resolved.mimeType || "application/octet-stream",
        "content-length": String(bytes.byteLength),
        ...(contentHash ? { "content-hash": contentHash, etag: `"${contentHash}"` } : {}),
        ...responseHeaders
      }
    });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    const message = error instanceof Error ? error.message : "";
    if (error instanceof JenfuPrincipalRequestError) return principalRequestFailure(error);
    // Existing storage/integrity failures remain unavailable. Unknown query,
    // resolver or audit faults use the shared canonical internal-error envelope.
    const knownStorageFailure = ["ENOENT", "EACCES", "EPERM", "EIO", "ETIMEDOUT", "ECONNRESET", "ECONNREFUSED"].includes(code)
      || /^(?:GCS_(?:OBJECT_NOT_FOUND|OBJECT_VERSION_NOT_FOUND|OBJECT_READBACK_MISMATCH|OBJECT_CONTENT_MISMATCH|WORKLOAD_IDENTITY_REQUIRED|WORKLOAD_TOKEN_UNAVAILABLE)|STORED_FILE_INTEGRITY_MISMATCH|GCS_OBJECT_READ_FAILED:[45][0-9]{2})$/u.test(message);
    return knownStorageFailure
      ? jsonError("PDM_FILE_UNAVAILABLE", "檔案目前無法讀取，請稍後再試。", 503)
      : dev087RouteError(error, { route: "pdm_file_asset", stage: "file_delivery" });
  }
}

async function principalFileRead(request: Request, token: string, input: {
  fileAssetId: string; contextId: string; bindingId: string;
  context: PdmFileReadContext;
  reviewRequestId: string | null; wantsPreview: boolean; derivativeId: string | null;
}) {
  const reviewPackage = input.context === "review_package";
  const workFile = input.context === "drawing_revision_work";
  const approvalEvidence = input.context === "approval_evidence";
  const discriminator = fileReadDiscriminator(input.context, input.reviewRequestId);
  const policy = resolveJenfuRouteAuthorization(
    `src/app${new URL(request.url).pathname}/route.ts`, request.method,
    discriminator);
  if (policy?.path !== "src/app/api/pdm/file-assets/[fileAssetId]/route.ts" ||
      policy.authorizationMode !== (reviewPackage ? "authenticated_domain" :
        approvalEvidence ? "permission" : "existing_path") ||
      (approvalEvidence && policy.permissionCode !== "approval.request.decide")) {
    return jsonError("READ_ACCESS_REQUIRED", "沒有讀取權限。", 503);
  }
  try {
    const readSource = async (action: 'view' | 'download' = 'view') => withVerifiedJenfuPrincipalRequest(
      await principalRequestInput(token, request), async (tx, verified) => {
        const finish = async (found: CanonicalFileSource) => {
          const failure = await authorizeDynamicResourceCapabilityInSnapshot(tx, verified,
            canonicalCapabilityGroups(found.linked_entity_type, found.capability_role ?? found.document_category), action);
          if (failure) return failure;
          return { source: found, actorId: verified.profile.pdmUserId,
            initiatorPrincipalId: verified.session.principalId,
            principalInitiator: principalJobInitiatorFromVerifiedRequest(verified),
            dynamicPolicy: await isDynamicRolePolicyInSnapshot(tx) };
        };
        if (approvalEvidence) {
          const [decision] = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx,
            verified, [{ permissionKind: "action", permissionCode: "approval.request.decide", resourceGroup: 'drawing' }]);
          if (!decision?.allowed) return null;
          const companyId = verified.profile.companyId;
          const detail = await new AsyncApprovalPlatformRepository(tx)
            .getRequestDetail(input.contextId, companyId);
          if (!detail || detail.companyId !== companyId ||
              !evidenceBelongsToRequest(detail, input.fileAssetId)) return null;
          const found = await resolveSource({ client: tx, context: "approval_evidence",
            contextId: input.contextId, bindingId: input.bindingId,
            fileAssetId: input.fileAssetId, companyId });
          return found ? finish(found) : null;
        }
        if (!reviewPackage) {
          const permissionCode = input.context === "part_attachment"
            ? "numbering.search"
            : workFile ? "numbering.workspace.view" : "numbering.drawings.view";
          const [decision] = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx,
            verified, [{ permissionKind: workFile ? "action" : "page", permissionCode,
              resourceGroup: input.context === 'part_attachment' ? 'part' : 'drawing' }]);
          if (!decision?.allowed) return null;
          const found = await resolveSource({ client: tx, context: input.context,
            contextId: input.contextId, bindingId: input.bindingId,
            fileAssetId: input.fileAssetId, companyId: verified.profile.companyId });
          if (!found) return null;
          if (workFile) {
            if (found.work_id !== input.contextId) return null;
          }
          return finish(found);
        }
        if (!input.reviewRequestId) return null;
        const companyId = verified.profile.companyId;
        const actorId = verified.profile.pdmUserId;
        const review = await new PdmWorkReviewAsyncRepository(tx).get(tx,
          { companyId, requestId: input.reviewRequestId });
        if (!review || !canAccessWorkReviewAssignment(review, actorId, verified) || review.requestStatus !== "pending" ||
            (review.requestKind !== "part_change" && review.requestKind !== "drawing_revision" &&
              !(review.requestKind === "drawing_rd_void" && review.reviewerUserId === null)) ||
            !["v2", "v3"].includes(parseReviewPackageSnapshot(review.snapshotPayload).kind)) return null;
        const resourceGroup = review.requestKind === 'part_change' ? 'part' : 'drawing';
        const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, verified, [
          { permissionKind: 'action', permissionCode: 'approval.inbox.view', resourceGroup },
          { permissionKind: 'action', permissionCode: 'approval.request.decide', resourceGroup }
        ]);
        if (decisions.length !== 2 || decisions.some(decision => !decision.allowed)) return null;
        const reviewedPart = review.requestKind === "part_change" && review.workId && review.canonicalEntityId === input.contextId
          ? verifyReviewPackageIntegrity(review.snapshotPayload, review.snapshotHash) : null;
        const changes = reviewedPart && splitPartWorkPayload(reviewedPart.decisionBasis.payload);
        const restoration = changes?.restorations.find(file => file.id === input.bindingId && file.id === input.fileAssetId);
        const addition = changes?.additions.find(file => file.id === input.bindingId && file.id === input.fileAssetId);
        const found = await resolveSource({ client: tx, context: "review_package",
          contextId: input.contextId, bindingId: input.bindingId,
          fileAssetId: input.fileAssetId, companyId, ...(addition && review.workId ? {
            uploadWorkId: review.workId, uploadHash: addition.hash, uploadCategory: addition.category
          } : {}), ...(restoration && review.workId ? {
            restorationWorkId: review.workId, restorationDeletedAt: restoration.deletedAt,
            restorationHash: restoration.hash, restorationCategory: restoration.category
          } : {}) });
        if (!found) return null;
        const fileGroup = reviewFileGroup(found);
        if (!fileGroup) return null;
        if (fileGroup !== resourceGroup) {
          const [targetDecision] = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, verified, [
            { permissionKind: "action", permissionCode: "approval.request.decide", resourceGroup: fileGroup }
          ]);
          if (!targetDecision?.allowed) return null;
        }
        if (review.reviewerUserId === null || parseReviewPackageSnapshot(review.snapshotPayload).kind === "v3") {
          const envelope = reviewedPart ?? verifyReviewPackageIntegrity(review.snapshotPayload, review.snapshotHash);
          await requirePrincipalReviewResourceCapabilitiesInSnapshot(tx, verified, {
            companyId, requestKind: review.requestKind, entityType: resourceGroup,
            entityId: review.canonicalEntityId, workId: review.workId, envelope
          }, { shared: review.reviewerUserId === null, strictSnapshot: false });
          const target = envelope.targets.find(candidate =>
            candidate.targetKey === reviewPackageTargetKey(fileGroup, found.linked_entity_id));
          const file = target && [...target.workspace.files, ...target.workspace.attachments].find(candidate =>
            candidate.bindingId === input.bindingId && candidate.sourceFileAssetId === found.id);
          return file && (!file.contentHash || file.contentHash === found.content_hash) ? finish(found) : null;
        }
        const scope = await verifyReviewScope({ client: tx, source: found,
          context: "review_package", contextId: input.contextId,
          bindingId: input.bindingId, reviewRequestId: input.reviewRequestId,
          companyId, actorId });
        return scope ? finish(found) : null;
      }, { readOnly: true, isolationLevel: "repeatable_read" });
    const source = await readSource();
    if (source instanceof Response) return source;
    if (!source) return jsonError("PDM_FILE_NOT_FOUND", "找不到這筆審核檔案。", 404);
    const jobId = request.headers.get("x-pdm-preview-job");
    if (workFile && input.wantsPreview && jobId) {
      if (!/^[a-f0-9-]{36}$/i.test(jobId)) return jsonError("PDM_FILE_NOT_FOUND", "找不到工作", 404);
      const progress = await getAsyncDatabaseClient().queryOne<{ status: string; derivative_id: string | null }>(
        `SELECT j.status, j.attempt_count, j.created_at, j.completed_at, d.id AS derivative_id
           FROM preview_jobs j LEFT JOIN file_derivatives d ON d.preview_job_id=j.id
            AND d.company_id=j.company_id AND d.source_file_asset_id=j.source_file_asset_id
            AND d.source_content_hash=j.source_content_hash AND d.status='ready'
            AND d.mime_type='image/png' AND d.derivative_kind IN ('model_preview_png','thumbnail_png')
          WHERE j.company_id=:companyId AND j.id=:jobId AND j.source_file_asset_id=:assetId
            AND j.source_content_hash=:hash AND j.generator_profile <> 'fake_preview_worker'
          ORDER BY CASE WHEN d.derivative_kind='model_preview_png' THEN 0 ELSE 1 END LIMIT 1`,
        { companyId: source.source.company_id, jobId, assetId: source.source.id, hash: source.source.content_hash });
      if (!progress) return jsonError("PDM_FILE_NOT_FOUND", "找不到工作", 404);
      return Response.json(progress, { headers: { "cache-control": "private, no-store" } });
    }
    // Storage and preview I/O occur after the short authorization transaction.
    return serveFileSource(getAsyncDatabaseClient(), source.source, {
      actorId: source.actorId, initiatorPrincipalId: source.initiatorPrincipalId,
      principalInitiator: source.principalInitiator,
      wantsPreview: input.wantsPreview,
      derivativeId: input.derivativeId,
      context: input.context, contextId: input.contextId, bindingId: input.bindingId,
      requireSafePreview: source.dynamicPolicy,
      generatePreview: request.headers.get("x-pdm-generate-preview") === "1" && request.headers.get("sec-fetch-site") === "same-origin",
      ifNoneMatch: request.headers.get("if-none-match"),
      beforeRead: async original => {
        const fresh = await readSource(original ? 'download' : 'view');
        if (fresh instanceof Response) return fresh;
        if (!fresh || fresh.source.id !== source.source.id ||
            fresh.source.content_hash !== source.source.content_hash ||
            fresh.source.linked_entity_type !== source.source.linked_entity_type ||
            fresh.source.linked_entity_id !== source.source.linked_entity_id) {
          return jsonError('PDM_FILE_NOT_FOUND', '找不到這筆審核檔案。', 404);
        }
        return null;
      }
    });
  } catch (error) {
    return error instanceof JenfuPrincipalRequestError
      ? principalRequestFailure(error)
      : dev087RouteError(error, { route: "pdm_file_asset", stage: "principal_file_read" });
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ fileAssetId: string }> }) {
  const token = principalSessionTokenFromRequest(request);
  if (!token) return principalRequestFailure(new JenfuPrincipalRequestError("auth_session_invalid"));

  const url = new URL(request.url);
  const context = url.searchParams.get("context");
  const contextId = url.searchParams.get("contextId")?.trim() ?? "";
  const bindingId = url.searchParams.get("bindingId")?.trim() ?? "";
  const reviewRequestId = url.searchParams.get("reviewRequestId")?.trim() || null;
  if (!isPdmFileReadContext(context) || !contextId || !bindingId) {
    return jsonError("PDM_FILE_CONTEXT_INVALID", "檔案讀取上下文不完整。", 400);
  }
  if ((context === "review_package" && !reviewRequestId) ||
      (context !== "review_package" && reviewRequestId)) {
    return jsonError("READ_ACCESS_REQUIRED", "此檔案讀取路徑尚未切換。", 503);
  }
  const { fileAssetId: rawFileAssetId } = await params;
  return principalFileRead(request, token, {
    fileAssetId: decodeURIComponent(rawFileAssetId), context, contextId, bindingId,
    reviewRequestId, wantsPreview: url.searchParams.get("preview") === "1" ||
      Boolean(url.searchParams.get("previewDerivative")),
    derivativeId: url.searchParams.get("previewDerivative")
  });
}
