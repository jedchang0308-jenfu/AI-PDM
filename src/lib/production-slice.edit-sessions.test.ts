import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import * as route from "@/app/api/pdm/edit-sessions/[kind]/[workId]/route";
import { isWriteMethod } from "@/lib/production-slice";

afterEach(() => vi.unstubAllEnvs());

function request(method: string, target: string, mode = "official-numbering-draft") {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("PDM_PRODUCTION_SLICE_MODE", mode);
  return new NextRequest("https://pdm.example/api/pdm/edit-sessions/" + target, { method });
}

describe("production edit sessions", () => {
  const methods = ["POST", "PATCH", "DELETE"] as const;
  it("keeps the reviewed write methods in sync with the route", () => {
    expect(Object.keys(route).filter(isWriteMethod).sort()).toEqual([...methods].sort());
  });
  for (const kind of ["drawing", "part", "bom"]) {
    it.each(methods)(kind + " %s reaches authentication only in the official slice", async method => {
      const req = request(method, kind + "/work");
      expect(middleware(req).headers.get("x-middleware-next")).toBe("1");
      const result = await route[method](req, { params: Promise.resolve({ kind, workId: "work" }) });
      expect(result.status).toBe(401);
      expect(middleware(request(method, kind + "/work", "unknown")).status).toBe(403);
    });
  }
  it.each([
    ["PUT", "drawing/work"], ["POST", "unknown/work"], ["PATCH", "part"],
    ["DELETE", "bom/work/other"], ["POST", "drawing/work/submit"]
  ])("blocks %s %s", (method, target) => {
    expect(middleware(request(method, target)).status).toBe(403);
  });
});
