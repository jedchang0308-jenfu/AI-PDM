import { afterEach, expect, it, vi } from "vitest";
import { fetchPdmShellPermissions, refreshPdmIdentity, fetchCurrentPdmUser, fetchPendingPdmApprovalCount, clearPendingPdmApprovalCount } from "./pdm-current-user-client";
import { invalidatePdmPermissions } from "./pdm-permission-client";

afterEach(() => { invalidatePdmPermissions("logout"); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("shares one identity response across consumers and discards it at account change", async () => {
  const fetcher = vi.fn(async (_input: RequestInfo | URL) => Response.json({ user: { id: "one" } }));
  vi.stubGlobal("fetch", fetcher);
  const [first, second] = await Promise.all([fetchCurrentPdmUser(), fetchCurrentPdmUser()]);
  expect(await first.json()).toEqual(await second.json());
  expect(fetcher).toHaveBeenCalledTimes(1);
  invalidatePdmPermissions("account-changed");
  await fetchCurrentPdmUser();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("rejects identity readback from a previous login", async () => {
  let finish!: (response: Response) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
  const old = fetchCurrentPdmUser();
  invalidatePdmPermissions("account-changed");
  finish(Response.json({ user: { id: "previous" } }));
  await expect(old).rejects.toThrow("PDM_IDENTITY_CHANGED");
});
it("keeps an in-flight identity readback valid across a resource denial", async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetcher);
  const pending = fetchCurrentPdmUser();
  invalidatePdmPermissions("forbidden");
  finish(Response.json({ user: { id: "same-user" } }));
  expect(await (await pending).json()).toEqual({ user: { id: "same-user" } });
  await fetchCurrentPdmUser();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it.each(["logout", "unauthenticated", "permissions-changed"] as const)("discards pending identity when %s establishes session invalidation", async reason => {
  let finish!: (response: Response) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
  const pending = fetchCurrentPdmUser();
  invalidatePdmPermissions(reason);
  finish(Response.json({ user: { id: "old-user" } }));
  await expect(pending).rejects.toThrow("PDM_IDENTITY_CHANGED");
});

it("reuses a count for 30 seconds and refreshes after approval changes", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn(async (_input: RequestInfo | URL) => Response.json({ summary: { pending: 2 } }));
  vi.stubGlobal("fetch", fetcher);
  await Promise.all([fetchPendingPdmApprovalCount(), fetchPendingPdmApprovalCount()]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toContain("view=count");
  await vi.advanceTimersByTimeAsync(30_001);
  await fetchPendingPdmApprovalCount();
  clearPendingPdmApprovalCount();
  await fetchPendingPdmApprovalCount();
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("does not renew local browser storage on automatic shell reads or synthetic events", async () => {
  const bus = new EventTarget();
  vi.stubGlobal("window", bus);
  vi.stubGlobal("document", {hidden:false});
  const fetcher = vi.fn(async (_path:string, _init:RequestInit) => Response.json({
    session:{persistence:"local-unbounded"},shell:{loginMarker:"a".repeat(64),permissions:{}}
  }));
  vi.stubGlobal("fetch", fetcher);
  for (const event of ["online","focus","pageshow","pointerdown","keydown"]) {
    refreshPdmIdentity();
    await fetchPdmShellPermissions("/api/numbering/permissions");
    bus.dispatchEvent(new Event(event));
  }
  expect(fetcher).toHaveBeenCalledTimes(5);
  for (const [,init] of fetcher.mock.calls) expect(init.headers).toEqual({"x-pdm-shell":"1"});
});
