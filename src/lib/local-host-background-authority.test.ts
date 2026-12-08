import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "./db-async-provider";
const state = vi.hoisted(() => ({ mode: "standalone" as string | null, active: true, version: 2, role: "role-rd" }));
vi.mock("./local-host", () => ({ LOCAL_HOST_ISSUER: "urn:ai-pdm:standalone-test", localHostMode: () => state.mode }));
vi.mock("./jenfu-principal-account-repository", () => ({ JenfuPrincipalAccountRepository: class {
  async requireActive() { if (!state.active) throw new Error("inactive"); return { pdmUserId: "pdm-standalone-engineer-user",
    employeeId: "pdm-standalone-employee-engineer", companyId: "company-jenfu", accountType: "human_personal",
    profileVersion: 1, lifecycleVersion: 1, sessionInvalidBefore: null }; }
} }));
vi.mock("./jenfu-principal-role-catalog", () => ({ requirePublishedPrincipalCatalog: async () => ({
  catalogVersion: "ai-pdm.role-policy.test", roles: [{ stableRoleId: "role-rd", roleCode: "rd", permissions: [
    { kind: "action", code: "pdm.model.view", allowed: true }, { kind: "action", code: "pdm.model.download", allowed: false }] }] }) }));
import { localHostBackgroundAuthority } from "./local-host-background-authority";
const identity = { principalId: "pdm-standalone-engineer", pdmUserId: "pdm-standalone-engineer-user",
  employeeId: "pdm-standalone-employee-engineer", companyId: "company-jenfu",
  identityIssuer: "urn:ai-pdm:standalone-test", identitySubject: "engineer" };
const basis = { authEpoch: 2, profileVersion: 1, accountLifecycleVersion: 1, sessionIssuedAt: "2026-12-08T00:00:00Z" };
const snapshot = { kind: "postgres", queryOne: vi.fn(async () => ({ role_id: state.role, version: state.version,
  scope_kind: "workspace", scope_key: "company-jenfu" })) } as unknown as AsyncDatabaseClient;
beforeEach(() => { state.mode = "standalone"; state.active = true; state.version = 2; state.role = "role-rd"; });
describe("standalone background authority", () => {
  it("leaves real identities to the existing authorization path", async () => {
    expect(await localHostBackgroundAuthority(snapshot, { ...identity, identityIssuer: "real" })).toBeNull();
  });
  it("rejects local identities outside standalone", async () => {
    state.mode = null; await expect(localHostBackgroundAuthority(snapshot, identity)).rejects.toThrow("DENIED");
    state.mode = "integrated"; await expect(localHostBackgroundAuthority(snapshot, identity)).rejects.toThrow("DENIED");
  });
  it("rejects identity substitutions and inactive people", async () => {
    await expect(localHostBackgroundAuthority(snapshot, { ...identity, companyId: "other" })).rejects.toThrow("DENIED");
    state.active = false; await expect(localHostBackgroundAuthority(snapshot, identity)).rejects.toThrow("inactive");
  });
  it("rejects queued work after the person's authority version changes", async () => {
    state.version = 3; await expect(localHostBackgroundAuthority(snapshot, identity, [], basis)).rejects.toThrow("DENIED");
  });
  it("uses current policy including explicit download denial", async () => {
    const decisions = await localHostBackgroundAuthority(snapshot, identity, [
      { permissionKind: "action", permissionCode: "pdm.model.view" },
      { permissionKind: "action", permissionCode: "pdm.model.download" }], basis);
    expect(decisions?.map(item => item.allowed)).toEqual([true, false]);
  });
  it("gives the local application administrator all registered actions, never unknown actions", async () => {
    state.role = "role-application-system-admin";
    const decisions = await localHostBackgroundAuthority(snapshot, identity, [
      { permissionKind: "action", permissionCode: "pdm.model.download" },
      { permissionKind: "action", permissionCode: "invented.permission" }], basis);
    expect(decisions?.map(item => item.allowed)).toEqual([true, false]);
  });
});
