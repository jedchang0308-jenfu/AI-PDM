import { OAuth2Client } from "google-auth-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authenticateAiWorkload, exchangeAiHandoff } from "@/lib/ai-app-workload";
import { jenfuSsoServiceToken } from "@/lib/jenfu-sso-handoff";

vi.mock("@/lib/jenfu-sso-handoff", () => ({ jenfuSsoServiceToken: vi.fn() }));
const origin = "https://ai-pdm-prod-9536592944.asia-east1.run.app";
const platform = "https://jenfu-platform-prod-9536592944.asia-east1.run.app";
const serviceEmail = "platform-prod-runtime@jenfu-platform-prod.iam.gserviceaccount.com";
const serviceSubject = "101029748006912113815";
function setup() {
  vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("K_SERVICE", "ai-pdm-prod");
  vi.stubEnv("PORTAL_AI_ENVIRONMENT", "production"); vi.stubEnv("PDM_AI_ENVIRONMENT", "production");
  vi.stubEnv("PDM_AI_ORIGIN", origin); vi.stubEnv("PDM_AI_PLATFORM_ORIGIN", platform);
  vi.stubEnv("PDM_SESSION_REVOCATION_AUDIENCE", origin);
  vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_SUBJECT", serviceSubject);
  vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_EMAIL", serviceEmail);
}
const claims = () => ({ iss: "https://accounts.google.com", aud: origin, sub: serviceSubject, email: serviceEmail, email_verified: true });
function request(target = `${origin}/api/ai/v1/sessions`, authorization = "Bearer synthetic.oidc.token") {
  return new Request(target, { method: "POST", headers: { authorization }, body: "{}" });
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("formal AI reuses the exact native Platform workload identity", () => {
  it("asks Google verifier for exact app audience and accepts the original Platform service pair", async () => {
    setup();
    const verify = vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockResolvedValue({ getPayload: claims } as never);
    await expect(authenticateAiWorkload(request(), "{}")).resolves.toBeUndefined();
    expect(verify).toHaveBeenCalledExactlyOnceWith({ idToken: "synthetic.oidc.token", audience: origin });
  });
  it.each([
    { iss: "https://untrusted.example" }, { aud: platform }, { sub: "other-workload" },
    { email: "other@example.test" }, { email_verified: false }
  ])("rejects a verified token with mismatched native caller claims %j", async drift => {
    setup();
    vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockResolvedValue({ getPayload: () => ({ ...claims(), ...drift }) } as never);
    await expect(authenticateAiWorkload(request(), "{}")).rejects.toThrow("unauthenticated");
  });
  it("rejects unverifiable/expired tokens, local proof and alternate origins without admitting a local fallback", async () => {
    setup();
    const verify = vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockRejectedValue(new Error("synthetic verifier refusal"));
    await expect(authenticateAiWorkload(request(), "{}")).rejects.toThrow("unauthenticated");
    verify.mockClear();
    await expect(authenticateAiWorkload(request(undefined, "JenfuLocal synthetic-proof"), "{}")).rejects.toThrow("unauthenticated");
    await expect(authenticateAiWorkload(request("https://other.example/api/ai/v1/sessions"), "{}")).rejects.toThrow("unauthenticated");
    expect(verify).not.toHaveBeenCalled();
    vi.stubEnv("PORTAL_AI_ENVIRONMENT", "local");
    await expect(authenticateAiWorkload(request(), "{}")).rejects.toThrow("source_unavailable");
  });
  it("exchanges a handoff using the app's own service token for exact Platform origin", async () => {
    setup();
    vi.mocked(jenfuSsoServiceToken).mockResolvedValue("synthetic-app-service-token");
    const fetch = vi.fn().mockResolvedValue(Response.json({ contractVersion: "jenfu.ai-app.v1" }));
    vi.stubGlobal("fetch", fetch);
    await exchangeAiHandoff("synthetic-one-use-code");
    expect(jenfuSsoServiceToken).toHaveBeenCalledExactlyOnceWith(platform);
    const [target, init] = fetch.mock.calls[0];
    expect(target).toBe(`${platform}/api/ai/v1/handoffs/exchange`);
    expect(init.redirect).toBe("error");
    expect(init.headers.authorization).toBe("Bearer synthetic-app-service-token");
    expect(JSON.parse(init.body)).toEqual({ contractVersion: "jenfu.ai-app.v1", appKey: "ai_pdm", handoffCode: "synthetic-one-use-code" });
  });
});
