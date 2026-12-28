import { describe, expect, it, vi } from "vitest";
import { principalAssurancePolicyHash } from "@/lib/jenfu-principal-assurance";
import { issueJenfuPrincipalSession, verifyJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { hashJenfuPrincipalSessionId } from "@/lib/jenfu-principal-session-registry";
import { withVerifiedJenfuPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { principalRequestFailure } from "@/lib/jenfu-principal-http";
import { JenfuPrincipalAccountError } from "@/lib/jenfu-principal-account-repository";
import { JenfuPrincipalAdmissionError } from "@/lib/jenfu-principal-admission-repository";
import type { AsyncDatabaseClient, AsyncDatabaseTransactionOptions } from "@/lib/db-async-provider";
import { evaluatePrincipalResourcePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import type { PrincipalSessionPermissions } from "@/lib/principal-session-permission-snapshot";

const now = 1_800_000_000;
const ring = { issuer: "https://pdm.example.test", audience: "ai-pdm",
  currentKeyId: "current", keys: { current: "a".repeat(40) } };
const trustPolicy = { enabled: true, domains: ["jenfu.com.tw"], allowAal1PrivilegedPilot: false };
const token = issueJenfuPrincipalSession({
  principalId: "principal-one", employeeId: "employee-one",
  identityIssuer: "https://issuer.example.test", identitySubject: "subject-one",
  authEpoch: 0, accountLifecycleVersion: 3, profileVersion: 2,
  companyId: "company-one", authenticatedAt: now - 100,
  assuranceLevel: "aal1", secondFactor: null,
  assurancePolicyHash: principalAssurancePolicyHash(trustPolicy), maxAgeSeconds: 600
}, ring, now);
const claims = verifyJenfuPrincipalSession(token, ring, { nowSeconds: now });
const aal1Token = issueJenfuPrincipalSession({
  principalId: claims.principalId, employeeId: claims.employeeId,
  identityIssuer: claims.identityIssuer, identitySubject: claims.identitySubject,
  authEpoch: claims.authEpoch, accountLifecycleVersion: claims.accountLifecycleVersion,
  profileVersion: claims.profileVersion, companyId: claims.companyId,
  authenticatedAt: claims.authenticatedAt, assuranceLevel: "aal1", secondFactor: null,
  assurancePolicyHash: claims.assurancePolicyHash, maxAgeSeconds: 600
}, ring, now);
const aal1Claims = verifyJenfuPrincipalSession(aal1Token, ring, { nowSeconds: now });
const request = (client: AsyncDatabaseClient, policy = trustPolicy) =>
  withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
    identityIssuer: claims.identityIssuer, trustPolicy: policy, database: client, nowSeconds: now },
  async (_transaction, verified) => verified);

it("checks central login in the same statement and resolves scoped permissions locally", async () => {
  vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED", "1");
  vi.stubEnv("PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED", "1");
  const permissions: PrincipalSessionPermissions = {
    version: 1, resolutionVersion: 2, sourceVersion: "source-4", assignmentVersion: 4, assignmentVersionId: "assignment-version-4",
    catalogVersion: "catalog-4", employeeName: null, scopes: [["project", "p-denied"], ["global", null]],
    permissions: { "action:numbering.draft.update": [[0, false, "rd", "deny"], [1, true, "rd", "allow"]] }
  };
  const queryOne = vi.fn(async (_sql: string) => ({ pdm_user_id: "profile-one", permission_snapshot: permissions }));
  const snapshot = { kind: "postgres", queryOne, execute: vi.fn(), query: vi.fn() };
  const input = { token, keyRing: ring, identityIssuer: claims.identityIssuer, trustPolicy,
    database: { kind: "postgres", transaction: async (callback: (client: typeof snapshot) => unknown) =>
      callback(snapshot) } as unknown as AsyncDatabaseClient,
    nowSeconds: now };
  try {
    const result = await withVerifiedJenfuPrincipalRequest(input, async (client, verified) => {
      const requested = [{ permissionKind: "action" as const, permissionCode: "numbering.draft.update" }];
      return Promise.all(["p-denied", "p-allowed"].map(projectCode =>
        evaluatePrincipalResourcePermissionsInSnapshot(client, verified, requested, { projectCode })));
    }, { readOnly: false });
    expect(result[0][0]).toMatchObject({ allowed: true, assignmentId: "allow", publishedAssignmentVersion: 4 });
    expect(result[1][0]).toMatchObject({ allowed: true, assignmentId: "allow", publishedAssignmentVersion: 4 });
    expect(queryOne).toHaveBeenCalledOnce();
    expect(queryOne.mock.calls[0][0]).toContain("FOR SHARE OF session");
    expect(queryOne.mock.calls[0][0]).toContain("permission_snapshot->>'version'='1'");
    expect(queryOne.mock.calls[0][0]).toContain("permission_snapshot->>'resolutionVersion'='2'");
    expect(queryOne.mock.calls[0][0]).toContain("session.permission_snapshot->>'verifiedAiLoginSource'");
    expect(queryOne.mock.calls[0][0]).toContain("platform_contract.login_active_v1(session.principal_id, session.principal_auth_epoch,");
    expect(queryOne.mock.calls[0][0]).not.toMatch(/orgmaster_contract/u);
    expect(snapshot.query).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

it("rejects the same v2 administrator token after its local session is revoked", async () => {
  vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED", "1");
  vi.stubEnv("PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED", "1");
  let revoked = false;
  const permissions: PrincipalSessionPermissions = {
    version: 1, resolutionVersion: 2, sourceVersion: "v2", assignmentVersion: 2,
    assignmentVersionId: "publication-two", catalogVersion: "catalog-current",
    employeeName: null, scopes: [["global", null]],
    applicationAdministrator: [0, true, "application_system_admin", "grant-v2"],
    permissions: {}
  };
  const queryOne = vi.fn(async (_sql: string) => revoked ? null
    : { pdm_user_id: "profile-one", permission_snapshot: permissions });
  const dbClient = { kind: "postgres", queryOne, execute: vi.fn(), query: vi.fn() };
  const input = { token, keyRing: ring, identityIssuer: claims.identityIssuer, trustPolicy,
    database: { kind: "postgres", transaction: async (callback: (transactionClient: typeof dbClient) => unknown) =>
      callback(dbClient) } as unknown as AsyncDatabaseClient, nowSeconds: now };
  try {
    await expect(withVerifiedJenfuPrincipalRequest(input, async (_snapshot, verified) =>
      evaluatePrincipalResourcePermissionsInSnapshot(_snapshot, verified,
        [{ permissionKind: "action", permissionCode: "settings.admin_matrix" }], {})))
      .resolves.toMatchObject([{ allowed: true, assignmentId: "grant-v2" }]);
    revoked = true;
    await expect(withVerifiedJenfuPrincipalRequest(input, async () => "should-not-run"))
      .rejects.toMatchObject({ code: "auth_session_invalid" });
    expect(queryOne.mock.calls[1][0]).toContain("session.revoked_at IS NULL");
    expect(dbClient.query).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

function database(overrides: Record<string, unknown> = {}) {
  const currentClaims = (overrides.claims ?? claims) as typeof claims;
  const observed: { queries: string[]; options?: AsyncDatabaseTransactionOptions; inTransaction: boolean } = { queries: [], inTransaction: false };
  const client = {
    kind: "postgres",
    execute: async () => undefined,
    query: async (sql: string) => {
      observed.queries.push(sql);
      if (sql.includes("read_ai_pdm_active_principal_") && overrides.typedReadError) throw overrides.typedReadError;
      if (sql.includes("read_ai_pdm_active_principal_")) return overrides.typed === undefined ? [{
        contract_version: "organization.active-principal.v1", principal_issuer: claims.identityIssuer,
        principal_subject: claims.identitySubject, principal_id: claims.principalId,
        employee_id: claims.employeeId, employee_status: "active", account_type: "human_privileged",
        mapping_version: 3, published_at: "2026-09-24T12:00:00.000Z"
      }] : overrides.typed;
      if (sql.includes("v_ai_pdm_entitlement_authority_v1")) return [{
        contract_version: "jenfu.platform-entitlement.v1", application_id: "ai-pdm",
        authority_source: "orgmaster_authority", authority_version: 1,
        employee_id: claims.employeeId, updated_at: "2026-09-24T12:00:00.000Z",
        operation_id: null
      }];
      if (sql.includes("transaction_timestamp()")) return [{
        decision_at: new Date(now * 1000).toISOString()
      }];
      if (sql.includes("read_ai_pdm_principal_effective_grants_v6")) return overrides.assignments ?? [{
        contract_version: "jenfu.orgmaster.ai-pdm-principal-grants.v6",
        assignment_version_id: "version-one", assignment_version: 1,
        assignment_id: "assignment-one", grant_kind: "direct", delegation_id: null,
        application_id: "ai-pdm", principal_id: claims.principalId,
        employee_id: claims.employeeId, subject_kind: "employee", target_principal_id: null,
        stable_role_id: overrides.privileged ? "role-rd-manager" : "role-rd",
        role_code: overrides.privileged ? "rd_manager" : "rd",
        catalog_version: "catalog-one", scope_kind: "workspace", scope_key: "company-one",
        valid_from: "2026-09-24T00:00:00.000Z", valid_until: null,
        published_at: "2026-09-24T00:00:00.000Z"
      }];
      throw new Error("unexpected query");
    },
    queryOne: async (sql: string, params?: Record<string, unknown>) => {
      observed.queries.push(sql);
      if (sql.includes("FROM ai_pdm_core.principal_accounts") && overrides.accountReadError) {
        throw overrides.accountReadError;
      }
      if (sql.includes("read_principal_auth_state_v3")) return overrides.epoch === undefined
        ? { principal_id: claims.principalId, auth_epoch: 0, revoked_before: null } : overrides.epoch;
      if (sql.includes("FROM ai_pdm_core.principal_accounts")) return overrides.account === undefined ? {
        principal_id: claims.principalId, pdm_user_id: "profile-one", employee_id: claims.employeeId,
        account_type: "human_privileged", company_id: claims.companyId,
        lifecycle_version: 3, profile_version: 2, account_status: "active",
        system_role_enabled: true, minimum_assurance: "aal1", session_invalid_before: null, login_state: "ACTIVE"
      } : overrides.account;
      if (sql.includes("FROM ai_pdm_core.principal_session_records")) {
        expect(currentClaims.version).toBe(2);
        expect(params?.sessionIdHash).toBe(hashJenfuPrincipalSessionId(currentClaims.sessionId));
        return overrides.session === undefined ? {
          principal_id: claims.principalId, principal_auth_epoch: 0,
          lifecycle_version: 3, profile_version: 2,
          authenticated_at: new Date(currentClaims.authenticatedAt * 1000),
          issued_at: new Date(currentClaims.issuedAt * 1000),
          expires_at: currentClaims.expiresAt === null ? null : new Date(currentClaims.expiresAt * 1000), revoked_at: null,
          session_persistence: "bounded", authorization_valid_until: null,
          assurance_level: currentClaims.assuranceLevel,
          assurance_policy_hash: currentClaims.assurancePolicyHash
        } : overrides.session;
      }
      if (sql.includes("FROM ai_pdm_core.users profile")) return overrides.profile === undefined
        ? { id: "profile-one", company_id: "company-one" } : overrides.profile;
      throw new Error("unexpected query");
    },
    transaction: async (fn: (tx: AsyncDatabaseClient) => unknown, options: AsyncDatabaseTransactionOptions) => {
      observed.options = options;
      observed.inTransaction = true;
      try { return await fn(client as never); }
      finally { observed.inTransaction = false; }
    }
  };
  return { client: client as never as AsyncDatabaseClient, observed };
}

describe("DEV-121 principal request verification", () => {
  it("uses one read-only snapshot and does not authorize from the old user role/status", async () => {
    const { client, observed } = database();
    const result = await request(client);
    expect(result.session.principalId).toBe("principal-one");
    expect(result.session).not.toHaveProperty("localPrincipalId");
    expect(result.profile).toEqual({ pdmUserId: "profile-one", companyId: "company-one" });
    expect(observed.options).toEqual({ isolationLevel: "repeatable_read", readOnly: true });
    expect(observed.queries.join("\n")).not.toContain("firebase_platform_principals");
    expect(observed.queries.join("\n")).not.toContain("user_role_assignments");
    expect(observed.queries.join("\n")).not.toContain("principal_role_assignments");
    expect(observed.queries.join("\n")).not.toContain("profile.role");
    expect(observed.queries.join("\n")).toContain("owner.company_id=profile.company_id");
    expect(observed.queries.join("\n")).toContain("FROM ai_pdm_core.principal_accounts account");
    expect(observed.queries.join("\n")).not.toContain("principal_identity_cutovers");
    expect(observed.queries.join("\n")).not.toContain("user_company_memberships");
  });

  it("fails closed on stale canonical epoch, missing typed source and a bad local link", async () => {
    for (const override of [
      { epoch: { principal_id: "principal-one", auth_epoch: 1, revoked_before: null } },
      { typed: [] },
      { account: null },
      { profile: null }
    ]) {
      await expect(request(database(override).client))
        .rejects.toThrow();
    }
  });

  it.each(["suspended", "expired", "offboarded", "system_role_disabled"])(
    "returns invalid-session HTTP 401 for a validated %s account without entering authorization", async state => {
      const { client } = database({ account: {
        principal_id: claims.principalId, pdm_user_id: "profile-one", employee_id: claims.employeeId,
        account_type: "human_privileged", company_id: claims.companyId,
        lifecycle_version: 4, profile_version: 2,
        account_status: state === "system_role_disabled" ? "active" : state,
        system_role_enabled: false, minimum_assurance: "aal1", session_invalid_before: new Date(now * 1000), login_state: "DISABLED"
      }, session: { revoked_at: new Date(now * 1000) } });
      const effect = vi.fn(async () => "must_not_run");
      const failure = await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
        identityIssuer: claims.identityIssuer, trustPolicy, database: client, nowSeconds: now }, effect)
        .then(() => { throw new Error("inactive account admitted"); }, error => error);
      const response = principalRequestFailure(failure);
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ code: "auth_session_invalid" });
      expect(effect).not.toHaveBeenCalled();
    });

  it.each([null, { principal_id: claims.principalId, account_status: "suspended" }])(
    "keeps missing or malformed inactive metadata as HTTP 503", async account => {
      const effect = vi.fn(async () => "must_not_run");
      const failure = await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
        identityIssuer: claims.identityIssuer, trustPolicy, database: database({ account }).client, nowSeconds: now }, effect)
        .then(() => { throw new Error("malformed account admitted"); }, error => error);
      const response = principalRequestFailure(failure);
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toEqual({ code: "principal_dependency_unavailable" });
      expect(effect).not.toHaveBeenCalled();
    });

  it("keeps a query failure HTTP 503 even when the session registry is revoked", async () => {
    const { client } = database({ session: { revoked_at: new Date(now * 1000) },
      accountReadError: new Error("private database failure") });
    const effect = vi.fn(async () => "must_not_run");
    const failure = await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy, database: client, nowSeconds: now }, effect)
      .then(() => { throw new Error("database failure admitted"); }, error => error);
    expect(principalRequestFailure(failure).status).toBe(503);
    expect(effect).not.toHaveBeenCalled();
  });

  it.each([
    [{ typed: [] }, 401],
    [{ typedReadError: new Error("private directory query failure") }, 503],
    [{ typed: [{}, {}] }, 503],
    [{ typed: [{ contract_version: "malformed" }] }, 503]
  ])("classifies known producer inactivity separately from failed or ambiguous reads", async (override, status) => {
    const effect = vi.fn(async () => "must_not_run");
    const failure = await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy,
      database: database(override as Record<string, unknown>).client, nowSeconds: now }, effect)
      .then(() => { throw new Error("ineligible producer admitted"); }, error => error);
    expect(principalRequestFailure(failure).status).toBe(status);
    expect(effect).not.toHaveBeenCalled();
  });

  it("rejects a session minted under the retired assurance policy before authorization reads", async () => {
    const oldPolicyToken = issueJenfuPrincipalSession({
      principalId: claims.principalId, employeeId: claims.employeeId,
      identityIssuer: claims.identityIssuer, identitySubject: claims.identitySubject,
      authEpoch: claims.authEpoch, accountLifecycleVersion: claims.accountLifecycleVersion,
      profileVersion: claims.profileVersion, companyId: claims.companyId,
      authenticatedAt: claims.authenticatedAt, assuranceLevel: "aal1", secondFactor: null,
      assurancePolicyHash: "b".repeat(64), maxAgeSeconds: 600
    }, ring, now);
    const { client, observed } = database();
    await expect(withVerifiedJenfuPrincipalRequest({ token: oldPolicyToken, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy, database: client, nowSeconds: now },
    async () => "must_not_run")).rejects.toMatchObject({ code: "auth_session_invalid" });
    expect(observed.queries).toHaveLength(0);
  });

  it("runs the permission callback in the same read-only snapshot after admission", async () => {
    const { client, observed } = database();
    const result = await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy, database: client, nowSeconds: now },
    async (transaction, verified) => {
      expect(transaction).toBe(client);
      expect(observed.inTransaction).toBe(true);
      expect(verified.session.principalId).toBe(claims.principalId);
      expect(verified.profile.pdmUserId).toBe("profile-one");
      return "permission_decision_from_same_snapshot";
    });
    expect(result).toBe("permission_decision_from_same_snapshot");
    expect(observed.options).toEqual({ isolationLevel: "repeatable_read", readOnly: true });
  });

  it("can keep a principal-owned command in one repeatable-read write transaction", async () => {
    const { client, observed } = database();
    const result = await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy, database: client, nowSeconds: now },
    async (transaction, verified) => {
      expect(transaction).toBe(client);
      expect(observed.inTransaction).toBe(true);
      return verified.session.principalId;
    }, { readOnly: false });
    expect(result).toBe("principal-one");
    expect(observed.options).toEqual({ isolationLevel: "repeatable_read", readOnly: false });
  });

  it("can bind a principal owner command to one serializable write transaction", async () => {
    const { client, observed } = database();
    const result = await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy, database: client, nowSeconds: now },
    async (_transaction, verified) => verified.session.principalId,
    { readOnly: false, isolationLevel: "serializable" });
    expect(result).toBe("principal-one");
    expect(observed.options).toEqual({ isolationLevel: "serializable", readOnly: false });
  });

  it("allows the policy apply fence to refresh statements in one read-committed write transaction", async () => {
    const { client, observed } = database();
    await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy, database: client, nowSeconds: now },
    async () => undefined, { readOnly: false, isolationLevel: "read_committed" });
    expect(observed.options).toEqual({ isolationLevel: "read_committed", readOnly: false });
  });

  it("keeps a permission evaluator's explicit denial distinct from an unavailable dependency", async () => {
    const denied = new Error("permission_denied");
    await expect(withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy, database: database().client, nowSeconds: now },
    async () => { throw denied; })).rejects.toBe(denied);
  });

  it.each([new JenfuPrincipalAccountError("principal_account_inactive"),
    new JenfuPrincipalAdmissionError("principal_not_active", 403)])(
    "preserves a command's same-snapshot typed inactive denial as HTTP 401", async inactive => {
    const failure = await withVerifiedJenfuPrincipalRequest({ token, keyRing: ring,
      identityIssuer: claims.identityIssuer, trustPolicy, database: database().client, nowSeconds: now },
    async () => { throw inactive; }, { readOnly: false })
      .then(() => { throw new Error("inactive command admitted"); }, error => error);
    expect(principalRequestFailure(failure).status).toBe(401);
    });

  it("admits AAL1 for privileged accounts but denies a zero-grant snapshot explicitly", async () => {
    const input = { token: aal1Token, keyRing: ring, identityIssuer: claims.identityIssuer,
      trustPolicy, nowSeconds: now };
    const high = database({ claims: aal1Claims, privileged: true });
    await expect(withVerifiedJenfuPrincipalRequest({ ...input, database: high.client },
      async () => "allowed_to_continue_to_permission_decision"))
      .resolves.toBe("allowed_to_continue_to_permission_decision");
    const noGrant = database({ claims: aal1Claims, assignments: [] });
    const protectedEffect = vi.fn(async () => "must_not_run");
    await expect(withVerifiedJenfuPrincipalRequest({ ...input, database: noGrant.client }, protectedEffect))
      .rejects.toMatchObject({ code: "permission_not_granted" });
    expect(protectedEffect).not.toHaveBeenCalled();
  });
});


it("normalizes only verified authentication and account-version data for durable consent",async()=>{
  const {client}=database();const verified=await request(client as AsyncDatabaseClient);
  expect(verified.session.authenticatedAt).toBe(new Date(claims.authenticatedAt*1000).toISOString());
  expect(verified.session.accountLifecycleVersion).toBe(claims.accountLifecycleVersion);
  expect(verified.session).not.toHaveProperty("token");
});
