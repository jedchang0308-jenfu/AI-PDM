import { workbenchEditProof, type WorkbenchEditProof } from "@/lib/workbench-edit-contract";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { DrawingRecognitionError } from "@/lib/drawing-recognition-contract";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";

export type Batch = {
  id: string; company_id: string; batch_work_id?: string | null; batch_generation?: string | number;
  batch_deadline?: string | Date | null; batch_end?: "cancelled" | "completed" | "timeout" | null;
};
export function recognitionEnd(now: number, deadline: number, expires: number, sameGeneration: boolean) {
  if (!sameGeneration || (expires <= now && expires < deadline)) return "cancelled";
  return deadline <= now ? "timeout" : null;
}

export async function batchEnd(tx: AsyncDatabaseClient, batch: Batch) {
  if (!batch.batch_deadline || batch.batch_end) return batch.batch_end ?? null;
  const row = await tx.queryOne<{ generation: number | string; expires_at: Date | string; current_time_ms: number }>(
    `SELECT generation, expires_at, extract(epoch FROM clock_timestamp()) * 1000 AS current_time_ms
       FROM workbench_edit_leases WHERE company_id=:companyId AND work_id=:workId AND work_kind='drawing'`,
    { companyId: batch.company_id, workId: batch.batch_work_id });
  return row ? recognitionEnd(Number(row.current_time_ms), +new Date(batch.batch_deadline),
    +new Date(row.expires_at), Number(row.generation) === Number(batch.batch_generation)) : "cancelled";
}

export async function assertBatchLive(tx: AsyncDatabaseClient, batch: Batch) {
  if (await batchEnd(tx, batch)) throw new DrawingRecognitionError("RECOGNITION_BATCH_ENDED", "辨識工作已結束。", 409);
}

export async function settleBatch(tx: AsyncDatabaseClient, companyId: string, workId: string, stopId?: string, editorRevisionId?: string) {
  if (tx.kind !== "postgres") return false;
  const batch = await tx.queryOne<Batch>(`SELECT * FROM drawing_recognition_sessions
    WHERE company_id=:companyId AND batch_work_id=:workId AND batch_deadline IS NOT NULL AND batch_end IS NULL
    FOR UPDATE`, { companyId, workId });
  // Pre-DEV-137 runs have no batch work id. Only an explicit stop from the
  // verified revision editor may retire one. Lease maintenance must not do so.
  if (!batch && stopId && editorRevisionId) {
    await tx.execute(`UPDATE drawing_recognition_sessions
      SET status='cancelled', cancelled_at=clock_timestamp(), error_code='cancelled',
          error_summary='辨識已停止。', locked_at=NULL, locked_by=NULL, heartbeat_at=NULL,
          row_version=row_version+1, updated_at=clock_timestamp()
      WHERE company_id=:companyId AND id=:stopId AND source_context_type='drawing_revision'
        AND source_context_id=:editorRevisionId AND batch_deadline IS NULL AND batch_work_id IS NULL
        AND batch_end IS NULL AND status IN ('queued','extracting') AND session_purpose <> 'amendment'`,
      { companyId, stopId, editorRevisionId });
    return false;
  }
  if (!batch || (stopId && stopId !== batch.id)) return false;
  const end = await batchEnd(tx, batch) ?? (stopId ? "cancelled" : null);
  if (!end) return true;
  await tx.execute(`UPDATE drawing_recognition_sessions
    SET batch_end=:endState, status=CASE WHEN :endState='cancelled' THEN 'cancelled'
      WHEN EXISTS (SELECT 1 FROM drawing_recognition_candidates WHERE session_id=:id)
        THEN 'extraction_partial' ELSE 'extraction_failed' END,
    cancelled_at=CASE WHEN :endState='cancelled' THEN clock_timestamp() ELSE NULL END,
    error_code=:endState, error_summary=:message, locked_at=NULL, locked_by=NULL, heartbeat_at=NULL,
    row_version=row_version+1, updated_at=clock_timestamp()
    WHERE id=:id AND company_id=:companyId AND batch_end IS NULL`,
    { id: batch.id, companyId, endState: end, message: end === "cancelled" ? "辨識已停止。" : "辨識逾時，僅保留已完成的結果。" });
  return false;
}

export async function assertRecognitionFilesUnlocked(tx: AsyncDatabaseClient, companyId: string, workId: string) {
  if (await settleBatch(tx, companyId, workId)) {
    throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "請先停止辨識再調整檔案。", 409);
  }
}

export async function requireRecognitionEditor(tx: AsyncDatabaseClient, verified: VerifiedPrincipalRequest,
  revisionId: string, proof: WorkbenchEditProof | null) {
  const companyId = verified.profile.companyId;
  const work = await tx.queryOne<{ id: string }>(`SELECT work.id FROM drawing_revision_works work
    JOIN canonical_workbench_states state ON state.work_id=work.id AND state.company_id=work.company_id
    WHERE state.entity_type='drawing' AND state.company_id=:companyId AND state.revision_id=:revisionId
      AND state.handling='owner' FOR UPDATE OF work`, { companyId, revisionId });
  if (!work || !proof) throw new DrawingRecognitionError("WORKBENCH_EDIT_LOCK_REQUIRED", "請先取得圖面編輯鑰匙。", 409);
  try {
    const { WorkbenchEditLease } = await import("@/lib/workbench-edit-lease");
    await new WorkbenchEditLease(tx).assert({ companyId, workId: work.id, kind: "drawing" }, verified, proof);
  } catch (error) {
    if (!(error instanceof CanonicalWorkbenchError)) throw error;
    throw new DrawingRecognitionError("WORKBENCH_EDIT_LOCK_REQUIRED", "圖面編輯鑰匙已失效。", 409);
  }
  return { workId: work.id, generation: proof.generation };
}

export async function requireRecognitionSessionEditor(tx: AsyncDatabaseClient, verified: VerifiedPrincipalRequest,
  sessionId: string, request: Request | undefined, adapter = false) {
  if (tx.kind !== "postgres") return;
  const companyId = verified.profile.companyId;
  const batch = await tx.queryOne<Batch & { drawing_revision_id: string | null; created_by: string }>(
    "SELECT * FROM drawing_recognition_sessions WHERE id=:sessionId AND company_id=:companyId",
    { sessionId, companyId });
  if (!batch?.drawing_revision_id) return;
  const editor = await requireRecognitionEditor(tx, verified, batch.drawing_revision_id,
    request ? workbenchEditProof(request) : null);
  if (adapter) {
    if (batch.batch_work_id !== editor.workId || Number(batch.batch_generation) !== editor.generation ||
        batch.created_by !== verified.profile.pdmUserId) {
      throw new DrawingRecognitionError("RECOGNITION_BATCH_ENDED", "原辨識鑰匙已失效。", 409);
    }
    await assertBatchLive(tx, batch);
  } else {
    if (await settleBatch(tx, companyId, editor.workId)) {
      throw new DrawingRecognitionError("RECOGNITION_BATCH_RUNNING", "請等本批辨識完成。", 409);
    }
    if (await batchEnd(tx, batch) === "cancelled") {
      throw new DrawingRecognitionError("RECOGNITION_BATCH_ENDED", "原辨識工作已取消。", 409);
    }
  }
}
