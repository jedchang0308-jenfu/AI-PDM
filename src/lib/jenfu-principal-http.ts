import { getSessionCookieToken } from "@/lib/auth";
import { aiNativeRequestInput } from "@/lib/ai-native-context";
import { localHostMode, localHostRuntime, readLocalHostToken, LOCAL_HOST_ISSUER, LOCAL_HOST_POLICY } from "@/lib/local-host";
import { getGoogleWorkspaceMfaTrustPolicy, getJenfuIdentityConfig } from "@/lib/auth-config";
import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import { JenfuPrincipalRequestError, type PrincipalRequestInput } from "@/lib/jenfu-principal-request-guard";
import { getPlatformSessionKeyRing } from "@/lib/platform-session-key-ring";
import { verifyJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { JenfuEntitlementRepositoryError } from "@/lib/repositories/jenfu-entitlement-repository";
import { jenfuEntitlementFailureResponse } from "@/lib/jenfu-entitlement-http";
import { reportLocalPrincipalDiagnostic } from "@/lib/local-principal-diagnostics";
import {
  isLocalTestAdminRequested,
  readLocalTestAdminCookie,
  resolveLocalTestAdminRequestInput,
  LOCAL_TEST_ADMIN_IDENTITY,
} from "@/lib/local-test-admin";
import { LOCAL_IDENTITY_ISSUER } from "../../contracts/local-principal-sandbox/v1/protocol.mjs";
import {
  LOCAL_SANDBOX_PRINCIPAL_TRUST_POLICY
} from "@/lib/local-sandbox-principal-session";
import {
  getLocalSandboxPrincipalRequestRuntime,
  isLocalPrincipalSandboxRequested,
  readLocalPrincipalSessionCookie,
} from "@/lib/local-sandbox-principal-runtime";

/** Envelope inspection only; withVerifiedJenfuPrincipalRequest authenticates the token. */
export function principalSessionTokenFromRequest(request: Request): string | null {
  const delegated = aiNativeRequestInput(request);
  if (delegated) return delegated.token;
  let token: string | null;
  try {
    if (localHostMode()) return readLocalHostToken(request);
    if (isLocalTestAdminRequested()) {
      token = readLocalTestAdminCookie(request);
    } else if (isLocalPrincipalSandboxRequested()) {
      token = readLocalPrincipalSessionCookie(request, process.env.JENFU_LOCAL_SANDBOX_ID ?? "");
    } else {
      token = getSessionCookieToken(request);
    }
  } catch {
    return null;
  }
  if (!token || token.length > 8192) return null;
  const header = token.split(".", 1)[0];
  if (!header || header.length > 1024) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    if (value && typeof value === "object" && !Array.isArray(value) &&
      (value as { type?: unknown }).type === "JENFU-AI-PDM-PRINCIPAL" &&
      [2, 3].includes((value as { version?: unknown }).version as number)) return token;
  } catch { /* Other sessions are handled by their own exact verifier. */ }
  return null;
}

function unverifiedIdentityIssuer(token: string): string | null {
  const segments = token.split(".");
  if (segments.length !== 3 || !segments[1]) return null;
  try {
    const claims: unknown = JSON.parse(Buffer.from(segments[1], "base64url").toString("utf8"));
    if (!claims || typeof claims !== "object" || Array.isArray(claims)) return null;
    const identityIssuer = (claims as { identityIssuer?: unknown }).identityIssuer;
    return typeof identityIssuer === "string" ? identityIssuer : null;
  } catch { return null; }
}

export async function principalRequestInput(token: string, request: Request): Promise<PrincipalRequestInput> {
  const delegated = aiNativeRequestInput(request);
  if (delegated) {
    if (delegated.token !== token) throw new JenfuPrincipalRequestError("auth_session_invalid");
    return delegated;
  }
  const tokenIdentityIssuer = unverifiedIdentityIssuer(token);
  if (localHostMode()) {
    const local = await localHostRuntime(request);
    const mode = localHostMode();
    const issuer = mode === "standalone" ? LOCAL_HOST_ISSUER :
      tokenIdentityIssuer === LOCAL_IDENTITY_ISSUER ? LOCAL_IDENTITY_ISSUER : getJenfuIdentityConfig().identityIssuer;
    if (readLocalHostToken(request) !== token || tokenIdentityIssuer !== issuer) throw new JenfuPrincipalRequestError("auth_session_invalid");
    const claims = verifyJenfuPrincipalSession(token, local.keyRing);
    if (claims.version === 3 && (claims.localMode !== mode || claims.localOrigin !== process.env.PDM_PUBLIC_BASE_URL ||
      claims.persistence !== "local-unbounded" || claims.policyVersion !== "jenfu.local-session-policy.v1")) {
      throw new JenfuPrincipalRequestError("auth_session_invalid");
    }
    return { token, ...local, identityIssuer: issuer,
      trustPolicy: issuer === LOCAL_HOST_ISSUER || issuer === LOCAL_IDENTITY_ISSUER
        ? LOCAL_HOST_POLICY : getGoogleWorkspaceMfaTrustPolicy() };
  }
  if (tokenIdentityIssuer === LOCAL_HOST_ISSUER) throw new JenfuPrincipalRequestError("auth_session_invalid");
  if (isLocalTestAdminRequested()) {
    if (readLocalTestAdminCookie(request) !== token) throw new JenfuPrincipalRequestError("auth_session_invalid");
    return resolveLocalTestAdminRequestInput(token, request);
  }
  if (tokenIdentityIssuer === LOCAL_TEST_ADMIN_IDENTITY.identityIssuer) {
    throw new JenfuPrincipalRequestError("auth_session_invalid");
  }
  let localSandboxRequested = false;
  try { localSandboxRequested = isLocalPrincipalSandboxRequested(); }
  catch { throw new JenfuPrincipalRequestError("principal_dependency_unavailable"); }
  if (localSandboxRequested) {
    if (tokenIdentityIssuer !== LOCAL_IDENTITY_ISSUER) throw new JenfuPrincipalRequestError("auth_session_invalid");
    try {
      const local = await getLocalSandboxPrincipalRequestRuntime(request);
      if (readLocalPrincipalSessionCookie(request, local.config.sandboxId) !== token) {
        throw new JenfuPrincipalRequestError("auth_session_invalid");
      }
      // Signature, expiry, native revocation and permissions are checked by
      // withVerifiedJenfuPrincipalRequest, just as in production. The local
      // Platform registry/fixture join is a conformance test, not admission
      // for every daily business request.
      return { token, keyRing: local.keyRing, identityIssuer: LOCAL_IDENTITY_ISSUER,
        trustPolicy: LOCAL_SANDBOX_PRINCIPAL_TRUST_POLICY, database: local.database };
    } catch (error) {
      if (error instanceof JenfuPrincipalRequestError) {
        if (error.code === "principal_dependency_unavailable") {
          reportLocalPrincipalDiagnostic("principal_request_input", error);
        }
        throw error;
      }
      reportLocalPrincipalDiagnostic("principal_request_input", error);
      throw new JenfuPrincipalRequestError("principal_dependency_unavailable");
    }
  }
  if (tokenIdentityIssuer === LOCAL_IDENTITY_ISSUER) throw new JenfuPrincipalRequestError("auth_session_invalid");
  return {
    token, keyRing: getPlatformSessionKeyRing(),
    identityIssuer: getJenfuIdentityConfig().identityIssuer,
    trustPolicy: getGoogleWorkspaceMfaTrustPolicy(),
    database: getAsyncDatabaseClient()
  };
}

export function principalRequestFailure(error: unknown): Response {
  // The verified request guard preserves evaluator errors. Published denial
  // must retain the entitlement taxonomy instead of being called an outage.
  // Only this typed producer/consumer error is eligible, never a raw code field.
  if (error instanceof JenfuEntitlementRepositoryError) {
    return jenfuEntitlementFailureResponse(error.code);
  }
  const dependency = !(error instanceof JenfuPrincipalRequestError) ||
    error.code === "principal_dependency_unavailable";
  if (dependency) reportLocalPrincipalDiagnostic("principal_http_boundary", error);
  return Response.json({ code: dependency ? "principal_dependency_unavailable" : "auth_session_invalid" },
    { status: dependency ? 503 : 401, headers: { "cache-control": "no-store" } });
}
