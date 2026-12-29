import { activeGrantsSql } from "@/lib/principal-session-permission-snapshot";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { CENTRAL_LOGIN_SQL, hashJenfuPrincipalSessionId } from "@/lib/jenfu-principal-session-registry";
import { resolvePrincipalSessionPermissions, type PrincipalSessionPermissions } from "@/lib/principal-session-permission-snapshot";
import type { PrincipalResourceScope, PrincipalWorkspacePermission } from "@/lib/jenfu-principal-permission-service";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { canonicalCapabilityGroups } from "@/lib/principal-resource-capability";

/** Durable initiator data only; it cannot recreate or extend the original session. */
export type PrincipalJobInitiator = Readonly<{
  kind: "verified_principal";
  principalId: string;
  employeeId: string;
  pdmUserId: string;
  companyId: string;
  identityIssuer: string;
  identitySubject: string;
  profileVersion: number;
  accountLifecycleVersion: number;
  authEpoch: number;
  authenticatedAt: string;
  sessionIssuedAt: string;
  sessionIdHash: string;
}>;

/** Canonical entity/category/role values are resolved from owner rows by the caller. */
export type PrincipalJobCanonicalResource = Readonly<{
  linkedEntityType: string;
  documentCategory?: string | null;
  capabilityRole?: string | null;
  action?: "view" | "download" | "view_and_download";
  projectCode?: string | null;
}>;

export class PrincipalJobAuthorityError extends Error {
  constructor(readonly code: "PRINCIPAL_JOB_AUTHORITY_UNAVAILABLE" | "PRINCIPAL_JOB_INITIATOR_REVOKED" |
    "PRINCIPAL_JOB_RESOURCE_UNAVAILABLE" | "PRINCIPAL_JOB_RESOURCE_VIEW_DENIED", readonly status: 403 | 503) {
    super(code);
    this.name = "PrincipalJobAuthorityError";
  }
  get httpStatus() { return this.status; }
}

function requiredText(value: unknown, maxLength = 255): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength &&
    value.trim() === value && /\S/u.test(value) && !/[\u0000-\u001f\u007f]/u.test(value);
}

function requiredVersion(value: unknown, allowZero = false): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= (allowZero ? 0 : 1);
}

function requiredTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 && value.trim() === value &&
    Number.isFinite(Date.parse(value));
}

/** Copy only facts produced by the verified request guard. */
export function principalJobInitiatorFromVerifiedRequest(verified: VerifiedPrincipalRequest): PrincipalJobInitiator {
  return {
    kind: "verified_principal",
    principalId: verified.session.principalId,
    employeeId: verified.session.employeeId,
    pdmUserId: verified.profile.pdmUserId,
    companyId: verified.profile.companyId,
    identityIssuer: verified.session.identityIssuer,
    identitySubject: verified.session.identitySubject,
    profileVersion: verified.session.profileVersion,
    accountLifecycleVersion: verified.session.accountLifecycleVersion,
    authEpoch: verified.session.authEpoch,
    authenticatedAt: verified.session.authenticatedAt,
    sessionIssuedAt: verified.session.issuedAt,
    sessionIdHash: hashJenfuPrincipalSessionId(verified.session.sessionId)
  };
}

/** PostgreSQL JSONB drivers return objects; older metadata columns may return JSON text. */
export function parsePrincipalJobInitiator(value: unknown): PrincipalJobInitiator | null {
  let parsed = value;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed) as unknown; }
    catch { return null; }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const row = parsed as Record<string, unknown>;
  const keys = Object.keys(row).sort();
  const expected = ["accountLifecycleVersion", "authEpoch", "authenticatedAt", "companyId",
    "employeeId", "identityIssuer", "identitySubject", "kind", "pdmUserId", "principalId",
    "profileVersion", "sessionIssuedAt", "sessionIdHash"].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index]) ||
    row.kind !== "verified_principal" || !requiredText(row.principalId) || !requiredText(row.employeeId) ||
    !requiredText(row.pdmUserId) || !requiredText(row.companyId) || !requiredText(row.identityIssuer, 2048) ||
    !requiredText(row.identitySubject) || !requiredVersion(row.profileVersion) ||
    !requiredVersion(row.accountLifecycleVersion) || !requiredVersion(row.authEpoch, true) ||
    !requiredTimestamp(row.authenticatedAt) || !requiredTimestamp(row.sessionIssuedAt) ||
    typeof row.sessionIdHash !== "string" || !/^[a-f0-9]{64}$/u.test(row.sessionIdHash)) return null;
  return {
    kind: "verified_principal",
    principalId: row.principalId,
    employeeId: row.employeeId,
    pdmUserId: row.pdmUserId,
    companyId: row.companyId,
    identityIssuer: row.identityIssuer,
    identitySubject: row.identitySubject,
    profileVersion: row.profileVersion,
    accountLifecycleVersion: row.accountLifecycleVersion,
    authEpoch: row.authEpoch,
    authenticatedAt: row.authenticatedAt,
    sessionIssuedAt: row.sessionIssuedAt,
    sessionIdHash: row.sessionIdHash
  };
}

/** Resolve only the original PDM login; never re-admit or recompute the person.
 * Mutations keep a shared session lock until their owning business transaction commits. */
export async function requirePrincipalJobPermissions(client: AsyncDatabaseClient, initiator: PrincipalJobInitiator,
  operations: readonly PrincipalWorkspacePermission[], resource: PrincipalResourceScope = {},
  options: { lock?: boolean } = {}): Promise<void> {
  if (client.kind !== "postgres" || !parsePrincipalJobInitiator(initiator)) {
    throw new PrincipalJobAuthorityError("PRINCIPAL_JOB_INITIATOR_REVOKED", 403);
  }
  const row = await client.queryOne<{ permission_snapshot: PrincipalSessionPermissions }>(`
    SELECT session.permission_snapshot
    FROM ai_pdm_core.principal_session_records session
    JOIN ai_pdm_core.principal_accounts account USING (principal_id)
    JOIN ai_pdm_core.users profile ON profile.id=account.pdm_user_id AND profile.company_id=account.company_id
    WHERE session.principal_id=:principalId AND session.session_id_hash=:sessionIdHash
      AND session.revoked_at IS NULL
      -- Only local unbounded sessions can have a separate authorization deadline.
      -- CASE avoids converting the entire bounded permission snapshot to JSON.
      AND CASE WHEN session.expires_at IS NOT NULL THEN session.expires_at>clock_timestamp()
        ELSE COALESCE((to_jsonb(session)->>'authorization_valid_until')::timestamptz>clock_timestamp(),true)
      END
      AND session.issued_at=:sessionIssuedAt AND session.authenticated_at=:authenticatedAt
      AND session.principal_auth_epoch=:authEpoch AND session.lifecycle_version=:accountLifecycleVersion
      AND session.profile_version=:profileVersion
      AND session.identity_issuer=:identityIssuer AND session.identity_subject=:identitySubject
      AND session.account_type=account.account_type AND session.account_type IN ('human_personal','human_privileged')
      AND account.pdm_user_id=:pdmUserId AND account.company_id=:companyId AND account.employee_id=:employeeId
      AND account.lifecycle_version=session.lifecycle_version AND account.profile_version=session.profile_version
      AND account.account_status='active' AND account.system_role_enabled
      AND (account.session_invalid_before IS NULL OR session.issued_at>account.session_invalid_before)
      ${initiator.identityIssuer === "urn:ai-pdm:standalone-test" ? `AND EXISTS (
        SELECT 1 FROM ai_pdm_core.local_host_test_people person WHERE person.id=:identitySubject AND person.active)` : CENTRAL_LOGIN_SQL}
      AND session.permission_snapshot->>'version'='1'
      AND session.permission_snapshot->>'resolutionVersion'='2'
        ${activeGrantsSql("session")}
    ${options.lock === false ? "" : "FOR SHARE OF session"}
  `, { ...initiator });
  if (!row?.permission_snapshot) throw new PrincipalJobAuthorityError("PRINCIPAL_JOB_INITIATOR_REVOKED", 403);
  try {
    const decisions = resolvePrincipalSessionPermissions(row.permission_snapshot, initiator, operations,
      { workspaceCode: initiator.companyId, ...resource });
    if (decisions.length !== operations.length || decisions.some((decision, index) =>
      !decision.allowed && !(operations[index].permissionKind === "action" &&
        (resource.workspaceCode ?? initiator.companyId) === initiator.companyId &&
        row.permission_snapshot.sharedDailyJobReadActions?.includes(decision.permissionCode)))) {
      throw new PrincipalJobAuthorityError("PRINCIPAL_JOB_RESOURCE_VIEW_DENIED", 403);
    }
  } catch (error) {
    if (error instanceof PrincipalJobAuthorityError) throw error;
    throw new PrincipalJobAuthorityError("PRINCIPAL_JOB_AUTHORITY_UNAVAILABLE", 503);
  }
}

/** Background jobs use the initiating login's snapshot in every supported mode. */
export async function requireCurrentPrincipalJobAuthority(client: AsyncDatabaseClient,
  initiator: PrincipalJobInitiator, resource: PrincipalJobCanonicalResource,
  options: { lock?: boolean; additionalPermissions?: readonly PrincipalWorkspacePermission[] } = {}) {
  const groups = canonicalCapabilityGroups(resource.linkedEntityType, resource.capabilityRole ?? resource.documentCategory);
  if (!groups.length) throw new PrincipalJobAuthorityError("PRINCIPAL_JOB_RESOURCE_UNAVAILABLE", 503);
  const action = resource.action ?? "view";
  const operations: PrincipalWorkspacePermission[] = groups.flatMap(group =>
    (action === "view_and_download" ? ["view", "download"] : [action]).map(requiredAction => ({
      permissionKind: "action" as const, permissionCode: `pdm.${group}.${requiredAction}`
    })));
  if (options.additionalPermissions) operations.push(...options.additionalPermissions);
  await requirePrincipalJobPermissions(client, initiator, operations, { projectCode: resource.projectCode }, options);
}
