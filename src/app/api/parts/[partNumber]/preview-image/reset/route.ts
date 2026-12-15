import { principalSessionTokenFromRequest, principalRequestFailure } from "@/lib/jenfu-principal-http";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import { withPrincipalDev087Route } from "@/lib/pdm-principal-dev087-route";
import { partAttachmentEdit } from "@/lib/workbench-edit-contract";
import { changePartPreview } from "@/lib/part-preview-change";
import { isPartWorkbenchPreviewGalleryV1Enabled } from "@/lib/number-state-flow-feature";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export async function POST(request: Request, { params }: { params: Promise<{ partNumber: string }> }) {
  if (!isPartWorkbenchPreviewGalleryV1Enabled()) return Response.json({ error: "料號預覽圖功能尚未啟用" }, { status: 404 });
  const token = principalSessionTokenFromRequest(request);
  if (!token) return principalRequestFailure(new JenfuPrincipalRequestError("auth_session_invalid"));
  return withPrincipalDev087Route(request, token, {
    path: "src/app/api/parts/[partNumber]/preview-image/reset/route.ts", method: "POST",
    permissionCode: "numbering.attachments.manage", resourceGroup: "part", readOnly: false
  }, async (tx, verified) => {
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body) || !("expectedRowVersion" in body)) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "缺少有效的預覽圖版本", 422);
    }
    const { partNumber } = await params;
    const data = await changePartPreview(tx, verified, { partNumber: decodeURIComponent(partNumber),
      expectedRowVersion: body.expectedRowVersion === undefined ? NaN : Number(body.expectedRowVersion),
      expectedWorkVersion: !("expectedWorkVersion" in body) || body.expectedWorkVersion == null ? null : Number(body.expectedWorkVersion),
      edit: partAttachmentEdit(request), idempotencyKey: request.headers.get("idempotency-key") ?? "" });
    return Response.json({ data }, { headers: { "cache-control": "private, no-store" } });
  });
}
