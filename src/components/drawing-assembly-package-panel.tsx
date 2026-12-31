"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Download, RotateCw } from "lucide-react";
import { LoadingIndicator } from "@/components/loading-indicator";
import { AssemblyHttpError, assemblyRequest } from "@/lib/assembly-package-upload-client";
import { AssemblyBomDraft } from "./drawing-assembly-bom-draft";
import { CompanyParserWorkNotice } from "./company-parser-work-notice";
import type { CompanyParserWorkStatus } from "@/lib/windows-service-company-status";
import styles from "./drawing-assembly-package-panel.module.css";

export type PackageSummary = {
  queueNotice?: string | null;
  parserStatus?: CompanyParserWorkStatus | null;
  packageId:string; fileName:string; byteSize:number; nextOffset:number; transferBusy?:boolean; canFinalize?:boolean; stalled?:boolean; status:string; mainEntryKey:string|null;
  primaryBindingId:string|null; primaryConflict?:boolean; conflictingPrimaryBindingId?:string|null; diagnostic?:string; downloadAvailable:boolean; active?:boolean;
  selectionVersion:number; deliveryConfigurations:string[]; mainRelativePath?:string;
  mainCandidates?:{entryKey:string;relativePath:string}[]; bomConfigurations?:{name:string;rowCount:number}[];
  result?:{mainCandidates:string[]; configurationNames:string[]; diagnostic?:string; configurations:{
    name:string;references:{status:string;issues:{code:string;parentKey:string;parentPath?:string;reference:string}[]};bom?:{exceptionCount:number|null;rowCount?:number}
  }[]}|null;
};
type Collection = {data:PackageSummary|null;previousActive?:PackageSummary|null};
const messages:Record<string,string>={uploading:"傳輸中",queued:"等待 Windows 解析",running:"正在檢查參照與建立 BOM",needs_input:"需要選擇",blocked:"組立解析受阻",complete:"參照檢查通過"};
const ongoing=new Set(["queued","running","uploading"]);
const diagnostics:Record<string,string>={
  "工作原登入或來源已失效，請重新登入後重新分析組立結構本版內容。":"前次解析未通過授權或來源檢查。請核對目前的組立檔案及操作權限。",
  assembly_main_selection_required:"有多個可能的主組立，請選擇包內檔案。",
  assembly_active_configuration_unknown:"無法判定儲存時的組態，請選擇要交付的 SOLIDWORKS 組態。",
  assembly_document_manager_license_missing:"解析裝置尚未取得 Document Manager 授權。",
  assembly_document_manager_license_invalid:"解析裝置的 Document Manager 授權無法開啟此原生檔。",
  assembly_native_capability_unverified:"部分參照尚待確認，請查看下方明細。",
  assembly_reference_mapping_unknown:"包內參照無法唯一配對",
  assembly_component_reference_ambiguous:"包內有多個同名候選檔",
  assembly_component_source_alias_conflict:"不同來源對到同一個包內檔案，請核對檔名與目錄",
  assembly_component_identity_ambiguous:"無法區分同一父件下的元件實例",
  assembly_document_source_mismatch:"實際讀到的檔案和包內來源不一致",
  assembly_document_open_failed:"無法開啟包內的 CAD 檔案",
  assembly_bom_behavior_unknown:"無法確認此元件的 BOM 展開或排除設定",
  assembly_external_reference_result_incomplete:"未能讀完整外部參照",
  assembly_external_reference_reader_unavailable:"解析裝置無法讀取此檔的外部參照",
  assembly_reference_missing:"缺少必要子檔",
  assembly_external_reference_outside_package:"必要參照位於組立檔案外",
  assembly_virtual_component_reader_unverified:"內嵌虛擬件的參照尚未確認",
  assembly_child_configuration_missing:"缺少子件引用的組態",
  assembly_external_reference_configuration_unknown:"無法確認外部參照使用的組態"
};
type Props={base:string; editHeaders?:()=>Record<string,string>; frozen?:boolean; editable?:boolean; onChange?:(blocked:boolean,binding:string|null)=>void;
  relationTarget?: HTMLElement | null;
  downloadTarget?: HTMLElement | null;
  renderFileDownload?: (archive: { href: string; fileName: string } | null) => ReactNode;
  fileBindingId?: string;
  view?: "files" | "bom";
  onViewChange?: (view: "files" | "bom") => void;
  showViewSwitch?: boolean;
  uploadControl?:(context:{unfinished?:PackageSummary;activePackageId:string|null;downloadHref:string|null;archiveName?:string;ready:boolean;setBusy:(value:boolean)=>void})=>ReactNode};

export function DrawingAssemblyPackagePanel({base,editHeaders,frozen=false,editable=false,onChange,uploadControl,relationTarget,downloadTarget,renderFileDownload,fileBindingId,view,onViewChange,showViewSwitch=true}:Props) {
  const [collection,setCollection]=useState<Collection>({data:null});
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const mutating=useRef(false);
  const [awaitingReadback,setAwaitingReadback]=useState(false);
  const locked=busy || awaitingReadback;
  const [draftRevision,setDraftRevision]=useState(0);
  const onChangeRef=useRef(onChange);
  useEffect(()=>{onChangeRef.current=onChange;},[onChange]);
  const refresh=useCallback(async(signal:AbortSignal)=>{
    let response:Collection;
    try { response=await assemblyRequest<Collection>(base,{signal}); }
    catch (reason) {
      if (frozen && reason instanceof AssemblyHttpError && reason.status===404) response={data:null};
      else throw reason;
    }
    if (signal.aborted || mutating.current) return null;
    setAwaitingReadback(false);
    setCollection(response);setLoaded(true);setLoadError("");
    const pkg=response.data;
    if (!frozen) onChangeRef.current?.(!!pkg && (pkg.status!=="complete" || !pkg.primaryBindingId || !!pkg.primaryConflict),pkg?.primaryBindingId??null);
    return pkg;
  },[base,frozen]);
  useEffect(()=>{
    // Mutations refresh on settlement. An in-flight poll could otherwise replace
    // the upload controls with state from before the mutation.
    if (busy) return;
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const pkg=await refresh(abort.signal);
        if (!frozen && pkg && ongoing.has(pkg.status) && !abort.signal.aborted)
          timer=setTimeout(()=>void poll(),document.hidden || pkg.status==="queued" ? 15000:3000);
      } catch (reason) {
        if (!abort.signal.aborted) {
          const denied=reason instanceof AssemblyHttpError && (reason.status===401 || reason.status===403);
          if (denied) {setCollection({data:null});setLoaded(false);}
          setLoadError(reason instanceof AssemblyHttpError && reason.status===403 ? "目前無權限讀取組立檔案。" : reason instanceof Error?reason.message:"無法讀取組立檔案");
          if (!denied) timer=setTimeout(()=>void poll(),15000);
        }
      }
    }
    void poll();
    return ()=>{abort.abort();clearTimeout(timer);};
  },[refresh,frozen,busy,draftRevision]);
  const pkg = fileBindingId
    ? [collection.data, collection.previousActive].find(item => item?.primaryBindingId === fileBindingId)
    : collection.data;
  const url=(item:PackageSummary)=>frozen?base:base+"/"+encodeURIComponent(item.packageId);
  const downloadable=pkg?.downloadAvailable ? pkg : fileBindingId ? null : collection.previousActive;
  const mainPath=pkg?.mainRelativePath || pkg?.mainCandidates?.find(item=>item.entryKey===pkg.mainEntryKey)?.relativePath;
  const diagnostic=pkg?.diagnostic || pkg?.result?.diagnostic;
  const configs=pkg?.result?.configurations?.map(config=>config.name) ?? pkg?.bomConfigurations?.map(config=>config.name) ?? [];
  const choices=pkg?.result?.configurationNames ?? [];
  const issues=pkg?.result?.configurations?.flatMap(config=>config.references.issues.map(issue=>({...issue,configuration:config.name})))??[];
  const issueGroups=new Map<string,typeof issues>();
  for (const issue of issues) {
    const key=JSON.stringify([issue.configuration,issue.reference]);
    const group=issueGroups.get(key);
    if (group) group.push(issue);
    else issueGroups.set(key,[issue]);
  }
  async function run(fn:()=>Promise<unknown>) {
    if (locked || mutating.current) return;
    mutating.current=true;
    setBusy(true);setActionError("");
    try {await fn();}
    catch (reason) {
      if (reason instanceof AssemblyHttpError && reason.status===409 && reason.message.includes("組立包選擇已更新"))
        setActionError("組立檔案選擇已變更。請核對最新狀態，系統未自動重送。");
      else setActionError(reason instanceof Error?reason.message:"組立檔案操作失敗");
    }
    finally {
      mutating.current=false;
      setAwaitingReadback(true);
      setBusy(false);
      setDraftRevision(value=>value+1);
    }
  }
  function select(change:Record<string,unknown>) {
    if (!pkg) return;
    void run(()=>assemblyRequest(url(pkg),{method:"PATCH",headers:{...editHeaders?.(),"content-type":"application/json","idempotency-key":crypto.randomUUID()},
      body:JSON.stringify({...change,selectionVersion:pkg.selectionVersion})}));
  }
  const archive = downloadable ? { href: url(downloadable)+"/download", fileName: downloadable.fileName } : null;
  const download = archive && <a className="secondary-button dev129-package-download"
    href={archive.href} download={archive.fileName} title={archive.fileName}>
    <Download size={14} aria-hidden="true"/>下載整組檔案
  </a>;
  const canEditRelation = editable && !frozen && pkg?.active === true;
  const reparseAction = canEditRelation && pkg && !ongoing.has(pkg.status)
    ? <button type="button" className={styles.reparse} disabled={locked}
        onClick={()=>select({retryAnalysis:true})}>{locked ? <LoadingIndicator>更新組立檔案中</LoadingIndicator> :
        <><RotateCw size={14} aria-hidden="true"/>重新分析組立結構</>}</button> : null;
  const diagnosticText = diagnostic ? diagnostics[diagnostic] ?? diagnostic : null;
  const error = loadError || actionError;
  const relation = <div className="dev129-assembly-relation">
    {error ? <p role="alert">{error}</p> : !loaded ? <LoadingIndicator>正在讀取組立</LoadingIndicator> :
      !pkg ? <p>此檔案沒有可查看的組立關聯。</p> : null}
    {pkg && <>
      {ongoing.has(pkg.status) ? <LoadingIndicator>{messages[pkg.status]}</LoadingIndicator> :
        pkg.status==="blocked" ? <div className={styles.blocked}>
          <span role="status">{messages.blocked}{diagnosticText && ` · ${diagnosticText}`}</span>
          {reparseAction}
        </div> : (!configs.length || pkg.status==="needs_input") && <p role="status">{messages[pkg.status]??"尚無解析結果"}</p>}
      {pkg.queueNotice && <p role="status">{pkg.queueNotice} <a href="/settings/windows-service">查看處理電腦狀態</a></p>}
      {pkg.parserStatus && <CompanyParserWorkNotice status={pkg.parserStatus} onRefresh={() => setDraftRevision(n => n + 1)} />}
      {downloadable && downloadable.packageId!==pkg.packageId && <p>目前可下載 {downloadable.fileName}</p>}
      {diagnosticText && pkg.status!=="blocked" && <p>{diagnosticText}</p>}
      {pkg.status==="uploading" && !uploadControl && editable && !locked && <button type="button" className="ghost-button"
        onClick={()=>void run(()=>assemblyRequest(url(pkg)+"/upload",{method:"DELETE",headers:editHeaders?.()}))}>取消未完成的上傳</button>}
      {pkg.status==="needs_input" && !pkg.mainEntryKey && editable && <label>主組立
        <select defaultValue="" disabled={locked} onChange={e=>select({mainEntryKey:e.target.value})}><option value="" disabled>選擇主組立</option>
          {pkg.mainCandidates?.filter(item=>!pkg.result?.mainCandidates?.length || pkg.result.mainCandidates.includes(item.entryKey)).map(item=><option key={item.entryKey} value={item.entryKey}>{item.relativePath}</option>)}</select></label>}
      {pkg.primaryConflict && editable && <p role="status">現有 3D 主檔與 {mainPath} 內容不同。 <button type="button" disabled={locked}
        onClick={()=>select({acceptPrimaryReplacement:true,conflictingPrimaryBindingId:pkg.conflictingPrimaryBindingId})}>改用包內主檔</button></p>}
      {configs.length>0 && <AssemblyBomDraft editHeaders={editHeaders} key={pkg.packageId+":"+pkg.selectionVersion}
        reparseAction={pkg.status==="blocked" ? null : reparseAction}
        url={url(pkg)+"/bom"} configurations={configs} editable={canEditRelation && !locked && !ongoing.has(pkg.status)}
        mainEntryKey={pkg.mainEntryKey} mainLabel={mainPath} graph initialView="files"
        independentPackageId={frozen ? undefined : pkg.packageId}
        view={view} onViewChange={onViewChange} showViewSwitch={showViewSwitch}
        onSaved={()=>setDraftRevision(value=>value+1)}/>}
      {choices.length>0 && editable ? <section className="dev129-delivery-configurations" aria-label="要交付的 SOLIDWORKS 組態"><p><strong>要交付的 SOLIDWORKS 組態</strong></p>
        {choices.map(name=><label key={name}><input type="checkbox" disabled={locked || (pkg.deliveryConfigurations.length===1 && pkg.deliveryConfigurations[0]===name)}
          checked={pkg.deliveryConfigurations.includes(name)} onChange={e=>select({deliveryConfigurations:e.target.checked?[...pkg.deliveryConfigurations,name]:pkg.deliveryConfigurations.filter(n=>n!==name)})}/>{name}</label>)}</section>:null}
      {!configs.length && issueGroups.size>0 && <ul>{Array.from(issueGroups,([key,group])=>{
        const issue=group.find(item=>item.code==="assembly_component_reference_ambiguous" || item.code==="assembly_reference_missing")??group[0];
        const parent=issue.parentPath??issue.parentKey;
        const label=`${issue.configuration} · ${parent} → ${issue.reference}（${diagnostics[issue.code]??issue.code}）`;
        const details=Array.from(new Set(group.map(item=>`${item.parentPath??item.parentKey} · ${diagnostics[item.code]??item.code}`)));
        return <li key={key}>{details.length===1?label:<details><summary>{label}</summary><ul>{details.map(line=><li key={line}>{line}</li>)}</ul></details>}</li>;
      })}</ul>}
    </>}
  </div>;
  if (relationTarget === undefined) return <>
    {download && (downloadTarget ? createPortal(download, downloadTarget) : downloadTarget === undefined && download)}
    {relation}
  </>;
  return <>
    {editable && uploadControl?.({
      unfinished:collection.data?.status==="uploading"?collection.data:undefined,
      activePackageId:collection.data?.active?collection.data.packageId:collection.previousActive?.packageId??null,
      downloadHref:downloadable?url(downloadable)+"/download":null,archiveName:downloadable?.fileName,ready:loaded && !awaitingReadback,setBusy})}
    {error && (!relationTarget || relationTarget.hidden) && <p role="alert">{error}</p>}
    {downloadTarget ? createPortal(renderFileDownload ? renderFileDownload(archive) : download, downloadTarget) : download}
    {relationTarget && createPortal(relation, relationTarget)}
  </>;
}
