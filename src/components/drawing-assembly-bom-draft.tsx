"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { assemblyRequest, AssemblyHttpError } from "@/lib/assembly-package-upload-client";
import { AssemblyBomTree } from "@/components/assembly-bom-tree";
import { LoadingIndicator } from "@/components/loading-indicator";
import styles from "./assembly-bom-workspace.module.css";
import { bomNeedsAttention, bomUnitEditValue, bomUnitLabel, type BomTreeRow } from "@/lib/assembly-bom-tree";
import { assemblyFileRows, assemblyFileView } from "@/lib/assembly-file-tree";
import type { AssemblyStructure } from "@/lib/assembly-analysis-result";
import type { AssemblyReferenceImport } from "@/lib/assembly-reference";
import { AssemblyReferencePicker } from "./assembly-reference-picker";
import { AssemblyModelPreview } from "./assembly-model-preview";
import type { AssemblyModelPreviewDescriptor } from "@/lib/assembly-model-previews";

type Row={rowKey:string;parentKey:string|null;entryKey:string|null;configuration:string;occurrenceKey?:string;reference?:string;componentName?:string;occurrences?:unknown[];virtual?:boolean;
  cadPartNumber?:string;drawingNumber?:string;quantity:string|null;unit:string|null;partNumber?:string;partRecordStatus?:string|null;disposition:string;
  suggestedPartId?:string|null;suggestedPartNumber?:string|null;includedInBom?:boolean|null;
  cadQuantity?:string|null;cadUnit?:string|null;quantityChange?:{previousQuantity:string|null;previousUnit:string|null;reason:string;resolved?:boolean}|null};
type Draft={rows:Row[];draftVersion:number;selectionVersion:number;configuration:string;
  previews?:AssemblyModelPreviewDescriptor[];previewCaptureAvailable?:boolean;
  motherCandidates?:{partId:string;partNumber:string;partName?:string}[];
  partAccess?:boolean;
  referenceImports?:AssemblyReferenceImport[];
  structure?:AssemblyStructure|null;parentPart?:{partId?:string|null;partNumber?:string|null;partRecordStatus?:string|null;partName?:string}|null;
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
type Save=(rowKey:string,patch:Record<string,string|boolean|null>)=>Promise<void>;
type Part={entityId:string;displayCode:string;displayName:string};

function BomPurpose({row,save}:{row:Row;save:Save}) {
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  async function choose(includedInBom:boolean) {
    setSaving(true);setError("");
    try {await save(row.rowKey,{includedInBom});}
    catch(reason){setError(reason instanceof Error?reason.message:"用途儲存失敗，請重新選擇");}
    finally{setSaving(false);}
  }
  const included=row.includedInBom!==undefined?row.includedInBom:row.disposition==="excluded"?false:row.disposition==="needs_purpose"?null:true;
  return <><fieldset className={styles.bomInclusion} disabled={saving} aria-label={`${rowLabel(row)} 的 BOM 用途`}>
    <legend>納入用料 BOM？{included===null && <small className={styles.missingValue}>待確認</small>}</legend>
    <div>
      <label><input type="radio" name={`bom-inclusion-${row.rowKey}`} checked={included===true}
        onChange={()=>void choose(true)}/>納入</label>
      <label><input type="radio" name={`bom-inclusion-${row.rowKey}`} checked={included===false}
        onChange={()=>void choose(false)}/>不納入（圖檔保留）</label>
    </div>
  </fieldset>{saving && <LoadingIndicator>儲存中…</LoadingIndicator>}{error && <p role="alert">{error}</p>}</>;
}

function PartLookup({onChoose,missing=false}:{onChoose:(part:Part)=>void;missing?:boolean}) {
  const noticeId=useId();
  const [query,setQuery]=useState("");
  const [matches,setMatches]=useState<Part[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{
    const abort=new AbortController();
    if (!query.trim()) return;
    const timer=setTimeout(()=>{
      void assemblyRequest<{results:Part[]}>("/api/numbering/search?entityType=part_number&limit=12&query="+encodeURIComponent(query.trim()),{signal:abort.signal})
        .then(res=>{if (!abort.signal.aborted) setMatches(res.results);})
        .catch(()=>{if (!abort.signal.aborted) setError("無法查詢料號");});
    },200);
    return ()=>{clearTimeout(timer);abort.abort();};
  },[query]);
  return <><label><span className={styles.fieldHeading}>查找料號{missing && <small id={noticeId} className={styles.missingValue}>尚未指定料號</small>}</span>
    <input aria-label="查找料號" aria-describedby={missing?noticeId:undefined} value={query} onChange={e=>{setQuery(e.target.value);setMatches([]);setError("");}}/></label>
    {matches.map(part=><button type="button" key={part.entityId} onClick={()=>onChoose(part)}>{part.displayCode} {part.displayName}</button>)}
    {error && <p role="alert">{error}</p>}</>;
}

function EditRow({row,save,partAccess=true}:{row:Row;save:Save;partAccess?:boolean}) {
  const [quantity,setQuantity]=useState(row.quantity??"");
  const [unit,setUnit]=useState(bomUnitLabel(row.unit));
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  async function persist(patch:Record<string,string|null>) {
    if (saving) return;
    setSaving(true);setError("");
    try {
      const normalizedPatch={...patch};
      if (Object.hasOwn(patch,"unit")) normalizedPatch.unit=typeof patch.unit==="string"?bomUnitEditValue(patch.unit,row.unit):null;
      await save(row.rowKey,normalizedPatch);
    }
    catch (reason) {setError(reason instanceof Error?reason.message:"儲存失敗");}
    finally {setSaving(false);}
  }
  const changed=quantity!==(row.quantity??"") || bomUnitEditValue(unit,row.unit)!==row.unit;
  const needsReview=row.quantityChange?.reason==="needs_review" && !row.quantityChange.resolved;
  const lookup=<PartLookup missing={partAccess && !row.partNumber && !row.suggestedPartId} onChoose={part=>void persist({partId:part.entityId,disposition:"matched"})}/>;
  return <fieldset className={styles.quantityEditor} disabled={saving} aria-label="BOM 用量與料號">
    <div className={styles.quantityFields}>
      <label><span className={styles.fieldHeading}>用量{!quantity.trim() && <small className={styles.missingValue}>待填寫</small>}</span>
        <input aria-label="用量" aria-invalid={!quantity.trim() || undefined} inputMode="decimal" value={quantity} onChange={e=>setQuantity(e.target.value)} /></label>
      <label><span className={styles.fieldHeading}>單位{!unit.trim() && <small className={styles.missingValue}>待填寫</small>}</span>
        <input aria-label="單位" aria-invalid={!unit.trim() || undefined} value={unit} onChange={e=>setUnit(e.target.value)} /></label>
    </div>
    {(changed || needsReview) && <button type="button" className="secondary-button"
      onClick={()=>void persist({quantity:quantity||null,unit:unit||null})}>{needsReview && !changed?"確認用量":"儲存用量"}</button>}
    {saving && <LoadingIndicator>儲存中…</LoadingIndicator>}
    {row.partNumber || row.suggestedPartId ? <details className={styles.partPicker}>
      <summary>{row.partNumber?"改選料號":"查找其他料號"}</summary>{lookup}
    </details> : <div className={styles.partPicker}>{lookup}</div>}
    {error && <p role="alert">{error} <button type="button" onClick={()=>void persist({quantity:quantity||null,unit:unit||null})}>重試用量與單位</button></p>}
  </fieldset>;
}

export function AssemblyBomDraft({url,configurations,editable,mainEntryKey,mainLabel,onSaved,onSourceChanged,graph=false,initialConfiguration,focusAttention=false,initialSelected,createdPart,createdPartCode,canCreate=false,initialView="bom",view:controlledView,onViewChange,showViewSwitch=true}:{
  url:string;configurations:string[];editable:boolean;mainEntryKey?:string|null;mainLabel?:string;onSaved?:()=>void;
  graph?:boolean;initialConfiguration?:string;focusAttention?:boolean;
  initialSelected?:string;createdPart?:string;createdPartCode?:string;
  canCreate?:boolean;
  onSourceChanged?:(packageId:string)=>void;
  initialView?:"files"|"bom";
  view?: "files" | "bom";
  onViewChange?: (view: "files" | "bom") => void;
  showViewSwitch?: boolean;
}) {
  const [localView, setLocalView] = useState(initialView);
  const view = controlledView ?? localView;
  const setView = onViewChange ?? setLocalView;
  const [motherOpen,setMotherOpen]=useState(false);
  const [showExcluded,setShowExcluded]=useState(false);
  const [motherSaving,setMotherSaving]=useState(false);
  const [reparsing,setReparsing]=useState(false);
  const [name,setName]=useState(configurations.includes(initialConfiguration??"")?initialConfiguration!:configurations[0]);
  const currentName=useRef(name);
  const [draft,setDraft]=useState<Draft|null>(null);
  const [editing,setEditing]=useState<string|null>(initialSelected||null);
  const [error,setError]=useState("");
  const [editorEpoch,setEditorEpoch]=useState(0);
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
  const save:Save=async(rowKey,patch)=>{
    if (!draft) return;
    try {
      const response=await assemblyRequest<{data:Draft}>(url,{method:"PATCH",headers:{"content-type":"application/json","idempotency-key":crypto.randomUUID()},
        body:JSON.stringify({configuration:name,rowKey,selectionVersion:draft.selectionVersion,draftVersion:draft.draftVersion,...patch})});
      if(currentName.current===name) setDraft(response.data);
      onSaved?.();
    } catch (reason) {
      if (reason instanceof AssemblyHttpError && reason.status===409) await refresh();
      throw reason;
    }
  };
  const exceptions=(draft?.rows.filter(bomNeedsAttention).length??0)+(draft?.issues?.length??0);
  const parents=new Map(draft?.rows.map(row=>[row.rowKey,rowLabel(row)])??[]);
  if (mainEntryKey && mainLabel) parents.set(mainEntryKey,mainLabel);
  const bomRows=draft?.rows.filter(row=>showExcluded || (row.includedInBom!==false && row.disposition!=="excluded"))??[];
  const selected=bomRows.find(row=>row.rowKey===editing);
  const fileRows=draft?.structure && mainEntryKey?assemblyFileRows(draft.structure,mainEntryKey):[];
  const fileView=assemblyFileView(fileRows,mainEntryKey??"");
  const selectedFile:BomTreeRow|undefined=editing && editing===mainEntryKey
    ? {rowKey:editing,parentKey:null,entryKey:editing,configuration:name,reference:mainLabel||"主組立",fileStatus:"found",quantity:null,unit:null,disposition:"matched"}
    : fileView.rows.find(row=>row.rowKey===editing)??fileRows.find(row=>row.rowKey===editing);
  const fileDependencies=fileView.dependencies.filter(row=>row.ownerKey===selectedFile?.rowKey);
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
  async function chooseMother(part:Part, suggested=false) {
    setMotherSaving(true);
    try {await save("$mother",{partId:part.entityId,...(suggested?{action:"adopt_mother_suggestion"}:{})});setMotherOpen(false);}
    catch(reason){setError(reason instanceof Error?reason.message:"母件料號儲存失敗");}
    finally {setMotherSaving(false);}
  }
  async function reparse() {
    if (!draft || reparsing) return;
    setReparsing(true);setError("");
    try {
      await assemblyRequest(url.replace(/\/bom$/u,""),{method:"PATCH",headers:{"content-type":"application/json","idempotency-key":crypto.randomUUID()},
        body:JSON.stringify({selectionVersion:draft.selectionVersion,retryAnalysis:true})});
      onSaved?.();window.location.reload();
    } catch(reason) {setError(reason instanceof Error?reason.message:"無法重新解析");setReparsing(false);}
  }
  function createPartHref(row:Row) {
    const destination=new URL(window.location.href);
    destination.searchParams.set("node",row.rowKey);
    destination.searchParams.set("configuration",name);
    destination.searchParams.delete("createdPart");
    destination.searchParams.delete("createdPartCode");
    return "/numbering/create?"+new URLSearchParams({from:"part",goal:"part",
      returnTo:destination.pathname+destination.search});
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
      {editable && <BomPurpose row={row} save={save}/>}
      {row.disposition!=="excluded" && row.includedInBom!==false && <>
      {!editable && <p>用量 {row.quantity??"待確認"} {bomUnitLabel(row.unit)}</p>}
      {cadQuantityDiffers && <p className={styles.quantityNotice}>CAD 用量 {row.cadQuantity??"待確認"} {bomUnitLabel(row.cadUnit)}</p>}
      {row.quantityChange && row.quantityChange.previousQuantity!==row.quantity && <p>
        前次人工用量 {row.quantityChange.previousQuantity??"待確認"} {bomUnitLabel(row.quantityChange.previousUnit)}
        {editable && row.quantityChange.previousQuantity!==null && row.quantityChange.previousUnit===row.unit &&
          <button type="button" className="secondary-button" onClick={()=>void save(row.rowKey,{action:"restore_previous_quantity"}).then(()=>setEditorEpoch(value=>value+1)).catch(reason=>setError(reason instanceof Error?reason.message:"還原失敗"))}>改回前次用量</button>}
      </p>}
      {row.quantityChange?.reason==="needs_review" && !row.quantityChange.resolved && <p role="status">來源用量或單位有變，請核對。</p>}
      {(row.disposition==="conflict" || row.disposition==="quantity_unknown" && (!editable || row.quantity!==null)) && <p role="status" className={styles.quantityNotice}>{statuses[row.disposition]}</p>}
      {row.partNumber && row.disposition!=="excluded" && ["Draft","NeedInfo"].includes(row.partRecordStatus??"") &&
        <span className="status-badge warning">料號尚未正式發布</span>}
      {row.suggestedPartId && !row.partNumber && <div className={styles.partSuggestion}>
        <div><small>建議料號</small><strong>{row.suggestedPartNumber}</strong></div>
        {editable && <button type="button" className="primary-button" onClick={()=>void save(row.rowKey,{partId:row.suggestedPartId!,disposition:"matched"}).catch(reason=>setError(reason instanceof Error?reason.message:"配對失敗"))}>確認採用</button>}
      </div>}
      {editable ? <EditRow key={row.rowKey+":"+editorEpoch} row={row} save={save} partAccess={draft?.partAccess}/> :
        <p>{statuses[row.disposition]??row.disposition}</p>}
      {editable && canCreate && graph && !row.partNumber && <a className="secondary-button" href={createPartHref(row)}>新增新料號</a>}
      {editable && createdPart && row.rowKey===initialSelected && row.partNumber!==createdPartCode &&
        <button type="button" className="secondary-button" onClick={()=>void save(row.rowKey,{partId:createdPart,disposition:"matched"}).catch(reason=>setError(reason instanceof Error?reason.message:"料號配對失敗"))}>
          使用 {createdPartCode||"新料號"}</button>}
      </>}
      {!editable && (row.disposition==="excluded" || row.includedInBom===false) && <p>不納入用料 BOM（圖檔保留）</p>}
      {(preview || referenceName || row.cadQuantity!==undefined || sourceKeys.length>0) && <details className={styles.cadDetails}>
        <summary>CAD 資料</summary>
        {preview && <AssemblyModelPreview href={preview} name={label} large/>}
        {referenceName && referenceName!==label && <p>{referenceName}</p>}
        {row.cadQuantity!==undefined && <p>CAD 用量 {row.cadQuantity??"待確認"} {bomUnitLabel(row.cadUnit)}</p>}
        {draft?.structure && <div className={styles.cadSources}>{sourceKeys.map(key=><button key={key} type="button" className="ghost-button" onClick={()=>{
          setView("files");setEditing(key);
        }}>{sourceKeys.length>1?`CAD 來源 ${draft.structure?.rows.find(source=>source.occurrenceKey===key)?.componentName||"組件"}`:"查看 CAD 來源"}</button>)}</div>}
      </details>}
    </>;
  }
  const excludedVisibility=<label className={styles.excludedVisibility}><input type="checkbox" checked={showExcluded}
    onChange={event=>setShowExcluded(event.target.checked)}/>顯示未納入項目</label>;
  return <div className={graph?styles.editor:"dev129-bom"}>
    {graph && showViewSwitch && <div className={styles.viewSwitch} role="group" aria-label="組立檢視">
      <button type="button" className="ghost-button" aria-pressed={view==="files"} onClick={()=>{setView("files");setEditing(null);}}>圖檔結構</button>
      <button type="button" className="ghost-button" aria-pressed={view==="bom"} onClick={()=>{setView("bom");setEditing(null);}}>
        用料 BOM（草稿）
      </button>
    </div>}
    {(!graph || !draft) && <label>目前編輯的 SOLIDWORKS 組態 <select value={name} onChange={e=>{
      currentName.current=e.target.value;setName(e.target.value);setEditing(null);setDraft(null);setError("");
    }}>
      {configurations.map(n=><option key={n}>{n}</option>)}</select></label>}
    {error && <p role="alert">{error}</p>}
    {!draft && !error && <LoadingIndicator>正在讀取 BOM</LoadingIndicator>}
    {graph && draft && view==="files" && !draft.structure && <p>此版未保存完整圖檔結構。
      {editable && <button type="button" className="secondary-button" disabled={reparsing} onClick={()=>void reparse()}>重新解析組立包</button>}
      {reparsing && <LoadingIndicator>正在派送解析</LoadingIndicator>}</p>}
    {graph && draft && editable && draft.previewCaptureAvailable===false && <button type="button" className="ghost-button"
      disabled={reparsing} onClick={()=>void reparse()}>{reparsing?<LoadingIndicator>取得 3D 預覽中…</LoadingIndicator>:"取得 3D 預覽"}</button>}
    {graph && draft && (view==="bom" || draft.structure) && <div className={styles.body}>
      <AssemblyBomTree key={name+view} rows={view==="files"?fileView.rows:bomRows} dependencies={view==="files"?fileView.dependencies:undefined} kind={view} mainEntryKey={mainEntryKey} mainLabel={view==="files"?mainLabel:draft.parentPart?.partNumber||"母件料號待指定"} selected={editing}
        previewHref={previewHref}
        toolbarExtra={view==="bom"?excludedVisibility:undefined}
        rootContent={view==="bom" && draft.partAccess!==false ? <div className={styles.mother}>
          <div className={styles.motherIdentity}>
            <div className={styles.motherHeading}>
              <span>{motherInvalid?"待重新確認":draft.parentPart?.partNumber?"母件":suggestedMother?"建議母件":"母件待指定"}</span>
              {mother && <> <strong>{mother.partNumber}</strong></>}
            </div>
            {mother?.partName && <span className={styles.motherName} title={mother.partName}>{mother.partName}</span>}
          </div>
          {editable && <div className={styles.motherActions}>
            {!draft.parentPart?.partNumber && suggestedMother && <button type="button" className={styles.motherAdopt} disabled={motherSaving}
              onClick={()=>void chooseMother({entityId:suggestedMother.partId,displayCode:suggestedMother.partNumber,displayName:suggestedMother.partName??""},true)}>採用</button>}
            <button type="button" className={styles.motherChange} disabled={motherSaving}
              aria-label={mother?`改選母件 ${mother.partNumber}`:"選擇母件"} aria-expanded={motherOpen}
              onClick={()=>setMotherOpen(value=>!value)}>{mother?"改選":"選擇母件"}</button>
          </div>}
          {motherSaving && <LoadingIndicator>儲存中</LoadingIndicator>}
          {editable && motherOpen && <fieldset disabled={motherSaving}>
            <PartLookup onChoose={part=>void chooseMother(part)}/>
            {draft.motherCandidates?.filter(part=>motherInvalid || part.partId!==draft.parentPart?.partId).map(part=><button type="button" className="ghost-button" key={part.partId}
              onClick={()=>void chooseMother({entityId:part.partId,displayCode:part.partNumber,displayName:part.partName??""})}>{part.partNumber} {part.partName}</button>)}
          </fieldset>}
        </div> : undefined}
        attentionAvailable={view==="files" || draft.partAccess!==false}
        configuration={name} configurations={configurations}
        onConfigurationChange={value=>{currentName.current=value;setName(value);setEditing(null);setMotherOpen(false);setDraft(null);setError("");}}
        onSelect={setEditing}
        onToggleSelect={key=>setEditing(current=>current===key?null:key)}
        issues={view==="files"?draft.references?.issues:draft.issues}/>
      {view==="files" && selectedFile && <aside className={styles.detail} aria-label="圖檔明細">
        <button type="button" className={`icon-button ${styles.detailClose}`} aria-label="關閉明細" onClick={()=>setEditing(null)}>×</button>
        <strong>{selectedFile.reference||selectedFile.componentName}</strong>
        {selectedFile.fileStatus!=="embedded" && previewHref(selectedFile.entryKey,selectedFile.configuration) && <AssemblyModelPreview
          href={previewHref(selectedFile.entryKey,selectedFile.configuration)!} name={selectedFile.reference||selectedFile.componentName||"組件"} large/>}
        <p>模型組態：{selectedFile.configuration||"待確認"}</p>
        {selectedFile.drawingNumber && <p>CAD 圖號 {selectedFile.drawingNumber}</p>}
        <p>{selectedFile.referenceKind==="geometry"?"幾何外部參照":"組立元件參照"}</p>
        <p>{{found:"檔案已找到",missing:"缺檔，後代尚無法檢查",embedded:"內嵌於父件",suppressed:"本組態已抑制"}[selectedFile.fileStatus!]}</p>
        {fileDependencies.length>0 && <details open={fileDependencies.some(bomNeedsAttention)}>
          <summary>依賴檔案（{fileDependencies.length}）</summary>
          <ul className={styles.dependencies}>{fileDependencies.map(row=><li key={row.rowKey}>
            <button type="button" className="ghost-button" onClick={()=>setEditing(row.rowKey)}
              aria-label={`查看依賴 ${row.reference}`}>{row.reference}</button>
            {bomNeedsAttention(row) && <span>缺檔</span>}
          </li>)}</ul>
        </details>}
        {draft.referenceImports?.filter(value=>value.entryKey===selectedFile.entryKey).map(value=><p key={value.entryKey}>
          引用來源 {value.drawingNumber||value.relativePath} · {value.revision}（固定採用時內容）</p>)}
        {editable && selectedFile.fileStatus==="missing" && /\.(?:sldprt|sldasm|step|stp|iges|igs|igf|x_t|x_b|sat|stl|jt)$/iu.test(selectedFile.reference??"") &&
          <AssemblyReferencePicker key={selectedFile.rowKey} url={url.replace(/\/bom$/u,"")} configuration={name}
            rowKey={selectedFile.rowKey} reference={selectedFile.reference!} selectionVersion={draft.selectionVersion} draftVersion={draft.draftVersion}
            onAdopted={packageId=>{onSaved?.();onSourceChanged?.(packageId);}}/>}
      </aside>}
      {view==="bom" && selected && <aside className={styles.detail} aria-label="BOM 組件明細">
        <button type="button" className={`icon-button ${styles.detailClose}`} aria-label="關閉明細" title="關閉明細" onClick={()=>setEditing(null)}>×</button>
        {details(selected)}
      </aside>}
    </div>}
    {!graph && draft && <>{excludedVisibility}<p>{bomRows.length} 列 · {exceptions} 列待處理</p><ul className="canonical-record-list">
      {bomRows.map(row=><li key={row.rowKey}><strong>{rowLabel(row)}</strong> <span>{row.quantity??"用量待確認"} {bomUnitLabel(row.unit)}{!editable && ` · ${statuses[row.disposition]??row.disposition}`}</span>
        {row.partNumber && row.disposition!=="excluded" && ["Draft","NeedInfo"].includes(row.partRecordStatus??"") && <span className="status-badge warning" title="可供研發、試製及領料使用；正式用途請先核對發布狀態。">料號尚未正式發布</span>}
        <small>{row.reference && rowLabel(row)!==row.reference && `${row.reference} · `}{row.parentKey && `父件 ${parents.get(row.parentKey)??row.parentKey} · `}模型組態：{row.configuration}</small>
        {editable && <BomPurpose row={row} save={save}/>}
        {editable && row.disposition!=="excluded" && row.includedInBom!==false && <button className="ghost-button" type="button" onClick={()=>setEditing(editing===row.rowKey?null:row.rowKey)}>更正</button>}
        {editable && row.disposition!=="excluded" && row.includedInBom!==false && editing===row.rowKey && <EditRow row={row} save={save} partAccess={draft.partAccess}/>}</li>)}</ul></>}
  </div>;
}
