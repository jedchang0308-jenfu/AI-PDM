"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { assemblyRequest } from "@/lib/assembly-package-upload-client";
import { usePdmPermissions } from "@/components/pdm-permission-provider";
import { AssemblyBomDraft } from "@/components/drawing-assembly-bom-draft";
import { LoadingIndicator } from "@/components/loading-indicator";
import { CompanyParserWorkNotice } from "@/components/company-parser-work-notice";
import type { CompanyParserWorkStatus } from "@/lib/windows-service-company-status";
import { safeCreateReturnTo } from "@/lib/canonical-numbering-create-contract";
import styles from "./assembly-bom-workspace.module.css";

type Summary = {
  selectionVersion: number;
  mainEntryKey: string | null;
  mainRelativePath?: string;
  mainCandidates?: { entryKey: string; relativePath: string }[];
  deliveryConfigurations: string[];
  active?: boolean;
  editable?:boolean;
  status?:string;
  queueNotice?:string|null;
  parserStatus?:CompanyParserWorkStatus|null;
};

export function AssemblyBomWorkspace({ workId, packageId, initialConfiguration, focusAttention, returnTo,initialSelected,createdPart,createdPartCode }: {
  workId: string; packageId: string; initialConfiguration: string; focusAttention: boolean; returnTo: string;
  initialSelected?:string;createdPart?:string;createdPartCode?:string;
}) {
  const permissions = usePdmPermissions();
  const [pkg, setPackage] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [attempt,setAttempt] = useState(0);
  const base = "/api/pdm/drawing-revision-works/" + encodeURIComponent(workId) + "/assembly-packages/" + encodeURIComponent(packageId);
  useEffect(() => {
    const abort = new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response=await assemblyRequest<{data:Summary}>(base,{signal:abort.signal});
        if(abort.signal.aborted) return;
        setPackage(response.data);setError("");
        if(["queued","running","uploading"].includes(response.data.status??"")) timer=setTimeout(()=>void load(),10000);
      } catch(reason) {
        if(!abort.signal.aborted) setError(reason instanceof Error?reason.message:"無法讀取 BOM");
      }
    }
    void load();
    return () => {abort.abort();clearTimeout(timer);};
  }, [base,attempt]);
  const back = safeCreateReturnTo(returnTo) || "/numbering/assembly-boms";
  const main = pkg?.mainRelativePath ?? pkg?.mainCandidates?.find(entry => entry.entryKey === pkg.mainEntryKey)?.relativePath;
  return <main className={styles.page}>
    <header className={styles.header}><Link className="secondary-button" href={back}>返回</Link><h1>{main || "BOM 工作圖"}</h1>
      {pkg && (pkg.editable!==true || !permissions.allowsAction("numbering.workspace.update")) && <span className="status-badge">唯讀</span>}</header>
    {error && <p role="alert">{error} <button type="button" className="secondary-button" onClick={()=>setAttempt(value=>value+1)}>重新讀取</button></p>}
    {!pkg && !error && <LoadingIndicator>正在讀取組立</LoadingIndicator>}
    {pkg && ["queued","running","uploading"].includes(pkg.status??"") && <LoadingIndicator>{pkg.status==="running"?"正在解析組立":"等待解析組立"}</LoadingIndicator>}
    {pkg?.queueNotice && <p role="status">{pkg.queueNotice}</p>}
    {pkg?.parserStatus && <CompanyParserWorkNotice status={pkg.parserStatus} onRefresh={()=>setAttempt(value=>value+1)}/>}
    {pkg && !["queued","running","uploading"].includes(pkg.status??"") && !pkg.deliveryConfigurations.length && <p>請返回圖號工作台選擇主組立與交付組態。</p>}
    {pkg && pkg.deliveryConfigurations.length > 0 && <AssemblyBomDraft key={packageId + ":" + pkg.selectionVersion}
      url={base + "/bom"} configurations={pkg.deliveryConfigurations} mainEntryKey={pkg.mainEntryKey} mainLabel={main}
      editable={pkg.active === true && pkg.editable===true && permissions.allowsAction("numbering.workspace.update")} graph
      canCreate={permissions.allowsAction("numbering.create")}
      initialConfiguration={initialConfiguration} focusAttention={focusAttention} initialSelected={initialSelected}
      onSourceChanged={nextId=>{const destination=new URL(window.location.href);destination.searchParams.set("packageId",nextId);window.location.assign(destination.href);}}
      createdPart={createdPart} createdPartCode={createdPartCode}/>}
  </main>;
}
