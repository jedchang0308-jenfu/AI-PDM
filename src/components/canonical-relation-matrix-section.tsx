"use client";

import type { PartWorkEdit } from "@/lib/workbench-edit-contract";
import { nestedErrorMessage } from "@/lib/pdm-workbench-response";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref, type ReactNode } from "react";
import { RelationMatrixTable, type RelationMatrixCell, type RelationMatrixIdentity } from "@/components/relation-matrix-table";
import type { CanonicalRelationMatrixProjection, DrawingWorkPartSelection } from "@/lib/pdm-canonical-workbench-contract";
import { LoadingIndicator } from "@/components/loading-indicator";

type RelationMatrixChange = {
  drawingNumberId: string;
  partNumberId: string;
  relationType: RelationMatrixCell["relationType"] | null;
};

type SaveState = "idle" | "saving" | "ambiguous" | "readback" | "readback-failed" | "stale" | "recovering";

type PendingCommand = {
  fingerprint: string;
  key: string;
  expectedEtag: string;
  changes: RelationMatrixChange[];
  selection?: DrawingWorkPartSelection;
};


async function readJson(response: Response) {
  return response.json().catch(() => null) as Promise<unknown>;
}

function pairKey(drawingNumberId: string, partNumberId: string) {
  return `${drawingNumberId}:${partNumberId}`;
}

function normalizedChanges(changes: RelationMatrixChange[]) {
  return [...changes]
    .map((change) => ({ ...change }))
    .sort((left, right) => pairKey(left.drawingNumberId, left.partNumberId).localeCompare(pairKey(right.drawingNumberId, right.partNumberId))
      || String(left.relationType ?? "").localeCompare(String(right.relationType ?? "")));
}

export function relationCommandFingerprint(rootId: string, matrixEtag: string, changes: RelationMatrixChange[]) {
  return JSON.stringify({ rootId, matrixEtag, changes: normalizedChanges(changes) });
}

function newIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() ?? `pdm-relation-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function matrixFromResponse(body: unknown): CanonicalRelationMatrixProjection | null {
  const data = body && typeof body === "object" ? (body as { data?: unknown }).data : null;
  if (!data || typeof data !== "object") return null;
  const candidate = data as { rootId?: unknown; matrixEtag?: unknown; cells?: unknown };
  return typeof candidate.rootId === "string" && typeof candidate.matrixEtag === "string" && Array.isArray(candidate.cells)
    ? data as CanonicalRelationMatrixProjection
    : null;
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 15_000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchMatrix(rootId: string, sourcePartWorkId?: string) {
  const response = await fetchWithTimeout(`/api/pdm/relations/${encodeURIComponent(rootId)}/matrix?surface=work${sourcePartWorkId ? "&workId=" + encodeURIComponent(sourcePartWorkId) : ""}`, { cache: "no-store" });
  const body = await readJson(response);
  if (!response.ok) throw new Error(nestedErrorMessage(body, "關聯矩陣目前無法重新載入。"));
  const matrix = matrixFromResponse(body);
  if (!matrix) throw new Error("關聯矩陣回應格式無法確認。");
  return matrix;
}

type EditorOptions = {
  editHeaders?: () => Record<string, string>;
  partEditors?: (partIds: string[]) => Record<string, PartWorkEdit>;
  sourcePartWorkId?: string;
  matrix: CanonicalRelationMatrixProjection;
  contractToken: string;
  mode?: "readonly" | "manage";
  activationMode?: "explicit" | "immediate";
  editing?: boolean;
  onEditingChange?: (editing: boolean) => void;
  onReloadRequested?: () => Promise<boolean | void> | boolean | void;
  onSaved?: (matrix: CanonicalRelationMatrixProjection, selection?: DrawingWorkPartSelection) => void;
  onDirtyChange?: (dirty: boolean) => void;
};
type MatrixViewProps = {
  matrix: CanonicalRelationMatrixProjection;
  onOpenDrawing: (detailHref: string) => void;
  onOpenPart?: (detailHref: string) => void;
  onSelectPart?: (partId: string) => void;
  activeTarget?: { entityType: "drawing" | "part"; targetId: string };
  editAction?: ReactNode;
  createAction?: ReactNode;
  className?: string;
  heading?: string;
  externalSave?: boolean;
};

export function useCanonicalRelationMatrixEditor({ matrix, contractToken, editHeaders, partEditors, sourcePartWorkId, mode = "readonly",
  activationMode = "explicit", editing = false, onEditingChange, onReloadRequested, onSaved, onDirtyChange }: EditorOptions) {
  const editable = mode === "manage";
  const canManage = editable && Boolean(matrix.rootId) && matrix.drawings.length > 0 && matrix.parts.length > 0;
  const editReady = canManage && (activationMode === "immediate" || editing);
  const [cells, setCells] = useState(matrix.cells as RelationMatrixCell[]);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  const commandRef = useRef<PendingCommand | null>(null);

  useEffect(() => {
    setCells(matrix.cells as RelationMatrixCell[]);
    commandRef.current = null;
    setSaveState("idle");
    setError("");
    if (activationMode === "explicit") onEditingChange?.(false);
  }, [activationMode, matrix, onEditingChange]);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  const changes = useMemo(() => {
    const original = new Map(matrix.cells.map((cell) => [pairKey(cell.drawingNumberId, cell.partNumberId), cell.relationType]));
    const next = new Map(cells.map((cell) => [pairKey(cell.drawingNumberId ?? "", cell.partNumberId ?? ""), cell.relationType]));
    const result: RelationMatrixChange[] = [];
    const keys = new Set([...original.keys(), ...next.keys()]);
    for (const key of keys) {
      const relationType = next.get(key) ?? null;
      if (original.get(key) === relationType) continue;
      const [drawingNumberId, partNumberId] = key.split(":");
      result.push({ drawingNumberId, partNumberId, relationType });
    }
    return result;
  }, [cells, matrix.cells]);
  const orderedChanges = useMemo(() => normalizedChanges(changes), [changes]);
  const dirtyKeys = useMemo(() => new Set(changes.map((change) => pairKey(change.drawingNumberId, change.partNumberId))), [changes]);
  useEffect(() => { onDirtyChange?.(canManage && changes.length > 0); }, [canManage, changes.length, onDirtyChange]);

  const handleChange = useCallback((change: RelationMatrixChange) => {
    setCells((current) => {
      const next = current.filter((cell) => !(cell.drawingNumberId === change.drawingNumberId && cell.partNumberId === change.partNumberId));
      if (change.relationType) {
        const drawing = matrix.drawings.find((item) => item.id === change.drawingNumberId);
        const part = matrix.parts.find((item) => item.id === change.partNumberId);
        if (drawing && part) next.push({ ...change, drawingNumber: drawing.number, partNumber: part.number });
      }
      return next;
    });
  }, [matrix.drawings, matrix.parts]);

  const settleSaved = useCallback((next: CanonicalRelationMatrixProjection) => {
    const selection = commandRef.current?.selection;
    setCells(next.cells as RelationMatrixCell[]);
    commandRef.current = null;
    setSaveState("idle");
    setError("");
    onEditingChange?.(false);
    onDirtyChange?.(false);
    onSaved?.(next, selection);
  }, [onDirtyChange, onEditingChange, onSaved]);

  const reloadCommitted = useCallback(async () => {
    if (!matrix.rootId || (saveState !== "readback-failed" && saveState !== "readback")) return;
    setSaveState("readback");
    setError("");
    try {
      settleSaved(await fetchMatrix(matrix.rootId, sourcePartWorkId));
    } catch {
      setSaveState("readback-failed");
      setError("已收到儲存回覆，但目前無法讀回結果；請重新載入已儲存結果。");
    }
  }, [matrix.rootId, sourcePartWorkId, saveState, settleSaved]);

  const save = useCallback(async (selection?: DrawingWorkPartSelection) => {
    if (!editReady || (!orderedChanges.length && !selection && !commandRef.current) || saveState === "saving" || saveState === "readback" || saveState === "recovering") return false;
    const fingerprint = relationCommandFingerprint(matrix.rootId, matrix.matrixEtag, orderedChanges) + (selection ? JSON.stringify(selection) : "");
    const command = commandRef.current && (saveState === "ambiguous" || commandRef.current.fingerprint === fingerprint)
      ? commandRef.current
      : { fingerprint, key: newIdempotencyKey(), expectedEtag: matrix.matrixEtag, changes: orderedChanges, selection };
    commandRef.current = command;
    setSaveState("saving");
    setError("");
    try {
      const response = await fetchWithTimeout(`/api/pdm/relations/${encodeURIComponent(matrix.rootId)}/matrix`, {
        method: "PATCH",
        cache: "no-store",
        headers: {
          ...editHeaders?.(),
          "content-type": "application/json",
          "if-match": `"${command.expectedEtag}"`,
          "idempotency-key": command.key,
          "x-pdm-workbench-contract": contractToken
        },
        body: JSON.stringify({ changes: command.changes, selection: command.selection,
          sourcePartWorkId, partEditors: partEditors?.(command.changes.map(change => change.partNumberId)) })
      });
      const body = await readJson(response);
      if (!response.ok) {
        const message = nestedErrorMessage(body, "關聯矩陣儲存失敗。");
        if ((body as { error?: { code?: string } } | null)?.error?.code === "WORKBENCH_EDIT_LOCK_REQUIRED") {
          commandRef.current = null;
          setSaveState("idle");
          setError(message);
          return false;
        }
        const code = (body as { error?: { code?: string } } | null)?.error?.code;
        if (response.status === 412 || response.status === 409 && (code === "WORKBENCH_ROW_VERSION_CONFLICT" || code === "WORKBENCH_SNAPSHOT_DRIFT")) {
          setSaveState("stale");
          setError("關聯矩陣已被其他人修改，草稿仍保留。");
          return false;
        }
        if (response.status >= 400 && response.status < 500) {
          commandRef.current = null;
          setSaveState("idle");
          setError(message);
          return false;
        }
        setSaveState("ambiguous");
        setError("關聯儲存結果尚未確認，請重試確認儲存結果。");
        return false;
      }
      setSaveState("readback");
      try {
        settleSaved(await fetchMatrix(matrix.rootId, sourcePartWorkId));
        return true;
      } catch {
        setSaveState("readback-failed");
        setError("已收到儲存回覆，但目前無法讀回結果；請重新載入已儲存結果。");
      }
    } catch {
      setSaveState("ambiguous");
      setError("關聯儲存結果尚未確認，請重試確認儲存結果。");
    }
    return false;
  }, [contractToken, editHeaders, partEditors, sourcePartWorkId, editReady, matrix.matrixEtag, matrix.rootId, orderedChanges, saveState, settleSaved]);

  const recoverStale = useCallback(async () => {
    if (saveState !== "stale") return;
    setSaveState("recovering");
    setError("");
    try {
      if (onReloadRequested) {
        const result = await onReloadRequested();
        if (result === false) throw new Error("reload failed");
      } else if (matrix.rootId) {
        setCells((await fetchMatrix(matrix.rootId, sourcePartWorkId)).cells as RelationMatrixCell[]);
      }
      commandRef.current = null;
      setSaveState("idle");
      setError("");
      onDirtyChange?.(false);
    } catch {
      setSaveState("stale");
      setError("最新關聯資料目前無法載入，草稿仍保留。");
    }
  }, [sourcePartWorkId, matrix.rootId, onDirtyChange, onReloadRequested, saveState]);

  const cancel = useCallback(() => {
    if (!changes.length || saveState !== "idle") return;
    setCells(matrix.cells as RelationMatrixCell[]);
    commandRef.current = null;
    setError("");
    onEditingChange?.(false);
    onDirtyChange?.(false);
  }, [changes.length, matrix.cells, onDirtyChange, onEditingChange, saveState]);

  const recoveryActionLabel = saveState === "ambiguous"
    ? "重試確認儲存結果"
    : saveState === "readback-failed"
      ? "重新載入已儲存結果"
      : saveState === "stale"
        ? "放棄草稿並載入最新資料"
        : null;
  const handleRecovery = useCallback(() => {
    if (saveState === "ambiguous") void save();
    else if (saveState === "readback-failed") void reloadCommitted();
    else if (saveState === "stale") void recoverStale();
  }, [recoverStale, reloadCommitted, save, saveState]);

  return { cells, setCells, canManage, editReady, activationMode, editing, saveState, error, errorRef,
    changes, dirtyKeys, handleChange, save, cancel, recoveryActionLabel, handleRecovery };
}

export function CanonicalRelationMatrixSection({ saveRef, ...props }: MatrixViewProps & EditorOptions & { saveRef?: Ref<() => Promise<boolean>> }) {
  const editor = useCanonicalRelationMatrixEditor(props);
  useImperativeHandle(saveRef, () => editor.save, [editor.save]);
  return <CanonicalRelationMatrixView {...props} editor={editor} />;
}

export function CanonicalRelationMatrixView({ matrix, onOpenDrawing, onOpenPart, onSelectPart, activeTarget,
  editAction, createAction, className = "", heading, externalSave, editor }: MatrixViewProps & {
    editor: ReturnType<typeof useCanonicalRelationMatrixEditor>;
  }) {
  const { cells, canManage, editReady, activationMode, editing, saveState, error, errorRef, changes,
    dirtyKeys, handleChange, save, cancel, recoveryActionLabel, handleRecovery } = editor;
  const existingDrawing = error === "此料號已有主要製造圖" ? matrix.drawings.find(drawing =>
    drawing.detailHref && matrix.cells.some(cell =>
      cell.drawingNumberId === drawing.id && cell.relationType === "manufacturing_basis" &&
      changes.some(change => change.relationType === "manufacturing_basis" &&
        change.partNumberId === cell.partNumberId && change.drawingNumberId !== drawing.id) &&
      !changes.some(change => change.partNumberId === cell.partNumberId && change.drawingNumberId === drawing.id)
    )) : undefined;
  return <section className={`canonical-drawer-matrix${className ? ` ${className}` : ""}`} data-relation-scope={matrix.rootCode} data-relation-state={saveState}>
    {matrix.pendingPartIds?.length ? <span role="status">料號關聯待核准 · {matrix.pendingPartIds.length}</span> : null}
    <div className="canonical-drawer-section-heading"><h3>{heading ?? `${matrix.rootCode} 全根號圖料關聯`}</h3><div className="canonical-drawer-section-actions">{canManage && activationMode === "explicit" && !editing ? editAction : null}{createAction}</div></div>
    {matrix.issue ? <p className="canonical-error" role="alert" data-anomaly-code={matrix.issue.code}>{matrix.issue.message}</p> : null}
    {error ? <p className="canonical-error" role="alert" ref={errorRef} tabIndex={-1}>{error}{existingDrawing?.detailHref && <button type="button" className="ghost-button" onClick={() => onOpenDrawing(existingDrawing.detailHref!)}>查看 {existingDrawing.number}</button>}</p> : null}
    {matrix.rootId ? <RelationMatrixTable rootCode={matrix.rootCode} drawings={matrix.drawings.map((item) => ({ ...item, targetId: item.id })) as RelationMatrixIdentity[]} parts={matrix.parts.map((item) => ({ ...item, targetId: item.id })) as RelationMatrixIdentity[]} matrix={cells} editable={editReady && saveState === "idle"} dirtyKeys={dirtyKeys} onChange={handleChange} onOpenDrawing={onOpenDrawing} onOpenPart={onOpenPart} onSelectPart={onSelectPart} activeTarget={activeTarget} /> : matrix.issue ? null : <p className="pdm-relation-empty-line">目前尚未建立圖料根號，暫無可顯示的關聯矩陣。</p>}
    {editReady && (changes.length > 0 || saveState !== "idle") ? <div className={`canonical-matrix-actions is-${saveState}`} data-save-state={saveState}>
      {saveState === "idle" ? <>
        {externalSave ? null : <button type="button" className="primary-button" disabled={!changes.length} onClick={() => void save()}>儲存關聯</button>}
        <button type="button" className="secondary-button" onClick={cancel}>取消</button>
        <span role="status">已變更 {changes.length} 格</span>
      </> : recoveryActionLabel ? <button type="button" className="primary-button" onClick={handleRecovery}>{recoveryActionLabel}</button> : <LoadingIndicator>{saveState === "saving" ? "正在儲存…" : saveState === "readback" ? "正在確認儲存結果…" : "正在載入最新資料…"}</LoadingIndicator>}
    </div> : null}
  </section>;
}
