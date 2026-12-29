import { activeGrantsSql } from "@/lib/principal-session-permission-snapshot";
import crypto from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { JenfuPrincipalSessionClaims } from "@/lib/jenfu-principal-session";
import type { PrincipalSessionPermissions } from "@/lib/principal-session-permission-snapshot";

// The server stores only the source from Platform's one-time exchange.
export const CENTRAL_LOGIN_SQL = `AND platform_contract.login_active_v1(session.principal_id, session.principal_auth_epoch,
  CASE WHEN session.permission_snapshot->'verifiedAiLoginSource' IS NULL THEN 'portal'
       ELSE session.permission_snapshot->>'verifiedAiLoginSource' END)`;

export function hashJenfuPrincipalSessionId(sessionId: string) {
  if (typeof sessionId !== "string" || sessionId.length < 16 || sessionId.length > 512) {
    throw new Error("PRINCIPAL_SESSION_ID_INVALID");
  }
  return crypto.createHash("sha256").update(`pdm-principal-session-v2:${sessionId}`).digest("hex");
}

type PrincipalSessionRow = {
  principal_id: string;
  principal_auth_epoch: number | string;
  lifecycle_version: number | string;
  profile_version: number | string;
  authenticated_at: Date | string;
  issued_at: Date | string;
  expires_at: Date | string | null;
  session_persistence: "bounded" | "local-unbounded";
  authorization_valid_until: Date | string | null;
  revoked_at: Date | string | null;
  assurance_level: "aal1" | "aal2";
  assurance_policy_hash: string;
  pdm_user_id?: string;
  permission_snapshot?: PrincipalSessionPermissions;
};

function milliseconds(value: Date | string) {
  return value instanceof Date ? value.getTime() : Date.parse(value);
}

export class JenfuPrincipalSessionRegistry {
  constructor(private readonly client: Pick<AsyncDatabaseClient, "kind" | "execute" | "queryOne">) {}

  async register(claims: JenfuPrincipalSessionClaims, permissions?: PrincipalSessionPermissions) {
    if (this.client.kind !== "postgres") throw new Error("PRINCIPAL_SESSION_REGISTRY_UNAVAILABLE");
    await this.client.execute(`
      INSERT INTO ai_pdm_core.principal_session_records
        (principal_id,session_id_hash,principal_auth_epoch,lifecycle_version,
         profile_version,authenticated_at,issued_at,expires_at${claims.version === 3 ? ',session_persistence,authorization_valid_until' : ''},assurance_level,assurance_policy_hash
         ${permissions ? ",identity_issuer,identity_subject,account_type,permission_snapshot" : ""})
      VALUES
        (:principalId,:sessionIdHash,:authEpoch,:lifecycleVersion,
         :profileVersion,:authenticatedAt,:issuedAt,:expiresAt${claims.version === 3 ? ',:sessionPersistence,:authorizationValidUntil' : ''},:assuranceLevel,:assurancePolicyHash
         ${permissions ? `,:identityIssuer,:identitySubject,(SELECT account_type FROM ai_pdm_core.principal_accounts
           WHERE principal_id=:principalId AND employee_id=:employeeId AND company_id=:companyId),:permissionSnapshot` : ""})
    `, {
      principalId: claims.principalId,
      identityIssuer: claims.identityIssuer, identitySubject: claims.identitySubject,
      employeeId: claims.employeeId, companyId: claims.companyId,
      sessionIdHash: hashJenfuPrincipalSessionId(claims.sessionId),
      authEpoch: claims.authEpoch,
      lifecycleVersion: claims.accountLifecycleVersion,
      profileVersion: claims.profileVersion,
      authenticatedAt: new Date(claims.authenticatedAt * 1000).toISOString(),
      issuedAt: new Date(claims.issuedAt * 1000).toISOString(),
      expiresAt: claims.expiresAt === null ? null : new Date(claims.expiresAt * 1000).toISOString(),
      sessionPersistence: claims.version === 3 ? "local-unbounded" : "bounded",
      authorizationValidUntil: claims.version === 3 && claims.authorizationValidUntil !== null
        ? new Date(claims.authorizationValidUntil * 1000).toISOString() : null,
      assuranceLevel: claims.assuranceLevel,
      assurancePolicyHash: claims.assurancePolicyHash,
      ...(permissions ? { permissionSnapshot: JSON.stringify(permissions) } : {})
    });
  }

  async readPermissions(claims: JenfuPrincipalSessionClaims, lock: boolean) {
    // Only the local v3 schema has these columns. Its principal_session_time_order
    // constraint makes a non-null expiry equivalent to bounded, with no grant cutoff.
    // Avoid serializing the entire permission snapshot for each optional column.
    const lifetime = claims.version === 3
      ? `session.session_persistence='local-unbounded' AND session.expires_at IS NULL
        AND session.authorization_valid_until IS NOT DISTINCT FROM :authorizationValidUntil
        AND (session.authorization_valid_until IS NULL OR session.authorization_valid_until>clock_timestamp())`
      : "session.expires_at=:expiresAt AND session.expires_at>clock_timestamp()";
    const row = await this.client.queryOne<Pick<PrincipalSessionRow, "permission_snapshot" | "pdm_user_id">>(`
      SELECT session.permission_snapshot,account.pdm_user_id
      FROM ai_pdm_core.principal_session_records session
      JOIN ai_pdm_core.principal_accounts account USING (principal_id)
      JOIN ai_pdm_core.users profile ON profile.id=account.pdm_user_id AND profile.company_id=account.company_id
      WHERE session.principal_id=:principalId AND session.session_id_hash=:sessionIdHash
        AND session.revoked_at IS NULL
        AND ${lifetime}
        AND session.issued_at=:issuedAt
        AND session.authenticated_at=:authenticatedAt AND session.principal_auth_epoch=:authEpoch
        AND session.assurance_level=:assuranceLevel AND session.assurance_policy_hash=:assurancePolicyHash
        AND session.lifecycle_version=:lifecycleVersion AND session.profile_version=:profileVersion
        AND account.lifecycle_version=session.lifecycle_version AND account.profile_version=session.profile_version
        AND account.company_id=:companyId AND account.employee_id=:employeeId
        AND account.account_status='active' AND account.system_role_enabled
        AND (account.session_invalid_before IS NULL OR session.issued_at>account.session_invalid_before)
        ${claims.identityIssuer === "urn:ai-pdm:standalone-test" ? `AND EXISTS (
          SELECT 1 FROM ai_pdm_core.local_host_test_people person
          WHERE person.id=:localHostPersonId AND person.active
        )` : CENTRAL_LOGIN_SQL}
        AND session.permission_snapshot->>'version'='1'
        AND session.permission_snapshot->>'resolutionVersion'='2'
        ${activeGrantsSql("session")}
      ${lock ? "FOR SHARE OF session" : ""}
    `, {
      principalId: claims.principalId, sessionIdHash: hashJenfuPrincipalSessionId(claims.sessionId),
      issuedAt: new Date(claims.issuedAt * 1000).toISOString(),
      expiresAt: claims.expiresAt === null ? null : new Date(claims.expiresAt * 1000).toISOString(),
      authorizationValidUntil: claims.version === 3 && claims.authorizationValidUntil !== null
        ? new Date(claims.authorizationValidUntil * 1000).toISOString() : null,
      localHostPersonId: claims.identityIssuer === "urn:ai-pdm:standalone-test" ? claims.identitySubject : null,
      authenticatedAt: new Date(claims.authenticatedAt * 1000).toISOString(),
      authEpoch: claims.authEpoch, assuranceLevel: claims.assuranceLevel,
      assurancePolicyHash: claims.assurancePolicyHash, lifecycleVersion: claims.accountLifecycleVersion,
      profileVersion: claims.profileVersion, companyId: claims.companyId, employeeId: claims.employeeId
    });
    return row?.pdm_user_id && row.permission_snapshot
      ? { pdmUserId: row.pdm_user_id, permissions: row.permission_snapshot } : null;
  }

  async isActive(claims: JenfuPrincipalSessionClaims, nowMs = Date.now()) {
    if (this.client.kind !== "postgres" || !Number.isSafeInteger(nowMs)) return false;
    const row = await this.client.queryOne<PrincipalSessionRow>(`
      SELECT principal_id,principal_auth_epoch,lifecycle_version,profile_version,
             authenticated_at,issued_at,expires_at,
             COALESCE(to_jsonb(session)->>'session_persistence','bounded') AS session_persistence,
             (to_jsonb(session)->>'authorization_valid_until')::timestamptz AS authorization_valid_until,
             revoked_at,assurance_level,assurance_policy_hash
      FROM ai_pdm_core.principal_session_records session
      WHERE principal_id=:principalId AND session_id_hash=:sessionIdHash
    `, {
      principalId: claims.principalId,
      sessionIdHash: hashJenfuPrincipalSessionId(claims.sessionId)
    });
    return Boolean(row && row.principal_id === claims.principalId && row.revoked_at === null &&
      Number(row.principal_auth_epoch) === claims.authEpoch &&
      Number(row.lifecycle_version) === claims.accountLifecycleVersion &&
      Number(row.profile_version) === claims.profileVersion &&
      milliseconds(row.authenticated_at) === claims.authenticatedAt * 1000 &&
      milliseconds(row.issued_at) === claims.issuedAt * 1000 &&
      row.session_persistence === (claims.version === 3 ? "local-unbounded" : "bounded") &&
      (claims.version !== 3 || (claims.authorizationValidUntil === null
        ? row.authorization_valid_until === null
        : row.authorization_valid_until !== null && milliseconds(row.authorization_valid_until) === claims.authorizationValidUntil * 1000)) &&
      (row.authorization_valid_until === null || milliseconds(row.authorization_valid_until) > nowMs) &&
      (claims.expiresAt === null
        ? row.expires_at === null
        : row.expires_at !== null && milliseconds(row.expires_at) === claims.expiresAt * 1000 && milliseconds(row.expires_at) > nowMs) &&
      row.assurance_level === claims.assuranceLevel &&
      row.assurance_policy_hash === claims.assurancePolicyHash);
  }

  async lockForCommand(claims: JenfuPrincipalSessionClaims) {
    if (this.client.kind !== "postgres") return false;
    const row = await this.client.queryOne<{ active: boolean }>(`
      SELECT ai_pdm_core.lock_principal_session_for_command_v1(:principalId,:sessionIdHash) AS active
    `, {
      principalId: claims.principalId,
      sessionIdHash: hashJenfuPrincipalSessionId(claims.sessionId)
    });
    return row?.active === true;
  }

  async revoke(claims: JenfuPrincipalSessionClaims, reason: string) {
    if (this.client.kind !== "postgres" || !reason.trim()) {
      throw new Error("PRINCIPAL_SESSION_REVOKE_INVALID");
    }
    await this.client.execute(`
      UPDATE ai_pdm_core.principal_session_records
      SET revoked_at=clock_timestamp(),revoke_reason=:reason
      WHERE principal_id=:principalId AND session_id_hash=:sessionIdHash
        AND revoked_at IS NULL
    `, {
      principalId: claims.principalId,
      sessionIdHash: hashJenfuPrincipalSessionId(claims.sessionId),
      reason: reason.trim()
    });
  }

  async revokeOther(input: {
    principalId: string;
    recordId: string;
    currentSessionId: string;
    reason: string;
  }): Promise<boolean> {
    const currentHash = hashJenfuPrincipalSessionId(input.currentSessionId);
    const reason = input.reason.trim();
    if (this.client.kind !== "postgres" || !input.principalId || input.principalId.length > 255 ||
      !/^[0-9a-f]{64}$/u.test(input.recordId) || input.recordId === currentHash ||
      reason.length < 1 || reason.length > 500) {
      throw new Error("PRINCIPAL_SESSION_REVOKE_INVALID");
    }
    const changed = await this.client.queryOne<{ session_id_hash: string }>(`
      UPDATE ai_pdm_core.principal_session_records
      SET revoked_at=clock_timestamp(),revoke_reason=:reason
      WHERE principal_id=:principalId AND session_id_hash=:recordId
        AND session_id_hash<>:currentHash AND revoked_at IS NULL
      RETURNING session_id_hash
    `, { principalId: input.principalId, recordId: input.recordId, currentHash, reason });
    return changed?.session_id_hash === input.recordId;
  }
}
