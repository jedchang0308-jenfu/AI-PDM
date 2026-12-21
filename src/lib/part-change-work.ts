import type { ReadPrincipalRouteCapability } from "@/lib/pdm-principal-dev087-route";
import crypto from "node:crypto";
import { splitPartWorkPayload, validatePartAttachmentAdditions, validatePartAttachmentRestorations } from "@/lib/part-work-attachment-changes";
import { validatePartRelationBasis } from "@/lib/part-work-relation-changes";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import { runDev087IdempotentCommand, dev087RequestHash, replayDev087TerminalReceipt } from "@/lib/pdm-canonical-command";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { runPrincipalDev087Command } from "@/lib/pdm-principal-dev087-command";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { assertCanonicalWorkbenchAuthority, issueCanonicalWorkbenchContract, verifyCanonicalWorkbenchCommandContract } from "@/lib/pdm-workbench-authority-control";
import { assertPdmEntityWriteAllowedAsync } from "@/lib/pdm-review-lock";
import { beginDev087Approval, canAccessWorkReviewAssignment, dev087FaultHandling, recordDev087Fault, returnDev087WorkForCorrection, sharedWorkReviewWritesEnabled, type Dev087ReviewDecision } from "@/lib/pdm-work-review";
import { PartChangeWorkAsyncRepository, validatePartChangePayload, type PartChangePayload } from "@/lib/repositories/part-change-work-async-repository";
import { PdmWorkReviewAsyncRepository } from "@/lib/repositories/pdm-work-review-async-repository";
import { legacyReturnTarget } from "@/lib/legacy-review-return";
import { platformReviewer } from "@/lib/platform-reviewer";
import { selectPrincipalReviewerInSnapshot } from "@/lib/repositories/pdm-principal-reviewer-selector";
import { resolvePrincipalReviewResourceGroupsInSnapshot,
  requirePrincipalReviewResourceCapabilitiesInSnapshot, sharedWorkReviewAssignment } from "@/lib/pdm-principal-review-resource";
import { assertReviewPackagePrimaryRoot, buildReviewPackage, reviewDecisionBasisHash, reviewPackageV2WriteEnabled, verifyReviewPackageIntegrity } from "@/lib/pdm-review-package";
import type { ReviewPackageEnvelope } from "@/lib/pdm-review-package-contract";
import { parseReviewPackageSnapshot } from "@/lib/pdm-review-package-contract";

export type PartChangeActor = {
  id: string; companyId: string; canEditNonOwned: boolean;
  permissions: { create: boolean; update: boolean; submit: boolean; cancel: boolean; decide: boolean };
};
import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import type { PartWorkEdit, WorkbenchEditProof } from "@/lib/workbench-edit-contract";

type CommandContext = { proof?: WorkbenchEditProof | null; idempotencyKey: string; contractToken: string; expectedRowVersion: number; correlationId?: string };

function correlation(value?: string) { return value?.trim() || crypto.randomUUID(); }
function assertAllowed(allowed: boolean) { if (!allowed) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403); }
function assertEditor(actor: PartChangeActor, ownerId: string) {
  if (actor.id !== ownerId && !actor.canEditNonOwned) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
}

import { allowsPartWorkHandoff } from "@/lib/pdm-edit-scope-policy";

export class PartChangeWorkService {
  constructor(private readonly client: AsyncDatabaseClient = getAsyncDatabaseClient()) {}

  private async requirePrincipalCapability(verified: VerifiedPrincipalRequest,
    permissionCode: string, client: AsyncDatabaseClient = this.client,
    routeCapability?: ReadPrincipalRouteCapability) {
    if (client.kind !== "postgres" || client.transactionScope !== "postgres") {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
    }
    const capability = routeCapability
      ? routeCapability(client, verified, permissionCode, "part")
      : (await evaluatePrincipalWorkspacePermissionsInSnapshot(client,
        verified, [{ permissionKind: "action", permissionCode, resourceGroup: "part" }]))[0];
    if (!capability?.allowed) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
    }
    return { companyId: verified.profile.companyId, actorId: verified.profile.pdmUserId, canEditNonOwned: allowsPartWorkHandoff(capability) };
  }

  private async verify(actor: PartChangeActor, token: string) {
    return verifyCanonicalWorkbenchCommandContract(this.client, { companyId: actor.companyId, actorId: actor.id, token });
  }

  /** Runs inside the authenticated attachment command and its receipt transaction. */
  async changeReleasedPartAttachment(verified: VerifiedPrincipalRequest, kind: "delete" | "restore", partNumber: string, attachmentId: string, reason: string, edit: PartWorkEdit | null = null) {
    const work = await this.preparePartWorkForEdit(verified, partNumber, attachmentId, edit);
    if (!work) return null;
    return new PartChangeWorkAsyncRepository(this.client).stageAttachmentChange(this.client, { ...work, attachmentId, reason, kind });
  }

  async preparePartWorkForEdit(verified: VerifiedPrincipalRequest, partNumber: string, attachmentId?: string, edit: PartWorkEdit | null = null) {
    const companyId = verified.profile.companyId;
    const part = await this.client.queryOne<{ id: string; record_status: string }>(
      "SELECT id, record_status FROM part_numbers WHERE company_id = :companyId AND part_number = :partNumber FOR UPDATE",
      { companyId, partNumber: partNumber.trim() });
    if (!part) throw new Error("MASTER_ATTACHMENT_ENTITY_NOT_FOUND");
    // Unreleased parts use their direct-write workflow under any active work lock.
    if (!["Released", "Active"].includes(part.record_status)) {
      const work = await this.client.queryOne<{ id: string }>(
        "SELECT id FROM part_change_works WHERE company_id = :companyId AND part_id = :partId FOR UPDATE", { companyId, partId: part.id });
      if (work || edit) await this.checkPartEditor(verified, work?.id, edit);
      return null;
    }
    const { actorId, canEditNonOwned } = await this.requirePrincipalCapability(verified, "numbering.workspace.update");
    await assertCanonicalWorkbenchAuthority(this.client);
    await assertPdmEntityWriteAllowedAsync(this.client, { companyId, targetIds: attachmentId ? [part.id, attachmentId] : [part.id],
      targetRefs: attachmentId ? [{ type: "part_number", id: part.id }, { type: "attachment", id: attachmentId }] : [{ type: "part_number", id: part.id }] });
    const repo = new PartChangeWorkAsyncRepository(this.client);
    const existing = await this.client.queryOne<{ id: string }>(
      "SELECT id FROM part_change_works WHERE company_id = :companyId AND part_id = :partId", { companyId, partId: part.id });
    let workId = existing?.id;
    if (edit && edit.workId !== workId) throw new CanonicalWorkbenchError("WORKBENCH_EDIT_LOCK_REQUIRED", "料號工作已變更，請重新開啟。", 409);
    if (!workId) {
      await this.requirePrincipalCapability(verified, "numbering.workspace.create");
      const formal = await this.client.queryOne<{ row_version: number }>(
        "SELECT row_version FROM canonical_workbench_states WHERE company_id = :companyId AND canonical_entity_id = :partId AND data_layer = 'part_formal'",
        { companyId, partId: part.id });
      if (!formal) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "找不到料號正式版，請重新載入", 409);
      const created = await repo.create(this.client, { companyId, partId: part.id, ownerUserId: actorId, expectedFormalRowVersion: Number(formal.row_version) });
      workId = created.workId;
    }
    const editable = await this.client.queryOne<{ owner_user_id: string; handling: string }>(
      `SELECT work.owner_user_id, state.handling FROM part_change_works work JOIN canonical_workbench_states state
         ON state.work_id = work.id AND state.company_id = work.company_id
       WHERE work.id = :workId AND work.part_id = :partId AND work.company_id = :companyId FOR UPDATE OF work, state`,
      { workId, partId: part.id, companyId });
    if (!editable || (editable.owner_user_id !== actorId && !canEditNonOwned)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "沒有修改此料號工作的權限", 403);
    if (editable.handling !== "owner") throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "目前資料不可編輯", 409);
    await this.checkPartEditor(verified, workId, edit);
    return { workId, actorId, companyId, canEditNonOwned };
  }

  private async checkPartEditor(verified: VerifiedPrincipalRequest, workId: string | undefined, edit: PartWorkEdit | null) {
    if (!workId || (edit && edit.workId !== workId)) throw new CanonicalWorkbenchError("WORKBENCH_EDIT_LOCK_REQUIRED", "料號工作已變更，請重新開啟。", 409);
    const scope = { kind: "part" as const, companyId: verified.profile.companyId, workId };
    const lease = new WorkbenchEditLease(this.client);
    if (edit) {
      await lease.assert(scope, verified, edit.proof);
    } else {
      // A standalone action can use an idle work. The work and
      // lease rows remain locked through the surrounding command transaction.
      const proof = await lease.forTerminalCommand(scope, verified, null, true);
      await lease.release(scope, verified, proof);
    }
  }

  async read(workId: string, actor: PartChangeActor) {
    const repository = new PartChangeWorkAsyncRepository(this.client);
    const work = await repository.readWork(this.client, actor.companyId, workId);
    if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "修改資料不存在", 404);
    assertEditor(actor, work.owner_user_id);
    const { fields: payload, removals: attachmentRemovals, restorations: attachmentRestorations } = splitPartWorkPayload(work.proposed_payload);
    const [identity, attachments, formalAttributes] = await Promise.all([
      this.client.queryOne(`SELECT part_number AS code, part_name AS name FROM part_numbers WHERE id = :partId AND company_id = :companyId`, { partId: work.part_id, companyId: actor.companyId }),
      this.client.query(`SELECT asset.id, asset.file_name, asset.display_name, asset.document_category, asset.mime_type, asset.file_size
        FROM file_assets asset WHERE asset.linked_entity_type = 'part_number' AND asset.linked_entity_id = :partId AND asset.deleted_at IS NULL
        ORDER BY asset.created_at DESC, asset.id DESC`, { partId: work.part_id }),
      this.client.query<{ key: string; label: string; value: string | null; applicabilityState: string }>(
        `SELECT definition.stable_key AS key, definition.display_label AS label, value.value_text AS value,
                value.applicability_state AS "applicabilityState"
         FROM pdm_part_attribute_values value
         JOIN pdm_attribute_definitions definition
           ON definition.id = value.attribute_definition_id AND definition.company_id = value.company_id
         WHERE value.company_id = :companyId AND value.part_number_id = :partId
         ORDER BY definition.display_label, definition.stable_key`,
        { partId: work.part_id, companyId: actor.companyId }
      )
    ]);
    return { data: { entityType: "part" as const, entityId: work.part_id, workId: work.id, rowVersion: Number(work.row_version), payload, attachmentRemovals, attachmentRestorations, lifecycleIntent: work.lifecycle_intent ?? "edit", identity, attachments, formalAttributes, readonly: false }, meta: { contractToken: await issueCanonicalWorkbenchContract(this.client, { companyId: actor.companyId, actorId: actor.id }), correlationId: crypto.randomUUID() } };
  }

  async readPrincipal(workId: string, verified: VerifiedPrincipalRequest) {
    const { companyId, actorId } = await this.requirePrincipalCapability(verified,
      "numbering.workspace.view");
    const [update] = await evaluatePrincipalWorkspacePermissionsInSnapshot(this.client,
      verified, [{ permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "part" }]);
    const result = await this.read(workId, {
      id: actorId, companyId, canEditNonOwned: allowsPartWorkHandoff(update),
      permissions: { create: false, update: false, submit: false,
        cancel: false, decide: false }
    });
    return { ...result, data: { ...result.data, readonly: !update?.allowed } };
  }

  async create(partId: string, actor: PartChangeActor, context: CommandContext, initialPayload?: unknown) {
    assertAllowed(actor.permissions.create);
    await this.verify(actor, context.contractToken);
    const validatedInitialPayload = initialPayload === undefined ? undefined : validatePartChangePayload(initialPayload);
    const repository = new PartChangeWorkAsyncRepository(this.client);
    const request = validatedInitialPayload ? { partId, expectedRowVersion: context.expectedRowVersion, initialPayload: validatedInitialPayload } : { partId, expectedRowVersion: context.expectedRowVersion };
    return runDev087IdempotentCommand(this.client, {
      companyId: actor.companyId, actorId: actor.id, command: "part.create", idempotencyKey: context.idempotencyKey,
      request, effectKey: `part-work:${partId}`, correlationId: correlation(context.correlationId)
    }, (tx) => repository.create(tx, { companyId: actor.companyId, partId, ownerUserId: actor.id, expectedFormalRowVersion: context.expectedRowVersion, initialPayload: validatedInitialPayload }));
  }

  async createPrincipal(partId: string, verified: VerifiedPrincipalRequest,
    context: CommandContext, initialPayload?: unknown) {
    const { companyId, actorId } = await this.requirePrincipalCapability(verified,
      "numbering.workspace.create");
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId, actorId, token: context.contractToken });
    const validated = initialPayload === undefined ? undefined
      : validatePartChangePayload(initialPayload);
    return runPrincipalDev087Command(this.client, verified, {
      command: "part.create", idempotencyKey: context.idempotencyKey,
      request: { partId, expectedRowVersion: context.expectedRowVersion,
        ...(validated ? { initialPayload: validated } : {}) },
      effectKey: `part-work:${partId}`, correlationId: correlation(context.correlationId)
    }, (tx) => new PartChangeWorkAsyncRepository(tx).create(tx, {
      companyId, partId, ownerUserId: actorId,
      expectedFormalRowVersion: context.expectedRowVersion,
      initialPayload: validated
    }));
  }

  async update(workId: string, payload: unknown, actor: PartChangeActor, context: CommandContext) {
    assertAllowed(actor.permissions.update);
    await this.verify(actor, context.contractToken);
    const repository = new PartChangeWorkAsyncRepository(this.client);
    const work = await repository.readWork(this.client, actor.companyId, workId);
    if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "修改資料不存在", 404);
    assertEditor(actor, work.owner_user_id);
    const validated = validatePartChangePayload(payload);
    return runDev087IdempotentCommand(this.client, {
      companyId: actor.companyId, actorId: actor.id, command: "part.update", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion, payload: validated }, effectKey: `part-work:${workId}:update`, correlationId: correlation(context.correlationId)
    }, (tx) => repository.update(tx, { companyId: actor.companyId, workId, expectedRowVersion: context.expectedRowVersion, payload: validated }));
  }

  async updatePrincipal(workId: string, payload: unknown,
    verified: VerifiedPrincipalRequest, context: CommandContext) {
    const { companyId, actorId, canEditNonOwned } = await this.requirePrincipalCapability(verified,
      "numbering.workspace.update");
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId, actorId, token: context.contractToken });
    const command = payload && typeof payload === "object" && !Array.isArray(payload)
      ? payload as Record<string, unknown> : {};
    const { lifecycleIntent, ...attributes } = command;
    if (lifecycleIntent !== undefined && lifecycleIntent !== "edit" && lifecycleIntent !== "first_release") {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "發行意圖格式無效", 422);
    }
    const validated = validatePartChangePayload(attributes);
    return runPrincipalDev087Command(this.client, verified, {
      command: "part.update", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion, payload: validated,
        ...(lifecycleIntent === undefined ? {} : { lifecycleIntent }) },
      effectKey: `part-work:${workId}:update`, correlationId: correlation(context.correlationId)
    }, async (tx) => {
      const repository = new PartChangeWorkAsyncRepository(tx);
      const locked = await repository.readWork(tx, companyId, workId, true);
      if (!locked) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "修改資料不存在", 404);
      if (locked.owner_user_id !== actorId && !canEditNonOwned) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
      }
      await new WorkbenchEditLease(tx).assert({ companyId, kind: "part", workId }, verified, context.proof);
      return repository.update(tx, { companyId, workId,
        expectedRowVersion: context.expectedRowVersion, payload: validated, lifecycleIntent });
    });
  }

  async submit(workId: string, actor: PartChangeActor, context: CommandContext) {
    assertAllowed(actor.permissions.submit);
    await this.verify(actor, context.contractToken);
    const workRepository = new PartChangeWorkAsyncRepository(this.client);
    const work = await workRepository.readWork(this.client, actor.companyId, workId);
    if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "修改資料不存在", 404);
    assertEditor(actor, work.owner_user_id);
    return runDev087IdempotentCommand(this.client, {
      companyId: actor.companyId, actorId: actor.id, command: "part.submit", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion }, effectKey: `part-work:${workId}:review`, correlationId: correlation(context.correlationId)
    }, (tx) => this.applySubmission(tx, workId, actor.companyId,
      context.expectedRowVersion, false));
  }

  /** The HTTP caller must have verified the v2 session in this serializable write snapshot. */
  async submitPrincipal(workId: string, verified: VerifiedPrincipalRequest, context: CommandContext,
    capability?: ReadPrincipalRouteCapability) {
    const { companyId, actorId, canEditNonOwned } = await this.requirePrincipalCapability(verified,
      "numbering.candidate.review.submit", this.client, capability);
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId, actorId, token: context.contractToken });
    return runPrincipalDev087Command(this.client, verified, {
      command: "part.submit", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion },
      effectKey: `part-work:${workId}:review`, correlationId: correlation(context.correlationId)
    }, (tx) => this.applySubmission(tx, workId, companyId,
      context.expectedRowVersion, true, { verified, canEditNonOwned, proof: context.proof }));
  }

  private async applySubmission(tx: AsyncDatabaseClient, workId: string,
    companyId: string, expectedRowVersion: number, principalOnly: boolean,
    editor?: { verified: VerifiedPrincipalRequest; canEditNonOwned: boolean; proof?: WorkbenchEditProof | null }) {
    const principalOwnerId = editor?.verified.profile.pdmUserId;
    const locked = await new PartChangeWorkAsyncRepository(tx)
      .readWork(tx, companyId, workId, true);
    if (!locked || Number(locked.row_version) !== expectedRowVersion) {
      throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "重新讀取目前資料", 409);
    }
    if (principalOnly && locked.owner_user_id !== principalOwnerId && !editor?.canEditNonOwned) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
    }
    const scope = { companyId, kind: "part" as const, workId };
    const lease = new WorkbenchEditLease(tx);
    if (editor) await lease.assert(scope, editor.verified, editor.proof);
    const lifecycle = principalOnly
      ? await new PartChangeWorkAsyncRepository(tx).readLifecycleBasis(tx, companyId, locked, "submit")
      : undefined;
    const reviewRepository = new PdmWorkReviewAsyncRepository(tx);
    const snapshotPayload = typeof locked.proposed_payload === "string"
      ? JSON.parse(locked.proposed_payload) as PartChangePayload : locked.proposed_payload;
    const { restorations, additions, previewChange, relationChange } = splitPartWorkPayload(snapshotPayload);
    if (relationChange) await validatePartRelationBasis(tx, companyId, locked.part_id, relationChange);
    await validatePartAttachmentRestorations(tx, companyId, locked.part_id, locked.id, restorations);
    await validatePartAttachmentAdditions(tx, companyId, locked.part_id, locked.id, additions, previewChange);
    const workRowVersion = principalOnly ? Number(locked.row_version) : undefined;
    const snapshotHash = reviewDecisionBasisHash({ payload: snapshotPayload, lifecycle, workRowVersion });
    const packagePayload = principalOnly || reviewPackageV2WriteEnabled()
      ? await buildReviewPackage(tx, {
        companyId, requestKind: "part_change", entityType: "part",
        canonicalEntityId: locked.part_id, workId, branchId: null,
        decisionBasis: { hash: snapshotHash, payload: snapshotPayload, ...(lifecycle ? { lifecycle } : {}),
          ...(workRowVersion === undefined ? {} : { workRowVersion }) }
      })
      : snapshotPayload;
    const assignment = principalOnly && sharedWorkReviewWritesEnabled()
      ? await sharedWorkReviewAssignment(tx, {
        companyId, requestKind: "part_change", entityType: "part",
        entityId: locked.part_id, workId, envelope: packagePayload as ReviewPackageEnvelope
      }, principalOwnerId!)
      : { reviewerUserId: principalOnly
        ? await selectPrincipalReviewerInSnapshot(tx, {
          fallback: platformReviewer(editor?.verified),
          companyId, ownerUserId: locked.owner_user_id, resourceGroup: "part",
          resourceGroups: await resolvePrincipalReviewResourceGroupsInSnapshot(tx, {
            companyId, requestKind: "part_change", entityType: "part",
            entityId: locked.part_id, workId,
            envelope: packagePayload as ReviewPackageEnvelope
          }),
          ...(lifecycle?.intent === "first_release" ? { requirePublish: true } : {})
        })
        : await reviewRepository.selectReviewer(tx, { companyId, ownerUserId: locked.owner_user_id }) };
    const request = await reviewRepository.create(tx, {
      companyId, requestKind: "part_change", entityType: "part",
      canonicalEntityId: locked.part_id, workId, ...assignment,
      snapshotPayload: packagePayload,
      snapshotHash: "packageHash" in packagePayload ? packagePayload.packageHash : snapshotHash
    });
    const claimed = await tx.queryOne<{ id: string }>(`UPDATE canonical_workbench_states SET handling = 'review_owner', row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
      WHERE company_id = :companyId AND work_id = :workId AND handling = 'owner' RETURNING id`, { companyId, workId });
    if (!claimed) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "此料號工作已送審，請重新載入。", 409);
    if (editor?.proof) await lease.release(scope, editor.verified, editor.proof);
    return { requestId: request.id, reviewCycleId: request.reviewCycleId,
      rowVersion: request.rowVersion };
  }

  async cancel(workId: string, actor: PartChangeActor, context: CommandContext) {
    assertAllowed(actor.permissions.cancel);
    await this.verify(actor, context.contractToken);
    const repository = new PartChangeWorkAsyncRepository(this.client);
    const work = await repository.readWork(this.client, actor.companyId, workId);
    if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "修改資料不存在", 404);
    assertEditor(actor, work.owner_user_id);
    return runDev087IdempotentCommand(this.client, {
      companyId: actor.companyId, actorId: actor.id, command: "part.cancel", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion }, effectKey: `part-work:${workId}:cancel`, correlationId: correlation(context.correlationId)
    }, (tx) => repository.cancel(tx, { companyId: actor.companyId, workId, expectedRowVersion: context.expectedRowVersion }));
  }

  async cancelPrincipal(workId: string, verified: VerifiedPrincipalRequest,
    context: CommandContext & { fromSavedWork?: boolean }) {
    const { companyId, actorId } = await this.requirePrincipalCapability(verified,
      "numbering.workspace.cancel");
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId, actorId, token: context.contractToken });
    return runPrincipalDev087Command(this.client, verified, {
      command: "part.cancel", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion },
      effectKey: `part-work:${workId}:cancel`, correlationId: correlation(context.correlationId)
    }, async (tx) => {
      const repository = new PartChangeWorkAsyncRepository(tx);
      const locked = await repository.readWork(tx, companyId, workId, true);
      if (!locked) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "修改資料不存在", 404);
      if (locked.owner_user_id !== actorId) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
      }
      const scope = { companyId: companyId, kind: "part" as const, workId };
      const lease = new WorkbenchEditLease(tx);
      const proof = await lease.forTerminalCommand(scope, verified, context.proof, context.fromSavedWork);
      const result = await repository.cancel(tx, { companyId: companyId, workId,
        expectedRowVersion: context.expectedRowVersion });
      await lease.release(scope, verified, proof);
      return result;
    });
  }

  async decide(requestId: string, decision: Dev087ReviewDecision, actor: PartChangeActor, context: CommandContext) {
    assertAllowed(actor.permissions.decide);
    await this.verify(actor, context.contractToken);
    const correlationId = correlation(context.correlationId);
    const commandRequest = { requestId, decision, expectedRowVersion: context.expectedRowVersion };
    const replay = await replayDev087TerminalReceipt<{ acknowledged: true }>(this.client, {
      companyId: actor.companyId, actorId: actor.id, command: "review.decision", idempotencyKey: context.idempotencyKey,
      request: commandRequest, correlationId
    });
    if (replay) return replay;
    const reviewRepository = new PdmWorkReviewAsyncRepository(this.client);
    const request = await reviewRepository.get(this.client, { companyId: actor.companyId, requestId });
    if (!request || request.requestKind !== "part_change" || request.reviewerUserId !== actor.id) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "審核項目不存在", 404);
    return runDev087IdempotentCommand(this.client, {
      companyId: actor.companyId, actorId: actor.id, command: "review.decision", idempotencyKey: context.idempotencyKey,
      request: commandRequest, effectKey: `review:${request.reviewCycleId}`, correlationId, terminalReview: true
    }, (tx) => this.applyDecision(tx, requestId, decision, actor.companyId,
      actor.id, context.expectedRowVersion));
  }

  /** The HTTP caller must have verified the v2 session and capability in this transaction. */
  async decidePrincipal(requestId: string, decision: Dev087ReviewDecision,
    verified: VerifiedPrincipalRequest, context: CommandContext) {
    const { companyId, actorId } = await this.requirePrincipalCapability(verified,
      "approval.request.decide");
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId, actorId, token: context.contractToken });
    return runPrincipalDev087Command(this.client, verified, {
      command: "review.decision", idempotencyKey: context.idempotencyKey,
      request: { requestId, decision, expectedRowVersion: context.expectedRowVersion },
      effectKey: `review:${requestId}`, correlationId: correlation(context.correlationId)
    }, (tx) => this.applyDecision(tx, requestId, decision, companyId,
      actorId, context.expectedRowVersion, true, verified));
  }

  private async applyDecision(tx: AsyncDatabaseClient, requestId: string,
    decision: Dev087ReviewDecision, companyId: string, actorId: string,
    expectedRowVersion: number, principalOnly = false, verified?: VerifiedPrincipalRequest) {
    const reviewRepository = new PdmWorkReviewAsyncRepository(tx);
    const locked = await reviewRepository.get(tx, { companyId, requestId }, true);
    if (!locked || locked.requestKind !== "part_change" ||
        !(principalOnly ? canAccessWorkReviewAssignment(locked, actorId, verified) : locked.reviewerUserId === actorId) ||
        locked.requestStatus !== "pending" ||
        locked.rowVersion !== expectedRowVersion) {
      throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_REQUEST_STALE", "重新開啟目前審核項目", 409);
    }
    const parsedPackage = parseReviewPackageSnapshot(locked.snapshotPayload);
    if (parsedPackage.kind === "invalid" || parsedPackage.kind === "v3") throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "此審核包無法由單一料號決策處理", 409);
    if (principalOnly && parsedPackage.kind !== "v2") {
      if (parsedPackage.kind === "legacy" && decision === "return_for_correction" && verified) {
        await legacyReturnTarget(tx, verified, locked, true);
        return returnDev087WorkForCorrection(tx, locked, actorId);
      }
      throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "審核包格式無效", 409);
    }
    const verifiedPackage = parsedPackage.kind === "v2" ? verifyReviewPackageIntegrity(locked.snapshotPayload, locked.snapshotHash) : null;
    if (principalOnly && verifiedPackage) {
      await requirePrincipalReviewResourceCapabilitiesInSnapshot(tx, verified!, {
        companyId, requestKind: "part_change", entityType: "part",
        entityId: locked.canonicalEntityId, workId: locked.workId,
        envelope: verifiedPackage
      }, { strictSnapshot: decision !== "return_for_correction", shared: locked.reviewerUserId === null });
    }
    if (decision === "return_for_correction") return returnDev087WorkForCorrection(tx, locked, actorId);
    if (!locked.workId) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "資料已改變，請退回修改後重新送審", 409);
    const workRepository = new PartChangeWorkAsyncRepository(tx);
    const work = await workRepository.readWork(tx, companyId, locked.workId, true);
    const lifecycle = verifiedPackage?.decisionBasis.version === 2 ? verifiedPackage.decisionBasis.lifecycle : undefined;
    const frozenWorkRowVersion = verifiedPackage?.decisionBasis.workRowVersion;
    if (lifecycle && frozenWorkRowVersion === undefined) {
      throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "審核包缺少工作版本，請退回修改後重新送審", 409);
    }
    if (frozenWorkRowVersion !== undefined && (!work || Number(work.row_version) !== frozenWorkRowVersion)) {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "工作版本已改變，請退回修改後重新送審", 409);
    }
    const expectedHash = verifiedPackage?.decisionBasis.hash ?? locked.snapshotHash;
    if (!work || reviewDecisionBasisHash({ payload: typeof work.proposed_payload === "string" ? JSON.parse(work.proposed_payload) : work.proposed_payload,
      lifecycle, workRowVersion: frozenWorkRowVersion }) !== expectedHash) {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "資料已改變，請退回修改後重新送審", 409);
    }
    if (work.lifecycle_intent === "first_release" && !lifecycle) {
      throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "發行意圖未納入審核快照", 409);
    }
    if (principalOnly) {
      if (lifecycle?.intent === "first_release") await this.requirePrincipalCapability(verified!, "numbering.publish", tx);
    }
    if (verifiedPackage) await assertReviewPackagePrimaryRoot(tx, verifiedPackage,
      { companyId, entityType: "part", entityId: work.part_id });
    await beginDev087Approval(tx, locked);
    const faultHandling = dev087FaultHandling();
    if (faultHandling) return recordDev087Fault(tx, locked, faultHandling, actorId);
    const formalized = await workRepository.formalize(tx, { companyId, work,
      reviewCycleId: locked.reviewCycleId, lifecycle, expectedWorkRowVersion: frozenWorkRowVersion,
      ...(verified && verifiedPackage ? { approval: { requestId: locked.id,
        packageHash: verifiedPackage.packageHash, reviewerPrincipalId: verified.session.principalId,
        reviewerProfileId: actorId } } : {}) });
    await reviewRepository.recordTerminalReceipt(tx, locked, { actorId, decision });
    await tx.execute(`DELETE FROM pdm_work_review_requests WHERE id = :id AND company_id = :companyId`, locked);
    return { acknowledged: true, ...formalized };
  }
}
