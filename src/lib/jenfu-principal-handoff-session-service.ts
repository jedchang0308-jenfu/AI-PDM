import { randomUUID } from "node:crypto";
import type { GoogleWorkspaceMfaTrustPolicy } from "@/lib/auth-config";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { JenfuAuthEpochRepository } from "@/lib/jenfu-auth-epoch-repository";
import { JenfuPrincipalAccountError, JenfuPrincipalAccountRepository } from "@/lib/jenfu-principal-account-repository";
import { JenfuPrincipalAdmissionRepository } from "@/lib/jenfu-principal-admission-repository";
import { resolvePrincipalHandoffAssurance } from "@/lib/jenfu-principal-assurance";
import { validatePrincipalPublishedGrantSnapshot } from "@/lib/jenfu-principal-published-grant-validation";
import type { JenfuPrincipalHandoff } from "@/lib/jenfu-principal-handoff";
import { issueJenfuPrincipalSession, verifyJenfuPrincipalSession,
  type JenfuPrincipalSessionClaims } from "@/lib/jenfu-principal-session";
import { hashJenfuPrincipalSessionId, JenfuPrincipalSessionRegistry } from "@/lib/jenfu-principal-session-registry";
import { resolveJenfuTargetSessionExpiry } from "@/lib/jenfu-target-session-expiry";
import type { PlatformSessionKeyRing } from "@/lib/platform-session-v2";
import { createPrincipalSessionPermissions, principalPermissionSnapshotsEnabled } from "@/lib/principal-session-permission-snapshot";

/** No provider call or legacy UID/profile lookup occurs inside this transaction. */
export async function issueSessionForPrincipalHandoff(input: {
  handoff: JenfuPrincipalHandoff;
  database: AsyncDatabaseClient;
  expectedIdentityIssuer: string;
  keyRing: PlatformSessionKeyRing;
  trustPolicy: GoogleWorkspaceMfaTrustPolicy;
  nowMs?: number;
  verifiedAiLoginSource?: "portal" | "projed";
  expectedAssignmentVersion?: number;
  expectedMappingVersion?: number;
  localPersistence?: { mode: "standalone" | "integrated"; origin: string; source: "central-test" | "google" };
  replaceLocalSession?: JenfuPrincipalSessionClaims;
  /** Local-only owner projection, after native first-login admission and before signing. */
  synchronizeLocalAccountLifecycle?: (snapshot: AsyncDatabaseClient) => Promise<void>;
}) {
  const { handoff } = input;
  const nowMs = input.nowMs ?? Date.now();
  if (input.database.kind !== "postgres" || !Number.isSafeInteger(nowMs) ||
    handoff.identity.identityIssuer !== input.expectedIdentityIssuer) throw new Error("HANDOFF_INVALID");
  const authenticatedAt = Date.parse(handoff.authentication.authenticatedAt);
  const proofExpiresAt = Date.parse(handoff.expiresAt);
  if (!Number.isFinite(authenticatedAt) || authenticatedAt > nowMs + 60_000 ||
    !Number.isFinite(proofExpiresAt)) throw new Error("HANDOFF_INVALID");
  if (proofExpiresAt <= nowMs) throw new Error("HANDOFF_EXPIRED");
  if (input.localPersistence && (handoff.sourceSessionExpiresAt !== null ||
      process.env.NODE_ENV !== "development" ||
      process.env.PDM_LOCAL_HOST_MODE !== input.localPersistence.mode ||
      process.env.PDM_PUBLIC_BASE_URL !== input.localPersistence.origin ||
      !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):[0-9]+$/u.test(input.localPersistence.origin) ||
      input.localPersistence.mode !== "integrated" ||
      input.localPersistence.source === "central-test" && handoff.identity.identityIssuer !== "urn:jenfu:local-principal-sandbox" ||
      input.localPersistence.source === "google" &&
        (handoff.identity.identityIssuer !== input.expectedIdentityIssuer ||
          handoff.authentication.signInProvider !== "google.com" || !handoff.authentication.emailVerified))) {
    throw new Error("HANDOFF_LOCAL_PERSISTENCE_FORBIDDEN");
  }
  if (!input.localPersistence && handoff.sourceSessionExpiresAt === null) throw new Error("HANDOFF_SOURCE_EXPIRY_REQUIRED");
  if (input.replaceLocalSession && (process.env.PDM_LOCAL_HOST_MODE !== "integrated" ||
    input.keyRing.issuer !== `ai-pdm-local-host:integrated:${process.env.PDM_PUBLIC_BASE_URL}` ||
    input.replaceLocalSession.tokenIssuer !== input.keyRing.issuer)) {
    throw new Error("HANDOFF_LOCAL_SESSION_REPLACEMENT_FORBIDDEN");
  }
  if (input.synchronizeLocalAccountLifecycle !== undefined &&
    (typeof input.synchronizeLocalAccountLifecycle !== "function" ||
      handoff.identity.identityIssuer !== "urn:jenfu:local-principal-sandbox" ||
      handoff.issuer !== "urn:jenfu:local-principal-sandbox" ||
      process.env.NODE_ENV !== "development" || process.env.PDM_LOCAL_PRINCIPAL_SANDBOX !== "1" ||
      process.env.K_SERVICE || process.env.K_REVISION || process.env.FUNCTION_TARGET ||
      process.env.FUNCTION_NAME || process.env.FIREBASE_CONFIG)) {
    throw new Error("HANDOFF_LOCAL_PROJECTION_FORBIDDEN");
  }

  return input.database.transaction(async (snapshot) => {
    await snapshot.execute("SET LOCAL statement_timeout = '5s'");
    await snapshot.execute("SET LOCAL lock_timeout = '2s'");
    const typed = await new JenfuPrincipalAdmissionRepository(snapshot)
      .requireActiveTypedPrincipal(handoff.identity.identityIssuer, handoff.identity.identitySubject);
    if (input.expectedMappingVersion !== undefined && typed.mappingVersion !== input.expectedMappingVersion) throw new Error("STALE_HANDOFF");
    const state = await new JenfuAuthEpochRepository(snapshot)
      .readCanonicalPrincipalState(handoff.identity.principalId);
    const accountRepository = new JenfuPrincipalAccountRepository(snapshot);
    const barriers = [state.revokedBefore, handoff.authState.revokedBefore]
      .filter((value): value is string => value !== null).map(value => Date.parse(value));
    if (typed.principalId !== handoff.identity.principalId ||
      typed.employeeId !== handoff.identity.employeeId ||
      state.authEpoch !== handoff.authState.authEpoch ||
      barriers.some(cutoff => !Number.isFinite(cutoff) || authenticatedAt <= cutoff)) {
      throw new Error("STALE_HANDOFF");
    }
    // Both signed claim versions store whole seconds. Registry, command and
    // job checks bind exactly that instant. A later issuance cannot repair
    // an authentication that loses its ordering at this precision.
    const authenticatedSeconds = Math.floor(authenticatedAt / 1000);
    if (barriers.some(cutoff => authenticatedSeconds * 1000 <= cutoff)) {
      throw new Error("HANDOFF_REAUTH_REQUIRED");
    }
    let publishedGrantValidated = false;
    const usePermissions = principalPermissionSnapshotsEnabled();
    const sessionId = randomUUID();
    const sessionHash = hashJenfuPrincipalSessionId(sessionId);
    let account;
    let provisionAuthority: unknown;
    try {
      account = await accountRepository.requireActive(handoff.identity.principalId);
    } catch (error) {
      if (!(error instanceof JenfuPrincipalAccountError) || error.code !== "principal_account_missing") {
        throw error;
      }
      if (!usePermissions) {
        await validatePrincipalPublishedGrantSnapshot(snapshot, {
          identityIssuer: handoff.identity.identityIssuer,
          identitySubject: handoff.identity.identitySubject,
          principalId: handoff.identity.principalId,
          employeeId: handoff.identity.employeeId
        });
        publishedGrantValidated = true;
      }
      const provisionInput = {
        identityIssuer: typed.identityIssuer,
        identitySubject: typed.identitySubject,
        principalId: typed.principalId,
        employeeId: typed.employeeId,
        accountType: typed.accountType,
        mappingVersion: typed.mappingVersion,
        publishedAt: typed.publishedAt,
        verifiedEmail: handoff.authentication.email
      };
      if (usePermissions) {
        provisionAuthority = (await accountRepository.ensureFirstLogin(provisionInput, true, sessionHash)).authority;
        if (!provisionAuthority) throw new Error("PRINCIPAL_SESSION_AUTHORITY_INVALID");
      } else {
        await accountRepository.ensureFirstLogin(provisionInput);
      }
      account = await accountRepository.requireActive(handoff.identity.principalId);
    }
    if (typed.accountType !== account.accountType ||
      account.employeeId !== handoff.identity.employeeId) {
      throw new Error("STALE_HANDOFF");
    }
    const profile = await snapshot.queryOne<{ id: string; company_id: string }>(`
      SELECT profile.id,profile.company_id
      FROM ai_pdm_core.users profile
      JOIN ai_pdm_core.principal_accounts owner
        ON owner.pdm_user_id=profile.id AND owner.company_id=profile.company_id
       AND owner.principal_id=:principalId
      WHERE profile.id=:pdmUserId AND profile.company_id=:companyId
    `, { pdmUserId: account.pdmUserId, companyId: account.companyId,
      principalId: account.principalId });
    if (!profile || profile.id !== account.pdmUserId ||
      profile.company_id !== account.companyId) throw new Error("PRINCIPAL_PROFILE_INVALID");

    if (!publishedGrantValidated && !usePermissions) {
      await validatePrincipalPublishedGrantSnapshot(snapshot, {
        identityIssuer: handoff.identity.identityIssuer,
        identitySubject: handoff.identity.identitySubject,
        principalId: handoff.identity.principalId,
        employeeId: handoff.identity.employeeId
      });
    }
    if (input.synchronizeLocalAccountLifecycle) {
      // A new Principal must first pass the normal typed admission, published
      // grants and native provisioning. Project versions in this same native
      // transaction, then re-read the owner account before issuing any token.
      await input.synchronizeLocalAccountLifecycle(snapshot);
      account = await accountRepository.requireActive(handoff.identity.principalId);
      if (account.pdmUserId !== profile.id || account.companyId !== profile.company_id ||
        account.employeeId !== handoff.identity.employeeId || account.accountType !== typed.accountType) {
        throw new Error("STALE_HANDOFF");
      }
    }
    const assurance = resolvePrincipalHandoffAssurance({
      authentication: handoff.authentication, policy: input.trustPolicy
    });
    const permissionActor = {
      principalId: account.principalId, employeeId: account.employeeId,
      identityIssuer: handoff.identity.identityIssuer, identitySubject: handoff.identity.identitySubject,
      companyId: account.companyId, localPrincipalId: account.pdmUserId, sessionSchemaVersion: 2 as const
    };
    const permissions = usePermissions ? await createPrincipalSessionPermissions(snapshot, permissionActor,
      account.accountType, provisionAuthority, sessionHash) : null;
    if (input.expectedAssignmentVersion !== undefined &&
      permissions?.snapshot.assignmentVersion !== input.expectedAssignmentVersion) throw new Error("STALE_HANDOFF");
    // A proof may expire while the transaction is waiting on producer reads.
    // Test clocks stay fixed; production rechecks the wall clock before write.
    const issuanceNowMs = input.nowMs ?? Date.now();
    if (proofExpiresAt <= issuanceNowMs) throw new Error("HANDOFF_EXPIRED");
    const actualNowSeconds = Math.floor(issuanceNowMs / 1000);
    const barrierSeconds = account.sessionInvalidBefore === null
      ? actualNowSeconds : Math.max(actualNowSeconds, Math.floor(Date.parse(account.sessionInvalidBefore) / 1000) + 1);
    if (!Number.isSafeInteger(barrierSeconds) || barrierSeconds > actualNowSeconds + 1) {
      throw new Error("PRINCIPAL_SESSION_BARRIER_INVALID");
    }
    // Permission timing belongs to the immutable login snapshot. Only the
    // source login lifetime bounds this new session; existing signed bounds
    // remain enforced by the verifier/registry.
    const authorizationValidUntil = null;
    const maxExpiry = input.localPersistence ? Infinity
      : resolveJenfuTargetSessionExpiry(actualNowSeconds, handoff.sourceSessionExpiresAt!);
    if (barrierSeconds >= maxExpiry) throw new Error("HANDOFF_EXPIRED");
    const sessionInput = {
      sessionId,
      principalId: account.principalId, employeeId: account.employeeId,
      identityIssuer: handoff.identity.identityIssuer,
      identitySubject: handoff.identity.identitySubject,
      authEpoch: state.authEpoch,
      accountLifecycleVersion: account.lifecycleVersion,
      profileVersion: account.profileVersion,
      companyId: account.companyId,
      authenticatedAt: authenticatedSeconds,
      assuranceLevel: assurance.assuranceLevel,
      secondFactor: assurance.secondFactor,
      assurancePolicyHash: assurance.assurancePolicyHash
    };
    const token = issueJenfuPrincipalSession(input.localPersistence
      ? { ...sessionInput, localPersistence: { ...input.localPersistence, authorizationValidUntil } }
      : { ...sessionInput, maxAgeSeconds: maxExpiry - barrierSeconds }, input.keyRing, barrierSeconds);
    const claims = verifyJenfuPrincipalSession(token, input.keyRing, { nowSeconds: actualNowSeconds });
    try {
      const registry = new JenfuPrincipalSessionRegistry(snapshot);
      if (permissions) await registry.register(claims, input.verifiedAiLoginSource
        ? { ...permissions.snapshot, verifiedAiLoginSource: input.verifiedAiLoginSource }
        : permissions.snapshot);
      else await registry.register(claims);
      if (input.replaceLocalSession) await registry.revoke(input.replaceLocalSession, "local_login_replaced_session");
    } catch (error) {
      if (error instanceof Error && error.message === "AIPDM_PRINCIPAL_SESSION_ISSUANCE_BLOCKED") {
        throw new Error("STALE_HANDOFF");
      }
      throw error;
    }
    return { token, claims };
  }, { isolationLevel: "serializable" }).catch((error: unknown) => {
    // A publication may commit after this login read its source. The native
    // issuance row rejects that MVCC snapshot; request a fresh login rather
    // than retrying a consumed proof or returning an obsolete session.
    if (error && typeof error === "object" && "code" in error && error.code === "40001") {
      throw new Error("STALE_HANDOFF", { cause: error });
    }
    throw error;
  });
}
