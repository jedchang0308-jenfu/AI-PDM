import { verifiedStaging } from "./ai-staging";
import { authenticatePdmPlatformWorkload } from "@/lib/pdm-session-revocation";
import { jenfuSsoServiceToken } from "@/lib/jenfu-sso-handoff";
import { signLocalAiRequest, verifyLocalAiRequest } from "../../contracts/ai-app/v1/local-workload.mjs";
import { AiAppError, AI_APP_VERSION, AI_APP_KEY, object, text } from "@/lib/ai-app-contract";
import { randomUUID } from "node:crypto";

function pem(value: unknown) {
  if (typeof value !== "string" || value.length > 8192 || !value.startsWith("-----BEGIN ")) throw new Error("invalid_key");
  return value;
}

export function aiOrigin(key: "PDM_AI_ORIGIN" | "PDM_AI_PLATFORM_ORIGIN") {
  const value = text(process.env[key], 2048), url = URL.parse(value);
  verifiedStaging();
  const local = process.env.PORTAL_AI_ENVIRONMENT === "local";
  if (!url || url.origin !== value || url.username || url.password ||
      (local ? url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
        || process.env.NODE_ENV !== "development" || !!process.env.K_SERVICE || !!process.env.K_REVISION
        : url.protocol !== "https:")) throw new AiAppError("source_unavailable", 503);
  return value;
}
export async function authenticateAiWorkload(request: Request, rawBody: string) {
  const origin = aiOrigin("PDM_AI_ORIGIN");
  const url = new URL(request.url);
  if (url.search || url.username || url.password || url.hash) throw new AiAppError("unauthenticated", 401);
  if (process.env.PORTAL_AI_ENVIRONMENT === "local") {
    if (url.origin !== origin) throw new AiAppError("unauthenticated", 401);
    try {
      const peers = object(JSON.parse(process.env.JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON ?? "{}"));
      const authorization = request.headers.get("authorization") ?? "";
      if (!authorization.startsWith("JenfuLocal ")) throw new Error("invalid");
      verifyLocalAiRequest({ proof: authorization.slice(11), publicKey: pem(peers.platform), subject: "platform",
        audience: origin, method: request.method, url: request.url, body: rawBody });
      return;
    } catch { throw new AiAppError("unauthenticated", 401); }
  }
  // Next standalone constructs initURL from the container listener. Only the
  // deployed listener can differ from the configured external authority.
  const host = new URL(origin).host;
  const internal = (verifiedStaging() || (process.env.K_SERVICE === "ai-pdm-prod" && process.env.NODE_ENV === "production"
    && process.env.PORTAL_AI_ENVIRONMENT === "production" && process.env.PDM_AI_ENVIRONMENT === "production"))
    && process.env.PDM_PUBLIC_BASE_URL === origin && url.host === "0.0.0.0:8080"
    && (url.protocol === "https:" || url.protocol === "http:");
  if ((url.origin !== origin && !internal) || request.headers.get("host") !== host
    || (request.headers.has("x-forwarded-host") && request.headers.get("x-forwarded-host") !== host)) {
    throw new AiAppError("unauthenticated", 401);
  }
  if (process.env.PDM_SESSION_REVOCATION_AUDIENCE !== origin) throw new AiAppError("source_unavailable", 503);
  try { await authenticatePdmPlatformWorkload(request); }
  catch { throw new AiAppError("unauthenticated", 401); }
}
export async function exchangeAiHandoff(handoffCode: string) {
  const origin = aiOrigin("PDM_AI_PLATFORM_ORIGIN");
  const url = `${origin}/api/ai/v1/handoffs/exchange`;
  const body = JSON.stringify({ contractVersion: AI_APP_VERSION, appKey: AI_APP_KEY, handoffCode, loginSourceVersion: 1 });
  const authorization = process.env.PORTAL_AI_ENVIRONMENT === "local"
    ? `JenfuLocal ${signLocalAiRequest({ privateKey: pem(process.env.JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY),
      subject: AI_APP_KEY, audience: origin, method: "POST", url, body })}`
    : `Bearer ${await jenfuSsoServiceToken(origin)}`;
  let response: Response;
  try { response = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
    headers: { authorization, "content-type": "application/json", "x-request-id": randomUUID() }, body }); }
  catch { throw new AiAppError("source_unavailable", 503); }
  if (!response.ok) throw new AiAppError(response.status >= 500 ? "source_unavailable" : "unauthenticated", response.status >= 500 ? 503 : 401);
  const data = await response.text();
  if (Buffer.byteLength(data) > 32_768) throw new AiAppError("source_unavailable", 503);
  try { return object(JSON.parse(data)); } catch { throw new AiAppError("source_unavailable", 503); }
}
