"use client";

import { workbenchEditProof } from "@/lib/workbench-edit-contract";

import { pdmPermissionFetch as fetch } from "@/lib/pdm-permission-client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { FileText, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { WorkbenchReturnDialog, useWorkbenchReturn } from "@/components/workbench-return-dialog";
import { PdmEditPageFrame, type PdmEditPageStatus } from "@/components/pdm-edit-page-frame";
import { PartMaintenanceWorkspaceSections } from "@/components/part-maintenance-workspace-sections";
import { CANONICAL_NUMBERING_ITEM_KIND_OPTIONS, canonicalNumberingItemKindLabel } from "@/lib/numbering-item-kind";
import { PART_MATRIX_AUTOSAVE_IDLE_MS, PART_MATRIX_MAX_CONCURRENCY, PART_MATRIX_ROW_REGISTRY, matrixPayloadEqual, matrixPayloadNeedsSave, matrixDraftAfterSave, matrixPayloadValue, matrixRowDiffers, mergeMatrixDraft, matrixFieldPatch, normalizePartMaintenanceTab, PART_MAINTENANCE_TABS, type PartMaintenanceTab, type PartMatrixPayload, type PartMatrixRowKey } from "@/lib/part-number-matrix-contract";
import { matrixCommandFingerprint } from "@/components/use-part-number-matrix-controller";
import { useWorkbenchEditSession } from "@/components/use-workbench-edit-session";
import { usePdmLocalDraft } from "@/components/use-pdm-local-draft";
import type { DraftFields } from "@/lib/pdm-local-draft";

type MatrixColumn = {
  partId: string;
  partNumber: string;
  sequenceNo: number;
  formalRowVersion: number;
  recordStatus: string;
  lifecycleIntent: "edit" | "first_release";
  canRequestRelease: boolean;
  handling: string;
  canEdit: boolean;
  canSubmit: boolean;
  disabledReason: string | null;
  workId: string | null;
  workRowVersion: number | null;
  workOwner: { id: string } | null;
  valueSource: "formal" | "work";
  payload: PartMatrixPayload;
  formalPayload: PartMatrixPayload;
  attachmentCount: number;
  confirmedAttributes: Array<{ key: string; label: string; value: string | null; applicabilityState: string }>;
};
type MatrixConfirmedAttribute = MatrixColumn["confirmedAttributes"][number];
type MatrixData = { root: { id: string; code: string }; sourcePartId: string; sourceRowKey: string; columns: MatrixColumn[] };
type MatrixResponse = { data: MatrixData; meta: { actorId: string; companyId: string; contractToken: string; correlationId: string } };

const LEGACY_CONFIRMED_ATTRIBUTE_KEYS = new Set(["material", "color", "surface_finish", "surface_treatment", "variant_note"]);
const RECOVERY_TEXT_KEYS = ["partName", "customSpecification", "materialLabel", "colorLabel", "surfaceTreatment", "variantNote"] as const;

function recoveryFields(columns: MatrixColumn[], values: Record<string, PartMatrixPayload>): DraftFields {
  const fields: DraftFields = {};
  for (const column of columns) {
    if (!column.canEdit) continue;
    for (const key of RECOVERY_TEXT_KEYS) fields[JSON.stringify([column.partId, key])] = text((values[column.partId] ?? column.payload)[key]);
  }
  return fields;
}

function confirmedAttributeValue(column: MatrixColumn, key: string) {
  const attribute = column.confirmedAttributes.find((item) => item.key === key);
  if (!attribute) return "—";
  return attribute.applicabilityState === "not_applicable" ? "無" : attribute.value?.trim() || "—";
}

function requestId() {
  return globalThis.crypto?.randomUUID?.() ?? `dev108-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
function text(value: unknown) { return typeof value === "string" ? value : ""; }
function errorCode(body: unknown) {
  const error = body && typeof body === "object" ? (body as { error?: unknown }).error : null;
  return error && typeof error === "object" && typeof (error as { code?: unknown }).code === "string" ? String((error as { code: string }).code) : "";
}
function errorMessage(body: unknown, fallback: string) {
  const error = body && typeof body === "object" ? (body as { error?: unknown }).error : null;
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") return String((error as { message: string }).message);
  return fallback;
}
function clonePayload(payload: PartMatrixPayload): PartMatrixPayload { return { ...payload }; }

type ColumnSession = Pick<ReturnType<typeof useWorkbenchEditSession>, "phase" | "headers" | "acquire" | "lose" | "release"> & { editor: string | null; error: string };
type ColumnReview =
  | { state: "reading" | "failed" }
  | { state: "choosing"; latest: MatrixColumn; payload: PartMatrixPayload; keys: PartMatrixRowKey[]; generation: string };

type ReportSession = (workId: string, session: ColumnSession | null) => void;

function PartColumnEditSession({workId, requestEdit, report}: {workId:string; requestEdit:boolean; report:ReportSession}) {
  const {phase, headers, acquire, lose, release, status, error} = useWorkbenchEditSession("part", workId, requestEdit);
  const editor = status?.editor?.name ?? null;
  useLayoutEffect(() => {
    report(workId, {phase, headers, acquire, lose, release, editor, error});
    return () => report(workId, null);
  }, [workId, phase, headers, acquire, lose, release, editor, error, report]);
  return null;
}

export function PartNumberMatrixWorkspace({ partId, workId, returnTo, initialTab = "data" }: { partId: string; workId: string; returnTo?: string | null; initialTab?: PartMaintenanceTab }) {
  const router = useRouter();
  const [status, setStatus] = useState<PdmEditPageStatus>("loading");
  const [data, setData] = useState<MatrixData | null>(null);
  const [token, setToken] = useState("");
  const [drafts, setDrafts] = useState<Record<string, PartMatrixPayload>>({});
  const [saved, setSaved] = useState<Record<string, PartMatrixPayload>>({});
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({});
  const [conflicts, setConflicts] = useState<Record<string, boolean>>({});
  const activeSessions = useRef(new Map<string, ColumnSession>());
  const [sessions, setSessions] = useState<Record<string, ColumnSession>>({});
  const [newWorks, setNewWorks] = useState<ReadonlySet<string>>(() => new Set());
  const reportSession = useCallback<ReportSession>((id, session) => {
    if (session) activeSessions.current.set(id, session);
    else activeSessions.current.delete(id);
    setSessions(Object.fromEntries(activeSessions.current));
  }, []);
  const pendingReviews = useRef<Record<string, ColumnReview>>({});
  const [columnReviews, setColumnReviews] = useState(pendingReviews.current);
  function setColumnReview(id: string, value?: ColumnReview) {
    const next = {...pendingReviews.current};
    if (value) next[id] = value; else delete next[id];
    pendingReviews.current = next;
    setColumnReviews(next);
  }
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingWrites, setPendingWrites] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [focusedCell, setFocusedCell] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PartMaintenanceTab>(normalizePartMaintenanceTab(initialTab));
  const [maintenanceDirty, setMaintenanceDirty] = useState(false);
  const maintenanceSave = useRef<(() => Promise<boolean>) | null>(null);
  const draftRef = useRef(drafts);
  const savedRef = useRef(saved);
  const cellErrorsRef = useRef(cellErrors);
  const conflictsRef = useRef(conflicts);
  const dataRef = useRef(data);
  const tokenRef = useRef(token);
  const loadSequenceRef = useRef(0);
  const scopeGenerationRef = useRef(0);
  const activeLoadEndpointRef = useRef<string | null>(null);
  const loadedEndpointRef = useRef<string | null>(null);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const flightRef = useRef(new Map<string, Promise<boolean>>());
  const pauseAutosave = useRef(false);
  const commandKeysRef = useRef(new Map<string, string>());
  const activePoolRef = useRef(0);
  const poolWaitersRef = useRef<Array<() => void>>([]);
  const returnHref = returnTo || "/parts";
  const endpoint = useMemo(() => `/api/pdm/parts/${encodeURIComponent(partId)}/matrix-workspace?workId=${encodeURIComponent(workId)}`, [partId, workId]);
  const isActiveScope = useCallback((generation: number) => scopeGenerationRef.current === generation && activeLoadEndpointRef.current === endpoint && loadedEndpointRef.current === endpoint, [endpoint]);

  useEffect(() => { draftRef.current = drafts; }, [drafts]);
  useEffect(() => { savedRef.current = saved; }, [saved]);
  useEffect(() => { cellErrorsRef.current = cellErrors; }, [cellErrors]);
  useEffect(() => { conflictsRef.current = conflicts; }, [conflicts]);
  useEffect(() => { dataRef.current = data; }, [data]);
  useEffect(() => { tokenRef.current = token; }, [token]);

  const load = useCallback(async (): Promise<string | null> => {
    if (activeLoadEndpointRef.current !== endpoint) return null;
    const sequence = ++loadSequenceRef.current;
    setStatus("loading");
    setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const body = await response.json().catch(() => null) as MatrixResponse | { error?: unknown } | null;
      if (sequence !== loadSequenceRef.current) return null;
      if (response.status === 403) { setStatus("restricted"); return null; }
      if (response.status === 404) { setStatus("not_found"); return null; }
      if (!response.ok) { setError(errorMessage(body, "料號矩陣目前無法載入。")); setStatus(response.status === 409 ? "conflict" : "error"); return null; }
      const result = body as MatrixResponse;
      const nextDrafts: Record<string, PartMatrixPayload> = {};
      const nextSaved: Record<string, PartMatrixPayload> = {};
      for (const column of result.data.columns) {
        nextSaved[column.partId] = clonePayload(column.payload);
        nextDrafts[column.partId] = clonePayload(column.payload);
      }
      loadedEndpointRef.current = endpoint;
      setData(result.data);
      setToken(result.meta.contractToken);
      tokenRef.current = result.meta.contractToken;
      savedRef.current = nextSaved;
      draftRef.current = nextDrafts;
      setSaved(savedRef.current);
      setDrafts(nextDrafts);
      setStatus("ready");
      return result.meta.contractToken;
    } catch {
      if (sequence !== loadSequenceRef.current) return null;
      setError("料號矩陣目前無法載入，請重試。");
      setStatus("error");
      return null;
    }
  }, [endpoint]);
  useEffect(() => {
    activeLoadEndpointRef.current = endpoint;
    setColumnReviews(pendingReviews.current);
    void load();
    return () => {
      scopeGenerationRef.current += 1;
      activeLoadEndpointRef.current = null;
      loadedEndpointRef.current = null;
      pendingReviews.current = {};
      loadSequenceRef.current += 1;
      Object.values(timersRef.current).forEach(clearTimeout);
      timersRef.current = {};
    };
  }, [endpoint, load]);

  function releasePool() {
    activePoolRef.current = Math.max(0, activePoolRef.current - 1);
    const next = poolWaitersRef.current.shift();
    if (next) next();
  }
  async function acquirePool() {
    if (activePoolRef.current >= PART_MATRIX_MAX_CONCURRENCY) await new Promise<void>((resolve) => poolWaitersRef.current.push(resolve));
    activePoolRef.current += 1;
  }
  function commandKey(part: MatrixColumn, phase: "create" | "update" | "submit", expected: number, body: unknown) {
    const fingerprint = matrixCommandFingerprint({ partId: part.partId, phase, expectedRowVersion: expected, body });
    const existing = commandKeysRef.current.get(fingerprint);
    if (existing) return existing;
    const key = requestId();
    commandKeysRef.current.set(fingerprint, key);
    return key;
  }

  const applySavedResponse = useCallback((partIdValue: string, responseData: { workId: string; rowVersion: number; payload: PartMatrixPayload; lifecycleIntent?: "edit" | "first_release" }, submitted: PartMatrixPayload, scopeGeneration: number) => {
    if (!isActiveScope(scopeGeneration) || !dataRef.current) return;
    if (!dataRef.current?.columns.find(column => column.partId === partIdValue)?.workId) {
      setNewWorks(previous => new Set([...previous, responseData.workId]));
    }
    setData((current) => current ? { ...current, columns: current.columns.map((column) => column.partId === partIdValue ? { ...column, workId: responseData.workId, workRowVersion: responseData.rowVersion, valueSource: "work", payload: responseData.payload, lifecycleIntent: responseData.lifecycleIntent ?? column.lifecycleIntent, canSubmit: (!matrixPayloadEqual(responseData.payload, column.formalPayload) || (responseData.lifecycleIntent ?? column.lifecycleIntent) === "first_release") && column.canEdit } : column) } : current);
    dataRef.current = dataRef.current ? { ...dataRef.current, columns: dataRef.current.columns.map((column) => column.partId === partIdValue ? { ...column, workId: responseData.workId, workRowVersion: responseData.rowVersion, valueSource: "work", payload: responseData.payload, lifecycleIntent: responseData.lifecycleIntent ?? column.lifecycleIntent, canSubmit: (!matrixPayloadEqual(responseData.payload, column.formalPayload) || (responseData.lifecycleIntent ?? column.lifecycleIntent) === "first_release") && column.canEdit } : column) } : dataRef.current;
    savedRef.current = { ...savedRef.current, [partIdValue]: clonePayload(responseData.payload) };
    setSaved(savedRef.current);
    const local = draftRef.current[partIdValue];
    const nextDraft = matrixDraftAfterSave(local, submitted, responseData.payload);
    draftRef.current = { ...draftRef.current, [partIdValue]: nextDraft };
    setDrafts(draftRef.current);
    setCellErrors((current) => { const next = { ...current }; delete next[partIdValue]; return next; });
    setConflicts((current) => { const next = { ...current }; delete next[partIdValue]; return next; });
  }, [isActiveScope]);

  const persistPart = useCallback(async (partIdValue: string) => {
    const scopeGeneration = scopeGenerationRef.current;
    if (!isActiveScope(scopeGeneration)) return false;
    const pendingTimer = timersRef.current[partIdValue];
    if (pendingTimer) { clearTimeout(pendingTimer); delete timersRef.current[partIdValue]; }
    const currentData = dataRef.current;
    const part = currentData?.columns.find((column) => column.partId === partIdValue);
    const draft = draftRef.current[partIdValue];
    if (pendingReviews.current[partIdValue] || conflictsRef.current[partIdValue]) return false;
    if (!part || !draft || !part.canEdit || !matrixPayloadNeedsSave(draft, savedRef.current[partIdValue] ?? part.payload)) return true;
    const existingWorkId = part.workId;
    const session = existingWorkId ? activeSessions.current.get(existingWorkId) : undefined;
    if (existingWorkId && session?.phase !== "editing") {
      setCellErrors(current => ({...current,[partIdValue]:"請取得編輯權後再儲存，原有輸入已保留。"}));
      return false;
    }
    const phase = existingWorkId ? "update" : "create";
    const expected = existingWorkId ? Number(part.workRowVersion ?? 0) : Number(part.formalRowVersion);
    const body = existingWorkId ? draft : { initialPayload: draft };
    const key = commandKey(part, phase, expected, body);
    await acquirePool();
    try {
      if (!isActiveScope(scopeGeneration)) return false;
      const saveUrl = existingWorkId ? `/api/pdm/part-change-works/${encodeURIComponent(existingWorkId)}`
        : `/api/pdm/parts/${encodeURIComponent(part.partId)}/change-works`;
      const send = async () => {
        const response = await fetch(saveUrl, {
          method: existingWorkId ? "PATCH" : "POST",
          headers: { ...session?.headers(), "content-type": "application/json", "if-match": `"${expected}"`,
            "idempotency-key": key, "x-pdm-workbench-contract": tokenRef.current },
          body: JSON.stringify(body)
        });
        const result = await response.json().catch(() => null) as {
          data?: { workId: string; rowVersion: number; payload: PartMatrixPayload }; error?: unknown
        } | null;
        return { response, result };
      };
      let {response, result} = await send();
      if (!isActiveScope(scopeGeneration)) return false;
      if (!response.ok && errorCode(result) === "WORKBENCH_CONTRACT_EXPIRED") {
        const refreshed = await fetch(endpoint, { cache: "no-store" });
        const snapshot = await refreshed.json().catch(() => null) as MatrixResponse | null;
        if (!isActiveScope(scopeGeneration)) return false;
        const current = snapshot?.data?.columns.find(column => column.partId === partIdValue);
        if (!refreshed.ok || !snapshot?.meta?.contractToken || !current?.canEdit) {
          throw new Error("無法確認此料號的編輯權，未存修改已保留。");
        }
        if (current.workId !== existingWorkId || (existingWorkId ? current.workRowVersion : current.formalRowVersion) !== expected) {
          throw Object.assign(new Error("此料號已有新的儲存內容，請先核對差異。"), {code: "WORKBENCH_ROW_VERSION_CONFLICT"});
        }
        // Refresh only the command token. Adopting row versions here would pair
        // untouched local drafts with another editor's newer persisted content.
        tokenRef.current = snapshot.meta.contractToken;
        setToken(snapshot.meta.contractToken);
        ({response, result} = await send());
        if (!isActiveScope(scopeGeneration)) return false;
      }
      if (!response.ok) throw Object.assign(new Error(errorMessage(result, "此料號儲存失敗。")), { code: errorCode(result) });
      if (!result?.data) throw new Error("儲存回應不完整，請重新載入後確認。");
      applySavedResponse(part.partId, result.data, draft, scopeGeneration);
      return true;
    } catch (flushError) {
      if (!isActiveScope(scopeGeneration)) return false;
      const message = flushError instanceof Error ? flushError.message : "此料號儲存失敗。";
      const code = flushError && typeof flushError === "object" && "code" in flushError ? String((flushError as { code?: unknown }).code ?? "") : "";
      setCellErrors((current) => ({ ...current, [part.partId]: message }));
      if (code === "WORKBENCH_EDIT_LOCK_REQUIRED") session?.lose(message);
      if (code === "WORKBENCH_ROW_VERSION_CONFLICT" || code === "WORKBENCH_SNAPSHOT_DRIFT") setConflicts((current) => ({ ...current, [part.partId]: true }));
      return false;
    } finally {
      releasePool();
    }
  }, [applySavedResponse, endpoint, isActiveScope]);

  function flushPart(partIdValue: string): Promise<boolean> {
    const existing = flightRef.current.get(partIdValue);
    if (existing) return existing;
    const generation = scopeGenerationRef.current;
    async function persistChanges() {
      do {
        const submitted = draftRef.current[partIdValue];
        if (!await persistPart(partIdValue) || !isActiveScope(generation)) return false;
        const latest = draftRef.current[partIdValue];
        const savedValue = savedRef.current[partIdValue];
        if (!latest || !savedValue || !matrixPayloadNeedsSave(latest, savedValue)) return true;
        if (pauseAutosave.current) return true;
        if (latest === submitted) return false;
      } while (isActiveScope(generation));
      return false;
    }
    setPendingWrites(count => count + 1);
    const request = persistChanges().finally(() => {
      setPendingWrites(count => count - 1);
      if (flightRef.current.get(partIdValue) === request) flightRef.current.delete(partIdValue);
    });
    flightRef.current.set(partIdValue, request);
    return request;
  }

  function scheduleFlush(partIdValue: string) {
    const prior = timersRef.current[partIdValue];
    if (prior) clearTimeout(prior);
    timersRef.current[partIdValue] = setTimeout(() => { void flushPart(partIdValue); }, PART_MATRIX_AUTOSAVE_IDLE_MS);
  }

  function acceptColumnSnapshot(latest: MatrixColumn, payload: PartMatrixPayload) {
    const current = dataRef.current;
    if (!current) return;
    const id = latest.partId;
    dataRef.current = {...current, columns: current.columns.map(column => column.partId === id ? latest : column)};
    savedRef.current = {...savedRef.current, [id]:latest.payload};
    draftRef.current = {...draftRef.current, [id]:payload};
    setData(dataRef.current); setSaved(savedRef.current); setDrafts(draftRef.current);
    setConflicts(previous => { const next = {...previous}; delete next[id]; return next; });
    setCellErrors(previous => { const next = {...previous}; delete next[id]; return next; });
    setColumnReview(id);
    if (!pauseAutosave.current && matrixPayloadNeedsSave(payload, latest.payload)) scheduleFlush(id);
  }

  async function resumeColumn(column: MatrixColumn) {
    const id = column.partId, work = column.workId;
    const scope = scopeGenerationRef.current;
    const session = work ? activeSessions.current.get(work) : null;
    if (!session || !isActiveScope(scope) || pendingReviews.current[id]?.state === "reading") return;
    clearTimeout(timersRef.current[id]);
    setColumnReview(id, {state:"reading"});
    try {
      await flightRef.current.get(id);
      if (!isActiveScope(scope)) return;
      if (session.phase !== "editing" && !await session.acquire()) {
        if (isActiveScope(scope)) setColumnReview(id, {state:"failed"});
        return;
      }
      const generation = session.headers()["x-pdm-edit-generation"];
      if (!generation) throw new Error("請重新取得編輯權。");
      const response = await fetch(endpoint, {cache:"no-store"});
      const fresh: MatrixResponse | null = await response.json().catch(() => null);
      if (!isActiveScope(scope)) return;
      const latest = fresh?.data?.columns.find(item => item.partId === id && item.workId === work);
      if (!response.ok || !latest?.canEdit || !fresh?.meta?.contractToken ||
          session.headers()["x-pdm-edit-generation"] !== generation) {
        throw new Error("無法確認最新料號內容，原有輸入已保留。");
      }
      tokenRef.current = fresh.meta.contractToken; setToken(fresh.meta.contractToken);
      const merged = mergeMatrixDraft(savedRef.current[id], latest.payload, draftRef.current[id]);
      if (merged.conflicts.length) {
        setColumnReview(id, {state:"choosing", latest, generation, payload:merged.payload, keys:merged.conflicts});
      } else acceptColumnSnapshot(latest, merged.payload);
    } catch (cause) {
      if (!isActiveScope(scope)) return;
      setColumnReview(id, {state:"failed"});
      setCellErrors(previous => ({...previous, [id]:cause instanceof Error ? cause.message : "核對失敗，請重試。"}));
    }
  }

  function resolveColumnField(id: string, review: Extract<ColumnReview, {state:"choosing"}>, key: PartMatrixRowKey, useLatest: boolean) {
    if (!isActiveScope(scopeGenerationRef.current) || pendingReviews.current[id] !== review ||
        activeSessions.current.get(review.latest.workId!)?.headers()["x-pdm-edit-generation"] !== review.generation) return;
    const payload = useLatest ? {...review.payload, ...matrixFieldPatch(review.latest.payload, key)} : review.payload;
    const keys = review.keys.filter(other => other !== key);
    if (keys.length) setColumnReview(id, {...review, keys, payload});
    else acceptColumnSnapshot(review.latest, payload);
  }

  function updateField(partIdValue: string, key: PartMatrixRowKey, value: unknown) {
    if (!isActiveScope(scopeGenerationRef.current)) return;
    const column = dataRef.current?.columns.find((item) => item.partId === partIdValue);
    if (pendingReviews.current[partIdValue] || !column || !column.canEdit || (column.workId && activeSessions.current.get(column.workId)?.phase !== "editing")) return;
    const current = draftRef.current[partIdValue] ?? column.payload;
    const next = clonePayload(current);
    if (key === "materialLabel" || key === "colorLabel") {
      const label = typeof value === "string" ? value.trim() || null : null;
      const codeKey = key === "materialLabel" ? "materialCode" : "colorCode";
      const formalLabel = key === "materialLabel" ? column.formalPayload.materialLabel : column.formalPayload.colorLabel;
      const formalCode = key === "materialLabel" ? column.formalPayload.materialCode : column.formalPayload.colorCode;
      next[key] = label;
      next[codeKey] = label && label === formalLabel ? formalCode : null;
    } else if (key === "isUniversal") next.isUniversal = Boolean(value);
    else if (key === "itemKind") next.itemKind = value === "manufactured" ? "manufactured" : "purchased";
    else if (key === "partName") next.partName = typeof value === "string" ? value : "";
    else if (key === "customSpecification") next.customSpecification = typeof value === "string" ? value.trim() || null : null;
    else if (key === "surfaceTreatment") next.surfaceTreatment = typeof value === "string" ? value.trim() || null : null;
    else if (key === "variantNote") next.variantNote = typeof value === "string" ? value.trim() || null : null;
    draftRef.current = { ...draftRef.current, [partIdValue]: next };
    setDrafts(draftRef.current);
    setCellErrors((currentErrors) => { const nextErrors = { ...currentErrors }; delete nextErrors[partIdValue]; return nextErrors; });
    pauseAutosave.current = false;
    scheduleFlush(partIdValue);
  }

  const textDraftFields = recoveryFields(data?.columns ?? [], drafts);
  const savedTextFields = recoveryFields(data?.columns ?? [], saved);
  const localDraft = usePdmLocalDraft({
    record: `part-matrix:${JSON.stringify([partId, workId])}`,
    version: JSON.stringify((data?.columns ?? []).map(column => [column.partId, column.workId, column.formalRowVersion, column.workRowVersion])),
    fields: textDraftFields,
    labels: Object.fromEntries((data?.columns ?? []).flatMap(column => RECOVERY_TEXT_KEYS.map(key => [JSON.stringify([column.partId, key]), `${column.partNumber} ${PART_MATRIX_ROW_REGISTRY.find(row => row.key === key)?.label ?? key}`]))),
    savedFields: savedTextFields,
    dirty: Object.keys(textDraftFields).some(key => textDraftFields[key] !== savedTextFields[key]),
    enabled: status === "ready" && loadedEndpointRef.current === endpoint && activeTab === "data" && Boolean(data?.columns.some(column => column.canEdit)),
    apply(fields) {
      if (activeTab !== "data" || status !== "ready" || !isActiveScope(scopeGenerationRef.current)) return;
      for (const column of dataRef.current?.columns ?? []) {
        if (!column.canEdit) continue;
        for (const key of RECOVERY_TEXT_KEYS) {
          const value = fields[JSON.stringify([column.partId, key])];
          if (typeof value === "string") updateField(column.partId, key, value);
        }
      }
      setNotice("已恢復文字草稿，將沿用自動儲存；請確認各欄儲存結果。");
    },
    reset() {
      scopeGenerationRef.current += 1;
      loadSequenceRef.current += 1;
      activeLoadEndpointRef.current = null;
      loadedEndpointRef.current = null;
      Object.values(timersRef.current).forEach(clearTimeout); timersRef.current = {};
      dataRef.current = null; tokenRef.current = ""; draftRef.current = {}; savedRef.current = {};
      setData(null); setToken(""); setDrafts({}); setSaved({}); setBusy(false);
      setStatus("restricted"); setNotice(""); setError("身分或權限已變更，請重新開啟工作台。");
    },
  });
  const recoveryFeedback = activeTab === "data" ? localDraft.feedback : null;

  function revertField(partIdValue: string) {
    const baseline = savedRef.current[partIdValue];
    if (!baseline) return;
    draftRef.current = { ...draftRef.current, [partIdValue]: clonePayload(baseline) };
    setDrafts(draftRef.current);
    setCellErrors((currentErrors) => { const next = { ...currentErrors }; delete next[partIdValue]; return next; });
  }

  async function flushAll() {
    Object.values(timersRef.current).forEach((timer) => clearTimeout(timer));
    const ids = dataRef.current?.columns.map((column) => column.partId) ?? [];
    return (await Promise.all(ids.map((id) => flushPart(id)))).every(Boolean);
  }

  async function saveNow() {
    if (saving || busy) return;
    setSaving(true);
    setError("");
    try {
      if (!await flushAll()) setError("部分料號尚未儲存，請核對欄位提示。");
    } finally { setSaving(false); }
  }

  async function changeReleaseIntent(partIdValue: string, requested: boolean) {
    const scopeGeneration = scopeGenerationRef.current;
    if (!isActiveScope(scopeGeneration)) return;
    if (busy) return;
    setBusy(true); setError("");
    try {
      if (!await flushAll()) throw new Error("請先核對未儲存的料號。");
      if (!isActiveScope(scopeGeneration)) return;
      if (flightRef.current.size || Object.keys(cellErrorsRef.current).length || Object.keys(conflictsRef.current).length) {
        throw new Error("資料尚未成功儲存，請先處理原格提示。");
      }
      const column = dataRef.current?.columns.find(item => item.partId === partIdValue);
      const payload = savedRef.current[partIdValue];
      if (!column?.workId || !column.canRequestRelease || !payload) return;
      const session = activeSessions.current.get(column.workId);
      if (session?.phase !== "editing") throw new Error("請先取得此料號的編輯權。");
      const body = { ...payload, lifecycleIntent: requested ? "first_release" : "edit" };
      const expected = Number(column.workRowVersion);
      const response = await fetch(`/api/pdm/part-change-works/${encodeURIComponent(column.workId)}`, {
        method: "PATCH", headers: { ...session.headers(), "content-type": "application/json", "if-match": `"${expected}"`,
          "idempotency-key": commandKey(column, "update", expected, body), "x-pdm-workbench-contract": tokenRef.current },
        body: JSON.stringify(body)
      });
      const result = await response.json().catch(() => null);
      if (!isActiveScope(scopeGeneration)) return;
      if (!response.ok || !result?.data) throw new Error(errorMessage(result, "發行申請未儲存。"));
      applySavedResponse(partIdValue, result.data, payload, scopeGeneration);
    } catch (caught) {
      if (!isActiveScope(scopeGeneration)) return;
      setError(caught instanceof Error ? caught.message : "發行申請未儲存。");
    } finally { setBusy(false); }
  }

  async function submitAll() {
    const scopeGeneration = scopeGenerationRef.current;
    if (!isActiveScope(scopeGeneration)) return;
    setBusy(true); setError(""); setNotice("");
    const flushed = await flushAll();
    if (!isActiveScope(scopeGeneration)) return;
    if (!flushed) { setError("請先核對未儲存的料號。"); setBusy(false); return; }
    const latest = dataRef.current;
    if (!latest) { setBusy(false); return; }
    if (Object.keys(cellErrorsRef.current).length || Object.keys(conflictsRef.current).length || latest.columns.some((column) => {
      const draft = draftRef.current[column.partId];
      const savedValue = savedRef.current[column.partId];
      return Boolean(draft && savedValue && !matrixPayloadEqual(draft, savedValue));
    })) {
      setError("仍有欄位尚未成功儲存，請先處理原格提示。"); setBusy(false); return;
    }
    let submitted = 0;
    for (const part of latest.columns) {
      if (!isActiveScope(scopeGeneration)) return;
      const current = dataRef.current?.columns.find((column) => column.partId === part.partId) ?? part;
      const payload = draftRef.current[part.partId] ?? current.payload;
      if (!current.workId || !current.canEdit || (matrixPayloadEqual(payload, current.formalPayload) && current.lifecycleIntent !== "first_release")) continue;
      const session = activeSessions.current.get(current.workId);
      if (session?.phase !== "editing") continue;
      const expected = Number(current.workRowVersion ?? 0);
      const key = commandKey(current, "submit", expected, {});
      try {
        const response = await fetch(`/api/pdm/part-change-works/${encodeURIComponent(current.workId)}/submit`, { method: "POST", headers: { ...session.headers(), "content-type": "application/json", "if-match": `"${expected}"`, "idempotency-key": key, "x-pdm-workbench-contract": tokenRef.current }, body: "{}" });
        const body = await response.json().catch(() => null);
        if (!isActiveScope(scopeGeneration)) return;
        if (!response.ok) throw new Error(errorMessage(body, "送出審核失敗。"));
        setData((value) => value ? { ...value, columns: value.columns.map((column) => column.partId === current.partId ? { ...column, handling: "review_owner", canEdit: false, canSubmit: false } : column) } : value);
        submitted += 1;
      } catch (submitError) {
        if (!isActiveScope(scopeGeneration)) return;
        setCellErrors((value) => ({ ...value, [current.partId]: submitError instanceof Error ? submitError.message : "送出審核失敗。" }));
        setError(`已送出 ${submitted} 筆；其餘料號保留在本頁，可再次送出。`);
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    if (submitted > 0) router.push(returnHref);
  }

  const columns = useMemo(() => data?.columns ?? [], [data?.columns]);
  const confirmedRows = useMemo(() => {
    const rows = new Map<string, MatrixConfirmedAttribute>();
    for (const column of columns) {
      for (const attribute of column.confirmedAttributes) {
        if (!LEGACY_CONFIRMED_ATTRIBUTE_KEYS.has(attribute.key) && !rows.has(attribute.key)) rows.set(attribute.key, attribute);
      }
    }
    return [...rows.values()].sort((left, right) => left.label.localeCompare(right.label, "zh-Hant") || left.key.localeCompare(right.key));
  }, [columns]);
  const draftsForDiff = columns.map((column) => ({ ...column, payload: drafts[column.partId] ?? column.payload }));
  const hasPending = columns.some((column) => { const draft = drafts[column.partId]; const savedValue = saved[column.partId]; return Boolean(draft && savedValue && !matrixPayloadEqual(draft, savedValue)); });
  const submitCount = columns.filter((column) => column.workId && sessions[column.workId]?.phase === "editing" && column.canSubmit && !conflicts[column.partId] && !cellErrors[column.partId] && (!matrixPayloadEqual(drafts[column.partId] ?? column.payload, column.formalPayload) || column.lifecycleIntent === "first_release")).length;
  const title = data?.root.code || "料號資料總表";
  const navigation = useWorkbenchReturn({
    dirty: hasPending || maintenanceDirty,
    save: async () => {
      if (maintenanceDirty && !await maintenanceSave.current?.()) return false;
      if (!(await Promise.all([...flightRef.current.values()])).every(Boolean)) return false;
      if (!await flushAll()) return false;
      return columns.every(({partId}) => matrixPayloadEqual(draftRef.current[partId], savedRef.current[partId]));
    },
    release: async () => {
      await Promise.all([...flightRef.current.values()]);
      const released = await Promise.all([...activeSessions.current.values()].map(session => session.release()));
      return released.every(Boolean);
    },
    leave: () => { localDraft.clear(); router.push(returnHref); },
  });

  function requestReturn(href = returnHref) {
    if (busy) return;
    pauseAutosave.current = true;
    Object.values(timersRef.current).forEach(clearTimeout);
    timersRef.current = {};
    navigation.request(() => { localDraft.clear(); router.push(href); });
  }

  function continueEditing() {
    navigation.continueEditing();
    if (navigation.busy) return;
    pauseAutosave.current = false;
    for (const column of columns) {
      if (matrixPayloadNeedsSave(draftRef.current[column.partId], savedRef.current[column.partId])) scheduleFlush(column.partId);
    }
  }

  useEffect(() => {
    const handlePopState = () => setActiveTab(normalizePartMaintenanceTab(new URL(window.location.href).searchParams.get("tab")));
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const switchTab = async (nextTab: PartMaintenanceTab) => {
    if (nextTab === activeTab) return;
    if (activeTab === "data") {
      await flushAll();
      const pending = dataRef.current?.columns.some((column) => {
        const draft = draftRef.current[column.partId];
        const savedValue = savedRef.current[column.partId];
        return Boolean(draft && savedValue && !matrixPayloadEqual(draft, savedValue));
      });
      if (pending || Object.keys(cellErrorsRef.current).length || Object.keys(conflictsRef.current).length) {
        setError("資料尚未成功儲存，請先處理原格提示後再切換分頁。");
        return;
      }
    } else if (maintenanceDirty) {
      if (!window.confirm("維護資料尚未儲存，確定要切換分頁並捨棄目前變更嗎？")) return;
      // Maintenance sections are intentionally unmounted when leaving their
      // tab; once the user confirms discard, do not keep a stale page
      // dirty flag that would guard the next navigation.
      setMaintenanceDirty(false);
    }
    const url = new URL(window.location.href);
    if (nextTab === "data") url.searchParams.delete("tab"); else url.searchParams.set("tab", nextTab);
    window.history.pushState({}, "", `${url.pathname}${url.search}${url.hash}`);
    setActiveTab(nextTab);
    setError("");
  };

  const sourcePart = data?.columns.find(column => column.partId === data.sourcePartId);
  const sourceWorkId = sourcePart?.workId;
  const sourceSession = sourceWorkId ? sessions[sourceWorkId] : null;

  return <PdmEditPageFrame className="part-number-workspace" returnHref={returnHref} eyebrow="料號工作台" title={title} subtitle={data ? `${data.columns.length} 個料號 · 來源 ${data.columns.find((column) => column.partId === data.sourcePartId)?.partNumber ?? partId}` : ""} headingLayout="breadcrumb" status={status} error={error || navigation.error} notice={recoveryFeedback ? <>{recoveryFeedback}{notice ? <p>{notice}</p> : null}</> : notice} onReturn={() => requestReturn()} onRetry={() => void load()} actionDock={activeTab === "data" && status === "ready" && data ? <><span className="workbench-save-state" role="status">{saving ? "儲存中…" : hasPending ? "尚未儲存" : "已儲存"}</span><button className="secondary-button" type="button" disabled={!hasPending || saving || busy} onClick={() => void saveNow()}>儲存</button><button className="primary-button" type="button" disabled={busy || hasPending || submitCount === 0} onClick={() => void submitAll()}><Send size={15} aria-hidden="true" />送出審核{submitCount ? `（${submitCount}）` : ""}</button></> : null}>
    <WorkbenchReturnDialog state={{...navigation, continueEditing}}
      saveState={pendingWrites ? "saving" : hasPending || maintenanceDirty ? "dirty" : "saved"} />
    {columns.map(column => column.canEdit && column.workId && <PartColumnEditSession key={column.workId}
      workId={column.workId} requestEdit={column.partId === partId || newWorks.has(column.workId)} report={reportSession} />)}
    {status === "ready" && data ? <>
      <nav className="part-maintenance-tabs" aria-label="料號工作台分頁">{PART_MAINTENANCE_TABS.map((tab) => <button key={tab.value} type="button" className={activeTab === tab.value ? "is-active" : ""} aria-current={activeTab === tab.value ? "page" : undefined} onClick={() => void switchTab(tab.value)}>{tab.label}</button>)}</nav>
      {activeTab === "data" ? <section className="pdm-edit-page-card part-number-matrix-card" aria-label="料號資料總表">
      <div className="part-number-matrix-scroll">
        <table className="part-number-matrix" data-matrix-scroll-owner="true">
          <thead><tr><th scope="col" className="part-number-matrix-row-header">資料欄位</th>{columns.map((column) => <th scope="col" key={column.partId} className={`part-number-matrix-column-header${column.partId === data.sourcePartId ? " is-source" : ""}`}><span>{column.partNumber}</span>
            {column.workId && column.canEdit && sessions[column.workId] && sessions[column.workId].phase !== "editing" && (
              sessions[column.workId].phase === "lost" || sessions[column.workId].phase === "viewing" && !sessions[column.workId].editor
                ? <button type="button" onClick={() => void resumeColumn(column)}>編輯</button>
                : <small>{sessions[column.workId].editor ? sessions[column.workId].editor + " 正在編輯" : "正在確認編輯權…"}</small>
            )}
            {(cellErrors[column.partId] || conflicts[column.partId]) && columnReviews[column.partId]?.state !== "choosing" &&
              <small role="alert" className="inline-error">{cellErrors[column.partId] || "資料已變更，請核對最新內容。"}</small>}
            {column.workId && sessions[column.workId]?.phase === "editing" && (
              columnReviews[column.partId]?.state === "reading" ? <small role="status">核對中…</small>
              : columnReviews[column.partId]?.state === "failed" || conflicts[column.partId] && !columnReviews[column.partId]
                ? <button type="button" onClick={() => void resumeColumn(column)}>核對最新內容</button> : null
            )}
            {(() => {
              const review = columnReviews[column.partId];
              if (review?.state !== "choosing" || !column.workId || sessions[column.workId]?.phase !== "editing") return null;
              return review.keys.map(key => <fieldset key={key}>
                <legend>{PART_MATRIX_ROW_REGISTRY.find(row => row.key === key)?.label}有修改</legend>
                <button type="button" onClick={() => resolveColumnField(column.partId, review, key, true)}>目前已儲存：{displayMatrixValue(review.latest.payload, key) || "空白"}</button>
                <button type="button" onClick={() => resolveColumnField(column.partId, review, key, false)}>我的輸入：{displayMatrixValue(review.payload, key) || "空白"}</button>
              </fieldset>);
            })()}
            <button type="button" className="part-number-matrix-attachment" data-workbench-return onClick={() => requestReturn(`/parts/${encodeURIComponent(column.partNumber)}/attachments?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`)} aria-label={`開啟 ${column.partNumber} 附件`}><FileText size={15} aria-hidden="true" />{column.attachmentCount}</button></th>)}</tr></thead>
          <tbody><tr><th scope="row" className="part-number-matrix-row-header">首次發行</th>{columns.map(column => <td key={column.partId}>{column.canRequestRelease ? <label><input type="checkbox" checked={column.lifecycleIntent === "first_release"} disabled={busy || !column.workId || sessions[column.workId]?.phase !== "editing"} onChange={event => void changeReleaseIntent(column.partId, event.target.checked)} aria-label={`${column.partNumber} 申請首次發行`} />申請首次發行</label> : <span>{column.recordStatus === "Released" ? "已發布" : "—"}</span>}</td>)}</tr>{PART_MATRIX_ROW_REGISTRY.map((row) => { const differs = matrixRowDiffers(draftsForDiff, row.key); return <tr key={row.key} data-difference={differs ? "true" : "false"} className={differs ? "is-different" : ""}><th scope="row" className="part-number-matrix-row-header">{row.label}</th>{columns.map((column) => <MatrixCell key={`${column.partId}:${row.key}`} column={columnReviews[column.partId] || column.workId && sessions[column.workId]?.phase !== "editing" ? {...column,canEdit:false} : column} rowKey={row.key} control={row.control} draft={drafts[column.partId] ?? column.payload} focused={focusedCell === `${column.partId}:${row.key}`} onFocus={() => setFocusedCell(`${column.partId}:${row.key}`)} onBlur={event => { setFocusedCell(null); if (!(event.relatedTarget instanceof Element && event.relatedTarget.closest("[data-workbench-return]"))) void flushPart(column.partId); }} onRevert={() => revertField(column.partId)} onChange={(value) => updateField(column.partId, row.key, value)} />)}</tr>; })}{confirmedRows.map((row) => { const differs = new Set(columns.map((column) => confirmedAttributeValue(column, row.key))).size > 1; return <tr key={`confirmed:${row.key}`} data-confirmed-row={row.key} data-difference={differs ? "true" : "false"} className={differs ? "is-different" : ""}><th scope="row" className="part-number-matrix-row-header">{row.label}</th>{columns.map((column) => <td key={column.partId} className="part-number-matrix-readonly-cell" data-confirmed-attribute={row.key} aria-label={`${column.partNumber} ${row.label} 唯讀`}>{confirmedAttributeValue(column, row.key)}</td>)}</tr>; })}<tr><th scope="row" className="part-number-matrix-row-header">附件</th>{columns.map((column) => <td key={column.partId}><button className="part-number-matrix-attachment-link" type="button" data-workbench-return onClick={() => requestReturn(`/parts/${encodeURIComponent(column.partNumber)}/attachments?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`)}>{column.attachmentCount} 件</button></td>)}</tr></tbody>
        </table>
      </div>
      </section> : <PartMaintenanceWorkspaceSections partId={partId} partNumber={sourcePart?.partNumber ?? partId}
        attachmentsReadonly={Boolean(sourceWorkId && sourceSession?.phase !== "editing")}
        sourcePartWorkId={sourceWorkId ?? undefined}
        partEditors={partIds => {
          const changed = new Set(partIds);
          return Object.fromEntries(columns.flatMap(column => {
            if (!changed.has(column.partId) || !column.workId) return [];
            const session = activeSessions.current.get(column.workId);
            if (!session || (session.phase !== "editing" && column.workId !== sourceWorkId && session.phase !== "lost")) return [];
            return [[column.partId, { workId: column.workId, proof: workbenchEditProof({headers: new Headers(session.headers())}) }]];
          }));
        }}
        attachmentHeaders={sourceWorkId ? () => ({ "x-pdm-work-id": sourceWorkId, ...sourceSession?.headers() }) : undefined} sourceRowKey={data.sourceRowKey} contractToken={token} returnTo={typeof window === "undefined" ? returnHref : `${window.location.pathname}${window.location.search}`} tab={activeTab} saveRef={maintenanceSave} onNavigate={requestReturn} onDirtyChange={setMaintenanceDirty} />}
    </> : null}
  </PdmEditPageFrame>;
}

function displayMatrixValue(payload: PartMatrixPayload, key: PartMatrixRowKey) {
  if (key === "itemKind") return canonicalNumberingItemKindLabel(payload.itemKind);
  if (key === "isUniversal") return payload.isUniversal ? "是" : "否";
  return matrixPayloadValue(payload, key);
}

function MatrixCell({ column, rowKey, control, draft, focused, onFocus, onBlur, onRevert, onChange }: { column: MatrixColumn; rowKey: PartMatrixRowKey; control: "text" | "select" | "checkbox" | "textarea" | "pair"; draft: PartMatrixPayload; focused: boolean; onFocus: () => void; onBlur: React.FocusEventHandler<HTMLElement>; onRevert: () => void; onChange: (value: unknown) => void }) {
  const editable = column.canEdit;
  const value = draft[rowKey];
  const pair = rowKey === "materialLabel" ? { code: draft.materialCode, label: draft.materialLabel } : rowKey === "colorLabel" ? { code: draft.colorCode, label: draft.colorLabel } : null;
  const visible = pair ? (pair.label ? `${pair.code ? `${pair.code} · ` : ""}${pair.label}` : "—") : displayMatrixValue(draft, rowKey) || "—";
  const fieldId = `matrix-${column.partId}-${rowKey}`;
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") { event.preventDefault(); onRevert(); event.currentTarget.blur(); }
    else if (event.key === "Enter" && control !== "textarea") { event.preventDefault(); event.currentTarget.blur(); }
  };
  let editor: ReactNode;
  if (!editable) {
    editor = <span className="part-number-matrix-readonly-value">{visible}</span>;
  } else if (control === "checkbox") {
    editor = <input id={fieldId} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} onFocus={onFocus} onBlur={onBlur} onKeyDown={onKeyDown} aria-label={`${column.partNumber} ${rowKey}`} />;
  } else if (control === "select") {
    editor = <select id={fieldId} value={text(value)} onChange={(event) => onChange(event.target.value)} onFocus={onFocus} onBlur={onBlur} onKeyDown={onKeyDown} aria-label={`${column.partNumber} ${rowKey}`}>{rowKey === "itemKind" ? CANONICAL_NUMBERING_ITEM_KIND_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>) : <><option value="undecided">未決定</option><option value="not_required">不需要</option><option value="available">可使用</option><option value="restricted">受限</option><option value="obsolete">停用</option></>}</select>;
  } else if (control === "textarea") {
    editor = <textarea id={fieldId} value={text(value)} onChange={(event) => onChange(event.target.value)} onFocus={onFocus} onBlur={onBlur} onKeyDown={onKeyDown} rows={1} aria-label={`${column.partNumber} ${rowKey}`} />;
  } else {
    editor = <input id={fieldId} value={text(pair?.label ?? value)} placeholder="—" onChange={(event) => onChange(event.target.value)} onFocus={onFocus} onBlur={onBlur} onKeyDown={onKeyDown} aria-label={`${column.partNumber} ${rowKey}`} />;
  }
  return <td className={`part-number-matrix-cell${editable ? " is-editable" : " is-readonly"}${focused ? " is-focused" : ""}`} data-cell={`${column.partId}:${rowKey}`} data-value-source={column.valueSource} aria-label={`${column.partNumber} ${rowKey}`}>
    {editor}
  </td>;
}

