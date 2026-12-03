"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import styles from "./canonical-numbering-create-form.module.css";

/** The five contextual explanations approved in DEV-133; no permanent teaching copy. */
export function NumberingFieldHelp({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const id = useId();
  const host = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoringFocus = useRef(false);
  const show = useCallback(() => {
    const rect = trigger.current?.getBoundingClientRect();
    if (rect) setPosition({ left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.min(304, window.innerWidth * .65) - 24)), top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 220)) });
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    restoringFocus.current = true;
    trigger.current?.focus();
    restoringFocus.current = false;
    setOpen(false);
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!host.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [close, open]);
  return <span ref={host} className={styles.help} onMouseEnter={show} onMouseLeave={() => {
    if (!host.current?.contains(document.activeElement)) setOpen(false);
  }} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false); }}>
    <button ref={trigger} type="button" className={styles.helpButton} aria-label={`${label}說明`} aria-expanded={open} aria-controls={id}
      onFocus={() => { if (!restoringFocus.current) show(); }} onClick={show}>?</button>
    {open ? <span id={id} role="note" className={styles.helpContent} style={position}>{children}<button type="button" aria-label={`關閉${label}說明`} onClick={() => {
      close();
    }}>×</button></span> : null}
  </span>;
}
