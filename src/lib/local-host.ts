import { createHash } from "node:crypto";
import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import { getPlatformSessionKeyRing } from "@/lib/platform-session-key-ring";
import { principalAssurancePolicyHash } from "@/lib/jenfu-principal-assurance";
import { issueJenfuPrincipalSession, verifyJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { JenfuPrincipalSessionRegistry } from "@/lib/jenfu-principal-session-registry";
import { hashJenfuPrincipalSessionId } from "@/lib/jenfu-principal-session-registry";
import { aiPdmAdministrativeRole } from "@/lib/administrative-capability-definition";
import { JenfuPrincipalAccountRepository } from "@/lib/jenfu-principal-account-repository";
import { requirePublishedPrincipalCatalog } from "@/lib/jenfu-principal-role-catalog";
import { rolePolicyPermissionDecision, type PolicyResourceGroup } from "@/lib/role-policy-permission-mapping";
import type { PrincipalSessionPermissions } from "@/lib/principal-session-permission-snapshot";
import registry from "../../config/access-control/role-policy-editor-registry.v3.json" with { type: "json" };

export const LOCAL_HOST_ISSUER = "urn:ai-pdm:standalone-test";
export const LOCAL_HOST_POLICY = { enabled: false, domains: [], allowAal1PrivilegedPilot: false };
export const LOCAL_HOST_COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
export function localHostMode() {
  const mode = process.env.PDM_LOCAL_HOST_MODE;
  if (!mode) return null;
  if (!["standalone", "integrated"].includes(mode) || process.env.NODE_ENV !== "development" ||
    ["K_SERVICE", "K_REVISION", "FUNCTION_TARGET", "FUNCTION_NAME", "FIREBASE_CONFIG"].some(key => process.env[key]) ||
    process.env.PDM_DB_PROVIDER !== "postgres" || process.env.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED !== "1" ||
    process.env.PDM_SESSION_REVOCATION_ENABLED !== "1") throw new Error("LOCAL_HOST_DISABLED");
  const origin = new URL(process.env.PDM_PUBLIC_BASE_URL ?? "");
  const database = new URL(process.env.PDM_POSTGRES_URL ?? "");
  if (origin.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) ||
    origin.origin !== process.env.PDM_PUBLIC_BASE_URL ||
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(database.hostname) ||
    !/^\/jenfu_local_[a-z0-9_]+$/.test(database.pathname)) throw new Error("LOCAL_HOST_TARGET_INVALID");
  return mode as "standalone" | "integrated";
}
export function localHostCookie() {
  const mode = localHostMode();
  if (!mode) throw new Error("LOCAL_HOST_DISABLED");
  const binding = createHash("sha256").update(process.env.PDM_PUBLIC_BASE_URL!).digest("hex").slice(0, 12);
  return `pdm_host_${mode}_${binding}`;
}
export function readLocalHostToken(request: Request) {
  const values = (request.headers.get("cookie") ?? "").split(";").map(part => part.trim())
    .filter(part => part.startsWith(localHostCookie() + "="));
  return values.length === 1 ? values[0].slice(localHostCookie().length + 1) : null;
}
export function localHostSessionCookie(token: string, maxAge = LOCAL_HOST_COOKIE_MAX_AGE_SECONDS) {
  return `${localHostCookie()}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}
export async function localHostRuntime(request: Request) {
  if (!localHostMode()) throw new Error("LOCAL_HOST_DISABLED");
  const origin = process.env.PDM_PUBLIC_BASE_URL!;
  const url = new URL(request.url);
  if (url.origin !== origin && !(url.port === new URL(origin).port &&
    ["localhost", "127.0.0.1"].includes(url.hostname) && request.headers.get("host") === new URL(origin).host)) {
    throw new Error("LOCAL_HOST_ORIGIN_INVALID");
  }
  if (request.headers.has("forwarded") || request.headers.get("host") && request.headers.get("host") !== new URL(origin).host ||
    !["GET", "HEAD", "OPTIONS"].includes(request.method) && request.headers.get("origin") !== origin) {
    throw new Error("LOCAL_HOST_ORIGIN_INVALID");
  }
  const database = getAsyncDatabaseClient();
  const state = await database.queryOne<{ database: string; actor: string; address: string; unsafe: boolean }>(`
    SELECT current_database() AS database,current_user AS actor,host(inet_server_addr()) AS address,
      (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR
       pg_has_role(current_user,'jenfu_ai_pdm_migrator','MEMBER') OR
       EXISTS (SELECT 1 FROM pg_database WHERE datname=current_database() AND datdba=pg_roles.oid) OR
       EXISTS (SELECT 1 FROM pg_namespace WHERE nspname IN ('ai_pdm_core','ai_pdm_contract')
         AND nspowner=pg_roles.oid)) AS unsafe
    FROM pg_roles WHERE rolname=current_user`);
  const target = new URL(process.env.PDM_POSTGRES_URL!);
  if (!state || state.database !== target.pathname.slice(1) || state.actor !== decodeURIComponent(target.username) ||
    !["127.0.0.1", "::1"].includes(state.address) || state.unsafe) throw new Error("LOCAL_HOST_TARGET_INVALID");
  return { database, keyRing: getPlatformSessionKeyRing() };
}

export async function localHostPeople(request: Request) {
  if (localHostMode() !== "standalone") throw new Error("LOCAL_HOST_DISABLED");
  const { database } = await localHostRuntime(request);
  return database.query<{ id: string; label: string }>(
    "SELECT id,label FROM ai_pdm_core.local_host_test_people WHERE active ORDER BY id");
}

export async function loginLocalHost(request: Request, id: string) {
  if (localHostMode() !== "standalone") throw new Error("LOCAL_HOST_DISABLED");
  const { database, keyRing } = await localHostRuntime(request);
  return database.transaction(async tx => {
    const person = await tx.queryOne<{ id: string; role_id: string; version: number;
      scope_kind: "global" | "workspace" | "project"; scope_key: string | null }>(
      "SELECT id,role_id,version,scope_kind,scope_key FROM ai_pdm_core.read_local_host_person_for_login_v1(:id)", { id });
    if (!person) throw new Error("LOCAL_HOST_PERSON_DISABLED");
    const account = await new JenfuPrincipalAccountRepository(tx).requireActive("pdm-standalone-" + id);
    if (account.pdmUserId !== "pdm-standalone-" + id + "-user" ||
      account.employeeId !== "pdm-standalone-employee-" + id || account.companyId !== "company-jenfu" ||
      account.accountType !== "human_personal") throw new Error("LOCAL_HOST_PERSON_CONFLICT");
    const catalog = await requirePublishedPrincipalCatalog(tx);
    const lock = await tx.queryOne<{ locked: boolean }>(
      "SELECT ai_pdm_core.lock_principal_session_catalog_v1(:version) AS locked", { version: catalog.catalogVersion });
    if (lock?.locked !== true) throw new Error("LOCAL_HOST_CATALOG_UNAVAILABLE");
    const administrator = person.role_id === aiPdmAdministrativeRole.stableRoleId;
    const role = administrator ? aiPdmAdministrativeRole : catalog.roles.find(item => item.stableRoleId === person.role_id);
    if (!role) throw new Error("LOCAL_HOST_ROLE_UNAVAILABLE");
    if (!role.allowedScopeKinds.includes(person.scope_kind) ||
      person.scope_kind === "global" && person.scope_key !== null ||
      person.scope_kind !== "global" && !person.scope_key) throw new Error("LOCAL_HOST_SCOPE_INVALID");
    const permissions: PrincipalSessionPermissions = { version: 1, resolutionVersion: 2, grantsExpireAt: null,
      sourceVersion: "ai-pdm-local:" + person.version, assignmentVersion: person.version,
      assignmentVersionId: "standalone-" + id, catalogVersion: catalog.catalogVersion,
      employeeName: null, scopes: [[person.scope_kind, person.scope_key]], permissions: {} };
    if (administrator) {
      permissions.applicationAdministrator = [0, true, "application_system_admin", "standalone-" + id];
      permissions.canManageRolePolicy = true;
    }
    const groups: PolicyResourceGroup[] = ["drawing", "part", "model", "transfer"];
    const operations = [...role.permissions, ...registry.businessActions, ...registry.legacyBindings];
    for (const { kind, code } of operations) {
      if (kind !== "page" && kind !== "action") throw new Error("LOCAL_HOST_CATALOG_INVALID");
      for (let mask = 0; mask < 16; mask++) {
        const selected = mask ? groups.filter((_, index) => mask & (1 << index)) : undefined;
        const decision = rolePolicyPermissionDecision(role, kind, code,
          catalog.catalogVersion.startsWith("ai-pdm.role-policy."), undefined, selected);
        if (decision !== "not_granted") permissions.permissions[`${kind}:${code}${mask ? ":" + mask : ""}`] =
          [[0, decision === "allowed", role.roleCode, "standalone-" + id]];
      }
    }
    const old = readLocalHostToken(request);
    let previous;
    try { previous = old ? verifyJenfuPrincipalSession(old, keyRing) : null; } catch { previous = null; }
    if (previous) await new JenfuPrincipalSessionRegistry(tx).revoke(previous, "local_person_switch");
    const mode = localHostMode();
    if (!mode) throw new Error("LOCAL_HOST_DISABLED");
    const origin = process.env.PDM_PUBLIC_BASE_URL!;
    const token = issueJenfuPrincipalSession({ principalId: account.principalId, employeeId: account.employeeId,
      identityIssuer: LOCAL_HOST_ISSUER, identitySubject: id, companyId: account.companyId,
      authEpoch: person.version, accountLifecycleVersion: account.lifecycleVersion, profileVersion: account.profileVersion,
      authenticatedAt: Math.floor(Date.now() / 1000), assuranceLevel: "aal1", secondFactor: null,
      assurancePolicyHash: principalAssurancePolicyHash(LOCAL_HOST_POLICY),
      localPersistence: { mode, origin } }, keyRing);
    const claims = verifyJenfuPrincipalSession(token, keyRing);
    await new JenfuPrincipalSessionRegistry(tx).register(claims, permissions);
    if (administrator) await tx.query(
      "SELECT ai_pdm_core.record_local_host_administrator_session_v1(:id,:hash)",
      { id, hash: hashJenfuPrincipalSessionId(claims.sessionId) });
    return token;
  }, { isolationLevel: "serializable" });
}

export async function logoutLocalHost(request: Request) {
  const { database, keyRing } = await localHostRuntime(request);
  const token = readLocalHostToken(request);
  if (token) await new JenfuPrincipalSessionRegistry(database).revoke(verifyJenfuPrincipalSession(token, keyRing), "local_host_logout");
  return Response.json({ status: "completed" }, { headers: { "cache-control": "no-store",
    "set-cookie": localHostSessionCookie("", 0) } });
}
