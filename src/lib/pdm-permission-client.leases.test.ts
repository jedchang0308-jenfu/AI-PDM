import { afterEach, describe, expect, it, vi } from "vitest";
import { invalidatePdmPermissions, pdmPermissionFetch, subscribePdmMutationInvalidation, subscribePdmPermissionInvalidation } from "@/lib/pdm-permission-client";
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
