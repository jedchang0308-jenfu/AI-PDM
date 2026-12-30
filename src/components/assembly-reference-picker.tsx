"use client";

import { useEffect, useRef, useState } from "react";
import type { BomTreeRow } from "@/lib/assembly-bom-tree";
import { assemblyRequest } from "@/lib/assembly-package-upload-client";
import type { AssemblyReferenceCandidate } from "@/lib/drawing-assembly-reference";
import { LoadingIndicator } from "./loading-indicator";
import { workbenchEditProof } from "@/lib/workbench-edit-contract";
import styles from "./assembly-bom-workspace.module.css";

const stateLabel = (value: string) => ({ preparing: "研發草稿", correction_required: "待修正", in_review: "審核中",
  rd_controlled: "研發核准版", released: "正式核准版", superseded: "歷史版" }[value] ?? value);

type Results = { data: AssemblyReferenceCandidate[]; nextCursor?:string|null; relativePath?:string; autoAdopt?:boolean };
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

// Each adoption replaces the active package. Resolve only one source per revision.
export function useVerifiedReference(targets:ReturnType<typeof missingTargets>, results:Map<string,Results>|undefined,
  url:string, configuration:string, selectionVersion:number, draftVersion:number, editHeaders:(()=>Record<string,string>)|undefined,
  enabled:boolean, onAdopted:(id:string)=>void) {
  const attempted=useRef("");
  const [status,setStatus]=useState<{key:string;message:string;failed:boolean}>();
  const key=JSON.stringify([url,configuration,selectionVersion,draftVersion]);
  useEffect(()=>{
    if(!enabled || !results || !editHeaders || attempted.current===key || document.visibilityState==="hidden")return;
    const target=targets.find(({row})=>results.get(row.rowKey)?.autoAdopt);
    if(!target)return;
    const rowKey=target.row.rowKey, match=results.get(rowKey)!;
    const headers=editHeaders();
    if(match.nextCursor || match.data.length!==1 || !workbenchEditProof({headers:new Headers(headers)}))return;
    const {bindingId,assetId,contentHash,fileName}=match.data[0];
    attempted.current=key;
    setStatus({key,failed:false,message:"正在引用 "+fileName+" 並重新分析組立結構…"});
    void assemblyRequest<{data:{packageId:string}}>(url,{method:"PATCH",
      headers:{...headers,"content-type":"application/json","idempotency-key":crypto.randomUUID()},
      body:JSON.stringify({action:"adopt-reference",automatic:true,configuration,rowKey,selectionVersion,draftVersion,bindingId,assetId,contentHash})
    }).then(result=>onAdopted(result.data.packageId)).catch(reason=>setStatus({key,failed:true,
      message:fileName+" 自動引用未完成。"+(reason instanceof Error?reason.message:"請重新讀取後核對來源。")}));
  },[enabled,results,editHeaders,key,targets,url,configuration,selectionVersion,draftVersion,onAdopted]);
  return status?.key===key?status:null;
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
      setMatches(initial.data);setSelected(initial.data.length===1 && !initial.nextCursor ? initial.data[0] : null);setNextCursor(initial.nextCursor??null);setLoading(false);setError("");return;
    }
    const abort = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true); setError("");
      void search(url,configuration,rowKey,selectionVersion,query.trim(),cursor,abort.signal)
        .then(result => { if (!abort.signal.aborted) {
          setMatches(current => cursor ? [...current, ...result.data] : result.data);
          if (!cursor && query===basename(reference) && result.data.length===1 && !result.nextCursor) setSelected(result.data[0]);
          setNextCursor(result.nextCursor ?? null);
        } })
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
  return <fieldset className={styles.referencePicker} disabled={busy} aria-label="引用既有 CAD 檔案">
    {count>1 && <p>同一檔案有 {count} 個實例，採用一次即可。</p>}
    <details open={!initial?.data.length || query!==basename(reference)}>
    <summary>搜尋其他版本</summary>
    <label>查找既有 CAD 檔案<input value={query} onChange={event => {
      setQuery(event.target.value); setMatches([]); setSelected(null); setCursor(""); setNextCursor(null); setLoading(true);
    }} /></label></details>
    {loading && <LoadingIndicator>查找中…</LoadingIndicator>}
    {!loading && !matches.length && !error && <p>沒有可用檔案，可改用圖號查找或由上傳入口補檔。</p>}
    {matches.map(candidate => <label key={candidate.bindingId} className={styles.candidate}>
      <span><input type="radio" name="assembly-reference" checked={selected?.bindingId === candidate.bindingId}
        onChange={() => setSelected(candidate)} /> {candidate.drawingNumber || candidate.fileName} · {candidate.revision}</span>
      <small>{candidate.fileName} · {candidate.lifecycleState==="Draft"?"草稿":stateLabel(candidate.lifecycleState)}</small>
    </label>)}
    {nextCursor && <button type="button" className="ghost-button" disabled={loading} onClick={() => { setLoading(true); setCursor(nextCursor); }}>顯示更多版本</button>}
    {selected && <p>採用後固定此版本，來源更新不會自動同步。</p>}
    <div className={styles.pickerActions}>
    <button type="button" disabled={!selected || loading} onClick={() => void adopt()}>確認採用此版本</button>
    <button type="button" className="ghost-button" onClick={() => setOpen(false)}>取消</button>
    </div>
    {busy && <LoadingIndicator>正在補入檔案並重新分析組立結構…</LoadingIndicator>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
