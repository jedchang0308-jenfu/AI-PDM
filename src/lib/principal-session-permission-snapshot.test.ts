import { beforeEach, expect, it, vi } from "vitest";
import { canAccessWorkReviewAssignment } from "@/lib/pdm-work-review";
import { principalCanManageTransferPackageInSnapshot } from "@/lib/transfer-package-principal-resource";
import catalogV7 from "../../config/access-control/jenfu-role-catalog.v7.json";

const mocks = vi.hoisted(() => ({
  catalog: vi.fn(),
  priority: vi.fn(),
  readAssignments: vi.fn(),
  preparePermissions: vi.fn(),
  employeeName: vi.fn(),
  sharedAdmin: vi.fn()
}));

vi.mock("@/lib/jenfu-principal-role-catalog", () => ({
  requirePublishedPrincipalCatalog: mocks.catalog
}));
vi.mock("@/lib/repositories/access-control-async-repository", () => ({
  AsyncAccessControlRepository: class {
    getEnforcedRolePriority = mocks.priority;
  }
}));
vi.mock("@/lib/repositories/jenfu-entitlement-repository", () => ({
  JenfuEntitlementRepository: class {
    readAssignments = mocks.readAssignments;
    preparePermissions = mocks.preparePermissions;
  },
  JenfuEntitlementRepositoryError: class extends Error {}
}));
vi.mock("@/lib/principal-employee-display-name-repository", () => ({
  readPrincipalChineseEmployeeName: mocks.employeeName
}));
vi.mock("@/lib/shared-daily-system-test-admin", async original => ({
  ...await original<typeof import("./shared-daily-system-test-admin")>(),
  isSharedDailySystemTestAdministrator: mocks.sharedAdmin
}));

import type { AsyncDatabaseClient } from "./db-async-provider";
import { createPrincipalSessionPermissions, resolvePrincipalSessionPermissions } from "./principal-session-permission-snapshot";

const actor = {
  identityIssuer: "https://issuer.example.test", identitySubject: "subject",
  principalId: "principal", employeeId: "employee", localPrincipalId: "profile",
  companyId: "company-jenfu", sessionSchemaVersion: 2 as const
};
const assignment = (assignmentId: string, roleCode: string, stableRoleId: string) => ({
  assignmentId, roleCode, stableRoleId, scopeKind: "workspace" as const, scopeKey: "current",
  validUntil: null, grantKind: "direct" as const, delegationId: null,
  subjectKind: "employee" as const, targetPrincipalId: null, sourceGrantId: "source"
});
const role = (stableRoleId: string, roleCode: string, allowed: boolean) => ({
  stableRoleId, roleCode, roleStatus: "active" as const,
  permissions: [{ kind: "action" as const, code: "pdm.drawing.view", allowed }]
});

beforeEach(() => {
  vi.clearAllMocks();
  const deniedAssignment = assignment("deny-assignment", "deny-role", "role-deny");
  const allowedAssignment = assignment("allow-assignment", "allow-role", "role-allow");
  const deniedRole = role("role-deny", "deny-role", false);
  const allowedRole = role("role-allow", "allow-role", true);
  mocks.catalog.mockResolvedValue({
    catalogVersion: "ai-pdm.role-policy.fixture", roles: [deniedRole, allowedRole]
  });
  mocks.priority.mockResolvedValue(["deny-role", "allow-role"]);
  mocks.readAssignments.mockResolvedValue({
    assignments: [deniedAssignment, allowedAssignment], sourceVersion: "source",
    nextBoundary: null, evaluatedAt: "2026-11-25T00:00:00.000Z"
  });
  mocks.preparePermissions.mockReturnValue({
    publication: { assignmentVersion: 1, assignmentVersionId: "version-one" },
    preparedAssignments: [
      { assignment: deniedAssignment, role: deniedRole },
      { assignment: allowedAssignment, role: allowedRole }
    ], evaluatedRoles: ["deny-role", "allow-role"]
  });
  mocks.employeeName.mockResolvedValue("測試者");
  mocks.sharedAdmin.mockResolvedValue(false);
});

it("bounds the snapshot by the earliest active grant without changing the login", async () => {
  const client = { kind: "postgres", queryOne: vi.fn().mockResolvedValue({ locked: true }) } as unknown as AsyncDatabaseClient;
  const prepared = mocks.preparePermissions.getMockImplementation()!();
  prepared.preparedAssignments[0].assignment.validUntil = "2026-11-26T04:00:00Z";
  prepared.preparedAssignments[1].assignment.validUntil = "2026-11-25T11:59:00+08:00";
  const { snapshot } = await createPrincipalSessionPermissions(client, actor, "human_personal", undefined, "session-hash");
  expect(snapshot.grantsExpireAt).toBe("2026-11-25T03:59:00.000Z");
});

it("retains same-scope candidates and resolves the effective capability as a role union", async () => {
  const client = {
    kind: "postgres", queryOne: vi.fn().mockResolvedValue({ locked: true })
  } as unknown as AsyncDatabaseClient;
  const { snapshot } = await createPrincipalSessionPermissions(
    client, actor, "human_personal", undefined, "session-hash");
  const candidates = snapshot.permissions["action:numbering.workspace.view:1"];
  expect(snapshot).toMatchObject({ version: 1, resolutionVersion: 2 });
  expect(candidates).toEqual([
    [0, false, "deny-role", "deny-assignment"],
    [0, true, "allow-role", "allow-assignment"]
  ]);
  const [decision] = resolvePrincipalSessionPermissions(snapshot,
    { principalId: actor.principalId, companyId: actor.companyId },
    [{ permissionKind: "action", permissionCode: "numbering.workspace.view", resourceGroup: "drawing" }], {});
  expect(decision).toMatchObject({ allowed: true, roleCode: "allow-role", assignmentId: "allow-assignment" });
});

it("keeps v2 administrator capability within the validated global company scope", async () => {
  const client = {
    kind: "postgres", queryOne: vi.fn().mockResolvedValue({ locked: true })
  } as unknown as AsyncDatabaseClient;
  const administrator = {
    ...assignment("admin-grant", "application_system_admin", "role-application-system-admin"),
    scopeKind: "global" as const, scopeKey: null, subjectKind: "principal" as const,
    targetPrincipalId: actor.principalId, sourceGrantId: "admin-grant",
    catalogVersion: "ai-pdm.administration.2026-12-01.v2"
  };
  const adminRole = {
    ...role("role-application-system-admin", "application_system_admin", true),
    permissions: [{ kind: "action" as const, code: "settings.admin_matrix", allowed: true }]
  };
  mocks.readAssignments.mockResolvedValue({
    assignments: [administrator], sourceVersion: "source", nextBoundary: "2026-12-02T00:00:00Z",
    evaluatedAt: "2026-12-01T00:00:00Z"
  });
  mocks.preparePermissions.mockReturnValue({
    publication: { assignmentVersion: 2, assignmentVersionId: "version-two" },
    preparedAssignments: [{ assignment: administrator, role: adminRole }],
    evaluatedRoles: ["application_system_admin"]
  });
  const { snapshot } = await createPrincipalSessionPermissions(
    client, actor, "human_personal", undefined, "session-hash");
  expect(snapshot).not.toHaveProperty("nextExpiry");
  for (const platformGrantId of [undefined, "other-grant", "admin-grant"]) {
    mocks.readAssignments.mockResolvedValueOnce({
      assignments: [administrator], platformGrantId, sourceVersion: "source", evaluatedAt: "2026-12-01T00:00:00Z"
    });
    const { snapshot: permissions } = await createPrincipalSessionPermissions(
      client, actor, "human_personal", undefined, "session-hash");
    const full = platformGrantId === "admin-grant";
    const verified = { permissions, session: {principalId:actor.principalId}, profile: { companyId: actor.companyId, pdmUserId: "self" } } as
      import("@/lib/jenfu-principal-request-guard").VerifiedPrincipalRequest;
    const assigned = { reviewerUserId:"other", companyId:actor.companyId } as
      import("@/lib/repositories/pdm-work-review-async-repository").PdmWorkReviewRequestRecord;
    expect(canAccessWorkReviewAssignment(assigned, "self", verified)).toBe(full);
    expect(canAccessWorkReviewAssignment({ ...assigned, companyId:"other" }, "self", verified)).toBe(false);
    expect(canAccessWorkReviewAssignment({ ...assigned, reviewerUserId:null }, "self", verified)).toBe(false);
    const permissionCode = "transfer.package.review.submit";
    const [decision] = resolvePrincipalSessionPermissions(permissions, actor, [{permissionKind:"action",permissionCode}], {});
    expect(!!decision.platformSuperAdmin).toBe(full);
    expect(await principalCanManageTransferPackageInSnapshot({
      client: {query:async()=>[]} as unknown as AsyncDatabaseClient, companyId:actor.companyId,
      actorPrincipalId:actor.principalId, ownerProfileId:"other", permissionCode, decision
    })).toBe(full);
  }
  const requested = [{ permissionKind: "action" as const, permissionCode: "future.application.action" }];
  expect(resolvePrincipalSessionPermissions(snapshot, actor, requested, {})
    [0]).toMatchObject({ allowed: true, assignmentId: "admin-grant" });
  expect(resolvePrincipalSessionPermissions(snapshot, actor, requested, { workspaceCode: "company-other" })
    [0]).toMatchObject({ allowed: false, decisionCode: "entitlement_scope_mismatch" });
  expect(resolvePrincipalSessionPermissions(snapshot, actor,
    [{ ...requested[0], resourceGroups: [] }], {})[0]).toMatchObject({ allowed: false });
});

it("does not turn an existing v1 administrator session into v2 full access", async () => {
  const client = {
    kind: "postgres", queryOne: vi.fn().mockResolvedValue({ locked: true })
  } as unknown as AsyncDatabaseClient;
  const old = {
    ...assignment("old-grant", "application_system_admin", "role-application-system-admin"),
    scopeKind: "global" as const, scopeKey: null, subjectKind: "principal" as const,
    targetPrincipalId: actor.principalId, sourceGrantId: "old-grant",
    catalogVersion: "ai-pdm.administration.2026-11-08.v1"
  };
  mocks.readAssignments.mockResolvedValue({
    assignments: [old], sourceVersion: "source", nextBoundary: null,
    evaluatedAt: "2026-12-01T00:00:00Z"
  });
  mocks.preparePermissions.mockReturnValue({
    publication: { assignmentVersion: 1, assignmentVersionId: "version-one" },
    preparedAssignments: [{ assignment: old, role: {
      ...role("role-application-system-admin", "application_system_admin", true),
      permissions: [{ kind: "action" as const, code: "settings.admin_matrix", allowed: true }]
    }}],
    evaluatedRoles: ["application_system_admin"]
  });
  const { snapshot } = await createPrincipalSessionPermissions(
    client, actor, "human_personal", undefined, "session-hash");
  expect(snapshot.applicationAdministrator).toBeUndefined();
  const [decision] = resolvePrincipalSessionPermissions(snapshot, actor,
    [{ permissionKind: "action", permissionCode: "future.application.action" }], {});
  expect(decision).toMatchObject({ allowed: false, decisionCode: "permission_not_granted" });
});

it("freezes the verified shared-daily administrator's canonical job read actions at login", async () => {
  mocks.catalog.mockResolvedValueOnce(catalogV7);
  mocks.sharedAdmin.mockResolvedValueOnce(true);
  const client = {kind:"postgres",queryOne:vi.fn().mockResolvedValue({locked:true})} as unknown as AsyncDatabaseClient;
  const {snapshot} = await createPrincipalSessionPermissions(client, actor, "human_personal", undefined, "session-hash");
  expect(snapshot.sharedDailyJobReadActions).toContain("pdm.part.view");
  expect(snapshot.sharedDailyJobReadActions).not.toContain("pdm.part.edit");
});
