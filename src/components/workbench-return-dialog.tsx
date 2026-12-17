"use client";

import { createContext, type RefObject, useCallback, useEffect, useId, useRef, useState } from "react";
import { useUnsavedChangesGuard } from "@/components/use-unsaved-changes-guard";

export type WorkbenchLeaveGuard = (destination: () => void) => void;
export const EmbeddedWorkbenchLeave = createContext<RefObject<WorkbenchLeaveGuard | null> | null>(null);

export function useWorkbenchReturn({ dirty, save, release, leave }: {
  dirty: boolean; save: () => Promise<boolean>; release: () => Promise<boolean>; leave: () => void | Promise<void>;
}) {
  useUnsavedChangesGuard(dirty);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const destination = useRef<(() => void | Promise<void>) | null>(null);
  const perform = useCallback(async (saveFirst: boolean) => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      if (saveFirst && !await save()) { setOpen(false); destination.current = null; return; }
      if (!await release()) { setError("無法釋放編輯權，請重試。"); return; }
      const go = destination.current ?? leave; destination.current = null;
      setOpen(false); await go();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "尚未返回，輸入仍保留。"); }
    finally { setBusy(false); }
  }, [busy, leave, release, save]);
  return { open, busy, error, request: (go?: () => void | Promise<void>) => { destination.current = go ?? null; if (dirty) setOpen(true); else void perform(false); },
    continueEditing: () => { if (!busy) { destination.current = null; setOpen(false); setError(""); } }, saveAndReturn: () => perform(true), discardAndReturn: () => perform(false) };
}

export function WorkbenchReturnDialog({ state, saveState = "dirty" }: {
  state: ReturnType<typeof useWorkbenchReturn>;
  saveState?: "saving" | "saved" | "dirty";
}) {
  const resume = useRef<HTMLButtonElement>(null);
  const ref = useRef<HTMLDialogElement>(null), titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (state.open && !dialog.open) {
      if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
      resume.current?.focus();
    } else if (!state.open && dialog.open) {
      if (dialog.close) dialog.close(); else dialog.removeAttribute("open");
    }
  }, [state.open]);
  if (!state.open) return null;
  return <dialog ref={ref} className="number-state-modal number-state-confirm-modal" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); state.continueEditing(); }}>
    <h2 id={titleId} aria-live="polite">{saveState === "saving" ? "正在確認儲存結果" : saveState === "saved" ? "修改已儲存" : "有尚未儲存的修改"}</h2>
    {state.error && <p role="alert">{state.error}</p>}
    <div className="number-state-modal-actions">
      <button type="button" className="primary-button" disabled={state.busy} onClick={() => void state.saveAndReturn()}>{saveState === "saved" ? "確認返回" : "儲存並返回"}</button>
      {saveState === "dirty" && <button type="button" className="secondary-button" disabled={state.busy} onClick={() => void state.discardAndReturn()}>放棄修改並返回</button>}
      <button ref={resume} type="button" className="ghost-button" disabled={state.busy} onClick={state.continueEditing}>繼續編輯</button>
    </div>
  </dialog>;
}
