"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PdmWorkbenchList } from "@/components/pdm-workbench-list";
import { PdmWorkbenchPagination } from "@/components/pdm-workbench-pagination";
import { IndependentBomLegacySources } from "@/components/independent-bom-legacy-sources";
import { bomRequest } from "@/lib/independent-bom/client";
import { bomStatusLabel, type BomListGroup, type BomListRow, type BomPart } from "@/lib/independent-bom/contract";

type Result = { groups: BomListGroup[]; candidate: BomPart | null; nextCursor: string | null; rights: { create: boolean } };
const workspaceHref = (bomId: string, row: BomListRow) => "/numbering/assembly-boms/workspace?" + new URLSearchParams({ bomId, kind: row.selector.kind, id: row.selector.id });
function BomHistory({ bomId }: { bomId: string }) {
  const [rows, setRows] = useState<{ id: string; label: string; kind: string }[] | null>(null), [error, setError] = useState("");
  return <details onClick={event => event.stopPropagation()} onToggle={event => {
    if (!event.currentTarget.open || rows) return;
    void bomRequest<{ revisions: { id: string; label: string; kind: string }[] }>(`/api/pdm/boms/${bomId}/history`)
      .then(result => { setRows(result.revisions); setError(""); }).catch(reason => setError(String(reason)));
  }}><summary>歷史版本</summary>{error && <span role="alert">{error}</span>}
    {rows?.map(row => <p key={row.id}><Link href={workspaceHref(bomId, { selector: { kind: "revision", id: row.id }, label: row.label, status: row.kind, readonly: true })}>{row.label} · {bomStatusLabel(row.kind)}</Link></p>)}
  </details>;
}
export function IndependentBomWorkbench() {
  const router = useRouter(), [query, setQuery] = useState(""), [cursors, setCursors] = useState([""]), [page, setPage] = useState(0);
  const [result, setResult] = useState<Result | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [creating, setCreating] = useState(false), [createKey, setCreateKey] = useState(() => crypto.randomUUID());
  useEffect(() => {
    const abort = new AbortController(), cursor = cursors[page] ?? "";
    setLoading(true); setError("");
    const timer = setTimeout(() => {
      void bomRequest<Result>("/api/pdm/boms?" + new URLSearchParams({ query, cursor }), { signal: abort.signal })
        .then(data => { if (!abort.signal.aborted) { setResult(data); setLoading(false); } })
        .catch(reason => { if (!abort.signal.aborted) { setError(reason instanceof Error ? reason.message : "無法查詢 BOM"); setLoading(false); } });
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, cursors, page]);
  async function create(part: BomPart) {
    if (creating) return; setCreating(true); setError("");
    try {
      const data = await bomRequest<{ bomId: string; workId?: string; revisionId?: string }>("/api/pdm/boms", {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": createKey }, body: JSON.stringify({ motherPartId: part.partId }) });
      setCreateKey(crypto.randomUUID());
      router.push("/numbering/assembly-boms/workspace?" + new URLSearchParams({ bomId: data.bomId,
        ...(data.workId ? { kind: "work", id: data.workId } : data.revisionId ? { kind: "revision", id: data.revisionId } : {}) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "尚未建立，請重試"); }
    finally { setCreating(false); }
  }
  const rows = result?.groups.flatMap(group => group.rows.map((row, index) => ({ group, row, first: index === 0 }))) ?? [];
  return <main className="canonical-workbench">
    <h1>BOM 工作台</h1>
    <div className="number-state-toolbar"><label>搜尋<input aria-label="搜尋母件料號或品名" value={query} placeholder="母件料號、品名"
      onChange={event => { setQuery(event.target.value); setCursors([""]); setPage(0); setResult(null); setCreateKey(crypto.randomUUID()); }} /></label></div>
    {error && <p role="alert">{error}</p>}
    {result?.candidate && <div className="canonical-record"><strong>{result.candidate.number}</strong><span>{result.candidate.name}</span>
      {result.rights.create && <button className="primary-button" disabled={creating} onClick={() => void create(result.candidate!)}>建立用料 BOM</button>}</div>}
    <PdmWorkbenchList rows={rows} ariaLabel="BOM 工作清單" loading={loading} getRowKey={item => `${item.group.bomId}:${item.row.selector.kind}:${item.row.selector.id}`}
      getGroupKey={item => item.group.bomId} getGroupAriaLabel={item => item.group.mother.number}
      onOpenRow={item => router.push(workspaceHref(item.group.bomId, item.row))}
      onRowKeyDown={(event, item) => { if (event.key === "Enter" && event.target === event.currentTarget) router.push(workspaceHref(item.group.bomId, item.row)); }}
      emptyState={!loading && !result?.candidate ? <p>{query ? "沒有符合條件的 BOM。" : "搜尋完整母件料號以建立 BOM。"}</p> : null}
      columns={[
        { key: "number", header: "母件料號", render: item => <Link onClick={event => event.stopPropagation()} href={workspaceHref(item.group.bomId, item.row)}>{item.group.mother.number}</Link> },
        { key: "name", header: "品名", render: item => item.group.mother.name },
        { key: "revision", header: "BOM 版次", render: item => item.row.label },
        { key: "status", header: "狀態", render: item => <>{bomStatusLabel(item.row.status)}{item.first && item.group.reviews.map(review => <p key={review.selector.id}>
          <Link onClick={event => event.stopPropagation()} href={workspaceHref(item.group.bomId, review)}>{review.label} · {bomStatusLabel(review.status)}</Link></p>)}</> },
        { key: "history", header: "", render: item => item.first ? <BomHistory bomId={item.group.bomId} /> : null }
      ]} />
    <PdmWorkbenchPagination pageIndex={page} hasNextPage={Boolean(result?.nextCursor)} loading={loading}
      onPrevious={() => setPage(value => Math.max(0, value - 1))} onNext={() => { if (!result?.nextCursor) return; setCursors(values => [...values.slice(0, page + 1), result.nextCursor!]); setPage(value => value + 1); }} />
    <IndependentBomLegacySources canCreate={result?.rights.create === true} onOpen={(bomId, selector) => router.push(workspaceHref(bomId, { selector, label: "", status: "", readonly: true }))} />
  </main>;
}
