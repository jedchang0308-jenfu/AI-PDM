import { afterEach, expect, it, vi } from "vitest";
import { subscribePdmPermissionInvalidation } from "./pdm-permission-client";
import { fromPlatformLaunch, isLinkedPortal, watchSignedOut } from "./platformLogout";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["http://localhost:1020", "http://localhost:1000/login"],
  ["https://ai-pdm-prod-9536592944.asia-east1.run.app", "https://jenfu-platform-prod-9536592944.asia-east1.run.app/login"],
  ["http://localhost:1021", null],
  ["https://other.example", null],
])("ends protected access without navigating away on ambiguous session invalidation for %s", async (origin, expected) => {
  const replace = vi.fn(), listen = vi.fn(), fetch = vi.fn();
  vi.stubGlobal("window", { location: { origin, replace }, addEventListener: listen, removeEventListener: vi.fn(), setInterval: vi.fn(), clearInterval: vi.fn() });
  vi.stubGlobal("document", { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("fetch", fetch);
  expect(isLinkedPortal()).toBe(Boolean(expected));
  const invalidations = vi.fn();
  const unsubscribe = subscribePdmPermissionInvalidation(invalidations);
  const stop = watchSignedOut("/api/auth/me");
  if (expected) {
    const verify = listen.mock.calls.find(([event]) => event === "focus")![1];
    const denied = () => Response.json({code:"auth_session_invalid"}, {status:401});
    fetch.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ status: 403 }).mockImplementation(denied);
    await verify();
    await verify();
    expect(replace).not.toHaveBeenCalled();
    fetch.mockImplementationOnce(denied).mockResolvedValueOnce(Response.json({ user: {} }));
    await verify();
    expect(replace).not.toHaveBeenCalled();
    await verify();
    expect(replace).not.toHaveBeenCalled();
    expect(invalidations).toHaveBeenLastCalledWith("unauthenticated");
  } else expect(listen).not.toHaveBeenCalled();
  stop();
  unsubscribe();
});

it("does not redirect a fresh login on a stale or untyped 401", async () => {
  const replace = vi.fn();
  const bus = Object.assign(new EventTarget(), { hidden: false, location: { origin:"http://localhost:1020", replace },
    setInterval: vi.fn(), clearInterval: vi.fn() });
  vi.stubGlobal("window", bus);
  vi.stubGlobal("document", bus);
  let finish!: (r: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({user:{}}))
    .mockResolvedValueOnce(new Response("unauthorized", {status:401}));
  vi.stubGlobal("fetch", fetcher);
  const stop = watchSignedOut("/api/auth/me");
  try {
    bus.dispatchEvent(new Event("focus"));
    bus.dispatchEvent(new Event("offline"));
    bus.dispatchEvent(new Event("online"));
    await new Promise(resolve => setTimeout(resolve, 0));
    finish(Response.json({code:"auth_session_invalid"}, {status:401}));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(replace).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(2);
    bus.dispatchEvent(new Event("focus"));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(replace).not.toHaveBeenCalled();
  } finally { stop(); }
});

it("requests protected shell verification on PDM identity loss and recovery without contacting Portal", async () => {
  const replace = vi.fn(), listen = vi.fn(), invalidated = vi.fn();
  vi.stubGlobal("window", { location: { origin:"http://localhost:1020", replace }, addEventListener:listen,
    removeEventListener:vi.fn(), setInterval:vi.fn(), clearInterval:vi.fn(),dispatchEvent:vi.fn() });
  vi.stubGlobal("document", {hidden:false,addEventListener:vi.fn(),removeEventListener:vi.fn()});
  const success = () => Response.json({user:{id:"profile"},session:{principalId:"person"}});
  const fetcher = vi.fn().mockImplementationOnce(success)
    .mockResolvedValueOnce(Response.json({code:"principal_dependency_unavailable"},{status:503}))
    .mockRejectedValueOnce(new TypeError("offline")).mockImplementation(success);
  vi.stubGlobal("fetch",fetcher);
  const off = subscribePdmPermissionInvalidation(invalidated);
  const stop = watchSignedOut("/api/auth/me");
  try {
    const verify = listen.mock.calls.find(([event])=>event==="focus")![1];
    await verify();
    expect(invalidated).not.toHaveBeenCalled();
    await verify();
    expect(invalidated.mock.calls).toEqual([["verify"]]);
    await verify();
    await verify();
    await verify();
    expect(invalidated.mock.calls).toEqual([["verify"],["verify"]]);
    expect(fetcher.mock.calls.map(([url])=>url)).toEqual(Array(5).fill("/api/auth/me"));
    expect(replace).not.toHaveBeenCalled();
  } finally {stop();off();}
});

it("only initiates once from a paired Portal launch and never from a callback or logout", () => {
  const location = {origin:"http://localhost:1020",search:"?returnTo=%2Fparts"};
  const memo = new Map<string,string>();
  vi.stubGlobal("window",{location});
  vi.stubGlobal("document",{referrer:"http://localhost:1000/"});
  vi.stubGlobal("sessionStorage",{setItem:(key:string,value:string)=>memo.set(key,value),getItem:(key:string)=>memo.get(key)});
  expect(fromPlatformLaunch()).toBe(true);
  expect(fromPlatformLaunch()).toBe(false);
  memo.clear();
  for (const search of ["?auth_error=sso_access_denied","?auth_error=sso_dependency_unavailable","?reason=logout","?code=old&state=old"]) {
    location.search = search;
    expect(fromPlatformLaunch()).toBe(false);
  }
});
