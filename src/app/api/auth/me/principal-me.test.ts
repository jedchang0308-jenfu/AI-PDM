import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withVerified: vi.fn(), getUserById: vi.fn(), getCompany: vi.fn(), legacyAuth: vi.fn()
}));
vi.mock("@/lib/auth-config", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/auth-config")>(),
  getAuthMode: () => "firebase_bff", getJenfuPlatformAuthMode: () => "on"
}));
vi.mock("@/lib/entitlement-config", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/entitlement-config")>(),
  getJenfuEntitlementMode: () => "enforce"
}));
vi.mock("@/lib/auth-async", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/auth-async")>(), requireAuthAsync: mocks.legacyAuth
}));
vi.mock("@/lib/jenfu-principal-http", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/jenfu-principal-http")>(),
  principalRequestInput: (token: string) => ({ token, keyRing: {}, identityIssuer: "issuer", trustPolicy: {}, database: {} })
}));
vi.mock("@/lib/jenfu-principal-request-guard", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/jenfu-principal-request-guard")>(),
  withVerifiedJenfuPrincipalRequest: mocks.withVerified
}));
vi.mock("@/lib/repositories/user-async-repository", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/repositories/user-async-repository")>(),
  AsyncUserRepository: class {
    getUserById = mocks.getUserById;
  }
}));

import { issueJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { GET } from "@/app/api/auth/me/route";

function request() {
  const now = Math.floor(Date.now() / 1000);
  const token = issueJenfuPrincipalSession({
    principalId: "principal-one", employeeId: "employee-one", identityIssuer: "issuer",
    identitySubject: "subject", authEpoch: 0, accountLifecycleVersion: 1,
    profileVersion: 1, companyId: "company-jenfu", authenticatedAt: now - 60,
    assuranceLevel: "aal1", secondFactor: null, assurancePolicyHash: "a".repeat(64)
  }, { issuer: "issuer", audience: "ai-pdm", currentKeyId: "one",
    keys: { one: "task-only-test-signing-key-at-least-32-bytes" } }, now);
  return new Request("https://pdm.example/api/auth/me", { headers: { cookie: `__session=${token}` } });
}

afterEach(() => vi.clearAllMocks());

describe("principal-keyed current account summary", () => {
  it.each([
    ['張仕杰','張仕杰'],['Win',null],['JFS0005',null],['one@example.com',null],['unavailable',null]
  ])('adds the exact Chinese employee display without affecting normal login: %s', async (name, expected) => {
    const query=vi.fn(async(sql:string)=>{
      if(sql.includes('v_principal_display_profiles_v1')) {
        if(name==='unavailable') throw Error('display projection temporarily unavailable');
        return [{principal_id:'principal-one',employee_id:'JFS0005',employee_name:name}];
      }
      if(sql.includes('ai_pdm_core.companies')) return [{id:'company-jenfu',company_code:'JENFU',company_kind:'business',display_name:'Jenfu'}];
      return [];
    });
    mocks.withVerified.mockImplementation(async(_input,evaluate)=>evaluate({kind:'postgres',transactionScope:'postgres',query},{
      profile:{pdmUserId:'pdm-one',companyId:'company-jenfu'},
      session:{principalId:'principal-one',employeeId:'JFS0005',contractVersion:'jenfu.ai-pdm-session.v2'}
    }));
    mocks.getUserById.mockResolvedValue({id:'pdm-one',display_name:'Win',email:'one@example.com',role:'Admin',company_id:'company-jenfu'});
    const response=await GET(request());
    expect(response.status).toBe(200);
    expect((await response.json()).user).toMatchObject({id:'pdm-one',display_name:'Win',employee_name:expected,role:null});
    expect(query).toHaveBeenCalledWith(expect.stringContaining('principal_id=:principalId AND employee_id=:employeeId'),
      {principalId:'principal-one',employeeId:'JFS0005'});
  });

  it("projects only the signed-in user's capabilities on shell opt-in, without a second authority lookup", async () => {
    const query = vi.fn(async () => [{id:"company-jenfu",company_code:"JENFU",company_kind:"business",display_name:"Jenfu"}]);
    mocks.withVerified.mockImplementation(async (_input, evaluate) => evaluate({kind:"postgres",transactionScope:"postgres",query},{
      profile:{pdmUserId:"pdm-one",companyId:"company-jenfu"},
      session:{principalId:"principal-one",employeeId:"JFS0005",sessionId:"synthetic",contractVersion:"jenfu.ai-pdm-session.v2"},
      permissions:{permissions:{"action:numbering.create":[[0,true,"test-role","private-assignment"]]},scopes:[["global", null]]}
    }));
    mocks.getUserById.mockResolvedValue({id:"pdm-one",display_name:"Win",role:"Admin",company_id:"company-jenfu"});
    expect((await (await GET(request())).json()).shell).toBeUndefined();
    const input = request();
    input.headers.set("x-pdm-shell", "1");
    const response = await GET(input);
    const { shell } = await response.json();
    expect(shell.loginMarker).toMatch(/^[a-f0-9]{64}$/u);
    expect(shell.permissions.actions["numbering.create"]).toBe(true);
    expect(Object.values(shell.permissions.actions).filter(Boolean)).toHaveLength(1);
    expect(JSON.stringify(shell)).not.toContain("private-assignment");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(query.mock.calls).toHaveLength(2);
  });

  it("rejects missing and legacy sessions before loading a profile", async () => {
    for (const cookie of [null, "__session=legacy-session"]) {
      const response = await GET(new Request("https://pdm.example/api/auth/me",
        cookie ? { headers: { cookie } } : undefined));
      expect(response.status).toBe(401);
    }
    expect(mocks.withVerified).not.toHaveBeenCalled();
    expect(mocks.getUserById).not.toHaveBeenCalled();
    expect(mocks.legacyAuth).not.toHaveBeenCalled();
  });

  it("returns domain display data without treating the old Admin role as security authority", async () => {
    mocks.withVerified.mockImplementation(async (_input, evaluate) => evaluate({ query: mocks.getCompany }, {
      profile: { pdmUserId: "pdm-one", companyId: "company-jenfu" },
      session: { principalId: "principal-one", contractVersion: "jenfu.ai-pdm-session.v2" }
    }));
    mocks.getUserById.mockResolvedValue({ id: "pdm-one", display_name: "Person One",
      email: "one@example.com", role: "Admin", company_id: "company-jenfu" });
    mocks.getCompany.mockResolvedValue([{ id: "company-jenfu", company_code: "JENFU",
      company_kind: "business", display_name: "Jenfu" }]);
    const response = await GET(request());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.user).toMatchObject({ id: "pdm-one", role: null });
    expect(body.user.default_company).toMatchObject({ companyId: "company-jenfu", is_default: true });
    expect(body.session.principalId).toBe("principal-one");
    expect(mocks.legacyAuth).not.toHaveBeenCalled();
    expect(mocks.getCompany).toHaveBeenCalledWith(expect.stringContaining("ai_pdm_core.companies"),
      { companyId: "company-jenfu" });
  });

  it("rejects missing company binding rather than returning a stale profile", async () => {
    mocks.withVerified.mockImplementation(async (_input, evaluate) => evaluate({ query: mocks.getCompany }, {
      profile: { pdmUserId: "pdm-one", companyId: "company-jenfu" }, session: {}
    }));
    mocks.getUserById.mockResolvedValue({ id: "pdm-one", role: "Admin", company_id: "company-jenfu" });
    mocks.getCompany.mockResolvedValue([{ id: "company-two", company_code: "JENFU",
      company_kind: "business", display_name: "Other" }]);
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(mocks.legacyAuth).not.toHaveBeenCalled();
  });
});
