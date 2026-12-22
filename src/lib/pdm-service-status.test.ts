import { expect, it, vi } from "vitest";
import { GET } from "../app/api/service-status/route";
import { serviceMode, observeService, writesPaused } from "./pdm-service-status";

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
  expect(await serviceMode(Response.json(signal),now)).toEqual({eventId:signal.eventId,startsAt:now+70000,expiresAt:now+70000,scope:"writes"});
  expect(await serviceMode(Response.json(signal),now+70000)).toBe("unknown");
});

it("keeps writes paused after 90s, unknown, read-only or an unconfirmed legacy rollback", async () => {
  vi.useFakeTimers();
  const bus = new EventTarget();
  vi.stubGlobal("window", bus);
  vi.stubGlobal("document", bus);
  let reply = () => new Response("AI-PDM 維護中，請稍後再試。", {status:503});
  let db = "unavailable", guard = "wrong";
  const probe = vi.fn(async (path: string, options: RequestInit) => {
    if (path === "/api/health/ready") return Response.json({ status:db });
    if (path === "/api/numbering/permissions") return Response.json({code:guard},{status:401});
    return reply();
  });
  vi.stubGlobal("fetch", probe);
  const stop = observeService(() => {});
  const check = async () => {
    bus.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(1);
  };
  try {
    await vi.advanceTimersByTimeAsync(1);
    expect(writesPaused()).toBe(true);
    reply = () => new Response(null,{status:503});
    await vi.advanceTimersByTimeAsync(120000);
    expect(writesPaused()).toBe(true);
    reply = () => Response.json({version:1,state:"degraded",scope:"writes",eventId:"test",
      updatedAt:new Date(),expiresAt:new Date(Date.now()+60000)});
    await check();
    expect(writesPaused()).toBe(true);
    reply = () => Response.json({version:1,state:"scheduled",scope:"all",eventId:"earlier",
      updatedAt:new Date(0),startsAt:new Date(Date.now()+60000),expiresAt:new Date(Date.now()+60000)});
    await check();
    expect(writesPaused()).toBe(true);
    reply = () => new Response(null,{status:404});
    await check();
    expect(writesPaused()).toBe(true);
    db = "ready";
    await check();
    expect(writesPaused()).toBe(true);
    guard = "auth_session_invalid";
    await check();
    expect(writesPaused()).toBe(false);
    for (const [,options] of probe.mock.calls) {
      expect(options.method).toBeUndefined();
      expect(options.credentials).toBe("omit");
    }
  } finally { stop(); vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it("allows server clock lead only on updatedAt, with a strictly valid interval", async () => {
  const now = Date.now();
  for (const [issued,end,accepted] of [[40,90000,true],[2000,90000,true],[2001,90000,false],
    [1000,1000,false],[1000,999,false],[-1000,0,false]] as const) {
    const data = { version:1, scope:"all", eventId:"pdm", updatedAt:new Date(now+issued), expiresAt:new Date(now+end) };
    expect(await serviceMode(Response.json({...data,state:"ready"}),now)).toBe(accepted ? "ready" : "unknown");
    const holding = Response.json({...data,state:"maintenance",code:"SERVICE_MAINTENANCE"},{status:503});
    expect(await serviceMode(holding,now)).toBe(accepted ? "maintenance" : "unknown");
  }
});

it("replaces a pending status on return and ignores the old notice even if abort is ignored", async () => {
  vi.useFakeTimers();
  const bus = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("window", bus);
  vi.stubGlobal("document", bus);
  const status = (state: string) => Response.json({version:1, state, eventId:"test", scope:"all",
    startsAt:new Date(Date.now()+60000), updatedAt:new Date(), expiresAt:new Date(Date.now()+60000)});
  let finish!: (r: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
    .mockImplementation(async () => status("ready"));
  vi.stubGlobal("fetch", fetcher);
  const show = vi.fn();
  const stop = observeService(show);
  try {
    bus.hidden = true;
    bus.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(60001);
    expect(fetcher).toHaveBeenCalledTimes(1);
    bus.hidden = false;
    bus.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(1);
    finish(status("scheduled"));
    await vi.advanceTimersByTimeAsync(1);
    expect(show.mock.calls.map(([text]) => text)).toEqual([""]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetcher).toHaveBeenCalledTimes(3);
    fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(Response.json({ version:1, state:"maintenance", code:"SERVICE_MAINTENANCE",
        scope:"all", eventId:"new", updatedAt:new Date(), expiresAt:new Date(Date.now()+60000) }, { status:503 }));
    bus.dispatchEvent(new Event("pdm-service-check"));
    bus.dispatchEvent(new Event("offline"));
    bus.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(1);
    finish(status("ready"));
    await vi.advanceTimersByTimeAsync(1);
    expect(writesPaused()).toBe(true);
    bus.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(1);
    expect(writesPaused()).toBe(false);
  } finally { stop(); vi.useRealTimers(); vi.unstubAllGlobals(); }
});
