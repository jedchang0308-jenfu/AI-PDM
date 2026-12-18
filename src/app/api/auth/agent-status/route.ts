import { getAuthMode, getJenfuPlatformAuthMode } from "@/lib/auth-config";
import { getJenfuEntitlementMode } from "@/lib/entitlement-config";
import { principalRequestInput, principalSessionTokenFromRequest } from "@/lib/jenfu-principal-http";
import { withVerifiedJenfuPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { agentStatus } from "@/lib/agent-status";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const headers = { "Cache-Control":"no-store" };
  if (request.headers.get("x-jenfu-agent-status") !== "v1" || getAuthMode() !== "firebase_bff" ||
      getJenfuPlatformAuthMode() !== "on" || getJenfuEntitlementMode() !== "enforce")
    return Response.json({}, {status:403,headers});
  const token = principalSessionTokenFromRequest(request);
  if (!token) return Response.json({}, {status:401,headers});
  try {
    const session = await withVerifiedJenfuPrincipalRequest(await principalRequestInput(token,request),
      async (_, verified) => verified.session);
    return Response.json(await agentStatus(session.principalId,session.employeeId), {headers});
  } catch { return Response.json({}, {status:503,headers}); }
}
