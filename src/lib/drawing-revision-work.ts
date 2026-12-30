import { engineeringSource, engineeringSourceFingerprint } from "@/lib/drawing-recognition-engineering-source";
import { assertRecognitionFilesUnlocked } from "@/lib/drawing-recognition-batch";
import { jointTargets, jointTransition } from "./drawing-joint-bom";
import { ensureAutomaticPreviewJobsForSourceAssetsAsync } from "@/lib/preview-derivatives";
import { authorizeDynamicResourceCapabilityInSnapshot, canonicalCapabilityGroups } from "@/lib/principal-resource-capability";
import { principalJobInitiatorFromVerifiedRequest } from "@/lib/principal-job-authority";
import type { ReadPrincipalRouteCapability } from "@/lib/pdm-principal-dev087-route";
import crypto from "node:crypto";
import { assemblySubmitAvailability, currentAssemblySubmission, freezeAssemblyReview, approveAssemblyReview } from "@/lib/drawing-assembly-review";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import { withVerifiedJenfuPrincipalRequest, type VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { principalRequestInput } from "@/lib/jenfu-principal-http";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { drawingWorkReadPermissions } from "@/lib/drawing-work-read-permissions";
import { sanitizeDrawingRevisionWorkPayload } from "@/lib/drawing-revision-work-payload";
import { runPrincipalDev087Command } from "@/lib/pdm-principal-dev087-command";
import { uploadDrawingRevisionWorkFile, uploadDrawingRevisionWorkFilePrincipal } from "@/lib/drawing-revision-work-file";
import { assertDrawingRevisionFileReadiness, evaluateDrawingRevisionFileReadiness, type DrawingRevisionTargetKind, type RequiredDrawingFileInput } from "@/lib/pdm-file-ownership";
import { dev087RequestHash, replayDev087TerminalReceipt, runDev087IdempotentCommand } from "@/lib/pdm-canonical-command";
import { CanonicalWorkbenchError, parseCanonicalRowKey, type CanonicalRelationMatrixProjection } from "@/lib/pdm-canonical-workbench-contract";
import { issueCanonicalWorkbenchContract, verifyCanonicalWorkbenchCommandContract } from "@/lib/pdm-workbench-authority-control";
import { beginDev087Approval, canAccessWorkReviewAssignment, dev087FaultHandling, recordDev087Fault, returnDev087WorkForCorrection, sharedWorkReviewWritesEnabled, type Dev087ReviewDecision } from "@/lib/pdm-work-review";
import { DrawingRevisionWorkAsyncRepository, parseCanonicalRevision, type DrawingWorkRow, type RevisionTuple } from "@/lib/repositories/drawing-revision-work-async-repository";
import { PdmWorkReviewAsyncRepository, type PdmWorkReviewRequestRecord } from "@/lib/repositories/pdm-work-review-async-repository";
import { legacyReturnTarget } from "@/lib/legacy-review-return";
import { RelationFormalAuthorityRepository } from "@/lib/repositories/relation-formal-authority-async-repository";
import { platformReviewer } from "@/lib/platform-reviewer";
import { selectPrincipalReviewerInSnapshot } from "@/lib/repositories/pdm-principal-reviewer-selector";
import { resolvePrincipalReviewResourceGroupsInSnapshot,
  requirePrincipalReviewResourceCapabilitiesInSnapshot, sharedWorkReviewAssignment } from "@/lib/pdm-principal-review-resource";
import { hydrateDrawingChangeImpactForWork, validateDrawingChangeImpactForWork, type DrawingChangeImpactProjection } from "@/lib/drawing-change-impact";
import { readDrawingReleaseParts, requireDrawingReleaseParts } from "@/lib/drawing-formal-release-scope";
import { estimateReplacements } from "./drawing-replacement-allocation";
import { readRevisionCommonFields } from "./drawing-recognition-revision-common-fields";
import { jointRefs, jointRows, saveJointParts, type ReplacementPair } from "./drawing-joint-parts";
import { planFormalReleaseParts, prepareFormalReleaseParts, publishFormalReleaseWorks, setFormalReleaseHandling, validateFormalReleaseWorks } from "@/lib/drawing-formal-release-work";
import { createFileStorageService, createFileStorageServiceForPointer, storagePointerFromRecord } from "@/lib/file-storage";
import { deriveDrawingRevisionBasis, type DrawingRevisionBasisState } from "@/lib/drawing-revision-lifecycle-policy";
import { issueDrawingRevisionTargetToken, verifyDrawingRevisionTargetToken } from "@/lib/drawing-revision-target-token.server";
import { DrawingRevisionTargetContractError, parseDrawingRevisionCreateSelection } from "@/lib/drawing-revision-target-contract";
import { assertReviewPackagePrimaryRoot, assertReviewPackageRecognitionReady, buildReviewPackage, reviewDecisionBasisHash, reviewPackageV2WriteEnabled, sealFormalDrawingReview, verifyReviewPackageIntegrity } from "@/lib/pdm-review-package";
import { parseReviewPackageSnapshot, type ReviewPackageEnvelope,
  type ReviewPackageLifecycleBasis } from "@/lib/pdm-review-package-contract";

export type DrawingRevisionActor = { id: string; companyId: string; canEditNonOwned: boolean; permissions: { create: boolean; update: boolean; submit: boolean; cancel: boolean; decide: boolean; obsolete: boolean } };
import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import type { WorkbenchEditProof } from "@/lib/workbench-edit-contract";

type CommandContext = { proof?: WorkbenchEditProof | null; idempotencyKey: string; contractToken: string; expectedRowVersion: number; correlationId?: string; checkedBasis?: string };
type DrawingCheck = { summary?:string[]; bom?: string; rowVersion: number; formal: boolean; parts: string[]; partIds: string[]; warnings: string[]; basis: string };

function correlation(value?: string) { return value?.trim() || crypto.randomUUID(); }
function allow(value: boolean) { if (!value) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403); }
function edit(actor: DrawingRevisionActor, owner: string) { if (actor.id !== owner && !actor.canEditNonOwned) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403); }
function sameLifecycleBasis(left: ReviewPackageLifecycleBasis,
  right: ReviewPackageLifecycleBasis) {
  return left.intent === right.intent && left.masterId === right.masterId &&
    left.masterStatus === right.masterStatus && left.masterHash === right.masterHash &&
    left.formalRowVersion === right.formalRowVersion;
}
function parseCreateSelection(value: unknown) {
  try {
    return parseDrawingRevisionCreateSelection(value);
  } catch (error) {
    if (error instanceof DrawingRevisionTargetContractError) {
      throw new CanonicalWorkbenchError(error.code, error.message, 422);
    }
    throw error;
  }
}
function interaction(basisState: DrawingRevisionBasisState, handling: string) {
  const stale = basisState === "stale";
  const reviewer = handling === "review_owner";
  return {
    mode: reviewer ? stale ? "review_stale_cleanup" as const : "review_decide" as const : stale ? "owner_stale_cleanup" as const : "owner_edit" as const,
    basisState,
    canMutateContent: !stale && !reviewer,
    canSubmit: !stale && !reviewer,
    canCancel: !reviewer,
    canApprove: reviewer && !stale,
    canReturn: reviewer,
    reasonCode: stale ? "DRAWING_PRODUCTION_BASE_STALE" as const : null
  };
}
function validateDrawingPayload(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料格式無效", 422);
  const record = sanitizeDrawingRevisionWorkPayload(value);
  const text = JSON.stringify(record); if (Buffer.byteLength(text, "utf8") > 2_000_000) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料過大", 422);
  if (["branchId", "predecessorRevisionId", "sourceRevisionId", "companyId", "ownerUserId", "reviewerUserId", "changeImpactRequired", "relatedParts", "affectedParts"].some((key) => key in record)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料包含不可修改的系統欄位", 422);
  // The submit transaction selects this policy from the locked target revision.
  delete record.fffScope;
  return record;
}

function keepRecognitionPartSelection(payload: Record<string, unknown>, stored: unknown) {
  const previous = sanitizeDrawingRevisionWorkPayload(typeof stored === "string" ? JSON.parse(stored) : stored);
  return previous.recognitionPartSelection ? { ...payload, recognitionPartSelection: previous.recognitionPartSelection } : payload;
}

async function drawingRelationMatrix(client: AsyncDatabaseClient, companyId: string, drawingId: string, actorId?: string): Promise<CanonicalRelationMatrixProjection> {
  const repository = new RelationFormalAuthorityRepository(client);
  const rootId = await repository.rootForEntity({ companyId, entityType: "drawing", entityId: drawingId });
  if (!rootId) {
    const matrixEtag = crypto.createHash("sha256").update(JSON.stringify({ companyId, drawingId, scope: "unscoped" })).digest("hex");
    return { rootId: "", rootCode: "", matrixEtag, drawings: [], parts: [], cells: [] };
  }
  try {
    return await repository.getMatrix({ companyId, rootId, actorId });
  } catch (error) {
    if (!(error instanceof CanonicalWorkbenchError) || error.code !== "WORKBENCH_RELATION_SCOPE_INVALID") throw error;
    const matrixEtag = crypto.createHash("sha256").update(JSON.stringify({ companyId, drawingId, rootId, scope: "invalid" })).digest("hex");
    return {
      rootId: "",
      rootCode: "",
      matrixEtag,
      drawings: [],
      parts: [],
      cells: [],
      issue: { code: "WORKBENCH_RELATION_SCOPE_INVALID", message: "圖料關聯資料不完整，請聯絡系統管理員" }
    };
  }
}

type DrawingWorkReadinessFileRow = {
  id: string;
  source_file_asset_id: string;
  file_name: string;
  file_ext: string;
  mime_type: string | null;
  file_size: number | string | null;
  content_hash: string | null;
  role: string;
  is_primary: number | string;
  storage_provider?: string;
  original_path?: string | null;
  storage_bucket?: string | null;
  storage_key?: string | null;
  storage_generation?: string | null;
  storage_metageneration?: string | null;
};

function readinessFile(row: DrawingWorkReadinessFileRow, readable?: boolean): RequiredDrawingFileInput {
  return {
    id: row.id,
    fileName: row.file_name,
    fileExt: row.file_ext,
    fileSize: row.file_size,
    contentHash: row.content_hash,
    role: row.role,
    isPrimary: row.is_primary,
    ...(readable === undefined ? {} : { readable })
  };
}

async function verifyPdfObject(row: DrawingWorkReadinessFileRow) {
  if (row.file_ext.toLowerCase() !== "pdf" || !row.storage_key || !row.content_hash) return false;
  try {
    const pointer = storagePointerFromRecord(row as Parameters<typeof storagePointerFromRecord>[0]);
    const bytes = await createFileStorageServiceForPointer(pointer).readObject(pointer.key);
    return bytes.byteLength === Number(row.file_size)
      && crypto.createHash("sha256").update(bytes).digest("hex") === row.content_hash.toLowerCase()
      && await (await import("@/lib/drawing-pdf-validity")).isReadableDrawingPdf(bytes);
  } catch {
    return false;
  }
}

async function drawingRecognitionSubmissionSnapshot(client: AsyncDatabaseClient, input: {
  companyId: string;
  drawingId: string;
  revisionId: string;
  sourceAssetIds: string[];
  engineeringSources: Array<{source_role:string;content_hash:string | null}>;
  hasPdf: boolean;
}) {
  const sessions = await client.query<{ evidence_origin_session_id?:string; source_set_fingerprint?:string; batch_deadline?:string; batch_end?:string; id: string; status: string; warning_count: number | string; error_code: string | null; error_summary: string | null; updated_at: string }>(
    `SELECT *
       FROM drawing_recognition_sessions
      WHERE company_id = :companyId AND drawing_id = :drawingId
        AND drawing_revision_id = :revisionId
        AND source_context_type = 'drawing_revision' AND source_context_id = :revisionId
      ORDER BY created_at DESC, id DESC`, input
  );
  const expected = [...new Set(input.sourceAssetIds)].sort();
  let selected: typeof sessions[number] | null = null;
  const current = engineeringSourceFingerprint(input.engineeringSources);
  for (const session of sessions) {
    if (session.status === "cancelled" || session.batch_deadline && !session.batch_end) continue;
    if (session.batch_deadline || session.evidence_origin_session_id) {
      if (session.source_set_fingerprint === current) {
        selected = session;
        break;
      }
      continue;
    }
    const sources = await client.query<{ file_asset_id: string }>(
      `SELECT file_asset_id FROM drawing_recognition_sources WHERE company_id = :companyId AND session_id = :sessionId ORDER BY file_asset_id`,
      { companyId: input.companyId, sessionId: session.id }
    );
    const actual = [...new Set(sources.map((source) => source.file_asset_id))].sort();
    if (expected.length === actual.length && expected.every((id, index) => id === actual[index])) {
      selected = session;
      break;
    }
  }
  const adapters = selected ? await client.query<{
    source_id: string; adapter_code: string; status: string; diagnostics_json: unknown; completed_at: string | Date | null;
  }>(
    `SELECT source_id, adapter_code, status, diagnostics_json, completed_at
       FROM drawing_recognition_adapter_results
      WHERE company_id = :companyId AND session_id = :sessionId
      ORDER BY completed_at DESC, id DESC`,
    { companyId: input.companyId, sessionId: selected.evidence_origin_session_id ?? selected.id }
  ) : [];
  const pdfAdapter = adapters.find(adapter => adapter.adapter_code === 'browser-pdf-ocr.v1');
  // Preserve display values from the exact matching session independently of
  // formalization. These candidates never confer authority to update a Part.
  const fields = selected ? await client.query<{
    field_key: string | null; field_label: string; proposed_value: string | null; review_state: string;
  }>(
    `SELECT field_key, field_label, proposed_value, review_state FROM drawing_recognition_candidates
      WHERE company_id = :companyId AND session_id = :sessionId ORDER BY sort_order, id`,
    { companyId: input.companyId, sessionId: selected.id }
  ) : [];
  return {
    fields,
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    sessionId: selected?.id ?? null,
    status: selected?.status ?? "not_started",
    warningCount: Number(selected?.warning_count ?? 0),
    errorCode: selected?.error_code ?? null,
    errorSummary: selected?.error_summary ?? null,
    sourceAssetIds: expected,
    adapters: adapters.map(adapter => ({ ...adapter,
      completed_at: adapter.completed_at instanceof Date ? adapter.completed_at.toISOString() : adapter.completed_at })),
    pdf: { provided: input.hasPdf, adapterStatus: !input.hasPdf ? "not_applicable" : pdfAdapter?.status ?? (selected ? "pending" : "not_started") }
  };
}

async function returnDrawingRdVoidReview(tx: AsyncDatabaseClient,
  review: PdmWorkReviewRequestRecord, reviews: PdmWorkReviewAsyncRepository, actorId?: string) {
  await reviews.appendTrace(tx, review);
  await tx.execute(`UPDATE canonical_workbench_states SET handling = 'none',
    row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
    WHERE company_id = :companyId AND branch_id = :branchId
      AND handling = 'review_owner'`, review);
  await reviews.recordTerminalReceipt(tx, review,
    actorId ? { actorId, decision: "return_for_correction" } : undefined);
  await tx.execute(`DELETE FROM pdm_work_review_requests
    WHERE id = :id AND company_id = :companyId`, review);
  return { acknowledged: true as const };
}

async function approveDrawingRdVoidReview(tx: AsyncDatabaseClient,
  review: PdmWorkReviewRequestRecord, reviews: PdmWorkReviewAsyncRepository,
  expectedBasisHash: string, actorId?: string) {
  const current = await tx.queryOne<{
    drawing_id: string; branch_id: string; revision_id: string; revision: string;
    branch_status: string; latest_approved_revision_id: string | null;
  }>(`SELECT state.canonical_entity_id AS drawing_id, state.branch_id,
            state.revision_id, revision.revision, branch.status AS branch_status,
            branch.latest_approved_revision_id
       FROM canonical_workbench_states state
       JOIN drawing_rd_branches branch
         ON branch.id = state.branch_id AND branch.company_id = state.company_id
       JOIN drawing_revisions revision
         ON revision.id = state.revision_id AND revision.company_id = state.company_id
      WHERE state.company_id = :companyId AND state.branch_id = :branchId
        AND state.canonical_entity_id = :canonicalEntityId
        AND state.entity_type = 'drawing' AND state.data_layer = 'drawing_rd'
        AND state.handling = 'system' AND state.work_id IS NULL`, review);
  const currentBasis = current ? { drawingId: current.drawing_id,
    branchId: current.branch_id, revisionId: current.revision_id,
    revision: current.revision } : null;
  if (!current || current.branch_status !== "open" ||
      current.latest_approved_revision_id !== current.revision_id ||
      dev087RequestHash(currentBasis) !== expectedBasisHash) {
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT",
      "資料已改變，請退回修改後重新送審", 409);
  }
  await tx.execute(`UPDATE drawing_rd_branches SET status = 'historical',
    closed_reason = 'latest_rd_voided', closed_at = CURRENT_TIMESTAMP,
    row_version = row_version + 1
    WHERE id = :branchId AND company_id = :companyId AND status = 'open'`, review);
  await tx.execute(`UPDATE drawing_revisions SET lifecycle_state = 'superseded',
    superseded_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE id = (SELECT latest_approved_revision_id FROM drawing_rd_branches
      WHERE id = :branchId AND company_id = :companyId)
      AND company_id = :companyId`, review);
  await tx.execute(`DELETE FROM canonical_workbench_states
    WHERE company_id = :companyId AND branch_id = :branchId`, review);
  await tx.execute(`UPDATE pdm_workbench_aggregates
    SET open_branch_count = open_branch_count - 1,
      row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
    WHERE company_id = :companyId AND entity_type = 'drawing'
      AND canonical_entity_id = :canonicalEntityId AND open_branch_count > 0`, review);
  await reviews.recordTerminalReceipt(tx, review,
    actorId ? { actorId, decision: "approve" } : undefined);
  await tx.execute(`DELETE FROM pdm_work_review_requests
    WHERE id = :id AND company_id = :companyId`, review);
  return { acknowledged: true as const };
}

export class DrawingRevisionWorkService {
  constructor(private readonly client: AsyncDatabaseClient = getAsyncDatabaseClient()) {}
  private verify(actor: DrawingRevisionActor, token: string) { return verifyCanonicalWorkbenchCommandContract(this.client, { companyId: actor.companyId, actorId: actor.id, token }); }

  private async requirePrincipalCapability(verified: VerifiedPrincipalRequest,
    permissionCode: string, capability?: ReadPrincipalRouteCapability) {
    if (this.client.kind !== "postgres" || this.client.transactionScope !== "postgres" ||
        !["jenfu.ai-pdm-session.v2", "jenfu.ai-pdm-session.v3"].includes(verified.session.contractVersion)) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
    }
    const decision = capability
      ? capability(this.client, verified, permissionCode, "drawing")
      : (await evaluatePrincipalWorkspacePermissionsInSnapshot(this.client,
        verified, [{ permissionKind: "action", permissionCode, resourceGroup: "drawing" }]))[0];
    if (!decision?.allowed) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
    }
    return {
      companyId: verified.profile.companyId,
      profileId: verified.profile.pdmUserId,
      // Legacy domain adapter: the verified action already includes its scope.
      canEditNonOwned: true
    };
  }

  async read(workId: string, actor: DrawingRevisionActor) {
    return this.readForProfile(workId, { profileId: actor.id,
      companyId: actor.companyId, canEditNonOwned: actor.canEditNonOwned });
  }

  async readPrincipal(workId: string, verified: VerifiedPrincipalRequest) {
    if (this.client.kind !== "postgres" || this.client.transactionScope !== "postgres" ||
        !["jenfu.ai-pdm-session.v2", "jenfu.ai-pdm-session.v3"].includes(verified.session.contractVersion)) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
    }
    const decisions = await drawingWorkReadPermissions(this.client, verified);
    const result = await this.readForProfile(workId, { profileId: verified.profile.pdmUserId,
      companyId: verified.profile.companyId,
      canEditNonOwned: true,
      principalCapabilities: {
        update: decisions[1]?.allowed === true,
        submit: decisions[2]?.allowed === true,
        cancel: decisions[3]?.allowed === true
      } });
    if (result.data.targetKind !== "formal" || !result.data.changeImpactRequired) return result;
    const rows = await jointRows(this.client,verified,result.data.entityId);
    if(!rows.length) {
      delete result.data.payload.replacementPairs;
      delete result.data.payload.jointParts;
      delete result.data.payload.jointSummary;
      return result;
    }
    const estimates = await estimateReplacements(this.client,verified.profile.companyId,result.data.entityId,rows.length);
    const common = await readRevisionCommonFields(this.client,verified.profile.companyId,result.data.entityId,result.data.revisionId);
    return {...result,data:{...result.data,jointRows:rows,estimates,common}};
  }

  private async readForProfile(workId: string, actor: {
    profileId: string; companyId: string; canEditNonOwned: boolean;
    principalCapabilities?: { update: boolean; submit: boolean; cancel: boolean };
  }) {
    const repository = new DrawingRevisionWorkAsyncRepository(this.client); const work = await repository.readWork(this.client, actor.companyId, workId);
    if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料不存在", 404);
    if (work.owner_user_id !== actor.profileId && !actor.canEditNonOwned) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
    }
    const basis = await repository.resolveWorkBasis(this.client, work);
    const interactionState = interaction(basis.basisState, work.handling);
    const capabilities = actor.principalCapabilities;
    const permittedInteraction = capabilities ? {
      ...interactionState,
      canMutateContent: interactionState.canMutateContent && capabilities.update,
      canSubmit: interactionState.canSubmit && capabilities.submit,
      canCancel: interactionState.canCancel && capabilities.cancel,
      canApprove: false,
      canReturn: false
    } : interactionState;
    const [drawing, files, relationMatrix] = await Promise.all([
      this.client.queryOne(`SELECT drawing.drawing_number AS code, drawing.purpose_code,
        COALESCE(NULLIF(TRIM(root.core_name), ''), drawing.purpose_description) AS name
        FROM drawings drawing LEFT JOIN part_roots root ON root.id=drawing.part_root_id AND root.company_id=drawing.company_id
        WHERE drawing.id = :drawingId AND drawing.company_id = :companyId`, { drawingId: work.drawing_id, companyId: actor.companyId }),
      this.client.query<DrawingWorkReadinessFileRow & { display_name: string; drawing_revision_id: string; current_revision_upload: number }>(`SELECT binding.file_binding_id AS id, file.source_file_asset_id, file.display_name, file.description, file.role,
          file.drawing_revision_id, file.is_primary, asset.file_name, asset.file_ext, asset.mime_type, asset.file_size,
          asset.content_hash,
          CASE WHEN file.drawing_revision_id = :revisionId THEN 1 ELSE 0 END AS current_revision_upload
        FROM drawing_revision_work_files binding JOIN drawing_revision_files file ON file.id = binding.file_binding_id
        JOIN file_assets asset ON asset.id = file.source_file_asset_id
        WHERE binding.work_id = :workId AND file.removed_at IS NULL AND asset.deleted_at IS NULL
        ORDER BY binding.ordinal, binding.file_binding_id`, { workId, revisionId: work.revision_id }),
      drawingRelationMatrix(this.client, actor.companyId, work.drawing_id, actor.profileId)
    ]);
    const targetKind: DrawingRevisionTargetKind = Number(work.target_minor) === 0 ? "formal" : "research";
    const currentFiles = files.filter((file) => Boolean(file.current_revision_upload));
    const fileReadiness = evaluateDrawingRevisionFileReadiness(currentFiles.map((file) => readinessFile(file)), targetKind);
    const raw = sanitizeDrawingRevisionWorkPayload(typeof work.proposed_payload === "string" ? JSON.parse(work.proposed_payload) : work.proposed_payload);
    const changeImpactInput = {
      companyId: actor.companyId,
      drawingId: work.drawing_id,
      revisionId: work.revision_id,
      predecessorRevisionId: work.predecessor_revision_id,
      releasedPartsOnly: targetKind === "research"
    };
    let changeImpactReset = false;
    let changeImpactProjection: DrawingChangeImpactProjection;
    try {
      changeImpactProjection = await hydrateDrawingChangeImpactForWork(this.client, { ...changeImpactInput, impact: raw.changeImpact });
    } catch (error) {
      if (!(error instanceof CanonicalWorkbenchError) || error.code !== "DRAWING_CHANGE_IMPACT_SNAPSHOT_STALE") throw error;
      changeImpactProjection = await hydrateDrawingChangeImpactForWork(this.client, { ...changeImpactInput, impact: null });
      changeImpactReset = true;
    }
    if (changeImpactProjection.changeImpactRequired && changeImpactProjection.changeImpact) raw.changeImpact = changeImpactProjection.changeImpact;
    else delete raw.changeImpact;
    const { drawingId: _drawingId, revisionId: _revisionId, predecessorRevisionId: _predecessorRevisionId, ...payload } = raw;
    const assemblyPackage=await assemblySubmitAvailability(this.client,work);
    const releaseParts = targetKind === "formal"
      ? await readDrawingReleaseParts(this.client, actor.companyId, work.drawing_id)
      : undefined;
    permittedInteraction.canSubmit=permittedInteraction.canSubmit&&assemblyPackage.canSubmit;
    return { data: { entityType: "drawing" as const, entityId: work.drawing_id, workId: work.id, revisionId: work.revision_id, revision: work.target_label, targetKind, fileReadiness, rowVersion: Number(work.row_version), payload, identity: drawing, files, relationMatrix, assemblyPackage, releaseParts, changeImpactRequired: changeImpactProjection.changeImpactRequired, changeImpactReset, relatedParts: changeImpactProjection.relatedParts, affectedParts: changeImpactProjection.affectedParts, readonly: !permittedInteraction.canMutateContent, interaction: permittedInteraction }, meta: { contractToken: await issueCanonicalWorkbenchContract(this.client, { companyId: actor.companyId, actorId: actor.profileId }), correlationId: crypto.randomUUID() } };
  }

  async targets(drawingId: string, sourceRowKey: string, actor: DrawingRevisionActor) {
    allow(actor.permissions.create);
    return this.targetsForProfile(drawingId, sourceRowKey,
      { companyId: actor.companyId, profileId: actor.id });
  }

  async targetsPrincipal(drawingId: string, sourceRowKey: string, verified: VerifiedPrincipalRequest) {
    const profile = await this.requirePrincipalCapability(verified, "numbering.workspace.create");
    return this.targetsForProfile(drawingId, sourceRowKey, profile);
  }

  private async targetsForProfile(drawingId: string, sourceRowKey: string, profile: {
    companyId: string; profileId: string;
  }) {
    const rowId = parseCanonicalRowKey(sourceRowKey); const repository = new DrawingRevisionWorkAsyncRepository(this.client); const source = await repository.readSourceState(this.client, profile.companyId, rowId);
    if (!source || source.drawing_id !== drawingId || source.handling !== "none" || source.work_id) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "重新讀取目前資料", 409);
    const candidates = await repository.listCandidates(this.client, source); const basisState = deriveDrawingRevisionBasis({ dataLayer: source.data_layer, baseProductionRevisionId: source.base_production_revision_id, currentProductionRevisionId: source.current_production_revision_id }); const contractToken = await issueCanonicalWorkbenchContract(this.client, { companyId: profile.companyId, actorId: profile.profileId });
    const revision = parseCanonicalRevision(source.revision);
    const currentTuple = source.current_production_revision ? parseCanonicalRevision(source.current_production_revision) : null;
    const major = currentTuple?.major ?? 0;
    const targets = candidates.map((candidate) => ({ kind: candidate.kind, label: candidate.kind === "production" ? `正式版 ${candidate.target.label}` : `研發版 ${candidate.target.label}`, target: candidate.target, enabled: basisState !== "stale" && candidate.enabled, reason: basisState === "stale" ? "量產基準已更新，不能沿用這個分支進版" : candidate.reason, candidateToken: basisState === "stale" || !candidate.enabled ? null : issueDrawingRevisionTargetToken({ companyId: profile.companyId, actorId: profile.profileId, drawingId, sourceRowId: rowId, sourceRowVersion: source.row_version, basisState, target: candidate.target }) }));
    return { data: { source: { rowKey: `cw_${rowId}`, rowVersion: source.row_version, revision, basisState }, basisState, manualRule: { enabled: basisState !== "stale", major: basisState === "stale" ? null : major, minExclusive: basisState === "stale" ? null : revision.minor, maxInclusive: 2_147_483_647, reason: basisState === "stale" ? "stale分支不可建立新工作，請從目前正式版重新開始" : null }, candidates: basisState === "stale" ? [] : targets, recovery: basisState === "stale" && source.current_production_row_id ? { label: "從目前正式版建立新工作", targetsHref: `/api/pdm/drawings/${encodeURIComponent(drawingId)}/revision-targets?sourceRowKey=${encodeURIComponent(`cw_${source.current_production_row_id}`)}` } : null }, meta: { contractToken, correlationId: crypto.randomUUID() } };
  }

  async create(drawingId: string, rawInput: unknown, actor: DrawingRevisionActor, context: CommandContext) {
    allow(actor.permissions.create); await this.verify(actor, context.contractToken);
    const plan = await this.planCreate(drawingId, rawInput,
      { companyId: actor.companyId, profileId: actor.id }, context);
    const repository = new DrawingRevisionWorkAsyncRepository(this.client);
    return runDev087IdempotentCommand(this.client, { companyId: actor.companyId, actorId: actor.id, command: "drawing.create", idempotencyKey: context.idempotencyKey, request: plan.request, effectKey: plan.effectKey, correlationId: correlation(context.correlationId) }, (tx) => repository.create(tx, { companyId: actor.companyId, sourceRowId: plan.sourceRowId, ownerUserId: actor.id, expectedRowVersion: context.expectedRowVersion, target: plan.target, selectionMode: plan.selectionMode, requestedMinor: plan.requestedMinor }));
  }

  async createPrincipal(drawingId: string, rawInput: unknown,
    verified: VerifiedPrincipalRequest, context: CommandContext) {
    const profile = await this.requirePrincipalCapability(verified, "numbering.workspace.create");
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId: profile.companyId, actorId: profile.profileId, token: context.contractToken });
    const plan = await this.planCreate(drawingId, rawInput, profile, context);
    return runPrincipalDev087Command(this.client, verified, {
      command: "drawing.create", idempotencyKey: context.idempotencyKey,
      request: plan.request, effectKey: plan.effectKey,
      correlationId: correlation(context.correlationId)
    }, (tx) => new DrawingRevisionWorkAsyncRepository(tx).create(tx, {
      companyId: profile.companyId, sourceRowId: plan.sourceRowId, assemblyActor: principalJobInitiatorFromVerifiedRequest(verified),
      ownerUserId: profile.profileId, expectedRowVersion: context.expectedRowVersion,
      target: plan.target, selectionMode: plan.selectionMode,
      requestedMinor: plan.requestedMinor
    }));
  }

  private async planCreate(drawingId: string, rawInput: unknown, profile: {
    companyId: string; profileId: string;
  }, context: CommandContext) {
    const input = parseCreateSelection(rawInput); const sourceRowId = parseCanonicalRowKey(input.sourceRowKey); const repository = new DrawingRevisionWorkAsyncRepository(this.client); const source = await repository.readSourceState(this.client, profile.companyId, sourceRowId); if (!source || source.drawing_id !== drawingId) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "重新讀取目前資料", 409);
    const basisState = deriveDrawingRevisionBasis({ dataLayer: source.data_layer, baseProductionRevisionId: source.base_production_revision_id, currentProductionRevisionId: source.current_production_revision_id });
    let target: RevisionTuple;
    let requestedMinor: number | null = null;
    if (input.selectionMode === "recommended") {
      const candidate = verifyDrawingRevisionTargetToken(input.candidateToken, { companyId: profile.companyId, actorId: profile.profileId, drawingId, sourceRowId, sourceRowVersion: context.expectedRowVersion });
      if (candidate.basisState !== basisState) throw new CanonicalWorkbenchError("DRAWING_PRODUCTION_BASE_STALE", "量產基準已更新，請重新取得可用版次", 409);
      target = candidate.target;
    } else {
      requestedMinor = input.requestedMinor;
      const candidates = await repository.listCandidates(this.client, source);
      const rd = candidates.find((candidate) => candidate.kind === "rd");
      if (!rd) throw new CanonicalWorkbenchError("DRAWING_PRODUCTION_BASE_STALE", "量產基準已更新，請從目前正式版重新開始", 409);
      target = { major: rd.target.major, minor: requestedMinor, label: `${rd.target.major}.${requestedMinor}` };
    }
    return { sourceRowId, target, selectionMode: input.selectionMode, requestedMinor,
      request: { drawingId, sourceRowId, selectionMode: input.selectionMode,
        target: input.selectionMode === "recommended" ? target : null,
        requestedMinor, expectedRowVersion: context.expectedRowVersion },
      effectKey: input.selectionMode === "manual_minor"
        ? `drawing:${drawingId}:source:${sourceRowId}:v${context.expectedRowVersion}:manual:${requestedMinor}`
        : `drawing:${drawingId}:${target.major}.${target.minor}` };
  }

  async update(workId: string, value: unknown, actor: DrawingRevisionActor, context: CommandContext) {
    allow(actor.permissions.update); await this.verify(actor, context.contractToken); const repository = new DrawingRevisionWorkAsyncRepository(this.client); const work = await repository.readWork(this.client, actor.companyId, workId); if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料不存在", 404); edit(actor, work.owner_user_id); const payload = validateDrawingPayload(value);
    const original=sanitizeDrawingRevisionWorkPayload(typeof work.proposed_payload==="string" ? JSON.parse(work.proposed_payload) : work.proposed_payload);
    if (original.jointParts || original.replacementPairs || payload.jointEdits || payload.jointParts || payload.replacementPairs)
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST","同案修改須使用圖面工作區",403);
    delete payload.recognitionPartSelection;
    if (work.predecessor_revision_id === null) {
      if (Object.prototype.hasOwnProperty.call(payload, "changeImpact")) throw new CanonicalWorkbenchError("DRAWING_FFF_NOT_APPLICABLE", "首版工作不可寫入 FFF 判定", 422);
      delete payload.changeImpact;
    } else {
      payload.changeImpact = await validateDrawingChangeImpactForWork(this.client, { companyId: actor.companyId, drawingId: work.drawing_id, revisionId: work.revision_id, predecessorRevisionId: work.predecessor_revision_id, releasedPartsOnly: Number(work.target_minor) > 0, impact: payload.changeImpact, mode: "draft" });
      if (!payload.changeImpact) delete payload.changeImpact;
    }
    return runDev087IdempotentCommand(this.client, { companyId: actor.companyId, actorId: actor.id, command: "drawing.update", idempotencyKey: context.idempotencyKey, request: { workId, expectedRowVersion: context.expectedRowVersion, payload }, effectKey: `drawing-work:${workId}:update`, correlationId: correlation(context.correlationId) }, (tx) => repository.update(tx, { companyId: actor.companyId, workId, expectedRowVersion: context.expectedRowVersion, payload: keepRecognitionPartSelection(payload, work.proposed_payload) }));
  }

  async updatePrincipal(workId: string, value: unknown,
    verified: VerifiedPrincipalRequest, context: CommandContext) {
    const profile = await this.requirePrincipalCapability(verified, "numbering.workspace.update");
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId: profile.companyId, actorId: profile.profileId, token: context.contractToken });
    const payload = validateDrawingPayload(value);
    delete payload.recognitionPartSelection;
    const finishEditing=payload.finishEditing===true;
    delete payload.finishEditing;
    delete payload.jointSummary;
    const edits = payload.jointEdits;
    const changes = jointRefs(edits);
    delete payload.jointEdits;
    delete payload.jointParts;
    delete payload.replacementPairs;
    return runPrincipalDev087Command(this.client, verified, {
      command: "drawing.update", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion, payload,
        finishEditing, joint:changes.map((ref,i)=>({...ref,replace:(edits as Record<string,unknown>[])[i].replace,fields:(edits as Record<string,unknown>[])[i].fields})) },
      effectKey: `drawing-work:${workId}:update`, correlationId: correlation(context.correlationId)
    }, async (tx) => {
      const repository = new DrawingRevisionWorkAsyncRepository(tx);
      const locked = await repository.readWork(tx, profile.companyId, workId, true);
      if (!locked) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料不存在", 404);
      if (locked.owner_user_id !== profile.profileId && !profile.canEditNonOwned) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
      }
      await new WorkbenchEditLease(tx).assert({ companyId: profile.companyId, kind: "drawing", workId }, verified, context.proof);
      if (locked.predecessor_revision_id === null) {
        if (Object.prototype.hasOwnProperty.call(payload, "changeImpact")) {
          throw new CanonicalWorkbenchError("DRAWING_FFF_NOT_APPLICABLE", "首版工作不可寫入 FFF 判定", 422);
        }
        delete payload.changeImpact;
      } else {
        payload.changeImpact = await validateDrawingChangeImpactForWork(tx, {
          companyId: profile.companyId, drawingId: locked.drawing_id,
          revisionId: locked.revision_id,
          predecessorRevisionId: locked.predecessor_revision_id,
          releasedPartsOnly: Number(locked.target_minor) > 0, impact: payload.changeImpact, mode: "draft"
        });
        if (!payload.changeImpact) delete payload.changeImpact;
      }
      const stored = sanitizeDrawingRevisionWorkPayload(typeof locked.proposed_payload==="string" ? JSON.parse(locked.proposed_payload) : locked.proposed_payload);
      if (changes.length && (!locked.predecessor_revision_id || Number(locked.target_minor)!==0))
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST","僅正式進版可同案修改料號",422);
      const pairs = (stored.replacementPairs ?? []) as ReplacementPair[];
      const refs = await saveJointParts(tx,verified,locked.drawing_id,stored.jointParts,edits,pairs);
      if (pairs.length) payload.replacementPairs=pairs;
      if (locked.predecessor_revision_id && Number(locked.target_minor)===0 && payload.changeImpact) {
        const impact=payload.changeImpact as import("./drawing-change-impact").DrawingChangeImpact;
        if (pairs.length && ![impact.formState,impact.fitState,impact.functionState].includes("confirmed_impact"))
          throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST","請先取消已指定的換號",422);
        const replacements=pairs.map(pair=>({sourcePartNumberId:pair.sourcePartNumberId,reservedPartNumber:pair.number,
          itemType:pair.sourceFields.itemKind==="purchased" ? "purchased" as const : "self_made" as const,
          detectedPartNumber:null,correctedPartNumber:null,attachmentSnapshot:null}));
        payload.changeImpact={...impact,replacement:replacements[0] ?? null,replacements};
      }
      if (refs.length) payload.jointParts=refs;
      const result=await repository.update(tx, { companyId: profile.companyId, workId,
        expectedRowVersion: context.expectedRowVersion, payload: keepRecognitionPartSelection(payload, locked.proposed_payload) });
      if(finishEditing && context.proof) await new WorkbenchEditLease(tx).release(
        {companyId:profile.companyId,kind:"drawing",workId},verified,context.proof);
      return result;
    });
  }

  async uploadFile(workId: string, input: { file: unknown; displayName?: unknown; description?: unknown; purpose?: unknown }, actor: DrawingRevisionActor, context: CommandContext) {
    return uploadDrawingRevisionWorkFile({ client: this.client, workId, ...input, actor, context });
  }

  async uploadFilePrincipal(workId: string,
    input: { file: unknown; displayName?: unknown; description?: unknown; purpose?: unknown },
    token: string, request: Request, context: CommandContext) {
    return uploadDrawingRevisionWorkFilePrincipal({
      client: this.client, token, request, workId, ...input, context
    });
  }

  async removeFile(workId: string, fileBindingId: string, actor: DrawingRevisionActor, context: CommandContext) {
    allow(actor.permissions.update);
    await this.verify(actor, context.contractToken);
    const repository = new DrawingRevisionWorkAsyncRepository(this.client);
    const work = await repository.readWork(this.client, actor.companyId, workId);
    if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料不存在", 404);
    edit(actor, work.owner_user_id);
    const storage = createFileStorageService();
    let storageKeyToRemove: string | null = null;
    const result = await runDev087IdempotentCommand(this.client, {
      companyId: actor.companyId,
      actorId: actor.id,
      command: "drawing.file.remove",
      idempotencyKey: context.idempotencyKey,
      request: { workId, fileBindingId, expectedRowVersion: context.expectedRowVersion },
      effectKey: `drawing-work:${workId}:file-remove:${fileBindingId}`,
      correlationId: correlation(context.correlationId)
    }, async (tx) => {
      const outcome = await this.applyFileRemoval(tx, workId, fileBindingId,
        actor.companyId, actor.id, context.expectedRowVersion, actor.canEditNonOwned);
      storageKeyToRemove = outcome.storageKey;
      return outcome.result;
    });
    if (storageKeyToRemove) {
      try { await storage.deleteObject(storageKeyToRemove); } catch { /* DB tombstone remains authoritative; cleanup evidence records retry. */ }
    }
    return result;
  }

  async regenerateModelPreviewPrincipal(workId: string, fileBindingId: string, assetId: string,
    token: string, request: Request, context: CommandContext) {
    return withVerifiedJenfuPrincipalRequest(
      { ...(await principalRequestInput(token, request)), database: this.client }, async (tx, verified) => {
        const service = new DrawingRevisionWorkService(tx);
        const profile = await service.requirePrincipalCapability(verified,
          "numbering.workspace.update");
        await verifyCanonicalWorkbenchCommandContract(tx, {
          companyId: profile.companyId, actorId: profile.profileId,
          token: context.contractToken
        });
        return runPrincipalDev087Command(tx, verified, {
          command: "drawing.file.preview", idempotencyKey: context.idempotencyKey,
          request: { workId, fileBindingId, assetId, expectedRowVersion: context.expectedRowVersion },
          effectKey: `drawing-work:${workId}:file-preview:${fileBindingId}`,
          correlationId: correlation(context.correlationId)
        }, async (commandTx) => {
          const { companyId, profileId } = profile;
          const { locked } = await service.requireEditableFileWork(commandTx, workId, companyId, profileId,
            context.expectedRowVersion, profile.canEditNonOwned, { verified, proof: context.proof });
          const file = await commandTx.queryOne<{ linked_entity_type: string; role: string }>(
            `SELECT asset.linked_entity_type, file.role FROM drawing_revision_work_files binding
              JOIN drawing_revision_files file ON file.id=binding.file_binding_id AND file.company_id=:companyId
              JOIN file_assets asset ON asset.id=file.source_file_asset_id
              WHERE binding.work_id=:workId AND binding.file_binding_id=:fileBindingId
                AND file.drawing_revision_id=:revisionId AND asset.id=:assetId AND file.role='cad_3d'
                AND file.removed_at IS NULL AND asset.deleted_at IS NULL`,
            { companyId, workId, fileBindingId, assetId, revisionId: locked.revision_id });
          if (!file) throw new CanonicalWorkbenchError("DRAWING_REVISION_FILE_NOT_FOUND", "找不到本版模型", 404);
          const denied = await authorizeDynamicResourceCapabilityInSnapshot(commandTx, verified,
            canonicalCapabilityGroups(file.linked_entity_type, file.role), "download");
          if (denied) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權下載模型", 403);
          const [job] = await ensureAutomaticPreviewJobsForSourceAssetsAsync(commandTx, {
            companyId, actorUserId: profileId, sourceFileAssetIds: [assetId], requireQueued: true,
            regenerateModel: true, principalInitiator: principalJobInitiatorFromVerifiedRequest(verified)
          });
          if (job?.disposition !== "queued" || !job.jobId) {
            throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST",
              job?.disposition === "active" ? "模型預覽已在處理中" : "目前無法重建這份預覽", 409);
          }
          return { jobId: job.jobId };
        });
      }, { readOnly: false, isolationLevel: "serializable" });
  }

  private async requireEditableFileWork(tx: AsyncDatabaseClient, workId: string, companyId: string, actorId: string,
    expectedRowVersion: number, canEditNonOwned: boolean, editor?: {verified: VerifiedPrincipalRequest; proof?: WorkbenchEditProof | null}) {
    const repository = new DrawingRevisionWorkAsyncRepository(tx);
    const locked = await repository.readWork(tx, companyId, workId, true);
    if (!locked || Number(locked.row_version) !== expectedRowVersion || locked.handling !== "owner") {
      throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "重新讀取目前資料", 409);
    }
    if (locked.owner_user_id !== actorId && !canEditNonOwned) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
    }
    if (editor) await new WorkbenchEditLease(tx).assert({ companyId, kind: "drawing", workId }, editor.verified, editor.proof);
    await assertRecognitionFilesUnlocked(tx, companyId, workId);
    await repository.assertWorkMutationBasis(tx, locked);
    return { repository, locked };
  }

  async removeFilePrincipal(workId: string, fileBindingId: string,
    token: string, request: Request, context: CommandContext) {
    let storageKeyToRemove: string | null = null;
    const result = await withVerifiedJenfuPrincipalRequest(
      { ...(await principalRequestInput(token, request)), database: this.client }, async (tx, verified) => {
        const service = new DrawingRevisionWorkService(tx);
        const profile = await service.requirePrincipalCapability(verified,
          "numbering.workspace.update");
        await verifyCanonicalWorkbenchCommandContract(tx, {
          companyId: profile.companyId, actorId: profile.profileId,
          token: context.contractToken
        });
        return runPrincipalDev087Command(tx, verified, {
          command: "drawing.file.remove", idempotencyKey: context.idempotencyKey,
          request: { workId, fileBindingId, expectedRowVersion: context.expectedRowVersion },
          effectKey: `drawing-work:${workId}:file-remove:${fileBindingId}`,
          correlationId: correlation(context.correlationId)
        }, async (commandTx) => {
          const outcome = await service.applyFileRemoval(commandTx, workId,
            fileBindingId, profile.companyId, profile.profileId,
            context.expectedRowVersion, profile.canEditNonOwned, {verified, proof: context.proof});
          storageKeyToRemove = outcome.storageKey;
          return outcome.result;
        });
      }, { readOnly: false, isolationLevel: "serializable" });
    if (storageKeyToRemove) {
      try { await createFileStorageService().deleteObject(storageKeyToRemove); }
      catch { /* DB tombstone remains authoritative; cleanup evidence records retry. */ }
    }
    return result;
  }

  private async applyFileRemoval(tx: AsyncDatabaseClient, workId: string,
    fileBindingId: string, companyId: string, actorId: string,
    expectedRowVersion: number, canEditNonOwned: boolean, editor?: {verified: VerifiedPrincipalRequest; proof?: WorkbenchEditProof | null}) {
    const { repository, locked } = await this.requireEditableFileWork(tx, workId, companyId, actorId,
      expectedRowVersion, canEditNonOwned, editor);
    const binding = await tx.queryOne<{
      file_binding_id: string; drawing_revision_id: string;
      source_file_asset_id: string; storage_key: string | null;
      linked_entity_type: string | null; linked_entity_id: string | null;
    }>(`SELECT binding.file_binding_id, file.drawing_revision_id, file.source_file_asset_id, asset.storage_key,
              asset.linked_entity_type, asset.linked_entity_id
         FROM drawing_revision_work_files binding
         JOIN drawing_revision_files file ON file.id = binding.file_binding_id AND file.company_id = :companyId
         JOIN file_assets asset ON asset.id = file.source_file_asset_id
        WHERE binding.work_id = :workId AND binding.file_binding_id = :fileBindingId
          AND file.removed_at IS NULL AND asset.deleted_at IS NULL`,
      { companyId, workId, fileBindingId });
    if (!binding) throw new CanonicalWorkbenchError("DRAWING_REVISION_FILE_NOT_FOUND", "檔案不存在或已移除", 404);
    if (binding.drawing_revision_id !== locked.revision_id) {
      throw new CanonicalWorkbenchError("DRAWING_REVISION_FILE_REFERENCE_LOCKED", "前版參考檔不可從目前工作移除", 409);
    }
    await tx.execute(`DELETE FROM drawing_revision_work_files WHERE work_id = :workId AND file_binding_id = :fileBindingId`, { workId, fileBindingId });
    await tx.execute(`UPDATE drawing_revision_files SET removed_at = CURRENT_TIMESTAMP, removed_by = :actorId, updated_at = CURRENT_TIMESTAMP WHERE id = :fileBindingId AND company_id = :companyId AND removed_at IS NULL`, { fileBindingId, companyId, actorId });
    const ownsFileAsset = binding.linked_entity_type === "drawing_revision" && binding.linked_entity_id === locked.revision_id;
    if (ownsFileAsset) {
      await tx.execute(`UPDATE file_assets SET deleted_at = CURRENT_TIMESTAMP, deleted_by = :actorId, deleted_reason = 'drawing_revision_work_file_removed', updated_at = CURRENT_TIMESTAMP WHERE id = :fileAssetId AND linked_entity_type = 'drawing_revision' AND linked_entity_id = :revisionId AND deleted_at IS NULL`, { fileAssetId: binding.source_file_asset_id, revisionId: locked.revision_id, actorId });
    }
    await tx.execute(`UPDATE drawing_revision_works SET row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = :workId AND company_id = :companyId AND row_version = :expectedRowVersion`, { workId, companyId, expectedRowVersion });
    await tx.execute(`UPDATE canonical_workbench_states SET row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP WHERE company_id = :companyId AND work_id = :workId AND handling = 'owner'`, { companyId, workId });
    await repository.assertWorkFileSnapshot(tx, locked);
    return { result: { workId, fileBindingId, rowVersion: expectedRowVersion + 1, removed: true },
      storageKey: ownsFileAsset ? binding.storage_key : null };
  }

  async submit(workId: string, actor: DrawingRevisionActor, context: CommandContext) {
    allow(actor.permissions.submit); await this.verify(actor, context.contractToken); const repository = new DrawingRevisionWorkAsyncRepository(this.client); const work = await repository.readWork(this.client, actor.companyId, workId); if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料不存在", 404); edit(actor, work.owner_user_id);
    return runDev087IdempotentCommand(this.client, { companyId: actor.companyId, actorId: actor.id, command: "drawing.submit", idempotencyKey: context.idempotencyKey, request: { workId, expectedRowVersion: context.expectedRowVersion }, effectKey: `drawing-work:${workId}:review`, correlationId: correlation(context.correlationId) },
      (tx) => this.applySubmission(tx, workId, actor.companyId, context.expectedRowVersion, false));
  }

  async checkSubmissions(ids: string[], verified: VerifiedPrincipalRequest, capability: ReadPrincipalRouteCapability, fromEditor = false) {
    const profile = await this.requirePrincipalCapability(verified, "numbering.candidate.review.submit", capability);
    const tx = this.client;
    await drawingWorkReadPermissions(tx, verified);
    const works = await new DrawingRevisionWorkAsyncRepository(tx).readInspectionWorks(tx, profile.companyId, ids);
    const results: { workId: string; check?: DrawingCheck; error?: CanonicalWorkbenchError }[] = [];
    // Same read-only snapshot for the chunk. Never retain proposed snapshots or part work.
    for (const workId of ids) {
      const work = works.get(workId);
      try {
        if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "找不到工作資料", 404);
        const { eligibility } = await this.planSubmission(tx, workId, profile.companyId, Number(work.row_version), true,
          profile.profileId, profile.canEditNonOwned, verified, { inspectingWork: fromEditor ? {...work,editing:false} : work });
        results.push({ workId, check: eligibility });
      } catch (error) {
        if (error instanceof CanonicalWorkbenchError && error.status < 500) results.push({ workId, error });
        else throw error;

      }
    }
    return results;
  }

  async submitPrincipal(workId: string, verified: VerifiedPrincipalRequest,
    context: CommandContext & { fromSavedWork?: boolean }, capability?: ReadPrincipalRouteCapability) {
    const profile = await this.requirePrincipalCapability(verified,
      "numbering.candidate.review.submit", capability);
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId: profile.companyId, actorId: profile.profileId, token: context.contractToken });
    return runPrincipalDev087Command(this.client, verified, {
      command: "drawing.submit", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion },
      effectKey: `drawing-work:${workId}:review`, correlationId: correlation(context.correlationId)
    }, (tx) => this.applySubmission(tx, workId, profile.companyId,
      context.expectedRowVersion, true, profile.profileId,
      profile.canEditNonOwned, verified, context));
  }

  private async planSubmission(tx: AsyncDatabaseClient, workId: string,
    companyId: string, expectedRowVersion: number, principalOnly: boolean,
    principalOwnerId?: string, principalCanEditNonOwned = false, verified?: VerifiedPrincipalRequest,
    submission?: { proof?: WorkbenchEditProof | null; fromSavedWork?: boolean; checkedBasis?: string; inspectingWork?: DrawingWorkRow }) {
      const check = submission?.inspectingWork;
      const repository = new DrawingRevisionWorkAsyncRepository(tx);
      const inspecting = typeof check === "object";
      const locked = inspecting ? check : await repository.readWork(tx, companyId, workId, true);
      if (!locked) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "工作已變更，請重新檢查", 409);
      if (principalOnly && locked.owner_user_id !== principalOwnerId &&
          !principalCanEditNonOwned) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
      }
      if (check?.reviewing) throw new CanonicalWorkbenchError("WORKBENCH_ACTIVE_WORK_EXISTS", "審核中，請查看審核進度", 409);
      if (locked.handling !== "owner" || Number(locked.row_version) !== expectedRowVersion) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "工作已變更，請重新檢查", 409);
      if (check?.editing) throw new CanonicalWorkbenchError("WORKBENCH_EDIT_LOCK_REQUIRED", "編輯中，請先儲存並返回清單", 409);
      if (inspecting) await repository.assertWorkFileSnapshot(tx, check);
      const editScope = { companyId, kind: "drawing" as const, workId };
      const lease = new WorkbenchEditLease(tx);
      const submitProof = verified && !inspecting ? await lease.forTerminalCommand(editScope, verified,
        submission?.proof, submission?.fromSavedWork) : null;
      await repository.assertWorkMutationBasis(tx, locked, { inspect: inspecting });
      const storedPayload = typeof locked.proposed_payload === "string" ? JSON.parse(locked.proposed_payload) : locked.proposed_payload;
      const submittedPayload = validateDrawingPayload(storedPayload);
      if (locked.predecessor_revision_id === null) {
        delete submittedPayload.changeImpact;
      } else {
        submittedPayload.changeImpact = await validateDrawingChangeImpactForWork(tx, { companyId, drawingId: locked.drawing_id, revisionId: locked.revision_id, predecessorRevisionId: locked.predecessor_revision_id, releasedPartsOnly: Number(locked.target_minor) > 0, impact: submittedPayload.changeImpact, mode: "submit" });
        if (!submittedPayload.changeImpact) delete submittedPayload.changeImpact;
        if (Number(locked.target_minor) > 0) submittedPayload.fffScope = "released_parts";
      }
      const currentFiles = await tx.query<DrawingWorkReadinessFileRow>(`SELECT file.id, file.source_file_asset_id,
          asset.file_name, asset.file_ext, asset.mime_type, asset.file_size, asset.content_hash,
          asset.storage_provider, asset.original_path, asset.storage_bucket, asset.storage_key,
          asset.storage_generation, asset.storage_metageneration, file.role, file.is_primary
          FROM drawing_revision_work_files binding
          JOIN drawing_revision_files file ON file.id = binding.file_binding_id AND file.company_id = :companyId
          JOIN file_assets asset ON asset.id = file.source_file_asset_id
          WHERE binding.work_id = :workId AND file.drawing_revision_id = :revisionId
            AND file.removed_at IS NULL AND asset.deleted_at IS NULL
          ORDER BY binding.ordinal, binding.file_binding_id`, {
        companyId,
        workId,
        revisionId: locked.revision_id
      });
      const targetKind: DrawingRevisionTargetKind = Number(locked.target_minor) === 0 ? "formal" : "research";
      const readinessInputs = await Promise.all(currentFiles.map(async (file) => readinessFile(file,
        file.role !== "other" && file.file_ext.toLowerCase() === "pdf" ? await verifyPdfObject(file) : undefined)));
      try {
        assertDrawingRevisionFileReadiness(readinessInputs, targetKind);
      } catch (error) {
        const message = error instanceof Error ? error.message : "必須重新上傳本版次的 2D 與 3D 原始檔。";
        const code = error && typeof error === "object" && "code" in error ? String(error.code) : "WORKBENCH_BAD_REQUEST";
        if (["DRAWING_2D_REQUIRED", "DRAWING_3D_REQUIRED", "DRAWING_2D_PRIMARY_REQUIRED", "DRAWING_3D_PRIMARY_REQUIRED", "DRAWING_ROLE_EXTENSION_MISMATCH", "FORMAL_PDF_REQUIRED", "FORMAL_DWG_REQUIRED", "FORMAL_PDF_DUPLICATE", "FORMAL_DWG_DUPLICATE"].includes(code)) {
          throw new CanonicalWorkbenchError(code as "DRAWING_2D_REQUIRED", message, 422);
        }
        throw error;
      }
      const fileReadinessSnapshot = evaluateDrawingRevisionFileReadiness(readinessInputs, targetKind);
      const assembly = await currentAssemblySubmission(tx,locked);
      const plan = targetKind === "formal" && principalOnly
        ? await planFormalReleaseParts(tx, { companyId, drawingId: locked.drawing_id, ownerUserId: principalOwnerId!,
          canEditNonOwned: principalCanEditNonOwned, inspect: inspecting, actor: verified, assembly, replacements:(submittedPayload.replacementPairs ?? []) as ReplacementPair[], joint:jointRefs(submittedPayload.jointParts) }) : undefined;
      if (plan?.parts.some(part => part.masterStatus === "Draft" || "workId" in part)) {
        const decision = verified && (await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, verified, [
          { permissionKind: "action", permissionCode: "numbering.candidate.review.submit", resourceGroup: "part" }
        ]))[0];
        allow(Boolean(decision?.allowed));
      }
      if (targetKind === "formal" && !principalOnly) {
        const members = await requireDrawingReleaseParts(tx, companyId, locked.drawing_id);
        if (members.some(member => member.record_status === "Draft")) {
          throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請從圖號工作台送審圖面及草稿料號", 409);
        }
      }

      const lifecycleBasis = principalOnly
        ? await repository.readMasterLifecycleBasis(tx, {
          companyId, drawingId: locked.drawing_id,
          targetMinor: Number(locked.target_minor),
          required: Number(locked.target_minor) === 0, ...(inspecting ? { inspect: true } : {})
        })
        : null;
      const drafts = plan?.members.filter(p => p.record_status === "Draft" || plan.parts.some(item=>item.partId===p.id && "workId" in item)) ?? [];
      const warnings = fileReadinessSnapshot.warnings.map(w => w.message);
      const joint = plan?.bom;
      delete submittedPayload.jointSummary;
      const eligibility: DrawingCheck = {
        ...(plan?.summary?.length ? {summary:plan.summary}:{}),
        ...(joint ? {bom: [joint.number + "（" + joint.configuration + "）",...joint.lines.map(l=>l.number+" × "+l.quantity+" "+l.unit)].join("、")} : {}),
        basis: dev087RequestHash({ workId, revision: locked.revision_id, expectedRowVersion,
          payload: submittedPayload, ...(plan?.sourceHashes?.length ? {sourceHashes:plan.sourceHashes} : {}),
          ...(plan?.summary?.length ? {summary:plan.summary} : {}), ...(joint ? {joint} : {}), members: plan?.members ?? [], parts: plan?.parts ?? [], warnings,
          files: currentFiles.map(f => [f.id, f.source_file_asset_id, f.content_hash, f.file_name, f.role, f.is_primary]),
          assembly: assembly ? [assembly.packageId, assembly.archiveSha256, assembly.selectionVersion,
            assembly.deliveryConfigurations, assembly.referenceDigest, assembly.referenceImports] : null }),
        rowVersion: expectedRowVersion, formal: targetKind === "formal", warnings,
        parts: drafts.map(p => p.number), partIds: drafts.map(p => p.id)
      };
      return { eligibility, plan, locked, editScope, lease, submitProof, currentFiles, submittedPayload, fileReadinessSnapshot, lifecycleBasis };
  }

  private async applySubmission(tx: AsyncDatabaseClient, workId: string,
    companyId: string, expectedRowVersion: number, principalOnly: boolean,
    principalOwnerId?: string, principalCanEditNonOwned = false, verified?: VerifiedPrincipalRequest,
    submission?: { proof?: WorkbenchEditProof | null; fromSavedWork?: boolean; checkedBasis?: string }) {
      const { eligibility, plan, locked, editScope, lease, submitProof, currentFiles, submittedPayload, fileReadinessSnapshot, lifecycleBasis } =
        await this.planSubmission(tx, workId, companyId, expectedRowVersion, principalOnly, principalOwnerId, principalCanEditNonOwned, verified, submission);
      if ((plan?.bom || plan?.replacementIds?.length || submittedPayload.jointParts || submission?.checkedBasis) && submission?.checkedBasis !== eligibility.basis)
        throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "送審內容已變更，請重新檢查", 409);
      const batchParts = plan ? await prepareFormalReleaseParts(tx, companyId, principalOwnerId!, plan.parts) : undefined;
      const reviews = new PdmWorkReviewAsyncRepository(tx);
      const recognitionSnapshot = await drawingRecognitionSubmissionSnapshot(tx, {
        companyId,
        drawingId: locked.drawing_id,
        revisionId: locked.revision_id,
        sourceAssetIds: currentFiles.filter(file => engineeringSource({ source_role: file.role, content_hash: file.content_hash }))
          .map(file => file.source_file_asset_id),
        engineeringSources: currentFiles.map(file => ({source_role:file.role, content_hash:file.content_hash})),
        hasPdf: currentFiles.some((file) => file.role !== "other" && file.file_ext.toLowerCase() === "pdf")
      });
      if(eligibility.summary) submittedPayload.jointSummary=eligibility.summary;
      submittedPayload.dev130FileReadinessSnapshot = fileReadinessSnapshot;
      submittedPayload.dev130RecognitionSnapshot = recognitionSnapshot;
      await tx.execute(`UPDATE drawing_revision_works SET proposed_payload = :payload, updated_at = CURRENT_TIMESTAMP WHERE id = :workId AND company_id = :companyId`, { workId, companyId, payload: JSON.stringify(submittedPayload) });
      const snapshotPayload = sanitizeDrawingRevisionWorkPayload(submittedPayload);
      const basisFields = { payload: snapshotPayload, revisionId: locked.revision_id,
        claimId: locked.target_claim_id,
        ...(principalOnly ? { workRowVersion: Number(locked.row_version) } : {}) };
      const decisionBasis = lifecycleBasis
        ? { ...basisFields, lifecycle: lifecycleBasis } : basisFields;
      const legacySnapshotHash = lifecycleBasis || principalOnly
        ? reviewDecisionBasisHash({ ...basisFields, ...(lifecycleBasis ? { lifecycle: lifecycleBasis } : {}) })
        : dev087RequestHash(basisFields);
      const singlePackage = principalOnly || reviewPackageV2WriteEnabled()
        ? await buildReviewPackage(tx, { companyId, requestKind: "drawing_revision", entityType: "drawing", canonicalEntityId: locked.drawing_id, workId, branchId: locked.branch_id, decisionBasis: { hash: legacySnapshotHash, ...decisionBasis } })
        : { payload: snapshotPayload, revisionId: locked.revision_id, claimId: locked.target_claim_id };
      const formalPackage = !batchParts ? null : plan?.bom || plan?.replacementIds?.length
        ? sealFormalDrawingReview(singlePackage as ReviewPackageEnvelope,batchParts,plan.bom,
          await jointTargets(tx,companyId,plan.bom,batchParts,plan.replacementIds))
        : sealFormalDrawingReview(singlePackage as ReviewPackageEnvelope,batchParts);
      const packagePayload = formalPackage ?? singlePackage;
      const assignment = principalOnly && sharedWorkReviewWritesEnabled()
        ? await sharedWorkReviewAssignment(tx, {
          companyId, requestKind: "drawing_revision", entityType: "drawing",
          entityId: locked.drawing_id, workId, envelope: packagePayload as ReviewPackageEnvelope
        }, principalOwnerId!)
        : { reviewerUserId: principalOnly
          ? await selectPrincipalReviewerInSnapshot(tx, {
            fallback: platformReviewer(verified),
            companyId, ownerUserId: locked.owner_user_id, resourceGroup: "drawing",
            resourceGroups: await resolvePrincipalReviewResourceGroupsInSnapshot(tx, {
              companyId, requestKind: "drawing_revision", entityType: "drawing",
              entityId: locked.drawing_id, workId,
              envelope: packagePayload as ReviewPackageEnvelope
            }),
            ...(Number(locked.target_minor) === 0 ? { requirePublish: true } : {})
          })
          : await reviews.selectReviewer(tx, { companyId, ownerUserId: locked.owner_user_id }) };
      const request = await reviews.create(tx, { companyId, requestKind: "drawing_revision", entityType: "drawing", canonicalEntityId: locked.drawing_id, workId, branchId: locked.branch_id, ...assignment, snapshotPayload: packagePayload, snapshotHash: "packageHash" in packagePayload ? packagePayload.packageHash : legacySnapshotHash });
      if (plan?.bom) await jointTransition(tx,verified!,request.id,plan.bom,"submit");
      await freezeAssemblyReview(tx,locked,request.id);
      if (formalPackage) await setFormalReleaseHandling(tx, { ...request, companyId }, formalPackage, false);
      await tx.execute(`UPDATE drawing_revisions SET lifecycle_state = 'in_review', updated_at = CURRENT_TIMESTAMP WHERE id = :revisionId AND company_id = :companyId`, { companyId, revisionId: locked.revision_id });
      await tx.execute(`UPDATE canonical_workbench_states SET handling = 'review_owner', row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP WHERE company_id = :companyId AND work_id = :workId AND handling = 'owner'`, { companyId, workId });
      if (verified && submitProof) await lease.release(editScope, verified, submitProof);
      return { requestId: request.id, reviewCycleId: request.reviewCycleId, rowVersion: request.rowVersion };
  }

  async cancel(workId: string, actor: DrawingRevisionActor, context: CommandContext) {
    allow(actor.permissions.cancel); await this.verify(actor, context.contractToken); const repository = new DrawingRevisionWorkAsyncRepository(this.client); const work = await repository.readWork(this.client, actor.companyId, workId); if (!work) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料不存在", 404); edit(actor, work.owner_user_id);
    return runDev087IdempotentCommand(this.client, { companyId: actor.companyId, actorId: actor.id, command: "drawing.cancel", idempotencyKey: context.idempotencyKey, request: { workId, expectedRowVersion: context.expectedRowVersion }, effectKey: `drawing-work:${workId}:cancel`, correlationId: correlation(context.correlationId) }, (tx) => repository.cancel(tx, { companyId: actor.companyId, workId, expectedRowVersion: context.expectedRowVersion }));
  }

  async cancelPrincipal(workId: string, verified: VerifiedPrincipalRequest,
    context: CommandContext & { fromSavedWork?: boolean }) {
    const profile = await this.requirePrincipalCapability(verified, "numbering.workspace.cancel");
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId: profile.companyId, actorId: profile.profileId, token: context.contractToken });
    return runPrincipalDev087Command(this.client, verified, {
      command: "drawing.cancel", idempotencyKey: context.idempotencyKey,
      request: { workId, expectedRowVersion: context.expectedRowVersion },
      effectKey: `drawing-work:${workId}:cancel`, correlationId: correlation(context.correlationId)
    }, async (tx) => {
      const repository = new DrawingRevisionWorkAsyncRepository(tx);
      const locked = await repository.readWork(tx, profile.companyId, workId, true);
      if (!locked) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖面工作資料不存在", 404);
      if (locked.owner_user_id !== profile.profileId && !profile.canEditNonOwned) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "無權限執行此操作", 403);
      }
      const scope = { companyId: profile.companyId, kind: "drawing" as const, workId };
      const lease = new WorkbenchEditLease(tx);
      const proof = await lease.forTerminalCommand(scope, verified, context.proof, context.fromSavedWork);
      const result = await repository.cancel(tx, { companyId: profile.companyId, workId,
        expectedRowVersion: context.expectedRowVersion });
      await lease.release(scope, verified, proof);
      return result;
    });
  }

  async requestVoid(branchId: string, rowKey: string, actor: DrawingRevisionActor, context: CommandContext) {
    allow(actor.permissions.obsolete); await this.verify(actor, context.contractToken); const rowId = parseCanonicalRowKey(rowKey); const repository = new DrawingRevisionWorkAsyncRepository(this.client); const source = await repository.readSourceState(this.client, actor.companyId, rowId); if (!source || source.branch_id !== branchId || source.data_layer !== "drawing_rd" || source.handling !== "none" || source.work_id || source.branch_status !== "open" || !source.latest_approved_revision_id) throw new CanonicalWorkbenchError("DRAWING_RD_VOID_NOT_ALLOWED", "目前無法申請作廢這個研發版", 409);
    return runDev087IdempotentCommand(this.client, { companyId: actor.companyId, actorId: actor.id, command: "drawing.void", idempotencyKey: context.idempotencyKey, request: { branchId, rowId, expectedRowVersion: context.expectedRowVersion }, effectKey: `drawing-branch:${branchId}:void`, correlationId: correlation(context.correlationId) }, async (tx) => {
      const locked = await repository.readSourceState(tx, actor.companyId, rowId, true); if (!locked || locked.row_version !== context.expectedRowVersion || locked.handling !== "none" || locked.branch_id !== branchId) throw new CanonicalWorkbenchError("DRAWING_RD_VOID_NOT_ALLOWED", "目前無法申請作廢這個研發版", 409);
      const reviews = new PdmWorkReviewAsyncRepository(tx); const reviewerUserId = await reviews.selectReviewer(tx, { companyId: actor.companyId, ownerUserId: actor.id }); const snapshot = { drawingId: locked.drawing_id, branchId, revisionId: locked.revision_id, revision: locked.revision }; const legacySnapshotHash = dev087RequestHash(snapshot);
      const packagePayload = reviewPackageV2WriteEnabled()
        ? await buildReviewPackage(tx, { companyId: actor.companyId, requestKind: "drawing_rd_void", entityType: "drawing", canonicalEntityId: locked.drawing_id, workId: null, branchId, decisionBasis: { hash: legacySnapshotHash, payload: snapshot, revisionId: locked.revision_id, claimId: null } })
        : snapshot;
      let request; try { request = await reviews.create(tx, { companyId: actor.companyId, requestKind: "drawing_rd_void", entityType: "drawing", canonicalEntityId: locked.drawing_id, branchId, reviewerUserId, snapshotPayload: packagePayload, snapshotHash: "packageHash" in packagePayload ? packagePayload.packageHash : legacySnapshotHash }); } catch (error) { if (String(error).toLowerCase().includes("unique")) throw new CanonicalWorkbenchError("DRAWING_RD_VOID_ALREADY_PENDING", "這個研發版已有作廢申請", 409); throw error; }
      await tx.execute(`UPDATE canonical_workbench_states SET handling = 'review_owner', row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = :rowId AND company_id = :companyId`, { rowId, companyId: actor.companyId }); return { requestId: request.id, reviewCycleId: request.reviewCycleId, rowVersion: request.rowVersion };
    });
  }

  async requestVoidPrincipal(branchId: string, rowKey: string,
    verified: VerifiedPrincipalRequest, context: CommandContext, capability?: ReadPrincipalRouteCapability) {
    const profile = await this.requirePrincipalCapability(verified,
      "numbering.draft.obsolete", capability);
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId: profile.companyId, actorId: profile.profileId,
        token: context.contractToken });
    const rowId = parseCanonicalRowKey(rowKey);
    return runPrincipalDev087Command(this.client, verified, {
      command: "drawing.void", idempotencyKey: context.idempotencyKey,
      request: { branchId, rowId, expectedRowVersion: context.expectedRowVersion },
      effectKey: `drawing-branch:${branchId}:void`,
      correlationId: correlation(context.correlationId)
    }, async (tx) => {
      const repository = new DrawingRevisionWorkAsyncRepository(tx);
      const locked = await repository.readSourceState(tx, profile.companyId, rowId, true);
      if (!locked || locked.row_version !== context.expectedRowVersion ||
          locked.branch_id !== branchId || locked.data_layer !== "drawing_rd" ||
          locked.handling !== "none" || locked.work_id ||
          locked.branch_status !== "open" ||
          locked.latest_approved_revision_id !== locked.revision_id) {
        throw new CanonicalWorkbenchError("DRAWING_RD_VOID_NOT_ALLOWED",
          "目前無法申請作廢這個研發版", 409);
      }
      const reviews = new PdmWorkReviewAsyncRepository(tx);
      const snapshot = { drawingId: locked.drawing_id, branchId,
        revisionId: locked.revision_id, revision: locked.revision };
      const basisHash = dev087RequestHash(snapshot);
      const reviewPackage = await buildReviewPackage(tx, {
        companyId: profile.companyId, requestKind: "drawing_rd_void",
        entityType: "drawing", canonicalEntityId: locked.drawing_id,
        workId: null, branchId,
        decisionBasis: { hash: basisHash, payload: snapshot,
          revisionId: locked.revision_id, claimId: null }
      });
      const assignment = sharedWorkReviewWritesEnabled()
        ? await sharedWorkReviewAssignment(tx, {
          companyId: profile.companyId, requestKind: "drawing_rd_void",
          entityType: "drawing", entityId: locked.drawing_id, workId: null, envelope: reviewPackage
        }, profile.profileId)
        : { reviewerUserId: await selectPrincipalReviewerInSnapshot(tx, {
          fallback: platformReviewer(verified),
          companyId: profile.companyId, ownerUserId: profile.profileId,
          resourceGroup: "drawing",
          resourceGroups: await resolvePrincipalReviewResourceGroupsInSnapshot(tx, {
            companyId: profile.companyId, requestKind: "drawing_rd_void",
            entityType: "drawing", entityId: locked.drawing_id, workId: null,
            envelope: reviewPackage
          })
        }) };
      let review;
      try {
        review = await reviews.create(tx, {
          companyId: profile.companyId, requestKind: "drawing_rd_void",
          entityType: "drawing", canonicalEntityId: locked.drawing_id,
          branchId, ...assignment, snapshotPayload: reviewPackage,
          snapshotHash: reviewPackage.packageHash
        });
      } catch (error) {
        if (String(error).toLowerCase().includes("unique")) {
          throw new CanonicalWorkbenchError("DRAWING_RD_VOID_ALREADY_PENDING",
            "這個研發版已有作廢申請", 409);
        }
        throw error;
      }
      await tx.execute(`UPDATE canonical_workbench_states SET handling = 'review_owner',
        row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
        WHERE id = :rowId AND company_id = :companyId AND handling = 'none'`,
        { rowId, companyId: profile.companyId });
      return { requestId: review.id, reviewCycleId: review.reviewCycleId,
        rowVersion: review.rowVersion };
    });
  }

  async decide(requestId: string, decision: Dev087ReviewDecision, actor: DrawingRevisionActor, context: CommandContext) {
    allow(actor.permissions.decide); await this.verify(actor, context.contractToken); const correlationId = correlation(context.correlationId); const commandRequest = { requestId, decision, expectedRowVersion: context.expectedRowVersion };
    const replay = await replayDev087TerminalReceipt<{ acknowledged: true }>(this.client, { companyId: actor.companyId, actorId: actor.id, command: "review.decision", idempotencyKey: context.idempotencyKey, request: commandRequest, correlationId }); if (replay) return replay;
    const reviews = new PdmWorkReviewAsyncRepository(this.client); const request = await reviews.get(this.client, { companyId: actor.companyId, requestId });
    if (!request) {
      const terminalReceipt = await reviews.getTerminalReceipt(this.client, { companyId: actor.companyId, requestId });
      if (terminalReceipt) throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_REQUEST_STALE", "重新開啟目前審核項目", 409);
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "審核項目不存在", 404);
    }
    if (!["drawing_revision", "drawing_rd_void"].includes(request.requestKind) || request.reviewerUserId !== actor.id) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "審核項目不存在", 404);
    return runDev087IdempotentCommand(this.client, { companyId: actor.companyId, actorId: actor.id, command: "review.decision", idempotencyKey: context.idempotencyKey, request: commandRequest, effectKey: `review:${request.reviewCycleId}`, correlationId, terminalReview: true }, async (tx) => {
      const locked = await reviews.get(tx, { companyId: actor.companyId, requestId }, true); if (!locked || locked.reviewerUserId !== actor.id || locked.requestStatus !== "pending" || locked.rowVersion !== context.expectedRowVersion) throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_REQUEST_STALE", "重新開啟目前審核項目", 409);
      const parsedPackage = parseReviewPackageSnapshot(locked.snapshotPayload);
      if (parsedPackage.kind === "invalid" || parsedPackage.kind === "v3") throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "此審核包無法由單一圖面決策處理", 409);
      const verifiedPackage = parsedPackage.kind === "v2" ? verifyReviewPackageIntegrity(locked.snapshotPayload, locked.snapshotHash) : null;
      if (decision === "return_for_correction") {
        if (locked.requestKind === "drawing_rd_void") {
          return returnDrawingRdVoidReview(tx, locked, reviews);
        }
        if (locked.workId) { const repository = new DrawingRevisionWorkAsyncRepository(tx); const work = await repository.readWork(tx, actor.companyId, locked.workId, true); if (work) await tx.execute(`UPDATE drawing_revisions SET lifecycle_state = 'correction_required', updated_at = CURRENT_TIMESTAMP WHERE id = :revisionId AND company_id = :companyId`, { companyId: actor.companyId, revisionId: work.revision_id }); }
        return returnDev087WorkForCorrection(tx, locked);
      }
      if (verifiedPackage) assertReviewPackageRecognitionReady(verifiedPackage);
      const repository = new DrawingRevisionWorkAsyncRepository(tx);
      let approvalWork = null;
      if (locked.requestKind === "drawing_revision" && locked.workId) {
        approvalWork = await repository.readWork(tx, actor.companyId, locked.workId, true);
        if (!approvalWork) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "資料已改變，請退回修改後重新送審", 409);
        await repository.assertFormalizationAllowed(tx, approvalWork);
      }
      await beginDev087Approval(tx, locked);
      if (locked.requestKind === "drawing_rd_void") {
        const expectedHash = verifiedPackage?.decisionBasis.hash ?? locked.snapshotHash;
        return approveDrawingRdVoidReview(tx, locked, reviews, expectedHash);
      }
      const faultHandling = dev087FaultHandling();
      if (faultHandling) {
        return recordDev087Fault(tx, locked, faultHandling);
      }
      if (!locked.workId) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "資料已改變，請退回修改後重新送審", 409); const work = approvalWork ?? await repository.readWork(tx, actor.companyId, locked.workId, true); const rawPayload = work ? (typeof work.proposed_payload === "string" ? JSON.parse(work.proposed_payload) : work.proposed_payload) : null; const snapshots = work ? [{ payload: sanitizeDrawingRevisionWorkPayload(rawPayload), revisionId: work.revision_id, claimId: work.target_claim_id }, { payload: rawPayload, revisionId: work.revision_id, claimId: work.target_claim_id }] : []; const expectedHash = verifiedPackage?.decisionBasis.hash ?? locked.snapshotHash; if (!work || !snapshots.some((snapshot) => dev087RequestHash(snapshot) === expectedHash)) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "資料已改變，請退回修改後重新送審", 409);
      await approveAssemblyReview(tx,work,locked);await repository.formalize(tx, { companyId: actor.companyId, work }); await reviews.recordTerminalReceipt(tx, locked); await tx.execute(`DELETE FROM pdm_work_review_requests WHERE id = :id AND company_id = :companyId`, locked); return { acknowledged: true };
    });
  }

  async decidePrincipal(requestId: string, decision: Dev087ReviewDecision,
    verified: VerifiedPrincipalRequest, context: CommandContext) {
    const profile = await this.requirePrincipalCapability(verified,
      "approval.request.decide");
    await verifyCanonicalWorkbenchCommandContract(this.client,
      { companyId: profile.companyId, actorId: profile.profileId, token: context.contractToken });
    return runPrincipalDev087Command(this.client, verified, {
      command: "review.decision", idempotencyKey: context.idempotencyKey,
      request: { requestId, decision, expectedRowVersion: context.expectedRowVersion },
      effectKey: `review:${requestId}`, correlationId: correlation(context.correlationId)
    }, async (tx) => {
      const reviews = new PdmWorkReviewAsyncRepository(tx);
      const locked = await reviews.get(tx, { companyId: profile.companyId, requestId }, true);
      if (!locked || !["drawing_revision", "drawing_rd_void"].includes(locked.requestKind) ||
          !canAccessWorkReviewAssignment(locked, profile.profileId, verified) || locked.requestStatus !== "pending" ||
          locked.rowVersion !== context.expectedRowVersion ||
          (locked.requestKind === "drawing_revision" && !locked.workId) ||
          (locked.requestKind === "drawing_rd_void" &&
            (locked.workId !== null || !locked.branchId))) {
        throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_REQUEST_STALE",
          "重新開啟目前審核項目", 409);
      }
      const parsed = parseReviewPackageSnapshot(locked.snapshotPayload);
      if (parsed.kind === "legacy" && decision === "return_for_correction") {
        const target = await legacyReturnTarget(tx, verified, locked, true);
        if (locked.requestKind === "drawing_rd_void") return returnDrawingRdVoidReview(tx, locked, reviews, profile.profileId);
        await tx.execute(`UPDATE drawing_revisions SET lifecycle_state = 'correction_required', updated_at = CURRENT_TIMESTAMP
          WHERE id = :revisionId AND company_id = :companyId`, { companyId: profile.companyId, revisionId: target.revisionId });
        return returnDev087WorkForCorrection(tx, locked, profile.profileId);
      }
      if (parsed.kind !== "v2" && parsed.kind !== "v3") {
        throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "審核包格式無效", 409);
      }
      const verifiedPackage = verifyReviewPackageIntegrity(
        locked.snapshotPayload, locked.snapshotHash);
      const batch = verifiedPackage.schemaVersion === "pdm-review-package-v3" ? verifiedPackage : null;
      if (verifiedPackage.requestKind !== locked.requestKind ||
          verifiedPackage.primaryTargetKey !==
            `drawing:${locked.canonicalEntityId}` ||
          (locked.requestKind === "drawing_rd_void" &&
            (verifiedPackage.decisionBasis.kind !== "drawing_rd_void" ||
              verifiedPackage.decisionBasis.revisionId === null))) {
        throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID",
          "審核包格式無效", 409);
      }
      await requirePrincipalReviewResourceCapabilitiesInSnapshot(tx, verified, {
        companyId: profile.companyId, requestKind: locked.requestKind,
        entityType: "drawing", entityId: locked.canonicalEntityId,
        workId: locked.workId, envelope: verifiedPackage
      }, { strictSnapshot: decision !== "return_for_correction", shared: locked.reviewerUserId === null });
      if (locked.requestKind === "drawing_rd_void") {
        if (decision === "return_for_correction") {
          return returnDrawingRdVoidReview(tx, locked, reviews, profile.profileId);
        }
        assertReviewPackageRecognitionReady(verifiedPackage);
        await beginDev087Approval(tx, locked);
        const faultHandling = dev087FaultHandling();
        if (faultHandling) return recordDev087Fault(tx, locked, faultHandling, profile.profileId);
        return approveDrawingRdVoidReview(tx, locked, reviews,
          verifiedPackage.decisionBasis.hash, profile.profileId);
      }
      const repository = new DrawingRevisionWorkAsyncRepository(tx);
      const work = await repository.readWork(tx, profile.companyId, locked.workId!, true);
      if (decision === "return_for_correction") {
        if (batch?.manufacturing.bom) await jointTransition(tx,verified,locked.id,batch.manufacturing.bom,"return");
        if (batch) await setFormalReleaseHandling(tx, locked, batch, true);
        if (work) await tx.execute(`UPDATE drawing_revisions SET lifecycle_state = 'correction_required', updated_at = CURRENT_TIMESTAMP WHERE id = :revisionId AND company_id = :companyId`,
          { companyId: profile.companyId, revisionId: work.revision_id });
        return returnDev087WorkForCorrection(tx, locked, profile.profileId);
      }
      assertReviewPackageRecognitionReady(verifiedPackage);
      if (!work) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT",
        "資料已改變，請退回修改後重新送審", 409);
      const majorRelease = Number(work.target_minor) === 0;
      if (majorRelease) {
        const [publishDecision] = await evaluatePrincipalWorkspacePermissionsInSnapshot(
          tx, verified, [{ permissionKind: "action",
            permissionCode: "numbering.publish", resourceGroup: "drawing" }]);
        if (!publishDecision?.allowed) {
          throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST",
            "無權限執行此操作", 403);
        }
      }
      await repository.assertFormalizationAllowed(tx, work);
      const rawPayload = typeof work.proposed_payload === "string"
        ? JSON.parse(work.proposed_payload) : work.proposed_payload;
      const decisionBasis = { payload: sanitizeDrawingRevisionWorkPayload(rawPayload),
        revisionId: work.revision_id, claimId: work.target_claim_id,
        ...(verifiedPackage.decisionBasis.workRowVersion === undefined ? {} : { workRowVersion: verifiedPackage.decisionBasis.workRowVersion }) };
      const lifecycleBasis = verifiedPackage.decisionBasis.lifecycle;
      const frozenWorkRowVersion = verifiedPackage.decisionBasis.workRowVersion;
      if (lifecycleBasis && frozenWorkRowVersion === undefined) {
        throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID",
          "審核包缺少工作版本，請退回修改後重新送審", 409);
      }
      if (frozenWorkRowVersion !== undefined && Number(work.row_version) !== frozenWorkRowVersion) {
        throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT",
          "工作版本已改變，請退回修改後重新送審", 409);
      }
      if (majorRelease && !lifecycleBasis) {
        throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID",
          "審核包缺少發行基準，請退回修改後重新送審", 409);
      }
      if (lifecycleBasis) {
        if (lifecycleBasis.intent !== (majorRelease
            ? "production_release" : "edit")) {
          throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT",
            "審核包發行意圖與目標版次不符，請退回修改後重新送審", 409);
        }
        const currentLifecycleBasis = await repository.readMasterLifecycleBasis(tx, {
          companyId: profile.companyId, drawingId: work.drawing_id,
          targetMinor: Number(work.target_minor), required: majorRelease
        });
        if (!currentLifecycleBasis ||
            !sameLifecycleBasis(currentLifecycleBasis, lifecycleBasis)) {
          throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT",
            "正式圖號基準已改變，請退回修改後重新送審", 409);
        }
      }
      const currentDecisionHash = lifecycleBasis || frozenWorkRowVersion !== undefined
        ? reviewDecisionBasisHash({ ...decisionBasis, ...(lifecycleBasis ? { lifecycle: lifecycleBasis } : {}) })
        : dev087RequestHash(decisionBasis);
      if (currentDecisionHash !== verifiedPackage.decisionBasis.hash) {
        throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT",
          "資料已改變，請退回修改後重新送審", 409);
      }
      await assertReviewPackagePrimaryRoot(tx, verifiedPackage,
        { companyId: profile.companyId, entityType: "drawing", entityId: work.drawing_id });
      const parts = batch ? await validateFormalReleaseWorks(tx, profile.companyId, work.drawing_id, batch) : [];
      await beginDev087Approval(tx, locked);
      const faultHandling = dev087FaultHandling();
      if (faultHandling && batch) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "圖料核准未完成，工作已保留", 409);
      if (faultHandling) return recordDev087Fault(tx, locked, faultHandling, profile.profileId);
      await approveAssemblyReview(tx,work,locked);
      await repository.formalize(tx, { companyId: profile.companyId, work,
        expectedWorkRowVersion: frozenWorkRowVersion,
        ...(lifecycleBasis ? { lifecycleBasis } : {}) });
      if (batch) await publishFormalReleaseWorks(tx, locked, batch, parts, {
        reviewerPrincipalId: verified.session.principalId, reviewerProfileId: profile.profileId
      });
      if (batch?.manufacturing.bom) await jointTransition(tx,verified,locked.id,batch.manufacturing.bom,"approve");
      await reviews.recordTerminalReceipt(tx, locked, { actorId: profile.profileId, decision });
      await tx.execute(`DELETE FROM pdm_work_review_requests WHERE id = :id AND company_id = :companyId`, locked);
      return { acknowledged: true as const };
    });
  }
}
