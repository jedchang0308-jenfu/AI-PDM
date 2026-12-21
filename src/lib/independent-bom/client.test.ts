import { afterEach, expect, it, vi } from "vitest";
import { bomRequest } from "./client";
import { productionSliceDeniedPayload } from "../production-slice";

afterEach(() => vi.unstubAllGlobals());

it.each([
  [productionSliceDeniedPayload("POST /api/pdm/boms", "official-numbering-draft"), "feature_not_open_in_production_slice", "正式環境尚未開放"],
  [{ error: "permission_not_granted" }, "permission_not_granted", "權限"],
  [{ error: { code: "WORKBENCH_BAD_REQUEST", message: "無法編輯此用料" } }, "WORKBENCH_BAD_REQUEST", "無法編輯此用料"],
] as const)("preserves a 403 reason for %s", async (body, code, message) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status: 403 })));
  await expect(bomRequest("/api/pdm/boms", { method: "POST" })).rejects.toMatchObject({
    status: 403, code, message: expect.stringContaining(message),
  });
});
