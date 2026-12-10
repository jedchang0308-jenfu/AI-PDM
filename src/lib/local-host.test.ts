import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loginLocalHost, localHostMode, localHostRuntime, localHostSessionCookie, logoutLocalHost, LOCAL_HOST_ISSUER } from "./local-host";
import { principalRequestInput } from "./jenfu-principal-http";
import { withVerifiedJenfuPrincipalRequest } from "./jenfu-principal-request-guard";
import { evaluatePrincipalResourcePermissionsInSnapshot } from "./jenfu-principal-permission-service";

const mock = vi.hoisted(() => ({ database: {} as Record<string, unknown>, sessions: new Map<string, Record<string, unknown>>() }));
vi.mock("./db-async-provider", () => ({ getAsyncDatabaseClient: () => mock.database }));
vi.mock("./jenfu-principal-role-catalog", () => ({
  requirePublishedPrincipalCatalog: async () => ({ catalogVersion: "test-catalog", roles: [
    { stableRoleId: "role-rd", roleCode: "rd", allowedScopeKinds: ["workspace"], permissions: [
      { kind: "action", code: "numbering.workspace.update", allowed: true },
      { kind: "action", code: "submission.submit", allowed: false }
    ] }
  ] })
}));
function request(method = "POST", token = "") {
  return new Request("http://localhost:12021/api/auth/local-host", { method,
    headers: { origin: "http://localhost:12021", ...(token ? { cookie: localHostSessionCookie(token).split(";")[0] } : {}) } });
}
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("PDM_LOCAL_HOST_MODE", "standalone");
  vi.stubEnv("PDM_DB_PROVIDER", "postgres");
  vi.stubEnv("PDM_POSTGRES_URL", "postgresql://jenfu_ai_pdm_runtime:test@127.0.0.1:55432/jenfu_local_dev021");
  vi.stubEnv("PDM_PUBLIC_BASE_URL", "http://localhost:12021");
  vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED", "1");
  vi.stubEnv("PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED", "1");
  vi.stubEnv("PDM_SESSION_ISSUER", "ai-pdm-local-host:standalone:http://localhost:12021");
  vi.stubEnv("PDM_SESSION_AUDIENCE", "ai-pdm");
  vi.stubEnv("PDM_SESSION_CURRENT_KEY_ID", "test");
  vi.stubEnv("PDM_SESSION_CURRENT_SECRET", "a".repeat(43));
  mock.sessions.clear();
  const account = { principal_id: "pdm-standalone-engineer", pdm_user_id: "pdm-standalone-engineer-user",
    employee_id: "pdm-standalone-employee-engineer", company_id: "company-jenfu", account_type: "human_personal",
    account_status: "active", lifecycle_version: 1, profile_version: 1, system_role_enabled: true, login_state: "ACTIVE",
    minimum_assurance: "aal1", session_invalid_before: null };
  mock.database = { kind: "postgres", transaction: async (evaluate: (tx: unknown) => unknown) => evaluate(mock.database),
    queryOne: vi.fn(async (sql: string, params: Record<string, unknown>) => {
      if (sql.includes("current_database()")) return { database: "jenfu_local_dev021", actor: "jenfu_ai_pdm_runtime", address: "127.0.0.1", unsafe: false };
      if (sql.includes("lock_principal_session_catalog_v1")) return { locked: true };
      if (sql.includes("read_local_host_person_for_login_v1")) return params.id === "engineer" ?
        { id: "engineer", role_id: "role-rd", version: 1, scope_kind: "workspace", scope_key: "company-jenfu" } : null;
      if (sql.includes("principal_session_records")) {
        const session = mock.sessions.get(String(params.sessionIdHash));
        return session && !session.revoked ? { ...session, pdm_user_id: "local-user",
          permission_snapshot: JSON.parse(String(session.permissionSnapshot)) } : null;
      }
      if (sql.includes("principal_accounts")) return account;
      throw new Error("Unexpected SQL " + sql);
    }),
    execute: vi.fn(async (sql: string, params: Record<string, unknown>) => {
      if (sql.includes("INSERT INTO ai_pdm_core.principal_session_records")) mock.sessions.set(String(params.sessionIdHash), params);
      if (sql.includes("UPDATE ai_pdm_core.principal_session_records")) {
        const session = mock.sessions.get(String(params.sessionIdHash));
        if (session) session.revoked = true;
      }
    })
  };
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Upstream unavailable"); }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("PDM standalone admission through the product guard", () => {
  it("logs in, reloads, applies role and company scope, and rejects the logged-out session with Central unavailable", async () => {
    const token = await loginLocalHost(request(), "engineer");
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    expect(claims).toMatchObject({ version: 3, expiresAt: null, persistence: "local-unbounded",
      policyVersion: "jenfu.local-session-policy.v1", localMode: "standalone", localOrigin: "http://localhost:12021" });
    expect(localHostSessionCookie(token)).toContain(`Max-Age=${400 * 24 * 60 * 60}`);
    expect(localHostSessionCookie("", 0)).toContain("Max-Age=0");
    const input = await principalRequestInput(token, request("GET", token));
    expect(input.identityIssuer).toBe(LOCAL_HOST_ISSUER);
    await withVerifiedJenfuPrincipalRequest(input, async (tx, actor) => {
      const decisions = await evaluatePrincipalResourcePermissionsInSnapshot(tx, actor, [
        { permissionKind: "action", permissionCode: "numbering.workspace.update" },
        { permissionKind: "action", permissionCode: "submission.submit" }
      ], { workspaceCode: "company-jenfu" });
      expect(decisions.map(item => item.allowed)).toEqual([true, false]);
      const foreign = await evaluatePrincipalResourcePermissionsInSnapshot(tx, actor, [
        { permissionKind: "action", permissionCode: "numbering.workspace.update" }
      ], { workspaceCode: "company-other" });
      expect(foreign[0].allowed).toBe(false);
    });
    expect(fetch).not.toHaveBeenCalled();
    const logout = await logoutLocalHost(request("POST", token));
    expect(logout.status).toBe(200);
    await expect(withVerifiedJenfuPrincipalRequest(input, async () => true)).rejects.toMatchObject({ code: "auth_session_invalid" });
  });
  it("switches people by revoking the earlier session", async () => {
    const first = await loginLocalHost(request(), "engineer");
    await loginLocalHost(request("POST", first), "engineer");
    const input = await principalRequestInput(first, request("GET", first));
    await expect(withVerifiedJenfuPrincipalRequest(input, async () => true)).rejects.toMatchObject({ code: "auth_session_invalid" });
  });
  it("rejects an unknown person and a cross-origin mutation", async () => {
    await expect(loginLocalHost(request(), "arbitrary-admin")).rejects.toThrow("LOCAL_HOST_PERSON_DISABLED");
    await expect(loginLocalHost(new Request("http://localhost:12021/api/auth/local-host", {
      method: "POST", headers: { origin: "https://external.example" }
    }), "engineer")).rejects.toThrow("LOCAL_HOST_ORIGIN_INVALID");
  });
  it("rejects an actual privileged database connection before admitting an identity", async () => {
    vi.mocked(mock.database.queryOne as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      database: "jenfu_local_dev021", actor: "jenfu_ai_pdm_runtime", address: "127.0.0.1", unsafe: true
    });
    await expect(localHostRuntime(request())).rejects.toThrow("LOCAL_HOST_TARGET_INVALID");
  });
  it.each([{ NODE_ENV: "production" }, { K_SERVICE: "ai-pdm-prod" },
    { PDM_POSTGRES_URL: "postgresql://runtime:test@remote.example/jenfu_local_test" }])("rejects unsafe configuration %j", change => {
    for (const [key, value] of Object.entries(change)) vi.stubEnv(key, value);
    expect(() => localHostMode()).toThrow();
  });
});
