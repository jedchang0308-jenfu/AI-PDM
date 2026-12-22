import { describe, expect, it } from "vitest";
import { getJenfuSsoHandoffConfig, getJenfuSsoHandoffEntryState } from "@/lib/auth-config";
import { resolveJenfuAssurance } from "@/lib/jenfu-platform-identity-contract";
import { resolveJenfuTargetSessionExpiry, safeJenfuSsoReturnTo } from "@/lib/jenfu-sso-handoff";

describe("DEV-013 target handoff guards", () => {
  it.each([[1000, 1020], [12000, 12020]])("binds local broker %i to AI-PDM %i without capabilities in the SSO config", (brokerPort, appPort) => {
    const broker = `http://localhost:${brokerPort}`, base = `http://localhost:${appPort}`;
    expect(getJenfuSsoHandoffConfig({ NODE_ENV: "test", PDM_AUTH_MODE: "firebase_bff",
      PDM_JENFU_PLATFORM_AUTH_MODE: "on", PDM_JENFU_SSO_HANDOFF_MODE: "on",
      PDM_JENFU_SSO_BROKER_ORIGIN: broker, PDM_PUBLIC_BASE_URL: base })).toEqual({
      broker, base, issuer: `${broker}/api/sso`, callback: `${base}/api/auth/jenfu-sso/callback`
    });
  });
  it("keeps return paths local and prevents auth-loop paths", () => {
    expect(safeJenfuSsoReturnTo("/drawings?tab=recent")).toBe("/drawings?tab=recent");
    expect(safeJenfuSsoReturnTo("//evil.example")).toBe("/");
    expect(safeJenfuSsoReturnTo("/login")).toBe("/");
    expect(safeJenfuSsoReturnTo("/api/auth/jenfu-sso/start")).toBe("/");
    expect(safeJenfuSsoReturnTo("/%2F%2Fevil.example")).toBe("/");
  });

  it.each(["/p/../login", "/parts/%2E%2E/api/auth/jenfu-sso/start", "/%252Fforeign.test",
    "/parts?code=old&state=old", "/parts#access_token=old", "/settings/windows-service?pair=1&port=1&state=old"])(
    "rejects recursive or callback-bearing return path %s", path => expect(safeJenfuSsoReturnTo(path)).toBe("/"));
  it("preserves encoded business query values and the distinct validated installer pairing", () => {
    for (const path of ["/parts?q=A%26B%23C#selected", "/settings/windows-service?pair=1&port=53125&state="+"A".repeat(43)]) {
      expect(safeJenfuSsoReturnTo(path)).toBe(path);
    }
  });
  it("rebuilds the existing assurance policy from verified facts", () => {
    const trusted = resolveJenfuAssurance({ email: "owner@jenfu.com.tw", signInProvider: "google.com", secondFactor: "totp", requirePrivilegedAssurance: true, workspaceMfaTrustPolicy: { enabled: true, allowAal1PrivilegedPilot: false, domains: ["jenfu.com.tw"] } });
    expect(trusted).toEqual({ assuranceLevel: "aal2", secondFactor: "totp" });
    expect(() => resolveJenfuAssurance({ email: "owner@jenfu.com.tw", signInProvider: "password", secondFactor: null, requirePrivilegedAssurance: true, workspaceMfaTrustPolicy: { enabled: false, allowAal1PrivilegedPilot: false, domains: ["jenfu.com.tw"] } })).toThrowError("auth_token_invalid");
  });

  it("caps the target session by the app and source session, not the short-lived handoff assertion", () => {
    const now = Math.floor(Date.parse("2026-09-21T00:00:00.000Z") / 1000);

    expect(resolveJenfuTargetSessionExpiry(now, "2026-09-21T17:00:00.000Z")).toBe(now + 16 * 60 * 60);
    expect(resolveJenfuTargetSessionExpiry(now, "2026-09-21T12:00:00.000Z")).toBe(now + 12 * 60 * 60);
    expect(resolveJenfuTargetSessionExpiry(now, "2026-09-21T01:00:00.000Z")).toBe(now + 60 * 60);
    expect(() => resolveJenfuTargetSessionExpiry(now, "2026-09-21T00:00:00.000Z")).toThrowError("HANDOFF_EXPIRED");
  });

  it("exposes SSO only when the complete static handoff contract is valid", () => {
    const valid: NodeJS.ProcessEnv = {
      NODE_ENV: "test",
      PDM_AUTH_MODE: "firebase_bff",
      PDM_JENFU_PLATFORM_AUTH_MODE: "on",
      PDM_JENFU_SSO_HANDOFF_MODE: "on",
      PDM_JENFU_SSO_BROKER_ORIGIN: "https://platform.example",
      PDM_PUBLIC_BASE_URL: "https://pdm.example"
    };
    expect(getJenfuSsoHandoffEntryState(valid)).toBe("on");
    expect(getJenfuSsoHandoffConfig(valid)).toEqual({
      broker: "https://platform.example",
      base: "https://pdm.example",
      issuer: "https://platform.example/api/sso",
      callback: "https://pdm.example/api/auth/jenfu-sso/callback"
    });
    expect(getJenfuSsoHandoffEntryState({ ...valid, PDM_JENFU_SSO_BROKER_ORIGIN: "" })).toBe("invalid");
    expect(getJenfuSsoHandoffEntryState({ ...valid, PDM_JENFU_SSO_HANDOFF_MODE: "maybe" })).toBe("invalid");
    expect(getJenfuSsoHandoffEntryState({ ...valid, PDM_JENFU_PLATFORM_AUTH_MODE: "off" })).toBe("invalid");
    expect(getJenfuSsoHandoffEntryState({ ...valid, PDM_JENFU_SSO_BROKER_ORIGIN: "https://platform.example/api" })).toBe("invalid");
    expect(getJenfuSsoHandoffEntryState({ ...valid, PDM_JENFU_SSO_HANDOFF_MODE: "off" })).toBe("off");
  });
});
