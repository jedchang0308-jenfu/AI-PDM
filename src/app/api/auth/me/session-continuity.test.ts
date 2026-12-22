import { afterEach, expect, it, vi } from "vitest";
import { GET as me } from "./route";
import { GET as service } from "@/app/api/service-status/route";
import { localHostSessionCookie, LOCAL_HOST_POLICY, LOCAL_HOST_ISSUER } from "@/lib/local-host";
import { principalAssurancePolicyHash } from "@/lib/jenfu-principal-assurance";
import { issueJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { withVerifiedJenfuPrincipalRequest, type PrincipalRequestInput } from "@/lib/jenfu-principal-request-guard";
import { evaluatePrincipalResourcePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";

let input: PrincipalRequestInput;
vi.mock("@/lib/jenfu-principal-http", async original => ({
  ...await original<typeof import("@/lib/jenfu-principal-http")>(),
  principalRequestInput: (token: string) => ({ ...input, token })
}));
vi.mock("@/lib/db-async-provider", () => ({ getAsyncDatabaseClient: () => input.database }));
vi.mock("@/lib/repositories/user-async-repository", () => ({
  AsyncUserRepository: class {
    async getUserById() { return {id:"profile",company_id:"company-jenfu"}; }
  }
}));

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it.each(["standalone","integrated","bounded"] as const)("preserves %s lifetime across background probes and actual permission decisions", async mode => {
  vi.useFakeTimers({ toFake:["Date"] });
  const now = 1800000000, cutoff = now + 16 * 3600;
  const local = mode !== "bounded";
  const origin = !local ? "https://pdm.example.test" : mode === "standalone" ? "http://localhost:1021" : "http://localhost:1020";
  vi.stubEnv("NODE_ENV", local ? "development" : "production");
  vi.stubEnv("PDM_LOCAL_HOST_MODE", local ? mode : undefined);
  vi.stubEnv("PDM_PUBLIC_BASE_URL", origin);
  vi.stubEnv("PDM_DB_PROVIDER", "postgres");
  vi.stubEnv("PDM_POSTGRES_URL", "postgresql://localhost:55432/jenfu_local_fixture");
  vi.stubEnv("PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED","1");
  vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED","1");
  vi.stubEnv("PDM_AUTH_MODE","firebase_bff");
  vi.stubEnv("PDM_JENFU_PLATFORM_AUTH_MODE","on");
  vi.stubEnv("PDM_JENFU_ENTITLEMENT_MODE","enforce");
  const keyRing = { issuer: local ? `ai-pdm-local-host:${mode}:${origin}` : origin, audience:"ai-pdm",
    currentKeyId:"test", keys:{test:"a".repeat(48)} };
  const identityIssuer = mode === "standalone" ? LOCAL_HOST_ISSUER : "https://identity.example.test";
  const token = issueJenfuPrincipalSession({principalId:"principal-one",employeeId:"employee-one",
    identityIssuer,identitySubject:"subject",authEpoch:1,accountLifecycleVersion:1,profileVersion:1,
    companyId:"company-jenfu",authenticatedAt:now,assuranceLevel:"aal1",secondFactor:null,
    assurancePolicyHash:principalAssurancePolicyHash(LOCAL_HOST_POLICY),
    localPersistence: mode === "bounded" ? undefined : {mode,origin}
  },keyRing,now);
  let revoked = false;
  const snapshot = {kind:"postgres",transactionScope:"postgres",execute:vi.fn(),
    query:async () => [{id:"company-jenfu",company_code:"JENFU",company_kind:"business",display_name:"Test"}],
    queryOne:vi.fn(async (sql:string) => sql.includes("service_notice") || revoked ? null : ({
      pdm_user_id:"profile", permission_snapshot:{version:1,resolutionVersion:2,sourceVersion:"v2",assignmentVersion:2,
        assignmentVersionId:"publication",catalogVersion:"catalog",employeeName:null,scopes:[["global",null]],
        permissions:{"action:numbering.draft.update":[[0,true,"rd","allow"]]}}
    }))};
  input = { token,keyRing,identityIssuer,trustPolicy:LOCAL_HOST_POLICY,
    database:{ ...snapshot,transaction:async (run: (client: typeof snapshot) => unknown) => run(snapshot) } as unknown as PrincipalRequestInput["database"] };
  const cookie = local ? localHostSessionCookie(token).split(";")[0] : "__session="+token;
  const read = (headers:Record<string,string> = {}) => me(new Request(origin+"/api/auth/me",{headers:{cookie,...headers}}));
  const action = () => withVerifiedJenfuPrincipalRequest(input, (client,actor) =>
    evaluatePrincipalResourcePermissionsInSnapshot(client,actor,[{permissionKind:"action",permissionCode:"numbering.draft.update"}],{}),{readOnly:false});
  for (const second of [cutoff-1,cutoff,cutoff+1]) {
    vi.setSystemTime(second*1000);
    const status = await service();
    expect(status.status).toBe(200);
    expect(status.headers.has("set-cookie")).toBe(false);
    const poll = await read();
    const shell = await read({"x-pdm-shell":"1"});
    const expired = !local && second >= cutoff;
    for (const response of [poll,shell]) {
      expect(response.status).toBe(expired ? 401 : 200);
      expect(response.headers.has("set-cookie")).toBe(false);
    }
    if (expired) {
      await expect(action()).rejects.toMatchObject({code:"auth_session_invalid"});
      expect((await read({"x-pdm-local-visit":"a".repeat(64)})).status).toBe(401);
      continue;
    }
    const {session,shell:{loginMarker}} = await shell.json();
    expect(session.expiresAt).toBe(local ? null : new Date(cutoff*1000).toISOString());
    expect((await action())[0].allowed).toBe(true);
    expect((await read({"x-pdm-local-visit":"wrong"})).headers.has("set-cookie")).toBe(false);
    const visit = await read({"x-pdm-local-visit":loginMarker});
    expect(visit.status).toBe(200);
    expect(visit.headers.has("set-cookie")).toBe(local);
    if (local) expect(visit.headers.get("set-cookie")?.includes("Max-Age=34560000")).toBe(true);
    expect((await visit.json()).session).toEqual(session);
    if (local && second > cutoff) {
      revoked = true;
      const denied = await read({"x-pdm-local-visit":loginMarker});
      expect(denied.status).toBe(401);
      expect(denied.headers.has("set-cookie")).toBe(false);
      await expect(action()).rejects.toMatchObject({code:"auth_session_invalid"});
    }
  }
  for (const [sql] of snapshot.execute.mock.calls) expect(sql).toMatch(/^SET LOCAL /);
});
