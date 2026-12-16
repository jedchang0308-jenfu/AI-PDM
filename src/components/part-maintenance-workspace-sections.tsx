"use client";

import type { PartWorkEdit } from "@/lib/workbench-edit-contract";
import { nestedErrorMessage } from "@/lib/pdm-workbench-response";
import { pdmPermissionFetch as fetch } from "@/lib/pdm-permission-client";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { CanonicalPartPreviewSection } from "@/components/canonical-part-preview-section";
import { CanonicalRelationMatrixSection } from "@/components/canonical-relation-matrix-section";
import { CanonicalPartAttachmentManager } from "@/components/canonical-part-attachment-manager";
import { LoadingIndicator } from "@/components/loading-indicator";
import type { CanonicalWorkbenchDetailDto, CanonicalPartDetailPresentation } from "@/lib/pdm-canonical-workbench-contract";

type DetailResponse = CanonicalWorkbenchDetailDto;


export function PartMaintenanceWorkspaceSections({
  partId,
  partNumber,
  sourceRowKey,
  attachmentsReadonly,
  attachmentHeaders,
  sourcePartWorkId,
  partEditors,
  contractToken,
  returnTo,
  tab,
  onDirtyChange,
  saveRef,
  onNavigate
}: {
  partId: string;
  partNumber: string;
  sourceRowKey: string;
  attachmentsReadonly?: boolean;
  sourcePartWorkId?: string;
  partEditors?: (partIds: string[]) => Record<string, PartWorkEdit>;
  attachmentHeaders?: () => Record<string, string>;
  contractToken: string;
  returnTo: string;
  tab: "maintenance";
  onDirtyChange?: (dirty: boolean) => void;
  saveRef?: Ref<() => Promise<boolean>>;
  onNavigate?: (href: string) => void;
}) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [error, setError] = useState("");
  const [relationDirty, setRelationDirty] = useState(false);
  const [attachmentDirty, setAttachmentDirty] = useState(false);
  const relationSave = useRef<(() => Promise<boolean>) | null>(null);
  const attachmentSave = useRef<(() => Promise<boolean>) | null>(null);
  useImperativeHandle(saveRef, () => async () => {
    if (attachmentDirty && !await attachmentSave.current?.()) return false;
    return !relationDirty || Boolean(await relationSave.current?.());
  }, [attachmentDirty, relationDirty]);
  const requestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const endpoint = useMemo(() => `/api/parts/workbench/${encodeURIComponent(sourceRowKey)}`, [sourceRowKey]);
  const load = useCallback(async (): Promise<boolean> => {
    const requestId = ++requestRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus("loading"); setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
      const body = await response.json().catch(() => null) as DetailResponse | { error?: unknown } | null;
      if (requestId !== requestRef.current) return false;
      if (!response.ok) throw new Error(nestedErrorMessage(body, "料號維護資料目前無法載入。"));
      const result = body as DetailResponse;
      if (result.data.row.entityType !== "part" || result.data.row.entityId !== partId || result.data.presentation.kind !== "part") throw new Error("料號明細範圍已變更，請重新載入工作台。");
      if (result.data.presentation.kind === "part" && result.data.presentation.relationMatrix.rootId) {
        const matrixResponse = await fetch(`/api/pdm/relations/${encodeURIComponent(result.data.presentation.relationMatrix.rootId)}/matrix?surface=work${sourcePartWorkId ? "&workId=" + encodeURIComponent(sourcePartWorkId) : ""}`,
          { cache: "no-store", signal: controller.signal });
        const matrixBody = await matrixResponse.json().catch(() => null);
        if (!matrixResponse.ok || !matrixBody?.data?.matrixEtag) throw new Error("料號關聯目前無法載入，請重新整理。");
        result.data.presentation.relationMatrix = matrixBody.data;
      }
      if (requestId !== requestRef.current) return false;
      setDetail(result); setStatus("ready");
      return true;
    } catch (loadError) {
      if (loadError instanceof Error && loadError.name === "AbortError") return false;
      if (requestId !== requestRef.current) return false;
      setError(loadError instanceof Error ? loadError.message : "料號維護資料目前無法載入。");
      setStatus("error");
      return false;
    } finally { if (requestId === requestRef.current) abortRef.current = null; }
  }, [endpoint, partId, sourcePartWorkId]);
  useEffect(() => {
    void load();
    return () => { requestRef.current += 1; abortRef.current?.abort(); abortRef.current = null; };
  }, [load]);
  useEffect(() => { onDirtyChange?.(relationDirty || attachmentDirty); }, [attachmentDirty, onDirtyChange, relationDirty]);

  if (status === "loading") return <p className="canonical-drawer-message"><LoadingIndicator>正在載入指定料號維護資料…</LoadingIndicator></p>;
  if (status === "error" || !detail) return <div className="canonical-error" role="alert"><span>{error || "料號維護資料目前無法載入。"}</span><button type="button" className="secondary-button" onClick={() => void load()}>重新載入</button></div>;
  const presentation = detail.data.presentation as CanonicalPartDetailPresentation;
  const partRelationCanManage = !attachmentsReadonly && detail.data.row.entityType === "part"
    && detail.data.row.actions.some((action) => action.key === "edit");
  const safeReturn = returnTo || "/parts";
  return <div className="part-maintenance-workspace-sections" data-part-maintenance-tab={tab}>
    {presentation.preview ? <CanonicalPartPreviewSection partNumber={partNumber} preview={presentation.preview} control={presentation.previewSourceControl} mode={attachmentsReadonly ? "readonly" : "manage"} editHeaders={attachmentHeaders} className="part-maintenance-section part-maintenance-preview" onCommitted={() => void load()} /> : null}
    <section className="part-maintenance-section part-maintenance-attachments" data-section="part-attachments"><div className="canonical-drawer-section-heading"><h3>附件</h3></div><CanonicalPartAttachmentManager partNumber={partNumber} readonly={attachmentsReadonly} editHeaders={attachmentHeaders} returnTo={safeReturn} embedded saveRef={attachmentSave} onDirtyChange={setAttachmentDirty} /></section>
    <CanonicalRelationMatrixSection saveRef={relationSave} sourcePartWorkId={sourcePartWorkId} partEditors={partEditors} matrix={presentation.relationMatrix} contractToken={detail.meta.contractToken || contractToken} className="part-maintenance-section part-maintenance-relation" mode={partRelationCanManage ? "manage" : "readonly"} activationMode="immediate" onReloadRequested={load} onSaved={() => { setRelationDirty(false); void load(); }} onDirtyChange={setRelationDirty} onOpenDrawing={onNavigate ?? (href => window.location.assign(href))} onOpenPart={onNavigate ?? (href => window.location.assign(href))} />
  </div>;
}
