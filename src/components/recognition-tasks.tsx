"use client";

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { TaskAssistant, useExtraInfo } from "@jenfu/ui";
import styles from "./recognition-tasks.module.css";

type Review = { checked: Set<string>; toggle(id: string, value: boolean): void };
const ReviewContext = createContext<Review | null>(null);

export function ReviewTick({ id, label }: { id: string; label: string }) {
  const review = useContext(ReviewContext);
  if (!review) return null;
  const checked = review.checked.has(id);
  return <button type="button" className={styles.tick + " jf-review"} data-review-id={id} data-review-label={label}
    aria-label={label + "核對"} aria-pressed={checked}
    onClick={() => review.toggle(id, !checked)}>{checked ? "✓ 已核對" : "○ 核對"}</button>;
}

// Local review aids only. The existing handoff/commit endpoints remain authoritative.
export function RecognitionTasks({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [checked, setChecked] = useState(new Set<string>());
  const [buttons, setButtons] = useState<HTMLButtonElement[]>([]);
  useLayoutEffect(() => {
    const next = Array.from(root?.querySelectorAll<HTMLButtonElement>("[data-review-id]") ?? []);
    setButtons(old => old.length === next.length && old.every((b,i) => next[i] === b) ? old : next);
  }, [children, enabled, root]);

  function toggle(id: string, value: boolean) {
    setChecked(old => {
      if (old.has(id) === value) return old;
      const next = new Set(old);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  const items = buttons.map(button => {
    const id = button.dataset.reviewId!;
    return {
      id, label: button.dataset.reviewLabel!,
      completed: checked.has(id),
      locate() {
        const field = button.closest("article")?.querySelector<HTMLElement>('select:not(:disabled), input:not([readonly]):not(:disabled)') ?? button;
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: "center" });
      }
    };
  });
  const extra = useExtraInfo(root, enabled && !!items.length && items.every(i => i.completed), "[data-extra-info]");
  return <ReviewContext.Provider value={enabled ? { checked, toggle } : null}>
    <div className="dev079-recognition-sections" ref={setRoot}
      onChangeCapture={event => {
        const id = (event.target as HTMLElement).closest("article")?.querySelector<HTMLElement>("[data-review-id]")?.dataset.reviewId;
        if (id) toggle(id, false);
      }}
      onClickCapture={event => {
        const target = event.target as HTMLElement;
        if (target.closest(".dev079-recognition-clear")) {
          const id = target.closest("article")?.querySelector<HTMLElement>("[data-review-id]")?.dataset.reviewId;
          if (id) toggle(id, false);
        }
      }}>
      {children}
    </div>
    {enabled && items.length > 0 && createPortal(<TaskAssistant items={items} hasExtraInfo={extra} />, document.body)}
  </ReviewContext.Provider>;
}
