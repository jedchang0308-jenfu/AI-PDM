import { OAuth2Client } from "google-auth-library";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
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
  vi.stubEnv("PDM_PUBLIC_BASE_URL", origin);
  vi.stubEnv("PDM_PRODUCTION_SLICE_MODE", "official-numbering-draft");
  vi.stubEnv("PDM_AI_ENABLED", "1");
  vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_SUBJECT", serviceSubject);
  vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_EMAIL", serviceEmail);
}
const claims = () => ({ iss: "https://accounts.google.com", aud: origin, sub: serviceSubject, email: serviceEmail, email_verified: true });
function request(target = `${origin}/api/ai/v1/sessions`, authorization = "Bearer synthetic.oidc.token") {
  return new Request(target, { method: "POST", headers: { authorization, host: new URL(target).host }, body: "{}" });
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("formal AI reuses the exact native Platform workload identity", () => {
  const host = new URL(origin).host;
  function standalone(path: string, headers: Record<string,string> = {}, method = "POST") {
    return new NextRequest("https://0.0.0.0:8080/api/ai/v1/" + path, { method, headers: {
      host, "x-forwarded-proto": "https", authorization: "Bearer synthetic.oidc.token", ...headers
    } });
  }
  it.each(["sessions", "invoke", "invoke-checked", "operations/readback", "connections/revoke", "describe"])(
    "routes %s through the production middleware and verifies the external audience", async path => {
      setup();
      const req = standalone(path, {}, path === "describe" ? "GET" : "POST");
      expect(middleware(req).headers.get("x-middleware-next")).toBe("1");
      const verify = vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockResolvedValue({ getPayload: claims } as never);
      await authenticateAiWorkload(req, "");
      expect(verify).toHaveBeenCalledExactlyOnceWith({ idToken: "synthetic.oidc.token", audience: origin });
    });
  it("does not trust forwarded hosts, unrelated internal addresses or host overrides", async () => {
    setup();
    const verify = vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockResolvedValue({ getPayload: claims } as never);
    const external = request();
    external.headers.set("host", "wrong.example");
    const internal = standalone("sessions");
    internal.headers.delete("host");
    for (const req of [external, internal, standalone("sessions", { host: "wrong.example", "x-forwarded-host": host }),
      standalone("sessions", { "x-forwarded-host": "wrong.example" }), standalone("sessions?x=1"),
      new Request("https://other.example/api/ai/v1/sessions", { headers: standalone("sessions").headers })]) {
      await expect(authenticateAiWorkload(req, "")).rejects.toThrow("unauthenticated");
    }
    expect(verify).not.toHaveBeenCalled();
  });
  it("only dispatches the mounted transport methods", () => {
    setup();
    for (const req of [standalone("invoke/extra"), standalone("invoke-checked/extra"), standalone("invoke-checked", {}, "DELETE"), standalone("describe"), standalone("invoke", {}, "DELETE")]) {
      expect(middleware(req).status).toBe(403);
    }
  });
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
    expect(JSON.parse(init.body)).toEqual({ contractVersion: "jenfu.ai-app.v1", appKey: "ai_pdm", handoffCode: "synthetic-one-use-code", loginSourceVersion: 1 });
  });
});

import { aiStaging, verifiedStaging } from "./ai-staging";
function stage() {
  for (const [key,val] of Object.entries(aiStaging)) vi.stubEnv(key,val);
}
it("authenticates staging with its own audience and listener",async()=>{
  stage();
  const s = aiStaging;
  const verify = vi.spyOn(OAuth2Client.prototype,"verifyIdToken").mockResolvedValue({
    getPayload:()=>({...claims(),aud:s.PDM_AI_ORIGIN,sub:s.PDM_SESSION_REVOCATION_PLATFORM_SUBJECT,email:s.PDM_SESSION_REVOCATION_PLATFORM_EMAIL})
  } as never);
  const req=new Request("http://0.0.0.0:8080/api/ai/v1/invoke-checked",{method:"POST",headers:{
    host:new URL(s.PDM_AI_ORIGIN).host,authorization:"Bearer synthetic.oidc.token"
  }});
  await authenticateAiWorkload(req,"");
  expect(verify).toHaveBeenCalledWith(expect.objectContaining({audience:s.PDM_AI_ORIGIN}));
  await expect(authenticateAiWorkload(request(),"")).rejects.toMatchObject({status:401});
});
it.each([...Object.keys(aiStaging),"JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY","JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON"])("rejects staging drift in %s",key=>{
  stage();
  vi.stubEnv(key,"different");
  expect(verifiedStaging).toThrow();
});
