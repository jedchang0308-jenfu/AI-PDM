"use client";

import { useState } from "react";
import { LoadingIndicator } from "@/components/loading-indicator";
import { companyParserMessages, type CompanyParserWorkStatus } from "@/lib/windows-service-company-status";

export function CompanyParserWorkNotice({ status, onRefresh }: { status: CompanyParserWorkStatus; onRefresh: () => void }) {
  const [copyResult, setCopyResult] = useState("");
  const lastSeen = status.lastSeenAt ? new Date(status.lastSeenAt).toLocaleString("zh-TW") : "尚無連線紀錄";
  const message = companyParserMessages[status.state];
  const summary = [message, `最後連線：${lastSeen}`, `查詢時間：${status.checkedAt}`, `工作識別碼：${status.reference}`].join("\n");
  async function copy() {
    try {
      await navigator.clipboard.writeText(summary);
      setCopyResult("已複製摘要");
    } catch {
      setCopyResult("請選取上方摘要並複製");
    }
  }
  return <div className="canonical-note">
    <LoadingIndicator>{message}</LoadingIndicator>
    <span>最後連線：{lastSeen}</span>{" "}
    <button type="button" className="link-button" onClick={onRefresh}>查看狀態</button>
    <details><summary>除錯摘要</summary><pre>{summary}</pre>
      <button type="button" className="link-button" onClick={() => void copy()}>複製摘要</button>{" "}
      <span role="status">{copyResult}</span>
    </details>
  </div>;
}
