"use client";

import { memo, useEffect, useRef, useState } from "react";
import { CanonicalPreviewMedia } from "@/components/canonical-preview-media";
import { LoadingIndicator } from "@/components/loading-indicator";
import type { CanonicalWorkbenchRowDto } from "@/lib/pdm-canonical-workbench-contract";
import type { CanonicalPreviewProjection } from "@/lib/pdm-canonical-preview";

export function previewText(preview: CanonicalPreviewProjection) {
  if (preview.state === "ready") return "";
  if (preview.state === "pending") return "預覽建立中";
  if (preview.state === "delayed") return "預覽服務未回應";
  if (preview.state === "failed" || preview.state === "unavailable") return "預覽暫時無法顯示";
  if (preview.state === "missing") return "無 3D 預覽";
  return "預覽暫時無法顯示";
}

export function stateLabel(preview: CanonicalPreviewProjection) {
  if (preview.state === "ready") return "預覽已就緒";
  return previewText(preview);
}

type ThumbnailProps = {
  preview: CanonicalPreviewProjection;
  density: "gallery" | "inline";
};

export function CanonicalPreviewThumbnail({ preview, density }: {
  preview: CanonicalPreviewProjection | null | undefined;
  density: ThumbnailProps["density"];
}) {
  if (preview) return <ProjectedThumbnail preview={preview} density={density} />;
  return <span className={`canonical-preview-thumbnail is-${density}`}>
    <span className="canonical-preview-placeholder">{preview === null ? "預覽無法載入" : "正在載入預覽"}</span>
  </span>;
}

function ProjectedThumbnail({ preview, density }: ThumbnailProps) {
  const [mediaFailed, setMediaFailed] = useState(false);
  const [hasEnteredLoadRange, setHasEnteredLoadRange] = useState(false);
  const thumbnailRef = useRef<HTMLSpanElement>(null);
  const mediaIdentity = `${preview.state}|${preview.media?.href ?? ""}`;
  useEffect(() => { setMediaFailed(false); }, [mediaIdentity]);
  const failedPreview = mediaFailed ? { ...preview, state: "unavailable" as const, media: null } : preview;
  const ready = failedPreview.state === "ready" && Boolean(failedPreview.media);
  useEffect(() => {
    if (!ready || hasEnteredLoadRange) return;
    const thumbnail = thumbnailRef.current;
    if (!thumbnail) return;
    if (typeof IntersectionObserver === "undefined") {
      setHasEnteredLoadRange(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting || entry.intersectionRatio > 0)) setHasEnteredLoadRange(true);
    }, { rootMargin: "200px 0px", threshold: 0 });
    observer.observe(thumbnail);
    return () => observer.disconnect();
  }, [hasEnteredLoadRange, ready]);
  const accessibleName = `${failedPreview.sourceLabel}，${stateLabel(failedPreview)}`;
  return <span
    ref={thumbnailRef}
    className={`canonical-preview-thumbnail is-${density}`}
    role="img"
    aria-label={accessibleName}
    data-canonical-inline-preview={density === "inline" ? "true" : undefined}
    data-preview-state={failedPreview.state}
    onErrorCapture={(event) => {
      if (event.target instanceof HTMLImageElement) setMediaFailed(true);
    }}
  >
    {ready && hasEnteredLoadRange && failedPreview.media ? <CanonicalPreviewMedia media={{ ...failedPreview.media, title: failedPreview.sourceLabel, alt: failedPreview.alt }} interactive={false} compact /> : <span className={`canonical-preview-placeholder is-${failedPreview.state}`}><span className="canonical-preview-placeholder-content">{failedPreview.state === "pending" || failedPreview.state === "delayed" ? <span className="canonical-preview-progress" aria-hidden="true" /> : null}<span>{previewText(failedPreview)}</span></span></span>}
  </span>;
}

export function CanonicalEntityPreviewGallery({
  rows,
  previewByRowKey,
  selectedKey,
  loading,
  onSelect,
  onOpen,
  onCloseDetail
}: {
  rows: readonly CanonicalWorkbenchRowDto[];
  previewByRowKey: Record<string, CanonicalPreviewProjection | null>;
  selectedKey: string | null;
  loading: boolean;
  onSelect: (row: CanonicalWorkbenchRowDto) => void;
  onOpen: (row: CanonicalWorkbenchRowDto) => void;
  onCloseDetail: () => void;
}) {
  const indexOf = (target: EventTarget) => Number((target as Element).closest("button")?.dataset.index);
  return <div className="canonical-preview-gallery"
    onClick={event => {
      const row = rows[indexOf(event.target)];
      if (row) { onSelect(row); onOpen(row); }
    }}
    onKeyDown={event => {
      const index = indexOf(event.target), row = rows[index];
      if (!row) return;
      const steps: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 4, PageUp: -4, Home: -rows.length, End: rows.length };
      const step = steps[event.key];
      if (typeof step === "number") {
        event.preventDefault();
        const next = Math.max(0, Math.min(rows.length - 1, index + step));
        onSelect(rows[next]);
        event.currentTarget.querySelector<HTMLButtonElement>(`button[data-index="${next}"]`)?.focus();
      } else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(row); }
      else if (event.key === "Escape") { event.preventDefault(); onCloseDetail(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") void navigator.clipboard?.writeText(row.code);
    }} role="grid" aria-label="工作台預覽圖" aria-busy={loading} aria-keyshortcuts="ArrowRight ArrowLeft ArrowDown ArrowUp Home End PageUp PageDown Enter Space Escape">
    {loading && rows.length === 0 ? <p className="canonical-empty"><LoadingIndicator>正在載入預覽圖…</LoadingIndicator></p> : null}
    {!loading && rows.length === 0 ? <p className="canonical-empty">沒有符合條件的資料</p> : null}
    {rows.map((row, index) => <PreviewCard key={row.rowKey} row={row} index={index} preview={previewByRowKey[row.rowKey]}
      selected={selectedKey === row.rowKey} tabStop={selectedKey === row.rowKey || (!selectedKey && index === 0)} />)}
  </div>;
}

const PreviewCard = memo(function PreviewCard({ row, index, preview, selected, tabStop }: {
  row: CanonicalWorkbenchRowDto; index: number; preview?: CanonicalPreviewProjection | null; selected: boolean; tabStop: boolean;
}) {
  const state = preview?.state ?? (preview === null ? "load-error" : "loading");
  const isInProgress = state === "loading" || state === "pending" || state === "delayed";
  const accessibleState = preview ? stateLabel(preview) : preview === null ? "預覽無法載入" : "正在載入預覽";
  const sourceIdentity = preview?.sourceDrawingNumber
    ? `${preview.sourceLabel}，${preview.sourceDrawingNumber}${preview.sourceRevision ? `，${preview.sourceRevision}` : ""}`
    : preview?.sourceLabel;
  const accessibleName = [row.code, row.name, sourceIdentity, row.layerLabel, row.handlingLabel, accessibleState].filter(Boolean).join("，");
  return <button
    data-index={index}
    type="button"
    className={`canonical-preview-card${selected ? " is-selected" : ""}`}
    data-canonical-preview-card="true"
    data-row-key={row.rowKey}
    data-preview-state={state}
    aria-label={accessibleName}
    aria-pressed={selected}
    aria-busy={isInProgress ? "true" : undefined}
    tabIndex={tabStop ? 0 : -1}
  >
    <span className="canonical-preview-media">
      <CanonicalPreviewThumbnail preview={preview} density="gallery" />
    </span>
    <span className="canonical-preview-card-body">
      <span className="canonical-preview-card-heading">
        <strong>{row.code}</strong>
        <span className={`canonical-layer is-${row.layer}`}>{row.layerLabel}</span>
        <span className="canonical-preview-card-name" title={row.name || undefined}>{row.name || "—"}</span>
      </span>
      {preview?.sourceDrawingNumber && preview.sourceDrawingNumber !== row.code && (
        <span className="canonical-preview-card-source">{preview.sourceDrawingNumber}{preview.sourceRevision ? ` · ${preview.sourceRevision}` : ""}</span>
      )}
      <span className="canonical-preview-card-meta"><span className={`canonical-handling is-${row.handling}`}>{row.handlingLabel}</span></span>
    </span>
  </button>;
});
