"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Box, ChevronDown, ChevronRight, Minus, Plus } from "lucide-react";
import { bomNeedsAttention, bomRowLabel, buildBomTree, type BomTreeRow } from "@/lib/assembly-bom-tree";
import styles from "./assembly-bom-tree.module.css";

type Props = {
  rows: BomTreeRow[];
  mainEntryKey?: string | null;
  mainLabel?: string;
  selected: string | null;
  onSelect: (key: string) => void;
  issues?: { parentKey: string; reference: string; code: string }[];
};

export function AssemblyBomTree({ rows, mainEntryKey, mainLabel, selected, onSelect, issues=[] }: Props) {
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
  const attention = rows.filter(bomNeedsAttention);

  function reveal(key: string) {
    const parents = new Set<string>();
    let row = tree.byKey.get(key);
    while (row?.parentKey && !parents.has(row.parentKey)) {
      parents.add(row.parentKey);
      row = tree.byKey.get(row.parentKey);
    }
    setCollapsed(previous => new Set([...previous].filter(id => !parents.has(id))));
    onSelect(key);
    requestAnimationFrame(() => {
      const target = Array.from(viewport.current?.querySelectorAll<HTMLElement>("[data-bom-key]") ?? [])
        .find(element => element.dataset.bomKey === key);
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
    return <li key={row.rowKey} data-bom-key={row.rowKey}>
      <div className={styles.node} data-selected={selected === row.rowKey} data-attention={bomNeedsAttention(row)}>
        {nested.length > 0 && <button type="button" className={styles.expand}
          aria-label={`${expanded ? "收合" : "展開"} ${title}`} aria-expanded={expanded} onClick={() => toggle(row.rowKey)}>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>}
        <button data-select type="button" className={styles.select} aria-pressed={selected === row.rowKey}
          title={title} onClick={() => onSelect(row.rowKey)}>
          <Box size={19} aria-hidden="true" />
          <span className={styles.label}>{title}</span>
          <span className={styles.quantity}>{row.quantity ?? "?"} {row.unit}</span>
          {bomNeedsAttention(row) && <span className={styles.issue} aria-label="待處理">!</span>}
        </button>
      </div>
      {nested.length > 0 && expanded && <ul className={table ? styles.tableChildren : styles.branch}>
        {nested.map(child => node(child, nextAncestors, table))}
      </ul>}
    </li>;
  }

  const table = mode === "table";
  return <div className={styles.workspace}>
    <div className={styles.toolbar}>
      <form onSubmit={event => {
        event.preventDefault();
        const found = rows.find(row => [bomRowLabel(row), row.reference, row.componentName]
          .some(value => value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
        if (found && query.trim()) reveal(found.rowKey);
      }}>
        <input aria-label="搜尋 BOM 組件" placeholder="搜尋組件" value={query} onChange={event => setQuery(event.target.value)} />
        <button type="submit" className="secondary-button" disabled={!query.trim()}>定位</button>
      </form>
      <button type="button" className="ghost-button" disabled={!attention.length} onClick={() => {
        const current = attention.findIndex(row => row.rowKey === selected);
        reveal(attention[(current + 1) % attention.length].rowKey);
      }}>待處理 {attention.length}</button>
      <div className={styles.views}>
        <button type="button" className="ghost-button" aria-pressed={!table} onClick={() => setMode("tree")}>結構圖</button>
        <button type="button" className="ghost-button" aria-pressed={table} onClick={() => setMode("table")}>階層表</button>
      </div>
      {!table && <>
        <button type="button" className="ghost-button" aria-label="縮小" disabled={zoom <= .5} onClick={() => setZoom(value => Math.max(.5, value - .1))}><Minus size={16} /></button>
        <button type="button" className="ghost-button" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
        <button type="button" className="ghost-button" aria-label="放大" disabled={zoom >= 1.5} onClick={() => setZoom(value => Math.min(1.5, value + .1))}><Plus size={16} /></button>
      </>}
    </div>
    <div className={styles.viewport} ref={viewport} onPointerDown={event => {
      if (event.button !== 0 || (event.target as HTMLElement).closest("button,input")) return;
      const element = event.currentTarget;
      drag.current = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
      element.setPointerCapture(event.pointerId);
    }} onPointerMove={event => {
      if (!drag.current) return;
      event.currentTarget.scrollLeft = drag.current.left + drag.current.x - event.clientX;
      event.currentTarget.scrollTop = drag.current.top + drag.current.y - event.clientY;
    }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <div className={table ? styles.table : styles.tree} style={table ? undefined : { zoom }}>
        <div className={styles.root} data-bom-root tabIndex={-1}><Box size={20} />{mainLabel || "主組立"}</div>
        <ul className={table ? styles.tableChildren : styles.branch}>
          {tree.roots.map(row => node(row, new Set(), table))}
        </ul>
        {tree.unresolved.length > 0 && <section className={styles.unresolved}>
          <h3>待定位組件</h3>
          <ul className={table ? styles.tableChildren : styles.branch}>
            {tree.unresolved.map(row => node(row, new Set(), table))}
          </ul>
        </section>}
        {issues.length > 0 && <section className={styles.unresolved} aria-label="參照待處理">
          <h3>參照待處理</h3>
          <ul>{issues.map((issue,index) => {
            const parents=rows.filter(row=>row.entryKey===issue.parentKey);
            return <li key={index}>{issue.reference}
              {parents.map(parent=><button key={parent.rowKey} type="button" className="ghost-button"
                onClick={()=>reveal(parent.rowKey)}>父件 {parent.componentName || bomRowLabel(parent)}</button>)}
              {!parents.length && (issue.parentKey===mainEntryKey?<button type="button" className="ghost-button" onClick={()=>{
                const root=viewport.current?.querySelector<HTMLElement>("[data-bom-root]");
                root?.scrollIntoView({block:"nearest",inline:"nearest"});root?.focus({preventScroll:true});
              }}>主組立</button>:<span> · 父件待定位</span>)}
            </li>;
          })}</ul>
        </section>}
      </div>
    </div>
  </div>;
}
