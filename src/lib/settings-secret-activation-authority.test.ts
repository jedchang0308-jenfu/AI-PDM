import {beforeEach,describe,it,expect,vi} from "vitest";
import type {SettingsSecretActivationIntent} from "./repositories/settings-secret-async-repository";
import type {AsyncDatabaseClient} from "./db-async-provider";
import {requireCurrentSettingsSecretActivationAuthority} from "./settings-secret-activation-authority";
const intent={identityIssuer:"issuer",identitySubject:"subject",consentPrincipalId:"principal",consentEmployeeId:"employee",
  consentPdmUserId:"profile",companyId:"company",profileVersion:2,accountLifecycleVersion:3,authEpoch:4,
  authenticatedAt:"2026-10-05T00:00:00Z",sessionIssuedAt:"2026-10-05T00:00:01Z",sessionIdHash:"a".repeat(64)} as SettingsSecretActivationIntent;
const identity=()=>({identity_issuer:"issuer",identity_subject:"subject",account_type:"human_personal",current_account_type:"human_personal",
  employee_id:"employee",pdm_user_id:"profile",company_id:"company",profile_version:2,current_profile_version:2,
  lifecycle_version:3,current_lifecycle_version:3,principal_auth_epoch:4,account_status:"active",system_role_enabled:true,
  authenticated_at:intent.authenticatedAt,issued_at:intent.sessionIssuedAt,login_active:true});
let proof:ReturnType<typeof identity>|null;
let savedAllowed:boolean;
const queryOne=vi.fn();
const client={kind:"postgres",queryOne} as unknown as AsyncDatabaseClient;
beforeEach(()=>{vi.clearAllMocks();proof=identity();savedAllowed=true;queryOne.mockImplementation(async(sql:string)=>
  sql.includes("current_account_type")?proof:{permission_snapshot:{version:1,resolutionVersion:2,scopes:[["global",null]],
    permissions:{"action:settings.secret.manage":[[0,savedAllowed,"original-role","original-assignment"]]}}});});
describe("original-login consent with independent local identity and lifecycle proof",()=>{
  it("uses exact local typed identity and the original permission snapshot with one central login check",async()=>{
    await expect(requireCurrentSettingsSecretActivationAuthority(client,intent)).resolves.toEqual({principalId:"principal",pdmUserId:"profile",companyId:"company"});
    expect(queryOne).toHaveBeenCalledTimes(2);
    expect(queryOne.mock.calls[0][1]).toEqual({principalId:"principal",hash:intent.sessionIdHash});
    for(const [sql] of queryOne.mock.calls){expect(sql).toContain("FOR SHARE OF session");expect(sql).not.toMatch(/orgmaster_contract|read_principal_login_state/);}
    expect(queryOne.mock.calls.flatMap(([sql])=>sql.match(/platform_contract\.\w+/gu)??[])).toEqual(["platform_contract.login_active_v1"]);
  });
  it.each([{identity_issuer:"other"},{identity_subject:"other"},{account_type:"service"},{current_account_type:"human_privileged"},
    {employee_id:"other"},{pdm_user_id:"other"},{company_id:"other"},{profile_version:3},{current_profile_version:3},
    {lifecycle_version:4},{current_lifecycle_version:4},{principal_auth_epoch:5},{authenticated_at:"2026-10-05T00:00:01Z"},
    {issued_at:"2026-10-05T00:00:00Z"}])("rejects local identity/version drift %o",async change=>{
      proof={...identity(),...change};await expect(requireCurrentSettingsSecretActivationAuthority(client,intent)).rejects.toMatchObject({code:"consent_identity_changed"});
      expect(queryOne).toHaveBeenCalledOnce();
    });
  it.each([{login_active:false},{account_status:"suspended"},{system_role_enabled:false}])("rejects termination/disable %o",async change=>{
    proof={...identity(),...change};await expect(requireCurrentSettingsSecretActivationAuthority(client,intent)).rejects.toMatchObject({code:"consent_auth_barrier"});
    expect(queryOne).toHaveBeenCalledOnce();
  });
  it("requires immutable proof for historical consent and never adopts another login",async()=>{
    await expect(requireCurrentSettingsSecretActivationAuthority(client,{...intent,sessionIdHash:null})).rejects.toMatchObject({code:"consent_identity_changed"});
    expect(queryOne).not.toHaveBeenCalled();proof=null;
    await expect(requireCurrentSettingsSecretActivationAuthority(client,intent)).rejects.toMatchObject({code:"consent_identity_changed"});
  });
  it("applies the original explicit denial",async()=>{
    savedAllowed=false;await expect(requireCurrentSettingsSecretActivationAuthority(client,intent)).rejects.toMatchObject({code:"consent_authority_revoked"});
  });
  it("propagates read failure for rollback rather than recording a false denial",async()=>{
    const error=new Error("synthetic database failure");queryOne.mockRejectedValueOnce(error);
    await expect(requireCurrentSettingsSecretActivationAuthority(client,intent)).rejects.toBe(error);
  });
  it("never calls PostgreSQL from an unsupported backend",async()=>{
    await expect(requireCurrentSettingsSecretActivationAuthority({...client,kind:"sqlite"},intent)).rejects.toMatchObject({code:"consent_identity_changed"});
    expect(queryOne).not.toHaveBeenCalled();
  });
});
