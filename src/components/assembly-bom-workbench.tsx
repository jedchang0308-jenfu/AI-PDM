"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { assemblyRequest } from "@/lib/assembly-package-upload-client";
import { LoadingIndicator } from "@/components/loading-indicator";

type Item = {
  packageId: string; workId: string; selectionVersion: number; code: string; name: string; revision: string;
  configuration: string; rowCount: number | null; exceptionCount: number | null; status: string;
  parentPartNumber?: string | null;
};
const statusLabels:Record<string,string>={complete:"草稿",queued:"等待解析",running:"解析中",blocked:"待處理",needs_input:"待選擇"};

export function AssemblyBomWorkbench() {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState("");
  const [result, setResult] = useState<{ data: Item[]; nextCursor: string | null } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => {
      void assemblyRequest<{ data: Item[]; nextCursor: string | null }>("/api/pdm/assembly-boms?" +
        new URLSearchParams({ query, cursor }), { signal: abort.signal })
        .then(response => { if (!abort.signal.aborted) { setResult(response); setError(""); } })
        .catch(reason => { if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : "無法查詢 BOM"); });
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, cursor]);
  return <main>
    <h1>BOM 工作台</h1>
    <input aria-label="搜尋 BOM" placeholder="搜尋圖號、組立品名或母件料號" value={query} onChange={event => {
      setQuery(event.target.value); setCursor(""); setResult(null);
    }}/>
    {error && <p role="alert">{error}</p>}
    {!result && !error && <LoadingIndicator>正在查詢 BOM</LoadingIndicator>}
    {result && <table className="canonical-workbench-table"><thead><tr>
      <th>圖號</th><th>母件料號</th><th>品名</th><th>版次</th><th>組態</th><th>狀態</th><th>組件</th><th>待處理</th>
    </tr></thead><tbody>{result.data.map(item => <tr key={item.packageId + ":" + item.configuration}>
      <td><Link href={"/numbering/assembly-boms/workspace?" + new URLSearchParams({
        workId: item.workId, packageId: item.packageId, configuration: item.configuration
      })}>{item.code}</Link></td><td>{item.parentPartNumber??"—"}</td><td>{item.name}</td><td>{item.revision}</td><td>{item.configuration || "待解析"}</td>
      <td>{statusLabels[item.status]??item.status}</td><td>{item.rowCount ?? "—"}</td><td>{item.exceptionCount ?? "—"}</td>
    </tr>)}</tbody></table>}
    {result?.data.length === 0 && <p>沒有符合條件的組立。</p>}
    {cursor && <button type="button" className="secondary-button" onClick={() => { setCursor(""); setResult(null); }}>回到首筆</button>}
    {result?.nextCursor && <button type="button" className="secondary-button" onClick={() => { setCursor(result.nextCursor!); setResult(null); }}>下一頁</button>}
  </main>;
}
