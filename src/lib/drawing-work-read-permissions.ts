import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";

/** The drawing editor and its package metadata share one read scope. */
export async function drawingWorkReadPermissions(client: AsyncDatabaseClient, verified: VerifiedPrincipalRequest) {
  const permissions = ["numbering.workspace.view", "numbering.workspace.update",
    "numbering.candidate.review.submit", "numbering.workspace.cancel"] as const;
  const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(client, verified,
    permissions.map(permissionCode => ({ permissionKind: "action", permissionCode, resourceGroup: "drawing" })));
  if (decisions.length !== permissions.length || !decisions[0]?.allowed) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
  }
  return decisions;
}
