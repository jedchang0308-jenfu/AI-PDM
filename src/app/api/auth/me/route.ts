import { NextResponse } from "next/server";
import { getAuthMode, getJenfuPlatformAuthMode } from "@/lib/auth-config";
import { getJenfuEntitlementMode } from "@/lib/entitlement-config";
import { resolvePrincipalCompanyContextInSnapshot } from "@/lib/company-context";
import { principalRequestFailure, principalRequestInput, principalSessionTokenFromRequest } from "@/lib/jenfu-principal-http";
import { JenfuPrincipalRequestError, withVerifiedJenfuPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { AsyncUserRepository } from "@/lib/repositories/user-async-repository";
import { readPrincipalChineseEmployeeName } from "@/lib/principal-employee-display-name-repository";
import { isVerifiedLocalTestAdmin } from "@/lib/local-test-admin";
import { localHostSessionCookie } from "@/lib/local-host";
import { workspacePermissionProjection, workspaceProjectionPermissions } from "@/lib/pdm-workspace-permission-projection";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { createHash } from "node:crypto";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const principalToken = principalSessionTokenFromRequest(request);
  if (!principalToken) return principalRequestFailure(new JenfuPrincipalRequestError("auth_session_invalid"));
  try {
    if (getAuthMode() !== "firebase_bff" || getJenfuPlatformAuthMode() !== "on" ||
      getJenfuEntitlementMode() !== "enforce") {
      return NextResponse.json({ code: "principal_authorization_unavailable" },
        { status: 503, headers: { "cache-control": "no-store" } });
    }
    return await withVerifiedJenfuPrincipalRequest(await principalRequestInput(principalToken, request), async (snapshot, verified) => {
      const repository = new AsyncUserRepository(snapshot);
      const profile = await repository.getUserById(verified.profile.pdmUserId);
      if (!profile || profile.id !== verified.profile.pdmUserId ||
          profile.company_id !== verified.profile.companyId) {
        throw new JenfuPrincipalRequestError("auth_session_invalid");
      }
      const companyResult = await resolvePrincipalCompanyContextInSnapshot(snapshot, verified, { state: "absent" });
      if (companyResult.response) throw new JenfuPrincipalRequestError("auth_session_invalid");
      const companyAccess = { ...companyResult.company, is_default: true };
      const testAdmin = isVerifiedLocalTestAdmin(verified, snapshot);
      const employeeName = testAdmin ? null : verified.permissions
        ? verified.permissions.employeeName
        : await readPrincipalChineseEmployeeName(snapshot, verified.session.principalId, verified.session.employeeId);
      // Only the app shell needs this projection. Never expose source assignments.
      const loginMarker = createHash("sha256").update("shell:" + verified.session.sessionId).digest("hex");
      const shell = request.headers.get("x-pdm-shell") === "1" && verified.permissions ? {
        permissions: workspacePermissionProjection(await evaluatePrincipalWorkspacePermissionsInSnapshot(
          snapshot, verified, workspaceProjectionPermissions(true)), true),
        loginMarker
      } : undefined;
      // The historical profile role is never returned as a principal capability.
      const response = NextResponse.json({
        user: { id: profile.id, display_name: profile.display_name, employee_name: employeeName, email: profile.email,
          role: null, default_company: companyAccess, companies: [companyAccess] },
        session: verified.session,
        ...(shell ? { shell } : {}),
        ...(testAdmin ? { localTestAdmin: true } : {}),
      }, { headers: { "cache-control": "no-store" } });
      // Passive reads (including old clients and recovery probes) never refresh the cookie.
      if (verified.session.persistence === "local-unbounded" &&
          request.headers.get("x-pdm-local-visit") === loginMarker) {
        response.headers.append("set-cookie", localHostSessionCookie(principalToken));
      }
      return response;
    });
  } catch (error) {
    return principalRequestFailure(error);
  }
}
