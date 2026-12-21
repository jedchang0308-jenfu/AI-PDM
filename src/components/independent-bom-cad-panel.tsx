"use client";
import { bomReferenceLabel } from "./bom-reference-evidence";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { bomRequest } from "@/lib/independent-bom/client";
import { compareBomCad, planBomCadImport, type BomCadResolution } from "@/lib/independent-bom/cad";
import type { BomCadSource, BomPayload } from "@/lib/independent-bom/contract";
import styles from "./independent-bom-workspace.module.css";

type Selection = { packageId: string; configuration: string };
export type BomCadAction = { operation: "apply"; source?: Selection; sourceToken: string; selectedKeys?: string[]; resolutions?: BomCadResolution[] } |
  { operation: "restore-quantity"; sourceKey: string };
type Preview = { source: BomCadSource; sourceToken: string; rowVersion: number };
type SourcePage = { sources: { packageId: string; drawingNumber: string; revisionLabel: string; fileName: string; configurations: string[]; status: string }[]; nextCursor: string | null };

export function IndependentBomCadPanel({ bomId, workId, payload, editable, busy, onApply, openDifferences = 0 }: {
  bomId: string; workId: string; payload: BomPayload; editable: boolean; busy: boolean;
  onApply: (action: BomCadAction) => Promise<boolean>;
  openDifferences?: number;
}) {
  const [preview, setPreview] = useState<Preview | null>(null), [open, setOpen] = useState(false);
  const [picker, setPicker] = useState(false), [query, setQuery] = useState("");
  const [page, setPage] = useState<SourcePage | null>(null), [selection, setSelection] = useState<Selection | undefined>();
  const [error, setError] = useState(""), [loading, setLoading] = useState(false);
  const [chosenKeys, setChosenKeys] = useState<string[]>([]), [decisions, setDecisions] = useState<Record<string, "adopt" | "keep">>({});
  const firstDifference = useRef<HTMLDivElement>(null);
  const [focusDifferences, setFocusDifferences] = useState(false);
  const lastToken = useRef<string | null>(null);
  const endpoint = `/api/pdm/boms/${encodeURIComponent(bomId)}/works/${encodeURIComponent(workId)}/cad`;
  const refresh = useCallback(async (source?: Selection, signal?: AbortSignal) => {
    setError(""); setLoading(true);
    try {
      const value = await bomRequest<Preview>(endpoint + (source ? `?${new URLSearchParams(source)}` : ""), { signal });
      if (!signal?.aborted) {
        if (lastToken.current !== value.sourceToken) setDecisions({});
        lastToken.current = value.sourceToken; setPreview(value);
        return value;
      }
    } catch (reason) { if (!signal?.aborted) { setPreview(null); setError(reason instanceof Error ? reason.message : "無法讀取 CAD 來源"); } }
    finally { if (!signal?.aborted) setLoading(false); }
    return null;
  }, [endpoint]);
  const [sourceOpen, setSourceOpen] = useState(false);
  const hasSource = Boolean(payload.source);
  useEffect(() => {
    if (!hasSource) return;
    const abort = new AbortController(); void refresh(undefined, abort.signal);
    const focus = () => { if (!document.hidden) void refresh(undefined, abort.signal); };
    window.addEventListener("focus", focus);
    return () => { abort.abort(); window.removeEventListener("focus", focus); };
  }, [hasSource, refresh]);
  const differences = useMemo(() => preview && payload.source ? compareBomCad(payload, preview.source) : [], [payload, preview]);
  useEffect(() => {
    if (!openDifferences) return;
    const abort = new AbortController();
    setOpen(true);
    void refresh(undefined, abort.signal).then(result => { if (result && !abort.signal.aborted) setFocusDifferences(true); });
    return () => abort.abort();
  }, [openDifferences, refresh]);
  useEffect(() => {
    if (!focusDifferences) return;
    firstDifference.current?.focus();
    setFocusDifferences(false);
  }, [focusDifferences]);
  const choices = useMemo(() => preview && !payload.source ? planBomCadImport(payload, preview.source) : [], [payload, preview]);
  useEffect(() => { setChosenKeys(choices.filter(row => row.selected).map(row => row.key)); }, [choices]);
  async function search(after = "") {
    setLoading(true); setError("");
    try { setPage(await bomRequest<SourcePage>("/api/pdm/boms/cad-sources?" + new URLSearchParams({ query, cursor: after }))); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "無法查詢 CAD 來源"); }
    finally { setLoading(false); }
  }
  async function choose(value: Selection) {
    setSelection(value); const result = await refresh(value);
    if (result) { setOpen(true); setPicker(false); }
  }
  async function apply() {
    if (!preview || busy || !editable) return;
    const resolutions = differences.flatMap(row => decisions[row.key] ? [{ key: row.key, decision: decisions[row.key] }] : []);
    if (await onApply({ operation: "apply", source: selection, sourceToken: preview.sourceToken,
      ...(hasSource ? { resolutions } : { selectedKeys: chosenKeys }) })) {
      setOpen(false); setSelection(undefined); setDecisions({});
      // Source remains fixed in the BOM. Re-read only to show whether any
      // deliberately unselected differences are still pending.
      await refresh();
    }
  }
  const remaining = differences.filter(row => !decisions[row.key]).length;
  return <section className={styles.cad} aria-label="CAD 用料來源">
    <div className={styles.cadHeading}>
      {payload.source ? <>
        <small>來源 {payload.source.revisionLabel} · 模型組態：{payload.source.configuration}</small>
        <button className="ghost-button" aria-label="重新檢查 CAD 用料" disabled={loading || busy} onClick={() => void refresh()}><RefreshCw size={13} /></button>
        <button type="button" className="ghost-button" aria-expanded={sourceOpen} onClick={()=>setSourceOpen(value=>!value)}>查看來源</button>
        {differences.length > 0 && <button className="ghost-button" onClick={() => setOpen(value => !value)}>查看用料差異</button>}
      </> : editable && <button className="ghost-button" disabled={busy} onClick={() => { setPicker(value => !value); if (!page) void search(); }}>從 CAD 帶入用料</button>}
    </div>
    {error && <p className={styles.missing} role="status">{error}</p>}
    {picker && <div className={styles.cadPicker}>
      <form onSubmit={event => { event.preventDefault(); void search(); }}><label>查找圖號或檔名<input value={query} onChange={event => setQuery(event.target.value)} /></label>
        <button className="secondary-button" disabled={loading}>查詢</button></form>
      {page?.sources.map(item => <div key={item.packageId}><span>{item.drawingNumber} · {item.revisionLabel} <small>{item.fileName}</small></span>
        {["complete", "needs_input"].includes(item.status) ? item.configurations.map(configuration => <button key={configuration} className="ghost-button" disabled={loading || busy}
          onClick={() => void choose({ packageId: item.packageId, configuration })}>{configuration}</button>) : <small>尚未完成解析</small>}</div>)}
      {page && page.sources.length === 0 && <p>沒有符合條件的 CAD 來源。</p>}
      {page?.nextCursor && <button className="ghost-button" disabled={loading} onClick={() => void search(page.nextCursor!)}>下一頁</button>}
    </div>}
    {sourceOpen && payload.source && <aside className={styles.sourcePanel} aria-label="CAD 來源">
      <button type="button" className="ghost-button" onClick={()=>setSourceOpen(false)}>關閉來源</button>
      <h3>{payload.source.revisionLabel} · {payload.source.configuration}</h3>
      {payload.source.candidates.map(item=><div className={styles.cadRow} key={item.key}>
        <strong>{item.number || "待指定料號"}</strong> {item.name} · {item.quantity ?? "待確認"} {item.unit}
        {item.partId && bomReferenceLabel(item) && <small>料號依據：{bomReferenceLabel(item)}</small>}
      </div>)}
    </aside>}
    {open && preview && <div className={styles.cadChanges}>
      {hasSource ? <>
        <p>選擇要處理的項目；未選的差異會保留待確認。</p>
        {differences.length === 0 ? <small>目前模型組態的用料沒有差異。</small> : differences.map((diff, index) => <div key={diff.key} ref={index === 0 ? firstDifference : undefined} tabIndex={-1} className={styles.cadRow}>
          <strong>{diff.line?.number || diff.after?.number || diff.before?.number || diff.after?.name || diff.before?.name}</strong>
          <small>{!diff.before ? "CAD 新增" : !diff.after ? "CAD 移除" : "CAD 變更"}
            {diff.reason ? ` · ${diff.reason}` : ""}
            {diff.fields.includes("quantity") || diff.fields.includes("unit") ? ` · 現有 ${diff.line?.quantity ?? "—"} ${diff.line?.unit ?? ""} → CAD ${diff.after?.quantity ?? "—"} ${diff.after?.unit ?? ""}` : ""}
            {diff.fields.includes("partId") && diff.before && diff.after ? ` · 料號 ${diff.before.number ?? "待指定"} → ${diff.after.number ?? "待指定"}` : ""}
            {diff.fields.includes("parentKey") && diff.before && diff.after ? " · 父件變更" : ""}
            {diff.fields.includes("included") && diff.before && diff.after ? ` · CAD ${diff.after.included === true ? "納入" : diff.after.included === false ? "不納入" : "待判定"}` : ""}</small>
          <fieldset disabled={!editable || busy} aria-label={`處理 ${diff.line?.number || diff.after?.name || diff.before?.name}`}>
            <label><input type="radio" name={`cad-${diff.key}`} checked={decisions[diff.key] === "adopt"} onChange={() => setDecisions(value => ({ ...value, [diff.key]: "adopt" }))} />採用 CAD</label>
            <label><input type="radio" name={`cad-${diff.key}`} checked={decisions[diff.key] === "keep"} onChange={() => setDecisions(value => ({ ...value, [diff.key]: "keep" }))} />保留現有用料</label>
          </fieldset>
        </div>)}
        {differences.length > 0 && <small>{remaining ? "尚有未選擇的差異" : "本次選擇已完成"}</small>}
      </> : <>
        <p>{preview.source.revisionLabel} · 模型組態：{preview.source.configuration}</p>
        {choices.map(choice => { const row = preview.source.candidates.find(item => item.key === choice.key)!;
          const duplicate = payload.lines.find(item => item.id === choice.duplicateLineId);
          return <label key={choice.key} className={styles.cadRow}><span><input type="checkbox" disabled={!editable || busy} checked={chosenKeys.includes(choice.key)}
            onChange={event => setChosenKeys(keys => event.target.checked ? [...keys, choice.key] : keys.filter(key => key !== choice.key))} />{row.number || row.name} · {row.quantity ?? "待填"} {row.unit}</span>
            {duplicate && <small>同一父件已有人工用料 {duplicate.number}：{duplicate.quantity} {duplicate.unit}；另勾選會新增一筆。</small>}
            {!row.partId && <small>待指定料號</small>}</label>;
        })}
      </>}
      <div className={styles.cadHeading}>
        {editable && <button className="secondary-button" disabled={busy || loading || hasSource && differences.every(row => !decisions[row.key])}
          onClick={() => void apply()}>套用並儲存</button>}
        <button className="ghost-button" disabled={busy} onClick={() => setOpen(false)}>關閉</button>
      </div>
    </div>}
  </section>;
}
