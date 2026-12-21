import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "./jenfu-principal-permission-service";
import { authorizeDynamicResourceCapabilityInSnapshot } from "./principal-resource-capability";
import { referenceError } from "./assembly-reference";
import { drawingUploadRoleForExtension } from "./pdm-file-ownership";

export type AssemblyReferenceCandidate = {
  sourceKind?: "part_attachment" | "shared_model";
  bindingId: string; assetId: string; contentHash: string; fileName: string; byteSize: number;
  drawingId: string; drawingNumber: string; revisionId: string; revision: string; lifecycleState: string; workId: string | null;
};
export type ReferenceCandidateSource = AssemblyReferenceCandidate & {
  storage_provider: string; storage_bucket: string | null; storage_key: string | null;
  storage_generation: string | null; original_path: string | null;
  content_hash: string; file_size: number | string;
};

/** Same company, page/work read and CAD view/download boundaries as file-assets. */
export async function assemblyReferenceCandidates(tx: AsyncDatabaseClient, verified: VerifiedPrincipalRequest,
  input: { query: string; extension: string; bindingId?: string; assetId?: string; cursor?: string }) {
  const extension = input.extension.toLowerCase();
  if (!/^\.[a-z0-9_]+$/u.test(extension) ||
      !["cad_3d", "intermediate"].includes(drawingUploadRoleForExtension("source" + extension) ?? "")) {
    referenceError("僅支援 3D CAD 或中繼模型參照", 422);
  }
  let cursor = ["", "", ""];
  if (input.cursor) {
    try { cursor = JSON.parse(input.cursor); } catch { referenceError("檔案清單位置無效", 422); }
    if (!Array.isArray(cursor) || cursor.length !== 3 || cursor.some(value => typeof value !== "string" || value.length > 500)) referenceError("檔案清單位置無效", 422);
  }
  const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, verified, [
    { permissionKind: "action", permissionCode: "numbering.workspace.view", resourceGroup: "drawing" },
    { permissionKind: "page", permissionCode: "numbering.drawings.view", resourceGroup: "drawing" },
    { permissionKind: "page", permissionCode: "numbering.search", resourceGroup: "part" },
    { permissionKind: "action", permissionCode: "pdm.shared_model.view" }
  ]);
  for (const action of ["view", "download"] as const) {
    const failure = await authorizeDynamicResourceCapabilityInSnapshot(tx, verified, ["drawing", "model"], action);
    if (failure) referenceError("沒有來源 CAD 檔案的查看及下載權限", 403);
  }
  if (!decisions[0]?.allowed && !decisions[1]?.allowed) referenceError("沒有來源圖檔的查看權限", 403);
  // An unavailable optional source must never expand access or hide legal drawing candidates.
  let partRead = Boolean(decisions[2]?.allowed || decisions[3]?.allowed);
  if (partRead) for (const action of ["view", "download"] as const) {
    const failure = await authorizeDynamicResourceCapabilityInSnapshot(tx, verified, ["part", "model"], action);
    if (failure) {
      if (failure.status !== 403) throw new Error("REFERENCE_PERMISSION_UNAVAILABLE");
      partRead = false;
      break;
    }
  }
  return tx.query<ReferenceCandidateSource>(`WITH bindings AS (
    SELECT file.id AS "bindingId", file.source_file_asset_id AS "assetId",
      drawing.id AS "drawingId", COALESCE(drawing.drawing_number,'') AS "drawingNumber",
      revision.id AS "revisionId", revision.revision, revision.lifecycle_state AS "lifecycleState", state.work_id AS "workId",
      NULL::text AS "sourceKind"
    FROM drawing_revision_files file
    JOIN drawing_revisions revision ON revision.id=file.drawing_revision_id AND revision.company_id=file.company_id
    JOIN drawings drawing ON drawing.id=revision.drawing_id AND drawing.company_id=file.company_id
    JOIN file_assets asset ON asset.id=file.source_file_asset_id
    LEFT JOIN canonical_workbench_states state ON state.company_id=revision.company_id AND state.revision_id=revision.id
      AND state.entity_type='drawing' AND state.work_id IS NOT NULL
    WHERE file.company_id=:companyId AND file.role IN ('cad_3d','intermediate') AND file.removed_at IS NULL AND asset.deleted_at IS NULL
      AND revision.lifecycle_state<>'cancelled' AND drawing.lifecycle_state NOT IN ('cancelled','obsolete')
      AND ((state.work_id IS NOT NULL AND :workRead=1) OR (state.work_id IS NULL AND :drawingRead=1))
      AND (state.work_id IS NULL OR EXISTS(SELECT 1 FROM drawing_revision_work_files work_file
        WHERE work_file.work_id=state.work_id AND work_file.file_binding_id=file.id AND work_file.content_hash=asset.content_hash))
    UNION ALL
    SELECT 'part:' || a.id, a.id, p.id, p.part_number, a.id,
      '料號附件' || COALESCE(' ' || NULLIF(a.revision,''),''), p.record_status, NULL, 'part_attachment'
    FROM part_numbers p JOIN file_assets a ON a.linked_entity_type='part_number' AND a.linked_entity_id=p.id
    WHERE :partRead=1 AND p.company_id=:companyId AND p.record_status NOT IN ('Obsolete','Merged','Cancelled')
      AND a.document_category IN ('cad_3d','intermediate','other')
    UNION ALL
    SELECT 'model:' || m.id, a.id, m.owner_id, COALESCE(p.part_number, r.root_code), m.id,
      '共用模型 ' || m.model_revision, m.status, NULL, 'shared_model'
    FROM shared_cad_model_versions m
    JOIN file_assets a ON a.id=m.source_file_asset_id AND a.content_hash=m.content_hash
      AND a.linked_entity_type=m.owner_scope AND a.linked_entity_id=m.owner_id
    JOIN part_roots r ON r.id=m.part_root_id AND r.company_id=m.company_id
    LEFT JOIN part_numbers p ON p.id=m.part_number_id AND p.part_root_id=r.id AND p.company_id=m.company_id
    WHERE :modelRead=1 AND m.company_id=:companyId AND m.status IN ('Draft','Pending','Released')
      AND r.record_status NOT IN ('Obsolete','Merged','Cancelled') AND a.document_category IN ('cad_3d','intermediate')
      AND ((m.owner_scope='part_root' AND m.owner_id=r.id AND m.part_number_id IS NULL)
        OR (m.owner_scope='part_number' AND m.owner_id=p.id AND p.record_status NOT IN ('Obsolete','Merged','Cancelled')))
    )
    SELECT DISTINCT b.*, asset.content_hash AS "contentHash", asset.file_name AS "fileName", asset.file_size AS "byteSize",
      asset.storage_provider, asset.storage_bucket, asset.storage_key, asset.storage_generation, asset.original_path,
      asset.content_hash, asset.file_size
    FROM bindings b JOIN file_assets asset ON asset.id=b."assetId"
    WHERE asset.deleted_at IS NULL AND RIGHT(LOWER(asset.file_name), LENGTH(:extension))=:extension
      AND asset.content_hash ~ '^[a-f0-9]{64}$'
      AND asset.file_size>0 AND asset.file_size<=268435456
      AND (:bindingId='' OR b."bindingId"=:bindingId) AND (:assetId='' OR asset.id=:assetId)
      AND (LOWER(asset.file_name) LIKE :query OR LOWER(b."drawingNumber") LIKE :query)
      AND (:hasCursor=0 OR b."drawingNumber">:cursorDrawing
        OR (b."drawingNumber"=:cursorDrawing AND b.revision<:cursorRevision)
        OR (b."drawingNumber"=:cursorDrawing AND b.revision=:cursorRevision AND b."bindingId">:cursorBinding))
    ORDER BY "drawingNumber", revision DESC, "bindingId" LIMIT 41`, {
      companyId: verified.profile.companyId, extension,
      query: "%" + input.query.toLowerCase().replace(/[\\%_]/gu, "\\$&") + "%",
      bindingId: input.bindingId ?? "", assetId: input.assetId ?? "",
      hasCursor: input.cursor ? 1 : 0, cursorDrawing: cursor[0], cursorRevision: cursor[1], cursorBinding: cursor[2],
      workRead: decisions[0]?.allowed ? 1 : 0, drawingRead: decisions[1]?.allowed ? 1 : 0,
      partRead: partRead && decisions[2]?.allowed ? 1 : 0, modelRead: partRead && decisions[3]?.allowed ? 1 : 0
    });
}
export function referenceCandidateSummary(source: ReferenceCandidateSource): AssemblyReferenceCandidate {
  const { bindingId, assetId, contentHash, fileName, byteSize, drawingId, drawingNumber, revisionId, revision, lifecycleState, workId } = source;
  return { bindingId, assetId, contentHash, fileName, byteSize: Number(byteSize), drawingId, drawingNumber, revisionId, revision, lifecycleState, workId,
    ...(source.sourceKind ? { sourceKind: source.sourceKind } : {}) };
}
