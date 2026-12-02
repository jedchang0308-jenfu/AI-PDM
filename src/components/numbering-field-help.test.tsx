// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { NumberingFieldHelp } from "./numbering-field-help";
it("opens on keyboard focus and touch, closes with Escape or close button and restores focus", async () => {
  vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => root.render(<NumberingFieldHelp label="料號">BOM、試製與領料</NumberingFieldHelp>));
    const trigger = host.querySelector("button")!;
    expect(host.querySelector('[role="note"]')).toBeNull();
    await act(async () => trigger.focus()); expect(host.textContent).toContain("BOM");
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(host.querySelector('[role="note"]')).toBeNull(); expect(document.activeElement).toBe(trigger);
    await act(async () => trigger.click());
    const close = host.querySelector<HTMLButtonElement>('button[aria-label="關閉料號說明"]')!;
    await act(async () => { close.focus(); close.click(); });
    expect(host.querySelector('[role="note"]')).toBeNull(); expect(document.activeElement).toBe(trigger);
  } finally { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); }
});
