import { afterEach, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { getSessionCookieToken, createLogoutCookie, createFirebaseHostingLogoutCookie } from "@/lib/auth";
import { setJenfuPlatformSessionResponseCookie, clearFirebaseBffSessionResponseCookies } from "@/lib/auth-response-cookies";
import { localAuthCookieName, sessionCookieNames } from "@/lib/local-auth-cookie-names";

afterEach(() => vi.unstubAllEnvs());

it("keeps production and deployed cookie contracts unchanged", () => {
  for (const env of [{ NODE_ENV: "production" }, { NODE_ENV: "development", K_SERVICE: "service" },
    { NODE_ENV: "test", K_REVISION: "revision" }, { NODE_ENV: "test", PDM_PUBLIC_BASE_URL: "https://pdm.example" }] as const) {
    expect(localAuthCookieName("__session", { PDM_PUBLIC_BASE_URL: "http://localhost:12025", ...env })).toBe("__session");
  }
});

it("reads, writes and clears only its canonical origin in one shared host cookie context", () => {
  vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("K_SERVICE", undefined); vi.stubEnv("K_REVISION", undefined);
  vi.stubEnv("FUNCTION_TARGET", undefined);
  const jar = new Map<string, string>();
  const apply = (response: NextResponse) => {
    for (const cookie of response.cookies.getAll()) {
      if (cookie.maxAge === 0) jar.delete(cookie.name); else jar.set(cookie.name, cookie.value);
    }
  };
  const request = () => new Request("http://localhost/", { headers: { cookie: [...jar].map(([k,v]) => `${k}=${v}`).join("; ") } });
  const origin = (port: number) => vi.stubEnv("PDM_PUBLIC_BASE_URL", `http://localhost:${port}`);
  origin(12025); const namesA = sessionCookieNames(); const a = NextResponse.json({}); setJenfuPlatformSessionResponseCookie(a, "tokenA"); apply(a);
  origin(1020); const namesB = sessionCookieNames(); const b = NextResponse.json({}); setJenfuPlatformSessionResponseCookie(b, "tokenB"); apply(b);
  expect(namesA.session).not.toBe(namesB.session); expect(jar.size).toBe(4);
  expect(getSessionCookieToken(request())).toBe("tokenB");
  origin(12025); expect(getSessionCookieToken(request())).toBe("tokenA");
  expect(createLogoutCookie()).toMatch(new RegExp(`^${namesA.session}=`));
  expect(createFirebaseHostingLogoutCookie()).toMatch(new RegExp(`^${namesA.hosting}=`));
  const logout = NextResponse.json({}); clearFirebaseBffSessionResponseCookies(logout); apply(logout);
  expect(getSessionCookieToken(request())).toBeNull();
  // Never fall back to shared, unnamespaced cookies from another candidate.
  jar.set("__session", "sharedForeignToken"); expect(getSessionCookieToken(request())).toBeNull();
  origin(1020); expect(getSessionCookieToken(request())).toBe("tokenB");
});
