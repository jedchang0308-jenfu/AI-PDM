import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { canAccessWorkReviewAssignment } from "@/lib/pdm-work-review";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { dev087RequestHash } from "@/lib/pdm-canonical-command";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import type { PdmWorkReviewRequestRecord } from "@/lib/repositories/pdm-work-review-async-repository";

function invalid(): never {
  throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "舊案無法核對，請聯絡管理員。", 409);
}

// Narrow v1 records lack a signed attachment inventory. Only the original
// assignee or platform administrator can return the single work. Never project live files into the snapshot.
export async function legacyReturnTarget(tx: AsyncDatabaseClient, actor: VerifiedPrincipalRequest,
  item: PdmWorkReviewRequestRecord, lock = false) {
  const raw = item.snapshotPayload;
  const part = item.requestKind === "part_change";
  const isVoid = item.requestKind === "drawing_rd_void";
  const group = part ? "part" : "drawing";
  if (item.companyId !== actor.profile.companyId || !item.reviewerUserId ||
      !canAccessWorkReviewAssignment(item, actor.profile.pdmUserId, actor) || item.requestStatus !== "pending" ||
      item.entityType !== group || (!part && !isVoid && item.requestKind !== "drawing_revision") ||
      !raw || typeof raw !== "object" || Array.isArray(raw) || "schemaVersion" in raw ||
      !Object.keys(raw).length || dev087RequestHash(raw) !== item.snapshotHash) invalid();
  const value = raw as Record<string, unknown>;
  if (isVoid ? item.workId !== null || !item.branchId || value.branchId !== item.branchId ||
      value.drawingId !== item.canonicalEntityId || typeof value.revision !== "string" ||
      Object.keys(value).sort().join() !== "branchId,drawingId,revision,revisionId" : !item.workId) invalid();
  if (!part && !isVoid && (Object.keys(value).sort().join() !== "claimId,payload,revisionId" ||
      !value.payload || typeof value.payload !== "object" || Array.isArray(value.payload))) invalid();
  const checks = [
    { permissionKind: "action", permissionCode: "approval.inbox.view", resourceGroup: group },
    { permissionKind: "action", permissionCode: "approval.request.decide", resourceGroup: group },
    { permissionKind: "action", permissionCode: "pdm.model.review", resourceGroup: "model" }
  ] as const;
  const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, actor, [...checks]);
  if (decisions.length !== checks.length || checks.some((check, i) => !decisions[i]?.allowed ||
      decisions[i].principalId !== actor.session.principalId || decisions[i].permissionCode !== check.permissionCode)) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
  }
  const rows = await tx.query<{ code: string; revision_id: string | null }>(
    `SELECT ${part ? "m.part_number" : "m.drawing_number"} AS code, s.revision_id
       FROM canonical_workbench_states s
       JOIN ${part ? "part_numbers" : "drawings"} m ON m.id=s.canonical_entity_id AND m.company_id=s.company_id
       ${isVoid ? "" : `JOIN ${part ? "part_change_works" : "drawing_revision_works"} w
         ON w.id=s.work_id AND w.company_id=s.company_id AND w.${part ? "part_id" : "drawing_id"}=m.id
         ${part ? "" : "AND w.branch_id=s.branch_id AND w.target_claim_id=:claimId"}`}
      WHERE s.company_id=:companyId AND s.entity_type=:groupName AND s.canonical_entity_id=:entityId
        AND s.handling='review_owner' AND ${isVoid ? "s.branch_id=:branchId AND s.work_id IS NULL" : "s.work_id=:workId"}
      ${lock ? "FOR UPDATE OF s" : ""}`,
    { companyId: item.companyId, groupName: group, entityId: item.canonicalEntityId,
      workId: item.workId, branchId: item.branchId, claimId: value.claimId ?? null });
  if (rows.length !== 1 || !rows[0].code || (!part && (!rows[0].revision_id || rows[0].revision_id !== value.revisionId))) invalid();
  return { code: rows[0].code, revisionId: rows[0].revision_id };
}
