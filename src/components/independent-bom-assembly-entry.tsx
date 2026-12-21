"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { IndependentBomWorkspace } from "@/components/independent-bom-workspace";
import { IndependentBomLegacyPicker, IndependentBomLegacySources } from "@/components/independent-bom-legacy-sources";
import { PartLookup } from "@/components/part-number-lookup";
import { bomRequest } from "@/lib/independent-bom/client";
import { bomStatusLabel, type BomViewSelector } from "@/lib/independent-bom/contract";
import type { BomAssemblyEntryView } from "@/lib/independent-bom/assembly-entry";
import styles from "./independent-bom-workspace.module.css";

export function IndependentBomAssemblyEntry({ packageId, configuration, configurations, onConfigurationChange, onBack }: {
  packageId: string; configuration: string; configurations: string[]; onConfigurationChange: (value: string) => void; onBack: () => void;
}) {
  const [data, setData] = useState<BomAssemblyEntryView | null>(null), [selectedMother, setSelectedMother] = useState("");
  const [target, setTarget] = useState<{ bomId: string; selector: BomViewSelector } | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const attempts = useRef(new Map<string, string>());
  const load = useCallback(async (motherPartId?: string, signal?: AbortSignal) => {
    const result = await bomRequest<BomAssemblyEntryView>("/api/pdm/boms/assembly-entry?" + new URLSearchParams({ packageId, configuration,
      ...(motherPartId ? { motherPartId } : {}) }), { signal });
    if (!signal?.aborted) {
      const preferred = motherPartId ?? result.suggestedMotherId;
      setData(result); setError(""); setSelectedMother(result.mothers.find(item => item.part.partId === preferred)?.part.partId ?? "");
    }
  }, [packageId, configuration]);
  useEffect(() => {
    const abort = new AbortController(); setBusy(false); setData(null); setTarget(null); setError(""); setChoosing(false);
    void load(undefined, abort.signal).catch(reason => { if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : "無法查看 BOM 入口"); });
    return () => { abort.abort(); lookup.current?.abort(); };
  }, [load]);
  function refreshMothers(motherPartId?: string, showChoices = false) {
    lookup.current?.abort();
    const abort = new AbortController();
    lookup.current = abort;
    setBusy(true);
    setError("");
    void load(motherPartId, abort.signal).then(() => {
      if (!abort.signal.aborted) setChoosing(showChoices);
    }).catch(reason => {
      if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : "無法讀取母件清單");
    }).finally(() => { if (!abort.signal.aborted) setBusy(false); });
  }
  function chooseAnother() {
    setTarget(null);
    setData(null);
    refreshMothers(selectedMother || undefined, true);
  }
  const open = (bomId: string, selector: BomViewSelector) => setTarget({ bomId, selector });
  async function create() {
    if (!selectedMother || !data?.sourceReady || busy) return;
    const body = { motherPartId: selectedMother, source: data?.selection }, fingerprint = JSON.stringify(body);
    if (!attempts.current.has(fingerprint)) attempts.current.set(fingerprint, crypto.randomUUID());
    setBusy(true); setError("");
    try {
      const result = await bomRequest<{ bomId: string; workId?: string; revisionId?: string }>("/api/pdm/boms", {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": attempts.current.get(fingerprint)! }, body: JSON.stringify(body) });
      if (result.workId || result.revisionId) open(result.bomId, { kind: result.workId ? "work" : "revision", id: result.workId || result.revisionId! });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "尚未建立 BOM"); }
    finally { setBusy(false); }
  }
  if (target) return <IndependentBomWorkspace bomId={target.bomId} selector={target.selector} onChooseAnother={chooseAnother} onBack={() => { setTarget(null); onBack(); }} />;
  const selected = data?.mothers.find(item => item.part.partId === selectedMother);
  const sameSource = selected?.bom?.rows.find(row => row.selector.kind === "work" && row.selector.id === data?.suggestedWorkId);
  if (!choosing && !data?.legacySelection && selected?.bom && sameSource) {
    return <IndependentBomWorkspace bomId={selected.bom.bomId} selector={sameSource.selector} onChooseAnother={chooseAnother} onBack={onBack} />;
  }
  const canStart = data && !data.legacySelection && data.rights.create && (!selected?.bom || selected.bom.rows.length === 0);
  if (canStart && !choosing && selected && data.rights.edit && data.sourceReady && data.preview?.mother.partId === selectedMother && data.sourceToken) {
    return <IndependentBomWorkspace key={data.sourceToken} preview={{payload:data.preview, sourceToken:data.sourceToken, source:data.selection,
      automaticMother:data.motherBasis === "unique_manufacturing" && selectedMother === data.suggestedMotherId, onCreated:open}}
      onChooseAnother={chooseAnother} onBack={onBack} />;
  }
  return <section className={styles.assemblyEntry} aria-label="組立來源的獨立 BOM">
    <div className={styles.cadHeading}><button className="ghost-button" onClick={onBack}>返回圖檔結構</button><strong>用料 BOM</strong>
      <label>模型組態<select value={data?.selection.configuration ?? configuration} onChange={event => onConfigurationChange(event.target.value)}>{(data?.configurations ?? configurations).map(name => <option key={name}>{name}</option>)}</select></label></div>
    {!data && !error && <p role="status">正在讀取用料 BOM</p>}
    {error && <p className={styles.missing} role="alert">{error}</p>}
    {data && <>
      {data.mothers.map(item => <div key={item.part.partId} className={styles.cadRow}>
        <label>{(data.mothers.length > 1 || !selectedMother) && <input type="radio" disabled={busy} name={`mother-${packageId}`} checked={selectedMother === item.part.partId} onChange={() => {setChoosing(true);setSelectedMother(item.part.partId);}} />}
          <strong>{item.part.number}</strong> {item.part.name}</label>
        {selectedMother===item.part.partId && <small>{data.suggestedMotherId===selectedMother && data.motherBasis==="unique_manufacturing"
          ? "依唯一製造關聯帶入母件" : "已指定母件"}</small>}
        <div className={styles.cadHeading}>{item.bom?.rows.map(row => <button className="ghost-button" key={`${row.selector.kind}:${row.selector.id}`} onClick={() => open(item.bom!.bomId, row.selector)}>
          {row.selector.kind === "work" ? row.readonly ? "查看 BOM 草稿" : "開啟 BOM 草稿" : "查看已發布 BOM"} · {row.label} · {bomStatusLabel(row.status)}</button>)}
          {item.bom?.reviews.map(row => <button className="ghost-button" key={row.selector.id} onClick={() => open(item.bom!.bomId, row.selector)}>查看{row.status === "returned" ? "已退回" : "審核中"} BOM · {row.label}</button>)}</div>
      </div>)}
      <details open={!data.mothers.length}><summary>選擇其他母件料號</summary><PartLookup missing={!selectedMother} onChoose={part => refreshMothers(part.entityId)} /></details>
      {data.legacySelection && <IndependentBomLegacyPicker key={`${data.legacySelection.sourceId}:${data.legacySelection.sourceVersion}:${selectedMother}`} selection={data.legacySelection}
        initialMother={selected?.part} canCreate={data.rights.create} onOpen={open} />}
      {canStart && <button className="secondary-button" disabled={!selected || !data.sourceReady || busy}
        onClick={() => data.rights.edit ? refreshMothers(selectedMother) : void create()}>{data.rights.edit ? "開啟用料明細" : "建立用料 BOM"}</button>}
      {canStart && data.rights.edit && data.sourceReady && !choosing && selected && !busy && !error &&
        <small className={styles.missing}>尚未取得這個母件的用料明細，請重新開啟用料明細。</small>}
      {!data.sourceReady && <small className={styles.status}>這個模型組態尚未完成解析，現有 BOM 仍可獨立查看或編輯。</small>}
      <IndependentBomLegacySources packageId={packageId} canCreate={data.rights.create} onOpen={open} />
    </>}
  </section>;
}
