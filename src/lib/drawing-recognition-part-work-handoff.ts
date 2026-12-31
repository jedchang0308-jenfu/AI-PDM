import "server-only";

import { saveRecognitionCustomFields } from "@/lib/drawing-recognition-custom-fields";
import type { DrawingRecognitionDecisionInput } from "@/lib/drawing-recognition-contract";
import { requireRecognitionSessionEditor } from "@/lib/drawing-recognition-batch";
import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import crypto from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import { DrawingRecognitionAsyncRepository } from "@/lib/repositories/drawing-recognition-async-repository";
import { PartChangeWorkAsyncRepository, validatePartChangePayload, type PartChangePayload, type PartWorkBatchMutation } from "@/lib/repositories/part-change-work-async-repository";
import { DrawingRecognitionPartWorkHandoffAsyncRepository, type HandoffScopePart } from "@/lib/repositories/drawing-recognition-part-work-handoff-async-repository";
import { executePdmCommandWithOutbox } from "@/lib/platform-command-service";
import { createPdmCommand, type PdmCommandMetadata } from "@/lib/platform-command";
import { evaluatePrincipalWorkspacePermissionsInSnapshot, type PrincipalWorkspaceDecision } from "@/lib/jenfu-principal-permission-service";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { allowsPartWorkHandoff, hasPdmNonOwnerEditScope } from "@/lib/pdm-edit-scope-policy";
import { splitPartWorkPayload } from "@/lib/part-work-attachment-changes";
import { handoffDecision } from "@/lib/drawing-recognition-work-conflict";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { sha256Canonical } from "@/lib/drawing-recognition-hash";
import {
  applyHandoffIntent,
  DRAWING_RECOGNITION_HANDOFF_COMMAND,
  DRAWING_RECOGNITION_HANDOFF_SCHEMA,
  handoffDraftHash,
  normalizeHandoffFieldKey,
  parseHandoffDraft,
  resolveHandoffEvidenceOwner,
  type HandoffDraft,
  type HandoffEligiblePart,
  type HandoffFieldKey,
  type HandoffIntent,
  type HandoffOverride
} from "@/lib/drawing-recognition-part-work-handoff-contract";
import type { DrawingRecognitionPartWorkAccess } from "@/lib/drawing-recognition-part-work-access";

type HandoffInput = {
  sessionId: string;
  companyId: string;
  actorId: string;
  expectedRowVersion: number;
  expectedSourceSetFingerprint: string;
  expectedRelationScopeFingerprint: string;
  expectedWorkScopeFingerprint?: string;
  draft: unknown;
  decisions?: unknown;
  customFields?: unknown;
  metadata: PdmCommandMetadata;
  access?: DrawingRecognitionPartWorkAccess;
  client?: AsyncDatabaseClient;
  /** Isolated transaction-fault seam; never populated by the HTTP route. */
  faultInjector?: (point: "after_target_mutation" | "before_event" | "before_link" | "before_session", targetIndex?: number) => void | Promise<void>;
};

type PlannedField = { fieldKey: HandoffFieldKey; intent: HandoffIntent; value: string | null; sourceCandidateId?: string | null; sourceCandidateIds?: string[]; conflictResolution?: HandoffOverride["conflictResolution"] };

function text(value: unknown) { return typeof value === "string" ? value.trim() : ""; }
function equal(a: unknown, b: unknown) { return sha256Canonical(a) === sha256Canonical(b); }
function payloadFieldKeys(field: HandoffFieldKey): Array<keyof PartChangePayload> {
  if (field === "material") return ["materialCode", "materialLabel"];
  if (field === "color") return ["colorCode", "colorLabel"];
  if (field === "surface_finish") return ["surfaceTreatment"];
  return ["variantNote"];
}
function valueForField(payload: Record<string, unknown>, field: HandoffFieldKey) {
  if (field === "material") return payload.materialLabel ?? payload.materialCode ?? null;
  if (field === "color") return payload.colorLabel ?? payload.colorCode ?? null;
  const key = payloadFieldKeys(field).find((candidate) => payload[candidate] !== null && payload[candidate] !== undefined);
  return key ? payload[key] : null;
}

function fieldStatus(part: HandoffScopePart, field: HandoffFieldKey) {
  const formalValue = valueForField(part.formalPayload, field) as string | null;
  const workValue = valueForField(part.workPayload ?? part.formalPayload, field) as string | null;
  const manuallyCleared = !workValue && Boolean(formalValue || part.clearedFields?.[field === "surface_treatment" ? "surface_finish" : field]);
  const unknownBlank = !workValue && !manuallyCleared && Boolean(part.unknownBlankHistory);
  return { formalValue, workValue, manuallyCleared, unknownBlank };
}

function shouldFill(part: HandoffScopePart, entry: PlannedField) {
  const { formalValue, workValue, manuallyCleared, unknownBlank } = fieldStatus(part, entry.fieldKey);
  return entry.conflictResolution !== "keep_work" && handoffDecision(formalValue, workValue, entry.value, manuallyCleared || unknownBlank) === "fill";
}

function partWorkDestination(partId: unknown, workId?: unknown) {
  if (typeof partId !== "string" || !partId.trim()) return "/numbering/drawings";
  const query = typeof workId === "string" && workId.trim()
    ? `?workId=${encodeURIComponent(workId)}&returnTo=%2Fnumbering%2Fdrawings`
    : "?returnTo=%2Fnumbering%2Fdrawings";
  return `/parts/${encodeURIComponent(partId)}/workspace${query}`;
}

function error(code: string, message: string, status = 409) {
  const allowed = new Set([
    "RECOGNITION_HANDOFF_SOURCE_CONFLICT",
    "RECOGNITION_HANDOFF_PART_INVALID",
    "RECOGNITION_SESSION_NOT_FOUND",
    "RECOGNITION_HANDOFF_SCOPE_LIMIT",
    "RECOGNITION_SESSION_STALE",
    "RECOGNITION_HANDOFF_NOT_READY",
    "RECOGNITION_SOURCE_SET_STALE",
    "RECOGNITION_RELATION_SCOPE_STALE",
    "RECOGNITION_HANDOFF_OWNER_UNRESOLVED",
    "RECOGNITION_HANDOFF_WORK_CONFLICT",
    "RECOGNITION_HANDOFF_PERMISSION_DENIED"
  ]);
  const normalized = allowed.has(code) ? code : "WORKBENCH_BAD_REQUEST";
  return new CanonicalWorkbenchError(normalized as ConstructorParameters<typeof CanonicalWorkbenchError>[0], message, status as 400 | 403 | 404 | 409 | 422 | 503);
}

async function requirePrincipalHandoffAccess(input: {
  tx: AsyncDatabaseClient;
  verified: VerifiedPrincipalRequest;
  primaryDecision: PrincipalWorkspaceDecision | null;
  actorId: string;
  companyId: string;
}): Promise<DrawingRecognitionPartWorkAccess> {
  if (input.verified.profile.pdmUserId !== input.actorId ||
      input.verified.profile.companyId !== input.companyId ||
      !input.primaryDecision?.allowed ||
      input.primaryDecision.principalId !== input.verified.session.principalId ||
      input.primaryDecision.permissionCode !== "numbering.recognition.formalize") {
    throw error("RECOGNITION_HANDOFF_PERMISSION_DENIED", "目前帳號沒有移交辨識資料的權限。", 403);
  }
  const permissions = ["numbering.workspace.create", "numbering.workspace.update"] as const;
  const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(input.tx,
    input.verified, permissions.map((permissionCode) =>
      ({ permissionKind: "action" as const, permissionCode })));
  if (decisions.length !== permissions.length || decisions.some((decision, index) =>
    !decision.allowed || decision.principalId !== input.verified.session.principalId ||
    decision.permissionCode !== permissions[index])) {
    throw error("RECOGNITION_HANDOFF_PERMISSION_DENIED", "目前帳號沒有建立或修改料號工作資料的權限。", 403);
  }
  const existingScope = hasPdmNonOwnerEditScope({ roles: [
      input.primaryDecision.roleCode, ...decisions.map((decision) => decision.roleCode)
      ].filter((role): role is string => Boolean(role)) });
  if (!existingScope && process.env.K_SERVICE === "ai-pdm-stg" && process.env.PDM_STG_PART_HANDOFF_BINDINGS) {
    const [update] = await evaluatePrincipalWorkspacePermissionsInSnapshot(input.tx, input.verified,
      [{ permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "part" }]);
    return { canCreate: true, canUpdate: true, canEditNonOwned:
      update?.principalId === input.verified.session.principalId && allowsPartWorkHandoff(update) };
  }
  return { canCreate: true, canUpdate: true, canEditNonOwned: existingScope };
}

function ensureFieldPlan(map: Map<string, PlannedField>, entry: PlannedField) {
  const existing = map.get(entry.fieldKey);
  if (existing && !equal(existing.value, entry.value)) throw error("RECOGNITION_HANDOFF_SOURCE_CONFLICT", `辨識欄位「${entry.fieldKey}」有互相衝突的來源，請先處理。`, 422);
  if (!existing) map.set(entry.fieldKey, entry);
}

function draftEntries(draft: HandoffDraft, eligible: Map<string, HandoffScopePart>) {
  const common = new Map<string, PlannedField>();
  for (const entry of draft.commonValues) ensureFieldPlan(common, { fieldKey: entry.fieldKey, intent: entry.intent, value: entry.value ?? null });
  const overrides = new Map<string, PlannedField>();
  for (const entry of draft.overrides) {
    if (!eligible.has(entry.partId)) throw error("RECOGNITION_HANDOFF_PART_INVALID", "個別設定的料號不在目前圖面關聯範圍。", 422);
    const key = `${entry.partId}:${entry.fieldKey}`;
    const previous = overrides.get(key);
    if (previous && !equal([previous.intent, previous.value, previous.conflictResolution], [entry.intent, entry.value ?? null, entry.conflictResolution])) {
      throw error("RECOGNITION_HANDOFF_SOURCE_CONFLICT", "同一料號欄位收到不同的人工選值，請重新確認。", 422);
    }
    overrides.set(key, { fieldKey: entry.fieldKey, intent: entry.intent, value: entry.value ?? null, conflictResolution: entry.conflictResolution });
  }
  return { common, overrides };
}

export async function deriveRecognitionPlan(input: {
  client: AsyncDatabaseClient;
  sessionId: string;
  companyId: string;
  eligibleParts: HandoffScopePart[];
  draft: HandoffDraft;
}) {
  const projection = await new DrawingRecognitionAsyncRepository(input.client).getProjection(input.sessionId, input.companyId);
  const eligible = input.eligibleParts.map((part): HandoffEligiblePart => ({ id: part.id, partNumber: part.partNumber, partName: part.partName, partRootId: part.partRootId }));
  const partMap = new Map(input.eligibleParts.map((part) => [part.id, part]));
  const assignments = new Map((input.draft.ownerAssignments ?? []).map(entry => [entry.candidateId, entry.partId]));
  for (const [candidateId, partId] of assignments) {
    const candidate = projection.candidates.find(entry => entry.id === candidateId);
    if (!partMap.has(partId) || !candidate || candidate.category !== "part_attribute" || !normalizeHandoffFieldKey(candidate.fieldKey)
      || ["ignored", "deferred"].includes(candidate.reviewState)) throw error("RECOGNITION_HANDOFF_PART_INVALID", "適用料號或來源不在目前可帶入範圍。", 422);
  }
  const common = new Map<string, PlannedField>();
  const overrides = new Map<string, PlannedField>();
  const candidateLink = new Map<string, string>();
  const blockers: string[] = [];
  const ownerConflicts: Array<{ candidateId: string; fieldKey: HandoffFieldKey; value: string }> = [];
  const options = new Map<string, { partId: string | null; fieldKey: HandoffFieldKey; entries: PlannedField[] }>();
  const collect = (key: string, partId: string | null, entry: PlannedField) => {
    const group = options.get(key) ?? { partId, fieldKey: entry.fieldKey, entries: [] };
    group.entries.push(entry);
    options.set(key, group);
  };
  for (const candidate of projection.candidates) {
    if (candidate.category !== "part_attribute") continue;
    if (candidate.reviewState === "ignored" || candidate.reviewState === "deferred") continue;
    const fieldKey = normalizeHandoffFieldKey(candidate.fieldKey);
    if (!fieldKey || !text(candidate.proposedValue ?? candidate.normalizedValue)) continue;
    const value = text(candidate.proposedValue ?? candidate.normalizedValue);
    const candidateEntry = { fieldKey, intent: "value" as const, value };
    const observations = candidate.observations ?? [];
    const assignedPartId = assignments.get(candidate.id);
    const resolutions = (observations.length ? observations : assignedPartId || candidate.proposedOwnerId || candidate.applicabilityScope !== "overall" ? [{ rawText: null, configurationName: null }] : [])
      .map((observation) => resolveHandoffEvidenceOwner({
          rawText: observation.rawText,
          configurationName: observation.configurationName,
          applicabilityScope: candidate.applicabilityScope,
          candidateOwnerId: assignedPartId ?? candidate.proposedOwnerId,
          candidateOwnerVerified: Boolean(assignedPartId) || candidate.proposedOwnerType === "part_number"
            && ["accepted", "corrected", "mapped"].includes(candidate.reviewState)
            && partMap.has(candidate.proposedOwnerId ?? ""),
          eligibleParts: eligible
        }));
    const resolved = [...new Set(resolutions.filter((resolution): resolution is Extract<typeof resolution, { kind: "resolved" }> => resolution.kind === "resolved").map((resolution) => resolution.partId))];
    const unresolved = resolutions.some((resolution) => resolution.kind === "unresolved");
    if (unresolved && resolved.length === 0) {
      blockers.push(`欄位「${fieldKey}」缺少可驗證的料號歸屬`);
      ownerConflicts.push({ candidateId: candidate.id, fieldKey, value });
      continue;
    }
    if (resolved.length > 1) {
      blockers.push(`欄位「${fieldKey}」有多個可能的料號歸屬`);
      ownerConflicts.push({ candidateId: candidate.id, fieldKey, value });
      continue;
    }
    if (resolved.length === 1) {
      const key = `${resolved[0]}:${fieldKey}`;
      collect(key, resolved[0], { ...candidateEntry, sourceCandidateId: candidate.id });
    } else if (!unresolved && (candidate.applicabilityScope === "overall" || resolutions.some((resolution) => resolution.kind === "overall") || observations.length === 0)) {
      collect(`common:${fieldKey}`, null, { ...candidateEntry, sourceCandidateId: candidate.id });
    }
  }
  const explicit = draftEntries(input.draft, partMap);
  // Only restore this exact session or the predecessor of an amendment.
  // A rerun or another drawing revision must start from its own evidence.
  const savedSession = projection.status === "formalized" ? projection.id
    : projection.sessionPurpose === "amendment" ? projection.supersedesSessionId : null;
  if (savedSession) {
    const saved = await input.client.queryOne<{ result_json: string | { commonValues?: unknown } }>(
      "SELECT result_json FROM drawing_recognition_formalization_events WHERE company_id=:companyId AND session_id=:savedSession",
      { companyId: input.companyId, savedSession });
    const result = typeof saved?.result_json === "string" ? JSON.parse(saved.result_json) : saved?.result_json;
    if (result?.commonValues) {
      for (const entry of parseHandoffDraft({ commonValues: result.commonValues, overrides: [] }).commonValues) {
        if (!explicit.common.has(entry.fieldKey)) explicit.common.set(entry.fieldKey, { ...entry, value: entry.value ?? null });
      }
    }
  }
  const sourceConflicts: Array<{ partId: string | null; fieldKey: HandoffFieldKey; options: Array<{ value: string | null; intent: HandoffIntent; candidateIds: string[] }> }> = [];
  for (const [key, group] of [...options.entries()].sort(([a],[b]) => a.localeCompare(b))) {
    const values = new Map<string, { entry: PlannedField; ids: string[] }>();
    for (const entry of group.entries) {
      const identity = sha256Canonical([entry.intent, entry.value]);
      const value = values.get(identity) ?? { entry, ids: [] };
      if (entry.sourceCandidateId) value.ids.push(entry.sourceCandidateId);
      values.set(identity, value);
    }
    const manual = group.partId ? explicit.overrides.get(key) : explicit.common.get(group.fieldKey);
    if (!manual && values.size > 1) {
      sourceConflicts.push({ partId: group.partId, fieldKey: group.fieldKey,
        options: [...values.values()].map(({ entry, ids }) => ({ value: entry.value, intent: entry.intent, candidateIds: [...new Set(ids)].sort() }))
          .sort((a,b) => String(a.value).localeCompare(String(b.value))) });
      blockers.push(`欄位「${group.fieldKey}」有不同辨識值，請選擇本次使用值`);
      continue;
    }
    const selected = manual ?? group.entries[0];
    const ids = values.get(sha256Canonical([selected.intent, selected.value]))?.ids ?? [];
    const sourceCandidateIds = [...new Set(ids)].sort();
    const entry = { ...selected, sourceCandidateId: sourceCandidateIds[0] ?? null, sourceCandidateIds };
    if (group.partId) overrides.set(key, entry);
    else common.set(group.fieldKey, entry);
    if (entry.sourceCandidateId) candidateLink.set(key, entry.sourceCandidateId);
  }
  for (const [key, entry] of explicit.common) if (!options.has(`common:${key}`)) common.set(key, entry);
  for (const [key, entry] of explicit.overrides) if (!options.has(key)) overrides.set(key, entry);
  return { common, overrides, candidateLink, blockers, sourceConflicts, ownerConflicts,
    drawingIds: new Set(projection.candidates.filter(candidate =>
      ["drawing_revision", "controlled_note", "engineering_evidence"].includes(candidate.category)).map(candidate => candidate.id)) };
}

// Keep the original field, owner and category. Part decisions go through the handoff plan only.
function drawingDecisions(raw: unknown, eligible: Set<string>): DrawingRecognitionDecisionInput[] {
  if (raw === undefined) return [];
  const invalid = () => error("RECOGNITION_DECISION_BATCH_INVALID", "圖版核對內容有誤，請重新核對。", 400);
  if (!Array.isArray(raw) || raw.length > 100) throw invalid();
  return raw.map(item => {
    if (!item || typeof item.candidateId !== "string" || !eligible.delete(item.candidateId)) throw invalid();
    const { candidateId, action, value, reason } = item;
    if (action === "accept") return { candidateId, action };
    if (action === "correct" && typeof value === "string") return { candidateId, action, value };
    if (action === "ignore" && typeof reason === "string") return { candidateId, action, reason };
    throw invalid();
  });
}

function plannedFor(partId: string, common: Map<string, PlannedField>, overrides: Map<string, PlannedField>) {
  const result = new Map(common);
  for (const [key, entry] of overrides) if (key.startsWith(`${partId}:`)) result.set(entry.fieldKey, entry);
  return result;
}

export async function handoffDrawingRecognitionToPartWorks(input: HandoffInput) {
  const client = input.client ?? getAsyncDatabaseClient();
  let draft: HandoffDraft;
  try { draft = parseHandoffDraft(input.draft); }
  catch { throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "帶入欄位設定無效，請重新確認。", 400); }
  const draftHash = input.decisions === undefined ? handoffDraftHash(draft)
    : sha256Canonical([handoffDraftHash(draft), input.decisions]);
  const command = createPdmCommand({
    commandName: DRAWING_RECOGNITION_HANDOFF_COMMAND,
    schemaVersion: 2,
    idempotencyKey: input.metadata.idempotencyKey,
    actor: input.metadata.actor,
    payload: { sessionId: input.sessionId, expectedRowVersion: input.expectedRowVersion, expectedSourceSetFingerprint: input.expectedSourceSetFingerprint, expectedRelationScopeFingerprint: input.expectedRelationScopeFingerprint,
      ...(input.customFields === undefined ? {} : { customFieldsHash: sha256Canonical(input.customFields) }),
      ...(input.expectedWorkScopeFingerprint ? { expectedWorkScopeFingerprint: input.expectedWorkScopeFingerprint } : {}), draftHash }
  });
  const execution = await executePdmCommandWithOutbox({
    client,
    command,
    serializable: true,
    idempotencyPayload: command.payload,
    principalRequest: input.metadata.principalRequest,
    principalAuthorization: input.metadata.principalAuthorization,
    inVerifiedSnapshot: input.metadata.inVerifiedSnapshot,
    execute: async (tx, primaryDecision, verified) => {
      const access = verified
        ? await requirePrincipalHandoffAccess({ tx, verified, primaryDecision,
          actorId: input.actorId, companyId: input.companyId })
        : input.access ?? { canCreate: true, canUpdate: true, canEditNonOwned: true };
      if (!access.canCreate || !access.canUpdate) throw error("RECOGNITION_HANDOFF_PERMISSION_DENIED", "目前帳號沒有建立或修改料號工作資料的權限。", 403);
      const scopeRepo = new DrawingRecognitionPartWorkHandoffAsyncRepository(tx);
      const scope = await scopeRepo.readScope({ companyId: input.companyId, sessionId: input.sessionId, lock: true });
      if (!scope.session) throw error("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
      if (!scope.parts) throw error("RECOGNITION_HANDOFF_SCOPE_LIMIT", "關聯料號超過一次移交上限，請拆分圖面工作。", 422);
      if (Number(scope.session.row_version) !== input.expectedRowVersion) throw error("RECOGNITION_SESSION_STALE", "辨識內容已更新，請重新載入後再試。", 409);
      if (!["review_ready", "extraction_partial", "ready_to_formalize"].includes(scope.session.status)) throw error("RECOGNITION_HANDOFF_NOT_READY", "請先開啟辨識編輯，再移交新的修改。", 409);
      if (verified) await requireRecognitionSessionEditor(tx, verified, input.sessionId, input.metadata.principalAuthorization?.request);
      const sourceBasis = await new DrawingRecognitionAsyncRepository(tx).readCurrentSourceBasis({ companyId: input.companyId, sourceContextType: scope.session.source_context_type, sourceContextId: scope.session.source_context_id });
      if (sourceBasis.sourceSetFingerprint !== input.expectedSourceSetFingerprint || sourceBasis.sourceSetFingerprint !== scope.session.source_set_fingerprint) throw error("RECOGNITION_SOURCE_SET_STALE", "辨識來源檔案已變更，請重新辨識後再試。", 409);
      if (scope.relationScopeFingerprint !== input.expectedRelationScopeFingerprint) throw error("RECOGNITION_RELATION_SCOPE_STALE", "圖面關聯料號已變更，請重新載入後再試。", 409);
      if (input.expectedWorkScopeFingerprint && scope.workScopeFingerprint !== input.expectedWorkScopeFingerprint) {
        throw error("RECOGNITION_HANDOFF_WORK_CONFLICT", "料號工作已更新，請重新載入並確認工作值。", 409);
      }
      const plan = await deriveRecognitionPlan({ client: tx, sessionId: input.sessionId, companyId: input.companyId, eligibleParts: scope.parts, draft });
      if (plan.blockers.length) throw error("RECOGNITION_HANDOFF_OWNER_UNRESOLVED", `${plan.blockers.slice(0, 3).join("；")}。`, 422);
      const decisions = drawingDecisions(input.decisions, plan.drawingIds);
      if (decisions.length) await new DrawingRecognitionAsyncRepository(tx).saveDecisions({
        companyId: input.companyId, sessionId: input.sessionId, actorId: input.actorId,
        actorPrincipalId: verified?.session.principalId, expectedRowVersion: input.expectedRowVersion, decisions
      });
      const partRepo = new PartChangeWorkAsyncRepository(tx);
      await partRepo.lockBatch(tx, {
        companyId: input.companyId,
        partIds: scope.parts.map((part) => part.id),
        workIds: scope.parts.map((part) => part.workId).filter((workId): workId is string => Boolean(workId))
      });
      const targets: Array<Record<string, unknown>> = [];
      const appliedChanges: Array<Record<string, unknown>> = [];
      const links: Array<{ candidateId: string; targetId: string; fieldKey: string; beforeValue: string | null; afterValue: string | null; changeKind: string }> = [];
      const mutations: PartWorkBatchMutation[] = [];
      for (const part of [...scope.parts].sort((a, b) => a.id.localeCompare(b.id))) {
        const fields = plannedFor(part.id, plan.common, plan.overrides);
        let plannedPayload = validatePartChangePayload(part.workPayload ? splitPartWorkPayload(part.workPayload).fields : part.formalPayload);
        const basePayload = validatePartChangePayload(part.formalPayload);
        const currentWorkPayload = part.workPayload ? validatePartChangePayload(splitPartWorkPayload(part.workPayload).fields) : null;
        for (const entry of fields.values()) {
          const beforeFormal = valueForField(basePayload as unknown as Record<string, unknown>, entry.fieldKey);
          const beforeWork = valueForField((currentWorkPayload ?? basePayload) as unknown as Record<string, unknown>, entry.fieldKey);
          if (!shouldFill(part, entry)) continue;
          plannedPayload = applyHandoffIntent(plannedPayload, entry.fieldKey, entry.intent, entry.value);
          const after = valueForField(plannedPayload as unknown as Record<string, unknown>, entry.fieldKey);
          if (!equal(beforeWork, after)) {
            const candidateId = entry.sourceCandidateId ?? plan.candidateLink.get(`${part.id}:${entry.fieldKey}`) ?? plan.candidateLink.get(`common:${entry.fieldKey}`) ?? null;
            appliedChanges.push({ partId: part.id, partNumber: part.partNumber, fieldKey: entry.fieldKey, intent: entry.intent, value: entry.value, origin: entry.sourceCandidateId ? "recognition" : "manual", candidateId });
            for (const sourceId of entry.sourceCandidateIds?.length ? entry.sourceCandidateIds : candidateId ? [candidateId] : []) {
              links.push({ candidateId: sourceId, targetId: part.id, fieldKey: entry.fieldKey, beforeValue: beforeWork === null ? null : String(beforeWork), afterValue: after === null ? null : String(after), changeKind: entry.intent === "not_applicable" ? "not_applicable" : equal(beforeWork, beforeFormal) ? (beforeFormal === null ? "create" : "update") : "update" });
            }
          }
        }
        const formalEqual = equal(plannedPayload, basePayload);
        const workEqual = currentWorkPayload ? equal(plannedPayload, currentWorkPayload) : false;
        if (!currentWorkPayload && formalEqual) {
          targets.push({ partId: part.id, partNumber: part.partNumber, result: "already_current", workId: part.workId, rowVersion: part.workRowVersion });
          continue;
        }
        if (currentWorkPayload && workEqual) {
          targets.push({ partId: part.id, partNumber: part.partNumber, result: "already_in_work", workId: part.workId, rowVersion: part.workRowVersion });
          continue;
        }
        if (currentWorkPayload && part.workId) {
          if (part.workOwnerId !== input.actorId && !access.canEditNonOwned) throw error("RECOGNITION_HANDOFF_PERMISSION_DENIED", `料號 ${part.partNumber} 的工作資料不是目前帳號可編輯範圍。`, 403);
          mutations.push({ kind: "update", companyId: input.companyId, workId: part.workId, expectedRowVersion: part.workRowVersion ?? 1, payload: plannedPayload });
          targets.push({ partId: part.id, partNumber: part.partNumber, result: "pending_update", workId: part.workId, rowVersion: part.workRowVersion ?? 1 });
        } else {
          mutations.push({ kind: "create", companyId: input.companyId, partId: part.id, ownerUserId: input.actorId, expectedFormalRowVersion: part.formalRowVersion, initialPayload: plannedPayload });
          targets.push({ partId: part.id, partNumber: part.partNumber, result: "pending_create", workId: null, rowVersion: null });
        }
      }
      // The transaction locks the actual work first. Claim only rows which
      // will change, never taking over an existing editor (even another tab).
      const lease = new WorkbenchEditLease(tx);
      const acquired = [];
      if (verified) {
        for (const mutation of mutations) {
          if (mutation.kind !== "update") continue;
          const scope = { companyId: input.companyId, kind: "part" as const, workId: mutation.workId };
          const proof = await lease.forTerminalCommand(scope, verified, null, true);
          acquired.push({ scope, proof });
        }
      }
      const mutationResults = await partRepo.applyLockedBatch(tx, mutations);
      if (verified) {
        for (const item of acquired) await lease.release(item.scope, verified, item.proof);
      }
      for (const [targetIndex, result] of mutationResults.entries()) {
        const target = targets.find((candidate) => candidate.partId === result.partId && (candidate.result === "pending_create" || candidate.result === "pending_update"));
        if (!target) throw error("RECOGNITION_HANDOFF_SOURCE_CONFLICT", "料號工作結果無法對應目前移交範圍。", 409);
        target.result = result.kind === "create" ? "created" : "updated";
        target.workId = result.workId;
        target.rowVersion = result.rowVersion;
        await input.faultInjector?.("after_target_mutation", targetIndex);
      }
      const eventId = `recognition-handoff-${crypto.randomUUID()}`;
      const mutationCount = targets.filter((target) => target.result === "created" || target.result === "updated").length;
      const unchangedCount = targets.length - mutationCount;
      const destinationPart = targets.find((target) => target.result === "created" || target.result === "updated") ?? targets[0] ?? null;
      const eventResult = {
        schemaVersion: 2,
        destinationKind: "part_work",
        commonValues: [...plan.common.values()].map(({ fieldKey, intent, value }) => ({ fieldKey, intent, value })),
        eventId,
        sessionId: input.sessionId,
        draftHash,
        eligiblePartCount: scope.parts.length,
        workMutationCount: mutationCount,
        unchangedCount,
        targets,
        destination: { path: partWorkDestination(destinationPart?.partId, destinationPart?.workId) }
      };
      await input.faultInjector?.("before_event");
      await tx.execute(`INSERT INTO drawing_recognition_formalization_events (
        id, session_id, company_id, actor_id, idempotency_key, impact_fingerprint, target_fingerprints_json,
        applied_changes_json, exclusions_json, result_json, created_at${tx.kind === "postgres" ? ", actor_principal_id" : ""}
      ) VALUES (:id, :sessionId, :companyId, :actorId, :idempotencyKey, :impactFingerprint, :targetFingerprintsJson,
        :appliedChangesJson, :exclusionsJson, :resultJson, CURRENT_TIMESTAMP${tx.kind === "postgres" ? ", :actorPrincipalId" : ""})`, {
        id: eventId, sessionId: input.sessionId, companyId: input.companyId, actorId: input.actorId,
        actorPrincipalId: verified?.session.principalId ?? null,
        idempotencyKey: input.metadata.idempotencyKey, impactFingerprint: sha256Canonical({ sessionId: input.sessionId, draftHash, relation: scope.relationScopeFingerprint }),
        targetFingerprintsJson: JSON.stringify({ sourceSetFingerprint: scope.session.source_set_fingerprint, relationScopeFingerprint: scope.relationScopeFingerprint,
          ...(draft.ownerAssignments?.length ? {ownerAssignments:draft.ownerAssignments} : {}),
          parts: scope.parts.map((part) => ({ id: part.id, formalRowVersion: part.formalRowVersion, recordStatus:part.recordStatus })) }),
        appliedChangesJson: JSON.stringify(appliedChanges), exclusionsJson: JSON.stringify([]), resultJson: JSON.stringify(eventResult)
      });
      await input.faultInjector?.("before_link");
      for (const link of links) {
        await tx.execute(`INSERT INTO drawing_recognition_formalization_links
          (event_id, candidate_id, company_id, target_type, target_id, field_key, change_kind, before_value, after_value, created_at)
          VALUES (:eventId, :candidateId, :companyId, 'part_number', :targetId, :fieldKey, :changeKind, :beforeValue, :afterValue, CURRENT_TIMESTAMP)`, { eventId, companyId: input.companyId, ...link });
      }
      await input.faultInjector?.("before_session");
      await saveRecognitionCustomFields(tx, input.companyId, input.sessionId, input.customFields);
      await tx.execute(`UPDATE drawing_recognition_sessions SET status = 'formalized', formalized_by = :actorId, formalized_at = CURRENT_TIMESTAMP, row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = :sessionId AND company_id = :companyId`, { actorId: input.actorId, sessionId: input.sessionId, companyId: input.companyId });
      return { sessionId: input.sessionId, eventId, schemaVersion: DRAWING_RECOGNITION_HANDOFF_SCHEMA, eligiblePartCount: scope.parts.length, workMutationCount: mutationCount, unchangedCount, targets, destination: eventResult.destination };
    },
    event: (result) => ({ aggregateType: "drawing_recognition_session", aggregateId: input.sessionId, eventType: "part_work_handoff_completed", payload: result })
  });
  return { ...execution.result, reusedFromCommandReceipt: execution.reusedFromCommandReceipt };
}


export async function getDrawingRecognitionPartWorkHandoffProjection(input: { sessionId: string; companyId: string; client?: AsyncDatabaseClient; draft?: unknown;
  expected?: { rowVersion: number; sourceSetFingerprint: string; relationScopeFingerprint: string; workScopeFingerprint: string } }) {
  const client = input.client ?? getAsyncDatabaseClient();
  const scope = await new DrawingRecognitionPartWorkHandoffAsyncRepository(client).readScope({ companyId: input.companyId, sessionId: input.sessionId });
  if (!scope.session) throw error("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
  if (!scope.parts) throw error("RECOGNITION_HANDOFF_SCOPE_LIMIT", "關聯料號超過一次移交上限。", 422);
  if (input.expected) {
    if (Number(scope.session.row_version) !== input.expected.rowVersion) throw error("RECOGNITION_SESSION_STALE", "辨識內容已更新，請重新載入。", 409);
    const source = await new DrawingRecognitionAsyncRepository(client).readCurrentSourceBasis({companyId:input.companyId,sourceContextType:scope.session.source_context_type,sourceContextId:scope.session.source_context_id});
    if (source.sourceSetFingerprint !== input.expected.sourceSetFingerprint || scope.session.source_set_fingerprint !== input.expected.sourceSetFingerprint) throw error("RECOGNITION_SOURCE_SET_STALE", "辨識來源已變更，請重新載入。", 409);
    if (scope.relationScopeFingerprint !== input.expected.relationScopeFingerprint) throw error("RECOGNITION_RELATION_SCOPE_STALE", "製造關聯已變更，請重新載入。", 409);
    if (scope.workScopeFingerprint !== input.expected.workScopeFingerprint) throw error("RECOGNITION_HANDOFF_WORK_CONFLICT", "料號工作已更新，請重新載入並確認工作值。", 409);
  }
  let draft: HandoffDraft;
  try { draft = input.draft === undefined ? { commonValues: [], overrides: [] } : parseHandoffDraft(input.draft); }
  catch { throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "帶入欄位設定無效，請重新確認。", 400); }
  const plan = await deriveRecognitionPlan({ client, sessionId: input.sessionId, companyId: input.companyId, eligibleParts: scope.parts, draft });
  const labels: Record<string, string> = { material: "材質", color: "顏色", surface_finish: "表面處理", variant_note: "版本備註" };
  const commonFields = [...plan.common.entries()].map(([fieldKey, entry]) => ({ fieldKey, label: labels[fieldKey] ?? fieldKey, intent: entry.intent, value: entry.value, origin: entry.sourceCandidateId ? "recognition_overall" : "unset", exceptionCount: [...plan.overrides.keys()].filter((key) => key.endsWith(`:${fieldKey}`)).length }));
  const exceptions = [...plan.overrides.entries()].map(([key, entry]) => {
    const [partId] = key.split(":");
    const part = scope.parts!.find((candidate) => candidate.id === partId)!;
    return { partId, partNumber: part.partNumber, fieldKey: entry.fieldKey, label: labels[entry.fieldKey] ?? entry.fieldKey, intent: entry.intent, value: entry.value, origin: entry.sourceCandidateId ? "recognition_per_part" : "manual" };
  });
  const workMutationCount = scope.parts.filter((part) => {
    const fields = plannedFor(part.id, plan.common, plan.overrides);
    return [...fields.values()].some(entry => shouldFill(part, entry));
  }).length;
  return {
    applicationScope: { drawingId: scope.session.drawing_id, eligibleParts: scope.parts.map(({ id, partNumber, partName, partRootId }) => ({ id, partNumber, partName, partRootId })), eligiblePartCount: scope.parts.length, relationScopeFingerprint: scope.relationScopeFingerprint, workScopeFingerprint: scope.workScopeFingerprint },
    workValues: scope.parts.flatMap(part => Object.keys(labels).map(field => ({
      partId: part.id, partNumber: part.partNumber, fieldKey: field,
      ...fieldStatus(part, field as HandoffFieldKey)
    }))),
    commonFields,
    exceptions,
    sourceConflicts: plan.sourceConflicts,
    ownerConflicts: plan.ownerConflicts,
    handoffControl: { state: plan.blockers.length ? "blocked" : workMutationCount ? "ready" : "synchronized", workMutationCount,
      unchangedCount: scope.parts.length - workMutationCount, blockers: plan.blockers.slice(0, 3),
      otherBlockerCount: plan.blockers.length - plan.sourceConflicts.length },
    destination: scope.parts[0] ? { partId: scope.parts[0].id, path: partWorkDestination(scope.parts[0].id, scope.parts[0].workId) } : { partId: null, path: "/numbering/drawings" }
  };
}
