"use client";

import { RecognitionTasks, ReviewTick } from "./recognition-tasks";
import { CompanyParserWorkNotice } from "./company-parser-work-notice";
import type { CompanyParserWorkStatus } from "@/lib/windows-service-company-status";

import { flushSync } from "react-dom";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { DrawingPartSelection } from "./use-drawing-part-selection";
import { AlertTriangle, Check, CheckCircle2, LoaderCircle, RefreshCcw, ScanSearch, X } from "lucide-react";
import {
  SharedNativePdfOcrStatus,
  useDrawingRecognitionBrowserOcr,
  type DrawingRecognitionBrowserOcrSession
} from "@/components/drawing-recognition-pdf-ocr";
import { TextHint } from "@/components/compact-hints";
import { getStatusDisplay } from "@/lib/status-display";
import { handoffDecision } from "@/lib/drawing-recognition-work-conflict";
import type { DrawingRecognitionReviewProjection, RecognitionReviewField } from "@/lib/drawing-recognition-review-projection";
import styles from "./drawing-recognition-workspace-panel.module.css";

export type DrawingRecognitionEvidence = {
  sessionId: string | null;
  sourceId: string | null;
  sourceRole: string | null;
  rawText: string;
  fileName: string | null;
  pageNumber: number | null;
  sheetName: string | null;
  configurationName: string | null;
  geometry: Record<string, unknown> | null;
  locatable: boolean;
};

type Observation = DrawingRecognitionEvidence & {
  id: string;
  rawValue?: string | null;
  sourceId: string;
  confidenceBand: string;
  sourceFileName?: string | null;
  sourceRole?: string | null;
};

function RecognitionField({ reviewId, label, sources, signals, onLocate, children, ...props }: React.ComponentProps<"article"> & {
  reviewId?: string; label: string; sources?: React.ReactNode; signals?: React.ReactNode; onLocate: () => void;
}) {
  return <article {...props} onFocusCapture={event => {
    if (event.target instanceof HTMLInputElement) onLocate();
  }}>
    <header><strong>{label}</strong><span className="dev079-recognition-field-signals">{sources}{signals}</span>{reviewId && <ReviewTick id={reviewId} label={label} />}</header>
    {children}
  </article>;
}

type ReviewGroup = {
  id: string;
  category: string;
  fieldKey: string | null;
  fieldLabel: string;
  ownerType?: string | null;
  ownerId?: string | null;
  primaryCandidateId: string;
  memberCandidateIds: string[];
  distinctValues: string[];
  conflictState: "none" | "conflict";
  reviewState: string;
  proposedValue: string | null;
  currentFormalValue: string | null;
  observations: Array<Observation & { candidateId?: string; sourceFileName?: string | null; sourceRole?: string | null }>;
};

type Candidate = {
  id: string;
  category: string;
  fieldKey: string | null;
  fieldLabel: string;
  proposedValue: string | null;
  proposedOwnerType: string | null;
  proposedOwnerId: string | null;
  applicabilityScope?: string | null;
  confidenceBand: string;
  reviewState: string;
  currentFormalValue: string | null;
  observations: Observation[];
};

type DisplayReviewGroup = Omit<ReviewGroup, "ownerId" | "primaryCandidateId" | "memberCandidateIds" | "observations"> & {
  reviewGroups: ReviewGroup[];
  primaryCandidateId: string;
  memberCandidateIds: string[];
  observations: ReviewGroup["observations"];
  ownerResolution?: "not_required" | "resolved" | "unresolved" | "ambiguous" | "invalid";
  effectiveOwnerId?: string | null;
  blockingReason?: "part_owner_required" | "part_owner_ambiguous" | "part_owner_invalid" | null;
};

type BatchDecision = {
  candidateId: string;
  action: "accept" | "correct" | "ignore" | "defer";
  value?: string;
  fieldKey?: string | null;
  fieldLabel?: string;
  category?: string;
  ownerType?: string | null;
  ownerId?: string | null;
  reason?: string;
};

type Session = DrawingRecognitionBrowserOcrSession & {
  id: string;
  status: string;
  sourceContextType?: string;
  sourceContextId?: string;
  rowVersion: number;
  sharedNativeWorkPending?: boolean;
  batchRunning?: boolean;
  sourceStale?: boolean;
  layoutReview?: { fingerprint:string; changes:Array<{role:string;previousFile:string;currentFile:string}> } | null;
  warningCount: number;
  conflictCount: number;
  errorSummary: string | null;
  adapterHealth?: { nativeMetadata: NativeMetadataHealth | null };
  parserStatus?: CompanyParserWorkStatus | null;
  sources: Array<{ id: string; fileAssetId: string; fileName: string; sourceRole: string }>;
  candidates: Candidate[];
  reviewGroups?: ReviewGroup[];
  reviewFields?: RecognitionReviewField[];
  sessionPurpose?: "recognition" | "rerun" | "amendment";
  evidenceOriginSessionId?: string | null;
  applicationScope?: { eligibleParts: Array<{ id: string; partNumber: string; partName: string; partRootId: string }>; eligiblePartCount: number; relationScopeFingerprint: string; workScopeFingerprint?: string };
  workValues?: Array<{ partId: string; partNumber: string; fieldKey: string; formalValue: string | null; workValue: string | null; manuallyCleared?: boolean; unknownBlank?: boolean }>;
  contractToken?: string | null;
  commonFields?: Array<{ fieldKey: string; label: string; intent: "value" | "clear" | "not_applicable"; value: string | null; origin: string; exceptionCount: number }>;
  exceptions?: Array<{ partId: string; partNumber: string; fieldKey: string; label: string; intent: "value" | "clear" | "not_applicable"; value: string | null; origin: string }>;
  sourceConflicts?: Array<{ partId: string | null; fieldKey: string; options: Array<{ value: string | null; intent: string; candidateIds: string[] }> }>;
  ownerConflicts?: Array<{ candidateId: string; fieldKey: string; value: string }>;
  handoffControl?: { state: string; workMutationCount: number; unchangedCount: number; blockers: string[]; otherBlockerCount?: number };
};

type NativeMetadataHealth = {
  state: "ready" | "empty" | "partial" | "unavailable" | "failed";
  issueCode: string | null;
  message: string | null;
  retryable: boolean;
  affectedSources: Array<{ sourceId: string; fileName: string; status: string }>;
};

const HANDOFF_FIELD_OPTIONS = [
  { fieldKey: "material", label: "材質" },
  { fieldKey: "color", label: "顏色" },
  { fieldKey: "surface_finish", label: "表面處理" },
  { fieldKey: "variant_note", label: "版本備註" }
] as const;

function NativeMetadataHealthBanner({
  health,
  onRetry,
  retryDisabled = false
}: {
  health: NativeMetadataHealth | null | undefined;
  onRetry?: () => void;
  retryDisabled?: boolean;
}) {
  if (!health || health.state === "ready" || health.state === "unavailable") return null;
  const isError = health.state === "failed";
  const affected = health.affectedSources.map((source) => source.fileName).filter(Boolean);
  const showRetry = Boolean(onRetry && ["partial", "failed"].includes(health.state));
  return (
    <div className={`dev079-recognition-adapter-health is-${health.state}`} role={isError ? "alert" : "status"}>
      {isError ? <AlertTriangle size={15} aria-hidden="true" /> : <ScanSearch size={15} aria-hidden="true" />}
      <div>
        <strong>{health.state === "empty" ? "SolidWorks 屬性讀取已完成" : health.state === "partial" ? "SolidWorks 屬性讀取部分完成" : "SolidWorks 屬性讀取失敗"}</strong>
        <span>{health.message}</span>
        {affected.length > 0 ? <small>受影響來源：{affected.join("、")}</small> : null}
        {showRetry ? <button type="button" className="link-button" disabled={retryDisabled} title={retryDisabled ? "請先儲存或還原目前修改" : undefined} onClick={onRetry}><RefreshCcw size={14} />重新辨識</button> : null}
      </div>
    </div>
  );
}

const sections = [
  { key: "identity_relation", title: "識別與關聯" },
  { key: "part_attribute", title: "料號與屬性" },
  { key: "drawing_revision", title: "圖面與版次" },
  { key: "controlled_note", title: "特殊要求與註記" },
  { key: "engineering_evidence", title: "工程辨識證據" },
  { key: "unclassified", title: "未歸類 OCR" }
] as const;

function messageFrom(body: unknown, fallback: string) {
  if (!body || typeof body !== "object") return fallback;
  const record = body as { message?: string; error?: string | { message?: string } };
  return record.message || (typeof record.error === "object" ? record.error.message : record.error) || fallback;
}

type RecognitionAccessFailure = { title: string; description: string };
const recognitionGrantDenials = new Set([
  "permission_not_granted", "permission_explicit_deny", "entitlement_assignment_not_found",
  "entitlement_role_inactive", "RECOGNITION_PERMISSION_DENIED"
]);

function recognitionAccessFailure(body: unknown, stage: "review" | "run"): RecognitionAccessFailure {
  const record = body && typeof body === "object" ? body as { code?: unknown; error?: unknown } : null;
  const error = record?.error;
  const code = record?.code ?? (typeof error === "string" ? error :
    error && typeof error === "object" ? (error as { code?: unknown }).code : null);
  if (code === "RECOGNITION_REQUEST_PROOF_INVALID" || code === "RECOGNITION_VERIFIED_ACTOR_MISMATCH" || code === "platform_actor_company_mismatch") {
    return { title: "辨識驗證未通過", description: "請重新載入；若持續發生，請聯絡管理員。" };
  }
  if (typeof code === "string" && recognitionGrantDenials.has(code)) {
    return stage === "run"
      ? { title: "目前無法啟動智慧辨識", description: "請管理員確認此工作區的辨識執行權限。" }
      : { title: "目前無辨識核對權限", description: "請管理員確認此工作區的辨識核對權限。" };
  }
  // Unknown and resource-scope denials do not establish a missing role or expose a session.
  return { title: stage === "run" ? "目前無法啟動智慧辨識" : "目前無法讀取辨識結果",
    description: "請重新載入；若持續發生，請聯絡管理員。" };
}

function sameSourceSet(expected: string[], actual: string[]) {
  const left = [...expected].filter(Boolean).sort();
  const right = [...actual].filter(Boolean).sort();
  return left.length > 0 && left.length === right.length && left.every((id, index) => id === right[index]);
}

export function needsQueuedBrowserBaselineResume(session: { status: string; sharedNativeWorkPending?: boolean; pendingClientAdapters?: readonly unknown[] }) {
  return session.status === "queued" && session.sharedNativeWorkPending !== true && (session.pendingClientAdapters?.length ?? 0) > 0;
}

export function shouldAcceptRecognitionProjection(current: Pick<Session, "id" | "rowVersion"> | null, next: Pick<Session, "id" | "rowVersion">) {
  return !current || current.id !== next.id || next.rowVersion >= current.rowVersion;
}

export function shouldShowSharedNativePdfOcrStatus(session: (Pick<Session, "sharedNativeWorkPending"> & Partial<Pick<Session, "pdfOcrSources">>) | null): session is Session {
  return Boolean(session && (session.sharedNativeWorkPending === true || session.pdfOcrSources?.some(source => source.status !== "succeeded")));
}

type CustomField = { label: string; value: string };
function customNotes(session: Session | null) {
  return (session?.candidates ?? []).filter(candidate => candidate.category === "unclassified"
    && candidate.fieldKey?.startsWith("manual-note-") && candidate.reviewState !== "ignored")
    .map(candidate => ({ label: candidate.fieldLabel, value: candidate.proposedValue ?? "" }));
}

function isHiddenCandidate(candidate: Candidate) {
  return ["source_file_stem", "source_file_role"].includes(candidate.fieldKey ?? "");
}

function isPendingReview(candidate: Candidate) {
  return ["proposed", "conflict", "blocked"].includes(candidate.reviewState);
}

function requiresPartOwner(candidate: Candidate) {
  return candidate.proposedOwnerType === "part_number"
    && !candidate.proposedOwnerId
    && Boolean(candidate.proposedValue?.trim());
}

function isNormalizedPageGeometry(value: Record<string, unknown> | null) {
  if (!value || value.coordinateSpace !== "normalized_page" || value.origin !== "top_left") return false;
  const values = [value.x, value.y, value.width, value.height].map(Number);
  return values.every(Number.isFinite) && values[0] >= 0 && values[1] >= 0 && values[2] > 0 && values[3] > 0
    && values[0] + values[2] <= 1.000001 && values[1] + values[3] <= 1.000001;
}

function evidenceSourceLabel(observation: ReviewGroup["observations"][number]) {
  return observation.sourceRole === "pdf"
    ? "PDF圖面"
    : observation.sourceRole === "cad_3d" || observation.sourceRole === "drawing_2d"
      ? "檔案屬性"
      : observation.sourceRole ?? "來源證據";
}

function canonicalDisplayFieldKey(fieldKey: string | null) {
  if (fieldKey === "surface_treatment") return "surface_finish";
  if (fieldKey === "drawn_by") return "drawn_by_name";
  if (fieldKey && /^sw_custom_(?:2d圖號_用途|圖號)_[\p{L}\p{N}]+$/u.test(fieldKey)) return "drawing_number";
  if (fieldKey && /^sw_custom_swformatsize_[\p{L}\p{N}]+$/u.test(fieldKey)) return "paper_size";
  return fieldKey;
}

function withFieldDraft(current: Record<string, string>, key: string, value: string, initialValue: string) {
  if (value !== initialValue) return { ...current, [key]: value };
  const next = { ...current };
  delete next[key];
  return next;
}

function displayGroupKey(group: ReviewGroup) {
  const fieldKey = canonicalDisplayFieldKey(group.fieldKey);
  if (fieldKey) return `field:${fieldKey}`;
  return [group.category, `label:${group.fieldLabel}`, group.ownerType ?? "unassigned"].join(":");
}

function uniqueValues(values: Array<string | null | undefined>) {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
}

function coalesceReviewGroupsForDisplay(groups: ReviewGroup[], candidates: Candidate[]): DisplayReviewGroup[] {
  const displayGroups: DisplayReviewGroup[] = [];
  const indexByKey = new Map<string, number>();

  for (const group of groups) {
    const key = displayGroupKey(group);
    const existingIndex = indexByKey.get(key);
    if (existingIndex === undefined) {
      indexByKey.set(key, displayGroups.length);
      displayGroups.push({ ...group, fieldKey: canonicalDisplayFieldKey(group.fieldKey), reviewGroups: [group] });
      continue;
    }

    const existing = displayGroups[existingIndex];
    const reviewGroups = [...existing.reviewGroups, group];
    const distinctValues = uniqueValues(reviewGroups.flatMap((item) => item.distinctValues.length > 0 ? item.distinctValues : [item.proposedValue]));
    const observations = [...new Map(reviewGroups.flatMap((item) => item.observations).map((observation) => [observation.id, observation])).values()];
    const memberCandidateIds = [...new Set(reviewGroups.flatMap((item) => item.memberCandidateIds))];
    const preferredValue = distinctValues.length === 1 ? distinctValues[0] : null;
    const primaryGroup = preferredValue
      ? reviewGroups.find((item) => uniqueValues([...item.distinctValues, item.proposedValue]).includes(preferredValue)) ?? reviewGroups[0]
      : reviewGroups[0];
    const hasConflictGroup = reviewGroups.some((item) => item.reviewState === "conflict");
    const hasBlockedGroup = reviewGroups.some((item) => item.reviewState === "blocked");
    displayGroups[existingIndex] = {
      ...existing,
      reviewGroups,
      primaryCandidateId: primaryGroup.primaryCandidateId,
      memberCandidateIds,
      distinctValues,
      conflictState: distinctValues.length > 1 ? "conflict" : reviewGroups.some((item) => item.conflictState === "conflict") ? "conflict" : "none",
      reviewState: distinctValues.length > 1 || hasConflictGroup
        ? "conflict"
        : preferredValue !== null
          ? primaryGroup.reviewState
          : hasBlockedGroup ? "blocked" : existing.reviewState,
      proposedValue: distinctValues.length === 1 ? distinctValues[0] : existing.proposedValue,
      currentFormalValue: uniqueValues(reviewGroups.map((item) => item.currentFormalValue)).join(" ／ ") || null,
      observations
    };
  }

  return displayGroups.map((group) => {
    const preferredValue = group.distinctValues.length === 1 ? group.distinctValues[0] : null;
    if (!preferredValue) return group;
    const preferredCandidate = candidates.find((candidate) => group.memberCandidateIds.includes(candidate.id) && candidate.proposedValue?.trim() === preferredValue);
    return preferredCandidate ? { ...group, primaryCandidateId: preferredCandidate.id, proposedValue: preferredValue } : group;
  });
}

function scopeLabelsForGroup(group: ReviewGroup, candidates: Candidate[]) {
  const configurations = uniqueValues(group.observations.map((observation) => observation.configurationName));
  if (configurations.length > 0) return configurations;
  const scopes = uniqueValues(group.memberCandidateIds.map((id) => candidates.find((candidate) => candidate.id === id)?.applicabilityScope));
  return scopes.map((scope) => {
    if (scope === "overall") return "整體";
    if (scope === "document") return "文件";
    if (scope.startsWith("configuration:")) return scope.slice("configuration:".length);
    if (scope.startsWith("sheet:")) return scope.slice("sheet:".length);
    return scope;
  });
}

function recognitionExceptionHelp(group: Pick<DisplayReviewGroup, "fieldKey" | "reviewState" | "currentFormalValue">) {
  if (group.reviewState === "conflict") {
    return `辨識值與目前系統正式值不同。系統正式值：${group.currentFormalValue ?? "尚無"}。請人工確認後再儲存。`;
  }
  if (group.fieldKey === "part_number") {
    return "已辨識到料號文字，但尚未連結正式料號主檔；「需處理」表示料號關係尚未建立，不代表 OCR 辨識錯誤。";
  }
  return "已辨識到候選值，但尚缺必要核對或歸屬；「需處理」不代表 OCR 辨識錯誤。";
}

function immutableSessionFromProjection(projection: DrawingRecognitionReviewProjection): Session {
  const owners = new Map(projection.handoff?.ownerAssignments?.map(entry=>[entry.candidateId,entry.partId]) ?? []);
  const mapObservation = (observation: DrawingRecognitionReviewProjection["candidateDecisions"][number]["observations"][number]): Observation => ({
    ...observation,
    sessionId: projection.session.id,
    fileName: observation.sourceFileName,
    locatable: isNormalizedPageGeometry(observation.geometry)
  });
  return {
    ...projection.session,
    ...(projection.session.evidenceOnly ? { applicationScope: { eligibleParts: [], eligiblePartCount: 0, relationScopeFingerprint: "" } } : {}),
    sources: projection.sources.map((source) => ({ ...source })),
    candidates: projection.candidateDecisions.map((candidate) => ({ ...candidate,
      ...(owners.has(candidate.id) ? {proposedOwnerType:"part_number",proposedOwnerId:owners.get(candidate.id)} : {}),
      observations: candidate.observations.map(mapObservation) })),
    reviewGroups: projection.fields.flatMap((field) => field.scopes.map((scope) => ({ ...scope, observations: scope.observations.map(mapObservation) }))),
    reviewFields: projection.fields.map((field) => ({
      ...field,
      observations: field.observations.map(mapObservation),
      scopes: field.scopes.map((scope) => ({ ...scope, observations: scope.observations.map(mapObservation) }))
    })),
    baseline: [],
    pendingClientAdapters: [],
    pdfOcrSources: []
  } as unknown as Session;
}

export function DrawingRecognitionWorkspacePanel({
  drawingNumber,
  sourceContextType,
  sourceContextId,
  sourceAssetIds,
  snapshotProjection,
  disabled = false,
  onEvidenceSelect,
  onDirtyChange,
  editHeaders,
  onRunningChange,
  onRequestPdfUpload,
  partSelection
}: {
  drawingNumber: string;
  sourceContextType: "candidate_revision" | "drawing_revision" | "drawing_number";
  sourceContextId: string;
  sourceAssetIds: string[];
  snapshotProjection?: DrawingRecognitionReviewProjection | null;
  disabled?: boolean;
  onEvidenceSelect?: (evidence: DrawingRecognitionEvidence) => void;
  editHeaders?: () => Record<string, string>;
  onRunningChange?: (running: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onRequestPdfUpload?: () => void;
  partSelection?: DrawingPartSelection;
}) {
  const snapshotMode = snapshotProjection !== undefined;
  const immutableSession = useMemo(() => snapshotProjection ? immutableSessionFromProjection(snapshotProjection) : null, [snapshotProjection]);
  const [session, setSession] = useState<Session | null>(() => immutableSession);
  const sessionProjectionRef = useRef<Session | null>(immutableSession);
  const [loading, setLoading] = useState(!snapshotMode);
  const [busy, setBusy] = useState(false);
  const [layout, setLayout] = useState<{ id:string; rowVersion:number; review:NonNullable<Session["layoutReview"]> } | null>(null);
  const [customDraft, setCustomDraft] = useState<CustomField[] | null>(null);
  const customFields = customDraft ?? customNotes(session);
  const [cancelArmed, setCancelArmed] = useState(false);
  const [restricted, setRestricted] = useState<RecognitionAccessFailure | null>(null);
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>(() => Object.fromEntries((immutableSession?.candidates ?? []).map((candidate) => [candidate.id, candidate.proposedValue ?? ""])));
  const [handoffCommonDraft, setHandoffCommonDraft] = useState<Record<string, string>>({});
  const [handoffOverrideDraft, setHandoffOverrideDraft] = useState<Record<string, string>>({});
  const [handoffOwnerAssignments, setHandoffOwnerAssignments] = useState<Record<string, string>>({});
  const ownerPreviewPending = useRef(false);
  const [newException, setNewException] = useState<{ fieldKey: string; partId: string; value: string } | null>(null);
  const loadedSourceContextRef = useRef<string | null>(null);
  const latestLoadAbortRef = useRef<AbortController | null>(null);
  const commitIdempotencyKeyRef = useRef<string | null>(null);
  const amendmentIdempotencyKeyRef = useRef<string | null>(null);
  const cancelAmendmentIdempotencyKeyRef = useRef<string | null>(null);
  const handoffIdempotencyKeyRef = useRef<string | null>(null);
  const handoffRequestFingerprintRef = useRef<string | null>(null);
  const sourceKey = useMemo(() => [...sourceAssetIds].filter(Boolean).sort().join("|"), [sourceAssetIds]);
  const stableSourceAssetIds = useMemo(() => sourceKey ? sourceKey.split("|") : [], [sourceKey]);
  const visibleCandidates = useMemo(() => session?.candidates.filter((candidate) => !isHiddenCandidate(candidate) && candidate.category !== "unclassified") ?? [], [session]);
  const partInputId = useId();
  const partCandidates = useMemo(() => visibleCandidates.filter(item => item.fieldKey === "part_number"
    && item.reviewState !== "ignored" && item.reviewState !== "deferred"), [visibleCandidates]);
  const recognize = partSelection?.recognize;
  useEffect(() => {
    if (!recognize || session?.batchRunning || snapshotMode || disabled || restricted || !session || !featureEnabled || loading ||
        ["queued", "extracting"].includes(session.status) || session.sourceContextId !== sourceContextId ||
        session.sourceContextType !== sourceContextType || !sameSourceSet(stableSourceAssetIds, session.sources.map(source => source.fileAssetId))) return;
    const values = new Set(partCandidates.map(item => item.proposedValue?.trim().toUpperCase()).filter((item): item is string => Boolean(item)));
    recognize(session.id, [...values]);
  }, [recognize, snapshotMode, disabled, restricted, session, featureEnabled, loading, sourceContextId, sourceContextType, stableSourceAssetIds, partCandidates]);
  const visibleReviewGroups = useMemo(() => {
    if (!session) return [];
    const groups = session.reviewGroups?.filter((group) => group.category !== "part_attribute" && group.category !== "unclassified" && !isHiddenCandidate({ fieldKey: group.fieldKey } as Candidate));
    return groups && groups.length > 0 ? groups : visibleCandidates.map((candidate) => ({
      id: candidate.id,
      category: candidate.category,
      fieldKey: candidate.fieldKey,
      fieldLabel: candidate.fieldLabel,
      primaryCandidateId: candidate.id,
      memberCandidateIds: [candidate.id],
      distinctValues: candidate.proposedValue ? [candidate.proposedValue] : [],
      conflictState: "none" as const,
      reviewState: candidate.reviewState,
      proposedValue: candidate.proposedValue,
      currentFormalValue: candidate.currentFormalValue,
      observations: candidate.observations
    }));
  }, [session, visibleCandidates]);
  const displayReviewGroups = useMemo(() => session?.reviewFields?.length
    ? session.reviewFields.filter((field) => field.category !== "unclassified" && !isHiddenCandidate({ fieldKey: field.fieldKey } as Candidate)).map((field) => ({ ...field, reviewGroups: field.scopes as unknown as ReviewGroup[] })) as unknown as DisplayReviewGroup[]
    : coalesceReviewGroupsForDisplay(visibleReviewGroups, visibleCandidates), [session, visibleCandidates, visibleReviewGroups]);
  const hasCandidateChanges = useMemo(() => visibleCandidates.some((candidate) => (drafts[candidate.id] ?? "") !== (candidate.proposedValue ?? "")), [drafts, visibleCandidates]);
  const hasDraftChanges = hasCandidateChanges || customDraft !== null;
  const handoffFieldRows = HANDOFF_FIELD_OPTIONS.map((option) => ({
    ...option,
    value: session?.commonFields?.find((field) => field.fieldKey === option.fieldKey)?.value ?? ""
  }));
  const eligibleParts = session?.applicationScope?.eligibleParts ?? [];
  const handoffExceptions = useMemo(() => session?.exceptions ?? [], [session?.exceptions]);
  const hasHandoffDraftChanges = Object.keys(handoffCommonDraft).length > 0
    || Object.keys(handoffOverrideDraft).length > 0 || Object.keys(handoffOwnerAssignments).length > 0;
  const sourceChoicesComplete = Boolean(session?.sourceConflicts?.length) && session?.handoffControl?.otherBlockerCount === 0
    && (session?.sourceConflicts ?? []).every(conflict => Boolean(conflict.partId
      ? handoffOverrideDraft[`${conflict.partId}:${conflict.fieldKey}`]?.trim() : handoffCommonDraft[conflict.fieldKey]?.trim()));
  const handoffBlocked = session?.handoffControl?.state === "blocked" && !sourceChoicesComplete;
  const workConflicts = (session?.workValues ?? []).flatMap(work => {
    const key = `${work.partId}:${work.fieldKey}`;
    const exception = handoffExceptions.find(entry => entry.partId === work.partId && entry.fieldKey === work.fieldKey);
    const common = session?.commonFields?.find(entry => entry.fieldKey === work.fieldKey);
    const value = key in handoffOverrideDraft ? handoffOverrideDraft[key].trim() || null
      : exception ? exception.value : work.fieldKey in handoffCommonDraft ? handoffCommonDraft[work.fieldKey].trim() || null
      : common?.value;
    return value !== undefined && handoffDecision(work.formalValue, work.workValue, value, work.manuallyCleared || work.unknownBlank) === "preserve" ? [{ ...work, key, value }] : [];
  });
  const drawingOnly = session?.sourceContextType === "drawing_revision"
    && session.applicationScope?.eligiblePartCount === 0 && eligibleParts.length === 0;
  const hasUnresolvedPartOwner = displayReviewGroups.some(group =>
    group.blockingReason && !(drawingOnly && group.category === "part_attribute"))
    || visibleCandidates.some(candidate => requiresPartOwner(candidate) && !(drawingOnly && candidate.category === "part_attribute"));
  const hasDecisionsToSave = visibleReviewGroups.some((group) => {
    const modified = group.memberCandidateIds.some((id) => {
      const candidate = visibleCandidates.find((item) => item.id === id);
      return candidate && !requiresPartOwner(candidate) && (drafts[id] ?? candidate.proposedValue ?? "") !== (candidate.proposedValue ?? "");
    });
    return modified || (group.conflictState === "none" && group.memberCandidateIds.some((id) => {
      const candidate = visibleCandidates.find((item) => item.id === id);
      return candidate ? !requiresPartOwner(candidate) && isPendingReview(candidate) : false;
    }));
  });

  const setProjection = useCallback((next: Session, resetDrafts = false) => {
    const previous = sessionProjectionRef.current;
    if (!shouldAcceptRecognitionProjection(previous, next)) return;
    const reset = resetDrafts || previous?.id !== next.id;
    const previousValues = new Map(previous?.candidates.map(candidate => [candidate.id, candidate.proposedValue ?? ""]));
    sessionProjectionRef.current = next;
    setSession(next);
    setDrafts(current => Object.fromEntries(next.candidates.map(candidate => [candidate.id,
      !reset && candidate.id in current && previousValues.has(candidate.id) && current[candidate.id] !== previousValues.get(candidate.id)
        ? current[candidate.id] : candidate.proposedValue ?? ""])));
    if (!reset) return;
    setCustomDraft(null);
    setHandoffCommonDraft({});
    setHandoffOverrideDraft({});
    setHandoffOwnerAssignments({});
    setNewException(null);
  }, []);

  useEffect(() => {
    if (!snapshotMode) return;
    sessionProjectionRef.current = immutableSession;
    setSession(immutableSession);
    setDrafts(Object.fromEntries((immutableSession?.candidates ?? []).map((candidate) => [candidate.id, candidate.proposedValue ?? ""])));
    setHandoffCommonDraft({});
    setHandoffOverrideDraft({});
    setHandoffOwnerAssignments({});
    setLoading(false);
    setError("");
  }, [immutableSession, snapshotMode]);

  const pdfOcr = useDrawingRecognitionBrowserOcr({
    session: snapshotMode || disabled || session?.sourceStale || session?.batchRunning === false ? null : session,
    editHeaders,
    onProjection: setProjection,
    onError: setError,
    onNotice: setNotice
  });

  const loadSession = useCallback(async (sessionId: string, quiet = false, signal?: AbortSignal, resetDrafts = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const currentSessionId = sessionId;
      {
        const response = await fetch(`/api/numbering/recognition-sessions/${encodeURIComponent(currentSessionId)}`, { cache: "no-store", signal });
        const body = await response.json().catch(() => ({}));
        if (signal?.aborted) return;
        if (response.status === 403) {
          setRestricted(recognitionAccessFailure(body, "review"));
          sessionProjectionRef.current = null;
          setSession(null);
          return;
        }
        if (!response.ok || !body.session) throw new Error(messageFrom(body, "辨識結果目前無法載入。"));
        const next = { ...body.session, contractToken: body.meta?.contractToken ?? null } as Session;
        setLayout(next.sourceStale && next.layoutReview && next.status !== "cancelled"
          ? { id:next.id, rowVersion:next.rowVersion, review:next.layoutReview } : null);
        if (next.sourceStale || next.status === "cancelled") {
          sessionProjectionRef.current = null;
          setSession(null);
          setCustomDraft(null);
          setHandoffCommonDraft({});
          setHandoffOverrideDraft({});
          setHandoffOwnerAssignments({});
          setNewException(null);
          setNotice(next.sourceStale ? "" : "辨識已停止。");
          return;
        }
        setRestricted(null);
        setProjection(next, resetDrafts);
        return;
      }
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "辨識結果目前無法載入。");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [setProjection]);

  const loadLatest = useCallback(async (start = false) => {
    latestLoadAbortRef.current?.abort();
    setLayout(null);
    const controller = new AbortController();
    latestLoadAbortRef.current = controller;
    setLoading(true);
    setRestricted(null);
    setError("");
    try {
      const response = await fetch(`/api/numbering/drawings/${encodeURIComponent(drawingNumber)}/recognition-session`, {
        cache: "no-store",
        signal: controller.signal
      });
      const body = await response.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (response.status === 403) {
        setRestricted(recognitionAccessFailure(body, "review"));
        sessionProjectionRef.current = null;
        setSession(null);
        return;
      }
      if (!response.ok) throw new Error(messageFrom(body, "辨識狀態目前無法載入。"));
      setRestricted(null);
      const enabled = body?.feature?.enabled !== false;
      setFeatureEnabled(enabled);
      if (!enabled) {
        sessionProjectionRef.current = null;
        setSession(null);
        return;
      }
      const latest = body.session as ({ id?: string; sourceAssetIds?: string[]; sourceContextType?: string; sourceContextId?: string } | null | undefined);
      if (!start && latest?.id && latest.sourceContextType === sourceContextType && latest.sourceContextId === sourceContextId && (sourceContextType === "drawing_revision" || sameSourceSet(stableSourceAssetIds, latest.sourceAssetIds ?? []))) {
        await loadSession(latest.id, true, controller.signal);
      } else if (start && stableSourceAssetIds.length > 0 && !disabled) {
        const startResponse = await fetch("/api/numbering/recognition-sessions", {
          method: "POST",
          headers: { ...editHeaders?.(), "content-type": "application/json" },
          body: JSON.stringify({ sourceContextType, sourceContextId, sourceAssetIds: stableSourceAssetIds }),
          signal: controller.signal
        });
        const startBody = await startResponse.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        if (startResponse.status === 403) {
          setRestricted(recognitionAccessFailure(startBody, "run"));
          sessionProjectionRef.current = null;
          setSession(null);
          return;
        }
        if (!startResponse.ok || !startBody.session?.id) throw new Error(messageFrom(startBody, "辨識工作目前無法建立。"));
        await loadSession(String(startBody.session.id), true, controller.signal);
      } else {
        sessionProjectionRef.current = null;
        setSession(null);
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "辨識狀態目前無法載入。");
    } finally {
      if (latestLoadAbortRef.current === controller) {
        latestLoadAbortRef.current = null;
        setLoading(false);
      }
    }
  }, [disabled, editHeaders, drawingNumber, loadSession, sourceContextId, sourceContextType, stableSourceAssetIds]);

  useEffect(() => {
    if (snapshotMode) return;
    const loadKey = `${sourceContextType}:${sourceContextId}:${sourceKey}`;
    if (loadedSourceContextRef.current === loadKey) return;
    loadedSourceContextRef.current = loadKey;
    void loadLatest();
    return () => {
      if (loadedSourceContextRef.current === loadKey) loadedSourceContextRef.current = null;
    };
  }, [loadLatest, snapshotMode, sourceContextId, sourceContextType, sourceKey]);
  useEffect(() => () => latestLoadAbortRef.current?.abort(), []);
  useEffect(() => { onDirtyChange?.(hasDraftChanges || hasHandoffDraftChanges); }, [hasDraftChanges, hasHandoffDraftChanges, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const pollingSessionId = session && (session.batchRunning ?? ["queued", "extracting"].includes(session.status)) ? session.id : null;
  useEffect(() => {
    onRunningChange?.(Boolean(pollingSessionId));
    return () => onRunningChange?.(false);
  }, [onRunningChange, pollingSessionId]);
  useEffect(() => {
    if (snapshotMode || !pollingSessionId) return;
    const controller = new AbortController();
    let timer: number;
    const poll = async () => {
      await loadSession(pollingSessionId, true, controller.signal);
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 2_500);
    };
    timer = window.setTimeout(poll, 2_500);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [loadSession, pollingSessionId, snapshotMode]);

  function collectDecisions() {
    // A drawing can be confirmed before its first Part exists. Keep the
    // unassigned suggestions as evidence, without designating a Part owner.
    const deferred: BatchDecision[] = drawingOnly ? visibleCandidates
      .filter(candidate => candidate.category === "part_attribute" && requiresPartOwner(candidate) && isPendingReview(candidate))
      .map(candidate => ({ candidateId: candidate.id, action: "defer" })) : [];
    return visibleReviewGroups.reduce<BatchDecision[]>((result, group) => {
      const allMembers = group.memberCandidateIds.map((id) => visibleCandidates.find((candidate) => candidate.id === id)).filter((candidate): candidate is Candidate => Boolean(candidate));
      const members = allMembers.filter((candidate) => !requiresPartOwner(candidate));
      const primary = members.find((candidate) => candidate.id === group.primaryCandidateId) ?? members[0];
      if (!primary) return result;
      const primaryValue = drafts[primary.id] ?? primary.proposedValue ?? "";
      const primaryModified = primaryValue !== (primary.proposedValue ?? "");
      if (group.conflictState === "conflict") {
        if (!primaryModified) return result;
        result.push({ candidateId: primary.id, action: "correct", value: primaryValue, fieldKey: primary.fieldKey, fieldLabel: primary.fieldLabel, category: primary.category, ownerType: primary.proposedOwnerType, ownerId: primary.proposedOwnerId });
        for (const candidate of allMembers.filter((item) => item.id !== primary.id)) result.push({ candidateId: candidate.id, action: "ignore", reason: "已由人工核對此跨來源 review group" });
        return result;
      }
      for (const candidate of members) {
        const value = drafts[candidate.id] ?? candidate.proposedValue ?? "";
        const modified = value !== (candidate.proposedValue ?? "");
        if (!modified && !isPendingReview(candidate)) continue;
        if (!modified) result.push({ candidateId: candidate.id, action: "accept" });
        else result.push({ candidateId: candidate.id, action: "correct", value, fieldKey: candidate.fieldKey, fieldLabel: candidate.fieldLabel, category: candidate.category, ownerType: candidate.proposedOwnerType, ownerId: candidate.proposedOwnerId });
      }
      return result;
    }, deferred);
  }

  async function commitPdm() {
    if (!session || disabled || busy) return;
    const decisions = collectDecisions();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const target = await confirmationTarget(session, decisions);
      const idempotencyKey = commitIdempotencyKeyRef.current ?? `recognition-commit:${crypto.randomUUID()}`;
      commitIdempotencyKeyRef.current = idempotencyKey;
      const response = await fetch(`/api/numbering/recognition-sessions/${encodeURIComponent(target.id)}/commit`, {
        method: "POST",
        headers: { ...editHeaders?.(), "content-type": "application/json", "idempotency-key": idempotencyKey },
        body: JSON.stringify({ expectedRowVersion: target.rowVersion, decisions, customFields: customDraft ?? undefined })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(messageFrom(body, "寫入 PDM 失敗；目前修改仍保留在畫面上。"));
      setNotice(Number(body.result?.appliedCount ?? 0) === 0 ? "PDM 已是最新，已完成同步確認。" : "已寫入 PDM，送審前仍可編輯辨識結果。");
      commitIdempotencyKeyRef.current = null;
      amendmentIdempotencyKeyRef.current = null;
      await loadSession(target.id, true, undefined, true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "寫入 PDM 失敗；目前修改仍保留在畫面上。");
    } finally {
      setBusy(false);
    }
  }

  async function assignCandidateOwner(candidateId: string, partId: string) {
    if (!session?.applicationScope || disabled || busy || snapshotMode || ownerPreviewPending.current || !eligibleParts.some(part => part.id === partId)) return;
    ownerPreviewPending.current = true;
    setBusy(true); setError("");
    const owners = { ...handoffOwnerAssignments, [candidateId]: partId };
    try {
      const response = await fetch(`/api/numbering/recognition-sessions/${encodeURIComponent(session.id)}/handoff`, {
        method: "POST", headers: { ...editHeaders?.(), "content-type": "application/json", "idempotency-key": `recognition-preview:${crypto.randomUUID()}`,
          "x-pdm-workbench-contract": session.contractToken ?? "" },
        body: JSON.stringify({ previewOnly: true, expectedRowVersion: session.rowVersion,
          expectedSourceSetFingerprint: (session as Session & {sourceSetFingerprint?: string}).sourceSetFingerprint,
          expectedRelationScopeFingerprint: session.applicationScope.relationScopeFingerprint,
          expectedWorkScopeFingerprint: session.applicationScope.workScopeFingerprint,
          ownerAssignments: Object.entries(owners).map(([candidateId,partId]) => ({candidateId,partId})),
          commonValues: Object.entries(handoffCommonDraft).map(([fieldKey,value]) => ({fieldKey,intent:value.trim()?"value":"clear",value})),
          overrides: Object.entries(handoffOverrideDraft).map(([key,value]) => {
            const split = key.lastIndexOf(":");
            return {partId:key.slice(0,split),fieldKey:key.slice(split+1),intent:value.trim()?"value":"clear",value};
          }) })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.preview) throw new Error(messageFrom(body, "適用料號無法預覽，請重新確認。"));
      if (sessionProjectionRef.current?.id !== session.id || sessionProjectionRef.current.rowVersion !== session.rowVersion) return;
      const next = {...session,...body.preview};
      sessionProjectionRef.current = next; setSession(next); setHandoffOwnerAssignments(owners);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "適用料號無法預覽。"); }
    finally { ownerPreviewPending.current = false; setBusy(false); }
  }

  async function handoffPartWorks() {
    if (!session || disabled || busy || snapshotMode || !session.applicationScope) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const decisions = collectDecisions().filter(decision => visibleCandidates.some(candidate =>
        candidate.id === decision.candidateId && ["drawing_revision", "controlled_note", "engineering_evidence"].includes(candidate.category)));
      const target = await confirmationTarget(session, decisions);
      if (!target.applicationScope) throw new Error("料號適用範圍已變更，請重新核對。");
      const fingerprint = JSON.stringify([target.id, target.rowVersion, decisions, customDraft, target.applicationScope.workScopeFingerprint, handoffCommonDraft, handoffOverrideDraft, handoffOwnerAssignments]);
      if (handoffRequestFingerprintRef.current !== fingerprint) {
        handoffIdempotencyKeyRef.current = null;
        handoffRequestFingerprintRef.current = fingerprint;
      }
      const idempotencyKey = handoffIdempotencyKeyRef.current ?? `recognition-part-work-handoff:${crypto.randomUUID()}`;
      handoffIdempotencyKeyRef.current = idempotencyKey;
      const normalizeEntry = (entry: { fieldKey: string; value: string | null }) => ({ fieldKey: entry.fieldKey, intent: entry.value?.trim() ? "value" : "clear", value: entry.value });
      const overrides = new Map(Object.entries(handoffOverrideDraft).map(([key, value]) => {
        const separator = key.lastIndexOf(":");
        return [key, { partId: key.slice(0, separator), ...normalizeEntry({ fieldKey: key.slice(separator + 1), value }), conflictResolution: null as string | null }];
      }));
      const response = await fetch(`/api/numbering/recognition-sessions/${encodeURIComponent(target.id)}/handoff`, {
        method: "POST",
        headers: { ...editHeaders?.(), "content-type": "application/json", "idempotency-key": idempotencyKey, "x-pdm-workbench-contract": target.contractToken ?? "" },
        body: JSON.stringify({
          expectedRowVersion: target.rowVersion,
          decisions,
          customFields: customDraft ?? undefined,
          expectedSourceSetFingerprint: (target as Session & { sourceSetFingerprint?: string }).sourceSetFingerprint,
          expectedRelationScopeFingerprint: target.applicationScope.relationScopeFingerprint,
          expectedWorkScopeFingerprint: target.applicationScope.workScopeFingerprint,
          ownerAssignments: Object.entries(handoffOwnerAssignments).map(([candidateId,partId]) => ({candidateId,partId})),
          commonValues: Object.entries(handoffCommonDraft).map(([fieldKey, value]) => normalizeEntry({ fieldKey, value })),
          overrides: [...overrides.values()]
        })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(messageFrom(body, "儲存並帶入料號工作失敗；目前修改仍保留在畫面上。"));
      handoffIdempotencyKeyRef.current = null;
      amendmentIdempotencyKeyRef.current = null;
      const result = body.handoff;
      setNotice(Number(result?.workMutationCount ?? 0) > 0 ? `已儲存並帶入 ${result.workMutationCount} 個料號工作` : "資料已儲存且一致，沒有需要新增的料號工作");
      await loadSession(target.id, true, undefined, true);
      const destination = typeof result?.destination?.path === "string" ? result.destination.path : "";
      if (destination && !snapshotMode) {
        // Commit the acknowledged recognition save before the browser runs
        // beforeunload. The parent still guards independent workspace changes.
        flushSync(() => onDirtyChange?.(false));
        window.location.assign(destination);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "儲存並帶入料號工作失敗；目前修改仍保留在畫面上。");
    } finally {
      setBusy(false);
    }
  }

  // No successor exists until the user confirms a changed value.
  async function confirmationTarget(current: Session, decisions: BatchDecision[]) {
    if (current.status !== "formalized") return current;
    const key = amendmentIdempotencyKeyRef.current ??= `recognition-amendment:${crypto.randomUUID()}`;
    const response = await fetch(`/api/numbering/recognition-sessions/${encodeURIComponent(current.id)}/amendments`, {
      method: "POST", headers: { ...editHeaders?.(), "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify({ expectedRowVersion: current.rowVersion, ...(current.applicationScope?.eligiblePartCount ? {destination:"part_work"} : {}) })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.session?.id) throw new Error(messageFrom(body, "無法建立修訂。"));
    for (const decision of decisions) {
      const id = body.candidateIds?.[decision.candidateId];
      if (!id) throw new Error("找不到本次修訂的原始欄位。");
      decision.candidateId = id;
    }
    const read = await fetch(`/api/numbering/recognition-sessions/${encodeURIComponent(body.session.id)}`, { cache: "no-store" });
    const next = await read.json().catch(() => ({}));
    if (!read.ok || !next.session) throw new Error(messageFrom(next, "無法讀取修訂。"));
    return { ...next.session, contractToken: next.meta?.contractToken } as Session;
  }

  async function cancelAmendment() {
    if (!session || disabled || busy || snapshotMode || session.sessionPurpose !== "amendment" || !session.evidenceOriginSessionId) return;
    if (!cancelArmed) {
      setCancelArmed(true);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const idempotencyKey = cancelAmendmentIdempotencyKeyRef.current ?? `recognition-cancel-amendment:${crypto.randomUUID()}`;
      cancelAmendmentIdempotencyKeyRef.current = idempotencyKey;
      const response = await fetch(`/api/numbering/recognition-sessions/${encodeURIComponent(session.id)}/cancel-amendment`, {
        method: "POST",
        headers: { ...editHeaders?.(), "content-type": "application/json", "idempotency-key": idempotencyKey },
        body: JSON.stringify({ expectedRowVersion: session.rowVersion })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(messageFrom(body, "取消辨識編輯失敗。"));
      cancelAmendmentIdempotencyKeyRef.current = null;
      await loadSession(session.evidenceOriginSessionId, true);
      setNotice("已取消辨識編輯；原本的 PDM 資料未變更。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "取消辨識編輯失敗。");
    } finally {
      setCancelArmed(false);
      setBusy(false);
    }
  }

  async function rerunNativeMetadata() {
    if (busy || disabled || pollingSessionId || snapshotMode) return;
    if ((hasDraftChanges || hasHandoffDraftChanges) &&
        !window.confirm("重新辨識會捨棄尚未確認的修改，要繼續嗎？")) return;
    setNotice("");
    await loadLatest(true);
  }

  async function confirmLayout() {
    if (!layout || busy || disabled || snapshotMode) return;
    setBusy(true);
    try {
      const response = await fetch("/api/numbering/recognition-sessions", {
        method: "POST", headers: { ...editHeaders?.(), "content-type": "application/json" },
        body: JSON.stringify({ sourceContextType, sourceContextId, confirmLayoutOnly:true,
          sessionId:layout.id, expectedRowVersion:layout.rowVersion, expectedFingerprint:layout.review.fingerprint })
      });
      if (!response.ok) throw new Error(messageFrom(await response.json(), "無法沿用辨識結果。"));
      await loadSession(layout.id,true);
      setNotice("已記錄排版變更，沿用原始辨識證據。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "無法沿用辨識結果。");
    } finally { setBusy(false); }
  }

  async function stopRecognition() {
    if (!session || !pollingSessionId || busy || disabled || snapshotMode) return;
    setBusy(true);
    try {
      const response = await fetch("/api/numbering/recognition-sessions", {
        method: "POST", headers: { ...editHeaders?.(), "content-type": "application/json" },
        body: JSON.stringify({ sourceContextType, sourceContextId, stopSessionId: session.id })
      });
      if (!response.ok) throw new Error(messageFrom(await response.json(), "停止辨識失敗。"));
      await loadLatest();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "停止辨識失敗。");
    } finally { setBusy(false); }
  }

  function selectEvidence(observations: ReviewGroup["observations"], preferredObservationId?: string) {
    const observation = (preferredObservationId
      ? observations.find((item) => item.id === preferredObservationId)
      : undefined) ?? [...observations].sort((left, right) => {
      const leftPdf = /\.pdf$/iu.test(left.sourceFileName ?? "");
      const rightPdf = /\.pdf$/iu.test(right.sourceFileName ?? "");
      return Number(rightPdf && isNormalizedPageGeometry(right.geometry)) - Number(leftPdf && isNormalizedPageGeometry(left.geometry));
    }).find((item) => isNormalizedPageGeometry(item.geometry)) ?? observations[0];
    if (!onEvidenceSelect) return;
    if (!observation) {
      onEvidenceSelect({ sessionId: session?.id ?? null, sourceId: null, sourceRole: null, rawText: "", fileName: null,
        pageNumber: null, sheetName: null, configurationName: null, geometry: null, locatable: false });
      return;
    }
    onEvidenceSelect({
      sessionId: session?.id ?? null,
      sourceId: observation.sourceId,
      sourceRole: observation.sourceRole ?? session?.sources.find((item) => item.id === observation.sourceId)?.sourceRole ?? null,
      rawText: observation.rawText,
      fileName: observation.sourceFileName ?? session?.sources.find((item) => item.id === observation.sourceId)?.fileName ?? null,
      pageNumber: observation.pageNumber,
      sheetName: observation.sheetName,
      configurationName: observation.configurationName,
      geometry: observation.geometry,
      locatable: isNormalizedPageGeometry(observation.geometry)
    });
  }

  function renderEvidenceSources({ fieldLabel, observations }: Pick<ReviewGroup, "fieldLabel" | "observations">) {
    if (observations.length === 0) return null;
    const sources = [...new Map(observations.map(observation => [observation.id, observation])).values()];
    return <details className={styles.sourceDetails}>
      <summary aria-label={`${fieldLabel}辨識來源`}>來源</summary>
      <ul>{sources.map(observation => <li key={observation.id}>
        <span>{observation.sourceFileName ?? session?.sources.find(source => source.id === observation.sourceId)?.fileName ?? evidenceSourceLabel(observation)}</span>
        {observation.configurationName ? <span>{observation.configurationName}</span> : null}
        {observation.rawText ? <span>{observation.rawText}</span> : null}
        {onEvidenceSelect ? <button type="button" className="link-button" onClick={() => selectEvidence([observation])}>查看來源</button> : null}
      </li>)}</ul>
    </details>;
  }

  function renderHandoffField(field: (typeof handoffFieldRows)[number]) {
    const { fieldKey, label } = field;
    const readOnly = disabled || busy || snapshotMode || eligibleParts.length === 0;
    const commonValue = handoffCommonDraft[fieldKey] ?? field.value;
    const singlePart = eligibleParts.length === 1 ? eligibleParts[0] : null;
    const singleException = singlePart && handoffExceptions.find((entry) => entry.partId === singlePart.id && entry.fieldKey === fieldKey);
    const singleOverrideKey = singleException ? `${singleException.partId}:${fieldKey}` : null;
    const originalValues = [...new Set(visibleCandidates.filter(candidate => canonicalDisplayFieldKey(candidate.fieldKey) === fieldKey)
      .flatMap(candidate => candidate.observations.length
        ? candidate.observations.map(observation => observation.rawValue ?? observation.rawText)
        : [candidate.proposedValue ?? ""]).filter(Boolean))];
    const value = eligibleParts.length === 0 ? originalValues.join(" ／ ")
      : singleOverrideKey ? handoffOverrideDraft[singleOverrideKey] ?? singleException?.value ?? "" : commonValue;
    const sources = new Map<string, ReviewGroup["observations"][number]>();
    for (const group of displayReviewGroups) {
      if (canonicalDisplayFieldKey(group.fieldKey) !== fieldKey) continue;
      for (const observation of group.observations) sources.set(observation.id, observation);
    }
    for (const candidate of visibleCandidates) {
      if (canonicalDisplayFieldKey(candidate.fieldKey) !== fieldKey) continue;
      for (const observation of candidate.observations) {
        if (!sources.has(observation.id)) sources.set(observation.id, observation);
      }
    }
    const exceptions = eligibleParts.flatMap((part) => {
      const key = `${part.id}:${fieldKey}`;
      const original = handoffExceptions.find((entry) => entry.partId === part.id && entry.fieldKey === fieldKey);
      if (!original && !(key in handoffOverrideDraft)) return [];
      return [{ part, key, original, value: handoffOverrideDraft[key] ?? original?.value ?? "" }];
    });
    const allowExceptions = !readOnly && !(sourceContextType === "drawing_revision" && session?.workValues);
    const availableParts = eligibleParts.filter((part) => !exceptions.some((entry) => entry.part.id === part.id));
    const pendingException = newException?.fieldKey === fieldKey ? newException : null;
    const updateValue = (next: string) => {
      setNotice("");
      if (singleOverrideKey) {
        setHandoffOverrideDraft((current) => withFieldDraft(current, singleOverrideKey, next, singleException?.value ?? ""));
      } else {
        setHandoffCommonDraft((current) => withFieldDraft(current, fieldKey, next, field.value));
      }
    };

    return (
      <RecognitionField key={fieldKey} label={label} reviewId={eligibleParts.length && (field.value || sources.size) ? "handoff:" + fieldKey : undefined} className="dev079-recognition-candidate" data-recognition-field-key={fieldKey}
        sources={renderEvidenceSources({fieldLabel: label, observations: [...sources.values()]})} onLocate={() => selectEvidence([...sources.values()])}>
        {eligibleParts.length > 0 && session?.status !== "formalized" && session?.ownerConflicts?.filter(conflict => conflict.fieldKey === fieldKey).map(conflict => (
          <label key={conflict.candidateId}>
            <span>{conflict.value}</span>
            <select aria-label={`${label} ${conflict.value}適用料號`} disabled={readOnly} value=""
              onChange={event => void assignCandidateOwner(conflict.candidateId, event.target.value)}>
              <option value="">選擇適用料號</option>{eligibleParts.map(part => <option key={part.id} value={part.id}>{part.partNumber}</option>)}
            </select>
          </label>
        ))}
        {session?.status !== "formalized" && session?.sourceConflicts?.filter(conflict => conflict.fieldKey === fieldKey).map(conflict => {
          const key = conflict.partId ? `${conflict.partId}:${fieldKey}` : fieldKey;
          const partNumber = eligibleParts.find(part => part.id === conflict.partId)?.partNumber ?? "共用";
          const selected = conflict.partId ? handoffOverrideDraft[key] ?? "" : handoffCommonDraft[key] ?? "";
          return <label key={key}>{partNumber}<select aria-label={`${partNumber} ${label}辨識選值`} disabled={readOnly}
            value={selected} onChange={event => {
              const value = event.target.value;
              handoffIdempotencyKeyRef.current = null;
              if (conflict.partId) setHandoffOverrideDraft(current => ({ ...current, [key]: value }));
              else setHandoffCommonDraft(current => ({ ...current, [key]: value }));
            }}><option value="">請選擇辨識值</option>{conflict.options.map(option =>
              <option key={option.value ?? ""} value={option.value ?? ""}>{option.value}</option>)}</select></label>;
        })}
        <div className="dev079-recognition-value-row">
          <label>
            <input data-extra-info={!field.value && !sources.size ? "" : undefined} aria-label={`${label}帶入值`} value={value} readOnly={readOnly} onChange={(event) => updateValue(event.target.value)} />
          </label>
          {fieldKey === "material" && value ? <button type="button" className="dev079-recognition-clear"
            aria-label="清除材質內容" title="清除材質內容" disabled={readOnly} onClick={() => updateValue("")}>
            <X size={16} aria-hidden="true" />
          </button> : null}
        </div>
        {workConflicts.filter(conflict => conflict.fieldKey === fieldKey).map(conflict => (
          <span key={conflict.key} role="status">
            {conflict.partNumber} · 保留{conflict.manuallyCleared ? "人工清空" : conflict.unknownBlank ? "空白（無填寫紀錄）" : `原值 ${conflict.workValue}`}（本次辨識 {conflict.value}）
          </span>
        ))}
        {eligibleParts.length > 1 && (exceptions.length > 0 || allowExceptions) ? (
          <details className={styles.fieldDetails}>
            <summary>{exceptions.length > 0 ? `${exceptions.length} 個料號例外` : "設定料號例外"}</summary>
            {exceptions.map(({ part, key, original, value: exceptionValue }) => (
              <div key={key} className={styles.exceptionRow}>
                <label>
                  <span>{part.partNumber}</span>
                  <input aria-label={`${part.partNumber} ${label}例外值`} value={exceptionValue} readOnly={!allowExceptions} onChange={(event) => {
                    const next = event.target.value;
                    setNotice("");
                    setHandoffOverrideDraft((current) => original
                      ? withFieldDraft(current, key, next, original.value ?? "")
                      : { ...current, [key]: next });
                  }} />
                </label>
                {allowExceptions && key in handoffOverrideDraft ? (
                  <button type="button" className="link-button" onClick={() => {
                    setNotice("");
                    setHandoffOverrideDraft((current) => {
                      const next = { ...current };
                      delete next[key];
                      return next;
                    });
                  }}>{original ? "還原辨識值" : "移除例外"}</button>
                ) : null}
              </div>
            ))}
            {allowExceptions && availableParts.length > 0 ? (
              <>
                <select aria-label={`新增${label}例外料號`} value={pendingException?.partId ?? ""} onChange={(event) => {
                  const partId = event.target.value;
                  setNewException(partId ? { fieldKey, partId, value: commonValue } : null);
                }}>
                  <option value="">新增例外料號</option>
                  {availableParts.map((part) => <option key={part.id} value={part.id}>{part.partNumber} · {part.partName}</option>)}
                </select>
                {pendingException ? (
                  <div className={styles.exceptionRow}>
                    <label>
                      <input aria-label={`輸入${label}例外值`} value={pendingException.value} onChange={(event) => setNewException({ ...pendingException, value: event.target.value })} />
                    </label>
                    <button type="button" className="link-button" disabled={pendingException.value.trim() === commonValue.trim()} onClick={() => {
                      const key = `${pendingException.partId}:${fieldKey}`;
                      setNotice("");
                      setHandoffOverrideDraft((current) => ({ ...current, [key]: pendingException.value }));
                      setNewException(null);
                    }}>加入例外</button>
                  </div>
                ) : null}
              </>
            ) : null}
          </details>
        ) : null}
      </RecognitionField>
    );
  }

  const recognitionProcessing = Boolean(pollingSessionId);
  const hasPdfSource = Boolean(session?.sources.some((source) => /\.pdf$/iu.test(source.fileName)));
  return (
    <div className={`${styles.panelStyles} dev079-recognition-panel`} data-dev079-recognition={snapshotMode ? "immutable-review" : "embedded"}>
      {snapshotMode && session ? <div className="canonical-note" role="status">送審時辨識結果 · {session.sources.length} 個來源 · 唯讀</div> : null}
      {restricted ? <div className="dev079-recognition-state"><ScanSearch size={18} /><strong>{restricted.title}</strong><span>{restricted.description}</span></div> : null}
      {!restricted && !featureEnabled ? <div className="dev079-recognition-state"><ScanSearch size={18} /><strong>智慧辨識尚未啟用</strong><span>版次與檔案功能仍可正常使用。</span></div> : null}
      {!restricted && featureEnabled && loading ? <div className="dev079-recognition-state"><LoaderCircle className="spin" size={18} />正在讀取辨識結果…</div> : null}
      {error ? <div className="dev079-recognition-alert is-error" role="alert"><AlertTriangle size={15} />{error}<button type="button" className="link-button" onClick={() => void loadLatest()}><RefreshCcw size={14} />重試</button></div> : null}
      {notice ? <div className="dev079-recognition-alert is-success" role="status"><Check size={15} />{notice}</div> : null}

      {!snapshotMode && !loading && !restricted && featureEnabled && !disabled && (recognitionProcessing || stableSourceAssetIds.length > 0) ? (
        <button className="secondary-button" type="button" disabled={busy} onClick={() => void (recognitionProcessing ? stopRecognition() : rerunNativeMetadata())}>
          {recognitionProcessing ? "停止辨識" : session ? "重新辨識" : "開始辨識"}
        </button>
      ) : null}
      {layout && !loading && !restricted && !snapshotMode ? (
        <div className="dev079-recognition-state">
          <strong>工程來源已變更</strong>
          {layout.review.changes.map(change => <span key={change.role}>{change.previousFile} → {change.currentFile}</span>)}
          <span>工程要求或辨識答案有變更時，請重新辨識。</span>
          {!disabled ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void confirmLayout()}>
            我確認僅改排版，沿用原辨識結果
          </button> : null}
        </div>
      ) : null}
      {!layout && !loading && !restricted && featureEnabled && !session && !error ? (
        <div className="dev079-recognition-state"><ScanSearch size={18} /><strong>{stableSourceAssetIds.length ? "尚未辨識" : "尚無可辨識的檔案"}</strong><span>{disabled ? "取得編輯鑰匙後可開始辨識。" : "開始後將一次處理本版全部工程來源。"}</span></div>
      ) : null}

      {recognitionProcessing && session?.parserStatus
        ? <CompanyParserWorkNotice status={session.parserStatus} onRefresh={() => void loadSession(session.id, true)} />
        : recognitionProcessing && <div className="dev079-recognition-state" role="status"><LoaderCircle className="spin" size={18} /><strong>智慧辨識處理中</strong><span>完成後會自動顯示辨識結果。</span></div>}

      {session && (shouldShowSharedNativePdfOcrStatus(session) || pdfOcr.activity || pdfOcr.pendingFailure) ? <SharedNativePdfOcrStatus
        session={session}
        activity={pdfOcr.activity}
        pendingFailure={pdfOcr.pendingFailure}
        onRetryPending={pdfOcr.retryPending}
        onRerun={!disabled && !busy && !hasDraftChanges && !hasHandoffDraftChanges ? () => void rerunNativeMetadata() : undefined}
      /> : null}

      {session && !recognitionProcessing && !hasPdfSource ? <div className="dev130-recognition-source-summary" role="status">
        <><strong>{session.adapterHealth?.nativeMetadata && !["ready", "empty"].includes(session.adapterHealth.nativeMetadata.state) ? "原生檔屬性辨識未完整完成" : "已完成原生檔屬性辨識"}</strong><span>未提供 PDF，因此未辨識圖框與圖面文字。</span></>
        {!hasPdfSource && !disabled && onRequestPdfUpload ? <button type="button" className="secondary-button" onClick={onRequestPdfUpload}>上傳 PDF 以辨識圖框與文字</button> : null}
      </div> : null}

      {session && !recognitionProcessing ? (
        <>
          {session.errorSummary ? <div className="dev079-recognition-alert is-error" role="alert"><AlertTriangle size={15} />{session.errorSummary}</div> : null}
          <NativeMetadataHealthBanner
            health={session.adapterHealth?.nativeMetadata}
            onRetry={disabled ? undefined : () => void rerunNativeMetadata()}
            retryDisabled={busy || hasDraftChanges}
          />
          {snapshotMode && snapshotProjection?.handoff && !snapshotProjection.handoff.relationScopeFingerprint?.trim()
            ? <p className="canonical-note">歷史移交關聯範圍未記錄</p> : null}
          <section aria-label="自訂欄位" className="dev079-recognition-section">
            <details>
              <summary>未歸類原文（選用）</summary>
              {session.candidates.filter(item => item.category === "unclassified" && !item.fieldKey?.startsWith("manual-note-")).map(item => {
                const raw = item.observations.map(observation => observation.rawText).join("\n") || item.proposedValue || "";
                return <div key={item.id}>
                  <pre>{raw}</pre>
                  <button type="button" className="link-button" onClick={() => void navigator.clipboard.writeText(raw)
                    .catch(() => setError("無法複製，請選取原文後手動複製。"))}>複製</button>
                  {!disabled && !snapshotMode ? <button type="button" className="link-button" aria-label="帶入自訂欄位"
                    disabled={busy || customFields.length >= 40} onClick={() => setCustomDraft([...customFields,{label:"",value:raw}])}>＋</button> : null}
                </div>;
              })}
            </details>
            {customFields.map((field,index) => (
              <div key={index} className="dev079-recognition-candidate">
                <input aria-label={`自訂欄位 ${index+1} 名稱`} value={field.label} placeholder="欄位名稱" maxLength={80}
                  readOnly={disabled || busy || snapshotMode} onChange={event => setCustomDraft(customFields.map((item,i) =>
                    index === i ? {...item,label:event.target.value} : item))}/>
                <textarea aria-label={`自訂欄位 ${index+1} 內容`} value={field.value} maxLength={2000}
                  readOnly={disabled || busy || snapshotMode} onChange={event => setCustomDraft(customFields.map((item,i) =>
                    index === i ? {...item,value:event.target.value} : item))}/>
                {!disabled && !snapshotMode ? <button type="button" className="link-button" disabled={busy}
                  onClick={() => setCustomDraft(customFields.filter((_,i) => index !== i))}>移除欄位</button> : null}
              </div>
            ))}
            {!disabled && !snapshotMode ? <button type="button" className="link-button" disabled={busy || customFields.length >= 40}
              onClick={() => setCustomDraft([...customFields,{label:"",value:""}])}>＋ 新增空白欄位</button> : null}
          </section>
          {visibleCandidates.length > 0 || session.applicationScope || partSelection || customDraft || customFields.length > 0 ? (
            <>
              <RecognitionTasks key={session.id + ":" + session.rowVersion} enabled={featureEnabled && !restricted && !snapshotMode && !disabled && session.status === "review_ready" && !loading && !hasUnresolvedPartOwner && !handoffBlocked && !partSelection?.issue}>
                {sections.map((section) => {
                  const showHandoffFields = (snapshotMode || Boolean(session.applicationScope)) && section.key === "part_attribute";
                  const groups = displayReviewGroups.filter((group) => group.category === section.key && !(partSelection && group.fieldKey === "part_number")
                    && (snapshotMode || !session.applicationScope || !HANDOFF_FIELD_OPTIONS.some((field) => field.fieldKey === canonicalDisplayFieldKey(group.fieldKey))));
                  const showPartSelection = section.key === "part_attribute" && partSelection && !restricted && featureEnabled && !snapshotMode;
                  if (groups.length === 0 && !showHandoffFields && !showPartSelection) return null;
                  return (
                    <section key={section.key} className="dev079-recognition-section" aria-label={section.title}>
                      {showPartSelection ? <RecognitionField label="關聯料號" reviewId={partSelection.editable ? "related-part" : undefined} className="dev079-recognition-candidate"
                        sources={renderEvidenceSources({fieldLabel: "關聯料號", observations: partCandidates.flatMap(candidate => candidate.observations)})}
                        onLocate={() => selectEvidence(partCandidates.flatMap(candidate => candidate.observations))}>
                        <div className="dev079-recognition-value-row"><label htmlFor={partInputId}>
                          <input id={partInputId} list={`${partInputId}-options`} value={partSelection.value} readOnly={disabled || !partSelection.editable}
                            aria-label="關聯料號"
                            aria-invalid={Boolean(partSelection.issue)} aria-describedby={partSelection.issue ? `${partInputId}-issue` : undefined}
                            onChange={event => partSelection.edit(event.currentTarget.value)} onCompositionStart={partSelection.compositionStart}
                            onCompositionEnd={event => partSelection.compositionEnd(event.currentTarget.value)} />
                        </label></div>
                        <datalist id={`${partInputId}-options`}>{partSelection.options.map(part => <option key={part.id} value={part.number} />)}</datalist>
                        {partSelection.issue ? <small id={`${partInputId}-issue`} role="status">{partSelection.issue}</small> : null}
                      </RecognitionField> : null}
                      {showHandoffFields ? handoffFieldRows.filter(field => !snapshotMode || !displayReviewGroups.some(group =>
                        canonicalDisplayFieldKey(group.fieldKey) === field.fieldKey)).map(renderHandoffField) : null}
                      {groups.map((group) => {
                        const candidate = visibleCandidates.find((item) => item.id === group.primaryCandidateId) ?? visibleCandidates.find((item) => group.memberCandidateIds.includes(item.id));
                        if (!candidate) return null;
                        const modified = group.memberCandidateIds.some((id) => {
                          const member = visibleCandidates.find((item) => item.id === id);
                          return member && (drafts[id] ?? member.proposedValue ?? "") !== (member.proposedValue ?? "");
                        });
                        const unresolvedPartOwner = !snapshotProjection?.session.evidenceOnly && (Boolean(group.blockingReason) || group.memberCandidateIds.some((id) => {
                          const member = visibleCandidates.find((item) => item.id === id);
                          return Boolean(member && requiresPartOwner(member));
                        }));
                        const exception = ["conflict", "blocked"].includes(group.reviewState)
                          ? getStatusDisplay(group.reviewState, "recognitionReviewStatus").label
                          : null;
                        const exceptionHelp = exception ? recognitionExceptionHelp(group) : null;
                        const ownerErrorId = `recognition-owner-error-${candidate.id}`;
                        const crossScopeConflict = group.reviewGroups.length > 1 && group.distinctValues.length > 1;
                        const updateDrafts = (candidateIds: string[], value: string) => {
                          setNotice("");
                          setDrafts((current) => ({ ...current, ...Object.fromEntries(candidateIds.map((id) => [id, value])) }));
                        };
                        return (
                          <RecognitionField
                            label={group.fieldLabel}
                            reviewId={unresolvedPartOwner ? undefined : "group:" + group.id}
                            sources={!crossScopeConflict ? renderEvidenceSources(group) : null}
                            onLocate={() => { if (!crossScopeConflict) selectEvidence(group.observations); }}
                            signals={<>{modified ? <small className="is-modified">已修改</small> : null}{unresolvedPartOwner ? <small className="is-owner-required"><AlertTriangle size={12} aria-hidden="true" />需指定料號</small> : exception && exceptionHelp ? <TextHint title={exceptionHelp} className="dev079-recognition-exception-hint"><small className="is-exception">{exception}</small></TextHint> : null}</>}
                            key={group.id}
                            className={`dev079-recognition-candidate is-${group.reviewState}${modified ? " is-modified" : ""}${unresolvedPartOwner ? " is-owner-required" : ""}`}
                            data-recognition-field-key={group.fieldKey ?? ""}
                            data-review-group-count={group.reviewGroups.length}
                            data-observation-count={group.observations.length}
                            data-owner-required={unresolvedPartOwner ? "true" : undefined}
                            data-owner-resolution={group.ownerResolution}
                          >
                            {unresolvedPartOwner ? <p id={ownerErrorId} className="dev079-recognition-field-error" role="alert"><AlertTriangle size={14} aria-hidden="true" />尚未指定料號歸屬；系統無法唯一判定，此欄位不會納入批次儲存，其他版次操作不受影響。</p> : null}
                            {group.distinctValues.length > 1 ? <div className="dev079-recognition-conflict" role="status">{crossScopeConflict ? "不同適用範圍辨識出不同值，請逐項核對。" : `跨來源候選：${group.distinctValues.join(" ／ ")}；請人工選定唯一值`}</div> : null}
                            {crossScopeConflict ? (
                              <div className="dev079-recognition-scope-rows">
                                {group.reviewGroups.map((reviewGroup, index) => {
                                  const reviewCandidate = visibleCandidates.find((item) => item.id === reviewGroup.primaryCandidateId) ?? visibleCandidates.find((item) => reviewGroup.memberCandidateIds.includes(item.id));
                                  if (!reviewCandidate) return null;
                                  const reviewScope = scopeLabelsForGroup(reviewGroup, visibleCandidates).join("、") || `範圍 ${index + 1}`;
                                  const reviewModified = reviewGroup.memberCandidateIds.some((id) => {
                                    const member = visibleCandidates.find((item) => item.id === id);
                                    return member && (drafts[id] ?? member.proposedValue ?? "") !== (member.proposedValue ?? "");
                                  });
                                  return (
                                    <div key={reviewGroup.id} className="dev079-recognition-scope-row">
                                      <div className={styles.sourceHeading}><small>{reviewScope}</small>{renderEvidenceSources(reviewGroup)}</div>
                                      <label>
                                        <input aria-label={`${group.fieldLabel}－${reviewScope}辨識／修正值${reviewModified ? "，已修改" : ""}`} aria-invalid={requiresPartOwner(reviewCandidate) || undefined} aria-describedby={requiresPartOwner(reviewCandidate) ? ownerErrorId : undefined} value={drafts[reviewCandidate.id] ?? ""} readOnly={disabled || busy || requiresPartOwner(reviewCandidate)} onFocus={() => selectEvidence(reviewGroup.observations)} onChange={(event) => updateDrafts(reviewGroup.memberCandidateIds, event.target.value)} />
                                      </label>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="dev079-recognition-value-row">
                                <label>
                                  <input aria-label={`${group.fieldLabel}辨識／修正值${modified ? "，已修改" : ""}`} aria-invalid={unresolvedPartOwner || undefined} aria-describedby={unresolvedPartOwner ? ownerErrorId : undefined} value={drafts[candidate.id] ?? ""} readOnly={disabled || busy || unresolvedPartOwner} data-merged-candidate-count={group.memberCandidateIds.length} onChange={(event) => updateDrafts(group.memberCandidateIds, event.target.value)} />
                                </label>
                              </div>
                            )}
                          </RecognitionField>
                        );
                      })}
                    </section>
                  );
                })}
              </RecognitionTasks>
              {session.applicationScope && !snapshotMode && !disabled ? (
                <div className="dev079-recognition-save-status" role="status" aria-live="polite">
                  <CheckCircle2 size={19} aria-hidden="true" />
                  <div>
                    <strong>{eligibleParts.length === 0 ? "辨識原文已儲存" : handoffBlocked ? "有項目需要處理" : session.handoffControl?.state === "synchronized" && !hasDraftChanges && !hasHandoffDraftChanges ? "已儲存並帶入料號工作" : "待儲存並帶入料號工作"}</strong>
                    {eligibleParts.length > 0 ? <><span>適用 {session.applicationScope.eligiblePartCount} 個關聯料號</span>
                    {handoffBlocked ? Array.from(new Set(session.handoffControl?.blockers)).map(blocker => (
                      <span key={blocker}>{blocker.replace(/「(\w+)」/g, (_, key) =>
                        "「" + (HANDOFF_FIELD_OPTIONS.find(field => field.fieldKey === key)?.label ?? key) + "」")}</span>
                    )) : null}</> : null}
                  </div>
                  {eligibleParts.length === 0 || (session.status === "formalized" && !hasDraftChanges && !hasHandoffDraftChanges && !session.handoffControl?.workMutationCount) ? null : <button type="button" className="primary-button" disabled={busy || handoffBlocked} onClick={() => void handoffPartWorks()}>
                    {busy ? "儲存並帶入中…" : "儲存並帶入料號工作"}
                  </button>}
                  {session.sessionPurpose === "amendment" && session.status !== "formalized" ? <>
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => void cancelAmendment()}>{cancelArmed ? "確認取消編輯" : "取消編輯"}</button>
                    {cancelArmed ? <><span role="alert">尚未提交的修改會捨棄，原本的料號工作不變。</span><button type="button" className="link-button" onClick={() => setCancelArmed(false)}>繼續編輯</button></> : null}
                  </> : null}
                </div>
              ) : null}
              {session.status === "formalized" && !snapshotMode && !disabled && (hasDraftChanges || hasHandoffDraftChanges) ?
                <button type="button" className="secondary-button" disabled={busy} onClick={() => setProjection(session, true)}>取消修訂</button> : null}
              {(!session.applicationScope || !eligibleParts.length) && !snapshotMode && !disabled ? (
                <div className="dev079-recognition-save-status" role="status" aria-live="polite">
                  <CheckCircle2 size={19} aria-hidden="true" />
                  <div><strong>{session.status === "formalized" ? "已寫入 PDM" : hasDraftChanges || hasDecisionsToSave ? "待寫入 PDM" : "核對結果已儲存"}</strong><span>{session.status === "formalized" ? "料號與圖面正式資料已更新" : "按一次即可保存核對並同步料號資料"}</span></div>
                  {session.status === "formalized" && !hasDraftChanges && !hasHandoffDraftChanges ? null : <><button type="button" className="primary-button" disabled={busy || hasUnresolvedPartOwner} onClick={() => void commitPdm()}>{busy ? "寫入中…" : session.sessionPurpose === "amendment" ? "更新寫入 PDM" : "確認寫入 PDM"}</button>{session.sessionPurpose === "amendment" ? <><button type="button" className="secondary-button" disabled={busy} onClick={() => void cancelAmendment()}>{cancelArmed ? "確認取消編輯" : "取消編輯"}</button>{cancelArmed ? <><span role="alert">尚未提交的修改會捨棄，原本已寫入的 PDM 不會回復。</span><button type="button" className="link-button" onClick={() => setCancelArmed(false)}>繼續編輯</button></> : null}</> : null}</>}
                </div>
              ) : null}
            </>
          ) : !session.errorSummary ? <div className="dev079-recognition-state"><ScanSearch size={18} /><strong>沒有可供核對的辨識結果</strong></div> : null}
        </>
      ) : null}
    </div>
  );
}
