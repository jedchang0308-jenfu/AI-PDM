"use client";

import { IndependentBomAssemblyEntry } from "@/components/independent-bom-assembly-entry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { assemblyRequest } from "@/lib/assembly-package-upload-client";
import { AssemblyBomTree } from "@/components/assembly-bom-tree";
import { LoadingIndicator } from "@/components/loading-indicator";
import styles from "./assembly-bom-workspace.module.css";
import { bomNeedsAttention, bomUnitLabel, type BomTreeRow } from "@/lib/assembly-bom-tree";
import { assemblyFileRows, assemblyFileView } from "@/lib/assembly-file-tree";
import type { AssemblyStructure } from "@/lib/assembly-analysis-result";
import type { AssemblyReferenceImport } from "@/lib/assembly-reference";
import { AssemblyReferencePicker, missingTargets, useReferenceSearch } from "./assembly-reference-picker";
import { AssemblyModelPreview } from "./assembly-model-preview";
import type { AssemblyModelPreviewDescriptor } from "@/lib/assembly-model-previews";
import { bomReferenceLabel, type BomReferenceEvidence } from "./bom-reference-evidence";

function ReferenceSource({source}:{source:AssemblyReferenceImport}) {
  const [open,setOpen]=useState(false);
  const [status,setStatus]=useState("");
  const [sourceHref,setSourceHref]=useState("");
  useEffect(()=>{
    if(!open || !source.drawingId || !source.revisionId || source.sourceKind==="part_attachment" || source.sourceKind==="shared_model")return;
    const controller=new AbortController();
    setStatus("核對來源中…");
    setSourceHref("");
    void assemblyRequest<{data:{rowKey?:string;drawingId:string;revisionId:string;revision:{revision:string};files:{contentHash:string;fileName:string}[]}}>(
      `/api/numbering/drawings/${encodeURIComponent(source.drawingId)}/history/${encodeURIComponent(source.revisionId)}`,
      {signal:controller.signal,cache:"no-store"}
    ).then(({data})=>{
      if(controller.signal.aborted)return;
      const file=data.files.find(item=>item.contentHash===source.contentHash);
      if(data.rowKey && data.drawingId===source.drawingId && data.revisionId===source.revisionId && data.revision.revision===source.revision)
        setSourceHref(`/numbering/drawings?detail=${encodeURIComponent(data.rowKey)}&historyRevision=${encodeURIComponent(source.revisionId)}`);
      setStatus(data.drawingId===source.drawingId && data.revisionId===source.revisionId &&
        data.revision.revision===source.revision && source.contentHash && file
        ? `來源檔案 ${file.fileName} · 內容一致` : "來源已變動或無法比對");
    }).catch(()=>{if(!controller.signal.aborted)setStatus("無法核對來源");});
    return ()=>controller.abort();
  },[open,source]);
  return <details className={styles.referenceSource} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary><Check className={styles.fileOk} size={15} aria-hidden="true"/>引用 PDM 檔案</summary>
    {sourceHref ? <a href={sourceHref}><strong>{source.drawingNumber} · {source.revision} ↗</strong></a>
      : <strong>{source.drawingNumber || "圖號待確認"} · {source.revision || "版次待確認"}</strong>}
    <div>{source.relativePath}</div>
    <small>已固定引用時的內容</small>
    <div role="status">{status}</div>
  </details>;
}

type Row={rowKey:string;parentKey:string|null;entryKey:string|null;configuration:string;occurrenceKey?:string;reference?:string;componentName?:string;occurrences?:unknown[];virtual?:boolean;
  partId?:string|null;sourceEvidence?:BomReferenceEvidence;
  cadPartNumber?:string;drawingNumber?:string;quantity:string|null;unit:string|null;partNumber?:string;partRecordStatus?:string|null;disposition:string;
  suggestedPartId?:string|null;suggestedPartNumber?:string|null;includedInBom?:boolean|null;
  cadQuantity?:string|null;cadUnit?:string|null;quantityChange?:{previousQuantity:string|null;previousUnit:string|null;reason:string;resolved?:boolean}|null};
type Draft={rows:Row[];draftVersion:number;selectionVersion:number;configuration:string;
  previews?:AssemblyModelPreviewDescriptor[];previewCaptureAvailable?:boolean;
  motherCandidates?:{partId:string;partNumber:string;partName?:string}[];
  partAccess?:boolean;
  referenceImports?:AssemblyReferenceImport[];
  structure?:AssemblyStructure|null;parentPart?:{partId?:string|null;partNumber?:string|null;partRecordStatus?:string|null;partName?:string;sourceEvidence?:BomReferenceEvidence}|null;
  issues?:{parentKey:string;reference:string;code:string}[];
  references?:{status?:string;issues:{parentKey:string;reference:string;code:string}[]}|null};
const statuses:Record<string,string>={matched:"實際用料（已配對）",excluded:"不納入用料 BOM（圖檔保留）",needs_record:"實際用料（待建檔）",needs_number:"實際用料（待編號）",
  quantity_unknown:"用量待確認",conflict:"配對衝突",needs_purpose:"用途待確認",needs_mapping:"待配對",material:"實際用料",suggested:"建議料號（待確認）"};
function rowLabel(row:Row) {
  const instanceName = row.occurrences?.length ? null : row.componentName;
  const cadNumber = row.cadPartNumber?.trim();
  const fileName = row.reference?.split(/[\\/]/u).at(-1);
  const placeholder = cadNumber && /^(?:TBD|TBC|N\/A|NA|未定|待定)$/iu.test(cadNumber);
  return row.partNumber || (placeholder ? fileName : cadNumber) || row.drawingNumber || instanceName || row.reference || row.occurrenceKey || row.entryKey || "內嵌件";
}
export function AssemblyBomDraft({url,editHeaders,configurations,editable,mainEntryKey,mainLabel,onSaved,onSourceChanged,graph=false,initialConfiguration,focusAttention=false,initialSelected,initialView="bom",view:controlledView,onViewChange,showViewSwitch=true,independentPackageId,reparseAction}:{
  reparseAction?:React.ReactNode;
  editHeaders?:()=>Record<string,string>;url:string;configurations:string[];editable:boolean;mainEntryKey?:string|null;mainLabel?:string;onSaved?:()=>void;
  graph?:boolean;initialConfiguration?:string;focusAttention?:boolean;
  initialSelected?:string;
  onSourceChanged?:(packageId:string)=>void;
  initialView?:"files"|"bom";
  view?: "files" | "bom";
  onViewChange?: (view: "files" | "bom") => void;
  showViewSwitch?: boolean;
  independentPackageId?: string;
}) {
  const [fileKey,setFileKey] = useState<string | null>(null);
  const [sourceKey,setSourceKey] = useState<string | null>(null);
  const [localView, setLocalView] = useState(initialView);
  const view = controlledView ?? localView;
  const setView = onViewChange ?? setLocalView;
  const [showExcluded,setShowExcluded]=useState(false);
  const [reparsing,setReparsing]=useState(false);
  const [name,setName]=useState(configurations.includes(initialConfiguration??"")?initialConfiguration!:configurations[0]);
  const currentName=useRef(name);
  const [draft,setDraft]=useState<Draft|null>(null);
  const [editing,setEditing]=useState<string|null>(initialSelected||null);
  const [error,setError]=useState("");
  const selectConfiguration = useCallback((next: string) => {
    currentName.current = next;
    setName(next); setSourceKey(null); setFileKey(null); setEditing(null); setDraft(null); setError("");
  }, []);
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    const result=await assemblyRequest<{data:Draft}>(url+"?configuration="+encodeURIComponent(name),{signal});
    if (!signal?.aborted && currentName.current===name) {
      setDraft(result.data);
      if (focusAttention) setEditing(current => current ?? result.data.rows.find(bomNeedsAttention)?.rowKey ?? null);
    }
  },[url,name,focusAttention]);
  useEffect(()=>{
    const abort=new AbortController();
    void refresh(abort.signal).catch(reason=>{if (!abort.signal.aborted) setError(reason instanceof Error?reason.message:"草稿讀取失敗");});
    return ()=>abort.abort();
  },[refresh]);
  const exceptions=(draft?.rows.filter(bomNeedsAttention).length??0)+(draft?.issues?.length??0);
  const parents=new Map(draft?.rows.map(row=>[row.rowKey,rowLabel(row)])??[]);
  if (mainEntryKey && mainLabel) parents.set(mainEntryKey,mainLabel);
  const bomRows=draft?.rows.filter(row=>showExcluded || (row.includedInBom!==false && row.disposition!=="excluded"))??[];
  const selected=bomRows.find(row=>row.rowKey===editing);
  const fileRows=useMemo(()=>draft?.structure && mainEntryKey?assemblyFileRows(draft.structure,mainEntryKey):[],[draft,mainEntryKey]);
  const targets=useMemo(()=>graph && editable && view==="files"?missingTargets(fileRows):[],[graph,editable,view,fileRows]);
  const target=targets.find(group=>fileKey && group.keys.includes(fileKey));
  const packageUrl=url.replace(/\/bom$/u,"");
  const candidates=useReferenceSearch(targets,packageUrl,name,draft?.selectionVersion??0);
  const fileView=assemblyFileView(fileRows,mainEntryKey??"");
  const selectedFile:BomTreeRow|undefined=fileKey && fileKey===mainEntryKey
    ? {rowKey:fileKey,parentKey:null,entryKey:fileKey,configuration:name,reference:mainLabel||"主組立",fileStatus:"found",quantity:null,unit:null,disposition:"matched"}
    : fileView.rows.find(row=>row.rowKey===fileKey)??fileRows.find(row=>row.rowKey===fileKey);
  const fileDependencies=fileView.dependencies.filter(row=>row.ownerKey===selectedFile?.rowKey);
  if(selectedFile && selectedFile.rowKey===mainEntryKey) {
    // A single missing file can be referenced by multiple occurrences.
    const identity=(row:BomTreeRow)=>JSON.stringify([row.reference,row.configuration]);
    const seen=new Set(fileDependencies.filter(row=>row.fileStatus==="missing").map(identity));
    for(const row of fileView.dependencies) {
      if(row.fileStatus!=="missing" || seen.has(identity(row)))continue;
      seen.add(identity(row));
      fileDependencies.push(row);
    }
  }
  const fileName=selectedFile?.reference||selectedFile?.componentName||"組件";
  const source=selectedFile?.entryKey ? draft?.referenceImports?.find(item=>item.entryKey===selectedFile.entryKey) : undefined;
  const extension=fileName.match(/\.([a-z0-9_]{1,10})$/iu)?.[1];
  const missingDependencies=fileDependencies.filter(row=>row.fileStatus==="missing");
  const configurationMissing=selectedFile && draft?.references?.issues?.some(issue=>
    issue.code==="assembly_child_configuration_missing" && issue.reference===selectedFile.reference && issue.parentKey===selectedFile.parentKey);
  const ok=<Check className={styles.fileOk} size={15} strokeWidth={2.5} aria-hidden="true"/>;
  const warning=<TriangleAlert className={styles.fileAlert} size={15} aria-hidden="true"/>;
  const previewBySource=new Map(draft?.previews?.map(image=>[JSON.stringify([image.entryKey,image.configuration]),image]));
  function previewHref(entryKey:string|null|undefined,configuration:string) {
    const image=previewBySource.get(JSON.stringify([entryKey,configuration]));
    if(!image)return undefined;
    return url+"?"+new URLSearchParams({configuration:name,previewEntryKey:image.entryKey,modelConfiguration:configuration,previewHash:image.sourceSha256});
  }
  const suggestedMother=draft?.motherCandidates?.length===1?draft.motherCandidates[0]:null;
  const mother=draft?.parentPart?.partNumber?draft.parentPart:suggestedMother;
  const motherInvalid=Boolean(draft?.parentPart?.partId && Object.hasOwn(draft.parentPart,"partRecordStatus") &&
    (!draft.parentPart.partRecordStatus || ["Obsolete","Merged","Cancelled"].includes(draft.parentPart.partRecordStatus)));
  async function reparse() {
    if (!draft || reparsing) return;
    setReparsing(true);setError("");
    try {
      await assemblyRequest(url.replace(/\/bom$/u,""),{method:"PATCH",headers:{...editHeaders?.(),"content-type":"application/json","idempotency-key":crypto.randomUUID()},
        body:JSON.stringify({selectionVersion:draft.selectionVersion,retryAnalysis:true})});
      onSaved?.();window.location.reload();
    } catch(reason) {setError(reason instanceof Error?reason.message:"無法重新解析");setReparsing(false);}
  }
  function details(row:Row) {
    const label=rowLabel(row);
    const referenceName=row.reference?.split(/[\\/]/u).at(-1);
    const occurrences=(row.occurrences as {occurrenceKey?:string}[]|undefined)?.map(value=>value.occurrenceKey).filter((value):value is string=>Boolean(value))??[];
    const sourceKeys=occurrences.length?occurrences:row.occurrenceKey?[row.occurrenceKey]:[];
    const preview=!row.virtual?previewHref(row.entryKey,row.configuration):undefined;
    const cadQuantityDiffers=row.cadQuantity!==undefined &&
      (row.cadQuantity!==row.quantity || bomUnitLabel(row.cadUnit)!==bomUnitLabel(row.unit));
    return <>
      <header className={styles.componentHeader}>
        <div><strong>{label}</strong><small>模型組態：{row.configuration}</small></div>
        {preview && <AssemblyModelPreview href={preview} name={label}/>}
      </header>
      {row.disposition!=="excluded" && row.includedInBom!==false && <>
      <p>用量 {row.quantity??"待確認"} {bomUnitLabel(row.unit)}</p>
      {cadQuantityDiffers && <p className={styles.quantityNotice}>CAD 用量 {row.cadQuantity??"待確認"} {bomUnitLabel(row.cadUnit)}</p>}
      {row.quantityChange && row.quantityChange.previousQuantity!==row.quantity && <p>
        前次人工用量 {row.quantityChange.previousQuantity??"待確認"} {bomUnitLabel(row.quantityChange.previousUnit)}
      </p>}
      {row.quantityChange?.reason==="needs_review" && !row.quantityChange.resolved && <p role="status">來源用量或單位有變，請核對。</p>}
      {(row.disposition==="conflict" || row.disposition==="quantity_unknown") && <p role="status" className={styles.quantityNotice}>{statuses[row.disposition]}</p>}
      {row.partNumber && row.disposition!=="excluded" && ["Draft","NeedInfo"].includes(row.partRecordStatus??"") &&
        <span className="status-badge warning">料號尚未正式發布</span>}
      {row.suggestedPartId && !row.partNumber && <div className={styles.partSuggestion}>
        <div><small>建議料號</small><strong>{row.suggestedPartNumber}</strong></div>
      </div>}
      <p>{statuses[row.disposition]??row.disposition}</p>
      {row.partId && row.disposition==="matched" && bomReferenceLabel(row.sourceEvidence) && <small>料號依據：{bomReferenceLabel(row.sourceEvidence)}</small>}
      </>}
      {(row.disposition==="excluded" || row.includedInBom===false) && <p>不納入用料 BOM（圖檔保留）</p>}
      {(preview || referenceName || row.cadQuantity!==undefined || sourceKeys.length>0) && <details className={styles.cadDetails}>
        <summary>CAD 資料</summary>
        {preview && <AssemblyModelPreview href={preview} name={label} large/>}
        {referenceName && referenceName!==label && <p>{referenceName}</p>}
        {row.cadQuantity!==undefined && <p>CAD 用量 {row.cadQuantity??"待確認"} {bomUnitLabel(row.cadUnit)}</p>}
        {draft?.structure && <div className={styles.cadSources}>{sourceKeys.map(key=><button key={key} type="button" className="ghost-button" onClick={()=>{
          setSourceKey(key);
        }}>{sourceKeys.length>1?`CAD 來源 ${draft.structure?.rows.find(source=>source.occurrenceKey===key)?.componentName||"組件"}`:"查看 CAD 來源"}</button>)}</div>}
      </details>}
    </>;
  }
  const excludedVisibility=<label className={styles.excludedVisibility}><input type="checkbox" checked={showExcluded}
    onChange={event=>setShowExcluded(event.target.checked)}/>顯示未納入項目</label>;
  if (independentPackageId && view === "bom") return <IndependentBomAssemblyEntry packageId={independentPackageId}
    configuration={name} configurations={configurations} onConfigurationChange={selectConfiguration} onBack={() => setView("files")} />;
  const shortcut=<button type="button" className={styles.contextLink}
    onClick={()=>setView("bom")}>{independentPackageId?"開啟用料 BOM":"查看用料 BOM"} →</button>;
  return <div className={graph?styles.editor:"dev129-bom"}>
    {graph && view==="bom" && <div className={styles.viewSwitch}>
      {initialView==="files" && <button type="button" className={styles.contextLink} onClick={()=>{setView("files");setSourceKey(null);}}>← 返回圖檔結構</button>}
      {initialView==="files" && !showViewSwitch && <strong>用料 BOM</strong>}
      <strong>{draft?.parentPart?.partNumber || "母件待指定"}</strong>
      <small>{draft?.parentPart?.partName} · 唯讀</small>
      {draft?.structure && <button type="button" className={styles.contextLink} aria-expanded={sourceKey!==null}
        onClick={()=>setSourceKey(sourceKey===null?"":null)}>查看來源</button>}
    </div>}
    {(!graph || !draft) && <label>目前查看的 SOLIDWORKS 組態 <select value={name} onChange={e=>{
      currentName.current=e.target.value;setName(e.target.value);setEditing(null);setDraft(null);setError("");
    }}>
      {configurations.map(n=><option key={n}>{n}</option>)}</select></label>}
    {error && <p role="alert">{error}</p>}
    {!draft && !error && <LoadingIndicator>正在讀取 BOM</LoadingIndicator>}
    {graph && draft && view==="files" && !draft.structure && <div>
      <p>此版未保存完整圖檔結構。請更新 <a href="/settings/windows-service">Windows 解析服務</a> 至支援 v3 的版本，再從可編輯的圖面重新解析。{shortcut}</p>
      {draft.references?.issues.length ? <ul aria-label="已知參照問題">{[...new Set(draft.references.issues.map(issue=>
        (issue.code==="assembly_reference_missing" ? "缺檔 · " : "待核對 · ")+issue.reference))].map(label=><li key={label}>{label}</li>)}</ul>:null}
    </div>}
    {!!targets.length && <div className={styles.missingTargets} role="group" aria-label="從 PDM 補檔">
      {targets.slice(0,24).map(({row,keys,instances})=>{
        const result=candidates?.get(row.rowKey);
        return <button type="button" key={row.rowKey} aria-pressed={Boolean(fileKey && keys.includes(fileKey))}
          onClick={()=>setFileKey(row.rowKey)}>{result?.relativePath||row.reference}{instances>1?" × "+instances:""} · {result ? result.data.length ? "查看候選" : "另行查找" : "查找檔案"}</button>;
      })}
      {targets.length>24 && <small>其餘缺檔請在結構中點選查找。</small>}
    </div>}
    {graph && draft && view==="files" && editable && (!draft.structure || draft.previewCaptureAvailable===false) &&
      (reparseAction !== undefined ? reparseAction :
        <button type="button" className="secondary-button" disabled={reparsing} onClick={()=>void reparse()}>
          {reparsing?<LoadingIndicator>正在派送解析</LoadingIndicator>:"重新解析"}
        </button>)}
    {graph && draft && (view==="bom" || draft.structure) && <div className={styles.body}>
      <AssemblyBomTree key={name+view} rows={view==="files"?fileView.rows:bomRows} dependencies={view==="files"?fileView.dependencies:undefined} kind={view} mainEntryKey={mainEntryKey} mainLabel={view==="files"?mainLabel:draft.parentPart?.partNumber||"母件料號待指定"} selected={view==="files"?fileKey:editing}
        previewHref={previewHref}
        toolbarExtra={view==="bom"?excludedVisibility:shortcut}
        rootContent={view==="bom" && draft.partAccess!==false ? <div className={styles.mother}>
          <div className={styles.motherIdentity}>
            <div className={styles.motherHeading}>
              <span>{motherInvalid?"待重新確認":draft.parentPart?.partNumber?"母件":suggestedMother?"建議母件":"母件待指定"}</span>
              {mother && <> <strong>{mother.partNumber}</strong></>}
            </div>
            {mother?.partName && <span className={styles.motherName} title={mother.partName}>{mother.partName}</span>}
            {draft.parentPart?.sourceEvidence?.matchBasis==="unique_manufacturing" && <small>依唯一製造關聯帶入母件</small>}
          </div>
        </div> : undefined}
        attentionAvailable={view==="files" || draft.partAccess!==false}
        configuration={name} configurations={configurations}
        onConfigurationChange={selectConfiguration}
        onSelect={key=>{setSourceKey(null);(view==="files"?setFileKey:setEditing)(key);}}
        onToggleSelect={key=>{setSourceKey(null);(view==="files"?setFileKey:setEditing)(current=>current===key?null:key);}}
        issues={view==="files"?draft.references?.issues:draft.issues}/>
      {view==="files" && selectedFile && <aside key={selectedFile.rowKey} className={`${styles.detail} ${styles.fileDetail}`} aria-label="圖檔明細">
        <button type="button" className={`icon-button ${styles.detailClose}`} aria-label="關閉明細" onClick={()=>setFileKey(null)}>×</button>
        <strong>{extension ? fileName.slice(0,-extension.length-1) : fileName}</strong>
        <div className={styles.fileMeta}>
          {extension && <span>{extension.toUpperCase()}</span>}
          {configurationMissing || !selectedFile.configuration
            ? <b className={styles.fileAlert}>{warning}{configurationMissing ? `缺少模型組態「${selectedFile.configuration||"指定組態"}」` : "模型組態待確認"}</b>
            : <b>{selectedFile.fileStatus==="found" && ok}模型組態 {selectedFile.configuration}</b>}
        </div>
        {selectedFile.fileStatus==="embedded" && <small>{ok}內嵌於組立檔</small>}
        {selectedFile.fileStatus==="found" && (source
          ? <ReferenceSource key={source.revisionId+source.contentHash} source={source}/>
          : selectedFile.entryKey && Array.isArray(draft.referenceImports)
            ? <small>{ok}隨組立檔上傳</small>
            : <small className={styles.fileAlert}>{warning}來源待確認</small>)}
        {selectedFile.fileStatus==="suppressed" && <small>本組態已抑制</small>}
        {selectedFile.fileStatus==="missing" && <div className={styles.fileWarning}>
          <strong>{warning}缺檔 · {fileName}</strong>
          <div>尚無法檢查此檔案的下層參照。</div>
          {target ?
            <AssemblyReferencePicker editHeaders={editHeaders} url={packageUrl} configuration={name}
              initial={candidates?.get(target.row.rowKey)} count={target.instances}
              rowKey={target.row.rowKey} reference={selectedFile.reference!} selectionVersion={draft.selectionVersion} draftVersion={draft.draftVersion}
              onAdopted={packageId=>{onSaved?.();onSourceChanged?.(packageId);}}/> :
            editable ? <small>請從「加入其他檔案」補檔。</small> : <small>唯讀，請由編輯者補檔。</small>}
        </div>}
        {fileDependencies.length>0 && <details className={missingDependencies.length?styles.fileWarning:undefined} open={missingDependencies.length>0}>
          <summary>{missingDependencies.length ? <>{warning}缺少外部參照（{missingDependencies.length}）</> : <>{ok}外部參照完整（{fileDependencies.length}）</>}</summary>
          <ul className={styles.dependencies}>{[...missingDependencies,...fileDependencies.filter(row=>row.fileStatus!=="missing")].map(row=><li key={row.rowKey}>
            <button type="button" className="ghost-button" onClick={()=>setFileKey(row.rowKey)}
              aria-label={`查看依賴 ${row.reference}`}>{row.fileStatus==="missing"?warning:row.fileStatus==="found" && ok}{row.reference}</button>
            {row.fileStatus==="missing" && <span>缺檔</span>}
          </li>)}</ul>
        </details>}
        {selectedFile.fileStatus==="found" && previewHref(selectedFile.entryKey,selectedFile.configuration) && <AssemblyModelPreview
          href={previewHref(selectedFile.entryKey,selectedFile.configuration)!} name={fileName} large/>}
        <details className={styles.fileCad} open>
          <summary>CAD 資料</summary>
          {selectedFile.fileStatus!=="missing" && <p>{selectedFile.fileStatus==="found" && ok}{fileName}</p>}
          {selectedFile.drawingNumber && <p>{ok}CAD 圖號 {selectedFile.drawingNumber}</p>}
          {selectedFile.rowKey!==mainEntryKey && <p>{selectedFile.fileStatus==="found" && ok}{selectedFile.referenceKind==="geometry"?"幾何外部參照":"組立元件參照"}</p>}
        </details>
      </aside>}
      {view==="bom" && sourceKey!==null && <aside className={styles.detail} aria-label="CAD 來源">
        <button type="button" className={styles.detailClose} aria-label="關閉來源" onClick={()=>setSourceKey(null)}>×</button>
        <strong>{mainLabel}</strong><p>模型組態：{name} · 唯讀</p>
        <ul>{(sourceKey?fileRows.filter(row=>row.rowKey===sourceKey):fileView.rows).map(row=>
          <li key={row.rowKey}>{row.reference||row.componentName} · {row.configuration}</li>)}</ul>
      </aside>}
      {selected && <aside hidden={view!=="bom" || sourceKey!==null} className={styles.detail} aria-label="BOM 組件明細">
        <button type="button" className={`icon-button ${styles.detailClose}`} aria-label="關閉明細" title="關閉明細" onClick={()=>setEditing(null)}>×</button>
        {details(selected)}
      </aside>}
    </div>}
    {!graph && draft && <>{excludedVisibility}<p>{bomRows.length} 列 · {exceptions} 列待處理</p><ul className="canonical-record-list">
      {bomRows.map(row=><li key={row.rowKey}><strong>{rowLabel(row)}</strong> <span>{row.quantity??"用量待確認"} {bomUnitLabel(row.unit)} · {statuses[row.disposition]??row.disposition}</span>
        {row.partId && row.disposition==="matched" && bomReferenceLabel(row.sourceEvidence) && <small>料號依據：{bomReferenceLabel(row.sourceEvidence)}</small>}
        {row.partNumber && row.disposition!=="excluded" && ["Draft","NeedInfo"].includes(row.partRecordStatus??"") && <span className="status-badge warning" title="可供研發、試製及領料使用；正式用途請先核對發布狀態。">料號尚未正式發布</span>}
        <small>{row.reference && rowLabel(row)!==row.reference && `${row.reference} · `}{row.parentKey && `父件 ${parents.get(row.parentKey)??row.parentKey} · `}模型組態：{row.configuration}</small>
      </li>)}</ul></>}
  </div>;
}
