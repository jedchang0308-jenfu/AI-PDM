import { principalRequestFailure, principalSessionTokenFromRequest } from "@/lib/jenfu-principal-http";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import { withPrincipalDev087Route } from "@/lib/pdm-principal-dev087-route";
import { dev087Success } from "@/lib/pdm-dev087-route";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { workbenchEditProof } from "@/lib/workbench-edit-contract";
import { BomValidationError, IndependentBomService, type BomCommandContext } from "@/lib/independent-bom/service";

export function withBomRoute(request: Request, path: string, method: "GET" | "POST" | "PATCH", permissionCode: string,
  execute: (service: IndependentBomService) => Promise<unknown>) {
  const token = principalSessionTokenFromRequest(request);
  if (!token) return Promise.resolve(principalRequestFailure(new JenfuPrincipalRequestError("auth_session_invalid")));
  return withPrincipalDev087Route(request, token, { path, method, permissionCode, resourceGroup: "part", readOnly: method === "GET" }, async (tx, actor) => {
    try { const result = await execute(new IndependentBomService(tx, actor)); return result instanceof Response ? result : dev087Success(result); }
    catch (error) {
      if (error instanceof BomValidationError) return Response.json({ error: { code: error.code, message: error.message,
        issues: error.issues, correlationId: error.correlationId } }, { status: error.status, headers: { "cache-control": "private, no-store" } });
      throw error;
    }
  });
}
export function bomCommandContext(request: Request, requireVersion = true): BomCommandContext {
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key || key.length > 200) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "缺少有效的操作識別碼", 400);
  const rawVersion = request.headers.get("if-match")?.replace(/^W\//u, "").replace(/^"|"$/gu, "");
  const version = rawVersion ? Number(rawVersion) : NaN;
  if (requireVersion && (!Number.isSafeInteger(version) || version < 1)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "缺少有效的內容版本", 400);
  return { idempotencyKey: key, expectedRowVersion: Number.isSafeInteger(version) ? version : undefined,
    proof: workbenchEditProof(request), correlationId: request.headers.get("x-correlation-id")?.trim() || undefined };
}
export async function bomJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await request.json();
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* Return a bounded client error, never an internal JSON stack. */ }
  throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請提供有效的 BOM 資料", 400);
}
