import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { jenfuSsoCallback, jenfuSsoStart, jenfuSsoServiceToken } from "./jenfu-sso-handoff";

const mocks = vi.hoisted(() => ({ issue: vi.fn() }));
vi.mock("./jenfu-principal-handoff-session-service", () => ({ issueSessionForPrincipalHandoff: mocks.issue }));
vi.mock("./db-async-provider", () => ({ getAsyncDatabaseClient: () => ({ kind: "postgres",
  queryOne: async () => ({ database: "jenfu_local_sso", actor: "runtime", address: "127.0.0.1", unsafe: false })
}) }));
beforeEach(() => {
  vi.clearAllMocks();
  for (const [key,value] of Object.entries({
    NODE_ENV: "development", PDM_LOCAL_HOST_MODE: "integrated", PDM_DB_PROVIDER: "postgres",
    PDM_POSTGRES_URL: "postgresql://runtime:local@127.0.0.1:55432/jenfu_local_sso",
    PDM_PUBLIC_BASE_URL: "http://localhost:12020", PDM_AUTH_MODE: "firebase_bff",
    PDM_JENFU_PLATFORM_AUTH_MODE: "on", PDM_JENFU_SSO_HANDOFF_MODE: "on",
    PDM_JENFU_SSO_BROKER_ORIGIN: "http://localhost:12000", PDM_LOCAL_HOST_CALLER_TOKEN: "t".repeat(43),
    PDM_SESSION_REVOCATION_ENABLED: "1", PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED: "1",
    PDM_SESSION_ISSUER: "pdm-sso-test", PDM_SESSION_AUDIENCE: "ai-pdm",
    PDM_SESSION_CURRENT_KEY_ID: "test", PDM_SESSION_CURRENT_SECRET: "s".repeat(43),
    JENFU_FIREBASE_PROJECT_ID: "nonproduction-test", PDM_FIREBASE_PROJECT_ID: "nonproduction-test",
    JENFU_IDENTITY_ISSUER: "https://securetoken.google.com/nonproduction-test",
    JENFU_IDENTITY_AUDIENCE: "nonproduction-test"
  })) vi.stubEnv(key,value);
  mocks.issue.mockResolvedValue({ token: "header.claims.signature" });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it.each(["central-test","google"])("exchanges one %s code with the bound local caller and restores the original resource", async source => {
  const now = Date.now();
  const issuedAt = new Date(now).toISOString(), expiresAt = new Date(now+60000).toISOString();
  const issuer = "http://localhost:12000/api/sso";
  const identity = { identityIssuer: source === "central-test" ? "urn:jenfu:local-principal-sandbox" :
    "https://securetoken.google.com/nonproduction-test", identitySubject: source+"-subject",
    principalId: source+"-principal", employeeId: source+"-employee" };
  const common = { issuer, audience: "ai-pdm", identity, authState: { authEpoch: 1, revokedBefore: null },
    issuedAt, expiresAt, sourceSessionExpiresAt: new Date(now+3600000).toISOString() };
  const proof = source === "central-test" ? {
    ...common, contractVersion: "jenfu.local-host-handoff.v1", source, authenticatedAt: issuedAt,
    mappingRevision: "2", authorization: { applicationId: "ai-pdm", assignmentVersion: 3 }
  } : { ...common, contractVersion: "jenfu.sso-handoff.v2",
    authentication: { authenticatedAt: issuedAt, email: "tester@example.invalid", emailVerified: true,
      signInProvider: "google.com", secondFactor: null, assuranceLevel: "aal1" } };
  const exchange = vi.fn(async () => Response.json(proof));
  vi.stubGlobal("fetch", exchange);
  const start = await jenfuSsoStart(new Request("http://localhost:12020/api/auth/jenfu-sso/start?returnTo=%2Fdrawings%3Ftab%3Drecent"));
  const state = new URL(start.headers.get("location")!).searchParams.get("state");
  const callback = await jenfuSsoCallback(new Request(
    "http://localhost:12020/api/auth/jenfu-sso/callback?code="+"c".repeat(43)+"&state="+state+"&iss="+encodeURIComponent(issuer),
    { headers: { host: "localhost:12020", cookie: start.headers.get("set-cookie")!.split(";")[0] } }));
  expect(callback.headers.get("location")).toBe("http://localhost:12020/drawings?tab=recent");
  expect(callback.headers.get("set-cookie")).toContain("pdm_host_integrated_");
  expect(exchange).toHaveBeenCalledTimes(1);
  expect(exchange).toHaveBeenCalledWith("http://localhost:12000/api/sso/token",
    expect.objectContaining({ redirect: "error", headers: expect.objectContaining({
      "x-jenfu-service-identity": "Bearer "+"t".repeat(43) }) }));
  expect(mocks.issue).toHaveBeenCalledWith(expect.objectContaining({
    expectedIdentityIssuer: identity.identityIssuer,
    expectedAssignmentVersion: source === "central-test" ? 3 : undefined,
    expectedMappingVersion: source === "central-test" ? 2 : undefined
  }));
});
it("rejects a different broker and Cloud Run before issuing a local caller token", async () => {
  await expect(jenfuSsoServiceToken("https://platform.example")).rejects.toThrow();
  vi.stubEnv("K_SERVICE", "ai-pdm-prod");
  await expect(jenfuSsoServiceToken("http://localhost:12000")).rejects.toThrow();
});
