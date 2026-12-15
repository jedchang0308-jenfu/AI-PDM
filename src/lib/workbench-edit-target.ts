import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { authorizeDynamicResourceCapabilityInSnapshot } from "@/lib/principal-resource-capability";
import { allowsPartWorkHandoff } from "@/lib/pdm-edit-scope-policy";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import type { ReadPrincipalRouteCapability } from "@/lib/pdm-principal-dev087-route";
import type { WorkbenchEditKind } from "@/lib/workbench-edit-contract";

export function workbenchEditKind(value: string): WorkbenchEditKind {
  if (value !== "drawing" && value !== "part" && value !== "bom") {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "編輯工作不存在", 404);
  }
  return value;
}

/** A lease is not authority to a resource. Resolve/authorize its real owner on
 * every request, and lock that work before the lease on every mutation. */
export async function resolveWorkbenchEditTarget(tx: AsyncDatabaseClient, actor: VerifiedPrincipalRequest,
  kind: WorkbenchEditKind, workId: string, mutation: boolean, routeCapability: ReadPrincipalRouteCapability) {
  const companyId = actor.profile.companyId;
  const group = kind === "drawing" ? "drawing" : "part";
  const denied = await authorizeDynamicResourceCapabilityInSnapshot(tx, actor, [group], mutation ? "edit" : "view");
  if (denied) return { response: denied, target: null };
  if (mutation && kind === "bom") {
    await tx.queryOne(`SELECT bom.id FROM ai_pdm_core.pdm_boms bom
      JOIN ai_pdm_core.pdm_bom_works work ON work.company_id=bom.company_id AND work.bom_id=bom.id
      WHERE bom.company_id=:companyId AND work.id=:workId FOR UPDATE OF bom`, { companyId, workId });
  }
  const workSql = kind === "bom"
    ? `SELECT work.id,work.row_version,CASE WHEN work.status='editing' THEN 'owner' ELSE 'none' END AS handling
       FROM ai_pdm_core.pdm_bom_works work WHERE work.company_id=:companyId AND work.id=:workId`
    : `SELECT work.id,work.row_version,state.handling,work.owner_user_id
       FROM ai_pdm_core.${kind === "drawing" ? "drawing_revision_works" : "part_change_works"} work
       JOIN ai_pdm_core.canonical_workbench_states state ON state.company_id=work.company_id AND state.work_id=work.id
       WHERE work.company_id=:companyId AND work.id=:workId AND state.entity_type='${kind}'`;
  const row = await tx.queryOne<{ id: string; row_version: number; handling: string; owner_user_id?: string }>(
    workSql + (mutation ? kind === "bom" ? " FOR UPDATE OF work" : " FOR UPDATE OF work,state" : ""), { companyId, workId });
  if (!row) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "編輯工作不存在", 404);
  if (kind === "part" && row.owner_user_id !== actor.profile.pdmUserId) {
    const code = "numbering.workspace.update";
    const decision = mutation ? routeCapability(tx, actor, code, "part")
      : (await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, actor, [{ permissionKind: "action", permissionCode: code, resourceGroup: "part" }]))[0];
    if (!allowsPartWorkHandoff(decision)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限開啟此編輯工作", 403);
  }
  return { response: null, target: { companyId, kind, workId, rowVersion: Number(row.row_version), editable: row.handling === "owner" } };
}
