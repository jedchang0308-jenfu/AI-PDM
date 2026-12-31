import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const hooks = vi.hoisted(() => ({ values: [] as unknown[], effects: [] as Array<() => void>, index: 0 }));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.values)) hooks.values[index] = initial;
    return [hooks.values[index], (value: unknown) => { hooks.values[index] = value; }];
  },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void) => { hooks.effects.push(effect); }
}));
import { WindowsServiceSettings } from "@/components/windows-service-settings";
const replace = vi.fn();
const search = `?pair=1&port=53125&state=${"A".repeat(43)}`;
beforeEach(() => {
  vi.stubGlobal("window", { location: { search, replace } });
});
afterEach(() => {
  vi.unstubAllGlobals(); vi.clearAllMocks(); hooks.values.length = 0; hooks.effects.length = 0; hooks.index = 0;
});
async function load(status: number, body: unknown = {}) {
  const fetch = vi.fn().mockResolvedValue(Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  WindowsServiceSettings();
  for (const effect of hooks.effects) effect();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  return fetch;
}
describe("Windows installer browser self-link login handoff; captured hooks, not browser SSO proof", () => {
  it("offers one explicit company SSO action on 401 and preserves only valid loopback pairing", async () => {
    await load(401, { error: "auth_session_invalid" });
    await vi.waitFor(() => expect(hooks.values).toContain("signin"));
    expect(replace).not.toHaveBeenCalled();
    hooks.index = 0;
    const html = renderToStaticMarkup(WindowsServiceSettings());
    const href = /href="(\/api\/auth\/jenfu-sso\/start[^"]+)"/u.exec(html)![1];
    const target = new URL(href, "https://pdm.example");
    expect(target.pathname).toBe("/api/auth/jenfu-sso/start");
    expect(target.searchParams.get("returnTo")).toBe(`/settings/windows-service${search}`);
    expect([...target.searchParams.keys()]).toEqual(["returnTo"]);
  });
  it("uses an already authenticated active user's session without another login", async () => {
    await load(200, { devices: [], canManageAll: false });
    await vi.waitFor(() => expect(hooks.values).toContain("ready"));
    expect(replace).not.toHaveBeenCalled();
  });
  it("shows account denial on 403 without looping through Google login", async () => {
    await load(403, { error: "principal_account_inactive" });
    await vi.waitFor(() => expect(hooks.values).toContain("forbidden"));
    expect(replace).not.toHaveBeenCalled();
  });
  it("keeps dependency failures distinct from missing authentication", async () => {
    await load(503, { error: "WINDOWS_SERVICE_DEPENDENCY_UNAVAILABLE" });
    await vi.waitFor(() => expect(hooks.values).toContain("error"));
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("connected computer administration", () => {
  const device = { id: "test-device", name: "NB-RD-JED", status: "active", connection: "online",
    serviceVersion: "test", capabilities: [], lastSeenAt: null, rowVersion: 1, ownedByCurrentUser: true };
  it.each([
    { manager: true, status: "active", shared: false, promote: true, check: false },
    { manager: false, status: "active", shared: false, promote: false, check: false },
    { manager: true, status: "revoked", shared: false, promote: false, check: false },
    { manager: true, status: "active", shared: true, promote: false, check: true },
  ])("shows actions for $manager / $status / shared=$shared", async ({ manager, status, shared, promote, check }) => {
    vi.stubGlobal("window", { location: { search: "", replace } });
    await load(200, { devices: [{ ...device, status, isCompanyParser: shared }], canManageAll: manager });
    await vi.waitFor(() => expect(hooks.values).toContain("ready"));
    hooks.index = 0;
    const html = renderToStaticMarkup(WindowsServiceSettings());
    expect(html.includes(">設為公司共用電腦</button>")).toBe(promote);
    expect(html.includes(">檢查處理功能</button>")).toBe(check);
    expect(html).not.toContain(">啟用共用處理</button>");
  });
});

it.each([true, false])("shows installation according to shared dispatch %s", async sharedEnabled => {
  vi.stubGlobal("window", { location: { search: "", replace } });
  await load(200, { devices: [], canManageAll: false, sharedEnabled });
  await vi.waitFor(() => expect(hooks.values).toContain("ready"));
  hooks.index = 0;
  const html = renderToStaticMarkup(WindowsServiceSettings());
  expect(html.includes("無須另外安裝")).toBe(sharedEnabled);
  expect(html.includes("<details open")).toBe(!sharedEnabled);
  expect(html).toContain("下載圖檔處理器");
  expect(html).not.toContain("檢查處理功能");
});
