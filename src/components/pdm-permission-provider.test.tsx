// @vitest-environment jsdom
import React, { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { observeService, writesPaused } from "@/lib/pdm-service-status";
import { bomRequest } from "@/lib/independent-bom/client";
import { createPdmPermissionStore, pdmPermissionFetch, invalidatePdmPermissions } from "@/lib/pdm-permission-client";
import { NUMBERING_ACTION_PERMISSION_CODES, NUMBERING_PAGE_PERMISSION_CODES } from "@/lib/numbering-permission-codes";
import { clearCurrentPdmUser, fetchCurrentPdmUser } from "@/lib/pdm-current-user-client";
import { PdmPermissionProvider, usePdmPermissions } from "./pdm-permission-provider";

const navigation = vi.hoisted(() => ({ pathname: "/parts" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));

export const projection = (allow = true) => ({
  contractVersion: "ai-pdm.frontend-permission-projection.v1", applicationId: "ai-pdm",
  generatedAt: "2026-10-28T00:00:00.000Z",
  pages: Object.fromEntries(NUMBERING_PAGE_PERMISSION_CODES.map(code => [code, allow])),
  actions: Object.fromEntries(NUMBERING_ACTION_PERMISSION_CODES.map(code => [code, allow]))
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  navigation.pathname = "/parts";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); clearCurrentPdmUser(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function Consumer({ label = "create" }: { label?: string }) {
  const { state, allowsAction, retry } = usePdmPermissions();
  return <button onClick={retry} data-state={state.kind} disabled={!allowsAction("numbering.create")}>{label}</button>;
}
async function render(label = "create") {
  await act(async () => root.render(<StrictMode><PdmPermissionProvider><Consumer label={label} /><Consumer /></PdmPermissionProvider></StrictMode>));
}
describe("combined session projection", () => {
  const shell = (allow: boolean) => json({ shell: { permissions: projection(allow), loginMarker: (allow ? "a" : "b").repeat(64) } });
  async function renderShell() {
    await act(async () => root.render(<StrictMode><PdmPermissionProvider combineSession><Consumer /></PdmPermissionProvider></StrictMode>));
  }
  function sibling() {
    const postMessage = vi.fn();
    let bus: { onmessage?: (event: {data: unknown}) => void };
    vi.stubGlobal("BroadcastChannel", class {
      constructor() { bus = this; }
      onmessage?: (event: {data: unknown}) => void;
      postMessage = postMessage;
      close() {}
    });
    return { postMessage, send: (data: unknown) => act(async () => { bus.onmessage?.({data}); }) };
  }
  const signedOut = { type: "signed-out", marker: "a".repeat(64) };
  it("locks a suspended tab on matching logout, ignores new grants until explicit login", async () => {
    const peer = sibling();
    const fetcher = vi.fn(async () => shell(true));
    vi.stubGlobal("fetch", fetcher);
    await renderShell();
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    await peer.send(signedOut);
    expect(container.textContent).toContain("登入已失效");
    await act(async () => {
      invalidatePdmPermissions("forbidden");
      invalidatePdmPermissions("verify");
      window.dispatchEvent(new Event("online"));
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(peer.postMessage).toHaveBeenCalledTimes(1);
  });
  it.each(["logout","unauthenticated","native"] as const)("propagates %s only for the affected login",async reason => {
    const peer = sibling();
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(shell(true)).mockResolvedValueOnce(json({code:"auth_session_invalid"},401)));
    await renderShell();
    await act(async () => invalidatePdmPermissions(reason === "native" ? "verify" : reason));
    expect(peer.postMessage.mock.calls).toEqual([["a".repeat(64)],[signedOut]]);
    expect(container.textContent).toContain("登入已失效");
  });
  it("rechecks a late login hint without erasing the new account editor",async () => {
    const peer = sibling();
    vi.stubGlobal("fetch",vi.fn(async () => shell(false)));
    await renderShell();
    const editor = container.querySelector("button")!;
    await peer.send(signedOut);
    await peer.send("a".repeat(64));
    await peer.send("logout");
    expect(container.querySelector("button")).toBe(editor);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(peer.postMessage).toHaveBeenCalledTimes(1);
  });
  it.each([200,401,403,503,"offline"])("ignores late %s from A after peer B signs in during verification",async status => {
    const peer = sibling();
    let finish!: (response:Response) => void, reject!: (error:Error) => void;
    const fetcher = vi.fn().mockResolvedValueOnce(shell(true))
      .mockImplementationOnce(() => new Promise<Response>((resolve,fail) => {finish=resolve;reject=fail;}))
      .mockImplementation(async () => shell(false));
    vi.stubGlobal("fetch",fetcher);
    await renderShell();
    const editor = container.querySelector("button")!;
    await act(async () => invalidatePdmPermissions("verify"));
    await peer.send("b".repeat(64));
    expect(editor.isConnected).toBe(false);
    const second = container.querySelector("button")!;
    expect(second.disabled).toBe(true);
    await act(async () => {
      if (status === "offline") reject(new Error("offline"));
      else finish(status === 200 ? shell(true) : json({code:"auth_session_invalid"},Number(status)));
    });
    expect(container.querySelector("button")).toBe(second);
    expect(peer.postMessage.mock.calls).toEqual([["a".repeat(64)],["b".repeat(64)]]);
  });
  it("rechecks native identity on a proxy 401 during a preview 403 permission refresh",async () => {
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(shell(true))
      .mockResolvedValueOnce(new Response("proxy",{status:401})).mockResolvedValueOnce(shell(true)));
    await renderShell();
    const editor = container.querySelector("button")!;
    await act(async () => invalidatePdmPermissions("forbidden"));
    expect(container.querySelector("button")).toBe(editor);
    expect(editor.disabled).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("requires current identity, business projection and unexpired readiness before reopening writes", async () => {
    vi.useFakeTimers();
    let mode = "maintenance", identity = true, business = false, lifetime = 60000;
    const fetcher = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === "/api/auth/me") return identity ? shell(true) : new Response("<html/>",{status:503});
      if (path === "/api/numbering/permissions") {
        if (lifetime === 1) vi.setSystemTime(Date.now()+5);
        return business ? Response.json(projection()) : new Response(null,{status:429});
      }
      if (path === "/api/service-status") return Response.json({version:1,eventId:"id",state:mode,
        scope:mode === "degraded" ? "writes" : "all",code:"SERVICE_MAINTENANCE",
        updatedAt:new Date(),expiresAt:new Date(Date.now()+lifetime)}, {status:mode==="maintenance"?503:200});
      return Response.json({data:"read"});
    });
    vi.stubGlobal("fetch",fetcher);
    await renderShell();
    const draft = container.querySelector("button");
    let stop!: () => void;
    const check = () => act(async () => { window.dispatchEvent(new Event("pdm-service-check")); });
    try {
      await act(async () => {stop = observeService(()=>{});});
      expect(writesPaused()).toBe(true);
      const heartbeat = await pdmPermissionFetch("/api/pdm/edit-sessions/bom/id",{method:"PATCH"},{businessMutation:false});
      expect(heartbeat.status).toBe(503);
      mode = "degraded";
      await check();
      expect(await bomRequest("/api/pdm/boms/example")).toBe("read");
      expect(writesPaused()).toBe(true);
      mode = "ready";
      await check();
      expect(writesPaused()).toBe(true);
      business = true; identity = false;
      await check();
      expect(writesPaused()).toBe(true);
      expect((await pdmPermissionFetch("/api/numbering/parts",{method:"POST"})).status).toBe(503);
      identity = true; lifetime = 1;
      await check();
      expect(writesPaused()).toBe(true);
      lifetime = 60000;
      await check();
      expect(writesPaused()).toBe(false);
      expect(container.querySelector("button")).toBe(draft);
      expect(fetcher.mock.calls.some(([,options]) => options?.method === "POST")).toBe(false);
    } finally {
      mode = "ready"; business = identity = true; lifetime = 60000;
      if (writesPaused()) await check();
      stop();
    }
  });
  it.each([new TypeError("offline"), new DOMException("timeout","TimeoutError")])("retains the editor through BOM transport failure %s", async failure => {
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(shell(true)).mockRejectedValueOnce(failure));
    await renderShell();
    const draft = container.querySelector("button");
    await expect(bomRequest("/api/pdm/boms/example")).rejects.toMatchObject({status:failure.name==="TimeoutError"?408:503});
    expect(container.querySelector("button")).toBe(draft);
    expect(writesPaused()).toBe(false);
  });
  it.each([429,503,200])("handles non-JSON BOM HTTP %s without a parser error or logout",async status => {
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(shell(true)).mockResolvedValueOnce(
      new Response("<html>busy</html>",{status,headers:{"content-type":"text/html"}})));
    await renderShell();
    const draft = container.querySelector("button");
    await expect(bomRequest("/api/pdm/boms/example")).rejects.toMatchObject({code:"BOM_REQUEST_FAILED",status});
    expect(container.querySelector("button")).toBe(draft);
    expect(writesPaused()).toBe(false);
  });
  it.each(["identity","business"] as const)("classifies old and new maintenance on %s without losing the editor", async source => {
    let next: Response | undefined;
    const server = vi.fn(async (path: string) => {
      if (path === "/api/service-status") return Response.json({version:1,eventId:"id",state:"ready",
        scope:"all",updatedAt:new Date(),expiresAt:new Date(Date.now()+60000)});
      if (path === "/api/numbering/permissions") return Response.json(projection());
      if (next) { const response = next; next = undefined; return response; }
      return shell(true);
    });
    vi.stubGlobal("fetch",server);
    await renderShell();
    const original = container.querySelector("button")!;
    const show = vi.fn();
    const stop = observeService(show);
    try {
      await act(async () => {});
      for (const response of [
        new Response("AI-PDM 維護中，請稍後再試。",{status:503}),
        Response.json({code:"SERVICE_MAINTENANCE"},{status:503}),
      ]) {
        next = response;
        await act(async () => {
          if (source === "identity") invalidatePdmPermissions("verify");
          else await pdmPermissionFetch("/api/numbering/parts");
        });
        expect(writesPaused()).toBe(true);
        expect(show.mock.calls.at(-1)?.[0]).toContain("系統更新中");
        expect(original.isConnected).toBe(true);
        await act(async () => { window.dispatchEvent(new Event("pdm-service-check")); });
        expect(writesPaused()).toBe(false);
        expect(container.querySelector("button")).toBe(original);
      }
    } finally { stop(); }
  });
  it.each(["html","offline","timeout","429","503"])("restores an edited shell after a transient identity %s without signing out", async kind => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValueOnce(shell(true)).mockImplementationOnce(async () => {
      if (kind === "offline") throw new TypeError("offline");
      if (kind === "timeout") throw new DOMException("timeout","TimeoutError");
      return new Response("<html/>",{status:kind === "html" ? 200 : Number(kind),headers:{"content-type":"text/html"}});
    }).mockResolvedValueOnce(shell(true));
    vi.stubGlobal("fetch",fetcher);
    await renderShell();
    const original = container.querySelector("button")!;
    await act(async () => { invalidatePdmPermissions("verify"); });
    expect(original.closest("[hidden]")).toBeTruthy();
    expect(container.textContent).not.toContain("登入已失效");
    expect(writesPaused()).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(container.querySelector("button")).toBe(original);
    expect(original.closest("[hidden]")).toBeNull();
  });
  it.each([200,401])("rechecks after reconnect before accepting an old %s", async status => {
    let finish!: (r: Response) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(shell(false));
    vi.stubGlobal("fetch", fetcher);
    await renderShell();
    await act(async () => {
      window.dispatchEvent(new Event("offline"));
      window.dispatchEvent(new Event("online"));
    });
    await act(async () => finish(status === 401 ? json({code:"auth_session_invalid"},401) : shell(true)));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(container.querySelector("button[data-state=ready]")?.hasAttribute("disabled")).toBe(true);
    expect(container.textContent).not.toContain("登入已失效");
  });
  it.each(["original","other","other-then-blur","changed-url","removed","disabled","logout","expired","changed-account","revoked","legacy"] as const)(
    "restores only the same verified editor on cache return (%s)", async scenario => {
      let finish!: (response:Response) => void;
      vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(shell(true))
        .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
        .mockImplementation(async () => scenario === "legacy" ? json(projection()) : shell(false)));
      const show = (present=true) => act(async () => root.render(<>
        <button id="other">Other</button>
        <PdmPermissionProvider combineSession>{present && <input defaultValue="draft"/>}</PdmPermissionProvider>
      </>));
      await show();
      const editor = container.querySelector("input")!;
      const other = container.querySelector<HTMLButtonElement>("#other")!;
      const href = location.href;
      try {
        editor.focus();
        editor.setSelectionRange(1,3);
        await act(async () => {
          window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}));
          editor.blur(); // jsdom does not blur descendants when React hides the shell.
          window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));
        });
        expect(document.activeElement).toBe(document.body);
        if (scenario === "other" || scenario === "other-then-blur") other.focus();
        if (scenario === "other-then-blur") other.blur();
        if (scenario === "changed-url") history.replaceState(null,"","?record=other");
        if (scenario === "removed") await show(false);
        if (scenario === "disabled") editor.disabled = true;
        if (scenario === "logout") await act(async () => invalidatePdmPermissions("logout"));
        await act(async () => finish(
          scenario === "expired" ? json({code:"auth_session_invalid"},401) :
          scenario === "legacy" ? json({user:{id:"other"}}) :
          scenario === "revoked" ? json({shell:{permissions:projection(false),loginMarker:"a".repeat(64)}}) :
          shell(scenario !== "changed-account")));
        expect(document.activeElement).toBe(scenario === "original" ? editor : scenario === "other" ? other : document.body);
        if (scenario === "original") expect([editor.selectionStart,editor.selectionEnd]).toEqual([1,3]);
      } finally { history.replaceState(null,"",href); }
    });
  it("keeps the same draft on BFCache restore and discards it for a different login", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(shell(true)).mockResolvedValueOnce(shell(true))
      .mockImplementation(() => Promise.resolve(shell(false)));
    vi.stubGlobal("fetch", fetcher);
    await renderShell();
    const draft = container.querySelector("button")!;
    expect(draft.disabled).toBe(false);
    await act(async () => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(container.querySelector("button")).toBe(draft);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(draft.isConnected).toBe(false);
    expect(container.querySelector("button")?.disabled).toBe(true);
  });
  it("does not let a queued reconnect override explicit logout", async () => {
    const fetcher = vi.fn().mockImplementation(() => Promise.resolve(shell(true)));
    vi.stubGlobal("fetch", fetcher);
    await renderShell();
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      invalidatePdmPermissions("logout");
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(container.querySelector("button")).toBeNull();
  });
  it("masks an existing editor on lost PDM admission and reopens it on same-login proof without command replay", async () => {
    vi.useFakeTimers();
    const unavailable = () => Response.json({code:"principal_dependency_unavailable"},{status:503});
    const fetcher = vi.fn().mockResolvedValueOnce(shell(true)).mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(shell(true));
    vi.stubGlobal("fetch",fetcher);
    await renderShell();
    const editor = container.querySelector("button")!;
    await act(async () => { await pdmPermissionFetch("/api/numbering/duplicate-check",{method:"POST"}); });
    expect(editor.closest("[hidden]")).toBeTruthy();
    expect(container.textContent).not.toContain("登入已失效");
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(editor.closest("[hidden]")).toBeNull();
    expect(container.querySelector("button")).toBe(editor);
    expect(fetcher.mock.calls.map(([path])=>path)).toEqual([
      "/api/auth/me","/api/numbering/duplicate-check","/api/auth/me","/api/auth/me"
    ]);
  });
  it("retains the latest safe work location for explicit sign-in after a session denial", async () => {
    window.history.replaceState({},"","/parts?tab=old");
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(shell(true)));
    await renderShell();
    window.history.replaceState({},"","/parts?q=A%26B#editing");
    await act(async () => {invalidatePdmPermissions("unauthenticated");});
    expect(container.querySelector("button")).toBeNull();
    const link=container.querySelector('a[href^="/login"]')!;
    expect(new URL(link.getAttribute("href")!,window.location.origin).searchParams.get("returnTo")).toBe("/parts?q=A%26B#editing");
  });
  it("coalesces business 401s, masks the original component, and restores it only on native identity proof", async () => {
    let finish!: (value: Response) => void;
    const fetcher = vi.fn(async (url: string) => url === "/api/auth/me" ? new Promise<Response>(resolve => { finish = resolve; }) : json({}, 401))
      .mockResolvedValueOnce(shell(true));
    vi.stubGlobal("fetch", fetcher);
    await renderShell();
    const original = container.querySelector("button");
    await act(async () => { await Promise.all([pdmPermissionFetch("/one"), pdmPermissionFetch("/two")]); });
    expect(fetcher.mock.calls.filter(([url]) => url === "/api/auth/me")).toHaveLength(2);
    expect(original?.closest("[hidden]")).toBeTruthy();
    await act(async () => finish(shell(true)));
    expect(container.querySelector("button")).toBe(original);
    expect(original?.closest("[hidden]")).toBeNull();
  });
  it("removes protected content when native verification confirms the invalid session", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(shell(true))
      .mockResolvedValueOnce(json({code:"auth_session_invalid"},401))
      .mockResolvedValueOnce(json({code:"auth_session_invalid"},401));
    vi.stubGlobal("fetch", fetcher);
    await renderShell();
    await act(async () => { await pdmPermissionFetch("/assembly"); });
    expect(fetcher.mock.calls.map(([url])=>url)).toEqual(["/api/auth/me","/assembly","/api/auth/me"]);
    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).toContain("登入已失效");
  });
  it("shares the account response, refreshes on denial and clears protected children on logout", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(shell(true)).mockResolvedValueOnce(json(projection(false)))
      .mockResolvedValueOnce(shell(false));
    vi.stubGlobal("fetch", fetcher);
    const identity = fetchCurrentPdmUser();
    await renderShell();
    expect((await identity).ok).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(container.querySelector("button")?.disabled).toBe(false);
    await act(async () => invalidatePdmPermissions("forbidden"));
    expect(container.querySelector("button")?.disabled).toBe(true);
    await act(async () => invalidatePdmPermissions("account-changed"));
    expect(container.querySelector("button")?.disabled).toBe(true);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/auth/me", "/api/numbering/permissions", "/api/auth/me"]);
    await act(async () => invalidatePdmPermissions("logout"));
    expect(container.querySelector("button")).toBeNull();
  });
  it("keeps the session on a temporary outage and waits for identity before mounting protected reads", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(shell(true));
    vi.stubGlobal("fetch", fetcher);
    await renderShell();
    expect(container.querySelector("button[data-state]")).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("重試");
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(container.querySelector("button[data-state]")?.hasAttribute("disabled")).toBe(false);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/auth/me", "/api/auth/me"]);
  });
  it("ignores an old login resolving after an account switch and supports older servers", async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(json({user:{}})).mockResolvedValueOnce(json(projection(false)));
    vi.stubGlobal("fetch", fetcher);
    await renderShell();
    await act(async () => invalidatePdmPermissions("account-changed"));
    await act(async () => finish(shell(true)));
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    expect(container.querySelector("button")?.disabled).toBe(true);
    expect(fetcher.mock.calls[2][0]).toBe("/api/numbering/permissions");
  });
});

describe("local soft waiting UI", () => {
  it("disposes the old policy store when a local hot update switches waiting policy", async () => {
    vi.useFakeTimers();
    let finishOld!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
      .mockImplementation(async () => json(projection(false)));
    vi.stubGlobal("fetch", fetcher);
    await act(async () => root.render(<PdmPermissionProvider><Consumer /></PdmPermissionProvider>));
    await act(async () => root.render(<PdmPermissionProvider localReadWait><Consumer /></PdmPermissionProvider>));
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => { finishOld(json(projection())); await vi.advanceTimersByTimeAsync(600000); });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(container.querySelector("button[data-state]")?.hasAttribute("disabled")).toBe(true);
  });
  it("shows a cancellable waiting notice without enabling actions or retrying the slow read", async () => {
    vi.useFakeTimers();
    let finish!: (response: Response) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
      .mockResolvedValue(json(projection()));
    vi.stubGlobal("fetch", fetcher);
    await act(async () => root.render(<StrictMode><PdmPermissionProvider localReadWait><Consumer /><Consumer /></PdmPermissionProvider></StrictMode>));
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(container.querySelector('[role="status"]')?.textContent).toContain("載入較久，仍在處理");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelectorAll("button[data-state]:disabled")).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const cancel = [...container.querySelectorAll("button")].find(button => button.textContent === "取消載入")!;
    await act(async () => cancel.click());
    await act(async () => finish(json(projection())));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("已取消載入");
    expect(container.querySelectorAll("button[data-state]:disabled")).toHaveLength(2);
    const reload = [...container.querySelectorAll("button")].find(button => button.textContent === "重新載入")!;
    await act(async () => reload.click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelectorAll("button[data-state]:enabled")).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("app-shell permission ownership", () => {
  it("returns an unauthenticated deep page to the exact original query and fragment", async () => {
    navigation.pathname = "/numbering/drawings";
    window.history.replaceState({}, "", "/numbering/drawings?dev015=return-check#selected");
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 401)));
    await render();
    const link=container.querySelector('a[href^="/login"]');
    expect(link?.textContent).toBe("返回登入");
    expect(new URL(link!.getAttribute("href")!,window.location.origin).searchParams.get("returnTo")).toBe("/numbering/drawings?dev015=return-check#selected");
  });
  it("clears display data on writes (even unknown outcomes) and logout without reusing a previous account", async () => {
    let cache!: ReturnType<typeof usePdmPermissions>["workbenchCache"];
    function Capture() {
      const value = usePdmPermissions().workbenchCache;
      React.useEffect(() => { cache = value; }, [value]);
      return null;
    }
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) !== "/api/numbering/permissions") throw new Error("connection lost");
      return json(projection());
    });
    vi.stubGlobal("fetch", fetcher);
    await act(async () => root.render(<PdmPermissionProvider><Capture /></PdmPermissionProvider>));
    const data = { groups: [], nextCursor: null, previousCursor: null, totalGroups: 0, totalRows: 0 };
    cache.writeList("/api/parts/workbench", data, cache.generation());
    await act(async () => {
      await expect(pdmPermissionFetch("/api/pdm/work", { method: "POST" })).rejects.toThrow("connection lost");
    });
    expect(cache.readList("/api/parts/workbench")).toBeNull();
    expect(fetcher.mock.calls.filter(([url]) => url === "/api/numbering/permissions")).toHaveLength(1);
    let finishWrite!: (response: Response) => void;
    fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { finishWrite = resolve; }));
    await act(async () => {
      const write = pdmPermissionFetch("/api/pdm/work", { method: "POST" });
      cache.writeList("/api/parts/workbench", data, cache.generation());
      finishWrite(json({}));
      await write;
    });
    expect(cache.readList("/api/parts/workbench")).toBeNull();
    cache.writeList("/api/parts/workbench", data, cache.generation());
    await act(async () => invalidatePdmPermissions("logout"));
    expect(cache.readList("/api/parts/workbench")).toBeNull();
  });
  it("deduplicates StrictMode and concurrent consumers; three route changes reuse the projection", async () => {
    const fetcher = vi.fn(async () => json(projection())); vi.stubGlobal("fetch", fetcher);
    await render();
    for (const pathname of ["/numbering/drawings", "/numbering/approvals", "/parts"]) { navigation.pathname = pathname; await render(pathname); }
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("button:disabled")).toHaveLength(0);
  });
  it("distinguishes denied, unauthenticated and unavailable; an explicit refresh cancels scheduled recovery", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(projection(false)));
    vi.stubGlobal("fetch", fetcher);
    await render();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("無法確認");
    await act(async () => invalidatePdmPermissions("permissions-changed"));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector("button")?.dataset.state).toBe("ready");
    expect(container.querySelector("button")?.disabled).toBe(true);
    await act(async () => invalidatePdmPermissions("unauthenticated"));
    expect(container.querySelector("button")?.dataset.state).toBe("unauthenticated");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("restores all consumers after a transient outage without a click or enabling actions early", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(projection()));
    vi.stubGlobal("fetch", fetcher);
    await render();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.querySelectorAll("button[data-state]:disabled")).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelectorAll("button[data-state]:enabled")).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("clears A before public auth page, ignores A's late response and loads B once", async () => {
    let resolveA!: (r: Response) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { resolveA = resolve; }))
      .mockResolvedValueOnce(json(projection(false)));
    vi.stubGlobal("fetch", fetcher);
    await render();
    navigation.pathname = "/login"; await render();
    navigation.pathname = "/parts"; await render();
    await act(async () => resolveA(json(projection(true))));
    expect(container.querySelector("button")?.disabled).toBe(true);
    expect(container.querySelector("button")?.dataset.state).toBe("ready");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("a rejected mutation refreshes the projection once without replaying the command", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => String(input) === "/api/numbering/permissions"
      ? json(projection()) : json({ code: "permission_not_granted" }, 403));
    vi.stubGlobal("fetch", fetcher); await render();
    await act(async () => { const response = await pdmPermissionFetch("/api/pdm/test", { method: "POST", body: "{}" }); expect(response.status).toBe(403); });
    expect(fetcher.mock.calls.filter(([url]) => url === "/api/pdm/test")).toHaveLength(1);
    expect(fetcher.mock.calls.filter(([url]) => url === "/api/numbering/permissions")).toHaveLength(2);
  });
});
describe("store failure and lifecycle boundaries", () => {
  it("recovers automatically from a transient failure, then stops on a verified denied projection", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(projection(false)));
    const store = createPdmPermissionStore(fetcher);
    try {
      await store.ensure();
      expect(store.getSnapshot().kind).toBe("unavailable");
      await store.ensure(); // navigation must not restart the retry budget
      await vi.advanceTimersByTimeAsync(999);
      expect(fetcher).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(store.getSnapshot()).toMatchObject({ kind: "ready", projection: { actions: { "numbering.create": false } } });
      await vi.advanceTimersByTimeAsync(60000);
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(fetcher.mock.calls.every(([url]) => url === "/api/numbering/permissions")).toBe(true);
    } finally { store.dispose(); }
  });
  it.each(["network", 408, 429, 503] as const)("bounds automatic recovery for %s to two retries at 1s and 3s", async failure => {
    vi.useFakeTimers();
    const fetcher = vi.fn(() => failure === "network" ? Promise.reject(new TypeError("offline")) : Promise.resolve(json({}, failure)));
    const store = createPdmPermissionStore(fetcher);
    try {
      await store.ensure();
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetcher).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(2999);
      expect(fetcher).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetcher).toHaveBeenCalledTimes(3);
      await store.ensure();
      await vi.advanceTimersByTimeAsync(60000);
      expect(fetcher).toHaveBeenCalledTimes(3);
      expect(store.getSnapshot().kind).toBe("unavailable");
    } finally { store.dispose(); }
  });
  it.each([401, 403, 400, "contract", "json"] as const)("does not automatically retry %s", async failure => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => failure === "json" ? new Response("invalid json") : json({}, failure === "contract" ? 200 : failure));
    const store = createPdmPermissionStore(fetcher);
    try {
      await store.ensure();
      await vi.advanceTimersByTimeAsync(60000);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(store.getSnapshot().kind).toBe(failure === 401 ? "unauthenticated" : "unavailable");
    } finally { store.dispose(); }
  });
  it.each(["logout", "unauthenticated", "dispose", "account-changed"] as const)("cancels pending recovery on %s", async reason => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValue(json(projection(false)));
    const store = createPdmPermissionStore(fetcher);
    try {
      await store.ensure();
      if (reason === "dispose") store.dispose(); else store.invalidate(reason);
      await vi.advanceTimersByTimeAsync(60000);
      expect(fetcher).toHaveBeenCalledTimes(reason === "account-changed" ? 2 : 1);
      expect(store.getSnapshot().kind).toBe(reason === "account-changed" ? "ready" : "unauthenticated");
    } finally { store.dispose(); }
  });
  it("a manual retry replaces the pending timer without duplicate requests", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValue(json(projection()));
    const store = createPdmPermissionStore(fetcher);
    try {
      await store.ensure(); await store.retry();
      await vi.advanceTimersByTimeAsync(60000);
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(store.getSnapshot().kind).toBe("ready");
    } finally { store.dispose(); }
  });
  it("recovers after a timeout and ignores the original late successful grant", async () => {
    vi.useFakeTimers();
    let finish!: (response: Response) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(json(projection(false)));
    const store = createPdmPermissionStore(fetcher, 50);
    try {
      const original = store.ensure();
      await vi.advanceTimersByTimeAsync(1050);
      expect(store.getSnapshot()).toMatchObject({ kind: "ready", projection: { actions: { "numbering.create": false } } });
      finish(json(projection(true))); await original;
      expect(store.getSnapshot()).toMatchObject({ kind: "ready", projection: { actions: { "numbering.create": false } } });
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally { store.dispose(); }
  });
  it("stops after three timed-out reads even when the dependency ignores cancellation", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(() => new Promise<Response>(() => {}));
    const store = createPdmPermissionStore(fetcher, 50);
    try {
      void store.ensure();
      await vi.advanceTimersByTimeAsync(60000);
      expect(fetcher).toHaveBeenCalledTimes(3);
      expect(store.getSnapshot()).toMatchObject({ kind: "unavailable", code: "permission_timeout" });
    } finally { store.dispose(); }
  });
  it("a first 403 replaces an older in-flight projection; concurrent 403s share the replacement", async () => {
    let finishOld!: (response: Response) => void;
    let finishRefresh!: (response: Response) => void;
    const fetcher = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>(resolve => { finishOld = resolve; }))
      .mockImplementationOnce(() => new Promise<Response>(resolve => { finishRefresh = resolve; }));
    const store = createPdmPermissionStore(fetcher);
    try {
      const oldFlight = store.ensure();
      store.invalidate("forbidden");
      store.invalidate("forbidden");
      expect(fetcher).toHaveBeenCalledTimes(2);
      finishRefresh(json(projection(false)));
      await store.ensure();
      finishOld(json(projection(true)));
      await oldFlight;
      expect(store.getSnapshot()).toMatchObject({ kind: "ready", projection: { actions: { "numbering.create": false } } });
    } finally { store.dispose(); }
  });
  it.each([401, 403, 503])("classifies permission endpoint HTTP %i without manufacturing a denied projection", async status => {
    const store = createPdmPermissionStore(vi.fn(async () => json({}, status)));
    await store.ensure(); expect(store.getSnapshot().kind).toBe(status === 401 ? "unauthenticated" : "unavailable"); store.dispose();
  });
  it("rejects incomplete or wrong-app contracts", async () => {
    const store = createPdmPermissionStore(vi.fn(async () => json({ ...projection(), applicationId: "orgmaster" })));
    await store.ensure(); expect(store.getSnapshot()).toMatchObject({ kind: "unavailable", code: "permission_contract_mismatch" }); store.dispose();
  });
  it("times out even when the dependency ignores AbortSignal", async () => {
    vi.useFakeTimers();
    const store = createPdmPermissionStore(vi.fn(() => new Promise<Response>(() => {})), 50);
    void store.ensure(); await vi.advanceTimersByTimeAsync(50);
    expect(store.getSnapshot()).toMatchObject({ kind: "unavailable", code: "permission_timeout" }); store.dispose();
  });
  it("disposed requests cannot restore a stale grant", async () => {
    let finish!: (r: Response) => void;
    const store = createPdmPermissionStore(vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
    const pending = store.ensure(); store.dispose(); finish(json(projection())); await pending;
    expect(store.getSnapshot().kind).toBe("unauthenticated");
  });
});
