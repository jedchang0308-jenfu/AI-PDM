import { expect, it } from "vitest";
import { GET } from "../app/api/service-status/route";
import { serviceMode } from "./pdm-service-status";

it("requires a fresh native status and never infers maintenance from a generic outage", async () => {
  const response = GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(await serviceMode(response)).toBe("ready");
  expect(await serviceMode(GET(), Date.now()+120_000)).toBe("unknown");
  expect(await serviceMode(new Response("busy", {status:503}))).toBe("unknown");
  expect(await serviceMode(new Response("AI-PDM 維護中，請稍後再試。", {status:503}))).toBe("maintenance");
});
