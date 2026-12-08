import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { localHostMode, LOCAL_HOST_ISSUER } from "@/lib/local-host";
import { JenfuPrincipalAccountRepository } from "@/lib/jenfu-principal-account-repository";
import { requirePublishedPrincipalCatalog } from "@/lib/jenfu-principal-role-catalog";
import { aiPdmAdministrativeRole } from "@/lib/administrative-capability-definition";
import { rolePolicyPermissionDecision, type PolicyResourceGroup } from "@/lib/role-policy-permission-mapping";
import registry from "../../config/access-control/role-policy-editor-registry.v3.json" with { type: "json" };

type Identity = { principalId: string; employeeId: string; pdmUserId: string; companyId: string;
  identityIssuer: string; identitySubject: string };
type Operation = { permissionKind: "page" | "action"; permissionCode: string;
  resourceGroup?: PolicyResourceGroup; resourceGroups?: readonly PolicyResourceGroup[] };

/** Durable local jobs use the current local person and policy, never an OrgMaster grant or saved allow. */
export async function localHostBackgroundAuthority(snapshot: AsyncDatabaseClient, identity: Identity,
  operations: readonly Operation[] = [], basis?: { authEpoch: number; profileVersion: number;
    accountLifecycleVersion: number; sessionIssuedAt: string }) {
  if (identity.identityIssuer !== LOCAL_HOST_ISSUER) return null;
  const denied = () => { throw Object.assign(new Error("LOCAL_HOST_BACKGROUND_DENIED"), { code: "permission_not_granted", status: 403 }); };
  if (localHostMode() !== "standalone" || snapshot.kind !== "postgres") return denied();
  const id = identity.identitySubject;
  if (identity.principalId !== `pdm-standalone-${id}` || identity.pdmUserId !== `pdm-standalone-${id}-user` ||
      identity.employeeId !== `pdm-standalone-employee-${id}` || identity.companyId !== "company-jenfu") return denied();
  const person = await snapshot.queryOne<{ role_id: string; version: number; scope_kind: string; scope_key: string | null }>(
    "SELECT role_id,version,scope_kind,scope_key FROM ai_pdm_core.local_host_test_people WHERE id=:id AND active", { id });
  const account = await new JenfuPrincipalAccountRepository(snapshot).requireActive(identity.principalId);
  if (!person || account.pdmUserId !== identity.pdmUserId || account.employeeId !== identity.employeeId ||
      account.companyId !== identity.companyId || account.accountType !== "human_personal" ||
      !(person.scope_kind === "global" && person.scope_key === null || person.scope_kind === "workspace" && person.scope_key === identity.companyId)) return denied();
  if (basis && (Number(person.version) !== basis.authEpoch || account.profileVersion !== basis.profileVersion ||
      account.lifecycleVersion !== basis.accountLifecycleVersion || !Number.isFinite(Date.parse(basis.sessionIssuedAt)) ||
      account.sessionInvalidBefore && Date.parse(basis.sessionIssuedAt) <= Date.parse(account.sessionInvalidBefore))) return denied();
  const catalog = await requirePublishedPrincipalCatalog(snapshot);
  const role = person.role_id === aiPdmAdministrativeRole.stableRoleId ? aiPdmAdministrativeRole :
    catalog.roles.find(item => item.stableRoleId === person.role_id);
  if (!role) return denied();
  return operations.map(operation => ({ permissionCode: operation.permissionCode, principalId: identity.principalId,
    allowed: role.stableRoleId === aiPdmAdministrativeRole.stableRoleId &&
      [...role.permissions, ...registry.businessActions, ...registry.legacyBindings].some(item =>
        item.kind === operation.permissionKind && item.code === operation.permissionCode) ||
      rolePolicyPermissionDecision(role, operation.permissionKind, operation.permissionCode,
        catalog.catalogVersion.startsWith("ai-pdm.role-policy."), operation.resourceGroup, operation.resourceGroups) === "allowed",
    decisionCode: "local_current_policy", roleCode: role.roleCode, assignmentId: `standalone-${id}`,
    publishedAssignmentVersion: Number(person.version) }));
}
