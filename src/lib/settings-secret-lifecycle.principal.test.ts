import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PdmCommandMetadata } from "@/lib/platform-command";
import type { VerifiedWorkloadActor } from "@/lib/worker-service-auth";

const mocks = vi.hoisted(() => ({ command: vi.fn(), audit: vi.fn(),
  authority: vi.fn(), transaction: vi.fn(), provider: vi.fn(), readProvider: vi.fn(), readDpapi: vi.fn(), preflight: vi.fn(), replay: vi.fn(), permissions: vi.fn(),
  providerConfig: vi.fn(), readEnabled: vi.fn(), writeEnabled: vi.fn(),
  repository: { getReferenceById: vi.fn(), getLatestProbeJob: vi.fn(), enqueueProbeJob: vi.fn(),
    getActiveTypedProbeJob: vi.fn(), blockUnboundProbeForRetry: vi.fn(),
    getProbeJobById: vi.fn(), completeProbeJob: vi.fn(), insertTestRun: vi.fn(),
    markReferenceTested: vi.fn(), insertActivationEvent: vi.fn(), retireActiveReferences: vi.fn(),
    listReferencesByKind: vi.fn(), getLatestWorkerCapabilityHeartbeat: vi.fn(),
    lockKind:vi.fn(), databaseNow:vi.fn(), getLatestIntent:vi.fn(), getPendingIntentForReconciliation:vi.fn(), insertIntent:vi.fn(), updateIntent:vi.fn(), newestConsentedVersion:vi.fn(), supersedePending:vi.fn(),
    getLatestTestRun:vi.fn(), getTestRunById:vi.fn(), saveCompletionReceipt:vi.fn(), getMatchingDocumentManagerHeartbeat:vi.fn(), activateReference: vi.fn(), revokeReference: vi.fn(), insertReference: vi.fn(), getNextVersion: vi.fn() } }));
vi.mock("@/lib/settings-secret-activation-authority", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/settings-secret-activation-authority")>(),
  requireCurrentSettingsSecretActivationAuthority: mocks.authority
}));
vi.mock("@/lib/db-async-provider", () => ({ getAsyncDatabaseClient: () => ({ ...snapshot, transaction: mocks.transaction }) }));
vi.mock("@/lib/platform-command-service", () => ({ executePdmCommandWithOutbox: mocks.command }));
vi.mock("@/lib/jenfu-principal-request-guard", () => ({ withVerifiedJenfuPrincipalRequest: mocks.preflight }));
vi.mock("@/lib/jenfu-principal-permission-service", () => ({ evaluatePrincipalWorkspacePermissionsInSnapshot: mocks.permissions }));
vi.mock("@/lib/repositories/platform-outbox-async-repository", () => ({ PlatformOutboxAsyncRepository: class { findCompletedCommand = mocks.replay; } }));
vi.mock("@/lib/audit-async", () => ({ createAuditLogAsync: mocks.audit }));
vi.mock("@/lib/repositories/settings-secret-async-repository", async original => ({
  ...await original<typeof import("@/lib/repositories/settings-secret-async-repository")>(),
  AsyncSettingsSecretRepository: class { constructor() { return mocks.repository; } }
}));
vi.mock("@/lib/google-secret-manager", () => ({ GoogleSecretManagerProvider: class { addVersion = mocks.provider; accessVersion = mocks.readProvider; },
  GoogleSecretManagerError: class extends Error {}, getGoogleSecretManagerConfig: mocks.providerConfig,
  isGoogleSecretManagerReadEnabled: mocks.readEnabled, isGoogleSecretManagerWriteEnabled: mocks.writeEnabled }));
vi.mock("@/lib/windows-dpapi-secret-provider", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/windows-dpapi-secret-provider")>(),
  readWindowsDpapiSecret: mocks.readDpapi
}));
vi.mock("@/lib/windows-service-owner-authorization", () => ({
  requireWindowsServiceOwnerAuthorization: vi.fn().mockResolvedValue(undefined)
}));

import { activateSettingsSecretReference, completeSettingsSecretProbe, createSettingsSecretDraft,
  enqueueSettingsSecretProbe, isActiveSolidWorksDocumentManagerKeyConfigured, resolveSettingsSecretProbeCredential,
  revokeSettingsSecretReference, listSettingsSecretStatuses, reconcilePendingSettingsSecretActivation } from "@/lib/settings-secret-lifecycle";
const snapshot = { kind: "postgres", queryOne: vi.fn() };
const verified = { profile: { pdmUserId: "profile-tester", companyId: "company-one" },
  session: { sessionId:"original-probe-login-001",principalId:"principal-tester",profileVersion:7,employeeId:"employee",identityIssuer:"issuer",identitySubject:"subject",
    authEpoch:1,accountLifecycleVersion:2,authenticatedAt:"2026-10-05T00:00:00.000Z",issuedAt:"2026-10-05T00:00:01.000Z" } };
const worker: VerifiedWorkloadActor = {
  kind: "windows_service_device", id: "device-one:instance-one", deviceId: "device-one", companyId: "company-one",
  instanceId: "instance-one", credentialHash: "a".repeat(64),
  ownerPrincipalId: "principal-tester",
  owner: { principalId: "principal-tester", employeeId: "employee", pdmUserId: "profile-tester",
    companyId: "company-one", identityIssuer: "issuer", identitySubject: "subject" },
  device: { id: "device-one", companyId: "company-one", name: "Worker One", status: "active",
    instanceId: "instance-one", serviceVersion: "test", protocolVersion: 1,
    ownerPrincipalId: "principal-tester", registeredBy: "profile-tester",
    registeredAt: "2026-10-05T00:00:00.000Z", lastSeenAt: null, revokedAt: null, revokedBy: null, rowVersion: 1, isCompanyParser: false },
  purposes: ["preview_jobs", "preview_heartbeat", "recognition_jobs", "recognition_heartbeat", "settings_secret_probe", "solidworks_credential"],
  capabilities: ["solidworks_3d_preview_png", "solidworks_2d_preview_png", "solidworks_document_manager"]
};
const reference = { id: "reference-one", kind: "solidworks_document_manager", provider: "solidworks_document_manager",
  lifecycleStatus: "draft", vaultProvider: "google_secret_manager", createdBy:"profile-draft-creator",version:1,metadataJson:JSON.stringify({companyId:"company-one",securityActor:{kind:"human",principalId:"creator",profileVersion:1}}) };
function job(extra = {}) { return { id: "probe-one", secretReferenceId: reference.id, kind: reference.kind,
  status: "running", attemptCount:1, lockedBy: worker.id, updatedAt: new Date().toISOString(), createdBy: "profile-tester",
  companyId: "company-one", initiatorPrincipalId: "principal-tester", initiatorProfileVersion: 7,
  purpose: "settings_secret_probe", initiatorAuthorityJson: {
    kind: "verified_principal", principalId: verified.session.principalId,
    employeeId: verified.session.employeeId, pdmUserId: verified.profile.pdmUserId,
    companyId: verified.profile.companyId, identityIssuer: verified.session.identityIssuer,
    identitySubject: verified.session.identitySubject, profileVersion: verified.session.profileVersion,
    accountLifecycleVersion: verified.session.accountLifecycleVersion, authEpoch: verified.session.authEpoch,
    authenticatedAt: verified.session.authenticatedAt, sessionIssuedAt: verified.session.issuedAt,
    sessionIdHash: "a".repeat(64) }, ...extra }; }
function metadata(): PdmCommandMetadata { return { actor: { principalId: "principal-tester", pdmUserId: "profile-tester",
  organizationId: "company-one", platformOrganizationId: null, roles: ["pdm_admin"], scopes: ["settings.secret.manage"],
  authProvider: "current_pdm_session", correlationId: "correlation-one", requestId: "request-one",
  authorizationActor: { principalId: "principal-tester", localPrincipalId: "profile-tester", companyId: "company-one",
    identityIssuer: "issuer", identitySubject: "subject", employeeId: "employee", sessionSchemaVersion: 2 } },
  idempotencyKey: "operation-one", principalRequest: {} as PdmCommandMetadata["principalRequest"],
  principalAuthorization: { request: new Request("https://pdm.test/api/settings/secrets/reference-one/test", { method: "POST" }),
    routePath: "src/app/api/settings/secrets/[kind]/test/route.ts", method: "POST", permissionCode: "settings.secret.manage" } }; }

describe("DEV121 settings commands and worker Principal provenance", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    snapshot.queryOne.mockImplementation(async (sql:string) => sql.includes("windows_service_devices")
      ? {id:"device-one"} : { permission_snapshot: { version: 1, resolutionVersion: 2,
      scopes: [["global", null]], permissions: { "action:settings.secret.manage": [[0, true, "role", "assignment"]] } } });
    vi.stubEnv("PDM_SETTINGS_SECRET_PROVIDER", "google_secret_manager");
    mocks.providerConfig.mockReturnValue({ projectId: "synthetic-project", secretId: "synthetic-secret" });
    mocks.readEnabled.mockReturnValue(false);
    mocks.writeEnabled.mockReturnValue(false);
    mocks.repository.getReferenceById.mockResolvedValue({...reference});
    mocks.repository.listReferencesByKind.mockResolvedValue([]);
    mocks.repository.databaseNow.mockResolvedValue(new Date().toISOString());
    mocks.repository.getLatestIntent.mockResolvedValue(null);
    mocks.repository.newestConsentedVersion.mockResolvedValue(0);
    mocks.authority.mockResolvedValue({principalId:"principal-tester",pdmUserId:"profile-tester",companyId:"company-one"});
    mocks.repository.getLatestProbeJob.mockResolvedValue(null);
    mocks.repository.getActiveTypedProbeJob.mockResolvedValue(null);
    mocks.repository.enqueueProbeJob.mockImplementation(async value => ({ ...job(), ...value }));
    mocks.repository.getProbeJobById.mockResolvedValue(job());
    mocks.repository.completeProbeJob.mockResolvedValue(true);
    mocks.repository.getNextVersion.mockResolvedValue(1);
    mocks.transaction.mockImplementation(async callback => callback(snapshot));
    mocks.command.mockImplementation(async input => ({ result: await input.execute(snapshot, null, verified), reusedFromCommandReceipt: false }));
    mocks.preflight.mockImplementation(async (_input, callback) => callback(snapshot, verified));
    mocks.permissions.mockResolvedValue([{ allowed: true }]);
    mocks.replay.mockResolvedValue({ completed: false });
    mocks.provider.mockResolvedValue("projects/synthetic-project/secrets/synthetic-secret/versions/1");
    mocks.readProvider.mockResolvedValue("synthetic-provider-key-never-production");
  });

  it.each(["configured", "missing configuration", "reads disabled", "writes disabled"])("keeps a missing key blocked with precise GCP prerequisite status: %s", async variant => {
    mocks.repository.listReferencesByKind.mockResolvedValue([]);
    mocks.repository.getLatestWorkerCapabilityHeartbeat.mockResolvedValue({ status: "online", lastSeenAt: new Date().toISOString() });
    mocks.readEnabled.mockReturnValue(variant !== "reads disabled");
    mocks.writeEnabled.mockReturnValue(variant !== "writes disabled");
    if (variant === "missing configuration") mocks.providerConfig.mockReturnValue(null);
    const [status] = await listSettingsSecretStatuses();
    expect(status.configured).toBe(false);
    expect(status.active).toBeNull();
    expect(status.latest).toBeNull();
    expect(status.liveGate.status).toBe("blocked");
    expect(status.liveGate.message).toContain(variant === "configured" ? "設定已就緒；尚未建立金鑰版本" : "尚缺 Cloud SQL");
    expect(status.workerReadiness.status).toBe("blocked");
    expect(status.workerPresence.status).toBe("online");
    expect(mocks.provider).not.toHaveBeenCalled();
    expect(mocks.readProvider).not.toHaveBeenCalled();
  });

  it.each(["google_secret_manager", "windows_dpapi"] as const)("reports active readable provider metadata without reading key bytes: %s", async vaultProvider => {
    mocks.repository.listReferencesByKind.mockResolvedValue([{ ...reference, lifecycleStatus: "active", vaultProvider }]);

    expect(await isActiveSolidWorksDocumentManagerKeyConfigured()).toBe(true);

    expect(mocks.repository.listReferencesByKind).toHaveBeenCalledWith("solidworks_document_manager");
    expect(mocks.providerConfig).not.toHaveBeenCalled();
    expect(mocks.readEnabled).not.toHaveBeenCalled();
    expect(mocks.readProvider).not.toHaveBeenCalled();
    expect(mocks.readDpapi).not.toHaveBeenCalled();
  });

  it("allows worker readiness only when the existing environment fallback is explicitly enabled", async () => {
    vi.stubEnv("PDM_SOLIDWORKS_DOCUMENT_MANAGER_KEY", "synthetic-local-license");
    vi.stubEnv("PDM_ALLOW_WORKER_ENV_SECRET_FALLBACK", "true");
    vi.stubEnv("PDM_BREAK_GLASS_CHANGE_ID", "DEV-129-local-test");
    try {
      expect(await isActiveSolidWorksDocumentManagerKeyConfigured()).toBe(true);
      vi.stubEnv("PDM_BREAK_GLASS_CHANGE_ID", "");
      expect(await isActiveSolidWorksDocumentManagerKeyConfigured()).toBe(false);
      vi.stubEnv("PDM_BREAK_GLASS_CHANGE_ID", "DEV-129-local-test");
      vi.stubEnv("PDM_SOLIDWORKS_DOCUMENT_MANAGER_KEY", "");
      expect(await isActiveSolidWorksDocumentManagerKeyConfigured()).toBe(false);
    } finally { vi.unstubAllEnvs(); }
    expect(mocks.readProvider).not.toHaveBeenCalled();
    expect(mocks.readDpapi).not.toHaveBeenCalled();
  });

  it("reports false when no active key reference exists", async () => {
    mocks.repository.listReferencesByKind.mockResolvedValue([{ ...reference, lifecycleStatus: "draft" }]);

    expect(await isActiveSolidWorksDocumentManagerKeyConfigured()).toBe(false);

    expect(mocks.providerConfig).not.toHaveBeenCalled();
    expect(mocks.readProvider).not.toHaveBeenCalled();
    expect(mocks.readDpapi).not.toHaveBeenCalled();
  });

  it("reports false for an active reference with an unsupported provider without reading it", async () => {
    mocks.repository.listReferencesByKind.mockResolvedValue([
      { ...reference, lifecycleStatus: "active", vaultProvider: "supabase_vault" }
    ]);

    expect(await isActiveSolidWorksDocumentManagerKeyConfigured()).toBe(false);

    expect(mocks.providerConfig).not.toHaveBeenCalled();
    expect(mocks.readProvider).not.toHaveBeenCalled();
    expect(mocks.readDpapi).not.toHaveBeenCalled();
  });

  it("queues the verified tester independently of the historical draft creator", async () => {
    const result = await enqueueSettingsSecretProbe({ secretReferenceId: reference.id }, metadata());
    expect(result.createdBy).toBe("profile-tester");
    expect(mocks.repository.enqueueProbeJob).toHaveBeenCalledWith(expect.objectContaining({ companyId: "company-one",
      initiatorPrincipalId: "principal-tester", initiatorProfileVersion: 7, purpose: "settings_secret_probe" }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ actorId: "profile-tester", companyId: "company-one",
      detail: expect.objectContaining({ securityActor: { kind: "human", principalId: "principal-tester", profileVersion: 7 } }) }), snapshot);
    const input = mocks.command.mock.calls[0][0];
    expect(input.principalAuthorization.permissionCode).toBe("settings.secret.manage");
    expect(input.event(result).payload.initiatorPrincipalId).toBe("principal-tester");
  });

  it("does not transfer an already queued job to a later requester", async () => {
    mocks.repository.getActiveTypedProbeJob.mockResolvedValue(job({ status: "pending" }));
    expect(await enqueueSettingsSecretProbe({ secretReferenceId: reference.id }, metadata())).toMatchObject({id:"probe-one",status:"pending",initiatorPrincipalId:"principal-tester"});
    expect(mocks.repository.enqueueProbeJob).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("held legacy job does not reserve the fresh typed queue slot", async () => {
    mocks.repository.getLatestProbeJob.mockResolvedValue(job({ status: "pending", initiatorPrincipalId: null }));
    await enqueueSettingsSecretProbe({ secretReferenceId: reference.id }, metadata());
    expect(mocks.repository.getActiveTypedProbeJob).toHaveBeenCalledWith(reference.id);
    expect(mocks.repository.enqueueProbeJob).toHaveBeenCalledOnce();
    expect(mocks.repository.completeProbeJob).not.toHaveBeenCalled();
  });
  it("preserves a typed unbound legacy job and creates a new original-login probe on resubmission",async()=>{
    mocks.repository.getActiveTypedProbeJob.mockResolvedValue(job({status:"pending",initiatorAuthorityJson:null}));
    await enqueueSettingsSecretProbe({secretReferenceId:reference.id},metadata());
    expect(mocks.repository.blockUnboundProbeForRetry).toHaveBeenCalledWith("probe-one",expect.any(String));
    expect(mocks.repository.enqueueProbeJob).toHaveBeenCalledWith(expect.objectContaining({
      initiator:expect.objectContaining({sessionIdHash:expect.stringMatching(/^[a-f0-9]{64}$/u)})}));
  });

  it("completes with verified technical executor and original queue initiator in the same transaction", async () => {
    const result = await completeSettingsSecretProbe({ probeJobId: "probe-one", worker, status: "failed", resultCode: "synthetic_failure", readerVersion: "synthetic" });
    expect(result.testedBy).toBe("profile-tester");
    expect(JSON.parse(result.metadataJson)).toMatchObject({ companyId: "company-one",
      initiator: { kind: "human", principalId: "principal-tester", profileVersion: 7 },
      securityActor: { kind: "workload", id: worker.id, purpose: "settings_secret_probe" } });
    expect(mocks.repository.getProbeJobById).toHaveBeenCalledWith("probe-one", true);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "SettingsSecretProbeCompleted", actorId: "profile-tester" }), snapshot);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "serializable", readOnly: false });
  });

  it.each([
    ["missing principal", { initiatorPrincipalId: null }], ["missing company", { companyId: null }],
    ["wrong purpose", { purpose: "preview_jobs" }], ["malformed version", { initiatorProfileVersion: 0 }],
    ["other holder", { lockedBy: "worker-other" }], ["expired lease", { updatedAt: new Date(Date.now() - 61_000).toISOString() }]
  ])("holds %s without provider access or database completion", async (_label, extra) => {
    mocks.repository.getProbeJobById.mockResolvedValue(job(extra));
    await expect(completeSettingsSecretProbe({ probeJobId: "probe-one", worker, status: "failed", resultCode: null, readerVersion: null })).rejects.toBeInstanceOf(Error);
    await expect(resolveSettingsSecretProbeCredential("probe-one", worker)).rejects.toBeInstanceOf(Error);
    expect(mocks.repository.completeProbeJob).not.toHaveBeenCalled();
    expect(mocks.repository.insertTestRun).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("rejects a technical credential for a different purpose before loading the job", async () => {
    await expect(completeSettingsSecretProbe({ probeJobId: "probe-one", worker: { ...worker, purposes: ["preview_jobs"] } as unknown as VerifiedWorkloadActor,
      status: "failed", resultCode: null, readerVersion: null })).rejects.toMatchObject({ code: "WORKLOAD_FORBIDDEN", status: 403 });
    expect(mocks.repository.getProbeJobById).not.toHaveBeenCalled();
  });

  it("does not resurrect a revoked reference from a late successful probe", async () => {
    mocks.repository.getReferenceById.mockResolvedValue({ ...reference, lifecycleStatus: "revoked" });
    await expect(completeSettingsSecretProbe({ probeJobId: "probe-one", worker, status: "passed", resultCode: null, readerVersion: null })).rejects.toMatchObject({ code: "SECRET_REFERENCE_NOT_TESTABLE" });
    expect(mocks.repository.completeProbeJob).not.toHaveBeenCalled();
    expect(mocks.repository.markReferenceTested).not.toHaveBeenCalled();
  });

  it("provider read never returns bytes after its lease was handed to another worker", async () => {
    mocks.repository.getProbeJobById.mockResolvedValueOnce(job()).mockResolvedValueOnce(job({ lockedBy: "worker-other" }));
    await expect(resolveSettingsSecretProbeCredential("probe-one", worker)).rejects.toMatchObject({ code: "SECRET_PROBE_JOB_LOCKED" });
    expect(mocks.readProvider).toHaveBeenCalledOnce();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("original login termination blocks credentials before provider access", async () => {
    snapshot.queryOne.mockResolvedValue(null);
    await expect(resolveSettingsSecretProbeCredential("probe-one", worker, 1)).rejects.toMatchObject({status:403});
    expect(mocks.readProvider).not.toHaveBeenCalled();
  });
  it("requires a new login before submitting a probe with insufficient session proof",async()=>{
    snapshot.queryOne.mockResolvedValue(null);
    await expect(enqueueSettingsSecretProbe({secretReferenceId:reference.id},metadata())).rejects.toMatchObject({code:"SECRET_PROBE_ORIGINAL_LOGIN_RETRY_REQUIRED",status:403});
    expect(mocks.repository.enqueueProbeJob).not.toHaveBeenCalled();
  });

  it("termination during provider I/O prevents delivery of protected bytes", async () => {
    mocks.readProvider.mockImplementation(async () => {
      snapshot.queryOne.mockImplementation(async (sql:string)=>sql.includes("windows_service_devices")?{id:"device-one"}:null);
      return "synthetic-provider-key-never-production";
    });
    await expect(resolveSettingsSecretProbeCredential("probe-one", worker, 1)).rejects.toMatchObject({status:403});
    expect(mocks.readProvider).toHaveBeenCalledOnce();
    expect(snapshot.queryOne.mock.calls.filter(([sql])=>sql.includes("principal_session_records"))).toHaveLength(2);
  });

  it("a terminated or unbound job cannot submit a completion", async () => {
    snapshot.queryOne.mockResolvedValue(null);
    await expect(completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,
      status:"passed",resultCode:null,readerVersion:"reader.v1"})).rejects.toMatchObject({status:403});
    expect(mocks.repository.completeProbeJob).not.toHaveBeenCalled();
    expect(mocks.repository.insertTestRun).not.toHaveBeenCalled();
  });

  it("wrong owner and wrong lease cannot read a credential or submit", async () => {
    const other={...worker,ownerPrincipalId:"other-principal"};
    for (const actor of [other,worker]) {
      const attempt=actor===worker ? 2 : 1;
      await expect(resolveSettingsSecretProbeCredential("probe-one",actor,attempt)).rejects.toMatchObject({status:actor===worker ? 409 : 403});
      await expect(completeSettingsSecretProbe({probeJobId:"probe-one",worker:actor,leaseAttempt:attempt,
        status:"passed",resultCode:null,readerVersion:"reader.v1"})).rejects.toBeInstanceOf(Error);
    }
    expect(mocks.readProvider).not.toHaveBeenCalled();
    expect(mocks.repository.completeProbeJob).not.toHaveBeenCalled();
  });

  it("activation refuses a historical passed probe that has no canonical initiator", async () => {
    mocks.repository.getReferenceById.mockResolvedValue({ ...reference, lifecycleStatus: "tested" });
    mocks.repository.getLatestProbeJob.mockResolvedValue(job({ status: "passed", initiatorPrincipalId: null }));
    await expect(activateSettingsSecretReference({ secretReferenceId: reference.id }, metadata())).rejects.toMatchObject({ code: "SECRET_PROBE_PRINCIPAL_PROVENANCE_REQUIRED" });
    expect(mocks.repository.activateReference).not.toHaveBeenCalled();
  });

  it("revoke preserves Principal audit inside the command transaction", async () => {
    await revokeSettingsSecretReference({ secretReferenceId: reference.id, reason: "synthetic revoke" }, metadata());
    expect(mocks.repository.revokeReference).toHaveBeenCalledWith(reference.id, "profile-tester", expect.any(String), "synthetic revoke");
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "SettingsSecretRevoked",
      detail: expect.objectContaining({ securityActor: { kind: "human", principalId: "principal-tester", profileVersion: 7 } }) }), snapshot);
  });

  it("draft replay skips provider mutation and never puts the secret value into the command", async () => {
    mocks.replay.mockResolvedValue({ completed: true, result: reference });
    expect(await createSettingsSecretDraft({ kind: reference.kind, secretValue: "synthetic-not-a-real-key" }, metadata())).toBe(reference);
    expect(mocks.provider).not.toHaveBeenCalled();
    expect(mocks.command).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.replay.mock.calls)).not.toContain("synthetic-not-a-real-key");
  });

  it("draft does no provider mutation if current grant is denied", async () => {
    mocks.permissions.mockResolvedValue([{ allowed: false }]);
    await expect(createSettingsSecretDraft({ kind: reference.kind, secretValue: "synthetic-not-a-real-key" }, metadata())).rejects.toMatchObject({ code: "SETTINGS_SECRET_PERMISSION_DENIED" });
    expect(mocks.provider).not.toHaveBeenCalled();
    expect(mocks.repository.insertReference).not.toHaveBeenCalled();
  });

  it("draft provider failure publishes no command or reference", async () => {
    mocks.provider.mockRejectedValue(new Error("synthetic private provider failure"));
    await expect(createSettingsSecretDraft({ kind: reference.kind, secretValue: "synthetic-not-a-real-key" }, metadata())).rejects.toMatchObject({ code: "GCP_SECRET_MANAGER_WRITE_FAILED" });
    expect(mocks.command).not.toHaveBeenCalled();
    expect(mocks.repository.insertReference).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("withdrawal after provider success leaves the new provider version unreferenced", async () => {
    mocks.command.mockRejectedValue(new Error("PLATFORM_PRINCIPAL_COMMAND_PERMISSION_DENIED"));
    await expect(createSettingsSecretDraft({ kind: reference.kind, secretValue: "synthetic-not-a-real-key" }, metadata())).rejects.toMatchObject({ code: "SETTINGS_SECRET_PERMISSION_DENIED", status: 403 });
    expect(mocks.provider).toHaveBeenCalledOnce();
    expect(mocks.repository.insertReference).not.toHaveBeenCalled();
    expect(mocks.repository.activateReference).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("draft publishes only a fingerprint and provider reference after provider I/O", async () => {
    await createSettingsSecretDraft({ kind: reference.kind, secretValue: "synthetic-not-a-real-key" }, metadata());
    expect(mocks.provider).toHaveBeenCalledOnce();
    const input = mocks.command.mock.calls[0][0];
    expect(input.command.payload).toMatchObject({ kind: reference.kind, fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/u) });
    expect(JSON.stringify(input.command)).not.toContain("synthetic-not-a-real-key");
    expect(JSON.stringify(mocks.repository.insertReference.mock.calls)).not.toContain("synthetic-not-a-real-key");
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "SettingsSecretDraftCreated" }), snapshot);
    expect(mocks.provider.mock.invocationCallOrder[0]).toBeLessThan(mocks.command.mock.invocationCallOrder[0]);
  });

  it("rejects caller supplied profile-only context before any effect", async () => {
    const raw = { ...metadata(), principalRequest: undefined };
    await expect(enqueueSettingsSecretProbe({ secretReferenceId: reference.id }, raw)).rejects.toMatchObject({ code: "SETTINGS_SECRET_PRINCIPAL_CONTEXT_REQUIRED" });
    expect(mocks.command).not.toHaveBeenCalled();
  });

  it("preserves command-time permission denial without converting a query fault to denial", async () => {
    mocks.command.mockRejectedValueOnce(new Error("PLATFORM_PRINCIPAL_COMMAND_PERMISSION_DENIED"));
    await expect(enqueueSettingsSecretProbe({ secretReferenceId: reference.id }, metadata())).rejects.toMatchObject({ code: "SETTINGS_SECRET_PERMISSION_DENIED", status: 403 });
    const fault = new Error("synthetic query fault");
    mocks.command.mockRejectedValueOnce(fault);
    await expect(enqueueSettingsSecretProbe({ secretReferenceId: reference.id }, metadata())).rejects.toBe(fault);
    expect(mocks.repository.enqueueProbeJob).not.toHaveBeenCalled();
  });
  it.each(["true",1,null])("rejects non-boolean automatic consent before provider I/O: %s", async autoActivate=>{
    await expect(createSettingsSecretDraft({kind:reference.kind,secretValue:"synthetic-canary",autoActivate:autoActivate as unknown as boolean},metadata())).rejects.toMatchObject({code:"INVALID_AUTO_ACTIVATE"});
    expect(mocks.provider).not.toHaveBeenCalled();expect(mocks.command).not.toHaveBeenCalled();
  });
  it("records consent separately while reusing another human's original pending job",async()=>{
    mocks.repository.getActiveTypedProbeJob.mockResolvedValue(job({status:"pending",initiatorPrincipalId:"original-principal"}));
    await enqueueSettingsSecretProbe({secretReferenceId:reference.id,autoActivate:true},metadata());
    expect(mocks.repository.insertIntent).toHaveBeenCalledWith(expect.objectContaining({probeJobId:"probe-one",consentPrincipalId:"principal-tester",companyId:"company-one"}));
    expect(mocks.repository.enqueueProbeJob).not.toHaveBeenCalled();
  });
  it("creates draft, typed queue and consent inside the same SQL command after provider storage",async()=>{
    await createSettingsSecretDraft({kind:reference.kind,secretValue:"synthetic-canary",autoActivate:true},metadata());
    expect(mocks.repository.insertReference).toHaveBeenCalledOnce();expect(mocks.repository.enqueueProbeJob).toHaveBeenCalledOnce();
    expect(mocks.repository.insertIntent).toHaveBeenCalledOnce();expect(mocks.repository.activateReference).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.repository.insertIntent.mock.calls)).not.toContain("synthetic-canary");
  });
  it("denies a foreign company's draft before queue or consent effects",async()=>{
    mocks.repository.getReferenceById.mockResolvedValue({...reference,metadataJson:JSON.stringify({companyId:"other"})});
    await expect(enqueueSettingsSecretProbe({secretReferenceId:reference.id,autoActivate:true},metadata())).rejects.toMatchObject({code:"SECRET_REFERENCE_SCOPE_MISMATCH"});
    expect(mocks.repository.enqueueProbeJob).not.toHaveBeenCalled();expect(mocks.repository.insertIntent).not.toHaveBeenCalled();
  });
  it("rejects a stale attempt before completion and authority queries",async()=>{
    await expect(completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:2,status:"passed",resultCode:null,readerVersion:"reader.v1"})).rejects.toMatchObject({code:"SECRET_PROBE_JOB_LOCKED"});
    expect(mocks.repository.completeProbeJob).not.toHaveBeenCalled();expect(mocks.authority).not.toHaveBeenCalled();
  });
  it("does not attach an old pending consent to a manual new probe completion",async()=>{
    mocks.repository.getLatestIntent.mockResolvedValue({state:"pending",probeJobId:"old-job",secretReferenceId:reference.id,kind:reference.kind,companyId:"company-one"});
    await completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,status:"passed",resultCode:null,readerVersion:"reader.v1"});
    expect(mocks.authority).not.toHaveBeenCalled();expect(mocks.repository.activateReference).not.toHaveBeenCalled();
  });
  it("settles an expired pending intent before explicit new consent binds a fresh job",async()=>{
    const old={id:"old-intent",state:"pending",probeJobId:"old-job",secretReferenceId:reference.id,kind:reference.kind,companyId:"company-one",consentPdmUserId:"profile-tester"};
    mocks.repository.getLatestIntent.mockResolvedValueOnce(old).mockResolvedValue(null);
    mocks.repository.getProbeJobById.mockResolvedValueOnce(job({id:"old-job",status:"expired"}));
    await enqueueSettingsSecretProbe({secretReferenceId:reference.id,autoActivate:true},metadata());
    expect(mocks.repository.updateIntent).toHaveBeenCalledWith("old-intent","blocked","native_probe_not_passed",expect.any(String));
    expect(mocks.repository.insertIntent).toHaveBeenCalledWith(expect.objectContaining({state:"pending"}));
  });
  it("same terminal receipt returns its test run without repeating effects",async()=>{
    const result={status:"passed",resultCode:null,readerVersion:"reader.v1",summary:"SolidWorks Document Manager application probe 通過。"};
    const digest=(await import("node:crypto")).createHash("sha256").update(JSON.stringify({workerId:worker.id,referenceId:reference.id,attempt:1,...result})).digest("hex");
    mocks.repository.getProbeJobById.mockResolvedValue(job({status:"passed",completionDigest:digest,completionTestRunId:"test-one"}));
    mocks.repository.getTestRunById.mockResolvedValue({id:"test-one"});
    expect(await completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,status:"passed",resultCode:null,readerVersion:"reader.v1"})).toMatchObject({id:"test-one",workflow:expect.objectContaining({referenceId:reference.id})});
    expect(mocks.repository.completeProbeJob).not.toHaveBeenCalled();expect(mocks.repository.insertTestRun).not.toHaveBeenCalled();expect(mocks.audit).not.toHaveBeenCalled();
    expect(snapshot.queryOne.mock.calls.every(([sql])=>sql.includes("windows_service_devices"))).toBe(true);
  });

  function automaticIntent(extra={}) {return {id:"intent-one",state:"pending",secretReferenceId:reference.id,probeJobId:"probe-one",kind:reference.kind,companyId:"company-one",consentPrincipalId:"principal-tester",consentPdmUserId:"profile-tester",...extra};}
  it("empty terminal reconciliation reads only device and an owner-scoped queue",async()=>{
    mocks.repository.getPendingIntentForReconciliation.mockResolvedValue(null);
    await reconcilePendingSettingsSecretActivation({...worker,owner:null});
    expect(mocks.repository.getPendingIntentForReconciliation).toHaveBeenCalledWith({principalId:worker.ownerPrincipalId,companyId:worker.companyId});
    expect(snapshot.queryOne.mock.calls.every(([sql])=>sql.includes("windows_service_devices"))).toBe(true);
    expect(mocks.authority).not.toHaveBeenCalled();
  });
  it("terminal reconciliation rejects an out-of-scope job before consent authority or activation",async()=>{
    mocks.repository.getPendingIntentForReconciliation.mockResolvedValue(automaticIntent());
    mocks.repository.getProbeJobById.mockResolvedValue(job({status:"passed",initiatorPrincipalId:"other-owner"}));
    await expect(reconcilePendingSettingsSecretActivation(worker)).rejects.toMatchObject({code:"WORKLOAD_FORBIDDEN"});
    expect(mocks.authority).not.toHaveBeenCalled();expect(mocks.repository.activateReference).not.toHaveBeenCalled();
  });
  function completedProof() {
    mocks.repository.getLatestProbeJob.mockResolvedValue(job({status:"passed"}));
    mocks.repository.getTestRunById.mockImplementation(async ()=>mocks.repository.insertTestRun.mock.calls.at(-1)?.[0]);
  }
  it("auto activation commits after the same exact probe and current human authority",async()=>{
    completedProof();mocks.repository.getLatestIntent.mockResolvedValue(automaticIntent());
    await completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,status:"passed",resultCode:null,readerVersion:"reader.v1"});
    expect(mocks.authority).toHaveBeenCalledWith(snapshot,expect.objectContaining({id:"intent-one"}));
    expect(mocks.repository.activateReference).toHaveBeenCalledOnce();expect(mocks.repository.retireActiveReferences).toHaveBeenCalledOnce();
    expect(mocks.repository.updateIntent).toHaveBeenCalledWith("intent-one","activated",null,expect.any(String),expect.any(String));
  });
  it("known withdrawal persists a truthful pass but blocks activation and keeps prior active",async()=>{
    completedProof();mocks.repository.getLatestIntent.mockResolvedValue(automaticIntent());
    const {SettingsSecretActivationDenied}=await import("@/lib/settings-secret-activation-authority");
    mocks.authority.mockRejectedValue(new SettingsSecretActivationDenied("consent_authority_revoked"));
    await completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,status:"passed",resultCode:null,readerVersion:"reader.v1"});
    expect(mocks.repository.insertTestRun).toHaveBeenCalledWith(expect.objectContaining({resultStatus:"passed"}));
    expect(mocks.repository.updateIntent).toHaveBeenCalledWith("intent-one","blocked","consent_authority_revoked",expect.any(String));
    expect(mocks.repository.retireActiveReferences).not.toHaveBeenCalled();expect(mocks.repository.activateReference).not.toHaveBeenCalled();
  });
  it("a dependency failure propagates to roll back completion instead of persisting a block",async()=>{
    completedProof();mocks.repository.getLatestIntent.mockResolvedValue(automaticIntent());
    const fault=new Error("synthetic transient authority unavailable");mocks.authority.mockRejectedValue(fault);
    await expect(completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,status:"passed",resultCode:null,readerVersion:"reader.v1"})).rejects.toBe(fault);
    expect(mocks.repository.updateIntent).not.toHaveBeenCalled();expect(mocks.repository.retireActiveReferences).not.toHaveBeenCalled();
  });
  it("newer explicit consent supersedes old completion without changing active",async()=>{
    mocks.repository.getLatestIntent.mockResolvedValue(automaticIntent());mocks.repository.newestConsentedVersion.mockResolvedValue(2);
    await completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,status:"passed",resultCode:null,readerVersion:"reader.v1"});
    expect(mocks.repository.updateIntent).toHaveBeenCalledWith("intent-one","superseded","newer_consent",expect.any(String));
    expect(mocks.authority).not.toHaveBeenCalled();expect(mocks.repository.retireActiveReferences).not.toHaveBeenCalled();
  });
  it("manual completion after a blocked intent cannot silently reactivate that consent",async()=>{
    mocks.repository.getLatestIntent.mockImplementation(async (_id,pendingOnly)=>pendingOnly ? null : automaticIntent({state:"blocked"}));
    await completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,status:"passed",resultCode:null,readerVersion:"reader.v1"});
    expect(mocks.authority).not.toHaveBeenCalled();expect(mocks.repository.activateReference).not.toHaveBeenCalled();expect(mocks.repository.updateIntent).not.toHaveBeenCalled();
  });
  it("summary canary is rejected without persistence, audit or echo",async()=>{
    await expect(completeSettingsSecretProbe({probeJobId:"probe-one",worker,leaseAttempt:1,status:"passed",resultCode:null,readerVersion:"reader.v1",summary:"synthetic-secret-canary"})).rejects.toMatchObject({code:"INVALID_PROBE_RESULT"});
    expect(mocks.repository.insertTestRun).not.toHaveBeenCalled();expect(mocks.audit).not.toHaveBeenCalled();
  });

});
