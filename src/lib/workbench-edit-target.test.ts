import { beforeEach, expect, it, vi } from "vitest";
import { resolveWorkbenchEditTarget } from "./workbench-edit-target";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";

const { authorize, evaluate } = vi.hoisted(() => ({ authorize: vi.fn(), evaluate: vi.fn() }));
vi.mock("./principal-resource-capability", () => ({authorizeDynamicResourceCapabilityInSnapshot: authorize}));
vi.mock("./jenfu-principal-permission-service", () => ({evaluatePrincipalWorkspacePermissionsInSnapshot: evaluate}));
const actor = {profile:{companyId:"company-one",pdmUserId:"engineer-two"}} as VerifiedPrincipalRequest;
const queryOne = vi.fn(), tx = {queryOne} as unknown as AsyncDatabaseClient;
const capability = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  authorize.mockResolvedValue(null);
  queryOne.mockResolvedValue({id:"work-one",owner_user_id:"engineer-one",row_version:3,handling:"owner"});
});

it("uses the native part update decision before a different engineer can acquire the work", async () => {
  for (const roleCode of ["purchasing",null]) {
    capability.mockReturnValue({allowed:true,roleCode});
    await expect(resolveWorkbenchEditTarget(tx,actor,"part","work-one",true,capability)).rejects.toMatchObject({status:403});
  }
  capability.mockReturnValue({allowed:true,roleCode:"rd"});
  expect((await resolveWorkbenchEditTarget(tx,actor,"part","work-one",true,capability)).target)
    .toMatchObject({companyId:"company-one",workId:"work-one",editable:true,rowVersion:3});
  expect(capability).toHaveBeenCalledWith(tx,actor,"numbering.workspace.update","part");
  expect(queryOne).toHaveBeenCalledWith(expect.stringContaining("FOR UPDATE"),{companyId:"company-one",workId:"work-one"});
});

it("does not disclose the other editor via a status lookup without the required work scope", async () => {
  evaluate.mockResolvedValue([{allowed:false,roleCode:"rd"}]);
  await expect(resolveWorkbenchEditTarget(tx,actor,"part","work-one",false,capability)).rejects.toMatchObject({status:403});
  expect(capability).not.toHaveBeenCalled();
  expect(evaluate).toHaveBeenCalledWith(tx,actor,[{permissionKind:"action",permissionCode:"numbering.workspace.update",resourceGroup:"part"}]);
});
