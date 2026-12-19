"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useListKeyboardShortcuts } from "@/components/use-list-keyboard-shortcuts";
import { PdmWorkbenchList } from "@/components/pdm-workbench-list";
import { PdmWorkbenchPagination } from "@/components/pdm-workbench-pagination";
import { IndependentBomLegacySources } from "@/components/independent-bom-legacy-sources";
import { bomRequest } from "@/lib/independent-bom/client";
import { bomStatusLabel, type BomListGroup, type BomListRow, type BomPart } from "@/lib/independent-bom/contract";

type Result = { groups: BomListGroup[]; candidate: BomPart | null; nextCursor: string | null; rights: { create: boolean } };
const rowKey = ({ group, row }: { group: BomListGroup; row: BomListRow }) => [group.bomId, row.selector.kind, row.selector.id].join(":");
const workspaceHref = (bomId: string, row: BomListRow, query: string) => "/numbering/assembly-boms/workspace?" + new URLSearchParams({ bomId, kind: row.selector.kind, id: row.selector.id, ...returnQuery(query) });
const returnQuery = (query: string): Record<string, string> => query ? { returnTo: "/numbering/assembly-boms?" + new URLSearchParams({ q: query }) } : {};
function BomHistory({ bomId, query }: { bomId: string; query: string }) {
  const [rows, setRows] = useState<{ id: string; label: string; kind: string }[] | null>(null), [error, setError] = useState("");
  return <details onClick={event => event.stopPropagation()} onToggle={event => {
    if (!event.currentTarget.open || rows) return;
    void bomRequest<{ revisions: { id: string; label: string; kind: string }[] }>(`/api/pdm/boms/${bomId}/history`)
      .then(result => { setRows(result.revisions); setError(""); }).catch(reason => setError(String(reason)));
  }}><summary>歷史版本</summary>{!rows && !error && <small role="status">載入中…</small>}{rows?.length === 0 && <small>尚無歷史版本</small>}{error && <span role="alert">{error}</span>}
    {rows?.map(row => <p key={row.id}><Link href={workspaceHref(bomId, { selector: { kind: "revision", id: row.id }, label: row.label, status: row.kind, readonly: true }, query)}>{row.label} · {bomStatusLabel(row.kind)}</Link></p>)}
  </details>;
}
export function IndependentBomWorkbench({ initialQuery = "" }: { initialQuery?: string }) {
  const listRef = useRef<HTMLDivElement>(null);
  const typing = useRef(false);
  const [selected, setSelected] = useState<string | null>(null);
  const router = useRouter(), [query, setQuery] = useState(initialQuery), [cursors, setCursors] = useState([""]), [page, setPage] = useState(0);
  const [result, setResult] = useState<Result | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [creating, setCreating] = useState(false), [createKey, setCreateKey] = useState(() => crypto.randomUUID());
  useEffect(() => {
    const abort = new AbortController(), cursor = cursors[page] ?? "";
    setLoading(true); setError(""); setSelected(null);
    const timer = setTimeout(() => {
      typing.current = false;
      void bomRequest<Result>("/api/pdm/boms?" + new URLSearchParams({ query, cursor }), { signal: abort.signal })
        .then(data => { if (!abort.signal.aborted) { setResult(data); setLoading(false); } })
        .catch(reason => { if (!abort.signal.aborted) { setError(reason instanceof Error ? reason.message : "無法查詢 BOM"); setLoading(false); } });
    }, typing.current ? 200 : 0);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, cursors, page]);
  async function create(part: BomPart) {
    if (creating) return; setCreating(true); setError("");
    try {
      const data = await bomRequest<{ bomId: string; workId?: string; revisionId?: string }>("/api/pdm/boms", {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": createKey }, body: JSON.stringify({ motherPartId: part.partId }) });
      setCreateKey(crypto.randomUUID());
      router.push("/numbering/assembly-boms/workspace?" + new URLSearchParams({ bomId: data.bomId, ...returnQuery(query),
        ...(data.workId ? { kind: "work", id: data.workId } : data.revisionId ? { kind: "revision", id: data.revisionId } : {}) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "尚未建立，請重試"); }
    finally { setCreating(false); }
  }
  const rows = result?.groups.flatMap(group => group.rows.map((row, index) => ({ group, row, first: index === 0 }))) ?? [];
  const openRow = (item: typeof rows[number]) => router.push(workspaceHref(item.group.bomId, item.row, query));
  const keyboard = useListKeyboardShortcuts({
    items: rows, selectedKey: selected, listRef, rowSelector: "[data-bom-row]", getKey: rowKey,
    getCopyText: item => item.group.mother.number, onSelect: item => setSelected(rowKey(item)),
    onOpenDetail: openRow, onCloseDetail: () => setSelected(null), isDetailOpen: false
  });
  return <div className="canonical-workbench">
    <header className="canonical-workbench-header"><h1>BOM 工作台</h1></header>
    <section className="canonical-toolbar" aria-label="清單篩選">
      <label className="canonical-search"><span>搜尋</span><input aria-label="搜尋母件料號或品名" value={query} placeholder="搜尋母件料號或品名"
      onChange={event => { typing.current = true; setQuery(event.target.value); setCursors([""]); setPage(0); setResult(null); setCreateKey(crypto.randomUUID()); }} /></label>
    </section>
    {error && <p className="canonical-error" role="alert">{error}</p>}
    {result?.candidate && <div className="canonical-record"><strong>{result.candidate.number}</strong><span>{result.candidate.name}</span>
      {result.rights.create && <button className="primary-button" disabled={creating} onClick={() => void create(result.candidate!)}>建立用料 BOM</button>}</div>}
    <PdmWorkbenchList rows={rows} ariaLabel="BOM 工作清單" loading={loading} getRowKey={rowKey}
      className="canonical-table-wrap bom-list" selectedKey={selected} containerRef={listRef} rowDataAttribute="data-bom-row"
      getGroupKey={item => item.group.bomId} getGroupAriaLabel={item => item.group.mother.number}
      onOpenRow={openRow} rowAriaKeyShortcuts={keyboard.shortcuts}
      onContainerKeyDown={event => {
        if ((event.target as HTMLElement).closest("a, summary, button")) return;
        keyboard.handleKeyDown(event);
      }}
      onRowKeyDown={(event, item) => {
        if (event.key === "Enter" && event.target === event.currentTarget) {
          event.stopPropagation(); openRow(item);
        }
      }}
      emptyState={!loading && !error && !result?.candidate ? <p className="canonical-empty">{query || !result?.rights.create ? "沒有符合條件的 BOM" : "輸入完整母件料號，建立用料 BOM"}</p> : null}
      columns={[
        { key: "number", header: "母件料號", dataLabel: "母件料號", render: item => <Link className="canonical-row-open" onClick={event => event.stopPropagation()} href={workspaceHref(item.group.bomId, item.row, query)}>{item.group.mother.number}</Link> },
        { key: "name", header: "品名", dataLabel: "品名", render: item => item.group.mother.name },
        { key: "revision", header: "BOM 版次", dataLabel: "BOM 版次", render: item => item.row.label },
        { key: "status", header: "狀態", dataLabel: "狀態", render: item => <>{bomStatusLabel(item.row.status)}{item.first && item.group.reviews.map(review => <p key={review.selector.id}>
          <Link onClick={event => event.stopPropagation()} href={workspaceHref(item.group.bomId, review, query)}>{review.label} · {bomStatusLabel(review.status)}</Link></p>)}</> },
        { key: "history", header: "", dataLabel: "版本紀錄", render: item => item.first ? <BomHistory bomId={item.group.bomId} query={query} /> : null }
      ]} />
    <PdmWorkbenchPagination pageIndex={page} hasNextPage={Boolean(result?.nextCursor)} loading={loading}
      onPrevious={() => setPage(value => Math.max(0, value - 1))} onNext={() => { if (!result?.nextCursor) return; setCursors(values => [...values.slice(0, page + 1), result.nextCursor!]); setPage(value => value + 1); }} />
    <IndependentBomLegacySources canCreate={result?.rights.create === true} onOpen={(bomId, selector) => router.push(workspaceHref(bomId, { selector, label: "", status: "", readonly: true }, query))} />
  </div>;
}
