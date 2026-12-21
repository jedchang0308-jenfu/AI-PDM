import { expect, it } from "vitest";
import { GET } from "../app/api/service-status/route";
import { serviceMode } from "./pdm-service-status";

it("requires a fresh native status and never infers maintenance from a generic outage", async () => {
  const response = await GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(await serviceMode(response)).toBe("ready");
  expect(await serviceMode(await GET(), Date.now()+120_000)).toBe("unknown");
  expect(await serviceMode(new Response("busy", {status:503}))).toBe("unknown");
  expect(await serviceMode(new Response("AI-PDM 維護中，請稍後再試。", {status:503}))).toBe("maintenance");
});

it("accepts scheduled writes without treating clock time as downtime", async () => {
  const now=Date.now();
  const signal={version:1,state:"scheduled",scope:"writes",eventId:crypto.randomUUID(),
    startsAt:new Date(now+70000),updatedAt:new Date(now),expiresAt:new Date(now+70000)};
  expect(await serviceMode(Response.json(signal),now)).toEqual({startsAt:now+70000,expiresAt:now+70000,scope:"writes"});
  expect(await serviceMode(Response.json(signal),now+70000)).toBe("unknown");
});
