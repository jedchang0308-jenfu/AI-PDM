import { withNumberingCreateNavigation } from "@/lib/numbering-create-navigation";
import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { checkDraftNumberingDelete, draftNumberingDeleteFingerprint, type DraftNumberingDeleteActor, type DraftNumberingMemberTarget } from "@/lib/draft-numbering-delete-policy";
import { lockPdmEntityScopeAsync } from "@/lib/pdm-review-lock";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { rootCodeToV3Ordinal } from "@/lib/numbering-identity";
import { AsyncTransferPackageRepository, type TransferPackageActor } from "@/lib/repositories/transfer-package-async-repository";
import {
  createFallbackCommandMetadata,
  createPdmCommand,
  type PdmCommandMetadata
} from "@/lib/platform-command";
import { allowsStagingPartObsoleteRequest } from "@/lib/part-obsolete-scope";
import { executePdmCommandWithOutbox } from "@/lib/platform-command-service";
import { AsyncNumberingRepository } from "@/lib/repositories/numbering-async-repository";
import type { NumberingRootBundleRecord } from "@/lib/repositories/numbering-async-repository";
import type {
  DuplicateCheckInput,
  DuplicateCheckResult,
  AddDrawingAndPartToRootInput,
  AddDrawingAndPartToRootResult,
  AddDrawingNumberInput,
  AddDrawingNumberToRootResult,
  AddPartNumberInput,
  AddPartNumberToRootResult,
  ApplyNumberingRuleTemplateInput,
  CreateNumberingApprovalBatchInput,
  CreateNumberingRecordInput,
  CreateNumberingExportJobInput,
  DecideNumberingApprovalBatchInput,
  DecideNumberingApprovalInput,
  DrawingModuleListInput,
  DrawingModuleListRecord,
  GenerateMonthlyNumberingAuditReportInput,
  ListNumberingApprovalBatchesInput,
  ListNumberingExportJobsInput,
  ListMonthlyNumberingAuditReportsInput,
  ListNumberingNotificationsInput,
  ListNumberingTasksInput,
  MarkOverdueDraftNumberingInput,
  MarkOverdueDraftNumberingResult,
  MonthlyAuditReportRecord,
  NumberingApprovalBatchRecord,
  NumberingApprovalRecord,
  NumberingApprovalReviewBatchRecord,
  NumberingAdminApprovalRuleRecord,
  NumberingAdminMatrixRecord,
  NumberingAdminPermissionRecord,
  NumberingAdminRoleRecord,
  NumberingAdminRoleScopeRecord,
  NumberingApprovalDelegationRecord,
  NumberingExportJobRecord,
  NumberingNotificationRecord,
  NumberingGateEvaluation,
  NumberingRolePriorityVersionRecord,
  NumberingRootDetailRecord,
  NumberingSearchInput,
  NumberingSearchResultRecord,
  NumberingTaskRecord,
  NumberingUserRoleAssignmentRecord,
  DrawingNumberRecord,
  ApprovalRuleEvaluation,
  EvaluateApprovalRuleInput,
  EvaluateNumberingGateInput,
  LinkPartNumberToDrawingInput,
  MaintainDrawingPartRelationInput,
  MaintainDrawingPartRelationResult,
  ObsoleteDraftNumberingRecordInput,
  PartModuleDetailRecord,
  PartModuleListInput,
  PartModuleListRecord,
  RevokeNumberingApprovalDelegationInput,
  RevokeNumberingUserRoleAssignmentInput,
  SaveNumberingRolePriorityInput,
  UpsertNumberingAdminRoleInput,
  UpsertNumberingApprovalDelegationInput,
  UpsertNumberingApprovalRuleInput,
  UpsertNumberingRolePermissionInput,
  UpsertNumberingRoleScopeInput,
  UpsertNumberingUserRoleAssignmentInput,
  PartNumberRecord,
  PartRootRecord,
  RequestMainDrawingRestoreApprovalInput,
  RequestNumberingApprovalInput,
  RequestNumberingObsoleteApprovalInput,
  RequestRootObsoleteApprovalInput,
  RootObsoleteApprovalResult,
  RootObsoleteImpactResult,
  RequestSameDrawingVariantApprovalInput,
  NumberingObsoleteApprovalResult,
  ResubmitRejectedNumberingApprovalBatchItemsInput,
  UpsertPartVariantAttributesInput,
  UpdateDraftNumberingRecordInput,
  UpdateNumberingNotificationStateInput,
  UpdateNumberingTaskStatusInput
} from "@/lib/repositories/numbering-repository";

export type { NumberingRootBundleRecord } from "@/lib/repositories/numbering-async-repository";

export async function createNumberingRecordAsync(input: CreateNumberingRecordInput & { drawingOnly?: boolean }, metadata?: PdmCommandMetadata): Promise<{
  root: PartRootRecord;
  partNumber: PartNumberRecord | null;
  drawingNumber: DrawingNumberRecord | null;
  drawingWork?: { drawingId: string; workId: string };
  partRowKey?: string;
}> {
  const companyId = input.companyId?.trim();
  if (!companyId) throw new Error("PDM_COMPANY_ID_REQUIRED");
  const client = getAsyncDatabaseClient();
  const commandMetadata = metadata ?? createFallbackCommandMetadata({
    databaseKind: client.kind,
    pdmUserId: input.createdBy,
    organizationId: companyId,
    commandName: "pdm.numbering.create_official_record",
    idempotencyKey: input.idempotencyKey
  });
  if (commandMetadata.actor.organizationId !== companyId) {
    throw new Error("PLATFORM_ACTOR_COMPANY_MISMATCH");
  }
  const command = createPdmCommand({
    commandName: "pdm.numbering.create_official_record",
    idempotencyKey: commandMetadata.idempotencyKey,
    actor: commandMetadata.actor,
    payload: {
      coreName: input.coreName,
      ...(input.drawingOnly ? { drawingOnly: true } : {}),
      itemKind: input.itemKind,
      structureType: input.structureType ?? "unclassified",
      seriesCode: input.seriesCode?.trim() || null,
      drawingPurposeCode: input.drawingPurposeCode ?? null
    }
  });
  const executed = await executePdmCommandWithOutbox({
    client,
    command,
    // Bind the full parsed business input, including fields omitted from the event.
    idempotencyPayload: input,
    principalRequest: commandMetadata.principalRequest,
    principalAuthorization: commandMetadata.principalAuthorization,
    serializable: true,
    execute: async (transactionClient, _decision, verified) => withNumberingCreateNavigation(transactionClient, await new AsyncNumberingRepository(transactionClient, undefined, undefined, undefined, verified).createNumberingRecord(input)),
    event: (result) => ({
      aggregateType: "part_root",
      aggregateId: result.root.id,
      eventType: result.partNumber ? "pdm.numbering.official_record_created.v1" : "pdm.numbering.drawing_root_created.v1",
      payload: {
        rootCode: result.root.rootCode,
        partNumber: result.partNumber?.partNumber ?? null,
        structureType: result.partNumber?.structureType ?? null,
        seriesCode: result.partNumber?.seriesCode ?? null,
        drawingNumber: result.drawingNumber?.drawingNumber ?? null
      }
    })
  });
  return executed.result;
}

export async function updateDraftNumberingRecordAsync(
  input: UpdateDraftNumberingRecordInput
): Promise<NumberingRootBundleRecord | null> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.updateDraftNumberingRecord(input);
}

export async function obsoleteDraftNumberingRecordAsync(
  input: ObsoleteDraftNumberingRecordInput,
  metadata?: PdmCommandMetadata
): Promise<NumberingRootBundleRecord | null> {
  const client = getAsyncDatabaseClient();
  const commandMetadata = metadata ?? createFallbackCommandMetadata({
    databaseKind: client.kind,
    pdmUserId: input.obsoletedBy ?? "system",
    organizationId: input.companyId,
    commandName: "pdm.numbering.obsolete_official_draft_bundle",
    idempotencyKey: input.idempotencyKey
  });
  const command = createPdmCommand({
    commandName: "pdm.numbering.obsolete_official_draft_bundle",
    idempotencyKey: commandMetadata.idempotencyKey,
    actor: commandMetadata.actor,
    payload: { rootCode: input.rootCode, reason: input.reason.trim() }
  });
  const executed = await executePdmCommandWithOutbox({
    client,
    command,
    principalRequest: commandMetadata.principalRequest,
    principalAuthorization: commandMetadata.principalAuthorization,
    serializable: true,
    idempotencyPayload: { rootCode: input.rootCode, reason: input.reason.trim(), companyId: input.companyId ?? null },
    execute: (transactionClient, _decision, verified) => new AsyncNumberingRepository(transactionClient, undefined, undefined, undefined, verified).obsoleteDraftNumberingRecord(input),
    event: (result) => ({
      aggregateType: "part_root",
      aggregateId: result?.root.id ?? input.rootCode,
      eventType: "pdm.numbering.official_draft_obsoleted.v1",
      payload: { rootCode: input.rootCode, reason: input.reason.trim() }
    })
  });
  return executed.result;
}

export async function deleteVerifiedDraftNumberingBundleInClient(client: AsyncDatabaseClient, input: {
  companyId: string;
  rootCode: string;
  fingerprint: string;
  actor: DraftNumberingDeleteActor;
  target?: DraftNumberingMemberTarget;
  verified: VerifiedPrincipalRequest;
  transferActor?: TransferPackageActor;
}) {
  if (client.kind === "postgres" && client.transactionScope !== "postgres") {
    throw new Error("NUMBERING_DRAFT_DELETE_TRANSACTION_REQUIRED");
  }
  if (input.verified.profile.companyId !== input.companyId || input.verified.profile.pdmUserId !== input.actor.userId) {
    throw new Error("NUMBERING_DRAFT_DELETE_ACTOR_MISMATCH");
  }
  const repo = new AsyncNumberingRepository(client, undefined, undefined, undefined, input.verified);
  const proposed = await repo.readDraftNumberingDeleteBasis(input.companyId, input.rootCode, input.target);
  if (!proposed) throw new Error("NUMBERING_DRAFT_DELETE_NOT_FOUND");
  await lockPdmEntityScopeAsync(client, [
    { type: "part_root", id: proposed.root.id, companyId: input.companyId },
    ...proposed.drawings.map(row => ({ type: "drawing_number", id: row.id, companyId: input.companyId })),
    ...proposed.parts.map(row => ({ type: "part_number", id: row.id, companyId: input.companyId }))
  ]);
  const basis = await repo.readDraftNumberingDeleteBasis(input.companyId, input.rootCode, input.target);
  if (!basis || draftNumberingDeleteFingerprint(basis, input.actor) !== input.fingerprint) {
    throw new Error("NUMBERING_DRAFT_DELETE_STALE");
  }
  const blocked = checkDraftNumberingDelete(basis, input.actor);
  if (blocked) throw new Error(blocked);

  if (basis.target) {
    await repo.deleteDraftNumberingMember(basis, input.actor.userId, client);
    return { rootId: basis.root.id, rootCode: basis.root.code, target: basis.target,
      drawingNumbers: basis.drawings.map(drawing => drawing.code), partNumbers: basis.parts.map(part => part.code),
      removedTransferReferences: 0, numberReuse: basis.numberReuse,
      reusable: basis.numberReuse?.[0]?.status === "reusable" };
  }
  if (basis.transfers.length > 0) {
    const actor = input.transferActor;
    if (!actor || actor.userId !== input.actor.userId || actor.companyId !== input.companyId) {
      throw new Error("NUMBERING_DRAFT_DELETE_TRANSFER_PERMISSION_REQUIRED");
    }
    const transfers = new AsyncTransferPackageRepository(client);
    const versions = new Map<string, number>();
    for (const ref of [...basis.transfers].sort((left, right) =>
      left.packageId.localeCompare(right.packageId) || left.id.localeCompare(right.id))) {
      const updated = await transfers.removeScopeItem({ packageId: ref.packageId, itemId: ref.id, actor,
        expectedRowVersion: versions.get(ref.packageId) ?? ref.packageVersion }, client);
      versions.set(ref.packageId, updated.rowVersion);
    }
  }
  const result = await repo.deleteDraftNumberingRecord({
    companyId: input.companyId, rootCode: basis.root.code, deletedBy: input.actor.userId
  }, client);
  return { rootId: result.deletedRoot.id, rootCode: result.rootCode,
    drawingNumbers: result.deletedDrawingNumbers.map(drawing => drawing.drawingNumber),
    partNumbers: result.deletedPartNumbers.map(part => part.partNumber),
    removedTransferReferences: basis.transfers.length,
    numberReuse: basis.numberReuse,
    reusable: rootCodeToV3Ordinal(result.rootCode) !== null };
}

export async function checkNumberingDuplicatesAsync(input: DuplicateCheckInput): Promise<DuplicateCheckResult> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.checkNumberingDuplicates(input);
}

export async function requestNumberingApprovalAsync(input: RequestNumberingApprovalInput): Promise<NumberingApprovalRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.requestNumberingApproval(input);
}

export async function requestNumberingObsoleteApprovalAsync(input: RequestNumberingObsoleteApprovalInput, metadata?: PdmCommandMetadata): Promise<NumberingObsoleteApprovalResult> {
  const client = getAsyncDatabaseClient();
  const commandMetadata = metadata ?? createFallbackCommandMetadata({
    databaseKind: client.kind,
    pdmUserId: input.requestedBy,
    organizationId: input.companyId,
    commandName: "pdm.numbering.request_record_obsolete",
    idempotencyKey: input.idempotencyKey
  });
  const command = createPdmCommand({
    commandName: "pdm.numbering.request_record_obsolete",
    idempotencyKey: commandMetadata.idempotencyKey,
    actor: commandMetadata.actor,
    payload: { entityType: input.entityType, entityId: input.entityId ?? null, entityCode: input.entityCode ?? null }
  });
  const executed = await executePdmCommandWithOutbox({
    client,
    command,
    principalRequest: commandMetadata.principalRequest,
    principalAuthorization: commandMetadata.principalAuthorization,
    serializable: true,
    idempotencyPayload: {
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      entityCode: input.entityCode ?? null,
      reason: input.reason.trim(),
      companyId: input.companyId ?? null
    },
    execute: (transactionClient, decision, verified) => {
      if (verified && (input.entityType !== "part_number" ||
        !allowsStagingPartObsoleteRequest(decision, input.impactFingerprint ?? undefined))) {
        throw new Error("LIFE_OBSOLETE_PERMISSION_DENIED");
      }
      return new AsyncNumberingRepository(transactionClient, undefined, undefined, undefined, verified).requestNumberingObsoleteApproval(input);
    },
    event: (result) => ({
      aggregateType: input.entityType,
      aggregateId: result.entity.entityId,
      eventType: "pdm.numbering.record_obsolete_requested.v1",
      payload: { entityCode: result.entity.entityCode, actionCode: result.entity.actionCode, reason: input.reason.trim() }
    })
  });
  return executed.result;
}

export async function addDrawingNumberToRootAsync(
  input: AddDrawingNumberInput,
  metadata?: PdmCommandMetadata
): Promise<AddDrawingNumberToRootResult> {
  const client = getAsyncDatabaseClient();
  const commandMetadata = metadata ?? createFallbackCommandMetadata({
    databaseKind: client.kind,
    pdmUserId: input.createdBy,
    organizationId: input.companyId,
    commandName: "pdm.numbering.append_drawing",
    idempotencyKey: input.idempotencyKey
  });
  const command = createPdmCommand({
    commandName: "pdm.numbering.append_drawing",
    idempotencyKey: commandMetadata.idempotencyKey,
    actor: commandMetadata.actor,
    payload: {
      rootCode: input.rootCode, purposeCode: input.purposeCode,
      linkPartNumber: input.linkPartNumber?.trim() || null,
      linkRelationType: input.linkRelationType ?? "auto"
    }
  });
  const executed = await executePdmCommandWithOutbox({
    client,
    command,
    // Bind the full parsed business input, including fields omitted from the event.
    idempotencyPayload: input,
    principalRequest: commandMetadata.principalRequest,
    principalAuthorization: commandMetadata.principalAuthorization,
    execute: async (transactionClient, _decision, verified) =>
      withNumberingCreateNavigation(transactionClient, await new AsyncNumberingRepository(transactionClient, undefined, undefined, undefined, verified).addDrawingNumberToRoot({
        ...input,
        idempotencyKey: commandMetadata.idempotencyKey
      })),
    event: (result) => ({
      aggregateType: "part_root",
      aggregateId: result.root.id,
      eventType: "pdm.numbering.drawing_appended.v1",
      payload: {
        rootCode: result.root.rootCode,
        drawingNumber: result.drawingNumber.drawingNumber,
        linkedPartNumber: result.linkedPart?.partNumber ?? null,
        linkType: result.linkType
      }
    })
  });
  return { ...executed.result, reusedFromIdempotency: executed.reusedFromCommandReceipt || executed.result.reusedFromIdempotency };
}

export async function addPartNumberToRootAsync(
  input: AddPartNumberInput,
  metadata?: PdmCommandMetadata
): Promise<AddPartNumberToRootResult> {
  const client = getAsyncDatabaseClient();
  const commandMetadata = metadata ?? createFallbackCommandMetadata({
    databaseKind: client.kind,
    pdmUserId: input.createdBy,
    organizationId: input.companyId,
    commandName: "pdm.numbering.append_part",
    idempotencyKey: input.idempotencyKey
  });
  const command = createPdmCommand({
    commandName: "pdm.numbering.append_part",
    idempotencyKey: commandMetadata.idempotencyKey,
    actor: commandMetadata.actor,
    payload: {
      rootCode: input.rootCode, itemKind: input.itemKind ?? null,
      structureType: input.structureType ?? null, seriesCode: input.seriesCode?.trim() || null,
      linkDrawingNumber: input.linkDrawingNumber?.trim() || null,
      ...(input.sourceDrawingWorkId ? { sourceDrawingWorkId: input.sourceDrawingWorkId, reason: input.reason?.trim() || "" } : {}),
      linkRelationType: input.linkRelationType ?? "auto"
    }
  });
  const executed = await executePdmCommandWithOutbox({
    client,
    command,
    // Bind the full parsed business input, including fields omitted from the event.
    idempotencyPayload: input,
    principalRequest: commandMetadata.principalRequest,
    principalAuthorization: commandMetadata.principalAuthorization,
    execute: async (transactionClient, _decision, verified) =>
      withNumberingCreateNavigation(transactionClient, await new AsyncNumberingRepository(transactionClient, undefined, undefined, undefined, verified).addPartNumberToRoot({
        ...input,
        idempotencyKey: commandMetadata.idempotencyKey
      })),
    event: (result) => ({
      aggregateType: "part_root",
      aggregateId: result.root.id,
      eventType: "pdm.numbering.part_appended.v1",
      payload: {
        rootCode: result.root.rootCode,
        partNumber: result.partNumber.partNumber,
        structureType: result.partNumber.structureType,
        seriesCode: result.partNumber.seriesCode,
        linkedDrawingNumber: result.linkedDrawing?.drawingNumber ?? null,
        linkType: result.linkType
      }
    })
  });
  return { ...executed.result, reusedFromIdempotency: executed.reusedFromCommandReceipt || executed.result.reusedFromIdempotency };
}

export async function addDrawingAndPartToRootAsync(
  input: AddDrawingAndPartToRootInput,
  metadata?: PdmCommandMetadata
): Promise<AddDrawingAndPartToRootResult> {
  const client = getAsyncDatabaseClient();
  const commandMetadata = metadata ?? createFallbackCommandMetadata({
    databaseKind: client.kind,
    pdmUserId: input.createdBy,
    organizationId: input.companyId,
    commandName: "pdm.numbering.append_drawing_part",
    idempotencyKey: input.idempotencyKey
  });
  const command = createPdmCommand({
    commandName: "pdm.numbering.append_drawing_part",
    idempotencyKey: commandMetadata.idempotencyKey,
    actor: commandMetadata.actor,
    payload: {
      rootCode: input.rootCode, purposeCode: input.purposeCode,
      itemKind: input.itemKind ?? null, structureType: input.structureType ?? null,
      seriesCode: input.seriesCode?.trim() || null,
      linkRelationType: input.linkRelationType ?? "auto"
    }
  });
  const executed = await executePdmCommandWithOutbox({
    client,
    command,
    // Bind the full parsed business input, including fields omitted from the event.
    idempotencyPayload: input,
    principalRequest: commandMetadata.principalRequest,
    principalAuthorization: commandMetadata.principalAuthorization,
    execute: async (transactionClient, _decision, verified) =>
      withNumberingCreateNavigation(transactionClient, await new AsyncNumberingRepository(transactionClient, undefined, undefined, undefined, verified).addDrawingAndPartToRoot({
        ...input,
        idempotencyKey: commandMetadata.idempotencyKey
      })),
    event: (result) => ({
      aggregateType: "part_root",
      aggregateId: result.root.id,
      eventType: "pdm.numbering.drawing_part_appended.v1",
      payload: {
        rootCode: result.root.rootCode,
        drawingNumber: result.drawingNumber.drawingNumber,
        partNumber: result.partNumber.partNumber,
        structureType: result.partNumber.structureType,
        seriesCode: result.partNumber.seriesCode,
        linkType: result.linkType
      }
    })
  });
  return { ...executed.result, reusedFromIdempotency: executed.reusedFromCommandReceipt || executed.result.reusedFromIdempotency };
}

export async function getRootObsoleteImpactAsync(input: { companyId?: string; rootCode?: string; rootId?: string }): Promise<RootObsoleteImpactResult> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.getRootObsoleteImpact(input);
}

export async function requestRootObsoleteApprovalAsync(input: RequestRootObsoleteApprovalInput, metadata?: PdmCommandMetadata): Promise<RootObsoleteApprovalResult> {
  const client = getAsyncDatabaseClient();
  const commandMetadata = metadata ?? createFallbackCommandMetadata({
    databaseKind: client.kind,
    pdmUserId: input.requestedBy,
    organizationId: input.companyId,
    commandName: "pdm.numbering.request_root_obsolete",
    idempotencyKey: input.idempotencyKey
  });
  const command = createPdmCommand({
    commandName: "pdm.numbering.request_root_obsolete",
    idempotencyKey: commandMetadata.idempotencyKey,
    actor: commandMetadata.actor,
    payload: { rootCode: input.rootCode ?? null, rootId: input.rootId ?? null }
  });
  const executed = await executePdmCommandWithOutbox({
    client,
    command,
    principalRequest: commandMetadata.principalRequest,
    principalAuthorization: commandMetadata.principalAuthorization,
    serializable: true,
    idempotencyPayload: { rootCode: input.rootCode ?? null, rootId: input.rootId ?? null, reason: input.reason.trim(), companyId: input.companyId ?? null },
    execute: (transactionClient, _decision, verified) => new AsyncNumberingRepository(transactionClient, undefined, undefined, undefined, verified).requestRootObsoleteApproval(input),
    event: (result) => ({
      aggregateType: "part_root",
      aggregateId: result.impact.root.id,
      eventType: "pdm.numbering.root_obsolete_requested.v1",
      payload: {
        rootCode: result.impact.root.rootCode,
        approvalRequestId: result.approvalRequest.id,
        targetCount: result.impact.approvalTargets.length
      }
    })
  });
  return executed.result;
}

export async function requestSameDrawingVariantApprovalAsync(input: RequestSameDrawingVariantApprovalInput): Promise<NumberingApprovalRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.requestSameDrawingVariantApproval(input);
}

export async function requestMainDrawingRestoreApprovalAsync(input: RequestMainDrawingRestoreApprovalInput): Promise<NumberingApprovalRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.requestMainDrawingRestoreApproval(input);
}

export async function decideNumberingApprovalAsync(input: DecideNumberingApprovalInput): Promise<NumberingApprovalRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.decideNumberingApproval(input);
}

export async function getNumberingApprovalBatchAsync(batchId: string, companyId?: string): Promise<NumberingApprovalBatchRecord | null> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.getNumberingApprovalBatch(batchId, companyId);
}

export async function listNumberingApprovalBatchesAsync(
  input: ListNumberingApprovalBatchesInput = {}
): Promise<NumberingApprovalReviewBatchRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listNumberingApprovalBatches(input);
}

export async function createNumberingApprovalBatchAsync(input: CreateNumberingApprovalBatchInput): Promise<NumberingApprovalBatchRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.createNumberingApprovalBatch(input);
}

export async function decideNumberingApprovalBatchAsync(
  input: DecideNumberingApprovalBatchInput
): Promise<{ batch: NumberingApprovalBatchRecord; decisions: NumberingApprovalRecord[] }> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.decideNumberingApprovalBatch(input);
}

export async function resubmitRejectedNumberingApprovalBatchItemsAsync(
  input: ResubmitRejectedNumberingApprovalBatchItemsInput
): Promise<{ batch: NumberingApprovalBatchRecord; requests: NumberingApprovalRecord[] }> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.resubmitRejectedNumberingApprovalBatchItems(input);
}

export async function listNumberingAdminMatrixAsync(): Promise<NumberingAdminMatrixRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listNumberingAdminMatrix();
}

export async function upsertNumberingAdminRoleAsync(input: UpsertNumberingAdminRoleInput): Promise<NumberingAdminRoleRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.upsertNumberingAdminRole(input);
}

export async function upsertNumberingRolePermissionAsync(input: UpsertNumberingRolePermissionInput): Promise<NumberingAdminPermissionRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.upsertNumberingRolePermission(input);
}

export async function upsertNumberingRoleScopeAsync(input: UpsertNumberingRoleScopeInput): Promise<NumberingAdminRoleScopeRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.upsertNumberingRoleScope(input);
}

export async function upsertNumberingUserRoleAssignmentAsync(
  input: UpsertNumberingUserRoleAssignmentInput
): Promise<NumberingUserRoleAssignmentRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.upsertNumberingUserRoleAssignment(input);
}

export async function revokeNumberingUserRoleAssignmentAsync(
  input: RevokeNumberingUserRoleAssignmentInput
): Promise<NumberingUserRoleAssignmentRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.revokeNumberingUserRoleAssignment(input);
}

export async function saveNumberingRolePriorityAsync(input: SaveNumberingRolePriorityInput): Promise<NumberingRolePriorityVersionRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.saveNumberingRolePriority(input);
}

export async function upsertNumberingApprovalDelegationAsync(
  input: UpsertNumberingApprovalDelegationInput
): Promise<NumberingApprovalDelegationRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.upsertNumberingApprovalDelegation(input);
}

export async function revokeNumberingApprovalDelegationAsync(
  input: RevokeNumberingApprovalDelegationInput
): Promise<NumberingApprovalDelegationRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.revokeNumberingApprovalDelegation(input);
}

export async function upsertNumberingApprovalRuleAsync(input: UpsertNumberingApprovalRuleInput): Promise<NumberingAdminApprovalRuleRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.upsertNumberingApprovalRule(input);
}

export async function applyNumberingRuleTemplateAsync(input: ApplyNumberingRuleTemplateInput): Promise<NumberingAdminMatrixRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.applyNumberingRuleTemplate(input);
}

export async function evaluateApprovalRulesAsync(input: EvaluateApprovalRuleInput): Promise<ApprovalRuleEvaluation> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.evaluateApprovalRules(input);
}

export async function evaluateNumberingGateAsync(input: EvaluateNumberingGateInput): Promise<NumberingGateEvaluation> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.evaluateNumberingGate(input);
}

export async function linkPartNumberToDrawingAsync(input: LinkPartNumberToDrawingInput) {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.linkPartNumberToDrawing(input);
}

export async function maintainDrawingPartRelationAsync(input: MaintainDrawingPartRelationInput): Promise<MaintainDrawingPartRelationResult> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.maintainDrawingPartRelation(input);
}

export async function listNumberingTasksAsync(input: ListNumberingTasksInput): Promise<NumberingTaskRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listNumberingTasks(input);
}

export async function updateNumberingTaskStatusAsync(input: UpdateNumberingTaskStatusInput): Promise<NumberingTaskRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.updateNumberingTaskStatus(input);
}

export async function listNumberingNotificationsAsync(input: ListNumberingNotificationsInput): Promise<NumberingNotificationRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listNumberingNotifications(input);
}

export async function updateNumberingNotificationStateAsync(
  input: UpdateNumberingNotificationStateInput
): Promise<NumberingNotificationRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.updateNumberingNotificationState(input);
}

export async function createNumberingExportJobAsync(input: CreateNumberingExportJobInput): Promise<NumberingExportJobRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.createNumberingExportJob(input);
}

export async function getNumberingExportJobAsync(jobId: string, companyId?: string): Promise<NumberingExportJobRecord | null> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.getNumberingExportJob(jobId, companyId);
}

export async function listNumberingExportJobsAsync(input: ListNumberingExportJobsInput = {}): Promise<NumberingExportJobRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listNumberingExportJobs(input);
}

export async function generateMonthlyNumberingAuditReportAsync(
  input: GenerateMonthlyNumberingAuditReportInput
): Promise<MonthlyAuditReportRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.generateMonthlyNumberingAuditReport(input);
}

export async function getMonthlyNumberingAuditReportAsync(reportId: string, companyId?: string): Promise<MonthlyAuditReportRecord | null> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.getMonthlyNumberingAuditReport(reportId, companyId);
}

export async function listMonthlyNumberingAuditReportsAsync(
  input: ListMonthlyNumberingAuditReportsInput = {}
): Promise<MonthlyAuditReportRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listMonthlyNumberingAuditReports(input);
}

export async function markOverdueDraftNumberingRecordsAsync(
  input: MarkOverdueDraftNumberingInput = {}
): Promise<MarkOverdueDraftNumberingResult> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.markOverdueDraftNumberingRecords(input);
}

export async function getNumberingRootDetailAsync(rootCode: string, companyId?: string): Promise<NumberingRootDetailRecord | null> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.getNumberingRootDetail(rootCode, companyId);
}

export async function searchNumberingRecordsAsync(input: NumberingSearchInput = {}): Promise<NumberingSearchResultRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.searchNumberingRecords(input);
}

export async function listProductSeriesOptionsAsync(companyId?: string): Promise<string[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listProductSeriesOptions(companyId);
}

export async function listSeriesCodeOptionsAsync(companyId?: string): Promise<string[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listSeriesCodeOptions(companyId);
}

export async function listDrawingModuleRecordsAsync(input: DrawingModuleListInput = {}): Promise<DrawingModuleListRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listDrawingModuleRecords(input);
}

export async function listDrawingModuleRecordsByIdsAsync(drawingIds: string[], companyId?: string): Promise<DrawingModuleListRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listDrawingModuleRecordsByIds(drawingIds, companyId);
}

export async function listPartModuleRecordsAsync(input: PartModuleListInput = {}): Promise<PartModuleListRecord[]> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.listPartModuleRecords(input);
}

export async function getPartModuleDetailAsync(partNumber: string, companyId?: string): Promise<PartModuleDetailRecord | null> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.getPartModuleDetail(partNumber, companyId);
}

export async function upsertPartVariantAttributesAsync(input: UpsertPartVariantAttributesInput): Promise<PartModuleDetailRecord> {
  const client = getAsyncDatabaseClient();
  const repository = new AsyncNumberingRepository(client);
  return repository.upsertPartVariantAttributes(input);
}
