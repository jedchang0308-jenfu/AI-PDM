import { getAuthMode, getJenfuPlatformAuthMode } from "@/lib/auth-config";
import { getJenfuEntitlementMode } from "@/lib/entitlement-config";
import { principalRequestFailure, principalRequestInput, principalSessionTokenFromRequest } from "@/lib/jenfu-principal-http";
import { evaluatePrincipalWorkspacePermissions } from "@/lib/jenfu-principal-permission-service";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import { workspaceProjectionPermissions, workspacePermissionProjection } from "@/lib/pdm-workspace-permission-projection";
import { principalPermissionSnapshotsEnabled } from "@/lib/principal-session-permission-snapshot";
import { numberStateFlowJson } from "@/lib/number-state-flow-api";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const principalToken = principalSessionTokenFromRequest(request);
  if (!principalToken) return principalRequestFailure(new JenfuPrincipalRequestError("auth_session_invalid"));
  try {
    if (getAuthMode() !== "firebase_bff" || getJenfuPlatformAuthMode() !== "on" ||
      getJenfuEntitlementMode() !== "enforce") {
      return Response.json({ code: "principal_authorization_unavailable" },
        { status: 503, headers: { "cache-control": "no-store" } });
    }
    const sharedReview = principalPermissionSnapshotsEnabled();
    const results = await evaluatePrincipalWorkspacePermissions({
      ...(await principalRequestInput(principalToken, request)),
      permissions: workspaceProjectionPermissions(sharedReview)
    });
    return numberStateFlowJson(workspacePermissionProjection(results, sharedReview));
  } catch (error) {
    return principalRequestFailure(error);
  }
}
