import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { invokeAiApp } from "./ai-app-service";
import { dispatchNative } from "./ai-native-dispatch";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";

vi.mock("./ai-native-dispatch", async original => ({
  ...await original<typeof import("./ai-native-dispatch")>(),
  dispatchNative: vi.fn(async () => ({ applied:true })),
}));

afterEach(() => vi.unstubAllEnvs());
it("refuses a prior platform-only result after downgrade to a direct administrator", async () => {
  vi.stubEnv("PDM_AI_ORIGIN","https://pdm.example.test");
  const body = { requestId:randomUUID(), operationId:randomUUID(), operation:"native.numbering.records.post", input:{} };
  const session = {principal_id:"one",authorization_version:"1"};
  const prior = {intent_hash:"", result:null};
  const db = {
    queryOne:async () => prior,
    execute:async (_sql:string, params:Record<string,string>) => {
      if (params.intentHash && !prior.intent_hash) prior.intent_hash=params.intentHash;
      if (params.result) prior.result=JSON.parse(params.result);
    }
  };
  const invoke = (root:boolean) => invokeAiApp(db as never,session as never,{} as never,{
    profile:{companyId:"company",pdmUserId:"one"},
    permissions:{scopes:[["global",null]],permissions:{},canManageRolePolicy:true,
      applicationAdministrator:[0,true,"application_system_admin",root?"root":"direct"],
      ...(root?{platformGrantId:"root"}:{})}
  } as unknown as VerifiedPrincipalRequest,body);
  await invoke(true);
  await expect(invoke(false)).rejects.toThrow("operation_unknown");
  expect(dispatchNative).toHaveBeenCalledTimes(1);
});
