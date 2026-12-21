import { canonicalErrorEnvelope } from "@/lib/pdm-canonical-workbench-contract";
import { DrawingRevisionWorkService } from "@/lib/drawing-revision-work";
import { dev087CommandContext, dev087Success } from "@/lib/pdm-dev087-route";
import { principalRequestFailure, principalSessionTokenFromRequest } from "@/lib/jenfu-principal-http";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import { withPrincipalDev087Route } from "@/lib/pdm-principal-dev087-route";
import { readPrincipalReceipt } from "@/lib/pdm-principal-dev087-command";
export const runtime = "nodejs";
export async function POST(request: Request, { params }: { params: Promise<{ workId: string }> }) {
  const token = principalSessionTokenFromRequest(request);
  if (!token) return principalRequestFailure(new JenfuPrincipalRequestError("auth_session_invalid"));
  const mode = new URL(request.url).searchParams.get("batch");
  return withPrincipalDev087Route(request, token, {
    path: "src/app/api/pdm/drawing-revision-works/[workId]/submit/route.ts", method: "POST",
    permissionCode: "numbering.candidate.review.submit", resourceGroup: "drawing", readOnly: mode === "check" || mode === "check-many" || mode === "receipt"
  }, async (tx, verified, capability) => {
    const { workId } = await params;
    const service = new DrawingRevisionWorkService(tx);
    if (mode === "receipt") {
      const { expectedRowVersion, idempotencyKey } = dev087CommandContext(request);
      const receipt = await readPrincipalReceipt(tx, verified, {
        command: "drawing.submit", idempotencyKey, request: { workId, expectedRowVersion },
        effectKey: "drawing-work:" + workId + ":review", correlationId: crypto.randomUUID()
      });
      return dev087Success(receipt?.result ?? null);
    }
    if (mode === "check" || mode === "check-many") {
      const ids: unknown = mode === "check" ? [workId] : await request.json().catch(() => null);
      if (!Array.isArray(ids) || ids[0] !== workId || ids.length > 25 || new Set(ids).size !== ids.length ||
          ids.some(id => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))) {
        return Response.json({ error: { message: "請重新選取圖號" } }, { status: 400 });
      }
      const results = await service.checkSubmissions(ids, verified, capability, mode === "check" && request.headers.get("x-pdm-inspect") === "editor");
      if (mode === "check") {
        if (results[0].error) throw results[0].error;
        return dev087Success(results[0].check);
      }
      return dev087Success(results.map(({workId, check, error}) => {
        if (!error) return { workId, check };
        const { status, body } = canonicalErrorEnvelope(error);
        return { workId, status, message: body.error.message };
      }));
    }
    const checkedBasis = request.headers.get("x-drawing-check") ?? undefined;
    if (mode !== null && (mode !== "submit" || !checkedBasis || checkedBasis === "inspect")) {
      return Response.json({ error: { message: "請重新檢查送審資格" } }, { status: 400 });
    }
    return dev087Success(await service.submitPrincipal(workId, verified,
      { ...dev087CommandContext(request), checkedBasis, fromSavedWork: request.headers.get("x-pdm-submit-source") === "saved-work" }, capability));
  });
}
