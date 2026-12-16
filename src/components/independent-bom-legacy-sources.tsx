"use client";
import { useEffect, useRef, useState } from "react";
import { PartLookup } from "@/components/part-number-lookup";
import { bomRequest } from "@/lib/independent-bom/client";
import type { BomLegacyPage, BomLegacyPreview, LegacySelection } from "@/lib/independent-bom/legacy";
import type { BomPart, BomViewSelector } from "@/lib/independent-bom/contract";
import styles from "./independent-bom-workspace.module.css";

export function IndependentBomLegacyPicker({ selection, initialMother, canCreate, onOpen }: {
  selection: LegacySelection; initialMother?: BomPart; canCreate: boolean; onOpen: (bomId: string, selector: BomViewSelector) => void;
}) {
  const [preview, setPreview] = useState<BomLegacyPreview | null>(null), [mother, setMother] = useState<BomPart | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const attempts = useRef(new Map<string, string>());
  const { sourceId, sourceVersion, configuration } = selection;
  useEffect(() => {
    const abort = new AbortController(); setPreview(null); setError("");
    void bomRequest<BomLegacyPreview>(`/api/pdm/boms/legacy-sources/${encodeURIComponent(sourceId)}/${sourceVersion}?` + new URLSearchParams({ configuration }), { signal: abort.signal })
      .then(value => { if (!abort.signal.aborted) { setPreview(value); setMother(initialMother ?? value.mother); } })
      .catch(reason => { if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : "無法查看原草稿"); });
    return () => abort.abort();
  // Re-selecting a mother changes only this explicit adoption choice.
  }, [sourceId, sourceVersion, configuration, initialMother]);
  async function adopt() {
    if (!preview || !mother || busy) return;
    const body = { motherPartId: mother.partId, configuration, sourceToken: preview.sourceToken }, fingerprint = JSON.stringify(body);
    if (!attempts.current.has(fingerprint)) attempts.current.set(fingerprint, crypto.randomUUID());
    setBusy(true); setError("");
    try {
      const result = await bomRequest<{ bomId: string; workId: string }>(`/api/pdm/boms/legacy-sources/${encodeURIComponent(sourceId)}/${sourceVersion}/adopt`, {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": attempts.current.get(fingerprint)! }, body: JSON.stringify(body) });
      onOpen(result.bomId, { kind: "work", id: result.workId });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "尚未承接，原草稿已保留"); }
    finally { setBusy(false); }
  }
  return <section className={styles.legacy} aria-label="原組態草稿">
    {error && <p className={styles.missing} role="alert">{error}</p>}
    {preview && <>
      <p>原草稿 · 圖版 {preview.source.revisionLabel} · 模型組態：{configuration}</p>
      <details><summary>查看原用料與人工更正</summary>{preview.lines.map(line => <div key={line.key} className={styles.cadRow}>
        <strong>{line.number || line.name || "待指定料號"}</strong><small>{line.quantity ?? "待填用量"} {line.unit} · {line.included === false ? "未納入" : line.included === true ? "納入" : "待判定"}</small>
      </div>)}</details>
      {preview.adoption ? <button className="secondary-button" onClick={() => onOpen(preview.adoption!.bom_id, { kind: "work", id: preview.adoption!.work_id })}>開啟已承接 BOM</button> : <>
        {mother && <p>母件 <strong>{mother.number}</strong> {mother.name}</p>}
        {canCreate && <details open={!mother || ['Obsolete', 'Merged', 'Cancelled'].includes(mother.status)}><summary>{mother ? "改選母件" : "選擇既有母件料號"}</summary>
          <PartLookup missing={!mother} onChoose={part => setMother({ partId: part.entityId, number: part.displayCode, name: part.displayName, status: "" })} /></details>}
        {canCreate && <button className="secondary-button" disabled={busy || !mother || ['Obsolete', 'Merged', 'Cancelled'].includes(mother.status)} onClick={() => void adopt()}>承接為獨立 BOM</button>}
      </>}
    </>}
  </section>;
}

export function IndependentBomLegacySources({ canCreate, onOpen, packageId }: {
  canCreate: boolean; onOpen: (bomId: string, selector: BomViewSelector) => void; packageId?: string;
}) {
  const [page, setPage] = useState<BomLegacyPage | null>(null), [selection, setSelection] = useState<LegacySelection | null>(null);
  const [error, setError] = useState(""), [query, setQuery] = useState(""), [busy, setBusy] = useState(false);
  async function load(cursor = "") {
    setBusy(true); setError("");
    try { setPage(await bomRequest<BomLegacyPage>("/api/pdm/boms/legacy-sources?" + new URLSearchParams({ query, cursor, ...(packageId ? { packageId } : {}) }))); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "無法查詢原草稿"); }
    finally { setBusy(false); }
  }
  return <details className={styles.history} onToggle={event => { if (event.currentTarget.open && !page && !busy) void load(); }}>
    <summary>原組態草稿</summary>
    <form onSubmit={event => { event.preventDefault(); setSelection(null); void load(); }}><label>查找來源圖號或檔名<input value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button className="ghost-button" disabled={busy}>查詢</button></form>
    {error && <p role="alert">{error}</p>}
    {page?.sources.map(source => <div key={`${source.sourceId}:${source.sourceVersion}`} className={styles.cadRow}>
      <span>{source.drawingNumber} · 圖版 {source.revisionLabel} <small>{source.fileName} · 來源記錄 {source.sourceVersion}</small></span>
      <div className={styles.cadHeading}>{source.configurations.map(config => <button key={config.name} type="button" className="ghost-button" onClick={() => {
        if (config.adoption) onOpen(config.adoption.bom_id, { kind: "work", id: config.adoption.work_id });
        else setSelection({ sourceId: source.sourceId, sourceVersion: source.sourceVersion, configuration: config.name });
      }}>{config.name}{config.adoption ? " · 已承接" : " · 查看原稿"}</button>)}</div>
    </div>)}
    {page && page.sources.length === 0 && <p>沒有符合條件的原組態草稿。</p>}
    {page?.nextCursor && <button className="ghost-button" disabled={busy} onClick={() => void load(page.nextCursor!)}>下一頁</button>}
    {selection && <IndependentBomLegacyPicker key={`${selection.sourceId}:${selection.sourceVersion}:${selection.configuration}`} selection={selection} canCreate={canCreate} onOpen={onOpen} />}
  </details>;
}
