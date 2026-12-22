// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PdmServiceNotice } from "./pdm-service-notice";

it("keeps only the same schedule dismissed and never hides maintenance", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const now = Date.now();
  let state = "scheduled", eventId = "first", start = now + 100_000;
  const fetchStatus = vi.fn(async () => Response.json({
    version: 1, state, eventId, scope: "all", startsAt: new Date(start),
    updatedAt: new Date(), expiresAt: new Date(start),
    code: state === "maintenance" ? "SERVICE_MAINTENANCE" : undefined,
  }, { status: state === "maintenance" ? 503 : 200 }));
  vi.stubGlobal("fetch", fetchStatus);
  const node = document.createElement("div");
  const root = createRoot(node);
  const toggle = () => act(() => node.querySelector<HTMLButtonElement>("button[aria-label='關閉維護預告']")!.click());
  const check = async () => act(async () => { window.dispatchEvent(new Event("online")); });
  try {
    await act(async () => root.render(<PdmServiceNotice />));
    expect(node.textContent).toContain("預計");
    toggle();
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(fetchStatus).toHaveBeenCalledTimes(2);
    expect(node.childElementCount).toBe(0);
    start += 1_000;
    await check();
    expect(node.textContent).toContain("預計");
    toggle();
    eventId = "second";
    await check();
    expect(node.textContent).toContain("預計");
    toggle();
    state = "ready";
    await check();
    expect(node.textContent).toBe("");
    state = "scheduled";
    await check();
    expect(node.childElementCount).toBe(0);
    state = "maintenance";
    await check();
    expect(node.textContent).toContain("暫停儲存");
    expect(node.querySelector("button[aria-label='關閉維護預告']")).toBeNull();
    state = "ready";
    await check();
  } finally {
    act(() => root.unmount());
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
