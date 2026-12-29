"use client";
import { useEffect, useRef, useState } from "react";
import { jointSummary } from "@/lib/drawing-joint-summary";
import { WorkbenchEditClient } from "@/lib/workbench-edit-client";
import { WORKBENCH_EDIT_HEARTBEAT_MS } from "@/lib/workbench-edit-contract";
import type { PartChangePayload } from "@/lib/repositories/part-change-work-async-repository";

export type JointRow = {partId:string; number:string; formal:PartChangePayload; formalVersion:number;
  usage:string[]; attachmentChanges:string[]; relations:string; editable:boolean; workId:string|null; rowVersion:number|null; fields:PartChangePayload; additions:number; removals:number};
const labels = {partName:"品名",customSpecification:"規格",materialLabel:"材質",colorLabel:"顏色",surfaceTreatment:"表面處理",variantNote:"個別備註"};
type Field = keyof typeof labels;
type Entry = {row:JointRow; client:WorkbenchEditClient; dirty:boolean; replace?:boolean};

export function useJointPartEditor(workId:string|null|undefined, token:string, error:(s:string)=>void) {
  const entries = useRef(new Map<string,Entry>());
  const [pending,setPending]=useState(false);
  const [,refresh]=useState(0);
  const generation=useRef({value:0});
  const acquiring=useRef(false);
  function clear() {
    generation.current.value++;
    for (const entry of entries.current.values()) entry.client.dispose();
    entries.current.clear();
    refresh(n=>n+1);
  }
  useEffect(()=>{
    const active=entries.current;
    const epoch=generation.current;
    const timer=window.setInterval(()=>{
      for(const entry of active.values()) void entry.client.poll().then(()=>refresh(n=>n+1));
    },WORKBENCH_EDIT_HEARTBEAT_MS);
    return ()=>{
      epoch.value++;
      window.clearInterval(timer);
      for(const entry of active.values()) entry.client.dispose();
      active.clear();
    };
  },[workId]);
  async function start(row:JointRow,replace?:boolean) {
    const existing=entries.current.get(row.partId);
    if(existing) {
      if(existing.client.snapshot().phase!=="editing") {error("料號編輯權已失效，請保留輸入並重新核對。");return;}
      existing.replace=replace; refresh(n=>n+1);return true;
    }
    if(acquiring.current) return;
    const seq=generation.current.value;
    acquiring.current=true;
    setPending(true);
    let client:WorkbenchEditClient|undefined;
    try {
      let id=row.workId;
      if(!id) {
        const created=await fetch("/api/pdm/parts/"+encodeURIComponent(row.partId)+"/change-works",{
          method:"POST",headers:{"content-type":"application/json","idempotency-key":crypto.randomUUID(),
            "x-pdm-workbench-contract":token,"if-match":'"'+row.formalVersion+'"'},body:"{}"});
        if(!created.ok) throw new Error("無法建立工作稿，請重新讀取料號。");
        id=(await created.json()).data.workId;
      }
      if(!id || seq!==generation.current.value) return;
      client=new WorkbenchEditClient("part",id);
      if(!await client.acquire()) throw new Error(client.snapshot().error || "料號正在編輯中。");
      const response=await fetch("/api/pdm/part-change-works/"+encodeURIComponent(id),{cache:"no-store"});
      const data=(await response.json()).data;
      if(!response.ok || data?.workId!==id || data.entityId!==row.partId || data.readonly) throw new Error("無法核對最新工作稿。");
      if(seq!==generation.current.value) return;
      entries.current.set(row.partId,{client,replace,dirty:false,row:{...row,workId:id,rowVersion:data.rowVersion,fields:data.payload}});
      client=undefined;
      refresh(n=>n+1);
      return true;
    } catch(e) {error(e instanceof Error ? e.message : "料號讀取失敗");}
    finally {client?.dispose();acquiring.current=false;setPending(false);}
  }
  function commands(){
    return [...entries.current.values()].filter(e=>e.dirty || e.replace!==undefined).map(({row,client,dirty,replace})=>({
      partId:row.partId,workId:row.workId,rowVersion:row.rowVersion,fields:dirty ? row.fields : undefined,replace,headers:client.headers()
    }));
  }
  function summary(rows:JointRow[],selected:string[]) {
    return rows.flatMap(base=>{
      const entry=entries.current.get(base.partId);
      if(!entry?.dirty && !selected.includes(base.partId)) return [];
      const row=entry?.row ?? base;
      return jointSummary(row.number,row.formal,row.fields,[...row.attachmentChanges,...(row.relations ? ["圖料關聯 "+row.relations] : [])]);
    });
  }
  function table(rows:JointRow[],enabled:boolean,common:Partial<Record<Field,string>>) {
    if(!rows.length) return null;
    return <div style={{overflowX:"auto"}}><table aria-label="進版料號比較"><thead><tr>
      <th>屬性</th><th>本次圖面</th>{rows.map(row=><th key={row.partId}>{row.number}
        {enabled && row.editable && !entries.current.has(row.partId) && <button type="button" disabled={pending}
          onClick={()=>void start(row)}>編輯料號</button>}
        {enabled && entries.current.has(row.partId) && !entries.current.get(row.partId)?.dirty && row.workId &&
          <button type="button" onClick={()=>{entries.current.get(row.partId)!.dirty=true;refresh(n=>n+1);}}>納入已存工作稿</button>}
        {row.attachmentChanges.length>0 && <small>{row.attachmentChanges.join("、")}</small>}
        {row.relations && <small>圖料關聯 {row.relations}</small>}
        {!!row.usage.length && <details><summary>受影響 BOM（{row.usage.length}）</summary>{row.usage.join("、")}</details>}
      </th>)}</tr></thead><tbody>{(Object.keys(labels) as Field[]).map(key=>
        <tr key={key}><th>{labels[key]}</th><td>{common[key]}</td>{rows.map(base=>{
          const entry=entries.current.get(base.partId);
          const row=entry?.row ?? base;
          const current=row.fields[key] ?? "";
          const formal=row.formal[key] ?? "";
          const change=(value:string)=>{
            if(!entry) return;
            const fields={...row.fields,[key]:value};
            if(key==="materialLabel") fields.materialCode=null;
            if(key==="colorLabel") fields.colorCode=null;
            entry.row={...row,fields};
            entry.dirty=true;
            refresh(n=>n+1);
          };
          return <td key={row.partId}>
            {common[key]?.trim() && common[key] !== current && <small>與圖面不同</small>}
            {current!==formal && <small>正式值 {formal || "空白"} → 未核准</small>}
            {enabled && entry?.client.snapshot().phase==="editing" ? <>
              <input aria-label={row.number+labels[key]} value={current} onChange={event=>change(event.target.value)}/>
              {common[key]?.trim() && common[key]!==current && <button type="button" onClick={()=>change(common[key]!)}>採用圖面值</button>}
            </> : current || (formal ? "清空" : "")}
          </td>;
        })}</tr>)}</tbody></table></div>;
  }
  return {pending,table,summary,clear,commands,start,dirty:[...entries.current.values()].some(e=>e.dirty || e.replace!==undefined)};
}
