"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Minus, Plus, TriangleAlert } from "lucide-react";
import { bomNeedsAttention, bomRowLabel, bomUnitLabel, buildBomTree, type BomTreeRow } from "@/lib/assembly-bom-tree";
import styles from "./assembly-bom-tree.module.css";
import type { AssemblyFileDependency } from "@/lib/assembly-file-tree";
import { AssemblyModelPreview } from "./assembly-model-preview";

type Props = {
  rows: BomTreeRow[];
  mainEntryKey?: string | null;
  mainLabel?: string;
  rootContent?: ReactNode;
  toolbarExtra?: ReactNode;
  configuration?: string;
  configurations?: string[];
  onConfigurationChange?: (value: string) => void;
  selected: string | null;
  onSelect: (key: string) => void;
  onToggleSelect: (key: string) => void;
  issues?: { parentKey: string; reference: string; code: string }[];
  kind?: "files" | "bom";
  attentionAvailable?: boolean;
  dependencies?: AssemblyFileDependency[];
  previewHref?: (entryKey: string | null | undefined, configuration: string) => string | undefined;
  renderAnnotation?: (row: BomTreeRow) => ReactNode;
};

const solidWorksExtension = /\.(sldasm|sldprt)$/iu;

function CadTypeIcon({ type }: { type: "sldasm" | "sldprt" }) {
  if (type === "sldasm") return <svg className={styles.fileType} data-file-type={type} width={18} height={18} viewBox="0 0 24 24" aria-hidden="true">
    <path d="m2 9 6-3.5 6 3.5v6l-6 3.5L2 15z" fill="#ffd64a" stroke="#263238" strokeLinejoin="round" />
    <path d="M8 5.5 14 9v6l-6-3.5z" fill="#e5a800" stroke="#263238" strokeLinejoin="round" />
    <path d="m8 5.5 6 3.5-6 3.5L2 9z" fill="#fff079" stroke="#263238" strokeLinejoin="round" />
    <path d="m12 4 5-2.5L22 4.5v5l-5 3-5-3z" fill="#b9e94b" stroke="#263238" strokeLinejoin="round" />
    <path d="M17 6.8 22 4.5v5l-5 3z" fill="#39b95a" stroke="#263238" strokeLinejoin="round" />
    <path d="m17 1.5 5 3-5 2.3-5-2.8z" fill="#e0ff69" stroke="#263238" strokeLinejoin="round" />
  </svg>;
  return <svg className={styles.fileType} data-file-type={type} width={18} height={18} viewBox="0 0 24 24" aria-hidden="true">
    <path d="m2 9 6-3.5 6 3.5v6l-6 3.5L2 15z" fill="#ffd64a" stroke="#263238" strokeLinejoin="round" />
    <path d="M8 12.5v6l6-3.5V9z" fill="#e5a800" stroke="#263238" strokeLinejoin="round" />
    <path d="m8 5.5 6 3.5-6 3.5L2 9z" fill="#fff079" stroke="#263238" strokeLinejoin="round" />
    <path d="m8 5.5 5-3 6 3.5-5 3z" fill="#ffe566" stroke="#263238" strokeLinejoin="round" />
    <path d="M14 9v6l5-3V6z" fill="#e5a800" stroke="#263238" strokeLinejoin="round" />
  </svg>;
}

function FileNodeLabel({ name }: { name: string }) {
  const extension = name.match(solidWorksExtension)?.[1].toLowerCase();
  const type = extension === "sldasm" || extension === "sldprt" ? extension : null;
  return <>
    {type && <CadTypeIcon type={type} />}
    <span className={styles.label}>{type ? name.replace(solidWorksExtension, "") : name}</span>
  </>;
}

export function AssemblyBomTree({ rows, mainEntryKey, mainLabel, rootContent, configuration, configurations=[], onConfigurationChange,
  selected, onSelect, onToggleSelect, issues=[], kind="bom",attentionAvailable=true,dependencies=[],previewHref,toolbarExtra,renderAnnotation }: Props) {
  const tree = useMemo(() => buildBomTree(rows, mainEntryKey), [rows, mainEntryKey]);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    const ancestors=new Set<string>();
    let row=selected?tree.byKey.get(selected):undefined;
    while(row?.parentKey && !ancestors.has(row.parentKey)) {
      ancestors.add(row.parentKey);
      row=tree.byKey.get(row.parentKey);
    }
    return new Set(rows.filter(row => row.parentKey && row.parentKey !== mainEntryKey &&
      tree.children.has(row.rowKey) && !ancestors.has(row.rowKey)).map(row => row.rowKey));
  });
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"tree" | "table">(() =>
    typeof window !== "undefined" && window.matchMedia?.("(max-width: 640px)").matches ? "table" : "tree");
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const attention = [...rows.filter(bomNeedsAttention),...dependencies.filter(bomNeedsAttention)];
  const pendingIssues=useMemo(()=>{
    if(!issues.length)return [];
    const sources=new Map<string,string>(), parents=new Map<string,BomTreeRow[]>();
    for(const row of rows) {
      const source=row.entryKey || row.rowKey;
      sources.set(row.rowKey,source);
      for(const key of row.instanceKeys??[])sources.set(key,source);
      const group=parents.get(source)??[];
      group.push(row);parents.set(source,group);
    }
    const parentOf=(key:string|null)=>!key || key===mainEntryKey ? mainEntryKey : sources.get(key)??key;
    const identity=(parent:string|null,reference?:string)=>JSON.stringify([parentOf(parent),reference?.trim().replaceAll("\\","/").toLowerCase()]);
    const seen=new Set<string>();
    if(kind==="files") {
      for(const row of rows)if(bomNeedsAttention(row))seen.add(identity(row.parentKey,row.reference));
      for(const dep of dependencies)if(bomNeedsAttention(dep)) {
        seen.add(identity(dep.parentKey,dep.reference));
        seen.add(identity(dep.ownerKey,dep.reference));
      }
    }
    return issues.flatMap(issue=>{
      const key=identity(issue.parentKey,issue.reference);
      if(kind==="files" && seen.has(key))return [];
      seen.add(key);
      const source=parentOf(issue.parentKey);
      return [{...issue,parents:source && source!==mainEntryKey ? parents.get(source)??[] : []}];
    });
  },[rows,dependencies,issues,kind,mainEntryKey]);
  const attentionKeys=[...attention.map(row=>row.rowKey),...pendingIssues.map(issue=>issue.parents[0]?.rowKey??mainEntryKey)];
  const attentionCount=attentionKeys.length;
  const lastAttention=useRef(-1);
  const missingOwners=new Set(dependencies.filter(row=>row.fileStatus==="missing").map(row=>row.ownerKey));
  const rootMissing=kind==="files" && missingOwners.size>0;
  const externalWarning=<TriangleAlert size={16} color="#c25a06" aria-label="缺少外部參照"/>;
  const dependencyAttention=new Set(dependencies.filter(bomNeedsAttention).map(row=>row.ownerKey));
  for(const {parents} of pendingIssues) {
    if(parents.length)parents.forEach(row=>dependencyAttention.add(row.rowKey));
    else if(mainEntryKey)dependencyAttention.add(mainEntryKey);
  }
  const dependencyNeedsAttention=(key:string)=>dependencyAttention.has(key);

  function reveal(key: string) {
    const dependency=dependencies.find(row=>row.rowKey===key);
    const ownerKey=dependency?.ownerKey??key;
    const parents = new Set<string>();
    let row = tree.byKey.get(ownerKey);
    while (row?.parentKey && !parents.has(row.parentKey)) {
      parents.add(row.parentKey);
      row = tree.byKey.get(row.parentKey);
    }
    setCollapsed(previous => new Set([...previous].filter(id => !parents.has(id))));
    onSelect(key);
    requestAnimationFrame(() => {
      const target = Array.from(viewport.current?.querySelectorAll<HTMLElement>("[data-bom-key]") ?? [])
        .find(element => element.dataset.bomKey === ownerKey);
      if(ownerKey===mainEntryKey) {
        const root=viewport.current?.querySelector<HTMLElement>("[data-bom-root]");
        root?.scrollIntoView?.({block:"nearest",inline:"nearest"});root?.focus({preventScroll:true});
      }
      target?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      target?.querySelector<HTMLButtonElement>("button[data-select]")?.focus({ preventScroll: true });
    });
  }

  function toggle(key: string) {
    setCollapsed(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function node(row: BomTreeRow, ancestors: Set<string>, table: boolean): ReactNode {
    if (ancestors.has(row.rowKey)) return null;
    const nextAncestors = new Set([...ancestors, row.rowKey]);
    const nested = tree.children.get(row.rowKey) ?? [];
    const expanded = !collapsed.has(row.rowKey);
    const title = bomRowLabel(row);
    const excluded = kind === "bom" && (row.includedInBom === false || row.disposition === "excluded");
    const needsNumber = kind === "bom" && !excluded && row.disposition === "needs_number";
    const imageHref=row.virtual || row.fileStatus==="embedded"?undefined:previewHref?.(row.entryKey,row.configuration);
    const fileStatus = row.fileStatus && { found: "", missing: "缺檔", embedded: "內嵌", suppressed: "已抑制" }[row.fileStatus];
    return <li key={row.rowKey} data-bom-key={row.rowKey}>
      <div className={styles.node} data-excluded={excluded} data-selected={selected === row.rowKey} data-attention={bomNeedsAttention(row)||dependencyNeedsAttention(row.rowKey)}>
        {nested.length > 0 && <button type="button" className={styles.expand}
          aria-label={`${expanded ? "收合" : "展開"} ${title}`} aria-expanded={expanded} onClick={() => toggle(row.rowKey)}>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>}
        <button data-select type="button" className={styles.select} aria-pressed={selected === row.rowKey}
          aria-label={`${selected === row.rowKey ? "關閉明細" : "開啟明細"} ${title}${excluded ? "（未納入 BOM）" : ""}${needsNumber ? "，待指定料號" : ""}${missingOwners.has(row.rowKey)?"，缺少外部參照":""}`}
          title={`${selected === row.rowKey ? "關閉明細" : "開啟明細"}：${title}${excluded ? "（未納入 BOM）" : ""}`} onClick={() => onToggleSelect(row.rowKey)}>
          {imageHref && <AssemblyModelPreview href={imageHref} name={title}/>}
          <span className={styles.identity}>
          {kind === "files" ? <FileNodeLabel name={title}/> : <span className={styles.label}>{title}</span>}
          {kind==="files" && (row.instanceCount??1)>1 && <span className={styles.instanceCount}
            aria-label={`${row.instanceCount} 個實例`} title={`${row.instanceCount} 個實例`}>{row.instanceCount}</span>}
          {kind === "files" ? fileStatus && <span className={styles.quantity}>{fileStatus}</span> :
            <span className={styles.quantity}>{row.quantity ?? "?"} {bomUnitLabel(row.unit)}</span>}
          {missingOwners.has(row.rowKey) ? externalWarning : needsNumber ? <small className={styles.issue}>待指定料號</small>
            : !(kind==="files" && row.fileStatus==="missing") && (bomNeedsAttention(row)||dependencyNeedsAttention(row.rowKey)) && <span className={styles.issue} aria-label="待處理">!</span>}
          {renderAnnotation?.(row)}
          </span>
        </button>
      </div>
      {nested.length > 0 && expanded && <ul className={table ? styles.tableChildren : styles.branch}>
        {nested.map(child => node(child, nextAncestors, table))}
      </ul>}
    </li>;
  }

  const table = mode === "table";
  return <div className={styles.workspace}>
    <div className={styles.toolbar} role="toolbar" aria-label="BOM 工具列">
      {configuration && onConfigurationChange && <label className={styles.configuration}>
        <span>組態</span>
        <select aria-label="目前編輯的 SOLIDWORKS 組態" value={configuration} onChange={event => onConfigurationChange(event.target.value)}>
          {configurations.map(name=><option key={name}>{name}</option>)}
        </select>
      </label>}
      <form onSubmit={event => {
        event.preventDefault();
        const found = rows.find(row => [bomRowLabel(row), row.reference, row.componentName]
          .some(value => value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
        if (found && query.trim()) reveal(found.rowKey);
      }}>
        <input aria-label="搜尋 BOM 組件" placeholder="搜尋組件" value={query} onChange={event => setQuery(event.target.value)} />
        <button type="submit" className="secondary-button" disabled={!query.trim()}>定位</button>
      </form>
      {attentionAvailable && <button type="button" className="ghost-button" disabled={!attentionCount} onClick={() => {
        const current=selected===null ? -1 : attentionKeys[lastAttention.current]===selected ? lastAttention.current : attentionKeys.indexOf(selected);
        const next=(current+1)%attentionCount;
        lastAttention.current=next;
        const key=attentionKeys[next];
        if(key && kind==="bom" && key===mainEntryKey) {
          onSelect(key);
          viewport.current?.querySelector<HTMLElement>("[data-bom-root]")?.focus();
        } else if(key && (next<attention.length || kind==="bom"))reveal(key);
        else {
          if(key)onSelect(key);
          viewport.current?.querySelector<HTMLElement>(`[data-pending="${next-attention.length}"]`)?.focus();
        }
      }}>待處理 {attentionCount}</button>}
      {toolbarExtra}
      <div className={styles.views}>
        <button type="button" className="ghost-button" aria-pressed={!table} onClick={() => setMode("tree")}>結構圖</button>
        <button type="button" className="ghost-button" aria-pressed={table} onClick={() => setMode("table")}>階層表</button>
      </div>
      {!table && <div className={styles.zoom}>
        <button type="button" className="ghost-button" aria-label="縮小" disabled={zoom <= .5} onClick={() => setZoom(value => Math.max(.5, value - .1))}><Minus size={16} /></button>
        <button type="button" className="ghost-button" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
        <button type="button" className="ghost-button" aria-label="放大" disabled={zoom >= 1.5} onClick={() => setZoom(value => Math.min(1.5, value + .1))}><Plus size={16} /></button>
      </div>}
    </div>
    <div className={styles.viewport} ref={viewport} onPointerDown={event => {
      if (event.button !== 0 || (event.target as HTMLElement).closest("a[href],button,input,select,summary,[role='button']")) return;
      const element = event.currentTarget;
      drag.current = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
      element.setPointerCapture(event.pointerId);
    }} onPointerMove={event => {
      if (!drag.current) return;
      event.currentTarget.scrollLeft = drag.current.left + drag.current.x - event.clientX;
      event.currentTarget.scrollTop = drag.current.top + drag.current.y - event.clientY;
    }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <div className={table ? styles.table : styles.tree} style={table ? undefined : { zoom }}>
        <div className={styles.root} data-bom-root tabIndex={kind==="files"?0:-1} title={kind === "files" ? mainLabel : undefined}
          role={kind==="files"?"button":undefined}
          onClick={kind==="files"?()=>{if(mainEntryKey)onToggleSelect(mainEntryKey);}:undefined}
          onKeyDown={kind==="files"?event=>{
            if(event.key==="Enter"||event.key===" ") {event.preventDefault();if(mainEntryKey)onToggleSelect(mainEntryKey);}
          }:undefined}
          aria-pressed={kind==="files"?selected===mainEntryKey:undefined}
          aria-label={rootMissing ? `${mainLabel||"主組立"}，缺少外部參照` : kind === "files" ? mainLabel : undefined}>
          {previewHref?.(mainEntryKey,configuration??"") && <AssemblyModelPreview href={previewHref(mainEntryKey,configuration??"")!} name={mainLabel||"主組立"}/>}
          {rootContent ?? <span className={styles.identity}>{kind === "files" ? <FileNodeLabel name={mainLabel || "主組立"}/> : mainLabel || "主組立"}{rootMissing && externalWarning}</span>}
          {!rootMissing && kind==="files" && mainEntryKey && dependencyNeedsAttention(mainEntryKey) && <span className={styles.issue} aria-label="依賴檔案待處理">!</span>}
        </div>
        <ul className={table ? styles.tableChildren : styles.branch}>
          {tree.roots.map(row => node(row, new Set(), table))}
        </ul>
        {tree.unresolved.length > 0 && <section className={styles.unresolved}>
          <h3>待定位組件</h3>
          <ul className={table ? styles.tableChildren : styles.branch}>
            {tree.unresolved.map(row => node(row, new Set(), table))}
          </ul>
        </section>}
        {pendingIssues.length > 0 && <section className={styles.unresolved} aria-label="參照待處理">
          <h3>參照待處理</h3>
          <ul>{pendingIssues.map(({parents,...issue},index) => {
            return <li key={index} data-pending={index} tabIndex={-1}>{issue.reference}
              {parents.map(parent=><button key={parent.rowKey} type="button" className="ghost-button"
                onClick={()=>reveal(parent.rowKey)}>父件 {parent.componentName || bomRowLabel(parent)}</button>)}
              {!parents.length && (issue.parentKey===mainEntryKey?<button type="button" className="ghost-button" onClick={()=>reveal(issue.parentKey)}>主組立</button>:<span> · 父件待定位</span>)}
            </li>;
          })}</ul>
        </section>}
      </div>
    </div>
  </div>;
}
