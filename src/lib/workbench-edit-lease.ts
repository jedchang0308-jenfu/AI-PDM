import { settleBatch } from "@/lib/drawing-recognition-batch";
import { createHash, randomUUID } from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { WORKBENCH_EDIT_LEASE_SECONDS, type WorkbenchEditKind, type WorkbenchEditProof,
  type WorkbenchEditStatus } from "@/lib/workbench-edit-contract";

export type WorkbenchEditScope = { companyId: string; kind: WorkbenchEditKind; workId: string };
type LeaseRow = { holder_user_id: string; session_hash: string; token_hash: string;
  generation: number | string; expires_at: Date | string; active: boolean; editor_name?: string | null };
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function context(tx: AsyncDatabaseClient, scope: WorkbenchEditScope, actor: VerifiedPrincipalRequest) {
  if (tx.kind !== "postgres" || tx.transactionScope !== "postgres" ||
      scope.companyId !== actor.profile.companyId || !actor.profile.pdmUserId || !actor.session.sessionId ||
      !["drawing", "part", "bom"].includes(scope.kind) || !scope.workId || scope.workId.length > 200) {
    throw new Error("WORKBENCH_EDIT_CONTEXT_INVALID");
  }
  return { companyId: scope.companyId, workKind: scope.kind, workId: scope.workId,
    userId: actor.profile.pdmUserId, sessionHash: hash(actor.session.sessionId) };
}

function tokenHash(token: string) {
  if (!/^[a-zA-Z0-9_-]{32,128}$/u.test(token)) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "缺少有效的編輯憑證", 400);
  }
  return hash(token);
}

function owns(row: LeaseRow, actor: VerifiedPrincipalRequest, proof?: WorkbenchEditProof | null) {
  return Boolean(row.active && proof && Number(row.generation) === proof.generation &&
    row.holder_user_id === actor.profile.pdmUserId && row.session_hash === hash(actor.session.sessionId) &&
    row.token_hash === tokenHash(proof.token));
}

function status(row: LeaseRow | null, actor: VerifiedPrincipalRequest, proof?: WorkbenchEditProof | null): WorkbenchEditStatus {
  return { editor: row?.active ? { id: row.holder_user_id, name: row.editor_name || "其他使用者" } : null,
    expiresAt: row?.active ? new Date(row.expires_at).toISOString() : null,
    generation: Number(row?.generation ?? 0), owned: row ? owns(row, actor, proof) : false };
}

/** Called only after the domain checks work existence, view/edit permission and lifecycle.
 * Mutations must use the same transaction and lock order: real work, then lease. */
export class WorkbenchEditLease {
  constructor(private readonly tx: AsyncDatabaseClient) {}

  async read(scope: WorkbenchEditScope, actor: VerifiedPrincipalRequest, proof?: WorkbenchEditProof | null) {
    const input = context(this.tx, scope, actor);
    const row = await this.tx.queryOne<LeaseRow>(`
      SELECT lease.*, lease.expires_at > clock_timestamp() AS active, account.display_name AS editor_name
      FROM ai_pdm_core.workbench_edit_leases lease
      JOIN ai_pdm_core.users account ON account.id=lease.holder_user_id AND account.company_id=lease.company_id
      WHERE lease.company_id=:companyId AND lease.work_kind=:workKind AND lease.work_id=:workId`, input);
    return status(row, actor, proof);
  }

  /** Client generates a random token before acquire, so a lost response is safely retryable.
   * Reacquiring an expired lease always advances its fence, including the same tab. */
  async acquire(scope: WorkbenchEditScope, actor: VerifiedPrincipalRequest, token: string) {
    const input = { ...context(this.tx, scope, actor), tokenHash: tokenHash(token), seconds: WORKBENCH_EDIT_LEASE_SECONDS };
    if (scope.kind === "drawing") await settleBatch(this.tx, scope.companyId, scope.workId);
    if (scope.kind === "bom") {
      // A returned correction and a newer draft can coexist, but share one editor.
      const master = await this.tx.queryOne<{ id: string }>(`SELECT bom.id
        FROM ai_pdm_core.pdm_boms bom JOIN ai_pdm_core.pdm_bom_works work
          ON work.company_id=bom.company_id AND work.bom_id=bom.id
        WHERE bom.company_id=:companyId AND work.id=:workId FOR UPDATE OF bom`, input);
      if (!master) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "找不到這份 BOM 草稿", 404);
      const sibling = await this.tx.queryOne<LeaseRow>(`SELECT lease.*, true AS active, account.display_name AS editor_name
        FROM ai_pdm_core.pdm_bom_works work JOIN ai_pdm_core.workbench_edit_leases lease
          ON lease.company_id=work.company_id AND lease.work_kind='bom' AND lease.work_id=work.id
        JOIN ai_pdm_core.users account ON account.id=lease.holder_user_id AND account.company_id=lease.company_id
        WHERE work.company_id=:companyId AND work.bom_id=:bomId AND work.id<>:workId
          AND lease.expires_at>clock_timestamp() LIMIT 1`, { ...input, bomId: master.id });
      if (sibling) return status(sibling, actor);
    }
    const row = await this.tx.queryOne<LeaseRow>(`
      INSERT INTO ai_pdm_core.workbench_edit_leases AS lease
        (company_id,work_kind,work_id,holder_user_id,session_hash,token_hash,expires_at)
      VALUES (:companyId,:workKind,:workId,:userId,:sessionHash,:tokenHash,
              clock_timestamp()+make_interval(secs => :seconds))
      ON CONFLICT (company_id,work_kind,work_id) DO UPDATE
      SET holder_user_id=EXCLUDED.holder_user_id,session_hash=EXCLUDED.session_hash,token_hash=EXCLUDED.token_hash,
          generation=CASE WHEN lease.expires_at>clock_timestamp() THEN lease.generation ELSE lease.generation+1 END,
          expires_at=EXCLUDED.expires_at,updated_at=clock_timestamp()
      WHERE lease.expires_at<=clock_timestamp() OR
        (lease.holder_user_id=:userId AND lease.session_hash=:sessionHash AND lease.token_hash=:tokenHash)
      RETURNING lease.*,true AS active`, input);
    if (!row) return this.read(scope, actor);
    return this.read(scope, actor, { token, generation: Number(row.generation) });
  }

  /** A drawer acts on the saved row and must not interrupt an open editor. */
  async forTerminalCommand(scope: WorkbenchEditScope, actor: VerifiedPrincipalRequest,
    proof: WorkbenchEditProof | null | undefined, fromSavedWork = false) {
    if (proof || !fromSavedWork) {
      await this.assert(scope, actor, proof);
      return proof!;
    }
    const token = randomUUID();
    const status = await this.acquire(scope, actor, token);
    if (!status.owned) throw new CanonicalWorkbenchError("WORKBENCH_EDIT_LOCK_REQUIRED",
      (status.editor?.name || "其他使用者") + " 正在編輯，請等候釋放後再操作。", 409);
    return { token, generation: status.generation };
  }

  async renew(scope: WorkbenchEditScope, actor: VerifiedPrincipalRequest, proof: WorkbenchEditProof) {
    await this.assert(scope, actor, proof);
    await this.tx.execute(`UPDATE ai_pdm_core.workbench_edit_leases
      SET expires_at=clock_timestamp()+make_interval(secs => :seconds),updated_at=clock_timestamp()
      WHERE company_id=:companyId AND work_kind=:workKind AND work_id=:workId`,
    { ...context(this.tx, scope, actor), seconds: WORKBENCH_EDIT_LEASE_SECONDS });
    return this.read(scope, actor, proof);
  }

  async release(scope: WorkbenchEditScope, actor: VerifiedPrincipalRequest, proof: WorkbenchEditProof) {
    const input = { ...context(this.tx, scope, actor), tokenHash: tokenHash(proof.token), generation: proof.generation };
    // An expired/stale tab can neither release nor renew its successor's lease.
    await this.tx.execute(`UPDATE ai_pdm_core.workbench_edit_leases SET expires_at=clock_timestamp(),updated_at=clock_timestamp()
      WHERE company_id=:companyId AND work_kind=:workKind AND work_id=:workId
        AND holder_user_id=:userId AND session_hash=:sessionHash AND token_hash=:tokenHash AND generation=:generation AND expires_at>clock_timestamp()`, input);
    if (scope.kind === "drawing") await settleBatch(this.tx, scope.companyId, scope.workId);
    return this.read(scope, actor);
  }

  async assert(scope: WorkbenchEditScope, actor: VerifiedPrincipalRequest, proof?: WorkbenchEditProof | null) {
    const input = context(this.tx, scope, actor);
    const row = await this.tx.queryOne<LeaseRow>(`SELECT *,expires_at>clock_timestamp() AS active
      FROM ai_pdm_core.workbench_edit_leases WHERE company_id=:companyId AND work_kind=:workKind AND work_id=:workId
      FOR UPDATE`, input);
    if (!row || !owns(row, actor, proof)) {
      throw new CanonicalWorkbenchError("WORKBENCH_EDIT_LOCK_REQUIRED", "編輯權已釋放或由其他人持有，請重新取得編輯權", 409);
    }
  }
}
