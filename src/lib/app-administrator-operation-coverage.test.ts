import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolvePrincipalSessionPermissions, type PrincipalSessionPermissions } from "./principal-session-permission-snapshot";
import { AI_PDM_ADMINISTRATIVE_DEFINITION_VERSION, AI_PDM_ADMINISTRATIVE_DEFINITION_SHA256 } from "./administrative-capability-definition";
import type { PrincipalWorkspacePermission } from "./jenfu-principal-permission-service";

const registry = JSON.parse(readFileSync(new URL("../../config/access-control/role-policy-editor-registry.v3.json", import.meta.url), "utf8"));
const routeMap = JSON.parse(readFileSync(new URL("../../config/access-control/jenfu-route-permission-map.v2.json", import.meta.url), "utf8"));
const operations = new Map<string, PrincipalWorkspacePermission>();
for (const operation of [...registry.businessActions, ...registry.legacyBindings]) {
  operations.set(operation.kind + ":" + operation.code, { permissionKind: operation.kind, permissionCode: operation.code });
}
for (const route of routeMap.entries) {
  if (route.authorizationMode === "permission") operations.set("action:" + route.permissionCode,
    { permissionKind: "action", permissionCode: route.permissionCode });
}
const actor = { principalId: "verified-ai-pdm-administrator", companyId: "company-jenfu" };
const snapshot: PrincipalSessionPermissions = {
  version: 1, resolutionVersion: 2, sourceVersion: "verified-publication", assignmentVersion: 2,
  assignmentVersionId: "publication-2", catalogVersion: "ai-pdm.role-catalog.2026-10-10.v7",
  employeeName: null, scopes: [["global", null]], permissions: {},
  applicationAdministrator: [0, true, "application_system_admin", "exact-app-grant"]
};
describe("all registered PDM principal operations", () => {
  it("pins the current full-App definition and covers every manifest and registry operation", () => {
    expect(AI_PDM_ADMINISTRATIVE_DEFINITION_VERSION).toBe("ai-pdm.administration.2026-12-01.v2");
    expect(AI_PDM_ADMINISTRATIVE_DEFINITION_SHA256).toBe("cb5faa69f9adf0055f0ee9fb2dd72840a94823d18a802ff8f6b8654355e630e4");
    expect(operations.size).toBeGreaterThan(50);
    expect(routeMap.entries.filter((entry: { authorizationMode: string }) => entry.authorizationMode === "permission").length)
      .toBeGreaterThan(100);
    const decisions = resolvePrincipalSessionPermissions(snapshot, actor, [...operations.values()], { workspaceCode: "company-jenfu" });
    expect(decisions).toHaveLength(operations.size);
    expect(decisions.every(decision => decision.allowed && decision.roleCode === "application_system_admin")).toBe(true);
  });
  it.each(["drawing", "part", "model", "transfer"] as const)("covers %s operations while retaining company scope", group => {
    const requested = [...operations.values()].map(operation => ({ ...operation, resourceGroup: group }));
    expect(resolvePrincipalSessionPermissions(snapshot, actor, requested, { projectCode: "any-project" })
      .every(decision => decision.allowed)).toBe(true);
    expect(resolvePrincipalSessionPermissions(snapshot, actor, requested, { workspaceCode: "another-company" })
      .every(decision => !decision.allowed)).toBe(true);
  });
  it("keeps the effective administrator scope when a narrower job assignment also allows the action", () => {
    const read = { permissionKind: "action", permissionCode: "submission.view" } as const;
    const mixed: PrincipalSessionPermissions = {
      ...snapshot,
      permissions: { "action:submission.view": [[0, true, "rd", "job-assignment"]] },
    };
    // List and detail filters use the winning role to determine ownership restrictions.
    const decide = (s: PrincipalSessionPermissions) =>
      resolvePrincipalSessionPermissions(s, actor, [read], { projectCode: "another-project" })[0];
    expect(decide(mixed)).toEqual(decide(snapshot));
    expect(decide({ ...mixed, applicationAdministrator: undefined }))
      .toMatchObject({ allowed: true, roleCode: "rd", assignmentId: "job-assignment" });
  });
  it.each(["ordinary", "read-only", "other-app-administrator", "unverified platform role label"])("%s alone receives no implicit PDM operations", () => {
    const withoutGrant = { ...snapshot, applicationAdministrator: undefined };
    expect(resolvePrincipalSessionPermissions(withoutGrant, actor, [...operations.values()], {})
      .every(decision => !decision.allowed)).toBe(true);
  });
});
