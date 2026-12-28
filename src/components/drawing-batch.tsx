"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { pdmPermissionFetch as request } from "@/lib/pdm-permission-client";
import type { CanonicalWorkbenchListDto, CanonicalWorkbenchRowDto } from "@/lib/pdm-canonical-workbench-contract";
import styles from "./drawing-batch.module.css";

const labels = { all: "全部", ready: "可送審", warning: "有提醒，仍可送審", blocked: "需補正", skip: "不適用", unchecked: "未完成檢查", failed: "未送審", sent: "已送審", unknown: "待確認", pending: "檢查中" };
type Filter = keyof typeof labels;
type Check = { summary?: string[]; bom?: string; rowVersion: number; formal: boolean; parts: string[]; partIds: string[]; warnings: string[]; basis: string };
type Item = { page: number; row: CanonicalWorkbenchRowDto; url?: string; state: Exclude<Filter,"all">; check?: Check; message?: string; selected?: boolean };
type Position = { y: number; filter: Filter; selected: Record<string,string> };
const eligible = (item: Item) => item.state === "ready" || item.state === "warning";
const identity = (item: Item) => item.row.code + " · " + item.row.layerLabel;

function shorten(message: string) {
  return message.replace("必須提供 1 個 2D 原始檔（.SLDDRW）。", "缺少 2D 主檔")
    .replace("必須提供 1 個 3D CAD（.SLDPRT 或 .SLDASM）。", "缺少 3D 主檔");
}

type Inspection = { workId: string; status?: number; message?: string; check?: Check };

async function inspect(chunk: Item[], signal: AbortSignal): Promise<Item[]> {
  const ids = chunk.map(item => item.url!.split("/").at(-2)!);
  const response = await request(chunk[0].url + "?batch=check-many", {
    method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify(ids)
  });
  if (!response.ok) throw new Error();
  const body: { data: Inspection[] } = await response.json();
  if (body.data.length !== ids.length) throw new Error();
  return chunk.map((item, i) => {
    const { workId, check, status, message } = body.data[i];
    if (workId !== ids[i]) throw new Error();
    if (!check?.basis) return { ...item, state: status === 422 || status === 409 ? "blocked" : "unchecked",
      message: shorten(message || "無法確認資格，請重新檢查") };
    return { ...item, check, state: check.warnings.length ? "warning" : "ready", message: check.warnings.join(" ") };
  });
}

export function DrawingBatch({ listUrl, exit }: { listUrl: string; exit: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const token = useRef("");
  const active = useRef(false);
  const mounted = useRef(false);
  const key = "drawing-check:" + listUrl;
  const position = useRef<Position | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    mounted.current = true;
    async function scan() {
      setLoading(true); setError(""); setItems([]);
      const saved = sessionStorage.getItem(key);
      if (saved) { position.current = JSON.parse(saved); sessionStorage.removeItem(key); }
      const restore = position.current;
      setFilter(restore?.filter ?? "all");
      const results: Item[] = [];
      const seen = new Set<string>();
      let sourcePage = 0;
      let cursor: string | null = null;
      do {
        sourcePage++;
        const url = new URL(listUrl, location.origin);
        if (cursor) url.searchParams.set("cursor", cursor);
        const response = await request(url, { cache: "no-store", signal });
        if (!response.ok) throw new Error();
        const packet: CanonicalWorkbenchListDto = await response.json();
        token.current = packet.meta.contractToken;
        for (const group of packet.data.groups) for (const row of group.rows) {
          const href = row.actions.find(action => action.key === "submit_work")?.href;
          if (href && /^\/api\/pdm\/drawing-revision-works\/[^/]+\/submit$/.test(href) && !seen.has(href) && row.versionView?.kind !== "approved") {
            seen.add(href);
            results.push({ page: sourcePage, row, url: href, state: "pending" });
          } else results.push({ page: sourcePage, row, state: "skip", message: row.blockerReason || (row.dataStateLabel === "編輯中" ? "目前無送審權限" : row.dataStateLabel) });
        }
        cursor = packet.data.nextCursor;
      } while (cursor);
      if (signal.aborted) return;
      setItems([...results]);
      const pending = results.flatMap((item, i) => item.url ? [i] : []);
      const chunkSize = 25;
      let index = 0;
      async function worker() {
        while (!signal.aborted && index < pending.length) {
          const indices = pending.slice(index, index + chunkSize);
          index += chunkSize;
          const chunk = indices.map(i => results[i]);
          const checked = await inspect(chunk, signal).catch((): Item[] =>
            chunk.map(item => ({ ...item, state: "unchecked", message: "無法確認資格，請重新檢查" })));
          if (signal.aborted) return;
          checked.forEach((item, j) => {
            item.selected = !!item.check && restore?.selected[item.row.rowKey] === item.check.basis;
            results[indices[j]] = item;
          });
          setItems([...results]);
        }
      }
      await Promise.all([worker(), worker()]);
      if (signal.aborted) return;
      setLoading(false);
      if (restore) {
        if (!results.some(item => item.state === restore.filter)) setFilter("all");
        requestAnimationFrame(() => panel.current?.scrollTo(0, restore.y));
      }
    }
    scan().catch(() => { if (!signal.aborted) { setError("未能取得完整清單，請重新檢查"); setLoading(false); } });
    return () => { mounted.current = false; controller.abort(); };
  }, [listUrl, key, round]);

  const selected = items.filter(item => item.selected && eligible(item));
  const parts = selected.flatMap(item => item.check!.parts);
  const ids = selected.flatMap(item => item.check!.partIds);
  const duplicates = new Set(ids.filter((id, i) => ids.indexOf(id) !== i));
  const conflict = [...duplicates].map(id => parts[ids.indexOf(id)]).join("、");
  const matching = items.filter(item => filter === "all" || item.state === filter);
  const pages = [...new Set(matching.map(i => i.page))];
  const current = pages.includes(page) ? page : pages[0];
  const visible = matching.filter(item => item.page === current);
  const selectable = visible.filter(eligible);
  const all = selectable.length > 0 && selectable.every(item => item.selected);
  const busy = loading || sending;
  function savePosition(): Position {
    return { filter, y: panel.current?.scrollTop ?? 0, selected: Object.fromEntries(selected.map(item => [item.row.rowKey,item.check!.basis])) };
  }
  function repair(item: Item) {
    const href = item.row.actions.find(action => action.key === "edit")?.href;
    if (!href) return;
    const url = new URL(href, location.origin);
    url.searchParams.set("returnTo", location.pathname + location.search);
    if (item.message?.includes("製造")) url.searchParams.set("view","relations");
    else if (item.message?.includes("組立")) url.searchParams.set("view","assembly");
    sessionStorage.setItem(key, JSON.stringify(savePosition()));
    router.push(url.pathname + url.search);
  }

  async function send() {
    if (active.current || !selected.length || conflict || busy) return;
    active.current = true;
    dialog.current?.close();
    setSending(true); setFilter("all");
    try {
      for (const item of selected) {
        if (!mounted.current) break;
        let state: Item["state"] = "unknown";
        let message = "結果待確認，請重新檢查";
        let stop = false;
        const receiptKey = "pdm-submit:" + item.url + ":" + item.check!.rowVersion;
        const prior = sessionStorage.getItem(receiptKey);
        const id = prior ?? crypto.randomUUID();
        const options = { method: "POST", headers: { "content-type": "application/json", "x-pdm-submit-source": "saved-work",
          "if-match": String(item.check!.rowVersion), "x-pdm-workbench-contract": token.current,
          "x-drawing-check": item.check!.basis, "idempotency-key": id }, body: "{}" };
        const readReceipt = async () => {
          const result = await request(item.url + "?batch=receipt", options);
          if (!result.ok) throw new Error("receipt");
          return (await result.json()).data?.requestId;
        };
        try {
          sessionStorage.setItem(receiptKey, id);
          const existing = prior ? await readReceipt() : null;
          const response = existing ? null : await request(item.url + "?batch=submit", options);
          const body = await response?.json();
          if (existing || response?.ok && body.data?.requestId) { state = "sent"; message = "已送審"; }
          else if (response && !response.ok && response.status < 500) {
            state = "failed"; message = body.error?.message || "請重新確認權限與狀態";
            stop = [401,403].includes(response.status);
          }
        } catch { /* An interrupted write needs a fresh server read. */ }
        if (state === "unknown") {
          try {
            if (await readReceipt()) { state = "sent"; message = "已送審"; }
          } catch { /* Preserve the original key until a verified readback. */ }
        }
        if (state !== "unknown") sessionStorage.removeItem(receiptKey);
        const result = { ...item, state, message, selected: false };
        setItems(old => old.map(entry => entry === item ? result : entry));
        if (stop) break;
      }
    } finally { active.current = false; setSending(false); }
  }

  return <section className={styles.batch} aria-label="批次送審">
    <div className={styles.bar}>
      <button disabled={sending} onClick={exit}>結束批次</button>
      {(Object.keys(labels) as Filter[]).map(value => {
        const count = value === "all" ? items.length : items.filter(i => i.state === value).length;
        return count || value === "all" || value === filter ? <button key={value} disabled={sending} aria-pressed={filter === value}
          onClick={() => { setFilter(value); panel.current?.scrollTo(0,0); }}>{labels[value]} {count}</button> : null;
      })}
      <button disabled={busy} onClick={() => { position.current = savePosition(); setRound(round + 1); }}>重新檢查</button>
    </div>
    <div className={styles.scroll} ref={panel}>
      <table><thead><tr><th><input type="checkbox" aria-label="全選本頁" checked={all} disabled={busy || !selectable.length}
        onChange={() => setItems(items.map(i => selectable.includes(i) ? { ...i, selected: !all } : i))}/></th>
        <th>圖號</th><th>品名</th><th>版本</th><th>送審檢查</th></tr></thead>
        <tbody>{visible.map(item => <tr key={item.row.rowKey} data-state={item.state}>
          <td><input type="checkbox" aria-label={identity(item)} disabled={busy || !eligible(item)} checked={!!item.selected}
            onChange={() => setItems(items.map(i => i === item ? { ...i, selected: !i.selected } : i))}/></td>
          <td><strong>{item.row.code}</strong></td><td>{item.row.name}</td><td>{item.row.layerLabel}</td>
          <td>{item.selected && item.check?.partIds.some(id => duplicates.has(id)) ? "共用草稿料號，請擇一" : item.state === "ready" ? "✓ 可送審" : item.state === "blocked" && item.row.actions.some(a => a.key === "edit" && a.href)
            ? <button disabled={busy} onClick={() => repair(item)}>{item.message} ›</button>
            : item.message || labels[item.state]}</td>
        </tr>)}</tbody>
      </table>
      {error ? <p role="alert">{error}</p> : !visible.length && <p>{loading ? "正在取得清單…" : "沒有符合條件的圖號"}</p>}
    </div>
    <div className={styles.bar}>
      <span role="status">{sending ? "送審中…" : loading ? "檢查中…" : "已選取 " + selected.length + " 筆"}</span>
      {conflict && <span role="alert">草稿料號 {conflict} 重複，請只選一張相關圖面</span>}
      {pages.length > 1 && <>
        <button disabled={busy || current === pages[0]} onClick={() => setPage(pages[pages.indexOf(current)-1])}>上一頁</button>
        <span>{pages.indexOf(current)+1} / {pages.length}</span>
        <button disabled={busy || current === pages.at(-1)} onClick={() => setPage(pages[pages.indexOf(current)+1])}>下一頁</button>
      </>}
      <button disabled={busy || !selectable.length} onClick={() => setItems(items.map(i => selectable.includes(i) ? { ...i, selected: true } : i))}>全選本頁</button>
      <button disabled={busy || !matching.some(eligible)} onClick={() => setItems(items.map(i => matching.includes(i) && eligible(i) ? { ...i, selected: true } : i))}>全選符合條件</button>
      <button disabled={busy || !selected.length} onClick={() => setItems(items.map(i => ({ ...i, selected: false })))}>清除選取</button>
      <button className="primary-button" disabled={busy || !selected.length || !!conflict || items.some(i => i.state === "unknown")} onClick={() => {
        dialog.current?.querySelector("form")?.reset();
        dialog.current?.showModal();
      }}>送審 {selected.length} 筆</button>
    </div>
    <dialog ref={dialog} aria-label="確認批次送審">
      <form onSubmit={e => { e.preventDefault(); void send(); }}>
        <h2>確認批次送審</h2>
        <p>研發版 {selected.filter(i=>!i.check?.formal).length} 筆　正式版 {selected.filter(i=>i.check?.formal).length} 筆</p>
        {selected.map(item => item.check?.bom && <p key={item.url}>同案用料 BOM　{item.check.bom}</p>)}
        {parts.length > 0 && <p>一併送審的料號　{parts.join("、")}</p>}
        <details open={selected.length <= 5}><summary>查看送審清單</summary>{selected.map(i => <div key={i.row.rowKey}>
          <p>{identity(i)} {i.check?.parts.join("、")} {i.check?.warnings.join("、")}</p>
          {!!i.check?.summary?.length && <ul>{i.check.summary.map((line,index)=><li key={index}>{line}</li>)}</ul>}
        </div>)}</details>
        {selected.filter(i=>i.check?.formal).map(i=><p key={i.row.rowKey}>{i.row.code}　✓ 2D　✓ 3D　✓ PDF　✓ DWG</p>)}
        {selected.filter(i => i.state === "warning").map(i => <p key={i.check!.basis}><label><input required type="checkbox"/>已核對 {identity(i)}　{i.message}</label></p>)}
        <p>另有 {items.length-selected.length} 筆不送審</p>
        <div className={styles.bar}><button type="button" onClick={() => dialog.current?.close()}>取消</button>
        <button className="primary-button">確認送審 {selected.length} 筆</button></div>
      </form>
    </dialog>
  </section>;
}
