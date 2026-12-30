"use client";

import { notifyPdmApprovalInboxChanged } from "@/lib/pdm-current-user-client";

import { nestedErrorMessage } from "@/lib/pdm-workbench-response";
import { pdmPermissionFetch as fetch } from "@/lib/pdm-permission-client";

import { EmbeddedWorkbenchLeave, useWorkbenchReturn, WorkbenchReturnDialog, type WorkbenchLeaveGuard } from "@/components/workbench-return-dialog";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DrawingAssemblyPackagePanel } from "./drawing-assembly-package-panel";
import bomStyles from "./assembly-bom-workspace.module.css";
import { WorkbenchDeleteAction } from "./draft-numbering-delete-action";
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, Download, FileText, History, LoaderCircle, ScanSearch, Send, XCircle } from "lucide-react";
import { mergeWorkbenchFields, type WorkbenchFieldConflict } from "@/lib/workbench-draft-merge";
import { useJointPartEditor, type JointRow } from "./drawing-joint-parts";
import { useWorkbenchEditSession } from "@/components/use-workbench-edit-session";
import { useRouter } from "next/navigation";
import { DrawingDetailPreview, type DrawingDetailPreviewCard, type DrawingDetailPreviewKind } from "@/components/drawing-detail-preview";
import { DrawingWorkspaceUpload } from "./drawing-workspace-upload";
import { createDrawingWorkFileUploader } from "@/lib/drawing-work-file-upload-client";
import {
  DrawingRecognitionWorkspacePanel,
  type DrawingRecognitionEvidence
} from "@/components/drawing-recognition-workspace-panel";
import { usePdmLocalDraft } from "./use-pdm-local-draft";
import { pdmFileReadHref, type PdmFileReadContext } from "@/lib/pdm-file-read-contract";
import { isWorkspacePdf, selectWorkspacePreviewSource, workspaceCurrentSourceAssetIds } from "@/lib/pdm-canonical-preview";
import { normalizeMediaType } from "@/lib/media-type";
import { isReviewPackageRecognitionProjection } from "@/lib/pdm-review-package-contract";
import { canonicalRecognitionFieldLabel, isEngineeringSourceRole } from "@/lib/drawing-recognition-contract";
import type { DrawingRecognitionReviewProjection } from "@/lib/drawing-recognition-review-projection";
import { isManufacturingDrawingPurpose, parseNumberingIdentity } from "@/lib/numbering-identity";
import { DrawingEarlyPartAction } from "./drawing-early-part-action";
import { PdmEntityDetailDrawer } from "@/components/pdm-entity-detail-drawer";
import { useRememberedDrawerWidth } from "@/components/pdm-detail-drawer";
import { CanonicalRelationMatrixView, useCanonicalRelationMatrixEditor } from "@/components/canonical-relation-matrix-section";
import { useDrawingPartSelection } from "./use-drawing-part-selection";
import { CanonicalNumberingCreateAction } from "@/components/canonical-numbering-create-action";
import type { CanonicalRelationMatrixProjection } from "@/lib/pdm-canonical-workbench-contract";
import type { DrawingRevisionFileReadiness, DrawingRevisionTargetKind } from "@/lib/pdm-file-ownership";

type FileRow = {
  id: string;
  source_file_asset_id?: string;
  display_name?: string;
  role?: string;
  file_name?: string;
  file_ext?: string;
  mime_type?: string;
  file_size?: number;
  content_hash?: string | null;
  is_primary?: boolean | number;
  description?: string | null;
  current_revision_upload?: boolean | number;
};
export type DrawingWorkspacePayload = {
  entityType: "drawing";
  entityId: string;
  workId: string | null;
  revisionId?: string;
  requestKind?: "drawing_revision" | "drawing_rd_void";
  revision?: string;
  targetKind?: DrawingRevisionTargetKind;
  fileReadiness?: DrawingRevisionFileReadiness;
  rowVersion: number;
  payload: Record<string, unknown>;
  readonly: boolean;
  interaction?: {
    mode: "owner_edit" | "owner_stale_cleanup" | "review_decide" | "review_stale_cleanup";
    basisState: "current" | "stale" | "preproduction";
    canMutateContent: boolean;
    canSubmit: boolean;
    canCancel: boolean;
    canApprove: boolean;
    canReturn: boolean;
    reasonCode: string | null;
  };
  identity?: { code?: string; name?: string } | null;
  files?: FileRow[];
  relationMatrix?: CanonicalRelationMatrixProjection;
  common?: Record<string,string>;
  estimates?:string[];
  jointRows?: JointRow[];
  changeImpactRequired?: boolean;
  changeImpactReset?: boolean;
  relatedParts?: Array<{ id: string; code: string; name: string | null }>;
  releaseParts?: Array<{ id: string; number: string; record_status: string }>;
  assemblyPackage?: { applicable: boolean; canSubmit: boolean; reason: string | null };
  affectedParts?: Array<{ id: string; code: string; name: string | null }>;
  recognition?: DrawingRecognitionReviewProjection | { sessionId?: string; status?: string; conflictCount?: number; capturedAt?: string } | null;
};
// The FFF axes, reason and replacement describe one engineering decision.
function editableImpact(payload: Record<string, unknown>) {
  const impact = (payload.changeImpact ?? {}) as Record<string, unknown>;
  const decision = Object.fromEntries(["formState", "fitState", "functionState", "reasonCategory", "replacement"]
    .map(key => [key, impact[key] ?? null]));
  return { note: impact.note ?? null, decision };
}
function formatRecoveryValue(value: unknown): string {
  if (!value) return "空白";
  if (typeof value !== "object") return String(value);
  return Object.entries(value).filter(([, field]) => field != null && field !== "")
    .map(([key, field]) => {
      const labels: Record<string, string> = { formState: "Form", fitState: "Fit", functionState: "Function",
        reasonCategory: "原因", replacement: "替代料號" };
      const states: Record<string, string> = { no_impact: "相容", suspected_impact: "條件相容", confirmed_impact: "不相容",
        form_change: "外形變更", fit_review: "裝配／配合需確認", function_change: "功能變更", material_process_change: "材料／製程變更" };
      return (labels[key] ?? key) + " " + (key === "replacement" ? field.reservedPartNumber : states[String(field)] ?? String(field));
    }).join("、") || "空白";
}
type DrawingRecovery = {
  latest: ResponseShape;
  fields: Record<string, unknown>;
  conflicts: WorkbenchFieldConflict[];
};
type ResponseShape = { data: DrawingWorkspacePayload; meta: { contractToken: string } };
type ChangeImpactState = "no_impact" | "suspected_impact" | "confirmed_impact";
type DrawingWorkspaceView = DrawingDetailPreviewKind | "relations" | "assembly";
const emptyRelationMatrix: CanonicalRelationMatrixProjection = { rootId: "", rootCode: "", matrixEtag: "", drawings: [], parts: [], cells: [] };
function text(value: unknown) { return typeof value === "string" ? value : ""; }

const pdfLabels = new Map(Object.entries({
  drawing_number: "圖號", revision: "版次", part_number: "關聯料號", title: "品名",
  material: "材質", scale: "比例", drawn_by: "製圖者"
}));

function SubmittedRecognition({ snapshot }: { snapshot: unknown }) {
  const record = snapshot && typeof snapshot === "object" ? snapshot as Record<string, unknown> : {};
  const fields = Array.isArray(record.fields) ? record.fields.filter(field =>
    field && typeof field.field_label === "string" && typeof field.proposed_value === "string" && field.proposed_value.trim()) : [];
  if (fields.length) return <div className="pdm-master-field-grid">
    {fields.map((field, index) => <label key={index}>
      <span>{canonicalRecognitionFieldLabel(text(field.field_key), field.field_label)}
        {field.review_state === "rejected" ? "（未採用）" : field.review_state === "conflict" ? "（有衝突）" : ""}</span>
      <input readOnly value={field.proposed_value} />
    </label>)}
  </div>;

  // Earlier packages retained only the PDF adapter's field presence flags.
  const pdf = Array.isArray(record.adapters) && record.adapters.find(item => item?.adapter_code === "browser-pdf-ocr.v1");
  let diagnostics: unknown = pdf?.diagnostics_json;
  if (typeof diagnostics === "string") {
    try { diagnostics = JSON.parse(diagnostics); } catch { diagnostics = []; }
  }
  const flags = new Set(Array.isArray(diagnostics) ? diagnostics : []);
  const labels = (prefix: string) => [...pdfLabels].filter(([key]) => flags.has(prefix + key)).map(([, label]) => label).join("、");
  const found = labels("required_field_found:");
  const missing = labels("required_field_not_found:");
  return <div className="canonical-note" role="status">
    {found && <p>PDF 已辨識到{found}</p>}
    {missing && <p>未辨識到{missing}</p>}
    <p>{found ? "送審時未保存欄位值，請對照 2D 圖面。" : record.status === "not_started" ? "送審時尚未開始辨識。" : "送審時沒有可顯示的辨識值。"}</p>
    {text(record.errorSummary) && <p>{text(record.errorSummary)}</p>}
  </div>;
}
function apiCode(body: unknown) {
  const error = body && typeof body === "object" ? (body as { error?: unknown }).error : null;
  return error && typeof error === "object" && typeof (error as { code?: unknown }).code === "string" ? String((error as { code: string }).code) : null;
}
export function fileRoleLabel(file: Pick<FileRow, "role" | "mime_type">) {
  if (file.role === "cad_3d") return "3D 模型";
  if (file.role === "drawing_2d") return "2D 圖面";
  if (file.role === "other") return normalizeMediaType(file.mime_type) === "application/pdf" ? "一般附件" : "其他檔案";
  if (file.role === "pdf" || normalizeMediaType(file.mime_type) === "application/pdf") return "PDF 圖面";
  return "其他檔案";
}

function evidenceRegion(geometry: Record<string, unknown> | null) {
  if (!geometry || geometry.coordinateSpace !== "normalized_page" || geometry.origin !== "top_left") return null;
  const values = [geometry.x, geometry.y, geometry.width, geometry.height].map(Number);
  if (!values.every(Number.isFinite) || values[0] < 0 || values[1] < 0 || values[2] <= 0 || values[3] <= 0
    || values[0] + values[2] > 1.000001 || values[1] + values[3] > 1.000001) return null;
  const [x, y, width, height] = values;
  return { x, y, width, height };
}

function isPdfEvidence(evidence: DrawingRecognitionEvidence) {
  return evidence.sourceRole === "pdf" || /\.pdf$/iu.test(evidence.fileName ?? "");
}

function WorkspaceFileDownload({ fileName, originalHref, archive }: {
  fileName: string;
  originalHref?: string | null;
  archive?: { href: string; fileName: string } | null;
}) {
  if (!originalHref || !archive) {
    const href = originalHref || archive?.href;
    if (!href) return null;
    return <a className="dev079-file-action" href={href} download={originalHref ? true : archive?.fileName}
      aria-label={originalHref ? `下載 ${fileName}` : "下載整組檔案"}>
      <Download size={14} aria-hidden="true" />下載
    </a>;
  }
  return <details className="dev079-file-download-menu"
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}
    onKeyDown={event => {
      if (event.key !== "Escape" || !event.currentTarget.open) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.querySelector("summary")?.focus();
      event.currentTarget.open = false;
    }}>
    <summary className="dev079-file-action" aria-label={`下載 ${fileName}`}>
      <Download size={14} aria-hidden="true" />下載<ChevronDown size={12} aria-hidden="true" />
    </summary>
    <div className="dev079-file-download-options" onClick={event => {
      const menu = event.currentTarget.closest("details");
      menu?.querySelector("summary")?.focus();
      if (menu) menu.open = false;
    }}>
      <a href={originalHref} download>下載原檔</a>
      <a href={archive.href} download={archive.fileName}>下載整組檔案</a>
    </div>
  </details>;
}

export function CanonicalDrawingChangeWorkspace({ drawingId, workId, reviewRequestId, returnTo, initialData, suppressFooter = false, fileReadContext = "drawing_revision_work", snapshotMode = false, embedded = false, contained = false, relationView, headerActions }: {
  drawingId?: string;
  workId?: string | null;
  reviewRequestId?: string;
  returnTo?: string | null;
  initialData?: DrawingWorkspacePayload | null;
  suppressFooter?: boolean;
  fileReadContext?: PdmFileReadContext;
  snapshotMode?: boolean;
  embedded?: boolean;
  contained?: boolean;
  relationView?: ReactNode;
  headerActions?: ReactNode;
}) {
  const router = useRouter();
  const [data, setData] = useState<DrawingWorkspacePayload | null>(initialData ?? null);
  const editableWork = data?.workId === workId && data?.entityId === drawingId && !reviewRequestId && !snapshotMode
    && Boolean(data && (data.interaction?.canMutateContent ?? !data.readonly));
  const editSession = useWorkbenchEditSession("drawing", editableWork ? workId ?? null : null);
  const [checkingRecovery, setCheckingRecovery] = useState(false);
  const [recovery, setRecovery] = useState<DrawingRecovery | null>(null);
  const canMutateContent = editableWork && editSession.canEdit && !checkingRecovery && !recovery;
  const [payload, setPayload] = useState<Record<string, unknown>>({});
  const [payloadDirty, setPayloadDirty] = useState(false);
  const [contractToken, setContractToken] = useState("");
  const [loading, setLoading] = useState(!initialData);
  const [busy, setBusy] = useState(false);
  const commandPending = useRef(false);
  const [saveNotice, setSaveNotice] = useState("");
  const workspaceElement = useRef<HTMLDivElement>(null);
  const [terminalTransition, setTerminalTransition] = useState(false);
  const [error, setError] = useState("");
  const [loadErrorCode, setLoadErrorCode] = useState("");
  const [reloadAvailable, setReloadAvailable] = useState(false);
  const [visualKind, setVisualKind] = useState<DrawingDetailPreviewKind>("two-d");
  const [workspaceView, setWorkspaceView] = useState<DrawingWorkspaceView>("two-d");
  const [editRound,setEditRound]=useState(0);
  const [recognitionRunning, setRecognitionRunning] = useState(false);
  const [recognitionDirty, setRecognitionDirty] = useState(false);
  const [relationDirty, setRelationDirty] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<DrawingRecognitionEvidence | null>(null);
  const [evidenceOriginKind, setEvidenceOriginKind] = useState<DrawingDetailPreviewKind | null>(null);
  const [showEvidenceFocus, setShowEvidenceFocus] = useState(false);
  const [evidenceLocationNotice, setEvidenceLocationNotice] = useState<string | null>(null);
  const [uploadPending, setUploadPending] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [pdfSelection, setPdfSelection] = useState<{ contextKey: string; bindingId: string } | null>(null);
  const uploadWorkFile = useMemo(() => createDrawingWorkFileUploader(workId ?? "", fetch, editSession.headers), [workId, editSession.headers]);
  const [assemblyBlocked, setAssemblyBlocked] = useState(false);
  const [assemblyVisited,setAssemblyVisited]=useState(false);
  const bomLeave = useRef<WorkbenchLeaveGuard | null>(null);
  const [assemblyView, setAssemblyView] = useState<"files" | "bom">("files");
  const [assemblyTarget, setAssemblyTarget] = useState<HTMLElement | null>(null);
  const [assemblyDownloadTarget, setAssemblyDownloadTarget] = useState<HTMLDivElement | null>(null);
  const { drawerWidth: historyDrawerWidth, startDrawerResize: startHistoryDrawerResize } = useRememberedDrawerWidth({
    storageKey: "pdm-drawing-revision-history-drawer-width",
    defaultWidth: 460,
    minWidth: 360
  });
  const noteOf = (value: Record<string, unknown>) => {
    const impact = value.changeImpact as Record<string, unknown> | undefined;
    return typeof impact?.note === "string" ? impact.note : "";
  };
  const localDraft = usePdmLocalDraft({
    record: `drawing-note:${drawingId}:${workId}`,
    version: JSON.stringify([data?.workId, data?.rowVersion, noteOf(data?.payload ?? {})]),
    fields: { note: noteOf(payload) },
    labels: { note: "判定備註" },
    dirty: payloadDirty && noteOf(payload) !== noteOf(data?.payload ?? {}),
    enabled: false, // Drawing input stays in memory only. Keep the identity invalidation guard.
    apply(fields) {
      if (typeof fields.note !== "string") return;
      setPayload(current => ({ ...current, changeImpact: { ...(current.changeImpact as Record<string, unknown> ?? {}), note: fields.note || null } }));
      setPayloadDirty(true);
    },
    reset() { loadSequenceRef.current++; loadControllerRef.current?.abort(); setPayload({}); setPayloadDirty(false); setContractToken(""); setData(null); },
  });
  const [inspection,setInspection]=useState<{workId:string;rowVersion:number;basis:string;summary?:string[];bom?:string}|null>(null);
  const parts = useJointPartEditor(workId, contractToken, setError);
  const draftScopeCurrent = localDraft.isCurrent;
  async function updateAssemblyBinding(blocked: boolean, binding: string | null) {
    setAssemblyBlocked(blocked);
    if (!binding || !endpoint || !data || data.files?.some(file => file.id === binding)) return;
    const original = data;
    try {
      const response = await fetch(endpoint, {cache:"no-store"});
      if (!response.ok) throw new Error();
      const latest = await response.json() as ResponseShape;
      if (!draftScopeCurrent()) return;
      if (latest.data.workId !== original.workId || latest.data.rowVersion < original.rowVersion) return;
      if (JSON.stringify(latest.data.payload) !== JSON.stringify(original.payload)) {
        setError("圖號欄位已由另一筆操作修改，請核對後重新整理。");
        setReloadAvailable(true);
        return;
      }
      setData(current => current?.workId === original.workId && current.rowVersion === original.rowVersion
        ? {...current, rowVersion:latest.data.rowVersion, files:latest.data.files, interaction:latest.data.interaction}
        : current);
    } catch {setReloadAvailable(true);}
  }
  const loadSequenceRef = useRef(0);
  const loadControllerRef = useRef<AbortController | null>(null);
  const safeReturn = returnTo || "/numbering/drawings";
  const endpoint = initialData ? null : reviewRequestId
    ? `/api/pdm/review-requests/${encodeURIComponent(reviewRequestId)}`
    : workId ? `/api/pdm/drawing-revision-works/${encodeURIComponent(workId)}` : null;

  function transitionToStale() {
    setData((current) => current ? {
      ...current,
      readonly: true,
      interaction: reviewRequestId
        ? { mode: "review_stale_cleanup", basisState: "stale", canMutateContent: false, canSubmit: false, canCancel: false, canApprove: false, canReturn: true, reasonCode: "DRAWING_PRODUCTION_BASE_STALE" }
        : { mode: "owner_stale_cleanup", basisState: "stale", canMutateContent: false, canSubmit: false, canCancel: true, canApprove: false, canReturn: false, reasonCode: "DRAWING_PRODUCTION_BASE_STALE" }
    } : current);
    setReloadAvailable(false);
  }

  function handleMutationFailure(body: unknown, fallback: string) {
    if (apiCode(body) === "WORKBENCH_EDIT_LOCK_REQUIRED") editSession.lose();
    if (apiCode(body) === "DRAWING_PRODUCTION_BASE_STALE") transitionToStale();
    setError(nestedErrorMessage(body, fallback));
  }

  const load = useCallback(async (preserveDraftOnFailure = false) => {
    if (initialData) {
      setData(initialData); setPayload(initialData.payload ?? {}); setPayloadDirty(initialData.changeImpactReset === true); setContractToken(""); setLoadErrorCode(""); setLoading(false); setReloadAvailable(false); return true;
    }
    if (!endpoint) {
      setData(null); setPayload({}); setContractToken(""); setLoadErrorCode("");
      setLoading(false); setError("找不到圖號工作資料。"); setReloadAvailable(true); return false;
    }
    const sequence = ++loadSequenceRef.current;
    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;
    if (!preserveDraftOnFailure) setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
      const body = await response.json().catch(() => null);
      if (!draftScopeCurrent() || sequence !== loadSequenceRef.current) return false;
      if (!response.ok) {
        if (preserveDraftOnFailure && response.status >= 500) return false;
        const code = apiCode(body) ?? "";
        setData(null); setPayload({}); setContractToken(""); setLoadErrorCode(code);
        setLoading(false);
        setError(response.status === 403 ? "無權查看此圖號工作，請確認帳號與存取權限。"
          : code === "DRAWING_WORK_FILE_SNAPSHOT_INVALID"
          ? "圖面工作檔案資料讀取失敗，已暫停所有操作。請交由系統管理員修復後重新載入。"
          : nestedErrorMessage(body, "圖號工作資料目前無法載入。"));
        setReloadAvailable(response.status !== 403);
        return false;
      }
      const result = body as ResponseShape;
      if (result.data.entityType !== "drawing") {
        setData(null); setPayload({}); setContractToken(""); setLoadErrorCode("");
        setLoading(false); setError("審核對象不是圖號資料。"); setReloadAvailable(true); return false;
      }
      setData(result.data); setPayload(result.data.payload ?? {}); setPayloadDirty(result.data.changeImpactReset === true); setContractToken(result.meta.contractToken); setLoadErrorCode(""); setLoading(false); setReloadAvailable(false);
      return true;
    } catch (error) {
      if (controller.signal.aborted || sequence !== loadSequenceRef.current || preserveDraftOnFailure) return false;
      setData(null); setPayload({}); setContractToken(""); setLoadErrorCode("");
      setLoading(false); setError(error instanceof Error ? error.message : "圖號工作資料目前無法載入。"); setReloadAvailable(true);
      return false;
    }
  }, [endpoint, initialData, draftScopeCurrent]);
  useEffect(() => {
    setRecovery(null);
    void load();
    return () => loadControllerRef.current?.abort();
  }, [load]);
  useEffect(() => {
    if (embedded) return;
    const requested = new URLSearchParams(window.location.search).get("view");
    if (requested === "three-d" || requested === "two-d") {
      setWorkspaceView(requested);
      setVisualKind(requested);
    } else if (requested === "relations") setWorkspaceView("relations");
    else if (requested === "assembly") {setWorkspaceView("assembly");setAssemblyVisited(true);}
  }, [embedded]);
  useEffect(() => {
    if (workspaceView === "relations" && data && !data.relationMatrix && !relationView) setWorkspaceView(visualKind);
  }, [data, relationView, visualKind, workspaceView]);
  useEffect(() => {
    if (!evidenceLocationNotice) return;
    const timer = window.setTimeout(() => setEvidenceLocationNotice(null), 2_800);
    return () => window.clearTimeout(timer);
  }, [evidenceLocationNotice]);
  useEffect(() => {
    if (!saveNotice) return;
    const timer = window.setTimeout(() => setSaveNotice(""), 2_800);
    return () => window.clearTimeout(timer);
  }, [saveNotice]);

  function afterBom(destination: () => void) {
    if (bomLeave.current) bomLeave.current(destination);
    else destination();
  }
  function leave() {
    leaveFor(safeReturn);
  }
  function leaveFor(href: string) {
    if (busy) return;
    const leaveDrawing = () => navigation.request(() => { localDraft.clear(); router.push(href); });
    if (bomLeave.current) {
      bomLeave.current(() => {
        setAssemblyView("files");
        leaveDrawing();
      });
    } else {
      leaveDrawing();
    }
  }
  function selectAssembly(view: "files" | "bom") {
    if (view === assemblyView && workspaceView === "assembly") return;
    afterBom(() => { setAssemblyView(view); selectWorkspaceView("assembly"); });
  }
  function selectWorkspaceView(next: DrawingWorkspaceView) {
    if (next === workspaceView) return;
    if (workspaceView === "assembly" && next !== "assembly" && assemblyView === "bom") {
      afterBom(() => { setAssemblyView("files"); activateWorkspaceView(next); });
    } else activateWorkspaceView(next);
  }
  function activateWorkspaceView(next: DrawingWorkspaceView) {
    if (next === "relations" && uploadPending) {
      setError("請先儲存目前變更，再編輯料號關聯。");
      return;
    }
    setError("");
    setWorkspaceView(next);
    if (next === "assembly") setAssemblyVisited(true);
    if (next === "three-d" || next === "two-d") {
      setVisualKind(next);
      setSelectedEvidence(null);
      setShowEvidenceFocus(false);
      setEvidenceOriginKind(null);
    }
    if (!embedded) {
      const url = new URL(window.location.href);
      url.searchParams.set("view", next);
      window.history.replaceState(window.history.state, "", url);
    }
  }
  function headers(expectedRowVersion = data?.rowVersion ?? 0) {
    return { ...editSession.headers(), "content-type": "application/json", "if-match": `"${expectedRowVersion}"`, "idempotency-key": crypto.randomUUID(), "x-pdm-workbench-contract": contractToken };
  }
  async function persistPayload(expectedRowVersion: number, finishEditing=false) {
    if (localDraft.invalidated) return { ok: false, rowVersion: expectedRowVersion };
    if (!data?.workId || (!payloadDirty && !parts.dirty)) return { ok: true, rowVersion: expectedRowVersion };
    try {
      const response = await fetch(`/api/pdm/drawing-revision-works/${encodeURIComponent(data.workId)}`, {
        method: "PATCH",
        headers: headers(expectedRowVersion),
        body: JSON.stringify({...payload,...(parts.dirty ? {jointEdits:parts.commands()} : {}),...(finishEditing ? {finishEditing:true} : {})})
      });
      const body = await response.json().catch(() => null);
      if (!localDraft.isCurrent()) return { ok: false, rowVersion: expectedRowVersion };
      if (!response.ok) {
        handleMutationFailure(body, "工作內容儲存失敗，請重新整理後再試。");
        return { ok: false, rowVersion: expectedRowVersion };
      }
      const rowVersion = Number((body as { data?: { rowVersion?: number } } | null)?.data?.rowVersion ?? expectedRowVersion + 1);
      parts.clear();
      localDraft.clear();
      setData((current) => current ? { ...current, rowVersion, payload, changeImpactReset: false } : current);
      setPayloadDirty(false);
      return { ok: true, rowVersion };
    } catch {
      setError("工作內容儲存失敗，請檢查網路後再試。");
      setReloadAvailable(true);
      return { ok: false, rowVersion: expectedRowVersion };
    }
  }
  async function saveDraft() {
    if (!data?.workId || busy || commandPending.current || (!payloadDirty && !parts.dirty) || recognitionDirty
      || !canMutateContent) return false;
    commandPending.current = true;
    setBusy(true); setSaveNotice(""); setError("");
    try {
      const saved = await persistPayload(data.rowVersion,true);
      if (saved.ok) {
        setSaveNotice("已儲存");
        // Read back normalization (for example the derived FFF outcome) without
        // remounting the editor or resetting its scroll/preview state.
        try {
          const response = await fetch(`/api/pdm/drawing-revision-works/${encodeURIComponent(data.workId)}`, {
            cache: "no-store", signal: AbortSignal.timeout(10_000)
          });
          const latest = await response.json() as ResponseShape;
          if (!localDraft.isCurrent()) return false;
          if (!response.ok || latest.data.workId !== data.workId || latest.data.rowVersion !== saved.rowVersion) throw new Error();
          setData(latest.data); setPayload(latest.data.payload); setContractToken(latest.meta.contractToken);
        } catch {
          await editSession.release();
          setError("工作內容已儲存，但無法確認最新資料；請重新載入後繼續。");
          setReloadAvailable(true);
          return false;
        }
      }
      return saved.ok;
    } finally {
      commandPending.current = false;
      setBusy(false);
    }
  }
  async function ownerCommand(kind: "submit" | "cancel"): Promise<string | null> {
    if (!localDraft.isCurrent()) return "身分已變更，請重新開啟工作資料。";
    const interactionState = data?.interaction;
    if (!data?.workId || busy || parts.pending || commandPending.current || kind === "submit" && (!canMutateContent || recognitionDirty || interactionState && !interactionState.canSubmit) || kind === "cancel" && (editableWork && !editSession.canEdit || interactionState && !interactionState.canCancel)) return "目前無法執行此操作。";
    commandPending.current = true;
    const base = `/api/pdm/drawing-revision-works/${encodeURIComponent(data.workId)}`;
    setBusy(true); setTerminalTransition(true); setError(""); setReloadAvailable(false);
    // Give React one frame to unmount preview and recognition consumers before
    // the terminal command can delete their work-scoped authorization.
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    try {
      let rowVersion = data.rowVersion;
      if (kind === "submit") {
        const saved = await persistPayload(rowVersion);
        if (!saved.ok) { setTerminalTransition(false); setBusy(false); commandPending.current = false; return "工作內容尚未儲存，未送審。"; }
        rowVersion = saved.rowVersion;
      }
      let basis: string | undefined;
      if (kind === "submit" && isFormal) {
        const inspection = await fetch(`${base}/submit?batch=check`, {method:"POST", headers:{"x-pdm-inspect":"editor","content-type":"application/json"},body:"{}"});
        const result = await inspection.json();
        const check = result.data;
        if (!inspection.ok || !check?.basis || !localDraft.isCurrent() ||
            (checked && checked.rowVersion===rowVersion && checked.basis!==check.basis)) {
          setTerminalTransition(false); setBusy(false); commandPending.current = false;
          setError(!inspection.ok || !check?.basis ? nestedErrorMessage(result,"請重新確認送審範圍") : "送審內容已變更，請重新載入核對。");
          setReloadAvailable(true);
          return null;
        }
        basis = check.basis;
      }
      const response = await fetch(`${base}/${kind}`, { method: "POST", headers: { ...headers(rowVersion),
        ...(basis ? {"x-drawing-check":basis} : {}),
        ...(kind === "cancel" && !editableWork ? { "x-pdm-cancel-source": "saved-work" } : {}) }, body: "{}" });
      const body = await response.json().catch(() => null);
      if (!localDraft.isCurrent()) return "身分已變更，請重新開啟工作資料。";
      if (!response.ok) { setTerminalTransition(false); setBusy(false); commandPending.current = false; handleMutationFailure(body, "操作未完成，請重新整理後再試。"); return nestedErrorMessage(body, "操作未完成，請重新整理後再試。"); }
      // Keep the workspace inert until navigation commits. Re-enabling it for
      // one render after a terminal command can restart recognition or reload a
      // reviewer-only preview whose authorization was just consumed.
      router.push(safeReturn);
      return null;
    } catch {
      commandPending.current = false;
      setTerminalTransition(false); setBusy(false); setError("操作未完成，請檢查網路後再試。"); setReloadAvailable(true);
      return "操作未完成，請檢查網路後再試。";
    }
  }
  async function refreshUploadWorkspace() {
    if (!endpoint || !data?.workId) throw new Error("找不到上傳工作。");
    const response = await fetch(endpoint, { cache: "no-store" });
    const latest = await response.json() as ResponseShape;
    if (!localDraft.isCurrent()) throw new Error("身分已變更，請重新開啟工作資料。");
    if (!response.ok || latest.data?.workId !== data.workId) throw new Error("無法確認最新工作資料，請重新載入。");
    if (latest.data.rowVersion < data.rowVersion || JSON.stringify(latest.data.payload) !== JSON.stringify(data.payload)) {
      throw new Error("工作稿已變更，請重新載入核對。");
    }
    setData(latest.data);
    setContractToken(latest.meta.contractToken);
  }
  async function beginUnifiedUpload(attachment = false): Promise<void | false> {
    if (busy || recognitionRunning || commandPending.current || !data?.workId || !canMutateContent) throw new Error("目前無法上傳。");
    if (!attachment && recognitionDirty && !window.confirm("工程來源改變時，尚未確認的辨識修改會捨棄。要繼續上傳嗎？")) return false;
    commandPending.current = true; setBusy(true); setError(""); setReloadAvailable(false); setSaveNotice("");
    try {
      await refreshUploadWorkspace();
    } catch (reason) { commandPending.current = false; setBusy(false); throw reason; }
  }
  async function completeUnifiedUpload() {
    try { await refreshUploadWorkspace(); }
    catch { setError("已完成的上傳已保留，但畫面無法更新，請重新載入。"); setReloadAvailable(true); }
    finally { commandPending.current = false; setBusy(false); }
  }
  const [generation, setGeneration] = useState<{ binding: string; href: string; jobId?: string;
    derivative?: string; message: string; pending: boolean }>();
  const generationLock = useRef(false);
  async function regenerate(file: FileRow, href: string) {
    if (!data?.workId || !file.source_file_asset_id || generationLock.current) return;
    generationLock.current = true;
    const base = { binding: file.id, href };
    let jobId: string | undefined;
    setGeneration({ ...base, pending: true, message: "正在排程" });
    try {
      const form = new FormData();
      form.set("action", "regenerate-model-preview");
      form.set("binding", file.id);
      form.set("asset", file.source_file_asset_id);
      const h = new Headers(headers(data.rowVersion));
      h.delete("content-type");
      const response = await fetch(`/api/pdm/drawing-revision-works/${encodeURIComponent(data.workId)}/files`,
        { method: "POST", headers: h, body: form, signal: AbortSignal.timeout(30000) });
      const body = await response.json();
      jobId = body.data?.jobId;
      if (!response.ok || !jobId) {
        setGeneration({ ...base, pending: false, message: nestedErrorMessage(body, "無法確認排程結果") });
        return;
      }
      setGeneration({ ...base, jobId, pending: true, message: "已排程，等待解析機領件" });
    } catch {
      setGeneration({ ...base, pending: false, message: "排程結果未確認，請稍後重新讀取" });
    } finally { generationLock.current = false; }
  }
  const activeJob = generation?.pending ? generation.jobId : undefined;
  const progressHref = generation?.href;
  useEffect(() => {
    if (!activeJob || !progressHref) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.now() + 180000;
    function show(message: string, pending = false, derivative?: string) {
      if (!controller.signal.aborted) setGeneration(g => g && g.jobId === activeJob ? { ...g, pending, message, derivative } : g);
    }
    async function poll() {
      try {
        const response = await fetch(progressHref + "&preview=1", {
          headers: { "x-pdm-preview-job": String(activeJob) }, cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (!response.ok) throw new Error();
        const job = await response.json();
        if (job.status === "succeeded" && job.derivative_id) return show("新預覽已產生", false, job.derivative_id);
        if (!["queued", "running"].includes(job.status)) return show("未產生新預覽");
        show(job.status === "running" ? "解析機已領件，正在轉檔" : "已排程，等待解析機領件", true);
      } catch {
        if (controller.signal.aborted) return;
        show("正在確認轉檔進度", true);
      }
      if (Date.now() >= deadline) return show("尚未確認結果，請稍後重新讀取");
      if (!controller.signal.aborted) timer = setTimeout(poll, 4000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [activeJob, progressHref]);

  async function removeFile(file: FileRow) {
    if (!data?.workId || busy || recognitionRunning || !canMutateContent) return;
    if (!Boolean(file.current_revision_upload)) return;
    const fileName = file.display_name || file.file_name || "這個檔案";
    const warning = recognitionDirty && isEngineeringSourceRole(file.role)
      ? "尚未確認的辨識修改會捨棄。" : "";
    if (!window.confirm(file.role === "other" ? `確定移除附件「${fileName}」？` : `確定移除「${fileName}」？${warning}移除後需重新上傳才能送審。`)) return;
    setBusy(true); setError(""); setReloadAvailable(false);
    try {
      const response = await fetch(`/api/pdm/drawing-revision-works/${encodeURIComponent(data.workId)}/files/${encodeURIComponent(file.id)}`, { method: "DELETE", headers: headers(data.rowVersion) });
      const body = await response.json().catch(() => null);
      if (!response.ok) { handleMutationFailure(body, "檔案移除失敗，請重新整理後再試。"); return; }
      await refreshUploadWorkspace();
    } catch {
      setError("請重新載入核對移除結果，未存輸入已保留。");
      setReloadAvailable(true);
    } finally {
      setBusy(false);
    }
  }
  async function decide(decision: "approve" | "return_for_correction") {
    const interactionState = data?.interaction;
    if (!reviewRequestId || busy || decision === "approve" && interactionState && !interactionState.canApprove || decision === "return_for_correction" && interactionState && !interactionState.canReturn) return;
    setBusy(true); setTerminalTransition(true); setError(""); setReloadAvailable(false);
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    try {
      const response = await fetch(`/api/pdm/review-requests/${encodeURIComponent(reviewRequestId)}/decisions`, { method: "POST", headers: headers(), body: JSON.stringify({ decision }) });
      const body = await response.json().catch(() => null);
      if (!response.ok) { setTerminalTransition(false); setBusy(false); handleMutationFailure(body, "審核決策未完成。"); return; }
      notifyPdmApprovalInboxChanged();
    router.push(safeReturn || "/approvals");
    } catch {
      setTerminalTransition(false); setBusy(false); setError("審核決策未完成，請檢查網路後再試。"); setReloadAvailable(true);
    }
  }

  function locateRecognitionEvidence(evidence: DrawingRecognitionEvidence) {
    const region = evidenceRegion(evidence.geometry);
    if (!evidence.locatable || !region || !isPdfEvidence(evidence) || !evidence.sessionId || !evidence.sourceId) {
      // Keep the rendered PDF mounted; evidence without page coordinates only
      // clears the positioning overlay and must not switch preview renderers.
      setShowEvidenceFocus(false);
      setEvidenceLocationNotice(!evidence.sourceId ? "此欄位沒有可定位的來源。" : isPdfEvidence(evidence)
        ? `來源：${evidence.fileName ?? "PDF"}${evidence.pageNumber ? ` 第 ${evidence.pageNumber} 頁` : ""}，但沒有可用的定位座標。`
        : `來源：${evidence.fileName ?? "CAD 檔案屬性"}，這是檔案屬性證據，沒有圖面座標。`);
      return;
    }
    afterBom(() => {
      if (workspaceView === "assembly") setAssemblyView("files");
      if (!selectedEvidence) setEvidenceOriginKind(visualKind);
      setEvidenceLocationNotice(null);
      setSelectedEvidence(evidence);
      setShowEvidenceFocus(true);
      setVisualKind("two-d");
      setWorkspaceView("two-d");
    });
  }

  function selectVisualKind(kind: DrawingDetailPreviewKind) {
    if (selectedEvidence) {
      setSelectedEvidence(null);
      setShowEvidenceFocus(false);
      setEvidenceOriginKind(null);
    }
    setEvidenceLocationNotice(null);
    selectWorkspaceView(kind);
  }
  function updateChangeImpact(patch: Record<string, unknown>) {
    setSaveNotice("");
    setPayloadDirty(true);
    setPayload((current) => ({
      ...current,
      changeImpact: { ...((current.changeImpact && typeof current.changeImpact === "object" ? current.changeImpact : {}) as Record<string, unknown>), ...patch }
    }));
  }
  function updateFffState(key: "formState" | "fitState" | "functionState", value: ChangeImpactState) {
    setSaveNotice("");
    setPayloadDirty(true);
    setPayload((current) => {
      const impact = current.changeImpact && typeof current.changeImpact === "object" ? current.changeImpact as Record<string, unknown> : {};
      const next = { ...impact, [key]: value };
      const nextStates = [text(next.formState), text(next.fitState), text(next.functionState)];
      if (!nextStates.includes("confirmed_impact")) next.replacement = null;
      if (nextStates.every((state) => state === "no_impact")) next.reasonCategory = null;
      return { ...current, changeImpact: next };
    });
  }
  function updateReplacement(patch: Record<string, unknown>) {
    const current = payload.changeImpact && typeof payload.changeImpact === "object" ? payload.changeImpact as Record<string, unknown> : {};
    const currentReplacement = current.replacement && typeof current.replacement === "object" ? current.replacement as Record<string, unknown> : {};
    updateChangeImpact({ replacement: { sourcePartNumberId: text(currentReplacement.sourcePartNumberId) || "", ...currentReplacement, ...patch } });
  }

  const files = useMemo(() => data?.files ?? [], [data?.files]);
  const currentFiles = useMemo(() => files.filter((file) => Boolean(file.current_revision_upload)), [files]);
  const historyFiles = useMemo(() => files.filter((file) => !Boolean(file.current_revision_upload)), [files]);
  function fileDownloadHref(file: FileRow) {
    const readContextId = fileReadContext === "review_package" ? data?.entityId : data?.workId;
    return file.source_file_asset_id && readContextId
      ? pdmFileReadHref({ fileAssetId: file.source_file_asset_id, context: fileReadContext, contextId: readContextId, bindingId: file.id, reviewRequestId })
      : null;
  }
  const pdfContextKey = JSON.stringify([fileReadContext, data?.entityId, data?.workId, data?.revisionId, reviewRequestId]);
  const selectedPdfBindingId = pdfSelection?.contextKey === pdfContextKey ? pdfSelection.bindingId : undefined;
  const twoDSelection = useMemo(() => selectWorkspacePreviewSource(currentFiles, "two-d", selectedPdfBindingId), [currentFiles, selectedPdfBindingId]);
  const nativeTwoDFile = useMemo(() => currentFiles.find((file) => file.role === "drawing_2d" && Boolean(file.is_primary)) ?? null, [currentFiles]);
  const uploadInputId = data?.workId && !recognitionRunning ? `drawing-workspace-upload-${data.workId}` : undefined;
  const hasCurrent2d = currentFiles.some((file) => file.role === "drawing_2d" && Boolean(file.is_primary));
  const hasCurrent3d = currentFiles.some((file) => file.role === "cad_3d" && Boolean(file.is_primary));
  const filesReady = hasCurrent2d && hasCurrent3d;
  const previewCards = useMemo(() => {
    const focusRegion = showEvidenceFocus && selectedEvidence?.locatable ? evidenceRegion(selectedEvidence.geometry) : null;
    const evidenceSessionId = selectedEvidence?.sessionId;
    const evidenceSourceId = selectedEvidence?.sourceId;
    return (["three-d", "two-d"] as const).map((kind): DrawingDetailPreviewCard => {
      if (kind === "two-d" && selectedEvidence && evidenceSessionId && evidenceSourceId) {
        const pageNumber = selectedEvidence.pageNumber ?? 1;
        return {
          kind,
          title: "2D 圖面",
          fileName: selectedEvidence.fileName,
          state: "ready",
          stateTitle: "辨識證據已定位",
          stateText: "顯示辨識來源的精確頁面位置。",
          media: {
            href: `/api/numbering/recognition-sessions/${encodeURIComponent(evidenceSessionId)}/sources/${encodeURIComponent(evidenceSourceId)}/content`,
            mode: "document",
            title: `2D 圖面 · 第 ${pageNumber} 頁`,
            alt: selectedEvidence.fileName ?? "辨識來源圖面",
            pageNumber,
            focusRegion: focusRegion ?? undefined,
            renderPdfPage: true,
            openInNewTab: true
          },
          overlay: evidenceLocationNotice ? <div className="dev079-evidence-flash" role="status" aria-live="polite"><FileText size={15} aria-hidden="true" />{evidenceLocationNotice}</div> : undefined
        };
      }
      const file = kind === "two-d" ? twoDSelection.file : selectWorkspacePreviewSource(currentFiles, kind).file;
      if (kind === "two-d" && twoDSelection.requiresChoice && !file) return { kind, title: "2D 圖面", fileName: null, state: "missing", stateTitle: "選擇 PDF 圖面", stateText: "本版次有多份 PDF。" };
      const readContextId = fileReadContext === "review_package" ? data?.entityId : data?.workId;
      if (!file || !readContextId || !file.source_file_asset_id) return kind === "three-d"
        ? { kind, title: "3D 模型", fileName: null, state: "missing", stateTitle: "尚未上傳本版 3D 模型", stateText: "請上傳本版 .SLDPRT 或 .SLDASM；歷史版本僅供參考與下載。" }
        : { kind, title: "2D 圖面", fileName: null, state: "missing", stateTitle: "尚未上傳本版 2D 圖面", stateText: "請上傳本版 PDF 或 .SLDDRW；歷史版本不會自動當成本版預覽。" };
      const href = pdmFileReadHref({
        fileAssetId: file.source_file_asset_id,
        context: fileReadContext,
        contextId: readContextId,
        bindingId: file.id,
        reviewRequestId
      });
      const nativeFallbackHref = kind === "two-d" && isWorkspacePdf(file) && nativeTwoDFile?.source_file_asset_id && readContextId
        ? pdmFileReadHref({ fileAssetId: nativeTwoDFile.source_file_asset_id, context: fileReadContext, contextId: readContextId, bindingId: nativeTwoDFile.id, reviewRequestId })
        : null;
      const simplePreview = kind === "two-d" && !isWorkspacePdf(file);
      return {
        kind,
        title: kind === "three-d" ? "3D 模型" : "2D 圖面",
        fileName: file.display_name || file.file_name || null,
        state: "ready",
        stateTitle: "預覽已就緒",
        stateText: "顯示本次工作資料鎖定的檔案。",
        media: {
          href: `${href}&preview=1` + (generation?.binding === file.id && generation?.href === href && generation?.derivative
            ? "&previewDerivative=" + encodeURIComponent(generation.derivative) : ""),
          mode: kind === "three-d" ? "image" : "document",
          title: file.display_name || file.file_name || "圖面檔案",
          alt: file.display_name || file.file_name || "圖面檔案",
          fullPdf: kind === "two-d" && isWorkspacePdf(file),
          contentHash: file.content_hash,
          openInNewTab: true,
          ...(nativeFallbackHref ? {
            fallback: { href: `${nativeFallbackHref}&preview=1`, mode: "document" as const, title: nativeTwoDFile?.display_name || nativeTwoDFile?.file_name || "本版簡易預覽", alt: "本版簡易預覽" },
            fallbackNotice: "PDF 無法讀取，已改用本版簡易預覽。若要查看尺寸、圖框或完整圖面，請重新上傳 PDF。"
          } : {})
        },
        overlay: evidenceLocationNotice
          ? <div className="dev079-evidence-flash" role="status" aria-live="polite"><FileText size={15} aria-hidden="true" />{evidenceLocationNotice}</div>
          : simplePreview ? <div className="dev130-simple-preview" role="note"><strong>簡易預覽</strong><span>目前顯示簡易預覽。若要查看尺寸、圖框或完整圖面，請上傳 PDF。</span>{canMutateContent && uploadInputId ? <button type="button" className="secondary-button" onClick={() => document.getElementById(uploadInputId)?.click()}>上傳 PDF</button> : null}</div> : undefined
      };
    });
  }, [generation, canMutateContent, currentFiles, data, evidenceLocationNotice, fileReadContext, nativeTwoDFile, reviewRequestId, selectedEvidence, showEvidenceFocus, twoDSelection, uploadInputId]);
  const sourceAssetIds = useMemo(() => workspaceCurrentSourceAssetIds(currentFiles), [currentFiles]);
  const title = data?.identity?.code || drawingId || "圖號工作資料";
  const matrix = data?.relationMatrix ?? emptyRelationMatrix;
  const editableRelations = Boolean(data?.workId && canMutateContent && !reviewRequestId && !snapshotMode && !matrix.issue);
  const relationEditor = useCanonicalRelationMatrixEditor({ matrix, contractToken, editHeaders: editSession.headers,
    mode: editableRelations ? "manage" : "readonly", activationMode: "immediate", onDirtyChange: setRelationDirty,
    onReloadRequested: async (): Promise<boolean> => {
      if (!(await load(true))) return false;
      partSelection.reset();
      return true;
    },
    onSaved: (updated, selection): void => {
      const marker = selection && { partId: selection.partId };
      setData(current => current && current.workId === data?.workId ? { ...current, relationMatrix: updated,
        ...(selection && { rowVersion: selection.rowVersion + 1, payload: { ...current.payload, recognitionPartSelection: marker } }) } : current);
      if (marker) setPayload(current => ({ ...current, recognitionPartSelection: marker }));
      partSelection.committed();
      if (!initialData && !recognitionDirty && !payloadDirty && !parts.dirty) void load();
    }
  });
  const saved = data?.payload.recognitionPartSelection;
  const savedPartSelection = saved && typeof saved === "object" && "partId" in saved &&
    (saved.partId === null || typeof saved.partId === "string") ? { partId: saved.partId } : null;
  const partSelection = useDrawingPartSelection(JSON.stringify([data?.workId, matrix.rootId]), matrix,
    title, relationEditor.cells, relationEditor.setCells, relationEditor.editReady && !busy && relationEditor.saveState === "idle", savedPartSelection);
  const pendingRelations = Boolean(relationDirty || partSelection.pending);
  function finishRecovery(latest: ResponseShape, fields: Record<string, unknown>) {
    const server = latest.data;
    const impact = server.payload.changeImpact as Record<string, unknown> | undefined;
    const dirty = JSON.stringify(editableImpact(server.payload)) !== JSON.stringify(fields);
    const next = dirty ? { ...server.payload, changeImpact: { ...impact,
      ...(fields.decision as Record<string, unknown>), note: fields.note } } : server.payload;
    // Pending matrix edits retain their own base and conditional-write etag.
    const keepMatrix = relationEditor.changes.length > 0 || partSelection.pending;
    setData(keepMatrix ? { ...server, relationMatrix: data?.relationMatrix } : server);
    setPayload(next);
    setPayloadDirty(dirty || server.changeImpactReset === true);
    setContractToken(latest.meta.contractToken);
    setRecovery(null);
    setError("");
    setReloadAvailable(false);
  }

  async function resumeDrawing() {
    if (!data || !endpoint || checkingRecovery || commandPending.current) return;
    const sequence = loadSequenceRef.current;
    setCheckingRecovery(true);
    try {
      if (!await editSession.acquire() || !draftScopeCurrent() || sequence !== loadSequenceRef.current) return;
      const proof = editSession.headers();
      const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      const latest = await response.json() as ResponseShape;
      if (!draftScopeCurrent() || sequence !== loadSequenceRef.current ||
        JSON.stringify(proof) !== JSON.stringify(editSession.headers())) return;
      if (!response.ok || !latest.meta?.contractToken || latest.data?.workId !== data.workId ||
        latest.data.entityId !== data.entityId || latest.data.revisionId !== data.revisionId ||
        latest.data.rowVersion < data.rowVersion) throw new Error();
      if (!(latest.data.interaction?.canMutateContent ?? !latest.data.readonly)) {
        // Retain local inputs for inspection while applying the server's actual read-only state.
        setData(previous => previous && { ...previous, readonly: true, interaction: latest.data.interaction });
        setRecovery(null);
        setError("此圖號工作已轉為唯讀，原輸入仍可檢視。");
        return;
      }
      const {merged, conflicts} = mergeWorkbenchFields(editableImpact(data.payload),
        editableImpact(latest.data.payload), editableImpact(payload));
      if (conflicts.length) setRecovery({ latest, fields: merged, conflicts });
      else finishRecovery(latest, merged);
    } catch {
      if (draftScopeCurrent() && sequence === loadSequenceRef.current)
        editSession.lose("無法確認最新圖號內容，輸入已保留。請重試。");
    } finally { setCheckingRecovery(false); }
  }

  function resolveRecovery(key: string, value: unknown) {
    if (!recovery || !editSession.canEdit || checkingRecovery) return;
    const fields = { ...recovery.fields, [key]: value };
    const conflicts = recovery.conflicts.filter(item => item.key !== key);
    if (conflicts.length) setRecovery({ ...recovery, fields, conflicts });
    else finishRecovery(recovery.latest, fields);
  }
  const navigation = useWorkbenchReturn({
    dirty: payloadDirty || parts.dirty || recognitionDirty || recognitionRunning || pendingRelations || uploadPending,
    save: pendingRelations ? async () => { setError("請先完成關聯，再儲存並返回。"); return false; } : saveWorkspace, release: editSession.release, leave: () => router.push(safeReturn)
  });
  const selectPart = (id: string) => partSelection.select(id);
  async function saveWorkspace(): Promise<boolean> {
    if (!data || !canMutateContent || busy || parts.pending || commandPending.current) return false;
    if (uploadPending || recognitionDirty && !pendingRelations) {
      setError(uploadPending ? "請等候檔案上傳完成。" : "請先確認智慧辨識欄位的儲存及帶入範圍。");
      return false;
    }
    if (relationEditor.recoveryActionLabel) { await relationEditor.handleRecovery(); return false; }
    if (!pendingRelations) {
      if ((payloadDirty || parts.dirty) && !await saveDraft()) return false;
      if (await editSession.release()) { parts.clear(); return true; }
      editSession.lose("無法確認編輯權已歸還，請重新查詢。");
      return false;
    }
    if (partSelection.issue) return false;
    commandPending.current = true;
    setBusy(true);
    try {
      const drawing = matrix.drawings.find(item => item.number === title);
      const confirmed = await relationEditor.save(drawing && data.workId ? { workId: data.workId, rowVersion: data.rowVersion,
        drawingNumberId: drawing.id, partId: partSelection.id } : undefined);
      return confirmed && !recognitionDirty && !payloadDirty && !parts.dirty;
    } finally {
      commandPending.current = false;
      setBusy(false);
    }
  }
  const revisionLabel = text(data?.revision ?? payload.revision);
  const snapshotReadiness = payload.dev130FileReadinessSnapshot && typeof payload.dev130FileReadinessSnapshot === "object"
    ? payload.dev130FileReadinessSnapshot as unknown as DrawingRevisionFileReadiness : null;
  const fileReadiness = data?.fileReadiness ?? snapshotReadiness;
  const targetKind = data?.targetKind ?? fileReadiness?.targetKind ?? "research";
  const isFormal = targetKind === "formal";
  const formalFilesReady = !isFormal || fileReadiness?.ready === true;
  const frozenRecognition = payload.dev130RecognitionSnapshot;
  const frozenSessionId = frozenRecognition && typeof frozenRecognition === "object" && "sessionId" in frozenRecognition
    ? text(frozenRecognition.sessionId) : "";
  const inspectId = isFormal && data?.interaction?.canSubmit && editSession.canEdit ? data.workId : null;
  const inspectVersion=data?.rowVersion;
  useEffect(()=>{
    if(!inspectId || !inspectVersion) return;
    const abort=new AbortController();
    void fetch("/api/pdm/drawing-revision-works/"+encodeURIComponent(inspectId)+"/submit?batch=check",
      {method:"POST",headers:{"x-pdm-inspect":"editor","content-type":"application/json"},body:"{}",signal:abort.signal})
      .then(async response=>{
        if(!response.ok) return;
        const {data:check}=await response.json();
        if(!abort.signal.aborted && check?.basis && check.rowVersion===inspectVersion)
          setInspection({...check,workId:inspectId});
      }).catch(()=>{ /* Submit repeats the permission and version check. */ });
    return ()=>abort.abort();
  },[inspectId,inspectVersion]);
  const checked=inspection && inspection.workId===inspectId && inspection.rowVersion===inspectVersion ? inspection : null;
  const changeImpactRequired = Boolean(data?.changeImpactRequired);
  const changeImpact = payload.changeImpact && typeof payload.changeImpact === "object" ? payload.changeImpact as Record<string, unknown> : {};
  const formState = text(changeImpact.formState) as ChangeImpactState | "";
  const fitState = text(changeImpact.fitState) as ChangeImpactState | "";
  const functionState = text(changeImpact.functionState) as ChangeImpactState | "";
  const fffStates = [formState, fitState, functionState];
  const fffStatesComplete = fffStates.every((state) => state === "no_impact" || state === "suspected_impact" || state === "confirmed_impact");
  const confirmedImpact = [formState, fitState, functionState].includes("confirmed_impact");
  const reasonRequired = fffStates.includes("suspected_impact") || confirmedImpact;
  const pairs = (payload.replacementPairs ?? []) as {sourcePartNumberId:string;number:string;sourceFields:JointRow["formal"]}[];
  const selection = (data?.jointRows ?? []).filter(row=>parts.commands().find(c=>c.partId===row.partId)?.replace ??
    pairs.some(p=>p.sourcePartNumberId===row.partId));
  const summary=(!parts.dirty && checked?.summary) || parts.summary(data?.jointRows ?? [],((payload.jointParts ?? []) as {partId:string}[]).map(ref=>ref.partId));
  const planned = selection.filter(r=>!pairs.some(p=>p.sourcePartNumberId===r.partId));
  const replacement = changeImpact.replacement && typeof changeImpact.replacement === "object" ? changeImpact.replacement as Record<string, unknown> : null;
  const fffReady = !changeImpactRequired || fffStatesComplete
    && (!reasonRequired || Boolean(text(changeImpact.reasonCategory)))
    && (!confirmedImpact || (isFormal ? selection.length>0 : Boolean(text(replacement?.sourcePartNumberId)) && Boolean(text(replacement?.reservedPartNumber))));
  function submitFromWorkspace() {
    const hasManufacturingPart = data?.relationMatrix?.cells.some(cell =>
      cell.drawingNumber === data.identity?.code && cell.relationType === "manufacturing_basis");
    let target: "relations" | "two-d" = "two-d";
    let section = "dev079-files-section";
    let message: string;
    if (pendingRelations) {
      target = "relations"; section = "dev079-relation-context-heading"; message = "請先儲存圖料關聯。";
    } else if (recognitionDirty) {
      section = "dev079-recognition-heading"; message = "請先儲存智慧辨識欄位。";
    } else if (!filesReady || !formalFilesReady || assemblyBlocked) {
      message = !filesReady ? "請補齊本版 2D 與 3D 主檔。" : !formalFilesReady ? "請確認正式版 PDF 與 DWG。" : "請先完成組立檔案設定。";
    } else if (!fffReady) {
      section = "dev079-impact-heading"; message = "請完成本版的 FFF 判定。";
    } else if (isFormal && !hasManufacturingPart) {
      target = "relations"; section = "dev079-relation-context-heading"; message = "請加入至少一個以本圖製造的料號。";
    } else {
      void ownerCommand("submit");
      return;
    }
    // Keep draft controls mounted when the issue is on the current visual tab.
    if (target === "relations" || workspaceView === "relations") setWorkspaceView(target);
    setError(message);
    requestAnimationFrame(() => {
      const heading = workspaceElement.current?.querySelector<HTMLElement>(`#${section}`);
      if (!heading) return;
      heading.tabIndex = -1;
      heading.focus();
    });
  }
  const returnLabel = reviewRequestId ? "返回審核清單" : "返回圖號清單";
  if (terminalTransition) return <div className={`dev079-workspace-loading${embedded ? "" : " is-fullscreen"}`} role="status"><LoaderCircle className="spin" size={20} />正在完成操作...</div>;
  if (localDraft.invalidated) return <div role="alert">身分或權限已變更，請重新開啟工作資料。</div>;
  if (loading) return <div className={`dev079-workspace-loading${embedded ? "" : " is-fullscreen"}`} role="status"><LoaderCircle className="spin" size={20} />正在載入圖號工作區...</div>;
  if (!data) return <div className={`dev079-workspace-state${embedded ? "" : " is-fullscreen"}`} data-dev100-load-failed={loadErrorCode || "unknown"}><h1>圖號工作區</h1><p role="alert">{error || "找不到這筆圖號工作。"}</p><div className="dev100-load-failure-actions"><button className="secondary-button" type="button" onClick={leave}><ArrowLeft size={15} aria-hidden="true" />{returnLabel}</button>{reloadAvailable && <button className="secondary-button" type="button" onClick={() => void load()}>重新載入資料</button>}</div></div>;

  const canCancel = !snapshotMode && (!editableWork || editSession.canEdit) && (data.interaction?.canCancel ?? (!data.readonly && !reviewRequestId));
  const canSubmit = canMutateContent && !snapshotMode && (data.interaction?.canSubmit ?? (!data.readonly && !reviewRequestId));
  const canApprove = data.interaction?.canApprove ?? (Boolean(reviewRequestId) && !data.readonly);
  const canReturn = data.interaction?.canReturn ?? Boolean(reviewRequestId);
  const stale = data.interaction?.basisState === "stale";
  const rootCode = parseNumberingIdentity(data.identity?.code ?? "").rootCode;
  const activeRelationDrawingId = data.relationMatrix?.drawings.find((item) => item.number === data.identity?.code)?.id;
  const assemblyFile = currentFiles.find(file => /\.sldasm$/i.test(file.file_name || file.display_name || ""));
  const assemblyBase = reviewRequestId ? (assemblyFile || data.assemblyPackage?.applicable ? `/api/pdm/review-requests/${encodeURIComponent(reviewRequestId)}/assembly-package` : null)
    : data.workId && !snapshotMode ? `/api/pdm/drawing-revision-works/${encodeURIComponent(data.workId)}/assembly-packages` : null;

  return <div ref={workspaceElement} className={`dev079-workspace${embedded ? " is-embedded" : contained ? " is-contained" : " is-fullscreen"}`} data-dev="DEV-087" data-workspace-kind={reviewRequestId ? "reviewer" : "drawing-revision-work"} data-workspace-view={workspaceView}>
    {localDraft.feedback}
    {error ? <div className="dev079-workspace-notice is-error" role="alert"><span>{error}</span>{reloadAvailable ? <button className="secondary-button" type="button" disabled={busy} onClick={() => void load()}>重新載入資料</button> : null}</div> : null}
    {editableWork && !editSession.canEdit && <div className="dev079-workspace-notice is-readonly" role="status">
      {editSession.error || (editSession.status?.editor ? editSession.status.editor.name + " 正在編輯" : editSession.phase === "checking" || editSession.phase === "acquiring" ? "正在確認編輯權…" : "目前為唯讀")}
      {(editSession.phase === "lost" || editSession.phase === "viewing") &&
        <button type="button" className="secondary-button" disabled={checkingRecovery} onClick={() => void resumeDrawing()}>{editSession.phase === "lost" ? "重新取得編輯權" : "編輯"}</button>}
    </div>}
    {editableWork && editSession.canEdit && recovery?.conflicts.map(conflict => <div key={conflict.key} className="dev079-workspace-notice" role="group" aria-label="核對圖號修改">
      <strong>{conflict.key === "note" ? "判定備註" : "三軸判定與替代料號"}已變更</strong>
      {(["current", "mine"] as const).map(choice => <button key={choice} type="button" className="secondary-button"
        onClick={() => resolveRecovery(conflict.key, conflict[choice])}>
        {choice === "current" ? "目前已儲存" : "我的輸入"} · {formatRecoveryValue(conflict[choice])}
      </button>)}
    </div>)}
    {!editableWork && !canMutateContent && !snapshotMode ? <div className="dev079-workspace-notice is-readonly" role="status">{stale ? "量產基準已更新，目前工作已凍結；此頁保留原預覽與證據，僅提供可恢復的清理動作。" : "目前為唯讀；欄位、檔案、預覽與智慧辨識位置和編輯者相同。"}</div> : null}
    <div className={`dev079-workspace-grid${embedded ? "" : " is-unified-detail"}`} data-bom-active={workspaceView === "assembly" && assemblyView === "bom" && !embedded && !snapshotMode || undefined}>
    {embedded ? null :
      <div className="dev079-workspace-mode-group">
        <button className="icon-button" type="button" onClick={leave} aria-label={returnLabel}><ArrowLeft size={18} /></button>
        <div className="dev079-workspace-preview-tabs" role="tablist" aria-label="工作模式">
          {previewCards.map((card) => <button key={card.kind} type="button" role="tab" aria-selected={workspaceView === card.kind} className={workspaceView === card.kind ? "is-active" : ""} onClick={() => selectVisualKind(card.kind)}><span>{card.title}</span></button>)}
          {data.relationMatrix || relationView ? <button type="button" role="tab" aria-selected={workspaceView === "relations"} className={workspaceView === "relations" ? "is-active" : ""} onClick={() => selectWorkspaceView("relations")}><span>圖料關聯</span></button> : null}
          {assemblyBase && <button type="button" role="tab" aria-selected={workspaceView === "assembly"}
            className={workspaceView === "assembly" ? "is-active" : ""} onClick={() => selectWorkspaceView("assembly")}>圖檔結構</button>}
        </div>
      </div>
    }
      {assemblyVisited && assemblyBase && <section ref={setAssemblyTarget} hidden={workspaceView !== "assembly"}
        className={bomStyles.inlineWorkspace} aria-label="組立圖關聯" />}
      {workspaceView === "assembly" ? null : workspaceView === "relations" && relationView ? <section className="dev079-workspace-relations" aria-label="圖料關聯矩陣">{relationView}</section> : workspaceView === "relations" && data.relationMatrix ? <section className="dev079-workspace-relations" aria-label="圖料關聯矩陣">
        <CanonicalRelationMatrixView
          externalSave
          matrix={data.relationMatrix}
          editor={{ ...relationEditor, cancel: () => { relationEditor.cancel(); partSelection.reset(); },
            handleChange: change => {
              relationEditor.handleChange(change);
              if (change.drawingNumberId !== activeRelationDrawingId) return;
              const part = matrix.parts.find(item => item.id === change.partNumberId);
              if (part && change.relationType) partSelection.reflectRow(part.id, part.number);
              else if (part?.id === partSelection.id) partSelection.reflectRow(null, "");
            } }}
          createAction={canMutateContent && !reviewRequestId && !snapshotMode && data.relationMatrix.rootId ? (data.workId && isManufacturingDrawingPurpose(parseNumberingIdentity(title).purposeCode) ? <DrawingEarlyPartAction
            key={data.workId} rootCode={data.relationMatrix.rootCode} drawingCode={title} workId={data.workId}
            disabled={busy || payloadDirty || pendingRelations || recognitionDirty || uploadPending}
            onAllocated={async number => { partSelection.reflectRow(null, number); await load(); setSaveNotice(`已領取 ${number} 並關聯至本圖。`); }}
          /> : <CanonicalNumberingCreateAction
            surface="drawing"
            goal="part"
            rootCode={data.relationMatrix.rootCode}
            returnTo={typeof window === "undefined" ? undefined : `${window.location.pathname}${window.location.search}`}
            className="secondary-button"
            onNavigate={leaveFor}
          />) : null}
          activeTarget={partSelection.id ? { entityType: "part", targetId: partSelection.id } :
            activeRelationDrawingId ? { entityType: "drawing", targetId: activeRelationDrawingId } : undefined}
          onOpenDrawing={leaveFor}
          onOpenPart={editableRelations ? undefined : leaveFor}
          onSelectPart={editableRelations ? selectPart : undefined}
          className="dev079-workspace-relation-matrix"
        />
      </section> : <section className="dev079-workspace-visual" aria-label="圖面主視覺">{visualKind === "two-d" && !selectedEvidence && twoDSelection.requiresChoice ? <label className="dev122-pdf-source-choice"><span>PDF 圖面</span><select aria-label="本版次 PDF 圖面" value={twoDSelection.file?.id ?? ""} onChange={(event) => setPdfSelection({ contextKey: pdfContextKey, bindingId: event.target.value })}><option value="">請選擇</option>{twoDSelection.pdfs.map((file) => <option key={file.id} value={file.id}>{file.display_name || file.file_name || file.id}</option>)}</select></label> : null}<div className="dev079-visual-panel"><DrawingDetailPreview cards={previewCards} title={null} showHeader={false} showTabs={embedded} showTabFileNames showCardHeader={false} showFileName={false} layout="tabs" activeKind={visualKind} onActiveKindChange={selectVisualKind} /></div></section>}
      <aside className="dev079-workspace-detail" aria-label="版次、檔案與智慧辨識">
        {!embedded && <header className="dev079-detail-heading">
          <div className="dev079-workspace-heading-copy dev079-drawing-workspace-heading-copy">
            <h1>{title}</h1>
            <span className={`canonical-layer ${isFormal ? "is-production" : "is-rd"}`}>{isFormal ? "正式版" : "研發版"} {data.revision ?? text(payload.revision)}</span>
            {data.identity?.name ? <span className="dev079-drawing-workspace-name" title={data.identity.name}><span>{data.identity.name}</span></span> : null}
          </div>
          {headerActions ? <div className="dev079-workspace-header-actions">{headerActions}</div> : null}
        </header>}
        <div className="dev079-unified-task-content" inert={busy}>
        <>
        <section id="dev079-files-section" className="dev079-unified-task-section dev079-workspace-editor dev079-workspace-file-editor" aria-label="本版檔案">
          {assemblyBase ? <EmbeddedWorkbenchLeave.Provider value={bomLeave}><DrawingAssemblyPackagePanel key={assemblyBase} base={assemblyBase} editHeaders={editSession.headers} frozen={Boolean(reviewRequestId)}
              editable={canMutateContent && !reviewRequestId} relationTarget={assemblyTarget} downloadTarget={assemblyDownloadTarget}
              renderFileDownload={archive => assemblyFile && <WorkspaceFileDownload
                fileName={assemblyFile.display_name || assemblyFile.file_name || "組立檔"}
                originalHref={fileDownloadHref(assemblyFile)} archive={archive} />}
              view={assemblyView} onViewChange={setAssemblyView} showViewSwitch={embedded || snapshotMode}
              uploadControl={context => <DrawingWorkspaceUpload base={assemblyBase} editHeaders={editSession.headers}
                code={data.identity?.code ?? title} compact={files.length > 0 || Boolean(context.downloadHref)} inputId={uploadInputId} disabled={busy || recognitionRunning || !context.ready}
                activePackageId={context.activePackageId} unfinished={context.unfinished} downloadHref={context.downloadHref} archiveName={context.archiveName}
                onBegin={beginUnifiedUpload} onComplete={completeUnifiedUpload} onUploadFile={uploadWorkFile}
                onPendingChange={setUploadPending} onPackageBusy={context.setBusy} />}
              onChange={(blocked,binding)=>void updateAssemblyBinding(blocked,binding)}/></EmbeddedWorkbenchLeave.Provider> : null}
          {!filesReady ? <div className="dev079-workspace-file-requirement" role="status">
            <FileText size={17} aria-hidden="true" />
            <div>
              <strong>送審前補齊本版主檔</strong>
              <span className="dev079-workspace-file-requirement-types">
                {!hasCurrent2d ? <span><b>2D</b>.SLDDRW</span> : null}
                {!hasCurrent3d ? <span><b>3D</b>.SLDPRT／.SLDASM</span> : null}
              </span>
            </div>
          </div> : null}
          {isFormal && fileReadiness ? <div className={`dev130-formal-readiness${fileReadiness.ready ? " is-ready" : ""}`} role="status" aria-label="正式版必要檔案狀態">
            {fileReadiness.ready ? <span><CheckCircle2 size={16} aria-hidden="true" />正式版必要檔案已齊備</span> : <><strong>正式版送出前需補齊</strong><div className="dev130-formal-readiness-slots">
              {([
                ["drawing_2d", "2D 原始檔"], ["cad_3d", "3D 原始檔"], ["pdf", "PDF"], ["dwg", "DWG"]
              ] as const).map(([key, label]) => <span key={key} className={fileReadiness.slots[key].present ? "is-present" : "is-missing"}>{fileReadiness.slots[key].present ? <CheckCircle2 size={14} aria-hidden="true" /> : <XCircle size={14} aria-hidden="true" />}{label}</span>)}
            </div></>}
            {fileReadiness.blockers.filter(blocker => !["DRAWING_2D_REQUIRED", "DRAWING_3D_REQUIRED", "FORMAL_PDF_REQUIRED", "FORMAL_DWG_REQUIRED"].includes(blocker.code)).map(blocker => <span key={blocker.code} className="dev130-formal-warning"><AlertTriangle size={14} aria-hidden="true" />{blocker.message}</span>)}
            {fileReadiness.warnings.map((warning) => <span key={warning.code} className="dev130-formal-warning"><AlertTriangle size={14} aria-hidden="true" />{warning.message}</span>)}
          </div> : null}
          {currentFiles.length > 0 ? <ul className="canonical-file-list dev079-workspace-file-list">{currentFiles.map((file) => {
            const fileName = file.display_name || file.file_name || "檔案";
            const downloadHref = fileDownloadHref(file);
            const isAssembly = file.id === assemblyFile?.id && Boolean(assemblyBase);
            return <li key={file.id}>
              <div className={isAssembly ? "dev079-assembly-file-row" : undefined}>
                <strong title={fileName}>{fileName}</strong>
                {file.role === "other" && <small>附件 · {file.description || "PDF"}</small>}
                {isAssembly && workspaceView !== "assembly" && <button type="button" className="secondary-button"
                  onClick={() => selectAssembly("files")}>組立圖關聯</button>}
              </div>
              <div className="dev079-workspace-file-actions">
                {canMutateContent && downloadHref && file.role === "cad_3d" && /^(sldprt|sldasm)$/i.test(
                  (file.file_ext || file.file_name?.split(".").pop() || "").replace(/^\./, "")) &&
                  <button type="button" className="secondary-button" disabled={busy || recognitionRunning || generation?.pending}
                    onClick={() => void regenerate(file, downloadHref)}>重新產生 3D 預覽</button>}
                {generation && generation.binding === file.id && generation.href === downloadHref &&
                  <small role="status" data-job={generation.jobId} data-derivative={generation.derivative}>{generation.message}</small>}
                {isAssembly ? <div ref={setAssemblyDownloadTarget} /> : <WorkspaceFileDownload fileName={fileName} originalHref={downloadHref} />}
                {canMutateContent && <button type="button" className="dev079-file-action dev079-file-remove" disabled={busy || recognitionRunning}
                  onClick={() => void removeFile(file)}>移除</button>}
              </div>
            </li>;
          })}</ul> : null}
          {historyFiles.length > 0 ? <button type="button" className="secondary-button dev079-history-drawer-trigger" onClick={() => setHistoryDrawerOpen(true)}><History size={15} aria-hidden="true" />歷史版本（{historyFiles.length}）</button> : null}
        </section>
        {checked?.bom && <p>同案用料 BOM　{checked.bom}</p>}
        {summary.length>0 && <section className="dev079-unified-task-section"><h2 className="dev079-unified-task-heading">本案料號變更</h2>
          <ul>{summary.map((line,i)=><li key={i}>{line}</li>)}</ul></section>}
        {parts.table(data.jointRows ?? [],canMutateContent && !busy,data.common ?? {})}
        {changeImpactRequired ? <section className="dev079-unified-task-section dev079-workspace-editor" aria-labelledby="dev079-impact-heading">
          <h2 id="dev079-impact-heading" className="dev079-unified-task-heading"><FileText size={16} aria-hidden="true" />進版料號影響評估／FFF</h2>
          {data.changeImpactReset ? <p className="dev079-workspace-footer-blocker" role="status"><AlertTriangle size={15} aria-hidden="true" />料號關聯範圍已變更，原判定已清除；請重新確認後儲存。</p> : null}
          {data.affectedParts?.length ? <ul className="canonical-affected-part-list" aria-label="判定範圍">{data.affectedParts.map((part) => <li key={part.id}><span><strong>{part.code}</strong></span></li>)}</ul> : <p className="canonical-empty">目前沒有可判定的關聯料號</p>}
          <div className="pdm-master-field-grid canonical-fff-grid" data-fff-form-state={formState || "unassessed"} data-fff-fit-state={fitState || "unassessed"} data-fff-function-state={functionState || "unassessed"}>
            {(["formState", "fitState", "functionState"] as const).map((key) => <label key={key}><span>{key === "formState" ? "Form" : key === "fitState" ? "Fit" : "Function"}</span><select data-fff-axis={key} value={text(changeImpact[key])} disabled={!canMutateContent} onChange={(event) => updateFffState(key, event.target.value as ChangeImpactState)}><option value="">請判定</option><option value="no_impact">相容</option><option value="suspected_impact">條件相容</option><option value="confirmed_impact">不相容</option></select></label>)}
            {reasonRequired ? <label><span>原因分類</span><select aria-label="原因分類" value={text(changeImpact.reasonCategory)} disabled={!canMutateContent} onChange={(event) => updateChangeImpact({ reasonCategory: event.target.value || null })}><option value="">請選擇原因</option><option value="form_change">外形變更</option><option value="fit_review">裝配／配合需確認</option><option value="function_change">功能變更</option><option value="material_process_change">材料／製程變更</option>{text(changeImpact.reasonCategory) && !["form_change", "fit_review", "function_change", "material_process_change"].includes(text(changeImpact.reasonCategory)) ? <option value={text(changeImpact.reasonCategory)}>其他既有原因</option> : null}</select></label> : null}
            <label className="pdm-edit-page-field-wide"><span>判定備註</span><textarea rows={2} value={text(changeImpact.note)} disabled={!canMutateContent} onChange={(event) => updateChangeImpact({ note: event.target.value || null })} /></label>
          </div>
          {confirmedImpact && <div className="canonical-fff-replacement"><strong>指定換號來源</strong>
            {isFormal ? data.jointRows?.map(row=>{
              const pair=pairs.find(p=>p.sourcePartNumberId===row.partId);
              const index=planned.indexOf(row);
              const changed=pair && Object.entries(pair.sourceFields).some(([key,v])=>row.formal[key as keyof JointRow["formal"]]!==v);
              return <label key={row.partId}><input type="checkbox" checked={selection.includes(row)}
                disabled={!canMutateContent || !row.editable || busy || parts.pending}
                onChange={event=>void parts.start(row,event.target.checked)}/>{row.number}
                {selection.includes(row) && (pair ? " → "+pair.number : " → 預估 "+(data.estimates?.[index] ?? "儲存時配號"))}
                {changed && <small>來源正式值已變更，請核對新號內容。</small>}
              </label>;
            }) : <>
              <select aria-label="來源料號" value={text(replacement?.sourcePartNumberId)} disabled={!canMutateContent}
                onChange={event=>updateReplacement({sourcePartNumberId:event.target.value})}>
                <option value="">請選擇</option>{matrix.parts.map(row=><option key={row.id} value={row.id}>{row.number}</option>)}
              </select>
              <input aria-label="替代料號" value={text(replacement?.reservedPartNumber)} disabled={!canMutateContent}
                onChange={event=>updateReplacement({reservedPartNumber:event.target.value})}/>
            </>}
          </div>}
          {!fffReady && canMutateContent ? <p className="dev079-workspace-footer-blocker" role="status"><AlertTriangle size={15} aria-hidden="true" />請完成三軸判定，以及適用的原因與替代料號。</p> : null}
        </section> : null}
        </>
        <section hidden={Boolean(workspaceView === "relations" && !editableRelations)} className="dev079-unified-task-section" aria-labelledby="dev079-recognition-heading">
          <h2 id="dev079-recognition-heading" className="dev079-unified-task-heading"><ScanSearch size={16} aria-hidden="true" />智慧辨識</h2>
          {snapshotMode ? isReviewPackageRecognitionProjection(data.recognition) && (!frozenSessionId || data.recognition.session.id === frozenSessionId)
            ? <DrawingRecognitionWorkspacePanel drawingNumber={data.identity?.code || title} sourceContextType="drawing_revision" sourceContextId={data.revisionId ?? ""} sourceAssetIds={sourceAssetIds} snapshotProjection={data.recognition} disabled />
            : <SubmittedRecognition snapshot={frozenRecognition} />
            : data.revisionId ? <DrawingRecognitionWorkspacePanel key={data.revisionId+":"+editRound} editHeaders={editSession.headers} onRunningChange={setRecognitionRunning} drawingNumber={data.identity?.code || title} sourceContextType="drawing_revision" sourceContextId={data.revisionId} sourceAssetIds={sourceAssetIds} disabled={!canMutateContent || busy} partSelection={editableRelations ? partSelection : undefined} onEvidenceSelect={locateRecognitionEvidence} onDirtyChange={setRecognitionDirty} onRequestPdfUpload={canMutateContent && uploadInputId ? () => document.getElementById(uploadInputId)?.click() : undefined} /> : <p className="canonical-empty">這筆工作資料尚無可辨識的版次來源。</p>}
        </section>
      </div>
      {suppressFooter ? null : <footer className="dev079-workspace-footer" aria-label="圖號工作區操作列"><div className="dev079-workspace-footer-actions">
        {recognitionDirty ? <span className="dev079-workspace-footer-blocker" role="status"><AlertTriangle size={15} aria-hidden="true" />請先儲存智慧辨識欄位修改</span> : null}
        {!snapshotMode && (canMutateContent || saveNotice) && !recognitionDirty && !uploadPending && <span className="workbench-save-state" role="status">
          {relationEditor.saveState === "saving" ? "儲存中…" : relationEditor.saveState === "readback" ? "核對中…" : payloadDirty || parts.dirty || pendingRelations ? "尚未儲存" : saveNotice || "已儲存"}
        </span>}
        {reviewRequestId ? <>
          {canReturn ? <button className="secondary-button" type="button" disabled={busy} onClick={() => void decide("return_for_correction")}><XCircle size={15} />退回修改</button> : null}
          {canApprove ? <button className="primary-button" type="button" disabled={busy} onClick={() => void decide("approve")}><CheckCircle2 size={15} />核准</button> : null}
          <button className="secondary-button" type="button" disabled={busy} onClick={leave}>返回審核清單</button>
        </> : <>
          {relationEditor.error && workspaceView !== "relations" ? <span role="alert">{relationEditor.error}</span> : null}
          {data.workId && !snapshotMode ? <WorkbenchDeleteAction code={data.identity?.code ?? title} entityType="drawing" version={revisionLabel} rootCode={rootCode} disabled={busy}
            workBlockedReason={canCancel ? null : "目前沒有可捨棄的編修，或你沒有捨棄權限。"}
            permanentBlockedReason={!canMutateContent || stale ? "目前為唯讀，無法永久刪除。" : !rootCode ? "找不到圖料根號，無法確認刪除範圍。" : null}
            onBeforeDelete={() => !busy && !commandPending.current}
            onDeleteWork={() => ownerCommand("cancel")}
            onPermanentDeleted={() => router.push(safeReturn)} /> : null}
          {canMutateContent ? <button className="secondary-button" type="button" disabled={busy || (!relationEditor.recoveryActionLabel && ((recognitionDirty && !pendingRelations) || Boolean(pendingRelations && partSelection.issue))) || relationEditor.saveState === "saving" || relationEditor.saveState === "readback"}
            onClick={() => void saveWorkspace()}>
            {relationEditor.recoveryActionLabel ?? (busy ? "處理中…" : pendingRelations ? "完成關聯" : "儲存")}</button> : null}
          {canMutateContent && <button type="button" className="secondary-button" disabled={busy || parts.pending || uploadPending}
            onClick={async () => {
              if ((payloadDirty || parts.dirty || pendingRelations || recognitionDirty || recognitionRunning) && !window.confirm("放棄未儲存的修改並停止進行中的辨識？")) return;
              setBusy(true);
              try {
                if (!await editSession.release()) { setError("無法歸還編輯權，請重試。"); return; }
                parts.clear();
                setEditRound(n=>n+1);
                setRecognitionDirty(false);
                setRecognitionRunning(false);
                relationEditor.cancel();
                partSelection.reset();
                await load();
              } finally { setBusy(false); }
            }}>取消編輯</button>}
          {canSubmit ? <button className="primary-button" type="button" disabled={busy || parts.pending || uploadPending} onClick={submitFromWorkspace}><Send size={15} />送審</button> : null}
        </>}
      </div></footer>}</aside>
    </div>
    <WorkbenchReturnDialog state={navigation} />
    {historyDrawerOpen ? <PdmEntityDetailDrawer
      open
      width={historyDrawerWidth}
      ariaLabel="歷史版本檔案"
      title="歷史版本"
      subtitle={data.identity?.name ? `${title} · ${data.identity.name}` : title}
      sourceContext="drawing-revision-history"
      detailFamily="drawing-workspace"
      closeLabel="關閉歷史版本"
      keepOpenSelector=".dev079-history-drawer-trigger"
      onClose={() => setHistoryDrawerOpen(false)}
      onStartResize={startHistoryDrawerResize}
    >
      <div className="pdm-entity-drawer-body canonical-drawer-body">
        <section>
          <h3>前版參考檔案</h3>
          <p className="canonical-note">這些檔案僅供歷史比對與下載，不屬於目前版次。</p>
          <ul className="canonical-file-list dev079-workspace-file-list">
            {historyFiles.map((file) => {
              const fileName = file.display_name || file.file_name || "檔案";
              const downloadHref = fileDownloadHref(file);
              return <li key={file.id}><div><strong title={fileName}>{fileName}</strong><span>{fileRoleLabel(file)} · 前版參考</span></div><div className="dev079-workspace-file-actions">{downloadHref ? <a className="ghost-button" href={downloadHref} download aria-label={`下載 ${fileName}`}><Download size={14} aria-hidden="true" />下載</a> : null}</div></li>;
            })}
          </ul>
        </section>
      </div>
    </PdmEntityDetailDrawer> : null}
  </div>;
}
