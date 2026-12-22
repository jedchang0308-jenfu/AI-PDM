import { expect, it, vi } from "vitest";
import { POST } from "./route";
import { POST as create } from "../records/route";
import { POST as part } from "../roots/[rootCode]/parts/route";
import { POST as drawing } from "../roots/[rootCode]/drawings/route";
import { POST as pair } from "../roots/[rootCode]/drawing-part/route";
import { createPlatformActorContext, type PdmCommand } from "@/lib/platform-command";
import { PlatformOutboxAsyncRepository } from "@/lib/repositories/platform-outbox-async-repository";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";

const fixture = vi.hoisted(() => ({ admit:vi.fn(), execute:vi.fn() }));
vi.mock("@/lib/platform-command-context",()=>({requireNumberingPlatformCommandAsync:fixture.admit}));
vi.mock("@/lib/platform-command-service",()=>({executePdmCommandWithOutbox:fixture.execute}));
vi.mock("@/lib/db-async-provider",()=>({getAsyncDatabaseClient:()=>({kind:"postgres"})}));

it.each([
  ["/api/numbering/records",{coreName:"軸承",itemKind:"purchased"},{customSpecification:"new"}],
  ["/api/numbering/roots/A0054/parts",{reason:"one"},{reason:"two"}],
  ["/api/numbering/roots/A0054/drawings",{purposeCode:"R",purposeDescription:"one"},{purposeDescription:"two"}],
  ["/api/numbering/roots/A0054/drawing-part",{purposeCode:"M"},{isUniversal:true}]
] as const)("requires the original actor and all allocation fields for %s",async (endpoint,body,edit)=>{
  const key = crypto.randomUUID();
  let person = "actorA", row: Record<string,unknown> | null = null;
  const repository = new PlatformOutboxAsyncRepository({
    queryOne: async (sql:string,params:Record<string,string>) => {
      if (sql.includes("UPDATE")) {
        row = {id:"receipt",command_name:params.commandName,schema_version:1,command_status:"completed",
          actor_id:params.actorId,principal_id:params.principalId,platform_principal_id:null,platform_organization_id:null,
          response_json:params.responseJson};
        return {id:"receipt"};
      }
      return row;
    }
  } as unknown as AsyncDatabaseClient);
  fixture.admit.mockImplementation((request:Request)=>{
    const actor = createPlatformActorContext({pdmUserId:person,organizationId:"company",principalId:person,
      authorizationActor:{principalId:person,localPrincipalId:person,companyId:"company",employeeId:person,
        identityIssuer:"test",identitySubject:person,sessionSchemaVersion:2}});
    return {actor,company:{companyId:"company"},metadata:{actor,idempotencyKey:key,principalAuthorization:{request}}};
  });
  let bound = false, allocations = 0;
  fixture.execute.mockImplementation(async ({command,idempotencyPayload,principalAuthorization}:
    {command:PdmCommand<unknown>;idempotencyPayload:unknown;principalAuthorization:{request:Request}})=>{
    bound = principalAuthorization.request.headers.get("x-pdm-receipt-only") === "1";
    if (!bound) {
      allocations++;
      const result = {root:{rootCode:"A0054"}};
      await repository.completeCommand(command,result,idempotencyPayload);
      return {result,reusedFromCommandReceipt:false};
    }
    const found = await repository.findCompletedCommand(command,idempotencyPayload);
    if (!found.completed) throw Error("unconfirmed");
    return {result:found.result,reusedFromCommandReceipt:true};
  });
  const read = (payload:object) => POST(new Request("https://pdm.test/api/numbering/receipt",{
    method:"POST",headers:{"content-type":"application/json","idempotency-key":key,"x-pdm-numbering-endpoint":endpoint},
    body:JSON.stringify(payload)}));
  const allocate = endpoint.endsWith("/records") ? create : endpoint.endsWith("/parts") ? part :
    endpoint.endsWith("/drawings") ? drawing : pair;
  const reply = await allocate(new Request("https://pdm.test"+endpoint,{method:"POST",body:JSON.stringify(body),
    headers:{"content-type":"application/json","idempotency-key":key}}),{params:Promise.resolve({rootCode:"A0054"})});
  expect(reply.ok).toBe(true);
  const original = await read(body);
  expect(original.status).toBe(200);
  expect(bound).toBe(true);
  expect((await original.json()).root.rootCode).toBe("A0054");
  expect((await read({...body,...edit})).status).toBe(409);
  expect(allocations).toBe(1);
  person="actorB";
  expect((await read(body)).status).toBe(409);
});
