import { afterEach, describe, expect, it, vi } from "vitest";
import { invalidatePdmPermissions, pdmPermissionFetch, subscribePdmMutationInvalidation, subscribePdmPermissionInvalidation, createPdmPermissionStore } from "./pdm-permission-client";
import { NUMBERING_ACTION_PERMISSION_CODES, NUMBERING_PAGE_PERMISSION_CODES } from "./numbering-permission-codes";

describe("pdm-permission-client.leases", () => {
  afterEach(() => vi.unstubAllGlobals());
  describe("lease metadata versus business mutation cache invalidation", () => {
    it("keeps heartbeat business caches while retaining native auth failure handling", async () => {
      const mutation = vi.fn(), permission = vi.fn(), stop = subscribePdmMutationInvalidation(mutation), stopPermission = subscribePdmPermissionInvalidation(permission);
      try {
        vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 403 })));
        await pdmPermissionFetch("/api/pdm/edit-sessions/bom/work", { method: "PATCH" }, { businessMutation: false });
        expect(mutation).not.toHaveBeenCalled(); expect(permission).toHaveBeenCalledWith("forbidden");
      } finally { stop(); stopPermission(); }
    });
    for (const reason of ["logout", "account-changed"] as const) {
      it.each([200,401,403,503,"offline"])("isolates late BOM write %s after " + reason, async status => {
        let resolve!: (response: Response) => void, reject!: (error: Error) => void;
        const mutation = vi.fn(), permission = vi.fn();
        const stop = subscribePdmMutationInvalidation(mutation), off = subscribePdmPermissionInvalidation(permission);
        try {
          vi.stubGlobal("fetch",vi.fn(() => new Promise<Response>((ok,fail) => {resolve=ok;reject=fail;})));
          const result = pdmPermissionFetch("/api/pdm/boms/bom/works/work", {method:"PATCH"});
          invalidatePdmPermissions(reason);
          if (status === "offline") reject(new TypeError("offline"));
          else resolve(new Response("{}",{status:Number(status)}));
          await expect(result).rejects.toThrow("PDM_IDENTITY_CHANGED");
          expect(permission.mock.calls).toEqual([[reason]]);
          expect(mutation).toHaveBeenCalledTimes(1);
          expect(fetch).toHaveBeenCalledTimes(1);
        } finally { stop(); off(); }
      });
    }
    it("still invalidates before and after an ordinary business write with an unknown outcome", async () => {
      const mutation = vi.fn(), stop = subscribePdmMutationInvalidation(mutation);
      try {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
        await expect(pdmPermissionFetch("/api/pdm/boms/bom/works/work", { method: "PATCH" })).rejects.toThrow("network");
        expect(mutation).toHaveBeenCalledTimes(2);
      } finally { stop(); }
    });
  });
});

describe("pdm-permission-local-wait", () => {
  const json = (allow: boolean) => new Response(JSON.stringify({
    contractVersion: "ai-pdm.frontend-permission-projection.v1", applicationId: "ai-pdm", generatedAt: new Date().toISOString(),
    pages: Object.fromEntries(NUMBERING_PAGE_PERMISSION_CODES.map(code => [code, allow])),
    actions: Object.fromEntries(NUMBERING_ACTION_PERMISSION_CODES.map(code => [code, allow]))
  }));
  afterEach(() => vi.useRealTimers());

  describe("local permission waiting", () => {
    it("keeps one pending read after 10s and accepts its later verified response", async () => {
      vi.useFakeTimers();
      let finish!: (response: Response) => void;
      const fetcher = vi.fn<typeof fetch>(() => new Promise(resolve => { finish = resolve; }));
      const store = createPdmPermissionStore(fetcher, 180000, 10000);
      try {
        const pending = store.ensure();
        await vi.advanceTimersByTimeAsync(10000);
        expect(store.getSnapshot()).toEqual({ kind: "loading", slow: true });
        expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
        expect(store.ensure()).toBe(pending);
        await vi.advanceTimersByTimeAsync(60000);
        expect(fetcher).toHaveBeenCalledTimes(1);
        finish(json(false)); await pending;
        expect(store.getSnapshot()).toMatchObject({ kind: "ready", projection: { actions: { "numbering.create": false } } });
      } finally { store.dispose(); }
    });
    it("aborts at the final deadline without automatically starting another read", async () => {
      vi.useFakeTimers();
      const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
      const store = createPdmPermissionStore(fetcher, 180000, 10000);
      try {
        void store.ensure();
        await vi.advanceTimersByTimeAsync(179999);
        expect(store.getSnapshot()).toEqual({ kind: "loading", slow: true });
        await vi.advanceTimersByTimeAsync(1);
        expect(store.getSnapshot()).toMatchObject({ kind: "unavailable", code: "permission_timeout" });
        expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
        await vi.advanceTimersByTimeAsync(600000);
        expect(fetcher).toHaveBeenCalledTimes(1);
      } finally { store.dispose(); }
    });
    it("shares the final deadline with recovery from an actual HTTP failure", async () => {
      vi.useFakeTimers();
      let fail!: (response: Response) => void;
      const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => new Promise(resolve => { fail = resolve; }))
        .mockImplementation(() => new Promise(() => {}));
      const store = createPdmPermissionStore(fetcher, 180000, 10000);
      try {
        const first = store.ensure(); await vi.advanceTimersByTimeAsync(160000);
        fail(new Response("{}", { status: 503 })); await first;
        await vi.advanceTimersByTimeAsync(1000);
        expect(fetcher).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(19000);
        expect(store.getSnapshot()).toMatchObject({ kind: "unavailable", code: "permission_timeout" });
        await vi.advanceTimersByTimeAsync(600000);
        expect(fetcher).toHaveBeenCalledTimes(2);
      } finally { store.dispose(); }
    });
    it.each(["cancel", "logout", "account-changed", "dispose"] as const)("stops a slow read on %s and ignores its late grant", async reason => {
      vi.useFakeTimers();
      let finish!: (response: Response) => void;
      const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
        .mockImplementation(async () => json(false));
      const store = createPdmPermissionStore(fetcher, 180000, 10000);
      try {
        const pending = store.ensure(); await vi.advanceTimersByTimeAsync(10000);
        if (reason === "cancel") store.cancel();
        else if (reason === "dispose") store.dispose();
        else store.invalidate(reason);
        expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
        finish(json(true)); await pending;
        await vi.advanceTimersByTimeAsync(600000);
        expect(fetcher).toHaveBeenCalledTimes(reason === "account-changed" ? 2 : 1);
        expect(store.getSnapshot()).toMatchObject(reason === "account-changed"
          ? { kind: "ready", projection: { actions: { "numbering.create": false } } }
          : reason === "cancel" ? { kind: "unavailable", code: "permission_cancelled" } : { kind: "unauthenticated" });
      } finally { store.dispose(); }
    });
  });
});
