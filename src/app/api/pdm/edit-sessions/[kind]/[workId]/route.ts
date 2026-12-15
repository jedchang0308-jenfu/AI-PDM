import { principalRequestFailure, principalSessionTokenFromRequest } from "@/lib/jenfu-principal-http";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import { withPrincipalDev087Route } from "@/lib/pdm-principal-dev087-route";
import { dev087RouteError, dev087Success } from "@/lib/pdm-dev087-route";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { workbenchEditProof } from "@/lib/workbench-edit-contract";
import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import { resolveWorkbenchEditTarget, workbenchEditKind } from "@/lib/workbench-edit-target";

export const runtime = "nodejs";
type Context = { params: Promise<{ kind: string; workId: string }> };
const routePath = "src/app/api/pdm/edit-sessions/[kind]/[workId]/route.ts";

async function handle(request: Request, { params }: Context, method: "GET" | "POST" | "PATCH" | "DELETE") {
  const token = principalSessionTokenFromRequest(request);
  if (!token) return principalRequestFailure(new JenfuPrincipalRequestError("auth_session_invalid"));
  try {
    const input = await params;
    const kind = workbenchEditKind(input.kind);
    return await withPrincipalDev087Route(request, token, {
      path: routePath, method, readOnly: method === "GET",
      permissionCode: method === "GET" ? "numbering.workspace.view" : "numbering.workspace.update",
      resourceGroup: kind === "drawing" ? "drawing" : "part"
    }, async (tx, actor, capability) => {
      const resolved = await resolveWorkbenchEditTarget(tx, actor, kind, input.workId, method !== "GET", capability);
      if (resolved.response) return resolved.response;
      const target = resolved.target;
      const lease = new WorkbenchEditLease(tx), proof = workbenchEditProof(request);
      if (method === "GET") return dev087Success({ ...await lease.read(target, actor, proof),
        editable: target.editable, rowVersion: target.rowVersion });
      if (method !== "DELETE" && !target.editable) {
        throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "這份工作已送審或結束，請重新開啟", 409);
      }
      if (method === "POST") {
        return dev087Success({ ...await lease.acquire(target, actor, request.headers.get("x-pdm-edit-token") ?? ""),
          rowVersion: target.rowVersion });
      }
      if (!proof) throw new CanonicalWorkbenchError("WORKBENCH_EDIT_LOCK_REQUIRED", "請重新取得編輯權", 409);
      return dev087Success(method === "PATCH" ? await lease.renew(target, actor, proof) : await lease.release(target, actor, proof));
    });
  } catch (error) { return dev087RouteError(error); }
}
export function GET(request: Request, context: Context) { return handle(request, context, "GET"); }
export function POST(request: Request, context: Context) { return handle(request, context, "POST"); }
export function PATCH(request: Request, context: Context) { return handle(request, context, "PATCH"); }
export function DELETE(request: Request, context: Context) { return handle(request, context, "DELETE"); }
