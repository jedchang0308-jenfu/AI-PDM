"use client";
import { useEffect, useState } from "react";
import { observeService } from "@/lib/pdm-service-status";

export function PdmServiceNotice() {
  const [notice, setNotice] = useState<{ message: string; scheduleKey?: string }>();
  const [dismissed, setDismissed] = useState(dismissedSchedule);
  useEffect(() => observeService((message, scheduleKey) => setNotice({ message, scheduleKey })), []);
  if (!notice?.message) return null;
  const { message, scheduleKey } = notice;
  if (scheduleKey && dismissed === scheduleKey) return null;
  return <div className="canonical-note" role="status">
    <span>{message}</span>
    {scheduleKey && <button type="button" aria-label="關閉維護預告" title="關閉維護預告"
      onClick={() => { rememberDismissal(scheduleKey); setDismissed(scheduleKey); }}>×</button>}
  </div>;
}

const dismissalKey = "jenfu.pdm.dismissedSchedule.v1";
function dismissedSchedule() {
  try { return window.localStorage.getItem(dismissalKey) ?? ""; }
  catch { return ""; }
}
function rememberDismissal(key: string) {
  try { window.localStorage.setItem(dismissalKey, key); }
  catch { /* Storage is optional. Keep the page-local dismissal. */ }
}
