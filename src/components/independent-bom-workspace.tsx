"use client";

import { useSyncExternalStore, useCallback, useContext, useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, X } from "lucide-react";
import { PdmEditPageFrame } from "@/components/pdm-edit-page-frame";
import { IndependentBomCadPanel, type BomCadAction } from "@/components/independent-bom-cad-panel";
import { IndependentBomReviewPanel, bomPartStatusLabel } from "@/components/independent-bom-review-panel";
import { AssemblyBomTree } from "@/components/assembly-bom-tree";
import { CanonicalNumberingCreateAction } from "@/components/canonical-numbering-create-action";
import { PartLookup } from "@/components/part-number-lookup";
import { useWorkbenchEditSession } from "@/components/use-workbench-edit-session";
import { EmbeddedWorkbenchLeave, useWorkbenchReturn, WorkbenchReturnDialog } from "@/components/workbench-return-dialog";
import { subscribeWritesPaused, writesPaused } from "@/lib/pdm-service-status";
import { bomRequest, BomHttpError } from "@/lib/independent-bom/client";
import { bomStatusLabel, bomSubmissionIssues, effectiveBomLines, type BomPurpose, type BomLine, type BomPayload, type BomView, type BomViewSelector, type BomIssue } from "@/lib/independent-bom/contract";
import { bomNeedsAttention, type BomTreeRow } from "@/lib/assembly-bom-tree";
import { mergeBomDraft, resolveBomDraftConflict, bomConflictValue, type BomDraftConflict } from "@/lib/independent-bom/recovery";
import { bomComparisonTree } from "@/lib/independent-bom/comparison";
import styles from "./independent-bom-workspace.module.css";
import { bomReferenceLabel } from "./bom-reference-evidence";

type WorkspaceSource = {bomId:string; selector?:BomViewSelector; preview?:never} | {
  bomId?:never; selector?:never; preview: {payload:BomPayload; sourceToken:string; source:{packageId:string;configuration:string};
    automaticMother:boolean; onCreated:(bomId:string, selector:BomViewSelector)=>void};
};
export function IndependentBomWorkspace({ bomId = "", selector, preview, returnTo = "/numbering/assembly-boms", onBack, onChooseAnother, startEditing = true }: WorkspaceSource & {
  returnTo?: string; onBack?: () => void; onChooseAnother?: () => void; startEditing?: boolean;
}) {
  const paused = useSyncExternalStore(subscribeWritesPaused, writesPaused, () => false);
  const router = useRouter(), [current, setCurrent] = useState(selector), [view, setView] = useState<BomView | null>(null);
  const [draft, setDraft] = useState<BomPayload | null>(preview?.payload ?? null), [saved, setSaved] = useState<BomPayload | null>(preview?.payload ?? null);
  const [selected, setSelected] = useState<string | null>(null), [showExcluded, setShowExcluded] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [issues, setIssues] = useState<BomIssue[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [history, setHistory] = useState<{ revisions: { id: string; kind: string; label: string }[] } | null>(null);
  const [recovery, setRecovery] = useState<BomView | null>(null);
  const [conflicts, setConflicts] = useState<BomDraftConflict[]>([]), [reconciling, setReconciling] = useState(false);
  const [purpose, setPurpose] = useState<BomPurpose>("research"), [reviewAttempt, setReviewAttempt] = useState<number | undefined>();
  const [reload, setReload] = useState(0), [openCadDifferences, setOpenCadDifferences] = useState(0);
  const [compareFormal, setCompareFormal] = useState(false);
  const [changedOnly, setChangedOnly] = useState(false);
  const motherRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const emptyBomRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<BomIssue | undefined>(undefined);
  useLayoutEffect(() => {
    const issue = pendingFocus.current;
    if (!issue || busy) return;
    pendingFocus.current = undefined;
    if (issue.field === "noChildrenConfirmed") emptyBomRef.current?.focus();
    else if (issue.field === "mother") motherRef.current?.focus();
    else if (issue.lineId && issue.lineId === selected) {
      const field = Array.from(detailRef.current?.querySelectorAll<HTMLElement>("[data-bom-field]") ?? [])
        .find(control => control.dataset.bomField === issue.field);
      if (field && !field.matches(":disabled")) field.focus();
      else detailRef.current?.focus();
    }
  }, [issues, selected, busy]);
  const acquisitionChecked = useRef("");
  const [pendingSave, setPendingSave] = useState<{key:string; endpoint:string; body:string; version:number} | null>(null);
  const saving = useRef(false);
  const commandAttempts = useRef(new Map<string, string>());
  const lease = useWorkbenchEditSession("bom", view?.selector.kind === "work" ? view.selector.id : null, Boolean(startEditing && view && !view.readonly));
  const { canEdit: hasLease, acquisition, status: leaseStatus, headers: leaseHeaders, lose: loseLease } = lease;
  const propKind = selector?.kind, propId = selector?.id, currentKind = current?.kind, currentId = current?.id;
  const autoFilled = useMemo(() => {
    if (!draft || !view?.autoFilledLineIds?.length || view.selector.kind !== "work" || view.readonly) return;
    const ids = new Set(view.autoFilledLineIds);
    const original = new Map(view.payload.lines.map(line => [line.id,line.partId]));
    return draft.lines.filter(line => ids.has(line.id) && line.included && line.partId && line.partId === original.get(line.id)).map(line => line.id);
  }, [view, draft]);
  const dirty = useMemo(() => Boolean((hasLease && autoFilled?.length) || (draft && saved && draft !== saved &&
    JSON.stringify(draft) !== JSON.stringify(saved))), [draft, saved, hasLease, autoFilled]);
  const evidence = useMemo(() => {
    const labels = new Map<string,string>();
    if (!draft?.source) return labels;
    const candidates = new Map(draft.source.candidates.map(candidate => [candidate.key,candidate]));
    for (const decision of draft.sourceDecisions) {
      if (decision.decision === "adopt" && decision.candidate) candidates.set(decision.key,decision.candidate);
      else candidates.delete(decision.key);
    }
    for (const line of draft.lines) {
      if (!line.sourceKey || !line.partId || line.origin !== "cad" || line.included !== true) continue;
      const candidate = candidates.get(line.sourceKey);
      if (candidate?.partId === line.partId) labels.set(line.id,bomReferenceLabel(candidate));
    }
    return labels;
  }, [draft]);
  const editable = !pendingSave && Boolean(preview || (view?.selector.kind === "work" && !view.readonly && lease.canEdit && !recovery && !reconciling));
  useEffect(() => { setCurrent(propKind && propId ? { kind: propKind, id: propId } : undefined); setReviewAttempt(undefined); setCompareFormal(false); }, [bomId, propKind, propId]);
  const read = useCallback((target?: BomViewSelector, signal?: AbortSignal, attemptNumber?: number, formal = false) => bomRequest<BomView>(target?.kind === "review" ?
    `/api/pdm/boms/${encodeURIComponent(bomId)}/reviews/${encodeURIComponent(target.id)}${attemptNumber || formal ? "?" + new URLSearchParams({ ...(attemptNumber ? {attempt:String(attemptNumber)} : {}), ...(formal ? {compare:"formal"} : {}) }) : ""}` :
    `/api/pdm/boms/${encodeURIComponent(bomId)}?` + new URLSearchParams(target ? { kind: target.kind, id: target.id } : {}), { signal }), [bomId]);
  useEffect(() => {
    if (preview) return;
    const abort = new AbortController(); setView(null); setError(""); setIssues([]); setHistory(null); setRecovery(null); setConflicts([]); setReconciling(false); setChangedOnly(false);
    void read(currentKind && currentId ? { kind: currentKind, id: currentId } : undefined, abort.signal, reviewAttempt, compareFormal).then(value => { if (!abort.signal.aborted) { setView(value); setDraft(value.payload); setSaved(value.payload); setPurpose(value.purpose ?? "research"); } })
      .catch(reason => {
        if (abort.signal.aborted) return;
        setError(reason instanceof BomHttpError && reason.status === 403
          ? "無權查看此 BOM，請確認帳號與存取權限。"
          : reason instanceof Error ? reason.message : "無法開啟 BOM");
      });
    return () => abort.abort();
  }, [read, currentKind, currentId, reviewAttempt, compareFormal, reload, preview]);

  // Keep reloads on the resolved BOM target. Embedded views own no URL.
  useEffect(() => {
    if (onBack || !view || view.bomId !== bomId) return;
    const url = new URL(window.location.href);
    if (url.pathname !== "/numbering/assembly-boms/workspace" || url.searchParams.get("bomId") !== bomId) return;
    if (url.searchParams.get("kind") === view.selector.kind && url.searchParams.get("id") === view.selector.id) return;
    url.searchParams.set("kind", view.selector.kind);
    url.searchParams.set("id", view.selector.id);
    window.history.replaceState(null, "", url);
  }, [bomId, onBack, view]);

  // Acquisition reports the server version. A takeover never overwrites the
  // previous page's working copy; reconciliation is an explicit user action.
  useEffect(() => {
    if (pendingSave || !hasLease || !view || view.selector.kind !== "work" || !leaseStatus?.rowVersion || !draft || !saved) return;
    const key = `${view.selector.id}:${acquisition}`;
    if (acquisitionChecked.current === key) return;
    acquisitionChecked.current = key;
    if (leaseStatus.rowVersion === view.rowVersion) return;
    let cancelled = false;
    setReconciling(true);
    void read(view.selector).then(latest => {
      if (cancelled) return;
      const merged = mergeBomDraft(saved, latest.payload, draft);
      setDraft(merged.payload); setSaved(latest.payload); setConflicts(merged.conflicts);
      if (merged.conflicts.length) setRecovery(latest); else setView(latest);
      setReconciling(false);
    }).catch(reason => { if (!cancelled) { setError(String(reason)); setReconciling(false); loseLease("無法核對最新內容，請重試繼續編輯。"); } });
    return () => { cancelled = true; };
  }, [hasLease, acquisition, leaseStatus?.rowVersion, loseLease, read, view, draft, saved, pendingSave]);
  function attempt(action: string, body: unknown, version: number | null) {
    const fingerprint = JSON.stringify([action, version, body]);
    if (!commandAttempts.current.has(fingerprint)) commandAttempts.current.set(fingerprint, crypto.randomUUID());
    return commandAttempts.current.get(fingerprint)!;
  }
  const save = useCallback(async (): Promise<BomView | null> => {
    if (!draft || !view || view.rowVersion === null || view.selector.kind !== "work" || (!editable && !pendingSave) || busy || saving.current) return null;
    if (!pendingSave && writesPaused()) { setError("系統更新中，尚未送出。請保留此頁。"); return null; }
    const endpoint = "/api/pdm/boms/" + bomId + "/works/" + view.selector.id;
    if (pendingSave && pendingSave.endpoint !== endpoint) return null;
    const body = { lines: draft.lines, noChildrenConfirmed: draft.noChildrenConfirmed,
      ...(autoFilled ? {autoFilledLineIds:autoFilled} : {}) }, key = attempt("save", body, view.rowVersion);
    saving.current = true;
    setBusy(true); setError(""); setIssues([]);
    try {
      const result = await bomRequest<{ rowVersion: number; payload: BomPayload }>(
        pendingSave ? "/api/numbering/receipt" : endpoint, pendingSave ? {
          method: "POST", headers: { "content-type":"application/json", "idempotency-key":pendingSave.key,
            "if-match":String(pendingSave.version), "x-pdm-numbering-endpoint":endpoint }, body:pendingSave.body, signal: AbortSignal.timeout(30_000)
        } : { method: "PATCH", headers: { "content-type": "application/json", "idempotency-key": key,
          "if-match": String(view.rowVersion), ...leaseHeaders() }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
      if (!result?.payload || !Number.isSafeInteger(result.rowVersion) || result.rowVersion <= view.rowVersion)
        throw new Error("BOM_RECEIPT_INVALID");
      setPendingSave(null);
      const acknowledged = { ...view, autoFilledLineIds:undefined, rowVersion: result.rowVersion, payload: result.payload };
      setDraft(currentDraft => currentDraft === draft ? result.payload : currentDraft);
      setSaved(result.payload); setView(acknowledged);
      commandAttempts.current.delete(JSON.stringify(["save", view.rowVersion, body])); return acknowledged;
    } catch (reason) {
      if (reason instanceof BomHttpError) { setIssues(reason.issues); if (reason.code === "WORKBENCH_EDIT_LOCK_REQUIRED") loseLease(reason.message); }
      if (pendingSave || !(reason instanceof BomHttpError) || reason.status >= 500 || reason.status === 408 || (reason.status >= 200 && reason.status < 300)) {
        if (!pendingSave) setPendingSave({key, endpoint, body:JSON.stringify(body), version:view.rowVersion});
        setError("儲存結果仍待確認，請勿重複送出。追蹤碼 " + (pendingSave?.key ?? key));
        return null;
      }
      if (reason instanceof BomHttpError && reason.code === "WORKBENCH_ROW_VERSION_CONFLICT" && saved) {
        try {
          const latest = await read(view.selector);
          const merged = mergeBomDraft(saved, latest.payload, draft);
          setDraft(merged.payload); setSaved(latest.payload); setConflicts(merged.conflicts);
          if (merged.conflicts.length) setRecovery(latest); else setView(latest);
          setError("BOM 已由其他人更新，請核對差異再儲存。");
          return null;
        } catch { loseLease("無法核對最新版本，請保留本頁並重新確認。"); }
      }
      setError(reason instanceof Error ? reason.message : "儲存失敗，輸入已保留"); return null;
    } finally { saving.current = false; setBusy(false); }
  }, [bomId, draft, view, editable, busy, leaseHeaders, loseLease, autoFilled, saved, read, pendingSave]);
  const leave = useCallback(() => { if (onBack) onBack(); else router.push(returnTo); }, [onBack, returnTo, router]);
  async function firstSave(leaving = false) {
    if (!draft || !preview || busy || writesPaused()) return false;
    const body = {motherPartId:draft.mother.partId,source:preview.source,sourceToken:preview.sourceToken,
      lines:draft.lines,noChildrenConfirmed:draft.noChildrenConfirmed};
    setBusy(true); setError(""); setIssues([]);
    try {
      const created = await bomRequest<{bomId:string;workId:string}>("/api/pdm/boms", {
        method:"POST",headers:{"content-type":"application/json","idempotency-key":attempt("create",body,null)},body:JSON.stringify(body)});
      if (!created.bomId || !created.workId) throw new Error("缺少草稿識別");
      if (!leaving) preview.onCreated(created.bomId,{kind:"work",id:created.workId});
      return true;
    } catch (reason) {
      if (reason instanceof BomHttpError) {
        setIssues(reason.issues);
        setError(reason.status === 409 ? reason.message + " 請保留修改並從「選擇其他 BOM」重新讀取最新資料。" :
          reason.status === 403 ? "無權建立此母件的 BOM，請確認建立權限。" : reason.message);
      } else setError("無法確認草稿是否已儲存。請從「選擇其他 BOM」查看儲存結果，輸入仍保留在此頁。");
      return false;
    } finally { setBusy(false); }
  }
  const saveForReturn = async () => preview ? firstSave(true) : Boolean(await save());
  const navigation = useWorkbenchReturn({ dirty, save: saveForReturn, release: lease.release, leave });
  const parentLeaveRef = useContext(EmbeddedWorkbenchLeave);
  const requestLeave = navigation.request;
  useLayoutEffect(() => {
    if (!parentLeaveRef) return;
    parentLeaveRef.current = requestLeave;
    return () => { if (parentLeaveRef.current === requestLeave) parentLeaveRef.current = null; };
  }, [parentLeaveRef, requestLeave]);
  const missing = useMemo(() => draft ? bomSubmissionIssues(draft, "research") : [], [draft]);
  const motherIssue = issues.find(issue => issue.field === "mother");
  const comparisonTree = useMemo(() => bomComparisonTree(view?.review?.comparison?.lines ?? null, draft?.lines ?? [], changedOnly), [view?.review?.comparison, draft?.lines, changedOnly]);
  const shownRows: BomTreeRow[] = useMemo(() => {
    if (!draft) return [];
    const included = new Set(effectiveBomLines(draft.lines).map(line => line.id));
    const affected = new Set([...missing, ...issues].map(issue => issue.lineId));
    return comparisonTree.lines.filter(line => showExcluded || included.has(line.id) || comparisonTree.removed.has(line.id) || (changedOnly && !!view?.review?.comparison)).map(line => ({
      rowKey: line.id, parentKey: line.parentId, configuration: draft.source?.configuration ?? "", reference: line.name,
      componentName: line.name || "未命名用料", quantity: line.quantity, unit: line.unit, partNumber: line.number, partRecordStatus: line.partStatus,
      disposition: comparisonTree.removed.has(line.id) || !included.has(line.id) ? "excluded" : !line.partId ? "needs_number" : affected.has(line.id) ? "conflict" : "matched",
      includedInBom: !comparisonTree.removed.has(line.id) && included.has(line.id) ? line.included : false
    }));
  }, [draft, missing, issues, showExcluded, comparisonTree, view?.review, changedOnly]);
  const chosen = shownRows.some(row => row.rowKey === selected) ? comparisonTree.lines.find(line => line.id === selected) : undefined;
  function partNumber(partId: string | null, label: string) {
    const href = partId && view?.currentPartLinks?.[partId];
    return href ? <a href={href} target="_blank" rel="noopener" title="查看現行料號明細">{label}</a> : label;
  }
  const childId = view?.selector.kind === "revision" && chosen?.partId && Object.hasOwn(view.payload.childBomVersions ?? {}, chosen.partId) ? chosen.partId : null;
  const pinnedChild = childId && view?.payload.childBomVersions?.[childId];
  const latestChild = childId && view?.latestChildVersions?.[childId];
  const currentMother = view?.review?.currentParts.find(part => part.partId === draft?.mother.partId);
  function childHref(child: {bomId:string;revisionId:string}) {
    return "/numbering/assembly-boms/workspace?" + new URLSearchParams({bomId:child.bomId,kind:"revision",id:child.revisionId});
  }
  // Include hidden and excluded rows so reparenting cannot create a cycle.
  const childrenByParent = useMemo(() => {
    const children = new Map<string, string[]>();
    for (const line of draft?.lines ?? []) {
      if (line.parentId === null) continue;
      const siblings = children.get(line.parentId);
      if (siblings) siblings.push(line.id);
      else children.set(line.parentId, [line.id]);
    }
    return children;
  }, [draft?.lines]);
  const invalidParents = useMemo(() => {
    const result = new Set<string>();
    if (!selected) return result;
    const pending = [selected];
    while (pending.length) {
      const id = pending.pop()!; if (result.has(id)) continue; result.add(id);
      for (const child of childrenByParent.get(id) ?? []) pending.push(child);
    }
    return result;
  }, [childrenByParent, selected]);
  function update(id: string, patch: Partial<BomLine>) {
    if (!editable || busy) return;
    const remaining = issues.filter(issue => issue.lineId !== id || !(issue.field in patch || patch.included === false));
    if (remaining.length !== issues.length) {
      setIssues(remaining);
      if (!remaining.length || issues.some(issue => issue.message === error)) setError(remaining[0]?.message ?? "");
    }
    setDraft(previous => previous ? { ...previous, noChildrenConfirmed: false, lines: previous.lines.map(line => line.id === id ? { ...line, ...patch } : line) } : previous);
  }
  function add(parentId: string | null) {
    if (!editable || busy) return;
    const id = crypto.randomUUID();
    setDraft(previous => previous ? { ...previous, noChildrenConfirmed: false, lines: [...previous.lines, { id, parentId,
      partId: null, number: null, name: "", partStatus: null, quantity: "1", unit: "件", included: true, origin: "manual", sourceKey: null }] } : previous);
    setSelected(id);
  }
  async function changeVersion(action: "retain" | "cancel" | "revise") {
    if (!view || busy) return;
    if (action === "cancel" && !window.confirm(`確定取消 ${view.payload.mother.number} 的 BOM ${view.label} 修訂？`)) return;
    const basis = action === "retain" && dirty ? await save() : view;
    if (!basis) return;
    const endpoint = action === "revise" ? `/api/pdm/boms/${bomId}/revisions/${basis.selector.id}/revise` : `/api/pdm/boms/${bomId}/works/${basis.selector.id}/${action}`;
    setBusy(true); setError("");
    try {
      const result = await bomRequest<{ workId?: string }>(endpoint, { method: "POST", headers: { "idempotency-key": attempt(action, null, basis.rowVersion),
        ...(basis.rowVersion ? { "if-match": String(basis.rowVersion) } : {}), ...lease.headers() } });
      if (action === "cancel") { await lease.release(); leave(); }
      else if (result.workId) { setCurrent({ kind: "work", id: result.workId }); setSelected(null); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "操作未完成，請重試"); }
    finally { setBusy(false); }
  }
  async function openHistory() {
    if (history || historyLoading) return;
    setHistoryLoading(true);
    try { setHistory(await bomRequest(`/api/pdm/boms/${bomId}/history`)); } catch (reason) { setError(String(reason)); }
    finally { setHistoryLoading(false); }
  }
  async function applyCad(action: BomCadAction) {
    if (!view || view.selector.kind !== "work" || !editable || busy) return false;
    const basis = dirty ? await save() : view;
    if (!basis) return false;
    setBusy(true); setError("");
    try {
      const result = await bomRequest<{ rowVersion: number; payload: BomPayload }>(`/api/pdm/boms/${encodeURIComponent(bomId)}/works/${encodeURIComponent(basis.selector.id)}/cad`, {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": attempt("cad", action, basis.rowVersion),
          "if-match": String(basis.rowVersion), ...leaseHeaders() }, body: JSON.stringify(action) });
      setDraft(result.payload); setSaved(result.payload); setView(value => value ? { ...value, rowVersion: result.rowVersion, payload: result.payload } : value);
      return true;
    } catch (reason) {
      if (reason instanceof BomHttpError && reason.code === "WORKBENCH_EDIT_LOCK_REQUIRED") loseLease(reason.message);
      setError(reason instanceof Error ? reason.message : "CAD 用料未套用，現有輸入已保留"); return false;
    } finally { setBusy(false); }
  }
  function navigate(target: BomViewSelector) {
    navigation.request(() => { setReviewAttempt(undefined); setCurrent(target); setSelected(null); setReload(value => value + 1); });
  }
  function showSubmissionIssues(list: BomIssue[]) {
    const first = list[0];
    pendingFocus.current = first;
    setIssues(list);
    setSelected(first?.lineId ?? null);
    if (list.some(issue => issue.field === "source")) setOpenCadDifferences(value => value + 1);
  }
  async function submit(selectedPurpose: BomPurpose) {
    if (!view || busy || !view.rights.submit || view.selector.kind === "review") return;
    if (view.selector.kind === "work") {
      if (!draft || !editable) return;
      const missing = bomSubmissionIssues(draft, selectedPurpose).filter(issue => !["母件料號尚未發行", "料號尚未發行"].includes(issue.message));
      if (missing.length) { showSubmissionIssues(missing); setError(missing[0].message); return; }
      setIssues([]);
    }
    const basis = dirty && view.selector.kind === "work" ? await save() : view;
    if (!basis) return;
    setBusy(true); setError("");
    try {
      const result = await bomRequest<{ reviewId: string }>(`/api/pdm/boms/${encodeURIComponent(bomId)}/${basis.selector.kind === "work" ? "works" : "revisions"}/${encodeURIComponent(basis.selector.id)}/submit`, {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": attempt("submit", { purpose: selectedPurpose }, basis.rowVersion),
          ...(basis.rowVersion ? { "if-match": String(basis.rowVersion) } : {}), ...leaseHeaders() }, body: JSON.stringify({ purpose: selectedPurpose }) });
      setReviewAttempt(undefined); setCurrent({ kind: "review", id: result.reviewId }); setSelected(null);
    } catch (reason) {
      if (reason instanceof BomHttpError) {
        showSubmissionIssues(reason.issues);
        if (reason.code === "WORKBENCH_EDIT_LOCK_REQUIRED") loseLease(reason.message);
      }
      setError(reason instanceof Error ? reason.message : "送審未完成，內容已保留");
    } finally { setBusy(false); }
  }
  const leaseNotice = view && !view.readonly && !lease.canEdit ? lease.phase === "checking" || lease.phase === "acquiring" ? "正在確認編輯權…" :
    lease.status?.editor && !lease.status.owned ? `${lease.status.editor.name} 正在編輯，目前為唯讀。` : lease.error : null;
  return <PdmEditPageFrame className="bom-workspace" returnHref={returnTo} onReturn={navigation.request} embedded={Boolean(onBack)} eyebrow="用料 BOM"
    title={view ? `${view.payload.mother.number} · ${view.label}` : preview?.payload.mother.number ?? "用料 BOM"} subtitle={draft?.mother.name}
    status={view || preview ? "ready" : error ? "error" : "loading"} notice={leaseNotice} error={error || navigation.error}
    identity={view && <span>{bomStatusLabel(view.status)}</span>}
    actionDock={preview ? <>
      <span className="workbench-save-state" role="status">{busy ? "儲存中…" : "尚未儲存"}</span>
      <button className="primary-button" disabled={busy || paused} onClick={() => void firstSave()}>儲存</button>
    </> : view && <>
      {editable && <span className="workbench-save-state" role="status">{dirty ? busy ? "儲存中…" : autoFilled?.length ? `已帶入 ${autoFilled.length} 列料號，尚未儲存` : "尚未儲存" : "已儲存"}</span>}
      {pendingSave ? <button className="primary-button" disabled={busy} onClick={() => void save()}>再次查詢</button>
        : !view.readonly && (lease.canEdit ? <button className="primary-button" disabled={paused || busy || !dirty || Boolean(recovery)} onClick={() => void save()}>儲存</button> :
        view.rights.edit && (!lease.status?.editor || lease.status.owned) && <button className="primary-button" disabled={paused || lease.phase === "acquiring" || lease.phase === "checking"} onClick={() => void lease.acquire()}>{lease.phase === "lost" ? "繼續編輯" : "編輯草稿"}</button>)}
      {view.selector.kind === "revision" && view.rights.edit && <button className="primary-button" disabled={busy || paused} onClick={() => void changeVersion("revise")}>建立修訂草稿</button>}
      {view.selector.kind === "revision" && view.status === "research" && view.rights.submit && <button className="secondary-button" disabled={busy || paused} onClick={() => void submit("formal")}>送正式審核</button>}
      {editable && view.rights.submit && <details><summary>送審</summary>
        <label>發行目的<select value={view.purpose ?? purpose} disabled={busy || Boolean(view.purpose)} onChange={event => {
          setPurpose(event.target.value as BomPurpose);
          if (issues.length) { setIssues([]); setError(""); }
        }}>
          <option value="research">研發版發行</option><option value="formal">正式版發行</option></select></label>
        {purpose === "formal" && draft && effectiveBomLines(draft.lines).length === 0 && <label><input ref={emptyBomRef} type="checkbox" disabled={busy} checked={draft.noChildrenConfirmed}
          onChange={event => setDraft(previous => previous ? { ...previous, noChildrenConfirmed: event.target.checked } : previous)} />本母件無下階用料</label>}
        <button className="secondary-button" disabled={paused || busy || Boolean(recovery)} onClick={() => void submit(view.purpose ?? purpose)}>{view.status === "returned" ? "更正後重送" : "送出審核"}</button>
      </details>}
      {editable && <details><summary>更多</summary>{view.workKind !== "correction" && <button className="ghost-button" disabled={busy || paused} onClick={() => void changeVersion("retain")}>保留此版並開新版</button>}
        <button className="ghost-button" disabled={busy || paused} onClick={() => void changeVersion("cancel")}>取消本次修訂</button></details>}
    </>}>
    {draft && <div className={styles.workspace}>
      <div className={styles.toolbar}>
        {preview && <small>{preview.source.configuration} · {preview.automaticMother ? "依唯一製造關聯帶入母件" : "已指定母件"} · 儲存後建立草稿</small>}
        {view?.selector.kind === "revision" && <a className="ghost-button" download
          href={`/api/pdm/boms/${encodeURIComponent(bomId)}?${new URLSearchParams({kind:"revision",id:view.selector.id,download:"csv"})}`}>下載此版 BOM</a>}
        {onChooseAnother && <button className="ghost-button" disabled={busy} type="button" onClick={() => navigation.request(onChooseAnother)}>選擇其他 BOM</button>}
        {onBack && <button className="ghost-button" disabled={busy} type="button" onClick={() => navigation.request()}><ArrowLeft size={15} />返回組立圖</button>}
        {editable && !chosen && <button className="secondary-button" type="button" disabled={busy} onClick={() => add(null)}><Plus size={15} />加入用料</button>}
        <label><input type="checkbox" checked={showExcluded} onChange={event => setShowExcluded(event.target.checked)} />顯示未納入項目</label>
        {view?.review?.comparison && <label><input type="checkbox" checked={changedOnly} onChange={event => setChangedOnly(event.target.checked)} />只看變更</label>}
      </div>
      {view?.reviewId && view.selector.kind === "work" && <button className="ghost-button" onClick={() => navigate({ kind: "review", id: view.reviewId! })}>查看送審內容與意見</button>}
      {view?.review?.formalComparison && <label>比較基準<select value={view.review.formalComparison.selected ? "formal" : "opening"}
        onChange={event => setCompareFormal(event.target.value === "formal")}><option value="opening">開稿來源</option>
        <option value="formal">現行正式版 {view.review.formalComparison.label}</option></select></label>}
      {view?.selector.kind === "review" && <IndependentBomReviewPanel key={`${view.selector.id}:${view.reviewAttempt}`} view={view} onNavigate={navigate}
        onAttempt={value => { setCompareFormal(false); setReviewAttempt(value); }} onReload={() => { setReviewAttempt(undefined); setReload(value => value + 1); }} />}
      {view?.selector.kind === "work" && <IndependentBomCadPanel key={view.selector.id} bomId={bomId} workId={view.selector.id}
        payload={draft} editable={editable} busy={busy} onApply={applyCad} openDifferences={openCadDifferences} />}
      {reconciling && <p role="status">正在核對最新已儲存內容…</p>}
      {recovery && <div role="alert"><p>同一欄位有修改，請核對。其他輸入已保留。</p>
        {conflicts.map((conflict, index) => <div key={`${conflict.lineId}:${conflict.field}`}><strong>{conflict.label}</strong>
          {(["current", "mine"] as const).map(choice => <button className="secondary-button" key={choice} onClick={() => {
            setDraft(previous => previous ? resolveBomDraftConflict(previous, conflict, choice) : previous);
            const remaining = conflicts.filter((_item, position) => position !== index); setConflicts(remaining);
            if (!remaining.length) { setView(recovery); setRecovery(null); }
          }}>{choice === "current" ? "目前已儲存" : "我的輸入"}：{bomConflictValue(conflict[choice])}</button>)}
        </div>)}
      </div>}
      <div className={styles.body} data-detail={Boolean(chosen)}>
        <AssemblyBomTree rows={shownRows} attentionAvailable={shownRows.some(bomNeedsAttention)} mainLabel={draft.mother.number} renderAnnotation={row => {
          const change = comparisonTree.changes.get(row.rowKey);
          return change ? <span className={styles.change} data-change={!change.before ? "added" : !change.after ? "removed" : "changed"}>{!change.before ? "新增" : !change.after ? "移除" : "變更"}</span> :
            evidence.get(row.rowKey) ? <small>{evidence.get(row.rowKey)}</small> : null;
        }} rootContent={<div className={styles.root} ref={motherRef} tabIndex={-1}><strong>{partNumber(draft.mother.partId, draft.mother.number)}</strong><small>{draft.mother.name}</small>
          {view?.review ? <details><summary>{currentMother?.status === "Draft" ? "母件料號尚未發行" : currentMother ? bomPartStatusLabel(currentMother.status) : "無法確認現行料號狀態"}</summary>
            <small>送審時：{bomPartStatusLabel(draft.mother.status)}</small></details>
            : motherIssue ? <span className={styles.missing}>{motherIssue.message}</span>
            : null}
          {view?.selector.kind === "revision" && draft.noChildrenConfirmed && <small>已確認本母件無下階用料</small>}
          </div>} selected={selected} onSelect={setSelected}
          onToggleSelect={id => setSelected(value => value === id ? null : id)} kind="bom" />
        {chosen && <aside ref={detailRef} tabIndex={-1} className={styles.detail} aria-label="BOM 用料明細"><button className={`icon-button ${styles.close}`} aria-label="關閉明細" onClick={() => setSelected(null)}><X size={17} /></button>
          <h2>{partNumber(chosen.partId, chosen.number || chosen.name || "待指定料號")}</h2>
          {evidence.get(chosen.id) && <small>料號依據：{evidence.get(chosen.id)}</small>}
          {view?.selector.kind === "revision" && chosen.number && chosen.name && <p>{chosen.name}</p>}
          {childId && <div className={styles.cadHeading}>
            {pinnedChild ? <a href={childHref(pinnedChild)} target="_blank" rel="noopener">查看發布當時的子 BOM · {pinnedChild.label}</a>
              : <small>整機發布時，子 BOM 尚未發布</small>}
            {latestChild && (!pinnedChild || latestChild.revisionId !== pinnedChild.revisionId) &&
              <a href={childHref(latestChild)} target="_blank" rel="noopener">查看最新正式版 · {latestChild.label}</a>}
          </div>}
          {chosen.partStatus === "Draft" && !issues.some(issue => issue.lineId === chosen.id && issue.message === "料號尚未發行") &&
            <small className={styles.missing}>料號尚未發行</small>}
          <fieldset disabled={!editable || busy}><legend>納入用料 BOM？</legend>
            <label><input data-bom-field="included" type="radio" name={`included-${chosen.id}`} checked={chosen.included === true} onChange={() => update(chosen.id, { included: true })} />納入</label>
            <label><input type="radio" name={`included-${chosen.id}`} checked={chosen.included === false} onChange={() => update(chosen.id, { included: false })} />不納入</label>
          </fieldset>
          <fieldset disabled={!editable || busy}>
            {!chosen.partId && <label>用料名稱<input value={chosen.name} onChange={event => update(chosen.id, { name: event.target.value })} /></label>}
            <div className={styles.quantity}><label>用量<input data-bom-field="quantity" inputMode="decimal" value={chosen.quantity ?? ""} onChange={event => update(chosen.id, { quantity: event.target.value || null })} /></label>
              <label>單位<input data-bom-field="unit" value={chosen.unit} onChange={event => update(chosen.id, { unit: event.target.value })} /></label></div>
            <label>加入至<select data-bom-field="parentId" value={chosen.parentId ?? ""} onChange={event => update(chosen.id, { parentId: event.target.value || null })}>
              <option value="">{draft.mother.number}</option>
              {chosen.parentId && !draft.lines.some(line => line.id === chosen.parentId) && <option value={chosen.parentId}>原父件已移除，請重新指定</option>}
              {draft.lines.filter(line => !invalidParents.has(line.id)).map(line => <option key={line.id} value={line.id}>{[line.number, line.name].filter(Boolean).join(" · ") || "待指定料號"}</option>)}</select></label>
            <PartLookup key={chosen.id} missing={!chosen.partId && chosen.included === true} missingLabel="待指定料號" onChoose={part => update(chosen.id, { partId: part.entityId, number: part.displayCode, name: part.displayName, partStatus: null })} />
            {!chosen.partId && editable && !busy && <CanonicalNumberingCreateAction surface="part" className="ghost-button" returnTo="/parts" openInNewTab />}
            {chosen.partId && <button className="ghost-button" onClick={() => update(chosen.id, { partId: null, number: null, partStatus: null })}>清除料號</button>}
            {chosen.sourceKey && draft.sourceDecisions.some(decision => decision.key === chosen.sourceKey && decision.previousManual) &&
              <button className="ghost-button" onClick={() => void applyCad({ operation: "restore-quantity", sourceKey: chosen.sourceKey! })}>恢復前次人工用量並儲存</button>}
            {editable && <button className="secondary-button" type="button" onClick={() => add(chosen.id)}><Plus size={15} />加入用料</button>}
            {chosen.origin === "manual" && <button className="ghost-button" onClick={() => { setDraft(previous => previous ? { ...previous, lines: previous.lines.filter(line => line.id !== chosen.id) } : previous); setSelected(null); }}>移除用料</button>}
          </fieldset>
          {[...missing, ...issues].filter(issue => issue.lineId === chosen.id).filter((issue, index, list) => list.findIndex(item => item.field === issue.field && item.message === issue.message) === index)
            .map(issue => <span className={styles.missing} key={issue.field + issue.message}>{issue.message}</span>)}
        </aside>}
      </div>
      {view && <details className={styles.history} onToggle={event => { if (event.currentTarget.open) void openHistory(); }}><summary>歷史版本</summary>
        {historyLoading && <small role="status">載入中…</small>}
        {history?.revisions.length === 0 && <small>尚無歷史版本</small>}
        {history && <ul>{history.revisions.map(item => <li key={item.id}><button className="ghost-button" onClick={() => navigation.request(() => { setCurrent({ kind: "revision", id: item.id }); })}>{item.label} · {bomStatusLabel(item.kind)}</button></li>)}</ul>}
      </details>}
    </div>}
    <WorkbenchReturnDialog state={navigation} />
  </PdmEditPageFrame>;
}
