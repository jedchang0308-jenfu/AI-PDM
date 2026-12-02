import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { requireDrawingReleaseParts } from "@/lib/drawing-formal-release-scope";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import type { FormalReleasePartInput } from "@/lib/pdm-review-package";
import { PDM_REVIEW_PACKAGE_MAX_TARGETS } from "@/lib/pdm-review-package-contract";
import { PartChangeWorkAsyncRepository } from "@/lib/repositories/part-change-work-async-repository";

/** Call inside the drawing owner's transaction. Relation mutations take the same root lock. */
export async function lockDrawingReleaseMembers(tx: AsyncDatabaseClient, companyId: string, drawingId: string) {
  if (tx.kind !== "postgres" || tx.transactionScope !== "postgres") {
    throw new CanonicalWorkbenchError("WORKBENCH_AUTHORITY_MISMATCH", "正式圖料發布需要同一筆 PostgreSQL 交易", 503);
  }
  const root = await tx.queryOne<{ id: string }>(`SELECT root.id FROM drawings drawing
    JOIN part_roots root ON root.id = drawing.part_root_id AND root.company_id = drawing.company_id
    WHERE drawing.id = :drawingId AND drawing.company_id = :companyId FOR UPDATE OF root, drawing`, { companyId, drawingId });
  if (!root) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "請重新確認圖料關聯範圍", 409);
  const members = await requireDrawingReleaseParts(tx, companyId, drawingId, true);
  if (members.length + 1 > PDM_REVIEW_PACKAGE_MAX_TARGETS) {
    throw new CanonicalWorkbenchError("REVIEW_PACKAGE_LIMIT_EXCEEDED", "圖面與製造料號超過審核包上限", 422);
  }
  return { rootId: root.id, members };
}

export async function prepareFormalReleaseParts(tx: AsyncDatabaseClient, input: {
  companyId: string; drawingId: string; ownerUserId: string; canEditNonOwned: boolean;
}): Promise<FormalReleasePartInput[]> {
  const { companyId, drawingId, ownerUserId } = input;
  const { members } = await lockDrawingReleaseMembers(tx, companyId, drawingId);
  const repository = new PartChangeWorkAsyncRepository(tx);
  const parts: FormalReleasePartInput[] = [];
  for (const part of members) {
    if (part.record_status === "Active" || part.record_status === "Released") {
      parts.push({ partId: part.id, masterStatus: part.record_status });
      continue;
    }
    const params = { companyId, partId: part.id };
    const existing = await tx.queryOne<{ id: string }>(
      "SELECT id FROM part_change_works WHERE company_id = :companyId AND part_id = :partId FOR UPDATE", params);
    let workId = existing?.id;
    if (!workId) {
      const formal = await tx.queryOne<{ row_version: number }>(`SELECT row_version FROM canonical_workbench_states
        WHERE company_id = :companyId AND entity_type = 'part' AND canonical_entity_id = :partId AND data_layer = 'part_formal' FOR UPDATE`, params);
      if (!formal) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", `料號 ${part.number} 缺少現行版本，請重新確認`, 409);
      workId = (await repository.create(tx, { ...params, ownerUserId, expectedFormalRowVersion: Number(formal.row_version) })).workId;
    }
    const work = await repository.readWork(tx, companyId, workId, true);
    const state = await tx.queryOne<{ handling: string }>(`SELECT handling FROM canonical_workbench_states WHERE company_id = :companyId
      AND canonical_entity_id = :partId AND entity_type = 'part' AND data_layer = 'part_work' AND work_id = :workId FOR UPDATE`, { ...params, workId });
    if (!work || state?.handling !== "owner") {
      throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", `料號 ${part.number} 目前無法送審，請確認既有工作狀態。`, 409);
    }
    if (work.owner_user_id !== ownerUserId && !input.canEditNonOwned) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", `無權將料號 ${part.number} 的工作送審`, 403);
    }
    // First release belongs to this drawing review. Returning it leaves the independent Part work's intent intact.
    const lifecycle = await repository.readLifecycleBasis(tx, companyId, { ...work, lifecycle_intent: "first_release" });
    const payload = typeof work.proposed_payload === "string" ? JSON.parse(work.proposed_payload) : work.proposed_payload;
    parts.push({ partId: part.id, masterStatus: "Draft", workId, workRowVersion: Number(work.row_version), lifecycle, payload });
  }
  return parts;
}
