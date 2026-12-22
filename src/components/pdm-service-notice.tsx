"use client";
import { useEffect, useState } from "react";
import { observeService } from "@/lib/pdm-service-status";

function ScheduledNotice({ message }: { message: string }) {
  const [expanded, setExpanded] = useState(true);
  return <>
    {expanded && <span>{message}</span>}
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? "收起預告" : "展開預告"}
    </button>
  </>;
}

export function PdmServiceNotice() {
  const [notice, setNotice] = useState<{ message: string; scheduleKey?: string }>();
  useEffect(() => observeService((message, scheduleKey) => setNotice({ message, scheduleKey })), []);
  if (!notice?.message) return null;
  return <div className="canonical-note" role="status">
    {notice.scheduleKey
      ? <ScheduledNotice key={notice.scheduleKey} message={notice.message} />
      : notice.message}
    <button type="button" onClick={() => window.dispatchEvent(new Event("pdm-service-check"))}>立即重試</button>
  </div>;
}
