import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-error";
import type { GoogleWorkspaceMfaTrustPolicy } from "@/lib/auth-config";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { JenfuAuthEpochRepository } from "@/lib/jenfu-auth-epoch-repository";
import { JenfuPrincipalAccountError, JenfuPrincipalAccountRepository } from "@/lib/jenfu-principal-account-repository";
import { JenfuPrincipalAdmissionError, JenfuPrincipalAdmissionRepository } from "@/lib/jenfu-principal-admission-repository";
import { principalAssurancePolicyHash } from "@/lib/jenfu-principal-assurance";
import { validatePrincipalPublishedGrantSnapshot } from "@/lib/jenfu-principal-published-grant-validation";
import { JenfuEntitlementRepositoryError } from "@/lib/repositories/jenfu-entitlement-repository";
import { verifyJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { JenfuPrincipalSessionRegistry } from "@/lib/jenfu-principal-session-registry";
import { LOCAL_HOST_ISSUER } from "@/lib/local-host";
import type { PlatformSessionKeyRing } from "@/lib/platform-session-v2";
import { reportLocalPrincipalDiagnostic } from "@/lib/local-principal-diagnostics";
import { LOCAL_IDENTITY_ISSUER } from "../../contracts/local-principal-sandbox/v1/protocol.mjs";
import { isLocalTestAdminRequestInput, withVerifiedLocalTestAdminRequest } from "@/lib/local-test-admin";
import { principalPermissionSnapshotsEnabled, type PrincipalSessionPermissions } from "@/lib/principal-session-permission-snapshot";
import type { JenfuPrincipalSessionClaims } from "@/lib/jenfu-principal-session";

export { JenfuPrincipalRequestError };

function knownInactivePrincipal(error: unknown): boolean {
  return (error instanceof JenfuPrincipalAccountError && error.code === "principal_account_inactive") ||
    (error instanceof JenfuPrincipalAdmissionError && error.code === "principal_not_active" && error.httpStatus === 403);
}

export type VerifiedJenfuPrincipalAppSession = {
  contractVersion: "jenfu.ai-pdm-session.v2" | "jenfu.ai-pdm-session.v3";
  appId: "ai-pdm";
  sessionId: string;
  identityIssuer: string;
  identitySubject: string;
  principalId: string;
  employeeId: string;
  authEpoch: number;
  profileVersion: number;
  accountLifecycleVersion: number;
  authenticatedAt: string;
  issuedAt: string;
  expiresAt: string | null;
  authorizationValidUntil?: string | null;
  persistence?: "local-unbounded";
  policyVersion?: "jenfu.local-session-policy.v1";
  assuranceLevel: "aal1" | "aal2";
};

export type PrincipalRequestInput = {
  token: string;
  keyRing: PlatformSessionKeyRing;
  identityIssuer: string;
  trustPolicy: GoogleWorkspaceMfaTrustPolicy;
  database: AsyncDatabaseClient;
  nowSeconds?: number;
};

export type VerifiedPrincipalRequest = {
  profile: { pdmUserId: string; companyId: string };
  session: VerifiedJenfuPrincipalAppSession;
  permissions?: PrincipalSessionPermissions;
};

function principalSession(claims: JenfuPrincipalSessionClaims): VerifiedJenfuPrincipalAppSession {
  return {
    contractVersion: claims.contractVersion,
    appId: "ai-pdm",
    sessionId: claims.sessionId,
    identityIssuer: claims.identityIssuer,
    identitySubject: claims.identitySubject,
    principalId: claims.principalId,
    employeeId: claims.employeeId,
    authEpoch: claims.authEpoch,
    profileVersion: claims.profileVersion,
    accountLifecycleVersion: claims.accountLifecycleVersion,
    authenticatedAt: new Date(claims.authenticatedAt * 1000).toISOString(),
    issuedAt: new Date(claims.issuedAt * 1000).toISOString(),
    expiresAt: claims.expiresAt === null ? null : new Date(claims.expiresAt * 1000).toISOString(),
    authorizationValidUntil: claims.version === 3 && claims.authorizationValidUntil !== null
      ? new Date(claims.authorizationValidUntil * 1000).toISOString() : null,
    ...(claims.version === 3 ? { persistence: claims.persistence, policyVersion: claims.policyVersion } : {}),
    assuranceLevel: claims.assuranceLevel
  };
}

/** Keep principal admission and the eventual permission/resource decision in one snapshot. */
export async function withVerifiedJenfuPrincipalRequest<TResult>(
  input: PrincipalRequestInput,
  evaluate: (client: AsyncDatabaseClient, verified: VerifiedPrincipalRequest) => Promise<TResult>,
  options: { readOnly?: boolean; isolationLevel?: "read_committed" | "repeatable_read" | "serializable";
    lockRolePolicyCatalog?: boolean } = {}
): Promise<TResult> {
  if (isLocalTestAdminRequestInput(input)) {
    return withVerifiedLocalTestAdminRequest(input, evaluate, options);
  }
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  let claims;
  try {
    claims = verifyJenfuPrincipalSession(input.token, input.keyRing, { nowSeconds });
  } catch {
    throw new JenfuPrincipalRequestError("auth_session_invalid");
  }
  if (claims.identityIssuer !== input.identityIssuer ||
    claims.assurancePolicyHash !== principalAssurancePolicyHash(input.trustPolicy) ||
    input.database.kind !== "postgres") {
    throw new JenfuPrincipalRequestError("auth_session_invalid");
  }
  if (claims.version === 3 && ((claims.identityIssuer !== LOCAL_HOST_ISSUER &&
    claims.identityIssuer !== input.identityIssuer) ||
    claims.localMode !== process.env.PDM_LOCAL_HOST_MODE ||
    claims.localOrigin !== process.env.PDM_PUBLIC_BASE_URL ||
    input.keyRing.issuer !== `ai-pdm-local-host:${claims.localMode}:${claims.localOrigin}`)) {
    throw new JenfuPrincipalRequestError("auth_session_invalid");
  }

  let evaluatorError: unknown;
  try {
    return await input.database.transaction(async (client) => {
      let verified: VerifiedPrincipalRequest;
      try {
        await client.execute("SET LOCAL statement_timeout = '5s'");
        await client.execute("SET LOCAL lock_timeout = '2s'");
        if (principalPermissionSnapshotsEnabled()) {
          if (options.lockRolePolicyCatalog) {
            await client.query("SELECT ai_pdm_core.lock_role_policy_catalog_v1()");
          }
          const local = await new JenfuPrincipalSessionRegistry(client).readPermissions(claims, options.readOnly === false);
          if (!local) throw new JenfuPrincipalRequestError("auth_session_invalid");
          verified = {
            profile: { pdmUserId: local.pdmUserId, companyId: claims.companyId },
            permissions: local.permissions, session: principalSession(claims)
          };
        } else {
          if (options.readOnly === false && process.env.PDM_SESSION_REVOCATION_ENABLED === "1" &&
              !await new JenfuPrincipalSessionRegistry(client).lockForCommand(claims)) {
            throw new JenfuPrincipalRequestError("auth_session_invalid");
          }
          const typed = await new JenfuPrincipalAdmissionRepository(client)
            .requireActiveTypedPrincipal(claims.identityIssuer, claims.identitySubject);
          const state = await new JenfuAuthEpochRepository(client)
            .readCanonicalPrincipalState(claims.principalId);
          const account = await new JenfuPrincipalAccountRepository(client)
            .requireActive(claims.principalId);
          const registered = await new JenfuPrincipalSessionRegistry(client)
            .isActive(claims, nowSeconds * 1000);
          // The historical PDM user row is a domain profile, never a role or
          // lifecycle authority for a principal session.
          const profile = await client.queryOne<{ id: string; company_id: string }>(`
            SELECT profile.id,profile.company_id
            FROM ai_pdm_core.users profile
            JOIN ai_pdm_core.principal_accounts owner
              ON owner.pdm_user_id=profile.id AND owner.company_id=profile.company_id
             AND owner.principal_id=:principalId
            WHERE profile.id=:pdmUserId AND profile.company_id=:companyId
          `, { pdmUserId: account.pdmUserId, companyId: account.companyId,
            principalId: account.principalId });

          if (typed.principalId !== claims.principalId || typed.employeeId !== claims.employeeId ||
            typed.accountType !== account.accountType || account.employeeId !== claims.employeeId ||
            account.companyId !== claims.companyId ||
            account.lifecycleVersion !== claims.accountLifecycleVersion ||
            account.profileVersion !== claims.profileVersion ||
            state.authEpoch !== claims.authEpoch || !registered ||
            !profile || profile.id !== account.pdmUserId || profile.company_id !== account.companyId) {
            throw new JenfuPrincipalRequestError("auth_session_invalid");
          }
          if (state.revokedBefore && claims.authenticatedAt * 1000 <= Date.parse(state.revokedBefore)) {
            throw new JenfuPrincipalRequestError("auth_epoch_stale");
          }
          if (account.sessionInvalidBefore &&
              claims.issuedAt * 1000 <= Date.parse(account.sessionInvalidBefore)) {
            throw new JenfuPrincipalRequestError("auth_session_invalid");
          }
          await validatePrincipalPublishedGrantSnapshot(client, {
            principalId: claims.principalId, employeeId: claims.employeeId,
            identityIssuer: claims.identityIssuer, identitySubject: claims.identitySubject
          });
          verified = { profile: { pdmUserId: profile.id, companyId: profile.company_id }, session: principalSession(claims) };
        }
      } catch (error) {
        if (knownInactivePrincipal(error)) {
          throw new JenfuPrincipalRequestError("auth_session_invalid");
        }
        if (error instanceof JenfuPrincipalRequestError || error instanceof JenfuEntitlementRepositoryError) throw error;
        if (claims.identityIssuer === LOCAL_IDENTITY_ISSUER) {
          reportLocalPrincipalDiagnostic("principal_guard_state", error);
        }
        throw new JenfuPrincipalRequestError("principal_dependency_unavailable");
      }
      try { return await evaluate(client, verified); }
      catch (error) { evaluatorError = error; throw error; }
    }, { isolationLevel: options.isolationLevel ?? "repeatable_read",
      readOnly: options.readOnly !== false });
  } catch (error) {
    // Commands may repeat the owner-account check in this same transaction.
    // Preserve its typed admission denial at the public request boundary too.
    if (knownInactivePrincipal(error)) {
      throw new JenfuPrincipalRequestError("auth_session_invalid");
    }
    if (error === evaluatorError && error !== undefined) {
      if (claims.identityIssuer === LOCAL_IDENTITY_ISSUER) {
        reportLocalPrincipalDiagnostic("principal_guard_evaluator", error);
      }
      throw error;
    }
    if (error instanceof JenfuPrincipalRequestError || error instanceof JenfuEntitlementRepositoryError) throw error;
    if (claims.identityIssuer === LOCAL_IDENTITY_ISSUER) {
      reportLocalPrincipalDiagnostic("principal_guard_state", error);
    }
    throw new JenfuPrincipalRequestError("principal_dependency_unavailable");
  }
}
