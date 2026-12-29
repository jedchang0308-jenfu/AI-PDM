import { projectCustomField } from "@/lib/drawing-recognition-custom-fields";
import { authorizeDynamicResourceCapabilityInSnapshot, canonicalCapabilityGroups } from "@/lib/principal-resource-capability";
import { engineeringSource, engineeringSourceFingerprint, layoutComparison, type LayoutFile } from "@/lib/drawing-recognition-engineering-source";
import { batchEnd, assertBatchLive, type Batch } from "@/lib/drawing-recognition-batch";
import crypto from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import {
  boundedText,
  canonicalRecognitionFieldLabel,
  canonicalizeRecognitionSemantics,
  canonicalizeRecognitionValue,
  DrawingRecognitionError,
  initialDrawingRecognitionReviewState,
  isExplicitNotApplicable,
  normalizeRecognitionValue,
  parseJsonValue,
  parseRecognitionCategory,
  parseRecognitionConfidence,
  type DrawingRecognitionAdapterCompletion,
  type DrawingRecognitionClientAdapterCompletion,
  type DrawingRecognitionCategory,
  type DrawingRecognitionDecisionInput,
  type DrawingRecognitionImpactChange,
  type DrawingRecognitionSourceContextType
} from "@/lib/drawing-recognition-contract";
import { recognitionAmendmentCandidateId, sha256Canonical } from "@/lib/drawing-recognition-hash";
import {
  BROWSER_PDF_OCR_ADAPTER_CODE,
  SOLIDWORKS_NATIVE_ADAPTER_CODE,
  drawingRecognitionAdapterPlanForSource,
  isBrowserPdfRecognitionSource
} from "@/lib/drawing-recognition-adapters";
import { projectNativeMetadataHealth } from "@/lib/drawing-recognition-diagnostics";
import { DRAWING_OCR_POLICY } from "@/lib/drawing-ocr-priority-policy";
import { dev087RequestHash } from "@/lib/pdm-canonical-command";
import {
  hasActivePartWorkRecognitionConflict,
  mergeRecognitionChangesIntoPartWork,
  type PartRecognitionChange
} from "@/lib/part-recognition-transfer";
import {
  proposedOwnerResolution,
  resolveRecognitionPartOwner,
  type RecognitionPartOwnerResolution,
  type RecognitionPartOwnerTarget
} from "@/lib/drawing-recognition-part-owner";
import { DrawingRevisionWorkAsyncRepository } from "@/lib/repositories/drawing-revision-work-async-repository";
import type { VerifiedPrincipalRequest } from '@/lib/jenfu-principal-request-guard';
import { principalJobInitiatorFromVerifiedRequest } from '@/lib/principal-job-authority';
import { requireRecognitionImpactCapabilities, requireRecognitionJobAuthority } from '@/lib/principal-recognition-capability';
import type { RecognitionLeaseBasis } from '@/lib/recognition-worker-lease';
import { personalCompanyParserClaimFilter, readCompanyParserLeaseGeneration, readCompanyParserWorkStatus, type CompanyParserJobScope } from "@/lib/windows-service-company-dispatch";
import type { CompanyParserWorkStatus } from "@/lib/windows-service-company-status";

type SessionRow = Batch & {
  batch_layout_history?: Array<{current:LayoutFile[]}>;
  company_dispatch?: boolean;
  id: string;
  company_id: string;
  source_context_type: DrawingRecognitionSourceContextType;
  source_context_id: string;
  source_lineage_key: string;
  drawing_id: string | null;
  drawing_revision_id: string | null;
  source_set_fingerprint: string;
  deduplication_key: string;
  session_purpose: "recognition" | "rerun" | "amendment";
  evidence_origin_session_id: string | null;
  status: string;
  priority: number | string;
  not_before: string | null;
  attempt_count: number | string;
  locked_by: string | null;
  locked_at: string | Date | null;
  heartbeat_at: string | null;
  supersedes_session_id: string | null;
  row_version: number | string;
  warning_count: number | string;
  conflict_count: number | string;
  unclassified_count: number | string;
  error_code: string | null;
  error_summary: string | null;
  created_by: string;
  initiator_principal_id?: string | null;
  initiator_authority_json?: unknown;
  created_at: string;
  updated_at: string;
  formalized_by: string | null;
  formalized_at: string | null;
  worker_completion_json?: unknown;
  company_dispatch_lease_generation?: string | null;
};

async function recognitionLeaseOwnerMatches(client: AsyncDatabaseClient, session: SessionRow,
  scope: CompanyParserJobScope, lock: boolean) {
  if (!scope.companyParser) return Boolean(scope.ownerPrincipalId && session.initiator_principal_id === scope.ownerPrincipalId);
  if (scope.companyParser.companyId !== session.company_id) return false;
  if (!session.heartbeat_at || !(new Date(session.heartbeat_at).getTime() >= Date.now() - 60_000)) return false;
  const generation = await readCompanyParserLeaseGeneration(client, scope.companyParser, lock);
  return generation !== null && String(session.company_dispatch_lease_generation) === generation;
}

type SourceRow = {
  id: string;
  session_id: string;
  company_id: string;
  file_asset_id: string;
  content_hash: string;
  storage_generation: string | null;
  file_name: string;
  file_ext: string;
  mime_type: string;
  file_size: number | string;
  source_role: string;
  sort_order: number | string;
  adapter_plan_json: string | string[];
  original_path?: string | null;
  storage_provider?: string;
  storage_bucket?: string | null;
  storage_key?: string;
  linked_entity_type?: string;
  document_category?: string;
};

type CandidateRow = {
  id: string;
  session_id: string;
  company_id: string;
  category: DrawingRecognitionCategory;
  field_key: string | null;
  field_label: string;
  raw_value: string | null;
  proposed_value: string | null;
  normalized_value: string | null;
  proposed_owner_type: string | null;
  proposed_owner_id: string | null;
  applicability_scope: string;
  variant_status: string;
  confidence_band: string;
  review_state: string;
  current_formal_value: string | null;
  current_formal_fingerprint: string | null;
  group_key: string;
  sort_order: number | string;
  row_version: number | string;
  created_at: string;
  updated_at: string;
};

type ObservationRow = {
  id: string;
  session_id: string;
  source_id: string;
  adapter_result_id: string;
  raw_text: string;
  raw_value: string | null;
  normalized_value: string | null;
  location_kind: string;
  page_number: number | string | null;
  sheet_name: string | null;
  configuration_name: string | null;
  geometry_json: string | Record<string, unknown> | null;
  confidence_band: string;
  extractor_code: string;
  extractor_version: string;
  captured_at: string;
};

type AdapterResultRow = {
  id: string;
  source_id: string;
  adapter_code: string;
  adapter_version: string;
  status: string;
  observation_count: number | string;
  diagnostics_json: string | null;
  completed_at: string;
};

type FileSourceRow = {
  file_asset_id: string;
  content_hash: string | null;
  storage_generation: string | null;
  file_name: string;
  file_ext: string;
  mime_type: string;
  file_size: number | string;
  source_role: string;
  sort_order: number | string;
};

type ScopeRow = { drawing_id: string | null; drawing_revision_id: string | null; owner_id: string | null };

export type RecognitionSessionProjection = ReturnType<typeof mapSession> & {
  batchRunning?: boolean;
  sourceStale?: boolean;
  layoutReview?: ReturnType<typeof layoutComparison>;
  parserStatus?: CompanyParserWorkStatus | null;
  sources: Array<ReturnType<typeof mapSource>>;
  candidates: Array<ReturnType<typeof mapCandidate> & { observations: Array<ReturnType<typeof mapObservation>> }>;
  reviewGroups: RecognitionReviewGroup[];
  baseline: Array<{ fieldKey: string; fieldLabel: string; value: string; support: number; partCount: number }>;
  adapterHealth: ReturnType<typeof projectNativeMetadataHealth>;
  sharedNativeWorkPending: boolean;
  pendingClientAdapters: Array<{ sourceId: string; fileName: string; contentHash: string; adapterCode: typeof BROWSER_PDF_OCR_ADAPTER_CODE }>;
  pdfOcrSources: Array<{
    sourceId: string;
    fileName: string;
    status: "pending" | "succeeded" | "partial" | "unsupported" | "failed" | "timeout";
    observationCount: number;
    diagnostics: string[];
    requiredOutcomes: Array<{ fieldKey: string; fieldLabel: string; outcome: "pending" | "found" | "conflict" | "not_found"; distinctValueCount: number; overflow: boolean }>;
  }>;
  partOwnerTargets: RecognitionPartOwnerTarget[];
};

export type RecognitionReviewGroup = {
  id: string;
  category: DrawingRecognitionCategory;
  fieldKey: string | null;
  fieldLabel: string;
  ownerType: string | null;
  ownerId: string | null;
  primaryCandidateId: string;
  memberCandidateIds: string[];
  distinctValues: string[];
  conflictState: "none" | "conflict";
  reviewState: string;
  proposedValue: string | null;
  currentFormalValue: string | null;
  observations: Array<ReturnType<typeof mapObservation> & { candidateId: string; sourceFileName: string | null; sourceRole: string | null }>;
};

function now() {
  return new Date().toISOString();
}

function sourceSetFingerprintForRows(sources: FileSourceRow[]) {
  return sha256Canonical([...sources]
    .sort((left, right) => Number(left.sort_order) - Number(right.sort_order) || left.file_asset_id.localeCompare(right.file_asset_id))
    .map((source) => ({
      fileAssetId: source.file_asset_id,
      contentHash: source.content_hash,
      storageGeneration: source.storage_generation ?? "",
      role: source.source_role
    })));
}

function isUnsetFormalValue(value: string | null | undefined) {
  const normalized = value?.trim();
  return !normalized;
}

function mapSession(row: SessionRow) {
  return {
    id: row.id,
    companyId: row.company_id,
    sourceContextType: row.source_context_type,
    sourceContextId: row.source_context_id,
    sourceLineageKey: row.source_lineage_key,
    drawingId: row.drawing_id,
    drawingRevisionId: row.drawing_revision_id,
    sourceSetFingerprint: row.source_set_fingerprint,
    sessionPurpose: row.session_purpose ?? "recognition",
    evidenceOriginSessionId: row.evidence_origin_session_id,
    status: row.status,
    priority: Number(row.priority),
    attemptCount: Number(row.attempt_count),
    rowVersion: Number(row.row_version),
    warningCount: Number(row.warning_count),
    conflictCount: Number(row.conflict_count),
    unclassifiedCount: Number(row.unclassified_count),
    errorCode: row.error_code,
    errorSummary: row.error_summary,
    supersedesSessionId: row.supersedes_session_id,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    formalizedBy: row.formalized_by,
    formalizedAt: row.formalized_at
  };
}

function mapSource(row: SourceRow) {
  return {
    id: row.id,
    fileAssetId: row.file_asset_id,
    contentHash: row.content_hash,
    storageGeneration: row.storage_generation,
    fileName: row.file_name,
    fileExt: row.file_ext,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size),
    sourceRole: row.source_role,
    sortOrder: Number(row.sort_order),
    adapterPlan: parseJsonValue<string[]>(row.adapter_plan_json, [])
  };
}

async function reservePersonalNativeWork(client: AsyncDatabaseClient, session: SessionRow) {
  if (!session.batch_deadline || session.company_dispatch || !session.initiator_principal_id) return false;
  const device = await client.queryOne<{ available: number }>(
    `SELECT 1 AS available FROM windows_service_devices device
     WHERE device.company_id=:companyId AND device.owner_principal_id=:principalId
       AND NOT device.is_company_parser AND device.status='active' AND device.instance_id IS NOT NULL
       AND device.last_seen_at > clock_timestamp()-interval '30 seconds'
       AND NOT EXISTS (
         SELECT 1 FROM worker_capability_heartbeats heartbeat
         WHERE heartbeat.worker_id=(device.id || ':' || device.instance_id)
           AND heartbeat.capability_code='solidworks_document_manager'
           AND heartbeat.status='blocked' AND heartbeat.last_seen_at > clock_timestamp()-interval '30 seconds'
       )
       AND EXISTS (SELECT 1 FROM drawing_recognition_sources source
         WHERE source.company_id=:companyId AND source.session_id=:sessionId
           AND source.adapter_plan_json::jsonb @> :nativePlan::jsonb)
     LIMIT 1`,
    {companyId:session.company_id,principalId:session.initiator_principal_id,sessionId:session.id,
      nativePlan:JSON.stringify([SOLIDWORKS_NATIVE_ADAPTER_CODE])}
  );
  if (!device) return false;
  // A device heartbeat alone does not authorize CAD downloads. Keep the
  // filename/PDF fallback when only the browser path is authorized.
  try {
    await requireRecognitionJobAuthority(client, session, { requireCurrentPolicy: true });
    return true;
  } catch (error) {
    if (error instanceof DrawingRecognitionError && error.code === "RECOGNITION_INITIATOR_AUTHORITY_DENIED") return false;
    throw error;
  }
}


function hasConcurrentNativeAndPdfSources(session: SessionRow, sources: SourceRow[]) {
  if (!session.company_dispatch && !session.batch_deadline) return false;
  const plans = sources.map(source => parseJsonValue<string[]>(source.adapter_plan_json, []));
  return plans.some(plan => plan.includes(SOLIDWORKS_NATIVE_ADAPTER_CODE))
    && plans.some(plan => plan.includes(BROWSER_PDF_OCR_ADAPTER_CODE));
}

function mapCandidate(row: CandidateRow) {
  const note = projectCustomField(row);
  const semantics = canonicalizeRecognitionSemantics({ category: row.category, fieldKey: row.field_key, ownerType: row.proposed_owner_type, ownerId: row.proposed_owner_id });
  const currentFormalValue = canonicalizeRecognitionValue(semantics.fieldKey, row.current_formal_value);
  return {
    id: row.id,
    category: semantics.category,
    fieldKey: note?.fieldKey ?? semantics.fieldKey,
    fieldLabel: note?.fieldLabel ?? canonicalRecognitionFieldLabel(semantics.fieldKey, row.field_label),
    rawValue: row.raw_value,
    proposedValue: note?.proposedValue ?? canonicalizeRecognitionValue(semantics.fieldKey, row.proposed_value),
    normalizedValue: canonicalizeRecognitionValue(semantics.fieldKey, row.normalized_value),
    proposedOwnerType: semantics.ownerType,
    proposedOwnerId: semantics.ownerId,
    applicabilityScope: row.applicability_scope,
    variantStatus: row.variant_status,
    confidenceBand: row.confidence_band,
    reviewState: row.review_state === "conflict" && isUnsetFormalValue(currentFormalValue) ? "proposed" : row.review_state,
    currentFormalValue,
    currentFormalFingerprint: row.current_formal_fingerprint,
    groupKey: row.group_key,
    sortOrder: Number(row.sort_order),
    rowVersion: Number(row.row_version)
  };
}

function mapObservation(row: ObservationRow) {
  return {
    id: row.id,
    sourceId: row.source_id,
    rawText: row.raw_text,
    rawValue: row.raw_value,
    normalizedValue: row.normalized_value,
    locationKind: row.location_kind,
    pageNumber: row.page_number === null ? null : Number(row.page_number),
    sheetName: row.sheet_name,
    configurationName: row.configuration_name,
    geometry: parseJsonValue<Record<string, unknown> | null>(row.geometry_json, null),
    confidenceBand: row.confidence_band,
    extractorCode: row.extractor_code,
    extractorVersion: row.extractor_version,
    capturedAt: row.captured_at
  };
}

function normalizedPageGeometry(value: Record<string, unknown> | null) {
  if (!value || value.coordinateSpace !== "normalized_page" || value.origin !== "top_left") return false;
  const numbers = [value.x, value.y, value.width, value.height].map(Number);
  return numbers.every(Number.isFinite) && numbers[0] >= 0 && numbers[1] >= 0 && numbers[2] > 0 && numbers[3] > 0
    && numbers[0] + numbers[2] <= 1.000001 && numbers[1] + numbers[3] <= 1.000001;
}

function projectReviewGroups(
  candidates: Array<ReturnType<typeof mapCandidate> & { observations: Array<ReturnType<typeof mapObservation>> }>,
  sources: SourceRow[]
): RecognitionReviewGroup[] {
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const groups = new Map<string, Array<ReturnType<typeof mapCandidate> & { observations: Array<ReturnType<typeof mapObservation>> }>>();
  for (const candidate of candidates) {
    const key = sha256Canonical({ category: candidate.category, fieldKey: candidate.fieldKey, ownerType: candidate.proposedOwnerType, ownerId: candidate.proposedOwnerId });
    const list = groups.get(key) ?? [];
    list.push(candidate);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([id, members]) => {
    const distinctValues = [...new Set(members.map((member) => member.normalizedValue ?? member.proposedValue).filter((value): value is string => Boolean(value)))].sort();
    const preferredValue = distinctValues.length === 1 ? distinctValues[0] : null;
    const primary = [...members].sort((left, right) => {
      const leftMatchesPreferredValue = preferredValue !== null && (left.normalizedValue ?? left.proposedValue) === preferredValue;
      const rightMatchesPreferredValue = preferredValue !== null && (right.normalizedValue ?? right.proposedValue) === preferredValue;
      const leftLocatablePdf = left.observations.some((observation) => normalizedPageGeometry(observation.geometry) && sourceById.get(observation.sourceId)?.file_ext.toLowerCase() === "pdf");
      const rightLocatablePdf = right.observations.some((observation) => normalizedPageGeometry(observation.geometry) && sourceById.get(observation.sourceId)?.file_ext.toLowerCase() === "pdf");
      return Number(rightMatchesPreferredValue) - Number(leftMatchesPreferredValue)
        || Number(rightLocatablePdf) - Number(leftLocatablePdf)
        || left.sortOrder - right.sortOrder
        || left.id.localeCompare(right.id);
    })[0];
    const currentFormalValue = [...new Set(members.map((member) => member.currentFormalValue?.trim()).filter((value): value is string => Boolean(value)))].join(" ／ ") || null;
    const hasConflictMember = members.some((member) => member.reviewState === "conflict");
    const hasBlockedMember = members.some((member) => member.reviewState === "blocked");
    const observations = members.flatMap((member) => member.observations.map((observation) => ({
      ...observation,
      candidateId: member.id,
      sourceFileName: sourceById.get(observation.sourceId)?.file_name ?? null,
      sourceRole: sourceById.get(observation.sourceId)?.source_role ?? null
    })));
    return {
      id,
      category: primary.category,
      fieldKey: primary.fieldKey,
      fieldLabel: primary.fieldLabel,
      ownerType: primary.proposedOwnerType,
      ownerId: primary.proposedOwnerId,
      primaryCandidateId: primary.id,
      memberCandidateIds: members.map((member) => member.id).sort(),
      distinctValues,
      conflictState: distinctValues.length > 1 ? "conflict" as const : "none" as const,
      reviewState: distinctValues.length > 1 || hasConflictMember
        ? "conflict"
        : preferredValue !== null
          ? primary.reviewState
          : hasBlockedMember ? "blocked" : primary.reviewState,
      proposedValue: primary.proposedValue,
      currentFormalValue,
      observations
    };
  }).sort((left, right) => `${left.category}:${left.fieldKey ?? ""}:${left.id}`.localeCompare(`${right.category}:${right.fieldKey ?? ""}:${right.id}`));
}

function projectPdfOcrSources(
  sources: SourceRow[],
  adapterResults: AdapterResultRow[],
  candidates: Array<ReturnType<typeof mapCandidate> & { observations: Array<ReturnType<typeof mapObservation>> }>
) {
  return sources.flatMap((source) => {
    const adapterPlan = parseJsonValue<string[]>(source.adapter_plan_json, []);
    if (!adapterPlan.includes(BROWSER_PDF_OCR_ADAPTER_CODE)) return [];
    const result = adapterResults.find((item) => item.source_id === source.id && item.adapter_code === BROWSER_PDF_OCR_ADAPTER_CODE);
    const diagnostics = result ? parseJsonValue<string[]>(result.diagnostics_json, []).filter((item) => !item.startsWith("result_fingerprint:")) : [];
    const requiredOutcomes = DRAWING_OCR_POLICY.fields.filter((field) => field.tier === 0).map((field) => {
      const requiredFieldKey = canonicalizeRecognitionSemantics({ category: field.category, fieldKey: field.key }).fieldKey;
      const values = new Set(candidates
        .filter((candidate) => candidate.fieldKey === requiredFieldKey)
        .filter((candidate) => candidate.observations.some((observation) => observation.sourceId === source.id && observation.extractorCode === BROWSER_PDF_OCR_ADAPTER_CODE))
        .map((candidate) => candidate.normalizedValue)
        .filter((value): value is string => Boolean(value)));
      const overflow = diagnostics.includes(`required_field_conflict_overflow:${field.key}`);
      const outcome = !result
        ? "pending"
        : overflow || values.size > 1 || diagnostics.includes(`required_field_conflict:${field.key}`)
          ? "conflict"
          : values.size > 0
            ? "found"
            : "not_found";
      return { fieldKey: field.key, fieldLabel: field.label, outcome, distinctValueCount: values.size, overflow } as const;
    });
    return [{
      sourceId: source.id,
      fileName: source.file_name,
      status: result ? result.status as "succeeded" | "partial" | "unsupported" | "failed" | "timeout" : "pending" as const,
      observationCount: Number(result?.observation_count ?? 0),
      diagnostics,
      requiredOutcomes
    }];
  });
}

export class DrawingRecognitionAsyncRepository {
  constructor(private readonly client: AsyncDatabaseClient) {}

  /**
   * Read the current canonical source basis for a context without creating or
   * mutating a recognition session.  Submit/commit guards use this one method
   * so source-set hashing cannot drift from create/amend/formalize semantics.
   */
  async readCurrentSourceBasis(input: {
    companyId: string;
    sourceContextType: DrawingRecognitionSourceContextType;
    sourceContextId: string;
  }) {
    const sources = await this.listContextSources(input.companyId, input.sourceContextType, input.sourceContextId);
    return {
      sourceSetFingerprint: input.sourceContextType === "drawing_revision" ? engineeringSourceFingerprint(sources) : sourceSetFingerprintForRows(sources),
      sources: sources.map((source) => ({
        fileAssetId: source.file_asset_id,
        contentHash: source.content_hash,
        storageGeneration: source.storage_generation,
        sourceRole: source.source_role,
        sortOrder: Number(source.sort_order)
      }))
    };
  }

  private async listPartOwnerTargets(client: AsyncDatabaseClient, session: SessionRow): Promise<RecognitionPartOwnerTarget[]> {
    if (!session.drawing_id) return [];
    const rows = await client.query<{
      id: string;
      part_number: string;
      record_status: string;
      owner_source: "formal" | "draft";
    }>(
      `SELECT part.id, part.part_number, part.record_status, 'formal' AS owner_source
       FROM drawings drawing
       JOIN drawing_part_links link ON link.drawing_number_id = drawing.formal_drawing_number_id
       JOIN part_numbers part ON part.id = link.part_number_id
       WHERE drawing.id = :drawingId AND drawing.company_id = :companyId AND part.company_id = :companyId
       UNION ALL
       SELECT draft.id, reservation.candidate_code AS part_number, 'Draft' AS record_status, 'draft' AS owner_source
       FROM drawings drawing
       JOIN numbering_draft_parts draft ON draft.workspace_id = drawing.workspace_id AND draft.company_id = drawing.company_id
       JOIN number_candidate_reservations reservation ON reservation.id = draft.candidate_reservation_id
         AND reservation.company_id = drawing.company_id AND reservation.reservation_state = 'active'
       WHERE drawing.id = :drawingId AND drawing.company_id = :companyId`,
      { drawingId: session.drawing_id, companyId: session.company_id }
    );
    return rows.map((row) => ({
      id: row.id,
      partNumber: row.part_number,
      recordStatus: row.record_status,
      source: row.owner_source
    }));
  }

  private resolvePartOwner(
    targets: RecognitionPartOwnerTarget[],
    input: { suppliedOwnerId?: string | null; anchorPartNumber?: string | null; configurationName?: string | null; allowUnanchored?: boolean }
  ) {
    return resolveRecognitionPartOwner({ targets, ...input });
  }

  private partOwnerError(resolution: RecognitionPartOwnerResolution, ownerId: string | null | undefined): DrawingRecognitionError {
    if (resolution.kind === "ambiguous") {
      return new DrawingRecognitionError("RECOGNITION_PART_OWNER_AMBIGUOUS", "此圖面工作有多個可能料號，請指定正確料號後再繼續。", 422);
    }
    if (!ownerId) {
      return new DrawingRecognitionError("RECOGNITION_PART_OWNER_REQUIRED", "此欄位尚未指定料號歸屬；請先完成歸屬，或改為延後／忽略。", 422);
    }
    return new DrawingRecognitionError("RECOGNITION_PART_OWNER_INVALID", "指定料號不屬於此圖面工作、公司不符或已失效。", 422);
  }

  private async assertDrawingRevisionWorkBasis(client: AsyncDatabaseClient, input: { companyId: string; drawingRevisionId: string | null; allowEvidence: boolean }) {
    if (!input.drawingRevisionId) return;
    const work = await client.queryOne<{ id: string; company_id: string; drawing_id: string; branch_id: string }>(
      `SELECT work.id, work.company_id, work.drawing_id, work.branch_id
       FROM drawing_revision_works work
       JOIN canonical_workbench_states state ON state.work_id = work.id AND state.company_id = work.company_id
       WHERE work.company_id = :companyId AND state.revision_id = :drawingRevisionId AND state.entity_type = 'drawing'
       LIMIT 1`, input
    );
    if (!work) return;
    await new DrawingRevisionWorkAsyncRepository(client).assertWorkMutationBasis(client, work, { cleanup: input.allowEvidence });
  }

  /** Recognition writes are owner-phase only; review/released lifecycle is a hard server boundary. */
  async assertRecognitionWriteLifecycle(session: Pick<SessionRow, "company_id" | "drawing_revision_id">) {
    if (!session.drawing_revision_id) return;
    const row = await this.client.queryOne<{ handling: string | null; lifecycle_state: string | null }>(
      `SELECT state.handling, revision.lifecycle_state
         FROM drawing_revisions revision
         LEFT JOIN canonical_workbench_states state
           ON state.company_id = revision.company_id
          AND state.entity_type = 'drawing'
          AND state.revision_id = revision.id
        WHERE revision.id = :drawingRevisionId AND revision.company_id = :companyId
        ORDER BY CASE WHEN state.work_id IS NOT NULL THEN 0 ELSE 1 END
        LIMIT 1`,
      { companyId: session.company_id, drawingRevisionId: session.drawing_revision_id }
    );
    if (!row) return;
    if (["in_review", "rd_controlled", "released"].includes(String(row.lifecycle_state))
      || ["review_owner", "system", "system_admin", "blocked"].includes(String(row.handling))) {
      throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_REVIEWABLE", "圖面已進入送審或受控狀態，不能再修改辨識結果。", 409);
    }
  }

  /** A new Part-work transfer may reuse controlled evidence, but never an in-review source. */
  async assertPartWorkAmendmentLifecycle(session: Pick<SessionRow, "company_id" | "drawing_revision_id">) {
    if (!session.drawing_revision_id) return this.assertRecognitionWriteLifecycle(session);
    const revision = await this.client.queryOne<{ lifecycle_state: string }>(
      "SELECT lifecycle_state FROM drawing_revisions WHERE id=:id AND company_id=:companyId",
      { id: session.drawing_revision_id, companyId: session.company_id });
    if (revision && ["released", "rd_controlled"].includes(revision.lifecycle_state)) return;
    await this.assertRecognitionWriteLifecycle(session);
  }

  private async effectiveConflictCount(sessionId: string) {
    const conflict = await this.client.queryOne<{ count: number | string }>(
      `SELECT COUNT(*) AS count FROM drawing_recognition_candidates
       WHERE session_id = :sessionId AND review_state = 'conflict'
         AND TRIM(COALESCE(current_formal_value, '')) <> ''`,
      { sessionId }
    );
    return Number(conflict?.count ?? 0);
  }

  async createSession(input: {
    batch?: { workId: string; generation: number };
    companyId: string;
    actorId: string;
    initiatorPrincipalId?: string;
    verifiedInitiator?: VerifiedPrincipalRequest;
    sourceContextType: DrawingRecognitionSourceContextType;
    sourceContextId: string;
    sourceAssetIds?: string[];
    drawingId?: string | null;
    drawingRevisionId?: string | null;
    supersedesSessionId?: string | null;
    sessionPurpose?: "recognition" | "rerun" | "amendment";
    evidenceOriginSessionId?: string | null;
    partWorkOnly?: boolean;
  }) {
    if (this.client.kind === "postgres" &&
        (!input.initiatorPrincipalId || input.initiatorPrincipalId.length > 255)) {
      throw new DrawingRecognitionError("RECOGNITION_PRINCIPAL_REQUIRED",
        "此辨識工作缺少已驗證的發起者身分。", 403);
    }
    if (input.verifiedInitiator && (input.verifiedInitiator.session.principalId !== input.initiatorPrincipalId ||
        input.verifiedInitiator.profile.companyId !== input.companyId || input.verifiedInitiator.profile.pdmUserId !== input.actorId)) {
      throw new DrawingRecognitionError('RECOGNITION_VERIFIED_ACTOR_MISMATCH', '辨識發起者資料不一致。', 403);
    }
    const requestedPurpose = input.sessionPurpose ?? "recognition";
    return this.client.transaction(async (client) => {
      const repository = new DrawingRecognitionAsyncRepository(client);
      const scope = await repository.resolveContextScope(input.companyId, input.sourceContextType, input.sourceContextId);
      if (!scope) throw new DrawingRecognitionError("RECOGNITION_CONTEXT_NOT_FOUND", "找不到可辨識的圖面來源。", 404);
      const partWorkAmendment = requestedPurpose === "amendment" && input.partWorkOnly === true;
      if (partWorkAmendment) await repository.assertPartWorkAmendmentLifecycle({company_id:input.companyId,drawing_revision_id:scope.drawing_revision_id});
      if (input.sourceContextType === "drawing_revision" && !partWorkAmendment) await repository.assertDrawingRevisionWorkBasis(client, { companyId: input.companyId, drawingRevisionId: input.drawingRevisionId ?? scope.drawing_revision_id, allowEvidence: false });
      const available = await repository.listContextSources(input.companyId, input.sourceContextType, input.sourceContextId);
      const requested = new Set((input.sourceAssetIds ?? []).filter(Boolean));
      const sources = requested.size > 0 ? available.filter((source) => requested.has(source.file_asset_id)) : available;
      if (sources.length === 0 || (requested.size > 0 && sources.length !== requested.size)) {
        throw new DrawingRecognitionError("RECOGNITION_SOURCE_SCOPE_INVALID", "來源檔案不屬於指定圖面範圍。", 404);
      }
      if (sources.some((source) => !source.content_hash)) {
        throw new DrawingRecognitionError("RECOGNITION_SOURCE_HASH_REQUIRED", "來源檔案尚未具備內容指紋。", 422);
      }
      const ordered = [...sources].sort((left, right) => Number(left.sort_order) - Number(right.sort_order) || left.file_asset_id.localeCompare(right.file_asset_id));
      const sourceSetFingerprint = input.sourceContextType === "drawing_revision" ? engineeringSourceFingerprint(ordered) : sourceSetFingerprintForRows(ordered);
      const sourceLineageKey = `${input.sourceContextType}:${input.sourceContextId}`;
      const sessionPurpose = requestedPurpose;
      const evidenceOriginSessionId = input.evidenceOriginSessionId ?? null;
      let inheritedLayouts: SessionRow["batch_layout_history"];
      if (sessionPurpose === "amendment") {
        if (!input.supersedesSessionId) throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_PARENT_REQUIRED", "編輯辨識需要指定原本的成功版本。", 400);
        if (!evidenceOriginSessionId) throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_ORIGIN_REQUIRED", "編輯辨識需要保留原辨識工作來源。", 400);
        const parent = await client.queryOne<SessionRow>(
          "SELECT * FROM drawing_recognition_sessions WHERE id = :id AND company_id = :companyId",
          { id: input.supersedesSessionId, companyId: input.companyId }
        );
        if (!parent) throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_PARENT_NOT_FOUND", "找不到原本的辨識成功版本。", 404);
        if (parent.status !== "formalized") throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_PARENT_NOT_FORMALIZED", "只有已寫入 PDM 的辨識版本可以編輯。", 409);
        const expectedOrigin = parent.evidence_origin_session_id ?? parent.id;
        if (expectedOrigin !== evidenceOriginSessionId) throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_ORIGIN_INVALID", "辨識編輯來源鏈不一致，請重新載入。", 409);
        const origin = await client.queryOne<SessionRow>(
          "SELECT * FROM drawing_recognition_sessions WHERE id = :id AND company_id = :companyId",
          { id: evidenceOriginSessionId, companyId: input.companyId }
        );
        if (!origin) throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_ORIGIN_NOT_FOUND", "找不到原辨識工作，無法建立編輯版本。", 404);
        if (origin.source_lineage_key !== sourceLineageKey) throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_SCOPE_INVALID", "編輯版本必須沿用原辨識工作來源範圍。", 409);
        inheritedLayouts = parent.batch_layout_history;
        if (parent.source_set_fingerprint !== sourceSetFingerprint) throw new DrawingRecognitionError("RECOGNITION_SOURCE_SET_STALE", "原辨識來源檔案已變更，請先重新辨識後再編輯。", 409, true);
        const openAmendment = await client.queryOne<{ id: string }>(
          `SELECT id FROM drawing_recognition_sessions
           WHERE company_id = :companyId AND session_purpose = 'amendment'
             AND evidence_origin_session_id = :evidenceOriginSessionId
             AND status IN ('queued', 'extracting', 'review_ready', 'extraction_partial', 'ready_to_formalize')
           LIMIT 1`,
          { companyId: input.companyId, evidenceOriginSessionId }
        );
        if (openAmendment) {
          const existingOpen = await client.queryOne<SessionRow>(
            "SELECT * FROM drawing_recognition_sessions WHERE id = :id AND company_id = :companyId",
            { id: openAmendment.id, companyId: input.companyId }
          );
          if (existingOpen) return mapSession(existingOpen);
        }
      }
      const deduplicationKeyBase = sha256Canonical({
        ...(input.batch ? { attempt: crypto.randomUUID() } : {}),
        companyId: input.companyId,
        sourceLineageKey,
        sourceSetFingerprint,
        sessionPurpose,
        evidenceOriginSessionId,
        rerunOf: input.supersedesSessionId ?? null
      });
      const existingAny = await client.queryOne<Pick<SessionRow, "status"> & { id: string }>(
        "SELECT id, status FROM drawing_recognition_sessions WHERE company_id = :companyId AND deduplication_key = :deduplicationKey",
        { companyId: input.companyId, deduplicationKey: deduplicationKeyBase }
      );
      // A cancelled attempt remains immutable history.  It must not prevent a
      // later retry from creating a new successor, while a live attempt keeps
      // deterministic de-duplication and the single-open-amendment invariant.
      const deduplicationKey = existingAny?.status === "cancelled"
        ? sha256Canonical({ base: deduplicationKeyBase, retry: crypto.randomUUID() })
        : deduplicationKeyBase;
      const existing = existingAny?.status === "cancelled" ? null : await client.queryOne<SessionRow>(
        "SELECT * FROM drawing_recognition_sessions WHERE company_id = :companyId AND deduplication_key = :deduplicationKey",
        { companyId: input.companyId, deduplicationKey }
      );
      if (existing) return mapSession(existing);

      const timestamp = now();
      const latest = await client.queryOne<SessionRow>(
        `SELECT * FROM drawing_recognition_sessions
         WHERE company_id = :companyId AND source_lineage_key = :sourceLineageKey
         ORDER BY created_at DESC, id DESC LIMIT 1`,
        { companyId: input.companyId, sourceLineageKey }
      );
      if (input.batch) {
        // Retain the last confirmed lineage. Superseded draft candidates remain
        // immutable evidence but must no longer accept decisions or handoffs.
        await client.execute(
          `UPDATE drawing_recognition_sessions SET status='cancelled', cancelled_at=:timestamp,
            error_code='superseded', error_summary='已由工程師重新辨識。', row_version=row_version+1, updated_at=:timestamp
            WHERE company_id=:companyId AND source_lineage_key=:sourceLineageKey
              AND status IN ('queued','extracting','review_ready','extraction_partial','ready_to_formalize')`,
          { companyId: input.companyId, sourceLineageKey, timestamp });
      } else if (latest?.status === "queued") {
        await client.execute(
          `UPDATE drawing_recognition_sessions SET status = 'cancelled', cancelled_at = :timestamp,
             error_code = 'source_set_superseded_before_claim', error_summary = '上傳檔案集合已更新，系統改用最新檔案重新辨識。',
             row_version = row_version + 1, updated_at = :timestamp
           WHERE id = :id AND status = 'queued'`,
          { id: latest.id, timestamp }
        );
      }

      const id = `recognition-${crypto.randomUUID()}`;
      const drawingId = input.drawingId ?? scope.drawing_id;
      const drawingRevisionId = input.drawingRevisionId ?? scope.drawing_revision_id;
      const initialStatus = sessionPurpose === "amendment" ? "ready_to_formalize" : "queued";
      const notBefore = sessionPurpose === "amendment" ? timestamp : new Date(Date.now() + 2_000).toISOString();
      const initiatorColumn = client.kind === "postgres" ? ", initiator_principal_id, initiator_authority_json" : "";
      const initiatorValue = client.kind === "postgres" ? ", :initiatorPrincipalId, CAST(:initiatorAuthority AS jsonb)" : "";
      await client.execute(
        `INSERT INTO drawing_recognition_sessions (
          id, company_id, source_context_type, source_context_id, source_lineage_key, drawing_id, drawing_revision_id,
          source_set_fingerprint, deduplication_key, session_purpose, evidence_origin_session_id, status, priority, not_before, supersedes_session_id,
          created_by${initiatorColumn}, created_at, updated_at
        ) VALUES (
          :id, :companyId, :sourceContextType, :sourceContextId, :sourceLineageKey, :drawingId, :drawingRevisionId,
          :sourceSetFingerprint, :deduplicationKey, :sessionPurpose, :evidenceOriginSessionId, :status, 100, :notBefore, :supersedesSessionId,
          :actorId${initiatorValue}, :timestamp, :timestamp
        )`,
        {
          id, companyId: input.companyId, sourceContextType: input.sourceContextType, sourceContextId: input.sourceContextId,
          sourceLineageKey, drawingId, drawingRevisionId, sourceSetFingerprint, deduplicationKey, sessionPurpose, evidenceOriginSessionId, status: initialStatus, notBefore,
          supersedesSessionId: input.supersedesSessionId ?? latest?.id ?? null,
          actorId: input.actorId, initiatorPrincipalId: input.initiatorPrincipalId ?? null,
          initiatorAuthority: input.verifiedInitiator ? JSON.stringify(principalJobInitiatorFromVerifiedRequest(input.verifiedInitiator)) : null, timestamp
        }
      );
      if (inheritedLayouts?.length) {
        await client.execute("UPDATE drawing_recognition_sessions SET batch_layout_history=CAST(:history AS jsonb) WHERE id=:id AND company_id=:companyId",
          { id, companyId:input.companyId, history:JSON.stringify(inheritedLayouts) });
      }
      if (input.batch) {
        await client.execute(
          `UPDATE drawing_recognition_sessions SET batch_work_id=:workId, batch_generation=:generation,
            batch_deadline=created_at + interval '10 minutes' WHERE id=:id AND company_id=:companyId`,
          { id, companyId: input.companyId, ...input.batch });
      }
      if (sessionPurpose !== "amendment") {
        for (let index = 0; index < ordered.length; index += 1) {
          const source = ordered[index];
          const adapterPlan = drawingRecognitionAdapterPlanForSource({ fileExt: source.file_ext });
          await client.execute(
            `INSERT INTO drawing_recognition_sources (
               id, session_id, company_id, file_asset_id, content_hash, storage_generation, file_name, file_ext,
               mime_type, file_size, source_role, sort_order, adapter_plan_json, created_at
             ) VALUES (
               :id, :sessionId, :companyId, :fileAssetId, :contentHash, :storageGeneration, :fileName, :fileExt,
               :mimeType, :fileSize, :sourceRole, :sortOrder, :adapterPlanJson, :timestamp
             )`,
            {
              id: `recognition-source-${crypto.randomUUID()}`, sessionId: id, companyId: input.companyId,
              fileAssetId: source.file_asset_id, contentHash: source.content_hash, storageGeneration: source.storage_generation,
              fileName: source.file_name, fileExt: source.file_ext, mimeType: source.mime_type,
              fileSize: Number(source.file_size), sourceRole: source.source_role, sortOrder: index,
              adapterPlanJson: JSON.stringify(adapterPlan), timestamp
            }
          );
        }
      } else {
        const parents = await client.query<{ id: string }>(
          `SELECT id FROM drawing_recognition_candidates
           WHERE session_id = :parentSessionId AND company_id = :companyId ORDER BY id`,
          { parentSessionId: input.supersedesSessionId, companyId: input.companyId }
        );
        for (const parent of parents) {
          // Use the same bounded identity for the candidate and every inherited
          // observation. Existing IDs and source evidence remain immutable.
          const candidateId = recognitionAmendmentCandidateId(input.companyId, id, parent.id);
          await client.execute(
            `INSERT INTO drawing_recognition_candidates (
               id, session_id, company_id, category, field_key, field_label, raw_value, proposed_value, normalized_value,
               proposed_owner_type, proposed_owner_id, applicability_scope, variant_status, confidence_band, review_state,
               current_formal_value, current_formal_fingerprint, group_key, sort_order, row_version, created_at, updated_at
             )
             SELECT :candidateId,
               :sessionId, candidate.company_id, candidate.category, candidate.field_key, candidate.field_label, candidate.raw_value,
               candidate.proposed_value, candidate.normalized_value, candidate.proposed_owner_type, candidate.proposed_owner_id,
               candidate.applicability_scope, candidate.variant_status, candidate.confidence_band, candidate.review_state,
               candidate.current_formal_value, candidate.current_formal_fingerprint, candidate.group_key, candidate.sort_order, 1,
               :timestamp, :timestamp
             FROM drawing_recognition_candidates candidate
             WHERE candidate.id = :parentCandidateId AND candidate.session_id = :parentSessionId AND candidate.company_id = :companyId`,
            { candidateId, parentCandidateId: parent.id, sessionId: id, parentSessionId: input.supersedesSessionId, companyId: input.companyId, timestamp }
          );
          await client.execute(
            `INSERT INTO drawing_recognition_candidate_observations (candidate_id, observation_id, company_id, created_at)
             SELECT :candidateId,
               link.observation_id, link.company_id, :timestamp
             FROM drawing_recognition_candidate_observations link
             JOIN drawing_recognition_candidates candidate ON candidate.id = link.candidate_id
               AND candidate.company_id = link.company_id
             WHERE candidate.id = :parentCandidateId AND candidate.session_id = :parentSessionId AND candidate.company_id = :companyId`,
            { candidateId, parentCandidateId: parent.id, parentSessionId: input.supersedesSessionId, companyId: input.companyId, timestamp }
          );
        }
      }
      const created = await client.queryOne<SessionRow>("SELECT * FROM drawing_recognition_sessions WHERE id = :id", { id });
      if (!created) throw new DrawingRecognitionError("RECOGNITION_SESSION_CREATE_FAILED", "辨識工作建立失敗。", 500);
      return mapSession(created);
    }, { serializable: requestedPurpose === "amendment" });
  }

  async assertSessionScope(input: { sessionId: string; companyId: string; actorId: string;
    principalId?: string; privileged: boolean }) {
    if (this.client.kind === "postgres" && !input.principalId) {
      throw new DrawingRecognitionError("RECOGNITION_PRINCIPAL_REQUIRED",
        "此辨識操作缺少已驗證的安全主體。", 403);
    }
    const principalOwnerColumn = this.client.kind === "postgres"
      ? ", owner_account.principal_id AS drawing_owner_principal_id" : "";
    const principalOwnerJoin = this.client.kind === "postgres"
      ? `LEFT JOIN ai_pdm_core.principal_accounts owner_account
           ON owner_account.pdm_user_id = drawing.owner_id
          AND owner_account.company_id = drawing.company_id` : "";
    const row = await this.client.queryOne<SessionRow & {
      drawing_owner_id: string | null; drawing_owner_principal_id?: string | null
    }>(
      `SELECT session.*, drawing.owner_id AS drawing_owner_id${principalOwnerColumn}
       FROM drawing_recognition_sessions session
       LEFT JOIN drawings drawing ON drawing.id = session.drawing_id AND drawing.company_id = session.company_id
       ${principalOwnerJoin}
       WHERE session.id = :sessionId AND session.company_id = :companyId`,
      { sessionId: input.sessionId, companyId: input.companyId }
    );
    if (!row) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
    const ownsSession = this.client.kind === "postgres"
      ? row.initiator_principal_id === input.principalId ||
        row.drawing_owner_principal_id === input.principalId
      : row.created_by === input.actorId || row.drawing_owner_id === input.actorId;
    if (!input.privileged && !ownsSession) {
      throw new DrawingRecognitionError("RECOGNITION_SESSION_FORBIDDEN", "你沒有權限處理這個辨識工作。", 403);
    }
    return row;
  }

  /** Re-read the authoritative current source set before every mutation. */
  private async assertCurrentSourceSet(session: SessionRow) {
    const sources = await this.listContextSources(session.company_id, session.source_context_type, session.source_context_id);
    if (sources.some((source) => !source.content_hash)) {
      throw new DrawingRecognitionError("RECOGNITION_SOURCE_HASH_REQUIRED", "辨識來源尚未具備內容指紋，請重新整理檔案後再試。", 409, true);
    }
    const currentFingerprint = session.source_context_type === "drawing_revision" ? engineeringSourceFingerprint(sources) : sourceSetFingerprintForRows(sources);
    // A pre-batch revision may carry the original binding fingerprint. Require
    // an exact match of every current id, generation, hash and role in that case.
    if (session.source_context_type === "drawing_revision" && !session.batch_deadline &&
        session.source_set_fingerprint === sourceSetFingerprintForRows(sources)) return session.source_set_fingerprint;
    if (currentFingerprint !== session.source_set_fingerprint) {
      throw new DrawingRecognitionError("RECOGNITION_SOURCE_SET_STALE", "辨識來源檔案已變更，請重新辨識後再寫入。", 409, true);
    }
    return currentFingerprint;
  }

  private async layoutBasis(session: SessionRow, evidence: SourceRow[]) {
    const active = await this.listContextSources(session.company_id, "drawing_revision", session.source_context_id);
    const project = (row: SourceRow | FileSourceRow): LayoutFile => ({
      fileAssetId: row.file_asset_id, sourceRole: row.source_role, storageGeneration: row.storage_generation,
      contentHash: row.content_hash, fileName: row.file_name
    });
    const previous = session.batch_layout_history?.at(-1)?.current ?? evidence.map(project);
    const current = active.map(project);
    const fingerprint = engineeringSourceFingerprint(active);
    const stale = fingerprint !== session.source_set_fingerprint;
    return { previous, current, fingerprint, stale, review: stale ? layoutComparison(previous,current) : null };
  }

  /** The route locks the actual work and its lease before this session.
   * Keep extraction evidence untouched. Record exactly which binding changed
   * and which engineer confirmed that it did not change the answers. */
  async adoptLayout(input: {verified:VerifiedPrincipalRequest; revisionId:string; sessionId:string;
    expectedRowVersion:number; expectedFingerprint:string}) {
    const {verified, revisionId, sessionId} = input;
    const companyId = verified.profile.companyId;
    const stale = () => new DrawingRecognitionError("RECOGNITION_LAYOUT_STALE", "圖檔或辨識結果已變更，請重新核對。", 409);
    const session = await this.client.queryOne<SessionRow>(`SELECT * FROM drawing_recognition_sessions
        WHERE company_id=:companyId AND drawing_revision_id=:revisionId AND source_context_type='drawing_revision'
          AND source_context_id=:revisionId AND status <> 'cancelled'
        ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE`, {companyId,revisionId});
    if (!session || session.id !== sessionId || Number(session.row_version) !== input.expectedRowVersion ||
      !["review_ready","extraction_partial","ready_to_formalize","formalized"].includes(session.status)
      || session.batch_deadline && !session.batch_end) throw stale();
    await this.assertRecognitionWriteLifecycle(session);
    await this.assertDrawingRevisionWorkBasis(this.client,{companyId,drawingRevisionId:revisionId,allowEvidence:false});
    const evidence = await this.client.query<SourceRow>(`SELECT * FROM drawing_recognition_sources
      WHERE company_id=:companyId AND session_id=:origin ORDER BY sort_order,id`,
      { companyId,origin:session.evidence_origin_session_id ?? session.id });
    const basis = await this.layoutBasis(session,evidence);
    if (!basis.review || input.expectedFingerprint !== basis.review.fingerprint) throw stale();
    const groups = basis.current.flatMap(file => canonicalCapabilityGroups("drawing_revision",file.sourceRole));
    for (const action of ["view","download","edit"] as const) {
      const denied = await authorizeDynamicResourceCapabilityInSnapshot(this.client,verified,groups,action);
      if (denied) throw new DrawingRecognitionError("RECOGNITION_PERMISSION_DENIED","缺少工程來源權限。",denied.status);
    }
    const history = { previous:basis.previous,current:basis.current,
      actorId:verified.profile.pdmUserId,principalId:verified.session.principalId,confirmedAt:now(),
      priorFingerprint:session.source_set_fingerprint,currentFingerprint:basis.fingerprint };
    await this.client.execute(`UPDATE drawing_recognition_sessions
       SET batch_layout_history=batch_layout_history || CAST(:history AS jsonb), source_set_fingerprint=:fingerprint,
           row_version=row_version+1, updated_at=clock_timestamp()
       WHERE company_id=:companyId AND id=:sessionId`,
       {companyId,sessionId,history:JSON.stringify([history]),fingerprint:basis.fingerprint});
    return this.getProjection(sessionId,companyId);
  }

  async getProjection(sessionId: string, companyId: string): Promise<RecognitionSessionProjection> {
    const session = await this.client.queryOne<SessionRow>(
      "SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId",
      { sessionId, companyId }
    );
    if (!session) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
    const evidenceSessionId = session.session_purpose === "amendment"
      ? session.evidence_origin_session_id ?? session.id
      : session.id;
    const sources = await this.client.query<SourceRow>(
      "SELECT * FROM drawing_recognition_sources WHERE session_id = :sessionId AND company_id = :companyId ORDER BY sort_order, id",
      { sessionId: evidenceSessionId, companyId }
    );
    const candidates = await this.client.query<CandidateRow>(
      "SELECT * FROM drawing_recognition_candidates WHERE session_id = :sessionId AND company_id = :companyId ORDER BY category, sort_order, id",
      { sessionId, companyId }
    );
    const observations = await this.client.query<ObservationRow & { candidate_id: string }>(
      `SELECT link.candidate_id, observation.*
       FROM drawing_recognition_candidate_observations link
       JOIN drawing_recognition_observations observation ON observation.id = link.observation_id
       JOIN drawing_recognition_candidates candidate ON candidate.id = link.candidate_id
         AND candidate.session_id = :sessionId AND candidate.company_id = :companyId
       WHERE link.company_id = :companyId AND observation.company_id = :companyId
         AND (observation.session_id = :sessionId OR observation.session_id = :evidenceSessionId)
       ORDER BY observation.captured_at, observation.id`,
      { sessionId, evidenceSessionId, companyId }
    );
    const adapterResults = await this.client.query<AdapterResultRow>(
      `SELECT id, source_id, adapter_code, adapter_version, status, observation_count, diagnostics_json, completed_at
       FROM drawing_recognition_adapter_results
       WHERE session_id = :evidenceSessionId AND company_id = :companyId
       ORDER BY completed_at DESC, id DESC`,
      { sessionId: evidenceSessionId, evidenceSessionId, companyId }
    );
    const partOwnerTargets = await this.listPartOwnerTargets(this.client, session);
    const byCandidate = new Map<string, ObservationRow[]>();
    for (const observation of observations) {
      const list = byCandidate.get(observation.candidate_id) ?? [];
      list.push(observation);
      byCandidate.set(observation.candidate_id, list);
    }
    const mappedCandidates = candidates.map((candidate) => ({
      ...mapCandidate(candidate),
      observations: (byCandidate.get(candidate.id) ?? []).map(mapObservation)
    }));
    const effectiveConflictCount = mappedCandidates.filter((candidate) => candidate.reviewState === "conflict").length;
    const layout = session.source_context_type === "drawing_revision" &&
      (session.batch_deadline || session.session_purpose === "amendment")
      ? await this.layoutBasis(session, sources) : null;
    const end = await batchEnd(this.client, session);
    const stopped = end === "cancelled" || session.status === "cancelled";
    const timedOut = end === "timeout";
    const pdfOcrSources = projectPdfOcrSources(sources, adapterResults, mappedCandidates);
    if (timedOut || stopped) {
      for (const source of pdfOcrSources) if (source.status === "pending") source.status = "timeout";
    }
    const sharedNativeWorkPending = hasConcurrentNativeAndPdfSources(session, sources)
      && ["queued", "extracting"].includes(session.status);
    return {
      ...mapSession(session),
      ...(session.batch_deadline ? { batchRunning: !end && !stopped } : {}),
      ...(layout?.stale ? { sourceStale:true, layoutReview:layout.review } : {}),
      ...(timedOut ? { status: candidates.length > 0 ? "extraction_partial" : "extraction_failed", errorSummary: "辨識逾時，僅保留已完成的結果。" } : {}),
      ...(stopped ? { status: "cancelled", errorSummary: "辨識已停止。" } : {}),
      sharedNativeWorkPending: sharedNativeWorkPending && !end,
      parserStatus: session.company_dispatch && ["queued", "extracting"].includes(session.status)
        && sources.some(source => /^(slddrw|sldasm|sldprt)$/i.test(source.file_ext.replace(/^\./, "")))
        ? await readCompanyParserWorkStatus(this.client, { companyId, reference: session.id, capability: "solidworks_document_manager" }) : null,
      conflictCount: effectiveConflictCount,
      sources: sources.map(mapSource),
      candidates: stopped ? [] : mappedCandidates,
      reviewGroups: stopped ? [] : projectReviewGroups(mappedCandidates, sources),
      baseline: stopped ? [] : calculateBaseline(mappedCandidates),
      adapterHealth: projectNativeMetadataHealth({
        sessionStatus: session.status,
        sources: sources.map((source) => ({ id: source.id, fileName: source.file_name })),
        adapterResults
      }),
      pendingClientAdapters: pdfOcrSources.filter((source) => source.status === "pending").map((source) => ({
        sourceId: source.sourceId,
        fileName: source.fileName,
        contentHash: sources.find((item) => item.id === source.sourceId)?.content_hash ?? "",
        adapterCode: BROWSER_PDF_OCR_ADAPTER_CODE
      })),
      pdfOcrSources,
      partOwnerTargets
    };
  }

  async getObservationEvidence(input: { sessionId: string; observationId: string; companyId: string }) {
    const observation = await this.client.queryOne<ObservationRow & { file_name: string; file_asset_id: string; source_role: string }>(
      `SELECT observation.*, source.file_name, source.file_asset_id, source.source_role
       FROM drawing_recognition_observations observation
       JOIN drawing_recognition_sources source ON source.id = observation.source_id
       JOIN drawing_recognition_candidate_observations candidateLink ON candidateLink.observation_id = observation.id
       JOIN drawing_recognition_candidates candidate ON candidate.id = candidateLink.candidate_id
         AND candidate.session_id = :sessionId AND candidate.company_id = :companyId
       WHERE observation.id = :observationId
         AND observation.company_id = :companyId AND source.company_id = :companyId`,
      input
    );
    if (!observation) throw new DrawingRecognitionError("RECOGNITION_OBSERVATION_NOT_FOUND", "找不到辨識證據。", 404);
    return {
      ...mapObservation(observation),
      fileName: observation.file_name,
      fileAssetId: observation.file_asset_id,
      sourceRole: observation.source_role
    };
  }

  async latestForDrawing(companyId: string, drawingId: string) {
    const row = await this.client.queryOne<SessionRow>(
      `SELECT * FROM drawing_recognition_sessions WHERE company_id = :companyId AND drawing_id = :drawingId
       ORDER BY created_at DESC, id DESC LIMIT 1`,
      { companyId, drawingId }
    );
    return row ? { ...mapSession(row), conflictCount: await this.effectiveConflictCount(row.id) } : null;
  }

  async latestForPart(companyId: string, partId: string) {
    const row = await this.client.queryOne<SessionRow>(
      `SELECT DISTINCT session.*
       FROM drawing_recognition_sessions session
       JOIN drawing_recognition_candidates candidate
         ON candidate.session_id = session.id AND candidate.company_id = session.company_id
       WHERE session.company_id = :companyId
         AND candidate.proposed_owner_type = 'part_number'
         AND candidate.proposed_owner_id = :partId
       ORDER BY session.updated_at DESC, session.created_at DESC, session.id DESC
       LIMIT 1`,
      { companyId, partId }
    );
    return row ? mapSession(row) : null;
  }

  async latestForDrawingNumber(drawingNumber: string, companyId: string) {
    const row = await this.client.queryOne<SessionRow>(
      `SELECT session.* FROM drawing_recognition_sessions session
       LEFT JOIN drawing_revisions revision
         ON revision.id = session.drawing_revision_id AND revision.company_id = session.company_id
       JOIN drawings drawing
         ON drawing.company_id = session.company_id
        AND (drawing.id = session.drawing_id OR drawing.id = revision.drawing_id)
       WHERE session.company_id = :companyId AND drawing.drawing_number = :drawingNumber
         AND session.status <> 'cancelled'
       ORDER BY session.created_at DESC, session.id DESC LIMIT 1`,
      { companyId, drawingNumber }
    );
    if (!row) return null;
    const evidenceSessionId = row.session_purpose === "amendment"
      ? row.evidence_origin_session_id ?? row.id
      : row.id;
    const sources = await this.client.query<{ file_asset_id: string }>(
      `SELECT file_asset_id FROM drawing_recognition_sources
       WHERE session_id = :sessionId AND company_id = :companyId
       ORDER BY sort_order, id`,
      { sessionId: evidenceSessionId, companyId }
    );
    return { ...mapSession(row), conflictCount: await this.effectiveConflictCount(row.id), sourceAssetIds: sources.map((source) => source.file_asset_id) };
  }

  async claimJob(input: CompanyParserJobScope & {
    workerId: string;
    companyId: string;
    ownerPrincipalId?: string;
    maxAttempts: number;
    allowNativeSources: boolean;
    targetSessionId?: string;
    targetCompanyId?: string;
  }) {
    return this.client.transaction(async (client) => {
      const lock = client.kind === "postgres" ? " FOR UPDATE SKIP LOCKED" : "";
      const timestamp = now();
      const staleBefore = new Date(Date.now() - 60_000).toISOString();
      if (Boolean(input.targetSessionId) !== Boolean(input.targetCompanyId)) {
        throw new DrawingRecognitionError("RECOGNITION_JOB_TARGET_INVALID", "指定辨識工作必須同時包含工作與公司範圍。", 400);
      }
      if (!input.companyId.trim() || (input.targetCompanyId && input.targetCompanyId !== input.companyId)) {
        throw new DrawingRecognitionError("RECOGNITION_JOB_TARGET_INVALID", "辨識工作公司範圍不符。", 400);
      }
      const browserBaseline = Boolean(input.targetSessionId) && input.workerId.startsWith("browser-baseline-");
      if (client.kind === "postgres" && !browserBaseline && !input.companyParser && !input.ownerPrincipalId?.trim()) return null;
      const generation = input.companyParser ? await readCompanyParserLeaseGeneration(client, input.companyParser, true) : null;
      if (input.companyParser && (generation === null || input.companyParser.companyId !== input.companyId || browserBaseline)) return null;
      const targetFilter = input.targetSessionId
        ? "AND id = :targetSessionId"
        : "";
      const ownerFilter = client.kind === "postgres" && !browserBaseline
        ? input.companyParser ? "AND job.company_dispatch"
          : `AND initiator_principal_id=:ownerPrincipalId AND (${personalCompanyParserClaimFilter})`
        : "";
      const claimableState = input.targetSessionId
        ? "status = 'queued'"
        : `(
           (status = 'queued' AND (not_before IS NULL OR not_before <= :timestamp))
           OR (status = 'extracting' AND heartbeat_at IS NOT NULL AND heartbeat_at < :staleBefore)
         )`;
      const browserMixedNativeFilter = client.kind === "postgres" && browserBaseline
        ? `AND (NOT job.company_dispatch OR NOT EXISTS (
             SELECT 1 FROM drawing_recognition_sources native_source
             WHERE native_source.session_id=job.id AND native_source.company_id=job.company_id
               AND native_source.adapter_plan_json::jsonb @> :nativeAdapterPlan::jsonb
           ) OR NOT EXISTS (
             SELECT 1 FROM drawing_recognition_sources pdf_source
             WHERE pdf_source.session_id=job.id AND pdf_source.company_id=job.company_id
               AND pdf_source.adapter_plan_json::jsonb @> :pdfAdapterPlan::jsonb
           ))`
        : "";
      const session = await client.queryOne<SessionRow>(
        `SELECT * FROM drawing_recognition_sessions job
         WHERE company_id = :companyId AND attempt_count < :maxAttempts AND ${claimableState} ${targetFilter}
           ${client.kind === "postgres" ? `AND (job.batch_deadline IS NULL OR (job.batch_end IS NULL
             AND job.batch_deadline>clock_timestamp() AND EXISTS (SELECT 1 FROM workbench_edit_leases lease
               WHERE lease.company_id=job.company_id AND lease.work_id=job.batch_work_id AND lease.work_kind='drawing'
               AND lease.generation=job.batch_generation AND lease.expires_at>clock_timestamp())))` : ""}
           ${ownerFilter}
           ${browserMixedNativeFilter}
           AND (:allowNativeSources=0 OR EXISTS (
             SELECT 1 FROM drawing_recognition_sources native_source
             WHERE native_source.session_id=job.id
               AND native_source.company_id=job.company_id
               AND LOWER(REPLACE(native_source.file_ext,'.','')) IN ('sldprt','sldasm','slddrw')
           ))
         ORDER BY priority ASC, created_at ASC LIMIT 1${lock}`,
        {
          maxAttempts: input.maxAttempts,
          companyId: input.companyId,
          allowNativeSources: input.allowNativeSources ? 1 : 0,
          timestamp,
          staleBefore,
          targetSessionId: input.targetSessionId ?? null,
          targetCompanyId: input.targetCompanyId ?? null,
          ownerPrincipalId: input.ownerPrincipalId ?? null,
          nativeAdapterPlan: JSON.stringify([SOLIDWORKS_NATIVE_ADAPTER_CODE]),
          pdfAdapterPlan: JSON.stringify([BROWSER_PDF_OCR_ADAPTER_CODE])
        }
      );
      if (!session) return null;
      if (client.kind === "postgres") {
        if (!browserBaseline && !input.companyParser && session.initiator_principal_id !== input.ownerPrincipalId) return null;
        try {
          await requireRecognitionJobAuthority(client, session, { requireCurrentPolicy: !browserBaseline });
          if (browserBaseline && await reservePersonalNativeWork(client, session)) return null;
          if (input.companyParser) await new DrawingRecognitionAsyncRepository(client).assertCurrentSourceSet(session);
        } catch (error) {
          if (!(error instanceof DrawingRecognitionError) || ![403, 404, 409].includes(error.status) ||
              (!input.companyParser && error.code !== "RECOGNITION_INITIATOR_RETRY_REQUIRED")) throw error;
          await client.execute(`UPDATE drawing_recognition_sessions SET status='extraction_failed', error_code=:code,
            error_summary=:summary, locked_by=NULL, locked_at=NULL, heartbeat_at=NULL, updated_at=:timestamp,
            row_version=row_version+1 WHERE id=:id AND company_id=:companyId`,
          { id: session.id, companyId: input.companyId, code: error.code, summary: error.message, timestamp });
          return null;
        }
      }
      await client.execute(
        `UPDATE drawing_recognition_sessions SET status = 'extracting', locked_by = :workerId, locked_at = :timestamp,
           heartbeat_at = :timestamp, attempt_count = attempt_count + 1, row_version = row_version + 1, updated_at = :timestamp,
           error_code = NULL, error_summary = NULL, worker_completion_json = NULL
           ${client.kind === "postgres" ? ", company_dispatch_lease_generation=:generation" : ""}
         WHERE id = :id AND company_id = :companyId`,
        { id: session.id, companyId: input.companyId, workerId: input.workerId, timestamp, generation }
      );
      const sources = await client.query<SourceRow>(
        `SELECT source.*, asset.original_path, asset.storage_provider, asset.storage_key
         FROM drawing_recognition_sources source
         JOIN file_assets asset ON asset.id = source.file_asset_id
         WHERE source.session_id = :sessionId AND source.company_id = :companyId
         ORDER BY source.sort_order, source.id`,
        { sessionId: session.id, companyId: session.company_id }
      );
      const drawing = session.drawing_id
        ? await client.queryOne<{ drawing_id: string; drawing_number: string | null; drawing_revision_id: string | null; revision: string | null }>(
            `SELECT drawing.id AS drawing_id, drawing.drawing_number, revision.id AS drawing_revision_id, revision.revision
             FROM drawings drawing
             LEFT JOIN drawing_revisions revision ON revision.id = :drawingRevisionId AND revision.drawing_id = drawing.id
             WHERE drawing.id = :drawingId AND drawing.company_id = :companyId`,
            { drawingId: session.drawing_id, drawingRevisionId: session.drawing_revision_id, companyId: session.company_id }
          )
        : null;
      const formalParts = session.drawing_id
        ? await client.query<{ id: string; part_number: string; part_name: string; record_status: string }>(
            `SELECT part.id, part.part_number, part.part_name, part.record_status
             FROM drawings drawing
             JOIN drawing_part_links link ON link.drawing_number_id = drawing.formal_drawing_number_id
             JOIN part_numbers part ON part.id = link.part_number_id
             WHERE drawing.id = :drawingId AND drawing.company_id = :companyId AND part.company_id = :companyId
             ORDER BY part.part_number, part.id`,
            { drawingId: session.drawing_id, companyId: session.company_id }
          )
        : [];
      const draftParts = session.drawing_id
        ? await client.query<{ id: string; part_number: string; part_name: string; record_status: string }>(
            `SELECT draft.id, reservation.candidate_code AS part_number, draft.part_name, 'Draft' AS record_status
             FROM drawings drawing
             JOIN numbering_draft_parts draft ON draft.workspace_id = drawing.workspace_id AND draft.company_id = drawing.company_id
             JOIN number_candidate_reservations reservation ON reservation.id = draft.candidate_reservation_id
               AND reservation.company_id = drawing.company_id AND reservation.reservation_state = 'active'
             WHERE drawing.id = :drawingId AND drawing.company_id = :companyId
             ORDER BY reservation.candidate_code, draft.id`,
            { drawingId: session.drawing_id, companyId: session.company_id }
          )
        : [];
      const parts = [...new Map([...formalParts, ...draftParts].map((part) => [part.id, part])).values()];
      return {
        sessionId: session.id,
        companyId: session.company_id,
        initiatorPrincipalId: session.initiator_principal_id ?? null,
        sourceSetFingerprint: session.source_set_fingerprint,
        attemptCount: Number(session.attempt_count) + 1,
        lockedAt: timestamp,
        targetContext: {
          drawingId: drawing?.drawing_id ?? session.drawing_id,
          drawingNumber: drawing?.drawing_number ?? null,
          drawingRevisionId: drawing?.drawing_revision_id ?? session.drawing_revision_id,
          revision: drawing?.revision ?? null,
          parts: parts.map((part) => ({ id: part.id, partNumber: part.part_number, partName: part.part_name, recordStatus: part.record_status }))
        },
        sources: sources.map((source) => ({
          ...mapSource(source),
          originalPath: source.storage_provider === "local_repository" ? source.original_path : null,
          storageProvider: source.storage_provider,
          storageKey: source.storage_key
        }))
      };
    });
  }

  async heartbeatJob(input: CompanyParserJobScope & { sessionId: string; workerId: string; leaseBasis: RecognitionLeaseBasis }) {
    await this.client.transaction(async (client) => {
      const lock = client.kind === "postgres" ? " FOR UPDATE" : "";
      const session = await client.queryOne<SessionRow>(
        `SELECT * FROM drawing_recognition_sessions
         WHERE id=:sessionId AND company_id=:companyId AND status='extracting' AND locked_by=:workerId
           AND source_set_fingerprint=:sourceSetFingerprint AND attempt_count=:attemptCount AND locked_at=:lockedAt${lock}`,
        { ...input, ...input.leaseBasis });
      if (!session || (client.kind === "postgres" && !await recognitionLeaseOwnerMatches(client, session, input, true))) {
        throw new DrawingRecognitionError("RECOGNITION_JOB_LOCK_INVALID", "辨識 worker lock 已失效。", 409);
      }
      await assertBatchLive(client, session);
      // Renew only the same live lease. Source delivery and completion still
      // require the original login's permissions independently.
      if (client.kind === "postgres") {
        await new DrawingRecognitionAsyncRepository(client).assertCurrentSourceSet(session);
        if (!session.heartbeat_at || !(new Date(session.heartbeat_at).getTime() >= Date.now() - 60_000)) {
          throw new DrawingRecognitionError("RECOGNITION_JOB_LOCK_INVALID", "辨識 worker lock 已失效。", 409);
        }
      }
      const updated = await client.queryOne<{ id: string }>(
        `UPDATE drawing_recognition_sessions SET heartbeat_at=:timestamp,updated_at=:timestamp
         WHERE id=:sessionId AND company_id=:companyId AND status='extracting' AND locked_by=:workerId
           AND source_set_fingerprint=:sourceSetFingerprint AND attempt_count=:attemptCount AND locked_at=:lockedAt
         RETURNING id`, { ...input, ...input.leaseBasis, timestamp: now() });
      if (!updated) throw new DrawingRecognitionError("RECOGNITION_JOB_LOCK_INVALID", "辨識 worker lock 已失效。", 409);
    });
  }

  async getClaimedSourceForWorker(input: CompanyParserJobScope & { sessionId: string; sourceId: string; workerId: string;
    leaseBasis: RecognitionLeaseBasis }) {
    const session = await this.client.queryOne<SessionRow>(
      `SELECT * FROM drawing_recognition_sessions WHERE id=:sessionId AND company_id=:companyId
        AND source_set_fingerprint=:sourceSetFingerprint AND attempt_count=:attemptCount AND locked_at=:lockedAt`,
      { sessionId: input.sessionId, ...input.leaseBasis }
    );
    if (!session || session.status !== "extracting" || session.locked_by !== input.workerId ||
        (this.client.kind === "postgres" && !await recognitionLeaseOwnerMatches(this.client, session, input, false))) {
      throw new DrawingRecognitionError("RECOGNITION_JOB_LOCK_INVALID", "辨識 worker lock 已失效。", 409, true);
    }
    await assertBatchLive(this.client, session);
    if (await requireRecognitionJobAuthority(this.client, session,
      { requireCurrentPolicy: this.client.kind === "postgres", lock: false })) {
      await this.assertCurrentSourceSet(session);
    }
    const source = await this.client.queryOne<SourceRow>(
      `SELECT source.*, asset.original_path, asset.storage_provider, asset.storage_bucket, asset.storage_key,
              asset.linked_entity_type,asset.document_category
       FROM drawing_recognition_sources source
       JOIN file_assets asset ON asset.id = source.file_asset_id
       WHERE source.id = :sourceId AND source.session_id = :sessionId AND source.company_id = :companyId
         AND asset.deleted_at IS NULL`,
      { sourceId: input.sourceId, sessionId: input.sessionId, companyId: session.company_id }
    );
    if (!source) throw new DrawingRecognitionError("RECOGNITION_SOURCE_NOT_FOUND", "找不到辨識來源檔。", 404);
    return {
      sessionId: input.sessionId,
      companyId: session.company_id,
      sourceId: source.id,
      fileName: source.file_name,
      mimeType: source.mime_type,
      expectedBytes: Number(source.file_size),
      expectedHash: source.content_hash,
      canonicalSourceIdentity: JSON.stringify([source.file_asset_id,source.linked_entity_type,source.document_category,source.source_role]),
      storage: {
        storage_provider: source.storage_provider ?? null,
        storage_bucket: source.storage_bucket ?? null,
        storage_key: source.storage_key ?? null,
        original_path: source.original_path ?? null
      }
    };
  }

  async getSourceForActor(input: { sessionId: string; sourceId: string; companyId: string }) {
    const session = await this.client.queryOne<Pick<SessionRow, "session_purpose" | "evidence_origin_session_id">>(
      `SELECT session_purpose, evidence_origin_session_id
         FROM drawing_recognition_sessions
        WHERE id = :sessionId AND company_id = :companyId`, input
    );
    if (!session) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
    // Amendment projections intentionally reuse immutable source rows from
    // the evidence-origin session. Resolve that lineage here so browser OCR
    // can read the same controlled PDF without duplicating raw files.
    const sourceSessionId = session.session_purpose === "amendment"
      ? session.evidence_origin_session_id ?? input.sessionId
      : input.sessionId;
    const source = await this.client.queryOne<SourceRow>(
      `SELECT source.*, asset.original_path, asset.storage_provider, asset.storage_bucket, asset.storage_key,
              asset.linked_entity_type,asset.document_category
       FROM drawing_recognition_sources source
       JOIN file_assets asset ON asset.id = source.file_asset_id
       WHERE source.id = :sourceId AND source.session_id = :sourceSessionId AND source.company_id = :companyId
         AND asset.deleted_at IS NULL`,
      { ...input, sourceSessionId }
    );
    if (!source) throw new DrawingRecognitionError("RECOGNITION_SOURCE_NOT_FOUND", "找不到辨識來源檔。", 404);
    const adapterPlan = parseJsonValue<string[]>(source.adapter_plan_json, []);
    if (!adapterPlan.includes(BROWSER_PDF_OCR_ADAPTER_CODE) || !isBrowserPdfRecognitionSource({ fileExt: source.file_ext, mimeType: source.mime_type })) {
      throw new DrawingRecognitionError("RECOGNITION_PDF_SOURCE_INVALID", "此來源不符合 PDF 內容辨識條件。", 422);
    }
    return {
      sessionId: input.sessionId,
      companyId: input.companyId,
      sourceId: source.id,
      fileName: source.file_name,
      fileExt: source.file_ext,
      mimeType: source.mime_type,
      expectedBytes: Number(source.file_size),
      expectedHash: source.content_hash,
      adapterPlan,
      fileAssetId: source.file_asset_id,
      canonicalSourceIdentity: JSON.stringify([source.file_asset_id,source.linked_entity_type,source.document_category,source.source_role]),
      storage: {
        storage_provider: source.storage_provider ?? null,
        storage_bucket: source.storage_bucket ?? null,
        storage_key: source.storage_key ?? null,
        original_path: source.original_path ?? null
      }
    };
  }

  async completeJob(input: CompanyParserJobScope & { sessionId: string; workerId: string;
    leaseBasis: RecognitionLeaseBasis; results: DrawingRecognitionAdapterCompletion[] }) {
    if (input.results.length > 64) throw new DrawingRecognitionError("RECOGNITION_RESULT_LIMIT", "辨識 adapter 結果數量超過限制。", 400);
    return this.client.transaction(async (client) => {
      const lock = client.kind === "postgres" ? " FOR UPDATE" : "";
      const session = await client.queryOne<SessionRow>(
        `SELECT * FROM drawing_recognition_sessions WHERE id=:sessionId AND company_id=:companyId${lock}`,
        { sessionId: input.sessionId, companyId: input.leaseBasis.companyId }
      );
      const browserBaseline = input.workerId.startsWith("browser-baseline-");
      if (session) await assertBatchLive(client, session);
      if (!session || session.status !== "extracting" || session.locked_by !== input.workerId ||
          (client.kind === "postgres" && !browserBaseline &&
            !await recognitionLeaseOwnerMatches(client, session, input, true))) {
        throw new DrawingRecognitionError("RECOGNITION_JOB_LOCK_INVALID", "辨識 worker lock 已失效。", 409);
      }
      if (await requireRecognitionJobAuthority(client, session,
        { requireCurrentPolicy: client.kind === "postgres" && !browserBaseline })) {
        await new DrawingRecognitionAsyncRepository(client).assertCurrentSourceSet(session);
      }
      const lockedAt = session.locked_at == null ? null : new Date(session.locked_at).toISOString();
      if (session.source_set_fingerprint !== input.leaseBasis.sourceSetFingerprint ||
          Number(session.attempt_count) !== input.leaseBasis.attemptCount || lockedAt !== input.leaseBasis.lockedAt) {
        throw new DrawingRecognitionError("RECOGNITION_SOURCE_STALE", "來源檔案集合已改變，請重新辨識。", 409);
      }
      const sources = await client.query<SourceRow>(
        "SELECT * FROM drawing_recognition_sources WHERE session_id = :sessionId AND company_id = :companyId",
        { sessionId: input.sessionId, companyId: session.company_id }
      );
      const sharedNativeSession = hasConcurrentNativeAndPdfSources(session, sources);
      const sourceById = new Map(sources.map((source) => [source.id, source]));
      let observationCount = 0;
      let warningCount = 0;
      let successfulResults = 0;
      const timestamp = now();
      const partOwnerTargets = await this.listPartOwnerTargets(client, session);
      for (const result of input.results) {
        const source = sourceById.get(result.sourceId);
        if (!source) throw new DrawingRecognitionError("RECOGNITION_RESULT_SOURCE_INVALID", "辨識結果來源不在工作範圍內。", 400);
        const observations = (result.observations ?? []).slice(0, 1_000);
        if ((result.observations?.length ?? 0) > observations.length) throw new DrawingRecognitionError("RECOGNITION_OBSERVATION_LIMIT", "單一來源辨識結果超過限制。", 400);
        const diagnostics = (result.diagnostics ?? []).slice(0, 20).map((value) => boundedText(value, 300));
        const adapterResultId = `recognition-adapter-${crypto.randomUUID()}`;
        await client.execute(
          `INSERT INTO drawing_recognition_adapter_results (
             id, session_id, source_id, company_id, adapter_code, adapter_version, status, observation_count,
             diagnostics_json, started_at, completed_at
           ) VALUES (
             :id, :sessionId, :sourceId, :companyId, :adapterCode, :adapterVersion, :status, :observationCount,
             :diagnosticsJson, :timestamp, :timestamp
           )`,
          {
            id: adapterResultId, sessionId: session.id, sourceId: source.id, companyId: session.company_id,
            adapterCode: boundedText(result.adapterCode, 120), adapterVersion: boundedText(result.adapterVersion, 80),
            status: result.status, observationCount: observations.length, diagnosticsJson: JSON.stringify(diagnostics), timestamp
          }
        );
        if (result.status === "succeeded" || result.status === "partial") successfulResults += 1;
        if (result.status !== "succeeded") warningCount += 1;
        for (const raw of observations) {
          const rawText = boundedText(raw.rawText, 8_000);
          if (!rawText) continue;
          const explicitlyMissingValue = raw.rawValue === null && raw.normalizedValue == null;
          const rawValue = raw.rawValue === null || raw.rawValue === undefined ? null : boundedText(raw.rawValue, 4_000);
          const normalizedValue = explicitlyMissingValue
            ? null
            : raw.normalizedValue === null || raw.normalizedValue === undefined
            ? normalizeRecognitionValue(rawValue ?? rawText)
            : normalizeRecognitionValue(raw.normalizedValue);
          const observationId = `recognition-observation-${crypto.randomUUID()}`;
          await client.execute(
            `INSERT INTO drawing_recognition_observations (
              id, session_id, source_id, adapter_result_id, company_id, raw_text, raw_value, normalized_value,
              location_kind, page_number, sheet_name, configuration_name, geometry_json, confidence_band,
              extractor_code, extractor_version, raw_payload_hash, captured_at
            ) VALUES (
              :id, :sessionId, :sourceId, :adapterResultId, :companyId, :rawText, :rawValue, :normalizedValue,
              :locationKind, :pageNumber, :sheetName, :configurationName, :geometryJson, :confidenceBand,
              :extractorCode, :extractorVersion, :rawPayloadHash, :capturedAt
            )`,
            {
              id: observationId, sessionId: session.id, sourceId: source.id, adapterResultId, companyId: session.company_id,
              rawText, rawValue, normalizedValue, locationKind: boundedText(raw.locationKind, 80, "file") || "file",
              pageNumber: raw.pageNumber ?? null, sheetName: raw.sheetName ? boundedText(raw.sheetName, 200) : null,
              configurationName: raw.configurationName ? boundedText(raw.configurationName, 200) : null,
              geometryJson: raw.geometry ? JSON.stringify(raw.geometry).slice(0, 8_000) : null,
              confidenceBand: parseRecognitionConfidence(raw.confidenceBand), extractorCode: boundedText(result.adapterCode, 120),
              extractorVersion: boundedText(result.adapterVersion, 80), rawPayloadHash: raw.rawPayloadHash ? boundedText(raw.rawPayloadHash, 128) : null,
              capturedAt: timestamp
            }
          );
          const rawCategory = parseRecognitionCategory(raw.category);
          const rawFieldLabel = boundedText(raw.fieldLabel, 200, rawCategory === "unclassified" ? "尚未歸類" : "辨識候選") || "辨識候選";
          const initialSemantics = canonicalizeRecognitionSemantics({ category: rawCategory, fieldKey: raw.fieldKey ?? rawFieldLabel, ownerType: raw.proposedOwnerType, ownerId: raw.proposedOwnerId });
          const category = initialSemantics.category;
          const fieldKey = initialSemantics.fieldKey;
          const fieldLabel = canonicalRecognitionFieldLabel(fieldKey, rawFieldLabel);
          const candidateNormalizedValue = canonicalizeRecognitionValue(fieldKey, normalizedValue);
          const candidateProposedValue = explicitlyMissingValue ? null : canonicalizeRecognitionValue(fieldKey, rawValue ?? rawText);
          const ownerType = initialSemantics.ownerType ?? inferOwnerType(category, fieldKey);
          const partResolution = ownerType === "part_number"
            ? this.resolvePartOwner(partOwnerTargets, {
                suppliedOwnerId: initialSemantics.ownerId,
                anchorPartNumber: fieldKey === "part_number" ? candidateNormalizedValue : null,
                configurationName: raw.configurationName,
                allowUnanchored: true
              })
            : null;
          const ownerId = ownerType === "part_number"
            ? partResolution?.kind === "resolved" ? partResolution.ownerId : null
            : initialSemantics.ownerId ?? inferOwnerId(category, fieldKey, session);
          const applicabilityScope = boundedText(raw.applicabilityScope, 120, "overall") || "overall";
          const groupKey = sha256Canonical({ category, fieldKey, normalizedValue: candidateNormalizedValue, applicabilityScope, ownerType, ownerId });
          const existingCandidate = await client.queryOne<{ id: string }>(
            `SELECT id FROM drawing_recognition_candidates
             WHERE session_id = :sessionId AND company_id = :companyId AND group_key = :groupKey
             ORDER BY created_at, id LIMIT 1`,
            { sessionId: session.id, companyId: session.company_id, groupKey }
          );
          if (existingCandidate) {
            await client.execute(
              "INSERT INTO drawing_recognition_candidate_observations (candidate_id, observation_id, company_id, created_at) VALUES (:candidateId, :observationId, :companyId, :timestamp)",
              { candidateId: existingCandidate.id, observationId, companyId: session.company_id, timestamp }
            );
            observationCount += 1;
            continue;
          }
          const current = await this.readCurrentFormalValue(client, {
            companyId: session.company_id, category, fieldKey, ownerType, ownerId
          });
          const currentValue = canonicalizeRecognitionValue(fieldKey, current.value);
          const hasUsableFormalValue = currentValue !== null && !isUnsetFormalValue(currentValue);
          const candidateId = `recognition-candidate-${crypto.randomUUID()}`;
          await client.execute(
            `INSERT INTO drawing_recognition_candidates (
              id, session_id, company_id, category, field_key, field_label, raw_value, proposed_value, normalized_value,
              proposed_owner_type, proposed_owner_id, applicability_scope, variant_status, confidence_band, review_state,
              current_formal_value, current_formal_fingerprint, group_key, sort_order, created_at, updated_at
            ) VALUES (
              :id, :sessionId, :companyId, :category, :fieldKey, :fieldLabel, :rawValue, :proposedValue, :normalizedValue,
              :ownerType, :ownerId, :applicabilityScope, :variantStatus, :confidenceBand, :reviewState,
              :currentFormalValue, :currentFormalFingerprint, :groupKey, :sortOrder, :timestamp, :timestamp
            )`,
            {
              id: candidateId, sessionId: session.id, companyId: session.company_id, category, fieldKey, fieldLabel,
              rawValue, proposedValue: candidateProposedValue, normalizedValue: candidateNormalizedValue, ownerType, ownerId,
              applicabilityScope,
              variantStatus: explicitlyMissingValue ? "unrecognized" : !hasUsableFormalValue ? "added" : currentValue === candidateNormalizedValue ? "same" : isExplicitNotApplicable(candidateNormalizedValue) ? "explicit_not_applicable" : "changed",
              confidenceBand: parseRecognitionConfidence(raw.confidenceBand),
              reviewState: initialDrawingRecognitionReviewState({
                sourceContextType: session.source_context_type,
                explicitlyMissingValue,
                proposedOwnerResolution: ownerType === "part_number"
                  ? partResolution ? proposedOwnerResolution(partResolution) : "missing"
                  : raw.proposedOwnerResolution,
                hasUsableFormalValue,
                formalValueDiffers: currentValue !== candidateNormalizedValue
              }),
              currentFormalValue: currentValue, currentFormalFingerprint: current.fingerprint, groupKey, sortOrder: observationCount, timestamp
            }
          );
          await client.execute(
            "INSERT INTO drawing_recognition_candidate_observations (candidate_id, observation_id, company_id, created_at) VALUES (:candidateId, :observationId, :companyId, :timestamp)",
            { candidateId, observationId, companyId: session.company_id, timestamp }
          );
          observationCount += 1;
        }
      }
      const conflict = await client.queryOne<{ count: number | string }>(
        `SELECT COUNT(*) AS count FROM drawing_recognition_candidates
         WHERE session_id = :sessionId AND review_state = 'conflict'
           AND TRIM(COALESCE(current_formal_value, '')) <> ''`,
        { sessionId: session.id }
      );
      const unclassified = await client.queryOne<{ count: number | string }>(
        `SELECT COUNT(*) AS count FROM drawing_recognition_candidates
         WHERE session_id = :sessionId AND category = 'unclassified'`,
        { sessionId: session.id }
      );
      const mixedSummary = sharedNativeSession ? await client.queryOne<{ warning_count: number | string; successful_count: number | string; observation_count: number | string }>(
        `SELECT COALESCE(SUM(CASE WHEN status <> 'succeeded' THEN 1 ELSE 0 END),0) AS warning_count,
                COALESCE(SUM(CASE WHEN status IN ('succeeded','partial') THEN 1 ELSE 0 END),0) AS successful_count,
                (SELECT COUNT(*) FROM drawing_recognition_observations WHERE session_id=:sessionId AND company_id=:companyId) AS observation_count
         FROM drawing_recognition_adapter_results WHERE session_id=:sessionId AND company_id=:companyId`,
        { sessionId: session.id, companyId: session.company_id }
      ) : null;
      if (mixedSummary) {
        warningCount = Number(mixedSummary.warning_count);
        successfulResults = Number(mixedSummary.successful_count);
      }
      const status = (sharedNativeSession ? Number(mixedSummary?.observation_count ?? observationCount) : observationCount) === 0 || successfulResults === 0
        ? "extraction_failed"
        : warningCount > 0
          ? "extraction_partial"
          : "review_ready";
      const completionReceipt = JSON.stringify({ workerId: input.workerId, leaseBasis: input.leaseBasis,
        resultDigest: sha256Canonical({ results: input.results }), terminalStatus: status, committedAt: timestamp });
      await client.execute(
        `UPDATE drawing_recognition_sessions SET status = :status, locked_by = NULL, locked_at = NULL, heartbeat_at = NULL,
           warning_count = :warningCount, conflict_count = :conflictCount, unclassified_count = :unclassifiedCount,
           error_code = :errorCode, error_summary = :errorSummary, row_version = row_version + 1, updated_at = :timestamp,
           worker_completion_json = :completionReceipt
         WHERE id = :sessionId AND company_id = :companyId`,
        {
          status, warningCount, conflictCount: Number(conflict?.count ?? 0), unclassifiedCount: Number(unclassified?.count ?? 0),
          errorCode: status === "extraction_failed" ? "all_adapters_failed" : null,
          errorSummary: status === "extraction_failed" ? "目前沒有可供審核的辨識結果；請確認本機辨識能力後重試。" : null,
          timestamp, sessionId: session.id, companyId: session.company_id, completionReceipt
        }
      );
      const projection = await new DrawingRecognitionAsyncRepository(client).getProjection(session.id, session.company_id);
      if (session.batch_deadline) {
        await assertBatchLive(client, session);
        if (projection.pendingClientAdapters.length === 0) {
          await client.execute("UPDATE drawing_recognition_sessions SET batch_end='completed' WHERE id=:id AND batch_end IS NULL", { id: session.id });
          projection.batchRunning = false;
        }
      }
      return projection;
    });
  }

  async appendClientAdapterResult(input: {
    sessionId: string;
    companyId: string;
    actorId: string;
    expectedRowVersion: number;
    result: DrawingRecognitionClientAdapterCompletion;
  }) {
    if (input.result.adapterCode !== BROWSER_PDF_OCR_ADAPTER_CODE) {
      throw new DrawingRecognitionError("RECOGNITION_CLIENT_ADAPTER_INVALID", "瀏覽器辨識 adapter 不正確。", 400);
    }
    if (!["succeeded", "partial", "unsupported", "failed", "timeout"].includes(input.result.status)) {
      throw new DrawingRecognitionError("RECOGNITION_CLIENT_ADAPTER_STATUS_INVALID", "瀏覽器辨識結果狀態不正確。", 400);
    }
    if ((input.result.observations?.length ?? 0) > DRAWING_OCR_POLICY.limits.observationsPerSource) {
      throw new DrawingRecognitionError("RECOGNITION_OBSERVATION_LIMIT", "單一 PDF 辨識結果超過限制。", 400);
    }
    return this.client.transaction(async (client) => {
      const sessionSnapshot = await client.queryOne<SessionRow>(`SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId`, { sessionId: input.sessionId, companyId: input.companyId });
      if (!sessionSnapshot) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
      await new DrawingRecognitionAsyncRepository(client).assertDrawingRevisionWorkBasis(client, { companyId: input.companyId, drawingRevisionId: sessionSnapshot.drawing_revision_id, allowEvidence: true });
      const lock = client.kind === "postgres" ? " FOR UPDATE" : "";
      const session = await client.queryOne<SessionRow>(
        `SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId${lock}`,
        { sessionId: input.sessionId, companyId: input.companyId }
      );
      if (!session) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
      await assertBatchLive(client, session);
      if (["formalized", "cancelled"].includes(session.status)) {
        throw new DrawingRecognitionError("RECOGNITION_SESSION_TERMINAL", "辨識工作已結束，不能再加入結果。", 409);
      }
      const sessionSources = await client.query<SourceRow>(
        "SELECT * FROM drawing_recognition_sources WHERE session_id=:sessionId AND company_id=:companyId",
        { sessionId: session.id, companyId: session.company_id }
      );
      const sharedNativeSession = hasConcurrentNativeAndPdfSources(session, sessionSources);
      if (session.batch_deadline || sharedNativeSession) await new DrawingRecognitionAsyncRepository(client).assertCurrentSourceSet(session);
      if (["queued", "extracting"].includes(session.status) && !sharedNativeSession) {
        throw new DrawingRecognitionError("RECOGNITION_WORKER_BASELINE_PENDING", "基礎辨識仍在執行，請稍後再試。", 409, true);
      }
      const source = await client.queryOne<SourceRow>(
        "SELECT * FROM drawing_recognition_sources WHERE id = :sourceId AND session_id = :sessionId AND company_id = :companyId",
        { sourceId: input.result.sourceId, sessionId: session.id, companyId: session.company_id }
      );
      if (!source) throw new DrawingRecognitionError("RECOGNITION_RESULT_SOURCE_INVALID", "辨識結果來源不在工作範圍內。", 400);
      const adapterPlan = parseJsonValue<string[]>(source.adapter_plan_json, []);
      if (!adapterPlan.includes(BROWSER_PDF_OCR_ADAPTER_CODE) || !isBrowserPdfRecognitionSource({ fileExt: source.file_ext, mimeType: source.mime_type })) {
        throw new DrawingRecognitionError("RECOGNITION_CLIENT_ADAPTER_NOT_PLANNED", "此來源沒有瀏覽器 PDF 辨識計畫。", 409);
      }
      if (source.content_hash.toLowerCase() !== input.result.contentHash.toLowerCase()) {
        throw new DrawingRecognitionError("RECOGNITION_SOURCE_HASH_MISMATCH", "辨識來源內容指紋不一致，請重新辨識。", 409, true);
      }
      const observations = input.result.observations ?? [];
      const safeDiagnostics = (input.result.diagnostics ?? []).slice(0, 19).map((value) => boundedText(value, 300)).filter(Boolean);
      const resultFingerprint = sha256Canonical({
        sourceId: source.id,
        contentHash: source.content_hash.toLowerCase(),
        adapterCode: input.result.adapterCode,
        adapterVersion: boundedText(input.result.adapterVersion, 80),
        status: input.result.status,
        diagnostics: safeDiagnostics,
        observations
      });
      const existing = await client.queryOne<AdapterResultRow>(
        `SELECT id, source_id, adapter_code, adapter_version, status, observation_count, diagnostics_json, completed_at
         FROM drawing_recognition_adapter_results
         WHERE session_id = :sessionId AND source_id = :sourceId AND adapter_code = :adapterCode`,
        { sessionId: session.id, sourceId: source.id, adapterCode: BROWSER_PDF_OCR_ADAPTER_CODE }
      );
      if (existing) {
        const existingDiagnostics = parseJsonValue<string[]>(existing.diagnostics_json, []);
        if (existingDiagnostics.includes(`result_fingerprint:${resultFingerprint}`)) {
          return new DrawingRecognitionAsyncRepository(client).getProjection(session.id, session.company_id);
        }
        throw new DrawingRecognitionError("RECOGNITION_CLIENT_RESULT_CONFLICT", "此 PDF 已有不同的辨識結果，請建立新的重跑工作。", 409);
      }
      if (Number(session.row_version) !== input.expectedRowVersion) {
        throw new DrawingRecognitionError("RECOGNITION_SESSION_STALE", "辨識內容已更新，請重新載入後再送出。", 409, true);
      }
      const existingBrowserCount = await client.queryOne<{ count: number | string }>(
        `SELECT COALESCE(SUM(observation_count), 0) AS count FROM drawing_recognition_adapter_results
         WHERE session_id = :sessionId AND company_id = :companyId AND adapter_code = :adapterCode`,
        { sessionId: session.id, companyId: session.company_id, adapterCode: BROWSER_PDF_OCR_ADAPTER_CODE }
      );
      if (Number(existingBrowserCount?.count ?? 0) + observations.length > DRAWING_OCR_POLICY.limits.observationsPerSession) {
        throw new DrawingRecognitionError("RECOGNITION_SESSION_OBSERVATION_LIMIT", "本次辨識工作已達 PDF 候選容量上限。", 409);
      }

      const timestamp = now();
      const partOwnerTargets = await this.listPartOwnerTargets(client, session);
      const adapterResultId = `recognition-adapter-${crypto.randomUUID()}`;
      const diagnostics = [`result_fingerprint:${resultFingerprint}`, ...safeDiagnostics];
      await client.execute(
        `INSERT INTO drawing_recognition_adapter_results (
           id, session_id, source_id, company_id, adapter_code, adapter_version, status, observation_count,
           diagnostics_json, started_at, completed_at
         ) VALUES (
           :id, :sessionId, :sourceId, :companyId, :adapterCode, :adapterVersion, :status, :observationCount,
           :diagnosticsJson, :timestamp, :timestamp
         )`,
        {
          id: adapterResultId,
          sessionId: session.id,
          sourceId: source.id,
          companyId: session.company_id,
          adapterCode: BROWSER_PDF_OCR_ADAPTER_CODE,
          adapterVersion: boundedText(input.result.adapterVersion, 80),
          status: input.result.status,
          observationCount: observations.length,
          diagnosticsJson: JSON.stringify(diagnostics),
          timestamp
        }
      );
      let insertedObservations = 0;
      for (const raw of observations) {
        const rawText = boundedText(raw.rawText, 1_000);
        if (!rawText) continue;
        const rawValue = raw.rawValue === null || raw.rawValue === undefined ? null : boundedText(raw.rawValue, DRAWING_OCR_POLICY.limits.maxValueCharacters);
        const normalizedValue = raw.normalizedValue === null || raw.normalizedValue === undefined
          ? normalizeRecognitionValue(rawValue ?? rawText)
          : normalizeRecognitionValue(raw.normalizedValue);
        if (!rawValue || !normalizedValue) continue;
        const observationId = `recognition-observation-${crypto.randomUUID()}`;
        await client.execute(
          `INSERT INTO drawing_recognition_observations (
             id, session_id, source_id, adapter_result_id, company_id, raw_text, raw_value, normalized_value,
             location_kind, page_number, sheet_name, configuration_name, geometry_json, confidence_band,
             extractor_code, extractor_version, raw_payload_hash, captured_at
           ) VALUES (
             :id, :sessionId, :sourceId, :adapterResultId, :companyId, :rawText, :rawValue, :normalizedValue,
             :locationKind, :pageNumber, :sheetName, :configurationName, :geometryJson, :confidenceBand,
             :extractorCode, :extractorVersion, :rawPayloadHash, :capturedAt
           )`,
          {
            id: observationId,
            sessionId: session.id,
            sourceId: source.id,
            adapterResultId,
            companyId: session.company_id,
            rawText,
            rawValue,
            normalizedValue,
            locationKind: boundedText(raw.locationKind, 80, "pdf") || "pdf",
            pageNumber: raw.pageNumber ?? null,
            sheetName: raw.sheetName ? boundedText(raw.sheetName, 200) : null,
            configurationName: raw.configurationName ? boundedText(raw.configurationName, 200) : null,
            geometryJson: raw.geometry ? JSON.stringify(raw.geometry).slice(0, 2_000) : null,
            confidenceBand: parseRecognitionConfidence(raw.confidenceBand),
            extractorCode: BROWSER_PDF_OCR_ADAPTER_CODE,
            extractorVersion: boundedText(input.result.adapterVersion, 80),
            rawPayloadHash: raw.rawPayloadHash ? boundedText(raw.rawPayloadHash, 128) : null,
            capturedAt: timestamp
          }
        );
        const rawCategory = parseRecognitionCategory(raw.category);
        const rawFieldLabel = boundedText(raw.fieldLabel, 200, rawCategory === "unclassified" ? "尚未歸類" : "辨識候選") || "辨識候選";
        const initialSemantics = canonicalizeRecognitionSemantics({ category: rawCategory, fieldKey: raw.fieldKey ?? rawFieldLabel, ownerType: raw.proposedOwnerType, ownerId: raw.proposedOwnerId });
        const category = initialSemantics.category;
        const fieldKey = initialSemantics.fieldKey;
        const fieldLabel = canonicalRecognitionFieldLabel(fieldKey, rawFieldLabel);
        const candidateNormalizedValue = canonicalizeRecognitionValue(fieldKey, normalizedValue);
        const candidateProposedValue = canonicalizeRecognitionValue(fieldKey, rawValue);
        const ownerType = initialSemantics.ownerType ?? inferOwnerType(category, fieldKey);
        const partResolution = ownerType === "part_number"
          ? this.resolvePartOwner(partOwnerTargets, {
              suppliedOwnerId: initialSemantics.ownerId,
              anchorPartNumber: fieldKey === "part_number" ? candidateNormalizedValue : null,
              configurationName: raw.configurationName,
              allowUnanchored: true
            })
          : null;
        const ownerId = ownerType === "part_number"
          ? partResolution?.kind === "resolved" ? partResolution.ownerId : null
          : initialSemantics.ownerId ?? inferOwnerId(category, fieldKey, session);
        const applicabilityScope = boundedText(raw.applicabilityScope, 120, "overall") || "overall";
        const groupKey = sha256Canonical({ category, fieldKey, normalizedValue: candidateNormalizedValue, applicabilityScope, ownerType, ownerId });
        const existingCandidate = await client.queryOne<{ id: string }>(
          `SELECT id FROM drawing_recognition_candidates
           WHERE session_id = :sessionId AND company_id = :companyId AND group_key = :groupKey
           ORDER BY created_at, id LIMIT 1`,
          { sessionId: session.id, companyId: session.company_id, groupKey }
        );
        if (existingCandidate) {
          await client.execute(
            "INSERT INTO drawing_recognition_candidate_observations (candidate_id, observation_id, company_id, created_at) VALUES (:candidateId, :observationId, :companyId, :timestamp)",
            { candidateId: existingCandidate.id, observationId, companyId: session.company_id, timestamp }
          );
          insertedObservations += 1;
          continue;
        }
        const current = await this.readCurrentFormalValue(client, { companyId: session.company_id, category, fieldKey, ownerType, ownerId });
        const currentValue = canonicalizeRecognitionValue(fieldKey, current.value);
        const hasUsableFormalValue = currentValue !== null && !isUnsetFormalValue(currentValue);
        const candidateId = `recognition-candidate-${crypto.randomUUID()}`;
        await client.execute(
          `INSERT INTO drawing_recognition_candidates (
             id, session_id, company_id, category, field_key, field_label, raw_value, proposed_value, normalized_value,
             proposed_owner_type, proposed_owner_id, applicability_scope, variant_status, confidence_band, review_state,
             current_formal_value, current_formal_fingerprint, group_key, sort_order, created_at, updated_at
           ) VALUES (
             :id, :sessionId, :companyId, :category, :fieldKey, :fieldLabel, :rawValue, :proposedValue, :normalizedValue,
             :ownerType, :ownerId, :applicabilityScope, :variantStatus, :confidenceBand, :reviewState,
             :currentFormalValue, :currentFormalFingerprint, :groupKey, :sortOrder, :timestamp, :timestamp
           )`,
          {
            id: candidateId,
            sessionId: session.id,
            companyId: session.company_id,
            category,
            fieldKey,
            fieldLabel,
            rawValue,
            proposedValue: candidateProposedValue,
            normalizedValue: candidateNormalizedValue,
            ownerType,
            ownerId,
            applicabilityScope,
            variantStatus: !hasUsableFormalValue ? "added" : currentValue === candidateNormalizedValue ? "same" : isExplicitNotApplicable(candidateNormalizedValue) ? "explicit_not_applicable" : "changed",
            confidenceBand: parseRecognitionConfidence(raw.confidenceBand),
            reviewState: initialDrawingRecognitionReviewState({
              sourceContextType: session.source_context_type,
              explicitlyMissingValue: false,
              proposedOwnerResolution: ownerType === "part_number" && partResolution ? proposedOwnerResolution(partResolution) : undefined,
              hasUsableFormalValue,
              formalValueDiffers: currentValue !== candidateNormalizedValue
            }),
            currentFormalValue: currentValue,
            currentFormalFingerprint: current.fingerprint,
            groupKey,
            sortOrder: 10_000 + insertedObservations,
            timestamp
          }
        );
        await client.execute(
          "INSERT INTO drawing_recognition_candidate_observations (candidate_id, observation_id, company_id, created_at) VALUES (:candidateId, :observationId, :companyId, :timestamp)",
          { candidateId, observationId, companyId: session.company_id, timestamp }
        );
        insertedObservations += 1;
      }
      if (insertedObservations !== observations.length) {
        throw new DrawingRecognitionError("RECOGNITION_CLIENT_RESULT_INVALID", "瀏覽器辨識結果包含空白或無效欄位。", 400);
      }
      await assertBatchLive(client, session);
      if (sharedNativeSession && ["queued", "extracting"].includes(session.status)) {
        await client.execute(
          "UPDATE drawing_recognition_sessions SET row_version=row_version+1, updated_at=:timestamp WHERE id=:sessionId AND company_id=:companyId",
          { timestamp, sessionId: session.id, companyId: session.company_id }
        );
        return new DrawingRecognitionAsyncRepository(client).getProjection(session.id, session.company_id);
      }
      const conflict = await client.queryOne<{ count: number | string }>(
        `SELECT COUNT(*) AS count FROM drawing_recognition_candidates
         WHERE session_id = :sessionId AND review_state = 'conflict'
           AND TRIM(COALESCE(current_formal_value, '')) <> ''`,
        { sessionId: session.id }
      );
      const unclassified = await client.queryOne<{ count: number | string }>(
        "SELECT COUNT(*) AS count FROM drawing_recognition_candidates WHERE session_id = :sessionId AND category = 'unclassified'",
        { sessionId: session.id }
      );
      const mixedSummary = sharedNativeSession ? await client.queryOne<{
        warning_count: number | string; successful_count: number | string; observation_count: number | string; pdf_failure_count: number | string
      }>(
        `SELECT COALESCE(SUM(CASE WHEN status <> 'succeeded' THEN 1 ELSE 0 END),0) AS warning_count,
                COALESCE(SUM(CASE WHEN status IN ('succeeded','partial') THEN 1 ELSE 0 END),0) AS successful_count,
                (SELECT COUNT(*) FROM drawing_recognition_observations WHERE session_id=:sessionId AND company_id=:companyId) AS observation_count,
                COALESCE(SUM(CASE WHEN adapter_code=:adapterCode AND status IN ('failed','timeout','unsupported') THEN 1 ELSE 0 END),0) AS pdf_failure_count
         FROM drawing_recognition_adapter_results WHERE session_id=:sessionId AND company_id=:companyId`,
        { sessionId: session.id, companyId: session.company_id, adapterCode: BROWSER_PDF_OCR_ADAPTER_CODE }
      ) : null;
      const adapterWarnings = sharedNativeSession ? { count: mixedSummary?.warning_count ?? 0 } : await client.queryOne<{ count: number | string }>(
        "SELECT COUNT(*) AS count FROM drawing_recognition_adapter_results WHERE session_id = :sessionId AND status <> 'succeeded'",
        { sessionId: session.id }
      );
      const terminalClientFailures = sharedNativeSession ? { count: mixedSummary?.pdf_failure_count ?? 0 } : await client.queryOne<{ count: number | string }>(
        `SELECT COUNT(*) AS count FROM drawing_recognition_adapter_results
         WHERE session_id = :sessionId AND adapter_code = :adapterCode AND status IN ('failed', 'timeout', 'unsupported')`,
        { sessionId: session.id, adapterCode: BROWSER_PDF_OCR_ADAPTER_CODE }
      );
      const status = sharedNativeSession
        ? Number(mixedSummary?.observation_count ?? 0) === 0 || Number(mixedSummary?.successful_count ?? 0) === 0
          ? "extraction_failed" : Number(mixedSummary?.warning_count ?? 0) > 0 ? "extraction_partial" : "review_ready"
        : Number(adapterWarnings?.count ?? 0) > 0 ? "extraction_partial" : "review_ready";
      const errorSummary = Number(terminalClientFailures?.count ?? 0) > 0
        ? "PDF 內容辨識未完成，請重試後再正式寫入；圖面儲存與送審不受影響。"
        : null;
      await client.execute(
        `UPDATE drawing_recognition_sessions
         SET status = :status, warning_count = :warningCount, conflict_count = :conflictCount,
             unclassified_count = :unclassifiedCount, error_code = :errorCode, error_summary = :errorSummary,
             row_version = row_version + 1, updated_at = :timestamp
         WHERE id = :sessionId`,
        {
          status,
          warningCount: Number(adapterWarnings?.count ?? 0),
          conflictCount: Number(conflict?.count ?? 0),
          unclassifiedCount: Number(unclassified?.count ?? 0),
          errorCode: errorSummary ? `browser_pdf_ocr_${input.result.status}` : null,
          errorSummary,
          timestamp,
          sessionId: session.id
        }
      );
      const projection = await new DrawingRecognitionAsyncRepository(client).getProjection(session.id, session.company_id);
      if (session.batch_deadline) {
        await assertBatchLive(client, session);
        if (projection.pendingClientAdapters.length === 0) {
          await client.execute("UPDATE drawing_recognition_sessions SET batch_end='completed' WHERE id=:id AND batch_end IS NULL", { id: session.id });
          projection.batchRunning = false;
        }
      }
      return projection;
    });
  }

  async saveDecisions(input: { sessionId: string; companyId: string; actorId: string;
    actorPrincipalId?: string; expectedRowVersion: number; decisions: DrawingRecognitionDecisionInput[] }) {
    if (this.client.kind === "postgres" && !input.actorPrincipalId) {
      throw new DrawingRecognitionError("RECOGNITION_PRINCIPAL_REQUIRED",
        "此辨識決策缺少已驗證的安全主體。", 403);
    }
    if (input.decisions.length === 0 || input.decisions.length > 100) throw new DrawingRecognitionError("RECOGNITION_DECISION_BATCH_INVALID", "請提供 1 到 100 筆審核決策。", 400);
    return this.client.transaction(async (client) => {
      const sessionSnapshot = await client.queryOne<SessionRow>(`SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId`, { sessionId: input.sessionId, companyId: input.companyId });
      if (!sessionSnapshot) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
      await new DrawingRecognitionAsyncRepository(client).assertRecognitionWriteLifecycle(sessionSnapshot);
      await new DrawingRecognitionAsyncRepository(client).assertDrawingRevisionWorkBasis(client, { companyId: input.companyId, drawingRevisionId: sessionSnapshot.drawing_revision_id, allowEvidence: false });
      const lock = client.kind === "postgres" ? " FOR UPDATE" : "";
      const session = await client.queryOne<SessionRow>(
        `SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId${lock}`,
        { sessionId: input.sessionId, companyId: input.companyId }
      );
      if (!session) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
      await new DrawingRecognitionAsyncRepository(client).assertCurrentSourceSet(session);
      if (!["review_ready", "extraction_partial", "ready_to_formalize"].includes(session.status)) {
        throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_REVIEWABLE", "目前狀態不能修改審核結果。", 409);
      }
      if (Number(session.row_version) !== input.expectedRowVersion) throw new DrawingRecognitionError("RECOGNITION_SESSION_STALE", "辨識內容已被更新，請重新載入。", 409);
      const timestamp = now();
      const partOwnerTargets = await this.listPartOwnerTargets(client, session);
      for (const decision of input.decisions) {
        const candidate = await client.queryOne<CandidateRow>(
          "SELECT * FROM drawing_recognition_candidates WHERE id = :candidateId AND session_id = :sessionId AND company_id = :companyId",
          { candidateId: decision.candidateId, sessionId: session.id, companyId: session.company_id }
        );
        if (!candidate) throw new DrawingRecognitionError("RECOGNITION_CANDIDATE_NOT_FOUND", "找不到指定候選。", 404);
        const before = mapCandidate(candidate);
        const update = decisionUpdate(candidate, decision);
        if ((decision.action === "ignore" || decision.action === "not_applicable") && !boundedText(decision.reason, 500)) {
          throw new DrawingRecognitionError("RECOGNITION_DECISION_REASON_REQUIRED", "忽略或不適用需要填寫原因。", 400);
        }
        if (["accepted", "corrected", "mapped"].includes(update.reviewState)
          && update.ownerType === "part_number" && Boolean(update.proposedValue?.trim())) {
          if (!update.ownerId) {
            const missingOwnerResolution = this.resolvePartOwner(partOwnerTargets, {
              anchorPartNumber: update.fieldKey === "part_number" ? update.proposedValue : null,
              allowUnanchored: true
            });
            throw this.partOwnerError(missingOwnerResolution, null);
          }
          const resolution = this.resolvePartOwner(partOwnerTargets, {
            suppliedOwnerId: update.ownerId,
            anchorPartNumber: update.fieldKey === "part_number" ? update.proposedValue : null,
            allowUnanchored: false
          });
          if (resolution.kind !== "resolved") throw this.partOwnerError(resolution, update.ownerId);
          update.ownerId = resolution.ownerId;
        }
        const principalColumn = client.kind === "postgres" ? ", actor_principal_id" : "";
        const principalValue = client.kind === "postgres" ? ", :actorPrincipalId" : "";
        await client.execute(
          `INSERT INTO drawing_recognition_decisions (
             id, session_id, candidate_id, company_id, action, before_json, after_json, reason,
             expected_session_version, actor_id${principalColumn}, decided_at
           ) VALUES (
             :id, :sessionId, :candidateId, :companyId, :action, :beforeJson, :afterJson, :reason,
             :expectedVersion, :actorId${principalValue}, :timestamp
           )`,
          {
            id: `recognition-decision-${crypto.randomUUID()}`, sessionId: session.id, candidateId: candidate.id,
            companyId: session.company_id, action: decision.action, beforeJson: JSON.stringify(before), afterJson: JSON.stringify(update),
            reason: boundedText(decision.reason, 500) || null, expectedVersion: input.expectedRowVersion,
            actorId: input.actorId, actorPrincipalId: input.actorPrincipalId ?? null, timestamp
          }
        );
        await client.execute(
          `UPDATE drawing_recognition_candidates SET category = :category, field_key = :fieldKey, field_label = :fieldLabel,
             proposed_value = :proposedValue, normalized_value = :normalizedValue, proposed_owner_type = :ownerType,
             proposed_owner_id = :ownerId, applicability_scope = :applicabilityScope, variant_status = :variantStatus,
             review_state = :reviewState, row_version = row_version + 1, updated_at = :timestamp
           WHERE id = :candidateId`,
          { ...update, candidateId: candidate.id, timestamp }
        );
      }
      const blockers = await client.queryOne<{ count: number | string }>(
        `SELECT COUNT(*) AS count FROM drawing_recognition_candidates
         WHERE session_id = :sessionId AND category NOT IN ('unclassified', 'identity_relation')
           AND review_state IN ('proposed', 'conflict', 'blocked')`,
        { sessionId: session.id }
      );
      const status = Number(blockers?.count ?? 0) === 0 ? "ready_to_formalize" : session.status === "extraction_partial" ? "extraction_partial" : "review_ready";
      await client.execute(
        `UPDATE drawing_recognition_sessions SET status = :status, row_version = row_version + 1, updated_at = :timestamp WHERE id = :sessionId`,
        { status, timestamp, sessionId: session.id }
      );
      return new DrawingRecognitionAsyncRepository(client).getProjection(session.id, session.company_id);
    });
  }

  /** One transaction for inline edit decisions followed by PDM formalization. */
  async commit(input: {
    sessionId: string;
    companyId: string;
    actorId: string;
    actorPrincipalId?: string;
    expectedRowVersion: number;
    decisions: DrawingRecognitionDecisionInput[];
    idempotencyKey: string;
    requirePostReleaseReason?: string | null;
    verified?: VerifiedPrincipalRequest;
  }) {
    return this.client.transaction(async (client) => {
      const repository = new DrawingRecognitionAsyncRepository(client);
      if (input.decisions.length > 0) {
        await repository.saveDecisions({
          sessionId: input.sessionId,
          companyId: input.companyId,
          actorId: input.actorId,
          actorPrincipalId: input.actorPrincipalId,
          expectedRowVersion: input.expectedRowVersion,
          decisions: input.decisions
        });
      }
      const session = await client.queryOne<SessionRow>(
        "SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId",
        { sessionId: input.sessionId, companyId: input.companyId }
      );
      if (!session) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
      if (input.decisions.length === 0 && Number(session.row_version) !== input.expectedRowVersion) {
        throw new DrawingRecognitionError("RECOGNITION_SESSION_STALE", "辨識內容已被更新，請重新載入。", 409);
      }
      const authorizedImpact = input.verified ? await repository.calculateImpact({
        sessionId: input.sessionId, companyId: input.companyId,
        expectedRowVersion: Number(session.row_version), lockTargets: true
      }) : null;
      if (input.verified && authorizedImpact) {
        await requireRecognitionImpactCapabilities(client, input.verified, authorizedImpact.changes);
      }
      return repository.applyFormalization({
        sessionId: input.sessionId,
        companyId: input.companyId,
        actorId: input.actorId,
        actorPrincipalId: input.actorPrincipalId,
        expectedRowVersion: Number(session.row_version),
        idempotencyKey: input.idempotencyKey,
        expectedImpactFingerprint: authorizedImpact?.impactFingerprint,
        requirePostReleaseReason: input.requirePostReleaseReason
      });
    });
  }

  async cancelAmendment(input: { sessionId: string; companyId: string; actorId: string; expectedRowVersion: number }) {
    return this.client.transaction(async (client) => {
      const session = await client.queryOne<SessionRow>(
        `SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId${client.kind === "postgres" ? " FOR UPDATE" : ""}`,
        { sessionId: input.sessionId, companyId: input.companyId }
      );
      if (!session) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
      if (session.session_purpose !== "amendment") throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_ONLY", "只有辨識編輯版本可以取消。", 409);
      if (session.status === "formalized") throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_ALREADY_FORMALIZED", "辨識編輯版本已寫入，不能取消。", 409);
      if (session.status === "cancelled") return { ...mapSession(session), alreadyCancelled: true };
      if (Number(session.row_version) !== input.expectedRowVersion) throw new DrawingRecognitionError("RECOGNITION_SESSION_STALE", "辨識內容已被更新，請重新載入。", 409);
      // Cancelling this private successor does not mutate its controlled source.
      await new DrawingRecognitionAsyncRepository(client).assertPartWorkAmendmentLifecycle(session);
      await new DrawingRecognitionAsyncRepository(client).assertCurrentSourceSet(session);
      const timestamp = now();
      await client.execute(
        `UPDATE drawing_recognition_sessions
            SET status = 'cancelled', cancelled_at = :timestamp, row_version = row_version + 1, updated_at = :timestamp
          WHERE id = :sessionId AND company_id = :companyId
            AND row_version = :expectedRowVersion
            AND status IN ('queued', 'extracting', 'review_ready', 'extraction_partial', 'ready_to_formalize')`,
        { sessionId: input.sessionId, companyId: input.companyId, timestamp, expectedRowVersion: input.expectedRowVersion }
      );
      const updated = await client.queryOne<SessionRow>("SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId", { sessionId: input.sessionId, companyId: input.companyId });
      if (!updated) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
      return { ...mapSession(updated), alreadyCancelled: false };
    });
  }

  async calculateImpact(input: { sessionId: string; companyId: string; expectedRowVersion: number; lockTargets?: boolean }) {
    const sessionLock = input.lockTargets && this.client.kind === "postgres" ? " FOR UPDATE" : "";
    const session = await this.client.queryOne<SessionRow>(
      `SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId${sessionLock}`,
      { sessionId: input.sessionId, companyId: input.companyId }
    );
    if (!session) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
    await this.assertCurrentSourceSet(session);
    if (!["ready_to_formalize", "review_ready", "extraction_partial"].includes(session.status)) {
      throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FORMALIZABLE", "目前狀態不能計算正式寫入內容。", 409);
    }
    if (Number(session.row_version) !== input.expectedRowVersion) throw new DrawingRecognitionError("RECOGNITION_SESSION_STALE", "辨識內容已被更新，請重新載入。", 409);
    if (!session.batch_deadline) await this.assertClientAdaptersFormalizable(session.id, session.company_id);
    else if (!session.batch_end || session.batch_end === "cancelled") throw new DrawingRecognitionError("RECOGNITION_BATCH_NOT_READY", "辨識尚未完成或已取消。", 409);
    const candidateOrder = input.lockTargets
      ? "proposed_owner_type, proposed_owner_id, field_key, id"
      : "sort_order, id";
    const candidates = await this.client.query<CandidateRow>(
      `SELECT * FROM drawing_recognition_candidates WHERE session_id = :sessionId AND company_id = :companyId ORDER BY ${candidateOrder}`,
      { sessionId: session.id, companyId: session.company_id }
    );
    const partOwnerTargets = await this.listPartOwnerTargets(this.client, session);
    if (input.lockTargets && this.client.kind === "postgres") {
      const targets = [...new Map(candidates
        .filter((candidate) => ["accepted", "corrected", "mapped"].includes(candidate.review_state))
        .filter((candidate) => candidate.proposed_owner_type && candidate.proposed_owner_id)
        .map((candidate) => [`${candidate.proposed_owner_type}:${candidate.proposed_owner_id}`, {
          ownerType: candidate.proposed_owner_type!, ownerId: candidate.proposed_owner_id!
        }])).values()];
      for (const target of targets) await this.lockFormalTargetParent(target.ownerType, target.ownerId, session.company_id);
    }
    const changes: DrawingRecognitionImpactChange[] = [];
    const blockers: Array<{ candidateId: string; reason: string }> = [];
    const exclusions: Array<{ candidateId: string; reason: string }> = [];
    for (const candidate of candidates) {
      if (candidate.review_state === "ignored" || candidate.review_state === "deferred" || candidate.category === "unclassified" || candidate.category === "identity_relation") {
        exclusions.push({ candidateId: candidate.id, reason: candidate.review_state === "ignored" ? "ignored" : candidate.category === "identity_relation" ? "identity_evidence_only" : "not_intended_for_write" });
        continue;
      }
      if (!["accepted", "corrected", "mapped"].includes(candidate.review_state)) {
        blockers.push({ candidateId: candidate.id, reason: candidate.review_state === "conflict" ? "unresolved_conflict" : "review_required" });
        continue;
      }
      let fieldKey = candidate.field_key ?? "";
      const ownerType = candidate.proposed_owner_type ?? "";
      let ownerId = candidate.proposed_owner_id ?? "";
      if (ownerType === "part_number" && Boolean(candidate.proposed_value?.trim())) {
        if (!ownerId) {
          const missingOwnerResolution = this.resolvePartOwner(partOwnerTargets, {
            anchorPartNumber: fieldKey === "part_number" ? candidate.proposed_value : null,
            allowUnanchored: true
          });
          blockers.push({ candidateId: candidate.id, reason: missingOwnerResolution.kind === "ambiguous" ? "part_owner_ambiguous" : "part_owner_required" });
          continue;
        }
        const resolution = this.resolvePartOwner(partOwnerTargets, {
          suppliedOwnerId: ownerId,
          anchorPartNumber: fieldKey === "part_number" ? candidate.proposed_value : null,
          allowUnanchored: false
        });
        if (resolution.kind !== "resolved") {
          blockers.push({ candidateId: candidate.id, reason: resolution.kind === "ambiguous" ? "part_owner_ambiguous" : "part_owner_invalid" });
          continue;
        }
        ownerId = resolution.ownerId;
      }
      if (candidate.variant_status === "explicit_not_applicable" && (!fieldKey || !ownerType || !ownerId)) {
        exclusions.push({ candidateId: candidate.id, reason: "explicit_not_applicable_no_target" });
        continue;
      }
      if (!fieldKey || !ownerType || !ownerId) {
        blockers.push({ candidateId: candidate.id, reason: "target_mapping_required" });
        continue;
      }
      if (candidate.category === "drawing_revision" && ownerType === "drawing_revision") {
        const metadataKey = formalizableDrawingMetadataKey(fieldKey);
        if (!metadataKey) {
          exclusions.push({ candidateId: candidate.id, reason: "unsupported_drawing_metadata" });
          continue;
        }
        fieldKey = metadataKey;
      }
      if (candidate.proposed_value === null && candidate.variant_status !== "explicit_not_applicable") {
        exclusions.push({ candidateId: candidate.id, reason: "missing_value_no_change" });
        continue;
      }
      const current = await this.readCurrentFormalValue(this.client, {
        companyId: session.company_id, category: candidate.category, fieldKey, ownerType, ownerId, lock: input.lockTargets
      });
      const afterValue = candidate.variant_status === "explicit_not_applicable" ? null : candidate.proposed_value;
      const changeKind = candidate.category === "engineering_evidence"
        ? "evidence"
        : candidate.variant_status === "explicit_not_applicable"
          ? "not_applicable"
          : current.value === null ? "create" : "update";
      if (current.value === afterValue && changeKind !== "evidence" && changeKind !== "not_applicable") {
        exclusions.push({ candidateId: candidate.id, reason: "unchanged" });
        continue;
      }
      changes.push({
        candidateId: candidate.id, category: candidate.category, targetType: ownerType, targetId: ownerId,
        fieldKey, fieldLabel: candidate.field_label, beforeValue: current.value, afterValue, changeKind,
        targetFingerprint: current.fingerprint
      });
    }
    const orderedChanges = [...changes].sort((left, right) =>
      `${left.targetType}:${left.targetId}:${left.fieldKey}:${left.candidateId}`.localeCompare(`${right.targetType}:${right.targetId}:${right.fieldKey}:${right.candidateId}`)
    );
    blockers.push(...await this.activePartWorkBlockers(orderedChanges, input.companyId, Boolean(input.lockTargets)));
    const orderedBlockers = [...blockers].sort((left, right) => left.candidateId.localeCompare(right.candidateId) || left.reason.localeCompare(right.reason));
    const orderedExclusions = [...exclusions].sort((left, right) => left.candidateId.localeCompare(right.candidateId) || left.reason.localeCompare(right.reason));
    const targetFingerprints = Object.fromEntries(orderedChanges.map((change) => [`${change.targetType}:${change.targetId}:${change.fieldKey}`, change.targetFingerprint]));
    const releasedTargetCount = await this.countReleasedTargets(orderedChanges, input.companyId);
    const impactFingerprint = sha256Canonical({
      sessionId: session.id, sessionVersion: Number(session.row_version), sourceSetFingerprint: session.source_set_fingerprint,
      changes: orderedChanges.map(({ targetFingerprint: _targetFingerprint, ...change }) => change), targetFingerprints, exclusions: orderedExclusions
    });
    return {
      sessionId: session.id,
      sessionRowVersion: Number(session.row_version),
      sourceSetFingerprint: session.source_set_fingerprint,
      changes: orderedChanges,
      blockers: orderedBlockers,
      exclusions: orderedExclusions,
      targetFingerprints,
      requiresPostReleaseChange: releasedTargetCount > 0,
      impactFingerprint
    };
  }

  async applyFormalization(input: {
    sessionId: string;
    companyId: string;
    actorId: string;
    actorPrincipalId?: string;
    expectedRowVersion: number;
    idempotencyKey: string;
    expectedImpactFingerprint?: string;
    requirePostReleaseReason?: string | null;
  }) {
    if (this.client.kind === "postgres" && !input.actorPrincipalId) {
      throw new DrawingRecognitionError("RECOGNITION_PRINCIPAL_REQUIRED",
        "此辨識正式寫入缺少已驗證的安全主體。", 403);
    }
    const sessionSnapshot = await this.client.queryOne<SessionRow>(`SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId`, { sessionId: input.sessionId, companyId: input.companyId });
    if (!sessionSnapshot) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
    await this.assertRecognitionWriteLifecycle(sessionSnapshot);
    await this.assertDrawingRevisionWorkBasis(this.client, { companyId: input.companyId, drawingRevisionId: sessionSnapshot.drawing_revision_id, allowEvidence: false });
    const impact = await this.calculateImpact({
      sessionId: input.sessionId, companyId: input.companyId, expectedRowVersion: input.expectedRowVersion, lockTargets: true
    });
    if (input.expectedImpactFingerprint && impact.impactFingerprint !== input.expectedImpactFingerprint) {
      throw new DrawingRecognitionError("RECOGNITION_IMPACT_STALE", "正式資料已改變，請返回核對並重新計算寫入內容。", 409);
    }
    if (impact.blockers.length > 0) throw new DrawingRecognitionError("RECOGNITION_FORMALIZATION_BLOCKED", "仍有未完成的候選，請先返回核對。", 422);
    const session = await this.client.queryOne<SessionRow>(
      "SELECT * FROM drawing_recognition_sessions WHERE id = :sessionId AND company_id = :companyId",
      { sessionId: input.sessionId, companyId: input.companyId }
    );
    if (!session) throw new DrawingRecognitionError("RECOGNITION_SESSION_NOT_FOUND", "找不到辨識工作。", 404);
    const releasedTargets = await this.countReleasedTargets(impact.changes, input.companyId);
    if (releasedTargets > 0 && !boundedText(input.requirePostReleaseReason, 500)) {
      throw new DrawingRecognitionError("RECOGNITION_POST_RELEASE_REASON_REQUIRED", "受控或已發布資料變更需要填寫原因。", 422);
    }
    const eventId = `recognition-event-${crypto.randomUUID()}`;
    const timestamp = now();
    const result = { eventId, sessionId: session.id, appliedCount: impact.changes.length, exclusions: impact.exclusions };
    const principalColumn = this.client.kind === "postgres" ? ", actor_principal_id" : "";
    const principalValue = this.client.kind === "postgres" ? ", :actorPrincipalId" : "";
    await this.client.execute(
      `INSERT INTO drawing_recognition_formalization_events (
         id, session_id, company_id, actor_id${principalColumn}, idempotency_key, impact_fingerprint, target_fingerprints_json,
         applied_changes_json, exclusions_json, result_json, created_at
       ) VALUES (
         :id, :sessionId, :companyId, :actorId${principalValue}, :idempotencyKey, :impactFingerprint, :targetFingerprintsJson,
         :appliedChangesJson, :exclusionsJson, :resultJson, :timestamp
       )`,
      {
        id: eventId, sessionId: session.id, companyId: session.company_id,
        actorId: input.actorId, actorPrincipalId: input.actorPrincipalId ?? null,
        idempotencyKey: input.idempotencyKey, impactFingerprint: impact.impactFingerprint,
        targetFingerprintsJson: JSON.stringify(impact.targetFingerprints), appliedChangesJson: JSON.stringify(impact.changes),
        exclusionsJson: JSON.stringify(impact.exclusions), resultJson: JSON.stringify(result), timestamp
      }
    );
    for (const change of impact.changes) {
      const candidate = await this.client.queryOne<CandidateRow>(
        "SELECT * FROM drawing_recognition_candidates WHERE id = :candidateId AND session_id = :sessionId",
        { candidateId: change.candidateId, sessionId: session.id }
      );
      if (!candidate) throw new DrawingRecognitionError("RECOGNITION_CANDIDATE_NOT_FOUND", "正式化候選已不存在。", 409);
      if (change.category === "part_attribute") await this.applyPartAttribute(change, candidate, eventId, input.actorId, timestamp);
      if (change.category === "drawing_revision") await this.applyDrawingMetadata(change, candidate, eventId, input.actorId, timestamp);
      if (change.category === "controlled_note") await this.applyControlledNote(change, candidate, eventId, input.actorId, timestamp);
      if (change.category === "engineering_evidence") await this.applyEngineeringEvidence(change, candidate, eventId, timestamp);
      await this.client.execute(
        `INSERT INTO drawing_recognition_formalization_links (
          event_id, candidate_id, company_id, target_type, target_id, field_key, change_kind, before_value, after_value, created_at
        ) VALUES (
          :eventId, :candidateId, :companyId, :targetType, :targetId, :fieldKey, :changeKind, :beforeValue, :afterValue, :timestamp
        )`,
        { eventId, candidateId: change.candidateId, companyId: session.company_id, targetType: change.targetType,
          targetId: change.targetId, fieldKey: change.fieldKey, changeKind: change.changeKind,
          beforeValue: change.beforeValue, afterValue: change.afterValue, timestamp }
      );
    }
    await this.synchronizeAffectedPartWorks(impact.changes, session.company_id, timestamp);
    await this.client.execute(
      `UPDATE drawing_recognition_sessions SET status = 'formalized', formalized_by = :actorId, formalized_at = :timestamp,
         row_version = row_version + 1, updated_at = :timestamp WHERE id = :sessionId`,
      { actorId: input.actorId, timestamp, sessionId: session.id }
    );
    return result;
  }

  private async activePartWorkBlockers(changes: DrawingRecognitionImpactChange[], companyId: string, lock: boolean) {
    const blockers: Array<{ candidateId: string; reason: string }> = [];
    const partChanges = changes.filter((change) => change.category === "part_attribute" && change.targetType === "part_number");
    const partIds = [...new Set(partChanges.map((change) => change.targetId))];
    for (const partId of partIds) {
      const row = await this.client.queryOne<{ proposed_payload: string | Record<string, unknown>; handling: string }>(
        `SELECT work.proposed_payload, state.handling
         FROM part_change_works work
         JOIN canonical_workbench_states state
           ON state.company_id = work.company_id AND state.work_id = work.id AND state.data_layer = 'part_work'
         WHERE work.company_id = :companyId AND work.part_id = :partId${lock && this.client.kind === "postgres" ? " FOR UPDATE OF work, state" : ""}`,
        { companyId, partId }
      );
      if (!row) continue;
      const targetChanges = partChanges.filter((change) => change.targetId === partId);
      if (row.handling !== "owner") {
        blockers.push(...targetChanges.map((change) => ({ candidateId: change.candidateId, reason: "active_part_work_in_review" })));
        continue;
      }
      const proposedPayload = typeof row.proposed_payload === "string" ? JSON.parse(row.proposed_payload) as Record<string, unknown> : row.proposed_payload;
      blockers.push(...targetChanges
        .filter((change) => hasActivePartWorkRecognitionConflict(proposedPayload, change))
        .map((change) => ({ candidateId: change.candidateId, reason: "active_part_work_field_conflict" })));
    }
    return blockers;
  }

  private async synchronizeAffectedPartWorks(changes: DrawingRecognitionImpactChange[], companyId: string, timestamp: string) {
    const partChanges = changes.filter((change) => change.category === "part_attribute" && change.targetType === "part_number");
    const partIds = [...new Set(partChanges.map((change) => change.targetId))];
    for (const partId of partIds) {
      const formalState = await this.client.queryOne<{ row_version: number | string }>(
        `SELECT row_version FROM canonical_workbench_states
         WHERE company_id = :companyId AND entity_type = 'part' AND canonical_entity_id = :partId AND data_layer = 'part_formal'${this.client.kind === "postgres" ? " FOR UPDATE" : ""}`,
        { companyId, partId }
      );
      const nextFormalRowVersion = formalState ? Number(formalState.row_version) + 1 : null;
      if (formalState) {
        await this.client.execute(
          `UPDATE canonical_workbench_states SET row_version = row_version + 1, updated_at = :timestamp
           WHERE company_id = :companyId AND entity_type = 'part' AND canonical_entity_id = :partId AND data_layer = 'part_formal'`,
          { companyId, partId, timestamp }
        );
      }
      const activeWork = await this.client.queryOne<{ id: string; proposed_payload: string | Record<string, unknown>; handling: string }>(
        `SELECT work.id, work.proposed_payload, state.handling
         FROM part_change_works work
         JOIN canonical_workbench_states state
           ON state.company_id = work.company_id AND state.work_id = work.id AND state.data_layer = 'part_work'
         WHERE work.company_id = :companyId AND work.part_id = :partId${this.client.kind === "postgres" ? " FOR UPDATE OF work, state" : ""}`,
        { companyId, partId }
      );
      if (!activeWork) continue;
      const targetChanges = partChanges.filter((change) => change.targetId === partId);
      const proposedPayload = typeof activeWork.proposed_payload === "string" ? JSON.parse(activeWork.proposed_payload) as Record<string, unknown> : activeWork.proposed_payload;
      if (activeWork.handling !== "owner" || targetChanges.some((change) => hasActivePartWorkRecognitionConflict(proposedPayload, change))) {
        throw new DrawingRecognitionError("RECOGNITION_ACTIVE_PART_WORK_CONFLICT", "料號編輯工作已改變，請返回料號工作區重新核對。", 409);
      }
      const formalRow = await this.client.queryOne<Record<string, unknown>>(
        `SELECT part.part_name, part.item_kind, part.custom_specification, part.is_universal,
                attributes.material_code, attributes.material_label, attributes.color_code, attributes.color_label,
                attributes.surface_treatment, attributes.variant_note
         FROM part_numbers part
         LEFT JOIN part_variant_attributes attributes ON attributes.part_number_id = part.id
         WHERE part.id = :partId AND part.company_id = :companyId`,
        { companyId, partId }
      );
      if (!formalRow) throw new DrawingRecognitionError("RECOGNITION_OWNER_NOT_FOUND", "料號正式資料已不存在。", 409);
      const formalPayload = {
        partName: formalRow.part_name, itemKind: formalRow.item_kind, customSpecification: formalRow.custom_specification,
        isUniversal: Boolean(formalRow.is_universal),
        materialCode: formalRow.material_code, materialLabel: formalRow.material_label,
        colorCode: formalRow.color_code, colorLabel: formalRow.color_label,
        surfaceTreatment: formalRow.surface_treatment, variantNote: formalRow.variant_note
      };
      const mergedPayload = mergeRecognitionChangesIntoPartWork({
        formalPayload,
        proposedPayload,
        changes: targetChanges as PartRecognitionChange[]
      });
      await this.client.execute(
        `UPDATE part_change_works
         SET proposed_payload = :payload, base_formal_row_version = :baseVersion, base_hash = :baseHash,
             row_version = row_version + 1, updated_at = :timestamp
         WHERE id = :workId AND company_id = :companyId`,
        { workId: activeWork.id, companyId, payload: JSON.stringify(mergedPayload), baseVersion: nextFormalRowVersion,
          baseHash: dev087RequestHash(formalPayload), timestamp }
      );
      await this.client.execute(
        `UPDATE canonical_workbench_states SET row_version = row_version + 1, updated_at = :timestamp
         WHERE company_id = :companyId AND work_id = :workId AND data_layer = 'part_work'`,
        { companyId, workId: activeWork.id, timestamp }
      );
    }
  }

  private async assertClientAdaptersFormalizable(sessionId: string, companyId: string) {
    const sources = await this.client.query<Pick<SourceRow, "id" | "file_name" | "adapter_plan_json">>(
      "SELECT id, file_name, adapter_plan_json FROM drawing_recognition_sources WHERE session_id = :sessionId AND company_id = :companyId",
      { sessionId, companyId }
    );
    const planned = sources.filter((source) => parseJsonValue<string[]>(source.adapter_plan_json, []).includes(BROWSER_PDF_OCR_ADAPTER_CODE));
    if (planned.length === 0) return;
    const results = await this.client.query<Pick<AdapterResultRow, "source_id" | "status">>(
      `SELECT source_id, status FROM drawing_recognition_adapter_results
       WHERE session_id = :sessionId AND company_id = :companyId AND adapter_code = :adapterCode`,
      { sessionId, companyId, adapterCode: BROWSER_PDF_OCR_ADAPTER_CODE }
    );
    const resultBySource = new Map(results.map((result) => [result.source_id, result.status]));
    const pending = planned.filter((source) => !resultBySource.has(source.id));
    if (pending.length > 0) {
      throw new DrawingRecognitionError("RECOGNITION_CLIENT_ADAPTER_PENDING", "PDF 內容辨識尚未完成，請保持頁面開啟或稍後重試。", 409, true);
    }
    const failed = planned.filter((source) => !["succeeded", "partial"].includes(resultBySource.get(source.id) ?? ""));
    if (failed.length > 0) {
      throw new DrawingRecognitionError("RECOGNITION_CLIENT_ADAPTER_FAILED", "PDF 內容辨識未成功；請重試後再正式寫入辨識結果。", 409, true);
    }
  }

  private async resolveContextScope(companyId: string, type: DrawingRecognitionSourceContextType, id: string): Promise<ScopeRow | null> {
    if (type === "drawing_number") {
      return this.client.queryOne<ScopeRow>(
        `SELECT drawing.id AS drawing_id, NULL AS drawing_revision_id, drawing.owner_id
         FROM drawing_numbers number
         LEFT JOIN drawings drawing
           ON drawing.formal_drawing_number_id = number.id
          AND drawing.company_id = number.company_id
         WHERE number.id = :id AND number.company_id = :companyId
         ORDER BY CASE WHEN drawing.id IS NULL THEN 1 ELSE 0 END, drawing.updated_at DESC, drawing.id DESC
         LIMIT 1`,
        { id, companyId }
      );
    }
    if (type === "drawing_revision") {
      return this.client.queryOne<ScopeRow>(
        `SELECT revision.drawing_id, revision.id AS drawing_revision_id, drawing.owner_id
         FROM drawing_revisions revision JOIN drawings drawing ON drawing.id = revision.drawing_id
         WHERE revision.id = :id AND revision.company_id = :companyId AND drawing.company_id = :companyId`,
        { id, companyId }
      );
    }
    if (type === "candidate_revision") {
      return this.client.queryOne<ScopeRow>(
        `SELECT drawing.id AS drawing_id, revision.id AS drawing_revision_id, drawing.owner_id
         FROM numbering_candidate_revision_drafts candidate
         LEFT JOIN drawing_revisions revision ON revision.source_candidate_revision_id = candidate.id AND revision.company_id = candidate.company_id
         LEFT JOIN drawings drawing ON drawing.company_id = candidate.company_id
           AND (drawing.id = revision.drawing_id OR drawing.drawing_draft_id = candidate.drawing_draft_id)
         WHERE candidate.id = :id AND candidate.company_id = :companyId
         ORDER BY CASE WHEN revision.id IS NULL THEN 1 ELSE 0 END LIMIT 1`,
        { id, companyId }
      );
    }
    return this.client.queryOne<ScopeRow>(
       `SELECT drawing.id AS drawing_id, revision.id AS drawing_revision_id, drawing.owner_id
        FROM drawing_revision_packages package
        LEFT JOIN drawing_revisions revision ON revision.source_revision_package_id = package.id AND revision.company_id = package.company_id
        LEFT JOIN drawings drawing ON drawing.company_id = package.company_id
          AND (drawing.id = revision.drawing_id OR drawing.formal_drawing_number_id = package.drawing_number_id)
        WHERE package.id = :id AND package.company_id = :companyId LIMIT 1`,
      { id, companyId }
    );
  }

  private async listContextSources(companyId: string, type: DrawingRecognitionSourceContextType, id: string): Promise<FileSourceRow[]> {
    const select = `SELECT asset.id AS file_asset_id, asset.content_hash, asset.storage_generation, asset.file_name,
      asset.file_ext, asset.mime_type, asset.file_size, scoped.source_role, scoped.sort_order
      FROM (%SCOPED%) scoped JOIN file_assets asset ON asset.id = scoped.file_asset_id
      WHERE asset.deleted_at IS NULL ORDER BY scoped.sort_order, asset.id`;
    if (type === "candidate_revision") {
      return this.client.query<FileSourceRow>(
        select.replace("%SCOPED%", `SELECT source_file_asset_id AS file_asset_id, role AS source_role, sort_order
          FROM numbering_candidate_revision_files WHERE candidate_revision_id = :id AND company_id = :companyId AND removed_at IS NULL`),
        { id, companyId }
      );
    }
    if (type === "drawing_number") {
      return this.client.query<FileSourceRow>(
        `SELECT asset.id AS file_asset_id, asset.content_hash, asset.storage_generation, asset.file_name,
                asset.file_ext, COALESCE(asset.mime_type, 'application/octet-stream') AS mime_type,
                asset.file_size, asset.document_category AS source_role,
                ROW_NUMBER() OVER (ORDER BY asset.created_at, asset.id) - 1 AS sort_order
           FROM file_assets asset
          WHERE asset.linked_entity_type = 'drawing_number'
            AND asset.linked_entity_id = :id
            AND asset.deleted_at IS NULL`,
        { id }
      );
    }
    if (type === "revision_package") {
      return this.client.query<FileSourceRow>(
        select.replace("%SCOPED%", `SELECT file.source_file_asset_id AS file_asset_id, file.role AS source_role, file.sort_order
          FROM drawing_revision_package_files file JOIN drawing_revision_packages package ON package.id = file.package_id
          WHERE file.package_id = :id AND package.company_id = :companyId`),
        { id, companyId }
      );
    }
    const bound = await this.client.query<FileSourceRow>(
      select.replace("%SCOPED%", `SELECT file.source_file_asset_id AS file_asset_id, file.role AS source_role, file.sort_order
        FROM drawing_revision_files file JOIN drawing_revisions revision ON revision.id = file.drawing_revision_id
        WHERE file.drawing_revision_id = :id AND revision.company_id = :companyId AND file.company_id = revision.company_id AND file.removed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM canonical_workbench_states state
          WHERE state.company_id=revision.company_id AND state.revision_id=:id AND state.entity_type='drawing' AND state.work_id IS NOT NULL)
        UNION
        SELECT source.source_file_asset_id AS file_asset_id, source.role AS source_role, binding.ordinal AS sort_order
        FROM canonical_workbench_states state
        JOIN drawing_revision_works work ON work.id = state.work_id AND work.company_id = state.company_id
        JOIN drawing_revision_work_files binding ON binding.work_id = work.id
        JOIN drawing_revision_files source ON source.id = binding.file_binding_id AND source.company_id = state.company_id
        WHERE state.revision_id = :id AND state.company_id = :companyId
          AND source.drawing_revision_id = :id AND source.removed_at IS NULL`),
      { id, companyId }
    );
    return bound.filter(engineeringSource);
  }

  private async readCurrentFormalValue(client: AsyncDatabaseClient, input: {
    companyId: string; category: DrawingRecognitionCategory; fieldKey: string | null; ownerType: string | null; ownerId: string | null; lock?: boolean;
  }) {
    const fingerprintInput = {
      companyId: input.companyId,
      category: input.category,
      fieldKey: input.fieldKey,
      ownerType: input.ownerType,
      ownerId: input.ownerId
    };
    const missing = { value: null as string | null, fingerprint: sha256Canonical({ missing: true, ...fingerprintInput }) };
    if (!input.fieldKey || !input.ownerType || !input.ownerId) return missing;
    const lock = input.lock && client.kind === "postgres" ? " FOR UPDATE" : "";
    if (input.category === "part_attribute" && input.ownerType === "part_number") {
      const row = await client.queryOne<{ value_text: string | null; applicability_state: string; row_version: number | string; updated_at: string }>(
        `SELECT value.value_text, value.applicability_state, value.row_version, value.updated_at
         FROM pdm_part_attribute_values value
         JOIN pdm_attribute_definitions definition ON definition.id = value.attribute_definition_id
         WHERE value.company_id = :companyId AND value.part_number_id = :ownerId AND definition.stable_key = :fieldKey${lock}`,
        { companyId: input.companyId, ownerId: input.ownerId, fieldKey: input.fieldKey }
      );
      if (row) {
        const value = row.applicability_state === "not_applicable" ? null : row.value_text;
        return { value, fingerprint: sha256Canonical({ value, applicabilityState: row.applicability_state, rowVersion: Number(row.row_version), updatedAt: row.updated_at }) };
      }
      const legacyColumn = legacyColumnForField(input.fieldKey);
      if (legacyColumn) {
        const legacy = await client.queryOne<Record<string, string | null>>(
          `SELECT ${legacyColumn} AS value FROM part_variant_attributes WHERE part_number_id = :ownerId${lock}`,
          { ownerId: input.ownerId }
        );
        if (legacy) return { value: legacy.value ?? null, fingerprint: sha256Canonical({ legacy: true, fieldKey: input.fieldKey, value: legacy.value ?? null }) };
      }
      return missing;
    }
    if (input.category === "drawing_revision" && input.ownerType === "drawing_revision") {
      const row = await client.queryOne<{ value_text: string; row_version: number | string; updated_at: string }>(
        `SELECT value_text, row_version, updated_at FROM pdm_drawing_revision_metadata_values
         WHERE company_id = :companyId AND drawing_revision_id = :ownerId AND metadata_key = :fieldKey${lock}`,
        { companyId: input.companyId, ownerId: input.ownerId, fieldKey: input.fieldKey }
      );
      return row ? { value: row.value_text, fingerprint: sha256Canonical({ value: row.value_text, rowVersion: Number(row.row_version), updatedAt: row.updated_at }) } : missing;
    }
    return missing;
  }

  private async lockFormalTargetParent(ownerType: string, ownerId: string, companyId: string) {
    if (this.client.kind !== "postgres") return;
    if (ownerType === "part_number") {
      await this.client.queryOne("SELECT id FROM part_numbers WHERE id = :ownerId AND company_id = :companyId FOR UPDATE", { ownerId, companyId });
      return;
    }
    if (ownerType === "drawing") {
      await this.client.queryOne("SELECT id FROM drawings WHERE id = :ownerId AND company_id = :companyId FOR UPDATE", { ownerId, companyId });
      return;
    }
    if (ownerType === "drawing_revision") {
      await this.client.queryOne("SELECT id FROM drawing_revisions WHERE id = :ownerId AND company_id = :companyId FOR UPDATE", { ownerId, companyId });
    }
  }

  private async countReleasedTargets(changes: DrawingRecognitionImpactChange[], companyId: string) {
    let count = 0;
    for (const target of [...new Set(changes.map((change) => `${change.targetType}:${change.targetId}`))]) {
      const [type, id] = target.split(":", 2);
      if (type === "part_number") {
        const row = await this.client.queryOne<{ record_status: string }>("SELECT record_status FROM part_numbers WHERE id = :id AND company_id = :companyId", { id, companyId });
        if (row?.record_status === "Released") count += 1;
      }
      if (type === "drawing_revision") {
        const row = await this.client.queryOne<{ lifecycle_state: string }>("SELECT lifecycle_state FROM drawing_revisions WHERE id = :id AND company_id = :companyId", { id, companyId });
        if (row && ["rd_controlled", "released"].includes(row.lifecycle_state)) count += 1;
      }
    }
    return count;
  }

  private async applyPartAttribute(change: DrawingRecognitionImpactChange, candidate: CandidateRow, eventId: string, actorId: string, timestamp: string) {
    const definitionId = `attribute-${sha256Canonical({ companyId: candidate.company_id, fieldKey: change.fieldKey }).slice(0, 32)}`;
    const legacyTargetKey = legacyColumnForField(change.fieldKey) ? change.fieldKey === "surface_finish" ? "surface_treatment" : change.fieldKey : null;
    await this.client.execute(
      `INSERT INTO pdm_attribute_definitions (
         id, company_id, stable_key, display_label, aliases_json, legacy_target_key, created_by, created_at, updated_by, updated_at
       ) VALUES (
         :id, :companyId, :stableKey, :displayLabel, '[]', :legacyTargetKey, :actorId, :timestamp, :actorId, :timestamp
       ) ON CONFLICT (company_id, stable_key) DO NOTHING`,
      { id: definitionId, companyId: candidate.company_id, stableKey: change.fieldKey, displayLabel: candidate.field_label, legacyTargetKey, actorId, timestamp }
    );
    const definition = await this.client.queryOne<{ id: string }>(
      "SELECT id FROM pdm_attribute_definitions WHERE company_id = :companyId AND stable_key = :stableKey",
      { companyId: candidate.company_id, stableKey: change.fieldKey }
    );
    if (!definition) throw new DrawingRecognitionError("RECOGNITION_ATTRIBUTE_DEFINITION_FAILED", "正式欄位建立失敗。", 500);
    const valueId = `attribute-value-${crypto.randomUUID()}`;
    await this.client.execute(
      `INSERT INTO pdm_part_attribute_values (
         id, company_id, part_number_id, attribute_definition_id, applicability_state, value_text, last_formalization_event_id,
         created_by, created_at, updated_by, updated_at
       ) VALUES (
         :id, :companyId, :partNumberId, :definitionId, :applicabilityState, :valueText, :eventId,
         :actorId, :timestamp, :actorId, :timestamp
       ) ON CONFLICT (company_id, part_number_id, attribute_definition_id) DO UPDATE SET
         applicability_state = excluded.applicability_state, value_text = excluded.value_text,
         row_version = pdm_part_attribute_values.row_version + 1, last_formalization_event_id = excluded.last_formalization_event_id,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      { id: valueId, companyId: candidate.company_id, partNumberId: change.targetId, definitionId: definition.id,
        applicabilityState: change.changeKind === "not_applicable" ? "not_applicable" : "value", valueText: change.afterValue,
        eventId, actorId, timestamp }
    );
    const legacyColumn = legacyColumnForField(change.fieldKey);
    if (legacyColumn) {
      await this.client.execute(
        `INSERT INTO part_variant_attributes (id, part_number_id, ${legacyColumn}, updated_by, created_at, updated_at)
         VALUES (:id, :partNumberId, :value, :actorId, :timestamp, :timestamp)
         ON CONFLICT (part_number_id) DO UPDATE SET ${legacyColumn} = excluded.${legacyColumn}, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        { id: `part-variant-${crypto.randomUUID()}`, partNumberId: change.targetId, value: change.changeKind === "not_applicable" ? "無" : change.afterValue, actorId, timestamp }
      );
    }
  }

  private async applyDrawingMetadata(change: DrawingRecognitionImpactChange, candidate: CandidateRow, eventId: string, actorId: string, timestamp: string) {
    if (!formalizableDrawingMetadataKey(change.fieldKey)) {
      throw new DrawingRecognitionError("RECOGNITION_DRAWING_FIELD_INVALID", "圖面欄位不在可正式化範圍。", 422);
    }
    await this.client.execute(
      `INSERT INTO pdm_drawing_revision_metadata_values (
         id, company_id, drawing_revision_id, metadata_key, value_text, last_formalization_event_id,
         created_by, created_at, updated_by, updated_at
       ) VALUES (
         :id, :companyId, :drawingRevisionId, :metadataKey, :valueText, :eventId,
         :actorId, :timestamp, :actorId, :timestamp
       ) ON CONFLICT (company_id, drawing_revision_id, metadata_key) DO UPDATE SET
         value_text = excluded.value_text, row_version = pdm_drawing_revision_metadata_values.row_version + 1,
         last_formalization_event_id = excluded.last_formalization_event_id, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      { id: `drawing-metadata-${crypto.randomUUID()}`, companyId: candidate.company_id, drawingRevisionId: change.targetId,
        metadataKey: change.fieldKey, valueText: change.afterValue ?? "", eventId, actorId, timestamp }
    );
  }

  private async applyControlledNote(change: DrawingRecognitionImpactChange, candidate: CandidateRow, eventId: string, actorId: string, timestamp: string) {
    const owner = ownerColumns(change.targetType, change.targetId);
    await this.client.execute(
      `INSERT INTO pdm_controlled_notes (
         id, company_id, part_number_id, drawing_id, drawing_revision_id, note_text, applicability_scope,
         last_formalization_event_id, created_by, created_at, updated_by, updated_at
       ) VALUES (
         :id, :companyId, :partNumberId, :drawingId, :drawingRevisionId, :noteText, :scope,
         :eventId, :actorId, :timestamp, :actorId, :timestamp
       )`,
      { id: `controlled-note-${crypto.randomUUID()}`, companyId: candidate.company_id, ...owner,
        noteText: change.afterValue ?? candidate.proposed_value ?? candidate.raw_value ?? "", scope: candidate.applicability_scope,
        eventId, actorId, timestamp }
    );
  }

  private async applyEngineeringEvidence(change: DrawingRecognitionImpactChange, candidate: CandidateRow, eventId: string, timestamp: string) {
    const observation = await this.client.queryOne<ObservationRow>(
      `SELECT observation.* FROM drawing_recognition_candidate_observations link
       JOIN drawing_recognition_observations observation ON observation.id = link.observation_id
       WHERE link.candidate_id = :candidateId ORDER BY observation.captured_at, observation.id LIMIT 1`,
      { candidateId: candidate.id }
    );
    if (!observation) throw new DrawingRecognitionError("RECOGNITION_EVIDENCE_REQUIRED", "局部工程資訊缺少來源證據。", 422);
    const owner = ownerColumns(change.targetType, change.targetId);
    await this.client.execute(
      `INSERT INTO pdm_engineering_evidence (
         id, company_id, part_number_id, drawing_id, drawing_revision_id, session_id, candidate_id, observation_id,
         evidence_type, summary, page_number, sheet_name, configuration_name, created_at
       ) VALUES (
         :id, :companyId, :partNumberId, :drawingId, :drawingRevisionId, :sessionId, :candidateId, :observationId,
         :evidenceType, :summary, :pageNumber, :sheetName, :configurationName, :timestamp
       )`,
      { id: `engineering-evidence-${crypto.randomUUID()}`, companyId: candidate.company_id, ...owner,
        sessionId: candidate.session_id, candidateId: candidate.id, observationId: observation.id,
        evidenceType: change.fieldKey, summary: change.afterValue ?? candidate.proposed_value ?? observation.raw_text,
        pageNumber: observation.page_number, sheetName: observation.sheet_name, configurationName: observation.configuration_name, timestamp }
    );
    void eventId;
  }
}

function inferOwnerType(category: DrawingRecognitionCategory, fieldKey?: string | null) {
  if (fieldKey === "revision") return "drawing_revision";
  if (category === "part_attribute") return "part_number";
  if (category === "drawing_revision" || category === "controlled_note" || category === "engineering_evidence") return "drawing_revision";
  return null;
}

function inferOwnerId(category: DrawingRecognitionCategory, fieldKey: string | null | undefined, session: SessionRow) {
  if (fieldKey === "revision") return session.drawing_revision_id;
  if (category === "drawing_revision" || category === "controlled_note" || category === "engineering_evidence") return session.drawing_revision_id;
  return null;
}

function decisionUpdate(candidate: CandidateRow, decision: DrawingRecognitionDecisionInput) {
  const rawProposedValue = decision.action === "not_applicable" ? null : decision.value === undefined ? candidate.proposed_value : boundedText(decision.value, 4_000);
  const rawFieldLabel = boundedText(decision.fieldLabel, 200, candidate.field_label) || candidate.field_label;
  const semantics = canonicalizeRecognitionSemantics({
    category: decision.category ?? candidate.category,
    fieldKey: decision.fieldKey ?? candidate.field_key ?? rawFieldLabel,
    ownerType: decision.ownerType === undefined ? candidate.proposed_owner_type : decision.ownerType,
    ownerId: decision.ownerId === undefined ? candidate.proposed_owner_id : decision.ownerId
  });
  const fieldKey = semantics.fieldKey;
  const fieldLabel = canonicalRecognitionFieldLabel(fieldKey, rawFieldLabel);
  const proposedValue = canonicalizeRecognitionValue(fieldKey, rawProposedValue);
  const reviewState = decision.action === "ignore" ? "ignored"
    : decision.action === "defer" ? "deferred"
      : decision.action === "restore" ? "proposed"
        : decision.action === "accept" || decision.action === "set_baseline" ? "accepted"
          : decision.action === "map" || decision.action === "create_field" ? "mapped"
            : "corrected";
  return {
    category: semantics.category,
    fieldKey,
    fieldLabel,
    proposedValue,
    normalizedValue: proposedValue,
    ownerType: semantics.ownerType,
    ownerId: semantics.ownerId,
    applicabilityScope: boundedText(decision.applicabilityScope, 120, candidate.applicability_scope) || candidate.applicability_scope,
    variantStatus: decision.action === "not_applicable" ? "explicit_not_applicable" : candidate.variant_status,
    reviewState
  };
}

function calculateBaseline(candidates: Array<ReturnType<typeof mapCandidate>>) {
  const byField = new Map<string, Array<ReturnType<typeof mapCandidate>>>();
  for (const candidate of candidates) {
    if (candidate.category !== "part_attribute" || candidate.proposedOwnerType !== "part_number" || !candidate.fieldKey || !candidate.normalizedValue) continue;
    const list = byField.get(candidate.fieldKey) ?? [];
    list.push(candidate);
    byField.set(candidate.fieldKey, list);
  }
  return [...byField.entries()].flatMap(([fieldKey, list]) => {
    const values = new Map<string, number>();
    for (const candidate of list) values.set(candidate.normalizedValue!, (values.get(candidate.normalizedValue!) ?? 0) + 1);
    const ranked = [...values.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
    const winner = ranked[0];
    if (!winner || (ranked[1] && ranked[1][1] === winner[1]) || winner[1] <= list.length / 2) return [];
    return [{ fieldKey, fieldLabel: list[0].fieldLabel, value: winner[0], support: winner[1], partCount: list.length }];
  });
}

function legacyColumnForField(fieldKey: string) {
  if (fieldKey === "material") return "material_label";
  if (fieldKey === "color") return "color_label";
  if (fieldKey === "surface_treatment" || fieldKey === "surface_finish") return "surface_treatment";
  if (fieldKey === "variant_note") return "variant_note";
  return null;
}

function formalizableDrawingMetadataKey(fieldKey: string) {
  if (fieldKey === "drawing_date") return "drawn_date";
  if (["unit", "scale", "projection_method", "drawn_date", "reviewed_date"].includes(fieldKey)) return fieldKey;
  return null;
}

function ownerColumns(type: string, id: string) {
  if (type === "part_number") return { partNumberId: id, drawingId: null, drawingRevisionId: null };
  if (type === "drawing") return { partNumberId: null, drawingId: id, drawingRevisionId: null };
  if (type === "drawing_revision") return { partNumberId: null, drawingId: null, drawingRevisionId: id };
  throw new DrawingRecognitionError("RECOGNITION_OWNER_INVALID", "正式寫入對象不正確。", 422);
}
