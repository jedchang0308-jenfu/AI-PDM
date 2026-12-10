"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { DrawingAssemblyPackagePanel } from "./drawing-assembly-package-panel";
import { usePdmPermissions } from "@/components/pdm-permission-provider";
import { LoadingIndicator } from "@/components/loading-indicator";
import { pdmPermissionFetch as fetch } from "@/lib/pdm-permission-client";
import { errorMessage, readJson } from "@/lib/pdm-workbench-response";
import { DrawingDetailPreview, type DrawingDetailPreviewCard } from "@/components/drawing-detail-preview";
import { isPdfPreviewSlot, type DrawingPreviewSlotModel } from "@/lib/pdm-entity-detail-contract";
import { PdmEntityDetailDrawer } from "@/components/pdm-entity-detail-drawer";
import { CanonicalPartPreviewSection } from "@/components/canonical-part-preview-section";
import { CanonicalRelationMatrixSection } from "@/components/canonical-relation-matrix-section";
import { WorkbenchDeleteAction } from "@/components/draft-numbering-delete-action";
import { DrawingWorkSubmitAction } from "./drawing-work-submit-action";
import type { PartPreviewMutationResult } from "@/lib/pdm-part-preview";
import type { CanonicalWorkbenchDetailDto, CanonicalWorkbenchRowDto, CanonicalWorkbenchAction, CanonicalDetailReadModelRow } from "@/lib/pdm-canonical-workbench-contract";

type Detail = CanonicalWorkbenchDetailDto;

type HistoryRevisionDetail = {
  data: {
    revision: { revision: string; lifecycleState: string };
    previews?: [DrawingPreviewSlotModel, DrawingPreviewSlotModel];
    files: Array<{ id: string; role: string; displayName: string; fileName: string; mimeType: string; fileSize: number; contentHash: string; downloadHref: string; isPrimary: boolean }>;
  };
  meta: { readOnly: true };
};

function DetailFields({ fields }: { fields: Detail["data"]["presentation"]["fields"] }) {
  if (!fields.length) return <p className="canonical-empty">無資料</p>;
  return <dl className="canonical-field-grid">{fields.map((field) => <div key={field.key}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>;
}

function DetailReadModelRows({ rows }: { rows: CanonicalDetailReadModelRow[] }) {
  return <div className="canonical-detail-read-model-rows">
    <div className="canonical-detail-read-model-header" aria-hidden="true"><span>欄位</span><span>值</span><span /></div>
    {rows.map((row) => <details className="canonical-detail-read-model-row" key={row.key}>
      <summary>
        <span className="canonical-detail-read-model-label">{row.label}</span>
        <strong className="canonical-detail-read-model-value">{row.value}</strong>
        <span className="canonical-detail-read-model-toggle" aria-hidden="true">⌄</span>
      </summary>
      {row.details.length ? <dl className="canonical-detail-read-model-details">{row.details.map((detail) => <div key={`${row.key}-${detail.label}`}><dt>{detail.label}</dt><dd>{detail.value}</dd></div>)}</dl> : null}
    </details>)}
  </div>;
}

function DetailRecognitionSections({ detail }: { detail: Detail }) {
  const recognition = detail.data.presentation.recognition;
  const sections = detail.data.presentation.kind === "part"
    ? [
        { key: "part-attributes", title: "料號屬性", rows: recognition.partAttributes },
        { key: "controlled-notes", title: "受控註記", rows: recognition.controlledNotes },
        { key: "engineering-evidence", title: "辨識證據", rows: recognition.engineeringEvidence }
      ]
    : [
        { key: "revision-metadata", title: "版次資料", rows: recognition.revisionMetadata },
        { key: "controlled-notes", title: "受控註記", rows: recognition.controlledNotes },
        { key: "engineering-evidence", title: "辨識證據", rows: recognition.engineeringEvidence }
      ];
  return <>{sections.filter((section) => section.rows.length > 0).map((section) => <section className="canonical-recognition-section" data-section={section.key} key={section.key}>
    <h3>{section.title}</h3>
    <DetailReadModelRows rows={section.rows} />
  </section>)}</>;
}

export function DrawingCanonicalPreview({ previews }: { previews: [DrawingPreviewSlotModel, DrawingPreviewSlotModel] }) {
  const cards: DrawingDetailPreviewCard[] = (previews ?? []).map((preview) => ({
    kind: preview.kind,
    title: preview.title,
    fileName: preview.fileName,
    state: preview.state === "queued" || preview.state === "running" ? "pending" : preview.state,
    stateTitle: preview.stateTitle,
    stateText: preview.stateText,
    actions: preview.downloadHref ? <a className="secondary-button" href={preview.downloadHref} download aria-label={`下載原檔 ${preview.fileName ?? preview.title}`}>下載原檔</a> : undefined,
    media: preview.mediaHref ? {
      href: preview.mediaHref,
      mode: preview.kind === "three-d" ? "image" : "document",
      title: preview.title,
      alt: preview.fileName ?? preview.title,
      fullPdf: isPdfPreviewSlot(preview)
    } : undefined
  }));
  return <DrawingDetailPreview cards={cards} title={null} showHeader={false} dataSection="canonical-drawing-preview" />;
}

function DrawingHistoryRevision({ drawingId, revisionId, available, onBack }: { drawingId: string; revisionId: string; available: boolean; onBack: () => void }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<HistoryRevisionDetail | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    void fetch(`/api/numbering/drawings/${encodeURIComponent(drawingId)}/history/${encodeURIComponent(revisionId)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await readJson(response);
        if (!response.ok) throw new Error(errorMessage(body, "歷史版次載入失敗"));
        setData(body as HistoryRevisionDetail);
      })
      .catch((requestError: unknown) => { if (!(requestError instanceof Error && requestError.name === "AbortError")) setError(requestError instanceof Error ? requestError.message : "歷史版次載入失敗"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [drawingId, revisionId]);
  const title = available ? "目前可用版" : "歷史版次明細";
  return <section className="canonical-history-detail" aria-label={title}>
    <div className="canonical-drawer-section-heading"><h3>{title}</h3><button type="button" className="secondary-button" onClick={onBack}>返回版次清單</button></div>
    {loading ? <p className="canonical-drawer-message"><LoadingIndicator>正在載入指定版次…</LoadingIndicator></p> : error ? <p className="canonical-error" role="alert">{error}</p> : data ? <>
      <p className="canonical-history-readonly">唯讀 · {data.data.revision.revision}</p>
      {data.data.previews ? <DrawingCanonicalPreview previews={data.data.previews} /> : null}
      <DrawingDrawerFiles
        files={data.data.files.map(file => ({ ...file, name: file.displayName || file.fileName }))}
        assemblyBase={`/api/numbering/drawings/${encodeURIComponent(drawingId)}/history/${encodeURIComponent(revisionId)}/assembly-package`}
        frozen
      />
    </> : null}
  </section>;
}

function DrawingDrawerFiles({ files, assemblyBase, frozen }: {
  files: Array<{ id: string; name: string; downloadHref: string }>;
  assemblyBase?: string;
  frozen: boolean;
}) {
  const [openFileId, setOpenFileId] = useState<string | null>(null);
  const [downloadTarget, setDownloadTarget] = useState<HTMLSpanElement | null>(null);
  return <section>
    <h3>圖面檔案</h3>
    {files.length ? <ul className="canonical-record-list">{files.map(file => {
      const canOpen = Boolean(assemblyBase) && /\.sldasm$/i.test(file.name);
      const open = canOpen && openFileId === file.id;
      const relationId = `canonical-assembly-relation-${file.id}`;
      return <li className="canonical-record canonical-drawing-file-record" key={file.id}>
        <div className="canonical-file-record">
          <div className="canonical-drawing-file-name">
            <span className="canonical-file-name" title={file.name}>{file.name}</span>
            {canOpen && <button type="button" className="secondary-button" aria-expanded={open}
              aria-controls={open ? relationId : undefined} onClick={() => setOpenFileId(open ? null : file.id)}>
              組立圖關聯
            </button>}
          </div>
          <div className="canonical-drawing-file-actions">
            <a className="canonical-file-download" href={file.downloadHref} download={file.name} aria-label={`下載 ${file.name}`}>
              <Download size={15} aria-hidden="true" />{canOpen ? "下載原檔" : "下載"}
            </a>
            {open && <span ref={setDownloadTarget} className="dev129-download-slot" />}
          </div>
        </div>
        {open && assemblyBase && <section id={relationId} className="canonical-drawer-assembly" aria-label="組立圖關聯（唯讀）">
          <DrawingAssemblyPackagePanel base={assemblyBase} frozen={frozen} fileBindingId={file.id} downloadTarget={downloadTarget} />
        </section>}
      </li>;
    })}</ul> : <p className="canonical-empty">此版次沒有可讀檔案。</p>}
  </section>;
}

function AttachmentManagementAction({ allowed, onClick }: { allowed: boolean; onClick: () => void }) {
  const { state } = usePdmPermissions();
  if (!allowed && state.kind !== "loading" && state.kind !== "unavailable") return null;
  return <button type="button" className="secondary-button" disabled={!allowed}
    aria-busy={state.kind === "loading" ? true : undefined} onClick={onClick}>管理附件</button>;
}

export function CanonicalWorkbenchDrawer({ detail, loading, error, width, canManageAttachments, historyRevisionId, onHistoryRevisionChange, onStartResize, onClose, onAction, onManageAttachments, onPartPreviewCommitted, onBeforeCreate, onOpenMatrixDrawing, onOpenMatrixPart, onDeleteWork, onDraftBundleDeleted }: {
  detail: Detail | null; loading: boolean; error: string; onClose: () => void;
  width: number; onStartResize: (clientX: number) => void;
  canManageAttachments: boolean;
  historyRevisionId: string | null;
  onHistoryRevisionChange: (revisionId: string | null) => void;
  onAction: (row: CanonicalWorkbenchRowDto, action: CanonicalWorkbenchAction) => void;
  onManageAttachments: (row: CanonicalWorkbenchRowDto) => void;
  onPartPreviewCommitted: (row: CanonicalWorkbenchRowDto, result: PartPreviewMutationResult) => void;
  onBeforeCreate: () => boolean;
  onOpenMatrixDrawing: (detailHref: string) => void;
  onOpenMatrixPart: (detailHref: string) => void;
  onDeleteWork: (row: CanonicalWorkbenchRowDto, href: string) => Promise<string | null>;
  onDraftBundleDeleted: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const presentation = detail?.data.presentation;
  const relationMatrix = presentation?.relationMatrix;
  useEffect(() => { setSubmitting(false); }, [detail?.data.row.rowKey]);
  const row = detail?.data.row;
  const assemblySource = presentation?.kind === "drawing" ? presentation.assemblyReadSource : undefined;
  const assemblySourceId = assemblySource ? encodeURIComponent(assemblySource.id) : "";
  const assemblyBase = assemblySource?.kind === "work"
    ? `/api/pdm/drawing-revision-works/${assemblySourceId}/assembly-packages`
    : assemblySource?.kind === "review" ? `/api/pdm/review-requests/${assemblySourceId}/assembly-package`
    : assemblySource?.kind === "revision" && row
      ? `/api/numbering/drawings/${encodeURIComponent(row.entityId)}/history/${assemblySourceId}/assembly-package` : undefined;
  const available = row?.drawingVersions?.available;
  const selectedAvailable = Boolean(historyRevisionId && available?.id === historyRevisionId);
  const selectedVersionLabel = selectedAvailable ? available?.label : presentation?.kind === "drawing"
    ? presentation.history.find((version) => version.id === historyRevisionId)?.revision : undefined;
  const history = presentation?.kind === "drawing"
    ? presentation.history.filter((version) => version.id !== available?.id)
    : [];
  const submitAction = row?.entityType === "drawing" && !historyRevisionId ? row.actions.find(action => action.key === "submit_work") : null;
  const footerActions = row?.actions.filter((action) => action.key !== "edit_relation_matrix" && action.key !== "cancel_work" && action.key !== "submit_work") ?? [];
  const partPrimaryActions = footerActions.filter((action) => action.key === "edit" || action.key === "create_change" || action.key === "review");
  const partLifecycleActions = footerActions.filter((action) => !partPrimaryActions.includes(action));
  const renderAction = (action: CanonicalWorkbenchAction) => <button key={action.key} type="button"
    disabled={submitting}
    className={action.key === "void_rd" || action.key === "edit" && submitAction ? "secondary-button" : "primary-button"}
    onClick={() => { if (row) onAction(row, action); }}>{action.key === "edit" ? "編輯" : action.label}</button>;
  const cancelHref = row?.actions.find((action) => action.key === "cancel_work")?.href;
  const workBlockedReason = cancelHref ? null : row?.handling === "owner"
    ? "只有具備取消權限的負責人或授權人員可以捨棄此版的修改。"
    : row?.dataState === "reviewing" ? "此版正在審核中，無法捨棄未核准的修改。"
    : row?.dataState === "publishing" ? "此版正在發行，無法捨棄未核准的修改。"
    : row?.handling === "none" ? "此版沒有可捨棄的未核准修改。"
    : row?.blockerReason || "此版目前的工作狀態不允許捨棄修改。";
  const rootCode = relationMatrix?.rootCode || null;
  const deleteAction = row && (row.entityType === "drawing" || row.entityType === "part")
    ? <WorkbenchDeleteAction key={row.rowKey + ":" + (rootCode ?? "") + ":" + (historyRevisionId ?? "")}
      code={row.code} entityType={row.entityType} version={row.layerLabel} rootCode={rootCode}
      disabled={submitting}
      workBlockedReason={workBlockedReason}
      permanentBlockedReason={rootCode ? null : "找不到圖料根號，無法確認永久刪除範圍。"}
      onBeforeDelete={onBeforeCreate}
      onDeleteWork={() => cancelHref ? onDeleteWork(row, cancelHref) : Promise.resolve("目前無法捨棄此版的修改。")}
      onPermanentDeleted={onDraftBundleDeleted} />
    : null;
  const footer = footerActions.length || deleteAction ? <div className="canonical-drawer-actions">
    {row?.entityType === "drawing" ? footerActions.filter(action => action.key === "edit").map(renderAction) : null}
    {deleteAction}
    {(row?.entityType === "part" ? partPrimaryActions : footerActions.filter(action => action.key !== "edit")).map(renderAction)}
    {submitAction?.href && row ? <DrawingWorkSubmitAction key={row.rowKey} drawingId={row.entityId} submitHref={submitAction.href}
      disabled={submitting} onBeforeSubmit={onBeforeCreate} onBusyChange={setSubmitting} onSubmitted={onDraftBundleDeleted} /> : null}
    {row?.entityType === "part" && partLifecycleActions.length > 0
      ? <details className="canonical-drawer-more-actions"><summary className="secondary-button">更多操作</summary><div>{partLifecycleActions.map(renderAction)}</div></details>
      : null}
  </div> : undefined;
  return <PdmEntityDetailDrawer
    open
    width={width}
    ariaLabel="工作台明細"
    title={detail?.data.row.code ?? "明細"}
    subtitle={detail?.data.row.name || undefined}
    status={historyRevisionId ? selectedVersionLabel : detail ? <span className="canonical-status-pair"><span className={`canonical-layer is-${detail.data.row.layer}`}>{detail.data.row.layerLabel}</span><span className={`canonical-handling is-${detail.data.row.handling}`}>{detail.data.row.handlingLabel}</span></span> : undefined}
    footer={historyRevisionId ? undefined : footer}
    entityType={detail?.data.row.entityType}
    entityCode={detail?.data.row.code}
    sourceContext="canonical-workbench"
    detailFamily="canonical"
    resizeLabel="調整明細欄寬度"
    resizeTitle="拖拉調整明細欄寬度"
    keepOpenSelector="[data-canonical-workbench-row='true'], [data-canonical-preview-card='true'], .canonical-modal"
    onStartResize={onStartResize}
    onClose={onClose}
  >
    {loading ? <p className="canonical-drawer-message"><LoadingIndicator>正在載入明細…</LoadingIndicator></p> : error ? <p className="canonical-error" role="alert">{error}</p> : detail && presentation ? <div className="pdm-entity-drawer-body canonical-drawer-body" inert={submitting}>
      {historyRevisionId && presentation.kind === "drawing" ? <DrawingHistoryRevision
        key={historyRevisionId}
        drawingId={presentation.history.find((version) => version.id === historyRevisionId)?.drawingId ?? detail.data.row.entityId}
        revisionId={historyRevisionId}
        available={selectedAvailable}
        onBack={() => onHistoryRevisionChange(null)}
      /> : <>
       <section><h3>目前資料</h3><DetailFields fields={presentation.fields} /></section>
       {presentation.kind === "part" && Boolean(presentation.approvedDrawingUsage?.length) && <section>
         <h3>製造依據圖版</h3>
         <ul>{presentation.approvedDrawingUsage?.map(usage => <li key={usage.revisionId}>
           {usage.href ? <a href={usage.href}>{usage.drawingNumber} · 正式版 {usage.revision}</a>
             : <span>{usage.drawingNumber} · 正式版 {usage.revision}</span>}
         </li>)}</ul>
       </section>}
       {detail.data.sectionsPending ? <p role="status"><LoadingIndicator>補充資料載入中…</LoadingIndicator></p> : null}
       {detail.data.sectionsError ? <p role="alert">{detail.data.sectionsError}</p> : null}
       <DetailRecognitionSections detail={detail} />
       {presentation.kind === "drawing" ? <DrawingCanonicalPreview previews={presentation.previews} /> : null}
      {presentation.kind === "part" && presentation.preview ? <CanonicalPartPreviewSection
        partNumber={detail.data.row.code}
        preview={presentation.preview}
        control={presentation.previewSourceControl}
        mode="readonly"
        onCommitted={(result) => onPartPreviewCommitted(detail.data.row, result)}
      /> : null}
      {presentation.kind === "part" ? <section data-section="part-attachments"><div className="canonical-drawer-section-heading"><h3>附件</h3><AttachmentManagementAction allowed={canManageAttachments} onClick={() => onManageAttachments(detail.data.row)} /></div>{presentation.files.length ? <ul className="canonical-record-list">{presentation.files.map((file) => <li className="canonical-record canonical-file-record" key={file.id}><span className="canonical-file-name">{file.name}</span><a className="canonical-file-download" href={file.downloadHref} download={file.name} aria-label={`下載 ${file.name}`} title={`下載 ${file.name}`}><Download size={15} aria-hidden="true" /><span>下載</span></a></li>)}</ul> : <p className="canonical-empty">尚無附件</p>}</section> : presentation.files.length ? (
        <DrawingDrawerFiles key={assemblyBase ?? detail.data.row.rowKey} files={presentation.files}
          assemblyBase={assemblyBase} frozen={assemblySource?.kind !== "work"} />
      ) : null}
      {!detail.data.sectionsPending && !detail.data.sectionsError && (presentation.kind === "drawing" || presentation.kind === "part") ? <>
        <CanonicalRelationMatrixSection
        matrix={presentation.relationMatrix}
        contractToken={detail.meta.contractToken}
        mode="readonly"
        onOpenDrawing={onOpenMatrixDrawing}
        onOpenPart={onOpenMatrixPart}
      /></> : null}
      {detail.data.row.handling === "blocked" ? <section className="canonical-blocker"><h3>受阻資訊</h3><p>{detail.data.row.blockerReason || "請系統管理員處理"}</p></section> : null}
      {!detail.data.sectionsPending && !detail.data.sectionsError && presentation.kind === "drawing" ? <section>
        <h3>歷史版次清單</h3>
        {history.length ? <ul className="canonical-record-list">{history.map((version) =>
          <li className="canonical-record" key={version.id}>
            <button type="button" className="canonical-history-open" onClick={() => onHistoryRevisionChange(version.id)}>
              <strong>{version.layerLabel} {version.revision}</strong><span>開啟指定版次</span>
            </button>
          </li>
        )}</ul> : <p className="canonical-empty">目前沒有歷史版次</p>}
      </section> : null}
      </>}
      {historyRevisionId && presentation.kind === "drawing" ? detail.data.sectionsPending
        ? <p role="status"><LoadingIndicator>圖料關聯載入中…</LoadingIndicator></p>
        : detail.data.sectionsError ? <p role="alert">{detail.data.sectionsError}</p>
        : <CanonicalRelationMatrixSection
          matrix={presentation.relationMatrix}
          heading={`${presentation.relationMatrix.rootCode} 目前圖料關聯`}
          contractToken={detail.meta.contractToken}
          mode="readonly"
          onOpenDrawing={onOpenMatrixDrawing}
          onOpenPart={onOpenMatrixPart}
        /> : null}
    </div> : null}
  </PdmEntityDetailDrawer>;
}
