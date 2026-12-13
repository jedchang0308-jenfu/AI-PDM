import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import vectors from "../../contracts/jenfu-sso-handoff/v2/conformance-vectors.json";
import { parseJenfuPrincipalHandoff } from "@/lib/jenfu-principal-handoff";

const mocks = vi.hoisted(() => ({
  typed: vi.fn(), state: vi.fn(), account: vi.fn(),
  ensureFirstLogin: vi.fn(), assignments: vi.fn(), register: vi.fn(),
  snapshotsEnabled: vi.fn(() => false), createPermissions: vi.fn()
}));
vi.mock("@/lib/principal-session-permission-snapshot", () => ({
  principalPermissionSnapshotsEnabled: mocks.snapshotsEnabled,
  createPrincipalSessionPermissions: mocks.createPermissions
}));
vi.mock("@/lib/jenfu-principal-admission-repository", () => ({
  JenfuPrincipalAdmissionRepository: class { requireActiveTypedPrincipal = mocks.typed; }
}));
vi.mock("@/lib/jenfu-auth-epoch-repository", () => ({
  JenfuAuthEpochRepository: class { readCanonicalPrincipalState = mocks.state; }
}));
vi.mock("@/lib/jenfu-principal-account-repository", () => ({
  JenfuPrincipalAccountError: class extends Error {
    constructor(readonly code: string) { super(code); this.name = "JenfuPrincipalAccountError"; }
  },
  JenfuPrincipalAccountRepository: class {
    requireActive = mocks.account;
    ensureFirstLogin = mocks.ensureFirstLogin;
  }
}));
vi.mock("@/lib/repositories/jenfu-entitlement-repository", () => ({
  JenfuEntitlementRepositoryError: class extends Error {
    constructor(readonly code: string) { super(code); this.name = "JenfuEntitlementRepositoryError"; }
  },
  JenfuEntitlementRepository: class {
    listEffectiveAssignments = mocks.assignments;
  }
}));
vi.mock("@/lib/jenfu-principal-session-registry", () => ({
  JenfuPrincipalSessionRegistry: class { register = mocks.register; },
  hashJenfuPrincipalSessionId: (sessionId: string) => sessionId
}));

import { issueSessionForPrincipalHandoff } from "@/lib/jenfu-principal-handoff-session-service";
import { JenfuPrincipalAccountError } from "@/lib/jenfu-principal-account-repository";

const nowMs = Date.parse(vectors.clock);
const handoff = parseJenfuPrincipalHandoff(vectors.valid, vectors.valid.issuer, nowMs);
const keyRing = { issuer: "ai-pdm-session", audience: "ai-pdm", currentKeyId: "current",
  keys: { current: "k".repeat(48) } };
const trustPolicy = { enabled: true, domains: ["example.test"], allowAal1PrivilegedPilot: false };
function assignment(roleCode: string) { return {
  contractVersion: "jenfu.orgmaster.ai-pdm-principal-grants.v6", applicationId: "ai-pdm",
  assignmentVersionId: "version-one", assignmentVersion: 1, assignmentId: "assignment-one",
  grantKind: "direct", delegationId: null,
  principalId: handoff.identity.principalId, employeeId: handoff.identity.employeeId,
  subjectKind: "employee", targetPrincipalId: null, stableRoleId: `role-${roleCode}`,
  roleCode, catalogVersion: "catalog-one", scopeKind: "workspace",
  scopeKey: "company-one", validFrom: "2026-09-24T00:00:00.000Z", validUntil: null,
  publishedAt: "2026-09-24T00:00:00.000Z"
}; }
const snapshot = { kind: "postgres", execute: vi.fn(async () => undefined),
  query: vi.fn(async () => [{ decision_at: vectors.clock }]),
  queryOne: vi.fn(async (_sql: string) => ({ id: "pdm-user-one", company_id: "company-one" })) };
const transaction = vi.fn(async (fn: (client: typeof snapshot) => Promise<unknown>) => fn(snapshot));
const database = { kind: "postgres", transaction } as never;
const base = { handoff, database, expectedIdentityIssuer: handoff.identity.identityIssuer,
  keyRing, trustPolicy, nowMs };

describe("DEV-121 principal handoff session issuance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.typed.mockReset();
    mocks.state.mockReset();
    mocks.account.mockReset();
    mocks.ensureFirstLogin.mockReset();
    mocks.assignments.mockReset();
    mocks.register.mockReset();
    mocks.typed.mockResolvedValue({ principalId: "principal-one", employeeId: "employee-one",
      accountType: "human_personal", identityIssuer: handoff.identity.identityIssuer,
      identitySubject: handoff.identity.identitySubject, mappingVersion: 1,
      publishedAt: "2026-09-24T00:00:00.000Z" });
    mocks.state.mockResolvedValue({ authEpoch: 0, revokedBefore: null });
    mocks.account.mockResolvedValue({ principalId: "principal-one", pdmUserId: "pdm-user-one",
      employeeId: "employee-one", accountType: "human_personal", companyId: "company-one",
      lifecycleVersion: 3, profileVersion: 2, minimumAssurance: "aal1", sessionInvalidBefore: null });
    mocks.assignments.mockResolvedValue([assignment("rd")]);
    mocks.ensureFirstLogin.mockResolvedValue({ created: true, pdmUserId: "pdm-user-one" });
    snapshot.queryOne.mockResolvedValue({ id: "pdm-user-one", company_id: "company-one" });
  });

  it("commits one principal-only session after exact producer and profile readback", async () => {
    const result = await issueSessionForPrincipalHandoff(base);
    expect(result.claims).toMatchObject({ principalId: "principal-one", employeeId: "employee-one",
      authEpoch: 0, companyId: "company-one", accountLifecycleVersion: 3, profileVersion: 2 });
    expect(result.claims).not.toHaveProperty("pdmUserId");
    expect(mocks.register).toHaveBeenCalledWith(result.claims);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "serializable" });
    expect(mocks.account).toHaveBeenCalledWith(handoff.identity.principalId);
    expect(snapshot.queryOne.mock.calls[0][0]).not.toContain("principal_identity_cutovers");
    expect(snapshot.queryOne.mock.calls[0][0]).toContain("owner.company_id=profile.company_id");
    expect(mocks.assignments).toHaveBeenCalledWith(expect.objectContaining({ principalId: "principal-one" }));
  });

  it("persists one permission snapshot without shortening the source login at a grant boundary", async () => {
    mocks.snapshotsEnabled.mockReturnValueOnce(true);
    const permissions = {
      version: 1, resolutionVersion: 2, sourceVersion: "4", assignmentVersion: 4, assignmentVersionId: "source-4",
      catalogVersion: "catalog-1", employeeName: null, scopes: [], permissions: {}
    };
    const nextExpiry = nowMs + 60_500;
    mocks.createPermissions.mockResolvedValueOnce({ snapshot: permissions, nextExpiry });
    const result = await issueSessionForPrincipalHandoff(base);
    expect(result.claims.expiresAt).toBe(Math.min(Math.floor(Date.parse(handoff.sourceSessionExpiresAt!) / 1000), Math.floor(nowMs / 1000) + 16 * 60 * 60));
    expect(result.claims.expiresAt).toBeGreaterThan(Math.floor(nextExpiry / 1000));
    expect(mocks.createPermissions).toHaveBeenCalledExactlyOnceWith(snapshot, expect.objectContaining({
      principalId: handoff.identity.principalId, employeeId: handoff.identity.employeeId
    }), "human_personal", undefined, result.claims.sessionId);
    expect(mocks.assignments).not.toHaveBeenCalled();
    expect(mocks.register).toHaveBeenCalledExactlyOnceWith(result.claims, permissions);
  });

  it("does not add a role deadline to a newly issued local persistent login", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PDM_LOCAL_HOST_MODE", "integrated");
    vi.stubEnv("PDM_PUBLIC_BASE_URL", "http://localhost:12020");
    try {
      mocks.snapshotsEnabled.mockReturnValueOnce(true);
      mocks.createPermissions.mockResolvedValueOnce({ snapshot: { version: 1, resolutionVersion: 2 }, nextExpiry: nowMs + 10_000 });
      const result = await issueSessionForPrincipalHandoff({ ...base,
        handoff: { ...handoff, sourceSessionExpiresAt: null },
        keyRing: { ...keyRing, issuer: "ai-pdm-local-host:integrated:http://localhost:12020" },
        localPersistence: { mode: "integrated", origin: "http://localhost:12020", source: "google" } });
      expect(result.claims).toMatchObject({ version: 3, expiresAt: null, authorizationValidUntil: null });
      expect(mocks.createPermissions).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllEnvs(); }
  });

  it("passes the authority returned by native first login into the session snapshot", async () => {
    const active = await mocks.account(handoff.identity.principalId);
    mocks.account.mockReset().mockRejectedValueOnce(new JenfuPrincipalAccountError("principal_account_missing"))
      .mockResolvedValueOnce(active);
    mocks.snapshotsEnabled.mockReturnValueOnce(true);
    const authority = { source_version: "4" };
    mocks.ensureFirstLogin.mockResolvedValueOnce({ authority });
    const permissionSnapshot = { version: 1, resolutionVersion: 2, sourceVersion: "4" };
    mocks.createPermissions.mockResolvedValueOnce({ snapshot: permissionSnapshot, nextExpiry: Infinity });
    const result = await issueSessionForPrincipalHandoff(base);
    expect(mocks.ensureFirstLogin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      principalId: handoff.identity.principalId, employeeId: handoff.identity.employeeId
    }), true, result.claims.sessionId);
    expect(mocks.createPermissions).toHaveBeenCalledExactlyOnceWith(snapshot,
      expect.objectContaining({ principalId: handoff.identity.principalId }), "human_personal", authority, result.claims.sessionId);
    expect(mocks.assignments).not.toHaveBeenCalled();
    expect(mocks.register).toHaveBeenCalledExactlyOnceWith(result.claims, permissionSnapshot);
  });

  it("requests a fresh handoff when publication blocks native issuance", async () => {
    mocks.snapshotsEnabled.mockReturnValueOnce(true);
    mocks.createPermissions.mockResolvedValueOnce({ snapshot: { version: 1, resolutionVersion: 2, sourceVersion: "3" } });
    mocks.register.mockRejectedValueOnce(new Error("AIPDM_PRINCIPAL_SESSION_ISSUANCE_BLOCKED"));
    await expect(issueSessionForPrincipalHandoff(base)).rejects.toThrow("STALE_HANDOFF");
    expect(mocks.createPermissions).toHaveBeenCalledTimes(1);
    expect(mocks.register).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it("does not retry a stale serializable login or return a token after its transaction aborts", async () => {
    transaction.mockRejectedValueOnce(Object.assign(new Error("could not serialize access"), { code: "40001" }));
    await expect(issueSessionForPrincipalHandoff(base)).rejects.toThrow("STALE_HANDOFF");
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it.each(["producer", "canonical"] as const)("requires fresh authentication for a same-second %s cutoff", async source => {
    const second = Date.parse(handoff.authentication.authenticatedAt);
    const cutoff = new Date(second + 500).toISOString();
    const proof = (offset: number) => ({ ...handoff,
      authentication: { ...handoff.authentication, authenticatedAt: new Date(second + offset).toISOString() },
      authState: { ...handoff.authState, revokedBefore: source === "producer" ? cutoff : null } });
    if (source === "canonical") mocks.state.mockResolvedValue({ authEpoch: 0, revokedBefore: cutoff });
    for (const offset of [0, 499, 500]) {
      await expect(issueSessionForPrincipalHandoff({ ...base, handoff: proof(offset) })).rejects.toThrow("STALE_HANDOFF");
    }
    for (const offset of [501, 577, 999]) {
      await expect(issueSessionForPrincipalHandoff({ ...base, handoff: proof(offset) })).rejects.toThrow("HANDOFF_REAUTH_REQUIRED");
    }
    expect(mocks.account).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
    const fresh = await issueSessionForPrincipalHandoff({ ...base, handoff: proof(1000) });
    expect(fresh.claims.authenticatedAt * 1000).toBe(second + 1000);
    expect(mocks.register).toHaveBeenCalledTimes(1);
  });

  it("rejects an unknown revocation cutoff before provisioning", async () => {
    mocks.state.mockResolvedValueOnce({ authEpoch: 0, revokedBefore: "invalid" });
    await expect(issueSessionForPrincipalHandoff(base)).rejects.toThrow("STALE_HANDOFF");
    expect(mocks.account).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it("rejects mismatched producer identity or epoch before session registration", async () => {
    mocks.typed.mockResolvedValueOnce({ principalId: "principal-other", employeeId: "employee-one", accountType: "human_personal" });
    await expect(issueSessionForPrincipalHandoff(base)).rejects.toThrow("STALE_HANDOFF");
    mocks.state.mockResolvedValueOnce({ authEpoch: 1, revokedBefore: null });
    await expect(issueSessionForPrincipalHandoff(base)).rejects.toThrow("STALE_HANDOFF");
    mocks.state.mockResolvedValueOnce({ authEpoch: 0, revokedBefore: handoff.authentication.authenticatedAt });
    await expect(issueSessionForPrincipalHandoff(base)).rejects.toThrow("STALE_HANDOFF");
    expect(mocks.ensureFirstLogin).not.toHaveBeenCalled();
    expect(mocks.assignments).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it.each(["principal_not_active", "principal_directory_unavailable"])(
    "does not provision or issue a session when the published identity lookup rejects with %s",
    async (code) => {
      mocks.typed.mockRejectedValueOnce(Object.assign(new Error(code), { code }));

      await expect(issueSessionForPrincipalHandoff(base)).rejects.toMatchObject({ code });

      expect(mocks.state).not.toHaveBeenCalled();
      expect(mocks.account).not.toHaveBeenCalled();
      expect(mocks.assignments).not.toHaveBeenCalled();
      expect(mocks.ensureFirstLogin).not.toHaveBeenCalled();
      expect(snapshot.queryOne).not.toHaveBeenCalled();
      expect(mocks.register).not.toHaveBeenCalled();
    }
  );

  it("does not read a profile or register a session when the account activation check denies", async () => {
    mocks.account.mockRejectedValueOnce(new JenfuPrincipalAccountError("principal_account_inactive"));
    await expect(issueSessionForPrincipalHandoff(base)).rejects.toThrow("principal_account_inactive");
    expect(snapshot.queryOne).not.toHaveBeenCalled();
    expect(mocks.ensureFirstLogin).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it("creates the missing local account only after a valid published grant, then issues the first session", async () => {
    const publishedAt = "2026-10-08T12:34:56.123456Z";
    mocks.typed.mockResolvedValueOnce({ principalId: "principal-one", employeeId: "employee-one",
      accountType: "human_personal", identityIssuer: handoff.identity.identityIssuer,
      identitySubject: handoff.identity.identitySubject, mappingVersion: 1, publishedAt });
    mocks.account
      .mockRejectedValueOnce(new JenfuPrincipalAccountError("principal_account_missing"))
      .mockResolvedValueOnce({ principalId: "principal-one", pdmUserId: "pdm-user-one",
        employeeId: "employee-one", accountType: "human_personal", companyId: "company-one",
        lifecycleVersion: 1, profileVersion: 1, minimumAssurance: "aal1", sessionInvalidBefore: null });

    const result = await issueSessionForPrincipalHandoff(base);

    expect(result.claims).toMatchObject({ principalId: "principal-one", employeeId: "employee-one",
      accountLifecycleVersion: 1, profileVersion: 1 });
    expect(mocks.assignments).toHaveBeenCalledOnce();
    expect(mocks.ensureFirstLogin).toHaveBeenCalledWith(expect.objectContaining({
      principalId: "principal-one", employeeId: "employee-one",
      identityIssuer: handoff.identity.identityIssuer,
      identitySubject: handoff.identity.identitySubject,
      publishedAt,
      verifiedEmail: handoff.authentication.email
    }));
    expect(mocks.assignments.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.ensureFirstLogin.mock.invocationCallOrder[0]);
    expect(mocks.account).toHaveBeenCalledTimes(2);
    expect(mocks.register).toHaveBeenCalledOnce();
  });

  it("does not create an account when the published PDM grant is absent", async () => {
    mocks.account.mockRejectedValueOnce(new JenfuPrincipalAccountError("principal_account_missing"));
    mocks.assignments.mockResolvedValueOnce([]);

    await expect(issueSessionForPrincipalHandoff(base))
      .rejects.toMatchObject({ code: "permission_not_granted" });

    expect(mocks.ensureFirstLogin).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it("rejects a proof that expires before the session transaction begins", async () => {
    await expect(issueSessionForPrincipalHandoff({ ...base, nowMs: Date.parse(handoff.expiresAt) }))
      .rejects.toThrow("HANDOFF_EXPIRED");
    expect(transaction).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it("issues AAL1 for privileged roles while still validating the published grant snapshot", async () => {
    mocks.typed.mockResolvedValue({ principalId: "principal-one", employeeId: "employee-one", accountType: "human_privileged" });
    mocks.account.mockResolvedValue({ principalId: "principal-one", pdmUserId: "pdm-user-one",
      employeeId: "employee-one", accountType: "human_privileged", companyId: "company-one",
      lifecycleVersion: 3, profileVersion: 2, minimumAssurance: "aal1", sessionInvalidBefore: null });
    mocks.assignments.mockResolvedValue([assignment("rd_manager")]);
    const result = await issueSessionForPrincipalHandoff(base);
    expect(result.claims).toMatchObject({ assuranceLevel: "aal1", secondFactor: null });
    expect(mocks.assignments).toHaveBeenCalledOnce();
    await expect(issueSessionForPrincipalHandoff({ ...base,
      trustPolicy: { ...trustPolicy, enabled: false } })).resolves.toMatchObject({
        claims: { assuranceLevel: "aal1", secondFactor: null }
      });
  });

  it("rejects a claimed AAL2 handoff with no recognized factor", async () => {
    const fakeAal2 = { ...handoff, authentication: {
      ...handoff.authentication, assuranceLevel: "aal2" as const, secondFactor: null
    } };
    await expect(issueSessionForPrincipalHandoff({ ...base, handoff: fakeAal2 }))
      .rejects.toThrow("HANDOFF_FACTOR_INVALID");
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it("rejects mixed published assignment versions before issuing a session", async () => {
    mocks.assignments.mockResolvedValue([assignment("rd_manager"),
      { ...assignment("rd"), assignmentId: "assignment-two", assignmentVersion: 2 }]);
    await expect(issueSessionForPrincipalHandoff(base))
      .rejects.toThrow("PRINCIPAL_ASSURANCE_SOURCE_INVALID");
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it("denies a Principal with no published assignment before issuing a session", async () => {
    mocks.assignments.mockResolvedValue([]);
    await expect(issueSessionForPrincipalHandoff(base))
      .rejects.toMatchObject({ code: "permission_not_granted" });
    expect(mocks.register).not.toHaveBeenCalled();
  });


  it("admits a first native local account before projecting current lifecycle versions in the same transaction", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PDM_LOCAL_PRINCIPAL_SANDBOX", "1");
    try {
      const issuer = "urn:jenfu:local-principal-sandbox";
      const localHandoff = { ...handoff, issuer, identity: { ...handoff.identity, identityIssuer: issuer } };
      mocks.typed.mockResolvedValue({ principalId: "principal-one", employeeId: "employee-one",
        accountType: "human_personal", identityIssuer: issuer,
        identitySubject: handoff.identity.identitySubject, mappingVersion: 1,
        publishedAt: "2026-09-24T00:00:00.000Z" });
      const account = { principalId: "principal-one", pdmUserId: "pdm-user-one",
        employeeId: "employee-one", accountType: "human_personal", companyId: "company-one",
        lifecycleVersion: 1, profileVersion: 1, minimumAssurance: "aal1", sessionInvalidBefore: null };
      mocks.account.mockRejectedValueOnce(new JenfuPrincipalAccountError("principal_account_missing"))
        .mockResolvedValueOnce(account)
        .mockResolvedValueOnce({ ...account, lifecycleVersion: 2, profileVersion: 2 });
      const project = vi.fn(async (client: unknown) => {
        expect(client).toBe(snapshot);
        expect(mocks.ensureFirstLogin).toHaveBeenCalledTimes(1);
        expect(mocks.register).not.toHaveBeenCalled();
      });
      const result = await issueSessionForPrincipalHandoff({ ...base, handoff: localHandoff,
        expectedIdentityIssuer: issuer, synchronizeLocalAccountLifecycle: project });
      expect(result.claims).toMatchObject({ accountLifecycleVersion: 2, profileVersion: 2 });
      expect(project).toHaveBeenCalledTimes(1);
      expect(mocks.register).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllEnvs(); }
  });

  it("refuses a local lifecycle hook for formal identities or production before opening a transaction", async () => {
    const project = vi.fn(async () => undefined);
    await expect(issueSessionForPrincipalHandoff({ ...base, synchronizeLocalAccountLifecycle: project }))
      .rejects.toThrow("HANDOFF_LOCAL_PROJECTION_FORBIDDEN");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PDM_LOCAL_PRINCIPAL_SANDBOX", "1");
    try {
      const issuer = "urn:jenfu:local-principal-sandbox";
      await expect(issueSessionForPrincipalHandoff({ ...base, expectedIdentityIssuer: issuer,
        handoff: { ...handoff, issuer, identity: { ...handoff.identity, identityIssuer: issuer } },
        synchronizeLocalAccountLifecycle: project })).rejects.toThrow("HANDOFF_LOCAL_PROJECTION_FORBIDDEN");
      expect(transaction).not.toHaveBeenCalled();
      expect(project).not.toHaveBeenCalled();
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("K_SERVICE", "cloud-runtime");
      await expect(issueSessionForPrincipalHandoff({ ...base, expectedIdentityIssuer: issuer,
        handoff: { ...handoff, issuer, identity: { ...handoff.identity, identityIssuer: issuer } },
        synchronizeLocalAccountLifecycle: project })).rejects.toThrow("HANDOFF_LOCAL_PROJECTION_FORBIDDEN");
      expect(transaction).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });

  it("does not use a historical profile from another company", async () => {
    snapshot.queryOne.mockResolvedValueOnce({ id: "pdm-user-one", company_id: "other-company" });
    await expect(issueSessionForPrincipalHandoff(base)).rejects.toThrow("PRINCIPAL_PROFILE_INVALID");
    expect(mocks.register).not.toHaveBeenCalled();
  });

});

const producerProofPath = process.env.DEV015_HANDOFF_PROOF_INPUT;
if (producerProofPath) {
  it("issues a Principal-only session from the actual Platform producer proof", async () => {
    vi.clearAllMocks();
    const proof = (JSON.parse(readFileSync(producerProofPath, "utf8")) as { "ai-pdm": unknown })["ai-pdm"];
    const issuer = (proof as { issuer: string }).issuer;
    const issuedAt = Date.parse((proof as { issuedAt: string }).issuedAt);
    const produced = parseJenfuPrincipalHandoff(proof, issuer, issuedAt + 1_000);
    mocks.typed.mockResolvedValue({ principalId: produced.identity.principalId,
      employeeId: produced.identity.employeeId, accountType: "human_personal" });
    mocks.state.mockResolvedValue({ authEpoch: produced.authState.authEpoch, revokedBefore: null });
    mocks.account.mockResolvedValue({ principalId: produced.identity.principalId, pdmUserId: "pdm-user-one",
      employeeId: produced.identity.employeeId, accountType: "human_personal", companyId: "company-one",
      lifecycleVersion: 3, profileVersion: 2, minimumAssurance: "aal1", sessionInvalidBefore: null });
    mocks.assignments.mockResolvedValue([{ ...assignment("rd"), principalId: produced.identity.principalId,
      employeeId: produced.identity.employeeId }]);
    snapshot.queryOne.mockResolvedValue({ id: "pdm-user-one", company_id: "company-one" });
    const result = await issueSessionForPrincipalHandoff({ ...base, handoff: produced,
      expectedIdentityIssuer: produced.identity.identityIssuer, nowMs: issuedAt + 1_000 });
    expect(result.claims).toMatchObject({ principalId: produced.identity.principalId,
      employeeId: produced.identity.employeeId, authEpoch: produced.authState.authEpoch });
    expect(result.claims).not.toHaveProperty("pdmUserId");
    expect(mocks.register).toHaveBeenCalledWith(result.claims);
  });
}
