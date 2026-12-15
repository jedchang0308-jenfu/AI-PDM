import { allowsPartWorkHandoff } from "@/lib/pdm-edit-scope-policy";
import { partAttachmentEdit } from "@/lib/workbench-edit-contract";
import { withPrincipalNumberingCompanyRead } from "@/lib/principal-numbering-read";
import { NextResponse } from "next/server";
import { executeMasterAttachmentUploadAsync, listMasterAttachmentsInCompanyAsync } from "@/lib/master-attachments-async";
import { masterAttachmentCommandFailureResponse } from "@/lib/master-attachment-response";
import { requireNumberingPlatformCommandAsync } from "@/lib/platform-command-context";
import { splitPartWorkPayload } from "@/lib/part-work-attachment-changes";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";

export const runtime = "nodejs";
const noStoreHeaders = { "cache-control": "private, no-store" };

export async function GET(request: Request, { params }: { params: Promise<{ partNumber: string }> }) {
  const { partNumber } = await params;
  const surface = new URL(request.url).searchParams.get("surface");
  const deleted = surface === "deleted_data";
  const permissions = deleted
    ? [{ permissionKind: "action" as const, permissionCode: "numbering.attachments.manage" }]
    : [{ permissionKind: "page" as const, permissionCode: "numbering.search" }];
  const response = await withPrincipalNumberingCompanyRead(request, permissions, async (snapshot, company, verified) => {
    const result = await listMasterAttachmentsInCompanyAsync(snapshot, {
      entityType: "part_number", entityCode: decodeURIComponent(partNumber),
      companyId: company.companyId, deleted
    });
    if (!result) return NextResponse.json({ error: "PART_NUMBER_NOT_FOUND" }, { status: 404, headers: noStoreHeaders });
    if (surface === "work" || deleted) {
      const [view, update] = await evaluatePrincipalWorkspacePermissionsInSnapshot(snapshot, verified, [
        { permissionKind: "action", permissionCode: "numbering.workspace.view", resourceGroup: "part" },
        { permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "part" }
      ]);
      const work = view?.allowed ? await snapshot.queryOne<{ proposed_payload: unknown }>(
        "SELECT proposed_payload FROM part_change_works WHERE company_id = :companyId AND part_id = :partId AND (owner_user_id = :actorId OR :canEditNonOwned)",
        { companyId: company.companyId, partId: result.entity.id, actorId: verified.profile.pdmUserId, canEditNonOwned: allowsPartWorkHandoff(update) }) : null;
      const changes = work && splitPartWorkPayload(work.proposed_payload);
      return NextResponse.json({ ...result, pendingAdditions: changes?.additions.map(({ id, name }) => ({ id, name })) ?? [], ...(deleted
        ? { surface: "deleted_data", pendingRestorationIds: changes?.restorations.map(file => file.id) ?? [] }
        : { pendingRemovalIds: changes?.removals.map(file => file.id) ?? [] }) },
        { headers: noStoreHeaders });
    }
    return NextResponse.json({ ...result, ...(deleted ? { surface: "deleted_data" } : {}) }, { headers: noStoreHeaders });
  });
  return response ?? NextResponse.json({ code: "auth_session_invalid" }, { status: 401, headers: noStoreHeaders });
}

export async function POST(request: Request, { params }: { params: Promise<{ partNumber: string }> }) {
  const access = await requireNumberingPlatformCommandAsync(request,{action:"numbering.attachments.manage"});
  if (access.response) return access.response;
  const {partNumber} = await params;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({error:"MASTER_ATTACHMENT_FILE_REQUIRED"},{status:400,headers:noStoreHeaders});
    }
    const attachment = await executeMasterAttachmentUploadAsync({
      entityType:"part_number",entityCode:decodeURIComponent(partNumber),file,
      documentCategory:String(form.get("document_category") ?? "other"),
      displayName:String(form.get("display_name") ?? ""),description:String(form.get("description") ?? ""),
      revision:String(form.get("revision") ?? "")
    }, access.metadata, partAttachmentEdit(request));
    return NextResponse.json({attachment},{status:201,headers:noStoreHeaders});
  } catch (error) {
    return masterAttachmentCommandFailureResponse(error);
  }
}
