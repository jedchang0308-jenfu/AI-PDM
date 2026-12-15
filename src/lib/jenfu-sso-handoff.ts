import crypto from "node:crypto";
import { localHostMode, localHostRuntime, localHostSessionCookie, readLocalHostToken, LOCAL_HOST_POLICY } from "@/lib/local-host";
import { parseLocalHostHandoff } from "@/lib/local-host-handoff";
import path from "node:path";
import { GoogleAuth, Impersonated } from "google-auth-library";
import { NextResponse } from "next/server";
import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import { setJenfuPlatformSessionResponseCookie } from "@/lib/auth-response-cookies";
import { getGoogleWorkspaceMfaTrustPolicy, getJenfuIdentityConfig, getJenfuSsoHandoffConfig } from "@/lib/auth-config";
import { parseJenfuPrincipalHandoff } from "@/lib/jenfu-principal-handoff";
import { verifyJenfuPrincipalSession, type JenfuPrincipalSessionClaims } from "@/lib/jenfu-principal-session";
import { issueSessionForPrincipalHandoff } from "@/lib/jenfu-principal-handoff-session-service";
import { withPdmShortLivedPermissionDiagnostic } from "@/lib/pdm-short-lived-permission-diagnostic";
import { JenfuPrincipalAccountError } from "@/lib/jenfu-principal-account-repository";
import { JenfuPrincipalAdmissionError } from "@/lib/jenfu-principal-admission-repository";
import { getPlatformSessionKeyRing } from "@/lib/platform-session-key-ring";
import { JenfuEntitlementRepositoryError } from "@/lib/repositories/jenfu-entitlement-repository";
export { resolveJenfuTargetSessionExpiry } from "@/lib/jenfu-target-session-expiry";

import { localAuthCookieName } from "@/lib/local-auth-cookie-names";

const COOKIE = "__Host-jenfu_sso_tx";
// Cookies share a host across ports; the HTTP loopback lane has its own name.
function transactionCookieName(config: ReturnType<typeof getJenfuSsoHandoffConfig>) {
  return localAuthCookieName(config.base.startsWith("https://") ? COOKIE : "ai_pdm_sso_tx", process.env, config.base);
}
const MAX_RETURN_TO = 1024;
const BROKER_TIMEOUT_MS = 20_000;
const SSO_TRANSACTION_TTL_MS = 15 * 60_000;
const SSO_TRANSACTION_TTL_SECONDS = SSO_TRANSACTION_TTL_MS / 1000;

const BROKER_PUBLIC_FAILURES = new Map<string, number>([
  ["sso_reauthentication_required", 401],
  ["sso_access_denied", 403],
  ["sso_principal_stale", 403],
  ["sso_code_invalid", 400],
  ["sso_code_expired", 400],
  ["sso_code_consumed", 400],
  ["sso_pkce_invalid", 400]
]);

class BrokerExchangeFailure extends Error {
  constructor(readonly publicCode: string) { super("BROKER_EXCHANGE_FAILED"); }
}

class BrokerExchangeTimeout extends Error {
  constructor() { super("BROKER_EXCHANGE_TIMEOUT"); }
}

async function brokerFailure(response: Response): Promise<never> {
  let code = "";
  try {
    const body = await response.text();
    if (Buffer.byteLength(body, "utf8") <= 4096) {
      const parsed = JSON.parse(body) as { code?: unknown } | null;
      if (typeof parsed?.code === "string") code = parsed.code;
    }
  } catch { /* Unrecognized broker responses stay generic. */ }
  const expectedStatus = BROKER_PUBLIC_FAILURES.get(code);
  if (expectedStatus !== undefined && response.status === expectedStatus) throw new BrokerExchangeFailure(code);
  throw new Error("BROKER_EXCHANGE_UNAVAILABLE");
}

type Transaction = { state: string; verifier: string; returnTo: string; issuer: string; expiresAt: number };
type CallbackStage =
  | "service_identity"
  | "broker_exchange"
  | "handoff_parse"
  | "session_issue"
  | "response";

function secret() {
  const ring = getPlatformSessionKeyRing();
  const value = ring.keys[ring.currentKeyId];
  if (!value) throw new Error("SESSION_V2_SECRET_MISSING");
  return value;
}

function mac(value: string) { return crypto.createHmac("sha256", secret()).update("jenfu-sso-transaction-v1\0").update(value).digest("base64url"); }
function encode(value: Transaction) { const payload = Buffer.from(JSON.stringify(value), "utf8").toString("base64url"); return `${payload}.${mac(payload)}`; }
function decode(value: string | undefined): { transaction: Transaction; expired: boolean } | null {
  if (!value) return null;
  const split = value.lastIndexOf(".");
  if (split <= 0) return null;
  const payload = value.slice(0, split);
  const expected = Buffer.from(mac(payload));
  const actual = Buffer.from(value.slice(split + 1));
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
  try {
    const result = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Transaction;
    if (!/^[A-Za-z0-9_-]{22,256}$/u.test(result.state) || !/^[A-Za-z0-9_-]{43,128}$/u.test(result.verifier) || result.issuer.length < 1 || !Number.isSafeInteger(result.expiresAt) || !result.returnTo.startsWith("/") || result.returnTo.startsWith("//") || result.returnTo.includes("\\") || result.returnTo.length > MAX_RETURN_TO) return null;
    return { transaction: result, expired: result.expiresAt <= Date.now() };
  } catch { return null; }
}

function error(code: string, status: number) { return NextResponse.json({ code }, { status, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } }); }

function callbackErrorCode(errorValue: unknown) {
  if (errorValue instanceof BrokerExchangeFailure) return errorValue.publicCode;
  if ((errorValue instanceof JenfuPrincipalAccountError && errorValue.code === "principal_account_inactive") ||
    (errorValue instanceof JenfuPrincipalAdmissionError && errorValue.code === "principal_not_active" && errorValue.httpStatus === 403)) {
    return "principal_not_active";
  }
  if (errorValue instanceof JenfuPrincipalAccountError && errorValue.code === "principal_account_conflict") {
    return "sso_principal_stale";
  }
  if (errorValue instanceof JenfuPrincipalAccountError && errorValue.code === "principal_account_unauthorized") {
    return "principal_access_denied";
  }
  if (errorValue instanceof JenfuEntitlementRepositoryError && [
    "entitlement_assignment_not_found", "entitlement_role_inactive",
    "entitlement_scope_mismatch", "permission_explicit_deny", "permission_not_granted"
  ].includes(errorValue.code)) return "principal_access_denied";
  const code = errorValue instanceof Error ? errorValue.message : "";
  if (code === "HANDOFF_INVALID" || code === "HANDOFF_EXPIRED") return "sso_code_invalid";
  if (code === "HANDOFF_REAUTH_REQUIRED") return "sso_reauthentication_required";
  if (code === "STALE_HANDOFF" || code === "PRINCIPAL_PROFILE_INVALID") return "sso_principal_stale";
  if (code === "HANDOFF_FACTOR_INVALID" || code === "auth_token_invalid") return "auth_token_invalid";
  return "sso_dependency_unavailable";
}

function callbackFailure(config: ReturnType<typeof setup>, code: string, returnTo?: string) {
  const target = new URL("/login", config.base);
  target.searchParams.set("auth_error", code);
  if (returnTo !== undefined) target.searchParams.set("returnTo", returnTo);
  const response = NextResponse.redirect(target, 303);
  response.headers.set("cache-control", "no-store");
  response.headers.set("referrer-policy", "no-referrer");
  response.cookies.set(transactionCookieName(config), "", { httpOnly: true, sameSite: "lax", secure: config.base.startsWith("https://"), path: "/", maxAge: 0 });
  return response;
}

function callbackFailureCode(errorValue: unknown) {
  const candidate = errorValue as { code?: unknown; message?: unknown } | null;
  for (const value of [candidate?.code, candidate?.message]) {
    if (typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_:-]{0,63}$/u.test(value)) return value;
  }
  return "UNCLASSIFIED";
}

const setup = getJenfuSsoHandoffConfig;

export async function jenfuSsoServiceToken(audience: string, environment: NodeJS.ProcessEnv = process.env) {
  if (localHostMode() === "integrated") {
    const origin = new URL(audience);
    const token = environment.PDM_LOCAL_HOST_CALLER_TOKEN;
    if (origin.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) ||
      audience !== environment.PDM_JENFU_SSO_BROKER_ORIGIN || !/^[A-Za-z0-9_-]{43}$/.test(token ?? "")) throw new Error("SSO_LOCAL_CALLER_INVALID");
    return token!;
  }
  const configuredTarget = environment.JENFU_SSO_IMPERSONATE_SERVICE_ACCOUNT;
  if (configuredTarget !== undefined) {
    const targetPrincipal = configuredTarget.trim();
    const origin = new URL(audience);
    if (environment.NODE_ENV !== "development" || environment.K_SERVICE || origin.origin !== audience
      || !["http:", "https:"].includes(origin.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
      || !/^[a-z0-9][a-z0-9-]*@[a-z0-9][a-z0-9-]*\.iam\.gserviceaccount\.com$/u.test(targetPrincipal)) {
      throw new Error("SSO_SERVICE_IMPERSONATION_INVALID");
    }
    // Older Google Auth releases ignore CLOUDSDK_CONFIG when locating ADC.
    // Keep this development-only source on the task's explicit config directory.
    const configDirectory = environment.CLOUDSDK_CONFIG?.trim();
    if (configDirectory && !path.isAbsolute(configDirectory)) throw new Error("SSO_SERVICE_ADC_CONFIG_INVALID");
    const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"],
      ...(configDirectory ? { keyFilename: path.join(configDirectory, "application_default_credentials.json") } : {}) });
    const client = new Impersonated({ sourceClient: await auth.getClient(), targetPrincipal,
      targetScopes: ["https://www.googleapis.com/auth/cloud-platform"], lifetime: 300 });
    return client.fetchIdToken(audience);
  }
  const auth = new GoogleAuth();
  const client = await auth.getIdTokenClient(audience);
  return client.idTokenProvider.fetchIdToken(audience);
}

function readCookie(request: Request, config: ReturnType<typeof setup>) {
  const name = transactionCookieName(config);
  const values = request.headers.get("cookie")?.split(";").map((item) => item.trim()).filter((item) => item.startsWith(`${name}=`)) ?? [];
  const value = values.length === 1 ? values[0].slice(name.length + 1) : undefined;
  if (!value) return undefined;
  try { return decodeURIComponent(value); } catch { return undefined; }
}

function transactionCookiePresent(request: Request, config: ReturnType<typeof setup>) {
  const names = [transactionCookieName(config)];
  return request.headers.get("cookie")?.split(";").map((item) => item.trim())
    .some((item) => names.some((name) => item.startsWith(`${name}=`))) ?? false;
}

export function safeJenfuSsoReturnTo(value: string | null | undefined) {
  if (!value) return "/";
  try {
    const decoded = decodeURIComponent(value);
    if (decoded.startsWith("/") && !decoded.startsWith("//") && !decoded.startsWith("/login") && !decoded.startsWith("/api/auth/") && !decoded.includes("\\") && !/[\u0000-\u001f\u007f]/u.test(decoded) && decoded.length <= MAX_RETURN_TO) return decoded;
  } catch { /* fixed fallback */ }
  return "/";
}

function callbackSuccess(config: ReturnType<typeof setup>, tx: Transaction, sessionToken: string,
  claims: JenfuPrincipalSessionClaims) {
  const response = NextResponse.redirect(new URL(tx.returnTo, config.base), 303);
  response.headers.set("cache-control", "no-store");
  response.headers.set("referrer-policy", "no-referrer");
  response.cookies.set(transactionCookieName(config), "", { httpOnly: true, sameSite: "lax", secure: config.base.startsWith("https://"), path: "/", maxAge: 0 });
  if (localHostMode()) response.headers.append("set-cookie", localHostSessionCookie(sessionToken,
    claims.expiresAt === null ? undefined : Math.max(0, claims.expiresAt - Math.floor(Date.now() / 1000))));
  else setJenfuPlatformSessionResponseCookie(response, sessionToken);
  return response;
}

export async function jenfuSsoStart(request: Request) {
  let config;
  try { config = setup(); } catch { return error("sso_request_invalid", 404); }
  if (request.method !== "GET") return error("sso_request_invalid", 405);
  const reauth = new URL(request.url).searchParams.get("reauth");
  if (reauth !== null && reauth !== "1") return error("sso_request_invalid", 400);
  const returnTo = safeJenfuSsoReturnTo(new URL(request.url).searchParams.get("returnTo"));
  const state = crypto.randomBytes(16).toString("base64url");
  const verifier = crypto.randomBytes(32).toString("base64url");
  const authorize = new URL("/api/sso/authorize", config.broker);
  authorize.search = new URLSearchParams({ response_type: "code", client_id: "ai-pdm", redirect_uri: config.callback, state, code_challenge: crypto.createHash("sha256").update(verifier, "ascii").digest("base64url"), code_challenge_method: "S256" }).toString();
  if (reauth === "1") authorize.searchParams.set("prompt", "login");
  const response = NextResponse.redirect(authorize, 303);
  response.headers.set("cache-control", "no-store");
  response.headers.set("referrer-policy", "no-referrer");
  response.cookies.set(transactionCookieName(config), encode({ state, verifier, returnTo, issuer: config.issuer, expiresAt: Date.now() + SSO_TRANSACTION_TTL_MS }), { httpOnly: true, sameSite: "lax", secure: config.base.startsWith("https://"), path: "/", maxAge: SSO_TRANSACTION_TTL_SECONDS });
  return response;
}

export async function jenfuSsoCallback(request: Request) {
  let config;
  try { config = setup(); } catch { return error("sso_request_invalid", 404); }
  if (request.method !== "GET") return error("sso_request_invalid", 405);
  const params = new URL(request.url).searchParams;
  const rawTransaction = readCookie(request, config);
  const decoded = decode(rawTransaction);
  const code = params.get("code");
  const refusal = params.get("error");
  const state = params.get("state");
  const issuer = params.get("iss");
  const callbackKeys = params.has("error") ? ["error", "state", "iss"] : ["code", "state", "iss"];
  const exactCallback = [...params.keys()].every((key) => callbackKeys.includes(key))
    && callbackKeys.every((key) => params.getAll(key).length === 1)
    && !!state && /^[A-Za-z0-9_-]{22,256}$/u.test(state) && issuer === config.issuer
    && (refusal !== null ? ["access_denied", "temporarily_unavailable"].includes(refusal) : !!code && code.length <= 4096);
  if (!exactCallback) return callbackFailure(config, "sso_request_invalid");
  if (!decoded) {
    if (refusal !== null || transactionCookiePresent(request, config)) return callbackFailure(config, "sso_request_invalid");
    return jenfuSsoStart(new Request(new URL("/api/auth/jenfu-sso/start", config.base)));
  }
  const { transaction: tx, expired } = decoded;
  if (state !== tx.state || issuer !== tx.issuer) return callbackFailure(config, "sso_request_invalid");
  if (expired) {
    if (refusal !== null) return callbackFailure(config, "sso_request_invalid");
    const restart = new URL("/api/auth/jenfu-sso/start", config.base);
    restart.searchParams.set("returnTo", tx.returnTo);
    return jenfuSsoStart(new Request(restart));
  }
  if (refusal !== null) return callbackFailure(config,
    refusal === "access_denied" ? "sso_access_denied" : "sso_dependency_unavailable", tx.returnTo);
  let stage: CallbackStage = "service_identity";
  try {
    const service = await jenfuSsoServiceToken(config.broker);
    stage = "broker_exchange";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), BROKER_TIMEOUT_MS);
    let proof: unknown;
    try {
      const brokerResponse = await fetch(`${config.broker}/api/sso/token`, { method: "POST", redirect: "error", signal: controller.signal, headers: { "content-type": "application/x-www-form-urlencoded", "x-jenfu-service-identity": `Bearer ${service}` }, body: new URLSearchParams({ grant_type: "authorization_code", code: code!, client_id: "ai-pdm", redirect_uri: config.callback, code_verifier: tx.verifier }) });
      if (!brokerResponse.ok) await brokerFailure(brokerResponse);
      proof = await brokerResponse.json();
    } catch (errorValue) {
      if (controller.signal.aborted) throw new BrokerExchangeTimeout();
      throw errorValue;
    } finally {
      clearTimeout(timeout);
    }
    stage = "handoff_parse";
    const local = localHostMode() === "integrated" ? await localHostRuntime(request) : null;
    let replaceLocalSession: JenfuPrincipalSessionClaims | undefined;
    if (local) {
      const previousToken = readLocalHostToken(request);
      if (previousToken) {
        try { replaceLocalSession = verifyJenfuPrincipalSession(previousToken, local.keyRing); }
        catch { /* An invalid old cookie never grants revocation authority. */ }
      }
    }
    const localHandoff = local && ["jenfu.local-host-handoff.v1", "jenfu.local-host-handoff.v2",
      "jenfu.local-google-handoff.v1"]
      .includes(String((proof as { contractVersion?: string })?.contractVersion))
      ? parseLocalHostHandoff(proof, config.issuer) : null;
    const handoff = localHandoff?.handoff ?? parseJenfuPrincipalHandoff(proof, config.issuer);
    return await withPdmShortLivedPermissionDiagnostic("sso_callback", request,
      handoff.identity.employeeId, async () => {
        stage = "session_issue";
        const issued = await issueSessionForPrincipalHandoff({
          handoff, database: local?.database ?? getAsyncDatabaseClient(),
          ...(replaceLocalSession ? { replaceLocalSession } : {}),
          expectedIdentityIssuer: localHandoff?.source === "central-test"
            ? "urn:jenfu:local-principal-sandbox" : getJenfuIdentityConfig().identityIssuer,
          keyRing: getPlatformSessionKeyRing(),
          trustPolicy: localHandoff?.source === "central-test" ? LOCAL_HOST_POLICY : getGoogleWorkspaceMfaTrustPolicy(),
          expectedAssignmentVersion: localHandoff?.assignmentVersion,
          expectedMappingVersion: localHandoff?.mappingVersion,
          ...(localHandoff?.persistence === "local-unbounded" ? { localPersistence: {
            mode: "integrated" as const, origin: process.env.PDM_PUBLIC_BASE_URL ?? "",
            source: localHandoff.source
          } } : {})
        });
        stage = "response";
        return callbackSuccess(config, tx, issued.token, issued.claims);
      });
  } catch (errorValue) {
    console.error(JSON.stringify({ event: "jenfu_sso_callback_failed", stage, code: callbackFailureCode(errorValue) }));
    const failure = callbackErrorCode(errorValue);
    return callbackFailure(config, failure,
      failure === "sso_reauthentication_required" && tx.returnTo !== "/" ? tx.returnTo : undefined);
  }
}
