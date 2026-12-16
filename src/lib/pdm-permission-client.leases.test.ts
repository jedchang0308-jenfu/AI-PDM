import { afterEach, describe, expect, it, vi } from "vitest";
import { pdmPermissionFetch, subscribePdmMutationInvalidation, subscribePdmPermissionInvalidation } from "@/lib/pdm-permission-client";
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
  it("still invalidates before and after an ordinary business write with an unknown outcome", async () => {
    const mutation = vi.fn(), stop = subscribePdmMutationInvalidation(mutation);
    try {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
      await expect(pdmPermissionFetch("/api/pdm/boms/bom/works/work", { method: "PATCH" })).rejects.toThrow("network");
      expect(mutation).toHaveBeenCalledTimes(2);
    } finally { stop(); }
  });
});
