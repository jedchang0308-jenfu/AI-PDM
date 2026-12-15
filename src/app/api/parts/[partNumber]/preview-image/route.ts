import { principalSessionTokenFromRequest, principalRequestFailure } from "@/lib/jenfu-principal-http";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import { withPrincipalDev087Route } from "@/lib/pdm-principal-dev087-route";
import { partAttachmentEdit } from "@/lib/workbench-edit-contract";
import { changePartPreview } from "@/lib/part-preview-change";
import { isPartWorkbenchPreviewGalleryV1Enabled } from "@/lib/number-state-flow-feature";
import { PART_PREVIEW_IMAGE_MAX_BYTES, PartPreviewImageValidationError } from "@/lib/part-preview-image";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export async function POST(request: Request, { params }: { params: Promise<{ partNumber: string }> }) {
  if (!isPartWorkbenchPreviewGalleryV1Enabled()) return Response.json({ error: "料號預覽圖功能尚未啟用" }, { status: 404 });
  const token = principalSessionTokenFromRequest(request);
  if (!token) return principalRequestFailure(new JenfuPrincipalRequestError("auth_session_invalid"));
  return withPrincipalDev087Route(request, token, {
    path: "src/app/api/parts/[partNumber]/preview-image/route.ts", method: "POST",
    permissionCode: "numbering.attachments.manage", resourceGroup: "part", readOnly: false
  }, async (tx, verified) => {
    if (Number(request.headers.get("content-length")) > PART_PREVIEW_IMAGE_MAX_BYTES + 1024 * 1024) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "預覽圖不可超過 10 MiB", 413);
    }
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請選擇預覽圖片", 422);
    const { partNumber } = await params;
    try {
      const data = await changePartPreview(tx, verified, {
        partNumber: decodeURIComponent(partNumber), expectedRowVersion: form.has("expectedRowVersion") ? Number(form.get("expectedRowVersion")) : NaN,
        expectedWorkVersion: form.has("expectedWorkVersion") ? Number(form.get("expectedWorkVersion")) : null,
        edit: partAttachmentEdit(request), idempotencyKey: request.headers.get("idempotency-key") ?? "", file
      });
      return Response.json({ data }, { headers: { "cache-control": "private, no-store" } });
    } catch (error) {
      if (error instanceof PartPreviewImageValidationError) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", error.message, 422);
      throw error;
    }
  });
}
