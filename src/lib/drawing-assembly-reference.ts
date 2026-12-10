import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "./jenfu-principal-permission-service";
import { authorizeDynamicResourceCapabilityInSnapshot } from "./principal-resource-capability";
import { referenceError } from "./assembly-reference";

export type AssemblyReferenceCandidate = {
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
  let cursor = ["", "", ""];
  if (input.cursor) {
    try { cursor = JSON.parse(input.cursor); } catch { referenceError("檔案清單位置無效", 422); }
    if (!Array.isArray(cursor) || cursor.length !== 3 || cursor.some(value => typeof value !== "string" || value.length > 500)) referenceError("檔案清單位置無效", 422);
  }
  const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, verified, [
    { permissionKind: "action", permissionCode: "numbering.workspace.view", resourceGroup: "drawing" },
    { permissionKind: "page", permissionCode: "numbering.drawings.view", resourceGroup: "drawing" }
  ]);
  for (const action of ["view", "download"] as const) {
    const failure = await authorizeDynamicResourceCapabilityInSnapshot(tx, verified, ["drawing", "model"], action);
    if (failure) referenceError("沒有來源 CAD 檔案的查看及下載權限", 403);
  }
  if (!decisions[0]?.allowed && !decisions[1]?.allowed) referenceError("沒有來源圖檔的查看權限", 403);
  return tx.query<ReferenceCandidateSource>(`SELECT DISTINCT
      file.id AS "bindingId", asset.id AS "assetId", asset.content_hash AS "contentHash",
      asset.file_name AS "fileName", asset.file_size AS "byteSize",
      drawing.id AS "drawingId", COALESCE(drawing.drawing_number,'') AS "drawingNumber",
      revision.id AS "revisionId", revision.revision, revision.lifecycle_state AS "lifecycleState", state.work_id AS "workId",
      asset.storage_provider, asset.storage_bucket, asset.storage_key, asset.storage_generation, asset.original_path,
      asset.content_hash, asset.file_size
    FROM drawing_revision_files file
    JOIN drawing_revisions revision ON revision.id=file.drawing_revision_id AND revision.company_id=file.company_id
    JOIN drawings drawing ON drawing.id=revision.drawing_id AND drawing.company_id=file.company_id
    JOIN file_assets asset ON asset.id=file.source_file_asset_id
    LEFT JOIN canonical_workbench_states state ON state.company_id=revision.company_id AND state.revision_id=revision.id
      AND state.entity_type='drawing' AND state.work_id IS NOT NULL
    WHERE file.company_id=:companyId AND file.role IN ('cad_3d','intermediate') AND file.removed_at IS NULL AND asset.deleted_at IS NULL
      AND revision.lifecycle_state<>'cancelled' AND drawing.lifecycle_state NOT IN ('cancelled','obsolete')
      AND LOWER(asset.file_name) LIKE :extension AND asset.content_hash ~ '^[a-f0-9]{64}$'
      AND asset.file_size>0 AND asset.file_size<=268435456
      AND ((state.work_id IS NOT NULL AND :workRead=1) OR (state.work_id IS NULL AND :drawingRead=1))
      AND (state.work_id IS NULL OR EXISTS(SELECT 1 FROM drawing_revision_work_files work_file
        WHERE work_file.work_id=state.work_id AND work_file.file_binding_id=file.id AND work_file.content_hash=asset.content_hash))
      AND (:bindingId='' OR file.id=:bindingId) AND (:assetId='' OR asset.id=:assetId)
      AND (LOWER(asset.file_name) LIKE :query OR LOWER(COALESCE(drawing.drawing_number,'')) LIKE :query)
      AND (:hasCursor=0 OR COALESCE(drawing.drawing_number,'')>:cursorDrawing
        OR (COALESCE(drawing.drawing_number,'')=:cursorDrawing AND revision.revision<:cursorRevision)
        OR (COALESCE(drawing.drawing_number,'')=:cursorDrawing AND revision.revision=:cursorRevision AND file.id>:cursorBinding))
    ORDER BY "drawingNumber", revision DESC, "bindingId" LIMIT 41`, {
      companyId: verified.profile.companyId, extension: "%" + input.extension.toLowerCase(),
      query: "%" + input.query.toLowerCase().replace(/[\\%_]/gu, "\\$&") + "%",
      bindingId: input.bindingId ?? "", assetId: input.assetId ?? "",
      hasCursor: input.cursor ? 1 : 0, cursorDrawing: cursor[0], cursorRevision: cursor[1], cursorBinding: cursor[2],
      workRead: decisions[0]?.allowed ? 1 : 0, drawingRead: decisions[1]?.allowed ? 1 : 0
    });
}
export function referenceCandidateSummary(source: ReferenceCandidateSource): AssemblyReferenceCandidate {
  const { bindingId, assetId, contentHash, fileName, byteSize, drawingId, drawingNumber, revisionId, revision, lifecycleState, workId } = source;
  return { bindingId, assetId, contentHash, fileName, byteSize: Number(byteSize), drawingId, drawingNumber, revisionId, revision, lifecycleState, workId };
}
