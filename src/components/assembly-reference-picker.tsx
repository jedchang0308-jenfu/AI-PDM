"use client";

import { useEffect, useRef, useState } from "react";
import type { BomTreeRow } from "@/lib/assembly-bom-tree";
import { assemblyRequest } from "@/lib/assembly-package-upload-client";
import type { AssemblyReferenceCandidate } from "@/lib/drawing-assembly-reference";
import { LoadingIndicator } from "./loading-indicator";

const stateLabel = (value: string) => ({ preparing: "研發草稿", correction_required: "待修正", in_review: "審核中",
  rd_controlled: "研發核准版", released: "正式核准版", superseded: "歷史版" }[value] ?? value);

type Results = { data: AssemblyReferenceCandidate[]; nextCursor?:string|null; relativePath?:string };
const basename = (reference:string) => reference.split(/[\\/]/u).at(-1) ?? "";
function search(url:string,configuration:string,rowKey:string,selectionVersion:number,query:string,cursor:string,signal:AbortSignal){
  const params = new URLSearchParams({action:"reference-candidates",configuration,rowKey,selectionVersion:String(selectionVersion),query,cursor});
  return assemblyRequest<Results>(url+"?"+params,{signal});
}
export function missingTargets(rows:BomTreeRow[]) {
  const parents=new Map(rows.map(row=>[row.rowKey,row.entryKey]));
  const groups=new Map<string,{row:BomTreeRow;keys:string[];instances:number}>();
  for(const row of rows){
    if(row.fileStatus!=="missing" || !row.reference || !/\.(?:sldprt|sldasm|step|stp|iges|igs|igf|x_t|x_b|sat|stl|jt)$/iu.test(row.reference)) continue;
    const parent=row.parentKey && parents.get(row.parentKey) || row.parentKey;
    const key=JSON.stringify([parent,row.reference.replaceAll("\\","/").toUpperCase(),row.configuration]);
    const group=groups.get(key)??{row,keys:[],instances:0};
    // Geometry edges remain selectable but do not represent additional components.
    if(row.referenceKind!=="geometry") group.instances++;
    group.keys.push(row.rowKey);
    groups.set(key,group);
  }
  return [...groups.values()];
}

export function useReferenceSearch(targets:ReturnType<typeof missingTargets>,url:string,configuration:string,selectionVersion:number) {
  const [found,setFound]=useState<{targets:typeof targets;results:Map<string,Results>}>();
  useEffect(()=>{
    if(!targets.length)return;
    const controller=new AbortController();
    // Limit speculative work for very large assemblies. Selecting any other file queries it on demand.
    const queue=targets.slice(0,24);
    const results=new Map<string,Results>();
    async function run(){
      while(queue.length && !controller.signal.aborted){
        const {row}=queue.shift()!;
        try{
          const data=await search(url,configuration,row.rowKey,selectionVersion,basename(row.reference!),"",controller.signal);
          if(controller.signal.aborted)return;
          results.set(row.rowKey,data);
          setFound({targets,results:new Map(results)});
        }catch{ /* The selected row can retry and show its own diagnosis. */ }
      }
    }
    void run();void run();
    return ()=>controller.abort();
  },[targets,url,configuration,selectionVersion]);
  return found?.targets===targets ? found.results : undefined;
}

export function AssemblyReferencePicker({ url, editHeaders, configuration, rowKey, reference, selectionVersion, draftVersion, onAdopted, initial, count=1 }: {
  initial?:Results; count?:number;
  editHeaders?:()=>Record<string,string>; url: string; configuration: string; rowKey: string; reference: string; selectionVersion: number; draftVersion: number;
  onAdopted: (packageId: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState(basename(reference));
  const [matches, setMatches] = useState<AssemblyReferenceCandidate[]>([]);
  const [selected, setSelected] = useState<AssemblyReferenceCandidate | null>(null);
  const [cursor, setCursor] = useState(""), [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const operation = useRef<{ signature: string; key: string } | null>(null);
  useEffect(() => {
    if (!open) return;
    if(initial && !cursor && query===basename(reference)){
      setMatches(initial.data);setSelected(null);setNextCursor(initial.nextCursor??null);setLoading(false);setError("");return;
    }
    const abort = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true); setError("");
      void search(url,configuration,rowKey,selectionVersion,query.trim(),cursor,abort.signal)
        .then(result => { if (!abort.signal.aborted) { setMatches(current => cursor ? [...current, ...result.data] : result.data); setNextCursor(result.nextCursor ?? null); } })
        .catch(reason => { if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : "查找失敗"); })
        .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [open, query, url, configuration, rowKey, selectionVersion, cursor, initial, reference]);
  async function adopt() {
    if (!selected || busy) return;
    const body = { action: "adopt-reference", configuration, rowKey, selectionVersion, draftVersion,
      bindingId: selected.bindingId, assetId: selected.assetId, contentHash: selected.contentHash };
    const signature = JSON.stringify(body);
    if (operation.current?.signature !== signature) operation.current = { signature, key: crypto.randomUUID() };
    setBusy(true); setError("");
    try {
      const result = await assemblyRequest<{ data: { packageId: string } }>(url, { method: "PATCH",
        headers: { ...editHeaders?.(), "content-type": "application/json", "idempotency-key": operation.current!.key }, body: signature });
      onAdopted(result.data.packageId);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "採用失敗"); setBusy(false); }
  }
  if (!open) return <button type="button" className="secondary-button" onClick={() => { setLoading(true); setOpen(true); }}>從 PDM 補入</button>;
  return <fieldset disabled={busy} aria-label="引用既有 CAD 檔案">
    {count>1 && <p>同一檔案有 {count} 個實例，確認一次即可套用。</p>}
    {initial?.relativePath && <small>補入位置：{initial.relativePath}</small>}
    <label>查找既有 CAD 檔案<input value={query} onChange={event => {
      setQuery(event.target.value); setMatches([]); setSelected(null); setCursor(""); setNextCursor(null); setLoading(true);
    }} /></label>
    {loading && <LoadingIndicator>查找中…</LoadingIndicator>}
    {!loading && !matches.length && !error && <p>沒有可用檔案，可改用圖號查找或由上傳入口補檔。</p>}
    {matches.map(candidate => <label key={candidate.bindingId}>
      <span><input type="radio" name="assembly-reference" checked={selected?.bindingId === candidate.bindingId}
        onChange={() => setSelected(candidate)} /> {candidate.drawingNumber || candidate.fileName} · {candidate.revision}</span>
      <small>{candidate.fileName} · {stateLabel(candidate.lifecycleState)}</small>
    </label>)}
    {nextCursor && <button type="button" className="ghost-button" disabled={loading} onClick={() => { setLoading(true); setCursor(nextCursor); }}>顯示更多版本</button>}
    {selected && <><p>固定採用此刻的檔案內容；來源後續修改不會自動帶入。</p>
      <button type="button" className="primary-button" onClick={() => void adopt()}>確認採用此版本</button></>}
    <button type="button" className="ghost-button" onClick={() => setOpen(false)}>取消</button>
    {busy && <LoadingIndicator>正在補入檔案並重新解析…</LoadingIndicator>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
