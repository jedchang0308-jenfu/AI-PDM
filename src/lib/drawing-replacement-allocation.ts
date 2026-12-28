import { randomUUID } from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { previewMemberNumbers } from "@/lib/numbering-member-allocation";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { AsyncNumberingRepository } from "@/lib/repositories/numbering-async-repository";
import { PartChangeWorkAsyncRepository, rowPayload } from "@/lib/repositories/part-change-work-async-repository";

async function replacementRoot(tx: AsyncDatabaseClient, companyId: string, drawingId: string, sourcePartId?: string) {
  const root = await tx.queryOne<{ root_code: string; rule_version_id: string; part_number?: string }>(
    `SELECT root.root_code, root.rule_version_id${sourcePartId !== undefined ? ", part.part_number" : ""}
       FROM drawings drawing
       JOIN drawing_numbers number ON number.id=drawing.formal_drawing_number_id
         AND number.company_id=drawing.company_id AND number.part_root_id=drawing.part_root_id
       JOIN part_roots root ON root.company_id=drawing.company_id AND root.id=drawing.part_root_id
       ${sourcePartId !== undefined ? `JOIN drawing_part_links link ON link.drawing_number_id=number.id
         AND link.link_type='primary_manufacturing' AND link.part_number_id=:sourcePartId
       JOIN part_numbers part ON part.id=link.part_number_id AND part.part_root_id=root.id
         AND part.company_id=root.company_id AND part.record_status IN ('Active','Released')` : ""}
      WHERE drawing.company_id=:companyId AND drawing.id=:drawingId
      ${sourcePartId !== undefined && tx.kind === "postgres" ? "FOR UPDATE OF root, link, part" : ""}`,
    { companyId, drawingId, ...(sourcePartId !== undefined && { sourcePartId }) });
  if (!root) throw new CanonicalWorkbenchError("WORKBENCH_RELATION_SCOPE_INVALID", "請核對本圖與原料號的製造關聯及發行狀態。", 409);
  return root;
}

export async function estimateReplacements(tx: AsyncDatabaseClient, companyId: string, drawingId: string, count: number): Promise<string[]> {
  if (count === 0) return [];
  const root = await replacementRoot(tx, companyId, drawingId);
  try {
    return await previewMemberNumbers(tx, { companyId, rootCode: root.root_code, ruleVersionId: root.rule_version_id, kind: "part" }, count);
  } catch (error) {
    if (error instanceof Error && error.message === "PART_SEQUENCE_EXHAUSTED") return [];
    throw error;
  }
}

/** The caller owns the drawing save transaction, edit proofs and one-to-one
 * mapping. The replacement survives removal of that mapping as a standalone Draft. */
export async function allocateReplacement(tx: AsyncDatabaseClient, actor: VerifiedPrincipalRequest, drawingId: string, sourcePartId: string) {
  const { companyId, pdmUserId } = actor.profile;
  const permissions = [
    { permissionKind: "action", permissionCode: "numbering.create" },
    { permissionKind: "action", permissionCode: "numbering.workspace.view", resourceGroup: "part" },
    { permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "part" },
    { permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "drawing" }
  ] as const;
  const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, actor, permissions);
  if (!permissions.every(({ permissionCode }, index) => decisions[index]?.allowed
      && decisions[index].permissionCode === permissionCode && decisions[index].principalId === actor.session.principalId)) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "沒有新增替代料號的權限。", 403);
  }
  if (!sourcePartId?.trim()) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請選擇換號來源。", 422);
  const root = await replacementRoot(tx, companyId, drawingId, sourcePartId);
  const repo = new PartChangeWorkAsyncRepository(tx);
  const source = await repo.readPart(tx, companyId, sourcePartId, true);
  if (!source || !["Released", "Active"].includes(source.record_status)) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "原料號已變更，請重新核對。", 409);
  }
  const sourceFields = rowPayload(source);
  const numbering = new AsyncNumberingRepository(tx, undefined, undefined, undefined, actor);
  const result = await numbering.addPartNumberToRoot({
    companyId, rootCode: root.root_code, createdBy: pdmUserId, recordStatus: "Draft", linkRelationType: "none",
    sourceEntrypoint: "drawing_revision_replacement", reason: `圖面進版換號，原料號 ${root.part_number}`
  });
  const partId = result.partNumber.id;
  if (result.reusedFromIdempotency || partId === sourcePartId || result.partNumber.recordStatus !== "Draft") {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "替代料號未完成配號，請重新核對。", 409);
  }
  // The ordinary append flow initializes defaults from the root. Replace them
  // with the formal source, including nulls, before the transaction commits.
  await tx.execute(
    `UPDATE part_numbers SET part_name=:partName, item_kind=:itemKind, custom_specification=:customSpecification,
       is_universal=:isUniversal,
       structure_type=(SELECT structure_type FROM part_numbers WHERE company_id=:companyId AND id=:sourcePartId),
       series_code=(SELECT series_code FROM part_numbers WHERE company_id=:companyId AND id=:sourcePartId)
     WHERE company_id=:companyId AND id=:partId AND record_status='Draft'`,
    { companyId, partId, sourcePartId, ...sourceFields, isUniversal: sourceFields.isUniversal ? 1 : 0 });
  await tx.execute(
    `INSERT INTO part_variant_attributes (id, part_number_id, material_code, material_label, color_code, color_label,
       surface_treatment, variant_note, updated_by)
     VALUES (:id, :partId, :materialCode, :materialLabel, :colorCode, :colorLabel, :surfaceTreatment, :variantNote, :updatedBy)`,
    { id: randomUUID(), partId, updatedBy: pdmUserId, ...sourceFields });
  return { partId, number: result.partNumber.partNumber, sourceFields };
}
