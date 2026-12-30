"use client";
import { useEffect, useId, useState } from "react";
import { assemblyRequest } from "@/lib/assembly-package-upload-client";
import styles from "./assembly-bom-workspace.module.css";
export type PartLookupResult = { entityId: string; displayCode: string; displayName: string };
type Part = PartLookupResult & { recordStatus: string };

export function PartLookup({onChoose,missing=false,missingLabel="尚未指定料號"}:{onChoose:(part:Part)=>void;missing?:boolean;missingLabel?:string}) {
  const noticeId=useId();
  const [query,setQuery]=useState("");
  const [matches,setMatches]=useState<Part[]>([]);
  const [error,setError]=useState("");
  const [refresh, setRefresh] = useState(0);
  const searchActive = Boolean(query.trim());
  useEffect(() => {
    if (!searchActive) return;
    const onFocus = () => setRefresh(value => value + 1);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [searchActive]);
  useEffect(()=>{
    const abort=new AbortController();
    if (!query.trim()) return;
    const timer=setTimeout(()=>{
      void assemblyRequest<{results:Part[]}>("/api/numbering/search?entityType=part_number&limit=12&query="+encodeURIComponent(query.trim()),{signal:abort.signal})
        .then(res=>{if (!abort.signal.aborted) { setMatches(res.results.filter(part => !["Obsolete", "Merged", "Cancelled"].includes(part.recordStatus))); setError(""); }})
        .catch(()=>{if (!abort.signal.aborted) setError("無法查詢料號");});
    },200);
    return ()=>{clearTimeout(timer);abort.abort();};
  },[query, refresh]);
  return <><label><span className={styles.fieldHeading}>查找料號{missing && <small id={noticeId} className={styles.missingValue}>{missingLabel}</small>}</span>
    <input data-bom-field="partId" aria-label="查找料號" aria-describedby={missing?noticeId:undefined} value={query} onChange={e=>{setQuery(e.target.value);setMatches([]);setError("");}}/></label>
    {matches.map(part=><button type="button" key={part.entityId} onClick={()=>onChoose(part)}>{part.displayCode} {part.displayName}</button>)}
    {error && <p role="alert">{error}</p>}</>;
}
