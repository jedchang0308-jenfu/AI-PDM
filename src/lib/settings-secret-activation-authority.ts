import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { SettingsSecretActivationIntent } from "@/lib/repositories/settings-secret-async-repository";
import { requirePrincipalJobPermissions, PrincipalJobAuthorityError, type PrincipalJobInitiator } from "@/lib/principal-job-authority";

/** Independent local identity/lifecycle proof, followed by the original login's permission decision.
 * The immutable typed identity is populated only at verified login (migration 115).
 * Missing historical identity cannot be inferred from a later account or another login. */
export async function requireOriginalSettingsSecretActivationAuthority(
  client: AsyncDatabaseClient, intent: SettingsSecretActivationIntent
) {
  if (client.kind !== "postgres" || !/^[a-f0-9]{64}$/u.test(intent.sessionIdHash ?? "")) {
    throw new SettingsSecretActivationDenied("consent_identity_changed");
  }
  const row = await client.queryOne<{
    identity_issuer: string; identity_subject: string; account_type: string; current_account_type: string;
    employee_id: string; pdm_user_id: string; company_id: string; profile_version: number | string;
    lifecycle_version: number | string; principal_auth_epoch: number | string; account_status: string;
    system_role_enabled: boolean; current_profile_version: number | string; current_lifecycle_version: number | string;
    authenticated_at: Date | string; issued_at: Date | string; login_active: boolean;
  }>(`SELECT session.identity_issuer,session.identity_subject,session.account_type,
      session.profile_version,session.lifecycle_version,session.principal_auth_epoch,session.authenticated_at,session.issued_at,
      account.account_type AS current_account_type,account.employee_id,account.pdm_user_id,
      account.company_id,account.account_status,account.system_role_enabled,
      account.profile_version AS current_profile_version,account.lifecycle_version AS current_lifecycle_version,
      (session.revoked_at IS NULL AND (session.expires_at IS NULL OR session.expires_at>clock_timestamp()) AND
        ((to_jsonb(session)->>'authorization_valid_until') IS NULL OR
         (to_jsonb(session)->>'authorization_valid_until')::timestamptz>clock_timestamp()) AND
        (account.session_invalid_before IS NULL OR session.issued_at>account.session_invalid_before)) AS login_active
    FROM ai_pdm_core.principal_session_records session
    JOIN ai_pdm_core.principal_accounts account USING(principal_id)
    WHERE session.principal_id=:principalId AND session.session_id_hash=:hash FOR SHARE OF session`,
    {principalId:intent.consentPrincipalId,hash:intent.sessionIdHash});
  if (!row || row.identity_issuer !== intent.identityIssuer || row.identity_subject !== intent.identitySubject ||
      !["human_personal","human_privileged"].includes(row.account_type) || row.account_type !== row.current_account_type ||
      row.employee_id !== intent.consentEmployeeId || row.pdm_user_id !== intent.consentPdmUserId || row.company_id !== intent.companyId ||
      Number(row.profile_version) !== intent.profileVersion || Number(row.current_profile_version) !== intent.profileVersion ||
      Number(row.lifecycle_version) !== intent.accountLifecycleVersion || Number(row.current_lifecycle_version) !== intent.accountLifecycleVersion ||
      Number(row.principal_auth_epoch) !== intent.authEpoch ||
      new Date(row.authenticated_at).getTime() !== Date.parse(intent.authenticatedAt) ||
      new Date(row.issued_at).getTime() !== Date.parse(intent.sessionIssuedAt)) {
    throw new SettingsSecretActivationDenied("consent_identity_changed");
  }
  if (!row.login_active || row.account_status !== "active" || !row.system_role_enabled) {
    throw new SettingsSecretActivationDenied("consent_auth_barrier");
  }
  const initiator: PrincipalJobInitiator = {kind:"verified_principal",principalId:intent.consentPrincipalId,
    employeeId:intent.consentEmployeeId,pdmUserId:intent.consentPdmUserId,companyId:intent.companyId,
    identityIssuer:intent.identityIssuer,identitySubject:intent.identitySubject,profileVersion:intent.profileVersion,
    accountLifecycleVersion:intent.accountLifecycleVersion,authEpoch:intent.authEpoch,authenticatedAt:intent.authenticatedAt,
    sessionIssuedAt:intent.sessionIssuedAt,sessionIdHash:intent.sessionIdHash!};
  try {
    await requirePrincipalJobPermissions(client,initiator,[{permissionKind:"action",permissionCode:"settings.secret.manage"}]);
  } catch (error) {
    if (error instanceof PrincipalJobAuthorityError && error.status === 403) {
      throw new SettingsSecretActivationDenied(error.code === "PRINCIPAL_JOB_RESOURCE_VIEW_DENIED"
        ? "consent_authority_revoked" : "consent_auth_barrier");
    }
    throw error;
  }
  return {principalId:initiator.principalId,pdmUserId:initiator.pdmUserId,companyId:initiator.companyId};
}

export class SettingsSecretActivationDenied extends Error {
  constructor(readonly code: "consent_identity_changed" | "consent_authority_revoked" | "consent_auth_barrier") {
    super(code);
  }
}

/** Same public entry point; immutable local typed identity and exact-session fences are independently verified above. */
export async function requireCurrentSettingsSecretActivationAuthority(
  snapshot: AsyncDatabaseClient, intent: SettingsSecretActivationIntent
) {
  return requireOriginalSettingsSecretActivationAuthority(snapshot, intent);
}
