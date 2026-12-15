import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signLocalAiRequest } from "../../contracts/ai-app/v1/local-workload.mjs";
import { authenticateAiWorkload, exchangeAiHandoff } from "@/lib/ai-app-workload";
import { authenticatePdmPlatformWorkload } from "@/lib/pdm-session-revocation";

const pair = generateKeyPairSync("ed25519"), other = generateKeyPairSync("ed25519");
const privateKey = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const publicKey = pair.publicKey.export({ type: "spki", format: "pem" }).toString();
const url = "http://localhost:12025/api/ai/v1/sessions", body = '{"handoffCode":"opaque"}';
function setup() {
  vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("PORTAL_AI_ENVIRONMENT", "local");
  vi.stubEnv("PDM_AI_ORIGIN", "http://localhost:12025"); vi.stubEnv("PDM_AI_PLATFORM_ORIGIN", "http://localhost:12023");
  vi.stubEnv("JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON", JSON.stringify({ platform: publicKey }));
  vi.stubEnv("JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY", privateKey);
}
function request(proof: string) { return new Request(url, { method: "POST", headers: { authorization: `JenfuLocal ${proof}` }, body }); }
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("DEV-134 exact shared local workload transport", () => {
  it("uses the same signed transport for exact native revocation endpoints without consuming the body", async () => {
    setup();
    const target="http://localhost:12025/api/internal/pdm-session-revocation/v1";
    const proof=signLocalAiRequest({privateKey,subject:"platform",audience:"http://localhost:12025",method:"POST",url:target,body});
    const request=new Request(target,{method:"POST",headers:{authorization:`JenfuLocal ${proof}`,"content-type":"application/json"},body});
    await expect(authenticatePdmPlatformWorkload(request)).resolves.toBeUndefined();
    expect(await request.text()).toBe(body);
    const changed=new Request(target,{method:"POST",headers:{authorization:`JenfuLocal ${proof}`,"content-type":"application/json"},body:body+" "});
    await expect(authenticatePdmPlatformWorkload(changed)).rejects.toThrow("pdm_revocation_caller_invalid");
    const path=new Request(target+"/extra",{method:"POST",headers:{authorization:`JenfuLocal ${proof}`,"content-type":"application/json"},body});
    await expect(authenticatePdmPlatformWorkload(path)).rejects.toThrow("pdm_revocation_config_invalid");
    vi.stubEnv("K_SERVICE","ai-pdm-prod");
    await expect(authenticatePdmPlatformWorkload(new Request(target,{method:"POST",headers:{"content-type":"application/json"},body}))).rejects.toThrow("pdm_revocation_config_invalid");
  });
  it("accepts only the configured Platform key, exact target and signed body", async () => {
    setup();
    const proof = signLocalAiRequest({ privateKey, subject: "platform", audience: "http://localhost:12025", method: "POST", url, body });
    await expect(authenticateAiWorkload(request(proof), body)).resolves.toBeUndefined();
    await expect(authenticateAiWorkload(request(proof), body + " ")).rejects.toThrow("unauthenticated");
    const forged = signLocalAiRequest({ privateKey: other.privateKey.export({ type: "pkcs8", format: "pem" }).toString(), subject: "platform", audience: "http://localhost:12025", method: "POST", url, body });
    await expect(authenticateAiWorkload(request(forged), body)).rejects.toThrow("unauthenticated");
    const wrongApp = signLocalAiRequest({ privateKey, subject: "projed", audience: "http://localhost:12025", method: "POST", url, body });
    await expect(authenticateAiWorkload(request(wrongApp), body)).rejects.toThrow("unauthenticated");
    const expired = signLocalAiRequest({ privateKey, subject: "platform", audience: "http://localhost:12025", method: "POST", url, body, now: Date.now() - 40_000 });
    await expect(authenticateAiWorkload(request(expired), body)).rejects.toThrow("unauthenticated");
  });
  it("does not enable local trust in a deployed runtime", async () => {
    setup(); vi.stubEnv("K_SERVICE", "ai-pdm-prod");
    await expect(authenticateAiWorkload(request("forged"), body)).rejects.toThrow("source_unavailable");
  });
  it("signs one reverse exchange as ai_pdm and never forwards client bearer tokens", async () => {
    setup();
    const fetch = vi.fn().mockResolvedValue(Response.json({ contractVersion: "jenfu.ai-app.v1" }));
    vi.stubGlobal("fetch", fetch);
    await exchangeAiHandoff(randomUUID());
    const [target, init] = fetch.mock.calls[0];
    expect(target).toBe("http://localhost:12023/api/ai/v1/handoffs/exchange");
    expect(init.redirect).toBe("error"); expect(init.headers.authorization).toMatch(/^JenfuLocal /u);
    const payload = JSON.parse(Buffer.from(init.headers.authorization.slice(11).split(".")[0], "base64url").toString());
    expect(payload.sub).toBe("ai_pdm"); expect(payload.aud).toBe("http://localhost:12023");
    expect(JSON.parse(init.body).appKey).toBe("ai_pdm");
  });
});
