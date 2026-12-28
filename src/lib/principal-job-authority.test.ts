import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";
import type { PrincipalSessionPermissions } from "./principal-session-permission-snapshot";
import { hashJenfuPrincipalSessionId } from "./jenfu-principal-session-registry";
import { parsePrincipalJobInitiator, principalJobInitiatorFromVerifiedRequest,
  requireCurrentPrincipalJobAuthority, requirePrincipalJobPermissions, type PrincipalJobInitiator } from "./principal-job-authority";
import { AsyncSettingsSecretRepository, requireSettingsSecretProbeJobAuthority, type SettingsSecretProbeJob } from "./repositories/settings-secret-async-repository";
const sessionId = "original-login-identity-001";
const initiator: PrincipalJobInitiator = { kind: "verified_principal", principalId: "principal-one",
  employeeId: "employee-one", pdmUserId: "profile-one", companyId: "company-one",
  identityIssuer: "issuer", identitySubject: "subject", profileVersion: 1,
  accountLifecycleVersion: 1, authEpoch: 0, authenticatedAt: "2026-12-11T00:00:00.000Z",
  sessionIssuedAt: "2026-12-11T00:00:00.000Z", sessionIdHash: hashJenfuPrincipalSessionId(sessionId) };
const permissions = (): PrincipalSessionPermissions => ({ version: 1, resolutionVersion: 2,
  sourceVersion: "published-one", assignmentVersion: 1, assignmentVersionId: "assignment-one",
  catalogVersion: "catalog-one", employeeName: null, scopes: [["global", null]],
  permissions: Object.fromEntries(["pdm.drawing.view", "pdm.drawing.download", "pdm.model.view",
    "pdm.model.download", "settings.secret.manage"].map(code => ["action:"+code, [[0, true, "role", "assignment"]]])) });
const queryOne = vi.fn();
const client = { kind: "postgres", transactionScope: "postgres", queryOne } as unknown as AsyncDatabaseClient;
beforeEach(() => { vi.clearAllMocks(); queryOne.mockResolvedValue({ permission_snapshot: permissions() }); });
describe("original-login background job authority", () => {
  it("stores a non-login hash and rejects historical/malformed binding", () => {
    const verified = { profile: { pdmUserId: initiator.pdmUserId, companyId: initiator.companyId },
      session: { ...initiator, sessionId, issuedAt: initiator.sessionIssuedAt } } as unknown as VerifiedPrincipalRequest;
    expect(principalJobInitiatorFromVerifiedRequest(verified)).toEqual(initiator);
    expect(parsePrincipalJobInitiator(JSON.stringify(initiator))).toEqual(initiator);
    const { sessionIdHash: _hash, ...legacy } = initiator;
    expect(parsePrincipalJobInitiator(legacy)).toBeNull();
    expect(parsePrincipalJobInitiator({ ...initiator, sessionIdHash: sessionId })).toBeNull();
    expect(parsePrincipalJobInitiator({ ...initiator, sessionId: "not-permitted" })).toBeNull();
  });
  it("checks the central login with the locked local snapshot without resolving roles again", async () => {
    await requireCurrentPrincipalJobAuthority(client, initiator,
      { linkedEntityType: "drawing_revision", documentCategory: "cad_3d", action: "view_and_download" });
    expect(queryOne).toHaveBeenCalledOnce();
    const [sql, params] = queryOne.mock.calls[0];
    expect(params).toEqual(initiator);
    expect(sql).toContain("session.session_id_hash=:sessionIdHash");
    expect(sql).toContain("FOR SHARE OF session");
    expect(sql).toContain("session.revoked_at IS NULL");
    expect(sql.match(/platform_contract\.\w+/gu)).toEqual(["platform_contract.login_active_v1"]);
    expect(sql).toContain("account.account_status='active'");
    expect(sql).not.toMatch(/orgmaster_contract|read_principal_login_state|local_host_test_people/);
  });
  it("uses original allows and denies without current entitlement resolution", async () => {
    await requireCurrentPrincipalJobAuthority(client, initiator, { linkedEntityType: "drawing_revision" });
    const denied = permissions(); denied.permissions["action:pdm.drawing.view"] = [[0, false, "role", "assignment"]];
    queryOne.mockResolvedValue({ permission_snapshot: denied });
    await expect(requireCurrentPrincipalJobAuthority(client, initiator, { linkedEntityType: "drawing_revision" }))
      .rejects.toMatchObject({ code: "PRINCIPAL_JOB_RESOURCE_VIEW_DENIED", status: 403 });
  });
  it("rejects a terminated or expired original login without adopting another login", async () => {
    queryOne.mockResolvedValue(null);
    await expect(requireCurrentPrincipalJobAuthority(client, initiator, { linkedEntityType: "drawing_revision" }))
      .rejects.toMatchObject({ code: "PRINCIPAL_JOB_INITIATOR_REVOKED", status: 403 });
    expect(queryOne).toHaveBeenCalledOnce();
  });
  it("enforces company and project scope", async () => {
    const scoped = permissions(); scoped.scopes = [["project", "project-one"]];
    queryOne.mockResolvedValue({ permission_snapshot: scoped });
    const operation = [{ permissionKind: "action" as const, permissionCode: "settings.secret.manage" }];
    await requirePrincipalJobPermissions(client, initiator, operation, { projectCode: "project-one" });
    await expect(requirePrincipalJobPermissions(client, initiator, operation, { projectCode: "project-two" }))
      .rejects.toMatchObject({ status: 403 });
    await expect(requirePrincipalJobPermissions(client, initiator, operation, { workspaceCode: "other", projectCode: "project-one" }))
      .rejects.toMatchObject({ status: 403 });
  });
  it("uses the same local/native snapshot and checks local identity activity", async () => {
    await requireCurrentPrincipalJobAuthority(client, { ...initiator, identityIssuer: "urn:ai-pdm:standalone-test" },
      { linkedEntityType: "shared_model" });
    expect(queryOne.mock.calls[0][0]).toContain("local_host_test_people");
    expect(queryOne.mock.calls[0][0]).not.toMatch(/orgmaster_contract|person.version/);
  });
  it("requires the assembly edit permission together with byte access in one session read", async () => {
    await expect(requireCurrentPrincipalJobAuthority(client, initiator,
      {linkedEntityType:"drawing_revision",documentCategory:"cad_3d",action:"view_and_download"},
      {additionalPermissions:[{permissionKind:"action",permissionCode:"numbering.workspace.update",resourceGroup:"drawing"}]}))
      .rejects.toMatchObject({status:403});
    expect(queryOne).toHaveBeenCalledOnce();
  });
  it("honors only the shared-daily job actions frozen at login within its company", async () => {
    const snapshot = permissions();
    snapshot.sharedDailyJobReadActions = ["pdm.part.view"];
    queryOne.mockResolvedValue({ permission_snapshot: snapshot });
    const read = [{permissionKind:"action",permissionCode:"pdm.part.view"}] as const;
    await requirePrincipalJobPermissions(client, initiator, read);
    await expect(requirePrincipalJobPermissions(client, initiator, read, {workspaceCode:"other"})).rejects.toMatchObject({status:403});
    await expect(requirePrincipalJobPermissions(client, initiator,
      [{permissionKind:"action",permissionCode:"pdm.part.download"}])).rejects.toMatchObject({status:403});
  });
  it("does not lock explicitly read-only source checks", async () => {
    await requireCurrentPrincipalJobAuthority(client, initiator, { linkedEntityType: "drawing_revision" }, { lock: false });
    expect(queryOne.mock.calls[0][0]).not.toContain("FOR SHARE");
  });
  it("fails closed on non-PG authority and unknown resources", async () => {
    await expect(requireCurrentPrincipalJobAuthority({ ...client, kind: "sqlite" }, initiator,
      { linkedEntityType: "drawing_revision" })).rejects.toMatchObject({ status: 403 });
    await expect(requireCurrentPrincipalJobAuthority(client, initiator, { linkedEntityType: "unknown" }))
      .rejects.toMatchObject({ status: 503 });
  });
});
describe("probe original-login authority", () => {
  it("keeps unsupported backend claims empty and heartbeats refused without accessing human state",async()=>{
    const queryOne=vi.fn();
    const sqlite={kind:"sqlite",queryOne,transaction:async(fn:(db:unknown)=>unknown)=>fn(sqlite)} as unknown as AsyncDatabaseClient;
    const repository=new AsyncSettingsSecretRepository(sqlite);
    const owner={principalId:"p",companyId:"c"};
    const worker={id:"device:instance",ownerPrincipalId:"p",companyId:"c"} as never;
    expect(await repository.claimProbeJob("device:instance","c",new Date().toISOString(),2,owner,worker)).toBeNull();
    expect(await repository.heartbeatProbeJob("job","device:instance","c",new Date().toISOString(),1,owner,worker)).toBe(false);
    expect(queryOne).not.toHaveBeenCalled();
  });
  const job = { initiatorAuthorityJson: initiator, initiatorPrincipalId: initiator.principalId,
    initiatorProfileVersion: initiator.profileVersion, createdBy: initiator.pdmUserId, companyId: initiator.companyId } as SettingsSecretProbeJob;
  it("requires the saved settings permission", async () => {
    await requireSettingsSecretProbeJobAuthority(client, job);
    const denied = permissions(); delete denied.permissions["action:settings.secret.manage"];
    queryOne.mockResolvedValue({ permission_snapshot: denied });
    await expect(requireSettingsSecretProbeJobAuthority(client, job)).rejects.toMatchObject({ status: 403 });
  });
  it.each([{ companyId: "other" }, { initiatorPrincipalId: "other" }, { createdBy: "other" },
    { initiatorProfileVersion: 2 }, { initiatorAuthorityJson: null }])("rejects invalid owner %o", async change => {
      await expect(requireSettingsSecretProbeJobAuthority(client, { ...job, ...change })).rejects.toMatchObject({ status: 403 });
      expect(queryOne).not.toHaveBeenCalled();
    });
});
