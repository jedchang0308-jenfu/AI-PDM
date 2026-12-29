import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { AI_PDM_ADMINISTRATIVE_DEFINITION_VERSION } from "@/lib/administrative-capability-definition";
import type { JenfuVerifiedAuthorizationActor } from "@/lib/jenfu-entitlement-contract";
import type { PrincipalResourceScope, PrincipalWorkspacePermission } from "@/lib/jenfu-principal-permission-service";
import { requirePublishedPrincipalCatalog } from "@/lib/jenfu-principal-role-catalog";
import { AsyncAccessControlRepository } from "@/lib/repositories/access-control-async-repository";
import { JenfuEntitlementRepository, JenfuEntitlementRepositoryError } from "@/lib/repositories/jenfu-entitlement-repository";
import { rolePolicyPermissionDecision, type PolicyResourceGroup } from "@/lib/role-policy-permission-mapping";
import { readPrincipalChineseEmployeeName } from "@/lib/principal-employee-display-name-repository";
import { isSharedDailySystemTestAdministrator, requireSharedDailySystemTestAdminOperations } from "@/lib/shared-daily-system-test-admin";
import registry from "../../config/access-control/role-policy-editor-registry.v3.json" with { type: "json" };

const groups: readonly PolicyResourceGroup[] = ["drawing", "part", "model", "transfer"];
const contexts = [undefined, ...Array.from({ length: 15 }, (_, index) =>
  groups.filter((_, groupIndex) => (index + 1) & (1 << groupIndex)))];

type Scope = ["global" | "workspace" | "project", string | null];
type Candidate = [scope: number, allowed: boolean, roleCode: string, assignmentId: string];
export type PrincipalSessionPermissions = {
  version: 1;
  verifiedAiLoginSource?: "portal" | "projed";
  resolutionVersion: 2;
  grantsExpireAt?: string | null;
  sourceVersion: string;
  assignmentVersion: number;
  assignmentVersionId: string;
  catalogVersion: string;
  employeeName: string | null;
  canManageRolePolicy?: boolean;
  applicationAdministrator?: Candidate;
  platformGrantId?: string;
  sharedDailyJobReadActions?: string[];
  scopes: Scope[];
  permissions: Record<string, Candidate[]>;
};

export function activeGrantsSql(alias: "session" | "s") {
  const snapshot = alias + ".permission_snapshot";
  // Only an explicit JSON null proves no time limit. Legacy snapshots need a new handoff.
  return "AND (" + snapshot + "->'grantsExpireAt'='null'::jsonb OR (" + snapshot +
    "->>'grantsExpireAt')::timestamptz > clock_timestamp())";
}

export function principalPermissionSnapshotsEnabled() {
  return process.env.PDM_SESSION_REVOCATION_ENABLED === "1" &&
    process.env.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED === "1";
}

export async function createPrincipalSessionPermissions(client: AsyncDatabaseClient,
  actor: JenfuVerifiedAuthorizationActor, accountType: "human_personal" | "human_privileged",
  provisionAuthority: unknown, sessionHash: string) {
  const catalog = await requirePublishedPrincipalCatalog(client);
  const catalogLocked = await client.queryOne<{ locked: boolean }>(`
    SELECT ai_pdm_core.lock_principal_session_catalog_v1(:version) AS locked
  `, { version: catalog.catalogVersion });
  if (catalogLocked?.locked !== true) throw new Error("PRINCIPAL_SESSION_CATALOG_UNAVAILABLE");
  const rolePriority = await new AsyncAccessControlRepository(client).getEnforcedRolePriority([]);
  const entitlement = new JenfuEntitlementRepository(client, catalog);
  const { assignments, sourceVersion, evaluatedAt, platformGrantId, nextBoundary } =
    await entitlement.readAssignments(actor, true, provisionAuthority, sessionHash);
  const decisionAt = new Date(evaluatedAt ?? "");
  if (!sourceVersion || !Number.isFinite(decisionAt.getTime())) throw new Error("PRINCIPAL_SESSION_AUTHORITY_INVALID");
  if (assignments.length === 0) throw new JenfuEntitlementRepositoryError("permission_not_granted");
  const { publication, preparedAssignments } = entitlement.preparePermissions(actor, assignments, rolePriority, decisionAt);
  const dynamic = catalog.catalogVersion.startsWith("ai-pdm.role-policy.");
  const scopes: Scope[] = [];
  const permissions: PrincipalSessionPermissions["permissions"] = {};
  for (const { assignment, role } of preparedAssignments) {
    let scope = scopes.findIndex(([kind, key]) => kind === assignment.scopeKind && key === assignment.scopeKey);
    if (scope < 0) scope = scopes.push([assignment.scopeKind, assignment.scopeKey]) - 1;
    const operations = new Set(role.permissions.map(({ kind, code }) => `${kind}:${code}`));
    if (dynamic) {
      for (const operation of [...registry.businessActions, ...registry.legacyBindings]) {
        operations.add(`${operation.kind}:${operation.code}`);
      }
    }
    for (const operation of operations) {
      const separator = operation.indexOf(":");
      const kind = operation.slice(0, separator) as "page" | "action";
      const code = operation.slice(separator + 1);
      for (const [mask, selectedGroups] of contexts.entries()) {
        const decision = rolePolicyPermissionDecision(role, kind, code, dynamic, undefined, selectedGroups);
        if (decision === "not_granted") continue;
        const key = mask === 0 ? operation : `${operation}:${mask}`;
        const list = permissions[key] ??= [];
        if (!list.some(candidate => candidate[0] === scope && candidate[1] === (decision === "allowed") &&
          candidate[2] === role.roleCode && candidate[3] === assignment.assignmentId)) {
          list.push([scope, decision === "allowed", role.roleCode, assignment.assignmentId]);
        }
      }
    }
  }
  const sharedDailySystemTestAdmin = await isSharedDailySystemTestAdministrator(client, actor);
  let sharedDailyJobReadActions: string[] | undefined;
  if (sharedDailySystemTestAdmin) {
    const role = catalog.roles.find(candidate => candidate.stableRoleId === "role-system-admin");
    if (!role) throw new Error("SHARED_DAILY_SYSTEM_TEST_ADMIN_CATALOG_INVALID");
    const operations = requireSharedDailySystemTestAdminOperations(role);
    sharedDailyJobReadActions = registry.businessActions.filter(action =>
      /^pdm\.(drawing|part|model|transfer)\.(view|download)$/u.test(action.code) &&
      action.legacyOperationBindings.length > 0 && action.legacyOperationBindings.every(binding =>
        operations.some(operation => operation.kind === binding.kind && operation.code === binding.code)))
      .map(action => action.code);
    let scope = scopes.findIndex(([kind, key]) => kind === "global" && key === null);
    if (scope < 0) scope = scopes.push(["global", null]) - 1;
    for (const { kind, code } of operations) {
      const operation = `${kind}:${code}`;
      for (const mask of contexts.keys()) {
        const key = mask === 0 ? operation : `${operation}:${mask}`;
        const list = permissions[key] ??= [];
        if (!list.some(candidate => candidate[0] === scope && candidate[1] === true &&
          candidate[2] === role.roleCode && candidate[3] === "shared-daily-system-test-admin")) {
          list.unshift([scope, true, role.roleCode, "shared-daily-system-test-admin"]);
        }
      }
    }
  }
  const manager = sharedDailySystemTestAdmin || preparedAssignments.some(({ assignment }) =>
    assignment.grantKind === "direct" && assignment.delegationId === null &&
    assignment.subjectKind === "principal" && assignment.targetPrincipalId === actor.principalId &&
    assignment.scopeKind === "global" && assignment.scopeKey === null &&
    ((assignment.stableRoleId === "role-application-system-admin" && assignment.sourceGrantId !== null) ||
      (assignment.stableRoleId === "role-system-admin" && assignment.roleCode === "system_admin" &&
        accountType === "human_privileged")));
  // preparePermissions already verified the exact Principal, grant source and
  // fixed definition. Keep the grant as a normal global-scope candidate.
  const administrator = preparedAssignments.find(({ assignment }) =>
    assignment.stableRoleId === "role-application-system-admin" &&
    assignment.catalogVersion === AI_PDM_ADMINISTRATIVE_DEFINITION_VERSION);
  const administratorScope = administrator
    ? scopes.findIndex(([kind, key]) => kind === "global" && key === null) : -1;
  if (administrator && administratorScope < 0) throw new Error("PRINCIPAL_SESSION_AUTHORITY_INVALID");
  // Expire the derived permissions, never the user's Platform login.
  const grantEnd = preparedAssignments.reduce((end, { assignment }) =>
    assignment.validUntil === null ? end : Math.min(end, Date.parse(assignment.validUntil)),
    nextBoundary == null ? Infinity : Date.parse(nextBoundary));
  const snapshot: PrincipalSessionPermissions = {
    grantsExpireAt: grantEnd === Infinity ? null : new Date(grantEnd).toISOString(),
    version: 1, resolutionVersion: 2, sourceVersion, assignmentVersion: publication.assignmentVersion,
    assignmentVersionId: publication.assignmentVersionId, catalogVersion: catalog.catalogVersion,
    employeeName: await readPrincipalChineseEmployeeName(client, actor.principalId, actor.employeeId),
    canManageRolePolicy: manager, sharedDailyJobReadActions,
    ...(platformGrantId && administrator?.assignment.assignmentId === platformGrantId ? { platformGrantId } : {}),
    applicationAdministrator: administrator
      ? [administratorScope, true, "application_system_admin", administrator.assignment.assignmentId] : undefined,
    scopes, permissions
  };
  return { snapshot };
}

export function resolvePrincipalSessionPermissions(snapshot: PrincipalSessionPermissions,
  actor: { principalId: string; companyId: string }, permissions: readonly PrincipalWorkspacePermission[],
  resource: PrincipalResourceScope) {
  return permissions.map(({ permissionKind, permissionCode, resourceGroup, resourceGroups }) => {
    // Single-group and multi-group operations share the registry's group filter.
    const selected = resourceGroups ?? (resourceGroup ? [resourceGroup] : undefined);
    const mask = selected?.reduce((bits, group) => bits | (1 << groups.indexOf(group)), 0);
    const candidates: Candidate[] = mask === undefined || (mask > 0 && mask < 16)
      ? [...(snapshot.applicationAdministrator ? [snapshot.applicationAdministrator] : []),
        ...(snapshot.permissions[`${permissionKind}:${permissionCode}${mask === undefined ? "" : `:${mask}`}`] ?? [])]
      : [];
    const sameCompany = (resource.workspaceCode ?? actor.companyId) === actor.companyId;
    const unboundSharedDrawing = resource.projectCode == null && sameCompany &&
      (resourceGroup === "drawing" || (resourceGroups?.length === 1 && resourceGroups[0] === "drawing"));
    const matching = candidates.filter(([scope]) => {
      const [kind, key] = snapshot.scopes[scope];
      if (kind === "global") return sameCompany;
      if (kind === "project") return sameCompany && !!key && (unboundSharedDrawing || key === resource.projectCode);
      return actor.companyId === "company-jenfu" && sameCompany && (key === "current" || key === actor.companyId);
    });
    // Downstream ownership filters consume the winning role. Prefer the
    // verified full grant over a narrower job, still within the same company.
    const match = matching.find(([, allowed]) => allowed) ?? matching[0];
    return {
      allowed: match?.[1] === true, permissionCode,
      decisionCode: match ? match[1] ? "allowed" : "permission_explicit_deny"
        : candidates.length ? "entitlement_scope_mismatch" : "permission_not_granted",
      roleCode: match?.[1] === true ? match[2] : null,
      assignmentId: match?.[1] === true ? match[3] : null,
      ...(match?.[1] && match === snapshot.applicationAdministrator && match[3] === snapshot.platformGrantId
        ? { platformSuperAdmin: true } : {}),
      principalId: actor.principalId, publishedAssignmentVersion: snapshot.assignmentVersion
    };
  });
}
