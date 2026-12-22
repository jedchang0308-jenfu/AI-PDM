import { afterEach, expect, it, vi } from "vitest";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "./route";
import { GET as series } from "@/app/api/numbering/series-codes/route";
import { POST as duplicate } from "@/app/api/numbering/duplicate-check/route";
import { principalAssurancePolicyHash } from "@/lib/jenfu-principal-assurance";
import { issueJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { getPlatformSessionKeyRing } from "@/lib/platform-session-key-ring";
import { getGoogleWorkspaceMfaTrustPolicy } from "@/lib/auth-config";

const db = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/lib/db-async-provider", () => ({ getAsyncDatabaseClient: () => db.client }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("uses only PDM admission for existing sessions while Portal is down and fails closed on lost local identity", async () => {
  const issuer = "https://securetoken.google.com/fixture";
  for (const [key,value] of Object.entries({
    NODE_ENV:"production", PDM_PUBLIC_BASE_URL:"https://pdm.example.test", PDM_LOCAL_HOST_MODE:"", PDM_SESSION_REVOCATION_ENABLED:"1",
    PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED:"1", PDM_AUTH_MODE:"firebase_bff",
    PDM_JENFU_PLATFORM_AUTH_MODE:"on", PDM_JENFU_ENTITLEMENT_MODE:"enforce",
    JENFU_FIREBASE_PROJECT_ID:"fixture", PDM_FIREBASE_PROJECT_ID:"fixture",
    JENFU_IDENTITY_ISSUER:issuer, JENFU_IDENTITY_AUDIENCE:"fixture",
    PDM_SESSION_ISSUER:"https://pdm.example.test", PDM_SESSION_AUDIENCE:"ai-pdm",
    PDM_SESSION_CURRENT_KEY_ID:"test", PDM_SESSION_CURRENT_SECRET:"t".repeat(48)
  })) vi.stubEnv(key,value);
  const token = issueJenfuPrincipalSession({
    principalId:"person",employeeId:"employee",companyId:"company-jenfu",identityIssuer:issuer,identitySubject:"subject",
    authEpoch:1,accountLifecycleVersion:1,profileVersion:1,authenticatedAt:Math.floor(Date.now()/1000),
    assuranceLevel:"aal1",secondFactor:null,assurancePolicyHash:principalAssurancePolicyHash(getGoogleWorkspaceMfaTrustPolicy())
  },getPlatformSessionKeyRing());
  const portal = vi.fn(async () => { throw new Error("Portal offline"); });
  vi.stubGlobal("fetch",portal);
  const sql: string[] = [], writes: string[] = [];
  let state = "active", dataReads = 0;
  const record = (statement:string) => {
    sql.push(statement);
    if (/platform_contract|orgmaster_contract|entitlement|published_grant/i.test(statement)) throw new Error("upstream unavailable");
  };
  let activeHash: string | undefined;
  db.client = {
    kind:"postgres",transactionScope:"postgres",
    transaction: async (run: (tx:unknown)=>unknown) => run(db.client),
    execute:async (statement:string, params?:Record<string,string>) => {
      if (statement.includes("UPDATE ai_pdm_core.principal_session_records")) {
        record(statement);
        if (params?.principalId !== "person" || params.reason !== "logout" || !activeHash || params.sessionIdHash !== activeHash)
          throw new Error("wrong session revoked");
        state = "revoked";
        return 1;
      }
      record(statement);
      if (/^SET LOCAL/.test(statement)) return;
      if (!/INSERT INTO (duplicate_check_events|audit_logs)/.test(statement)) throw new Error("unexpected write");
      writes.push(statement);
      return 1;
    },
    queryOne:async (statement:string, params?:Record<string,string>) => {
      record(statement);
      if (statement.includes("principal_session_records")) {
        activeHash ??= params?.sessionIdHash;
        if (state === "unknown") throw new Error("PDM registry unavailable");
        if (state === "revoked") return null;
        return {pdm_user_id:"profile",permission_snapshot:{
          version:1,resolutionVersion:2,sourceVersion:"v2",assignmentVersion:2,assignmentVersionId:"publication",
          catalogVersion:"catalog",employeeName:null,scopes:[["global",null]],
          permissions:{"page:numbering.search":[[0,true,"rd","read"]],"action:numbering.duplicate_check":[[0,true,"rd","write"]]}
        }};
      }
      dataReads++;
      if (statement.includes("FROM users")) return {id:"profile",company_id:"company-jenfu"};
      if (statement.includes("FROM part_numbers")) return null;
      throw new Error("unexpected read");
    },
    query:async (statement:string) => {
      record(statement);
      dataReads++;
      if (statement.includes("ai_pdm_core.companies")) return [{id:"company-jenfu",company_code:"JENFU",company_kind:"business",display_name:"Test"}];
      if (statement.includes("FROM part_numbers")) return [{series_code:"TEST"}];
      throw new Error("unexpected list");
    }
  };
  const request = (path:string,post=false) => new Request("https://pdm.example.test/api/"+path,{
    headers:{cookie:"__session="+token,"content-type":"application/json","x-pdm-shell":"1"},
    ...(post ? {method:"POST",body:JSON.stringify({partNumber:"A0001-P01"})} : {})
  });
  const account = () => me(request("auth/me"));
  const list = () => series(request("numbering/series-codes"));
  const check = () => duplicate(request("numbering/duplicate-check",true));
  const first = await account();
  expect(first.status).toBe(200);
  const marker = (await first.json()).shell.loginMarker;
  expect(marker).toMatch(/^[a-f0-9]{64}$/);
  expect((await (await list()).json()).seriesCodeOptions).toEqual(["TEST"]);
  expect((await check()).status).toBe(200);
  expect(writes).toHaveLength(2);
  const before = dataReads;
  state = "unknown";
  for (const response of [await account(),await list(),await check()]) {
    expect(response.status).toBe(503);
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(await response.json()).toEqual({code:"principal_dependency_unavailable"});
  }
  expect(dataReads).toBe(before);
  expect(writes).toHaveLength(2);
  state = "active";
  expect((await (await account()).json()).shell.loginMarker).toBe(marker);
  expect((await (await list()).json()).seriesCodeOptions).toEqual(["TEST"]);
  const blocked = request("auth/logout",true);
  blocked.headers.set("origin","https://other.example.test");
  expect((await logout(blocked)).status).toBe(403);
  expect(state).toBe("active");
  const signOut = request("auth/logout",true);
  signOut.headers.set("origin","https://pdm.example.test");
  const result = await logout(signOut);
  expect(result.status).toBe(200);
  expect(result.headers.get("set-cookie")).toContain("Max-Age=0");
  expect(state).toBe("revoked");
  const afterLogout = dataReads, afterWrites = writes.length;
  for (const response of [await account(),await list(),await check()]) expect(response.status).toBe(401);
  expect(writes).toHaveLength(afterWrites);
  expect(dataReads).toBe(afterLogout);
  expect(portal).not.toHaveBeenCalled();
  expect(sql.filter(statement=>statement.includes("principal_session_records"))).toHaveLength(12);
  expect(sql.filter(statement=>/platform_contract|orgmaster_contract|entitlement|published_grant/i.test(statement))).toEqual([]);
});
