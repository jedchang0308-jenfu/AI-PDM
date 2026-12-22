import { expect, it, vi } from "vitest";
import { IndependentBomService, type BomWorkRow } from "./service";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";

it("commits one BOM save, loses the reply and first lookup, and hides receipt existence from another actor", async () => {
  let receipt: Record<string,unknown> | null = null;
  let offline = false, version = 1, events = 0;
  const tx = {
    kind:"postgres", transactionScope:"postgres",
    async queryOne(sql:string, args:Record<string,string>) {
      if (sql.includes("transaction_isolation")) return {level:"serializable"};
      if (!sql.includes("platform_command_receipts")) throw Error(sql);
      if (offline) throw Error("receipt unavailable");
      return args.idempotencyKey === "key" ? receipt : null;
    },
    async execute(sql:string, args:Record<string,string>) {
      if (sql.includes("pdm_bom_events")) { events++; return 1; }
      if (!sql.includes("platform_command_receipts") || receipt) throw Error(sql);
      receipt = {id:args.id, actor_id:args.actorId,principal_id:args.principalId,platform_principal_id:null,
        platform_organization_id:null,request_hash:args.requestHash,effect_key:args.effectKey,command_status:"processing"};
      return 1;
    },
    async query(sql:string,args:Record<string,string>) {
      if (sql.includes("pdm_bom_works")) return Number(args.version) === version ? [{row_version:++version}] : [];
      if (!sql.includes("platform_command_receipts") || receipt?.id !== args.id) throw Error(sql);
      Object.assign(receipt,{command_status:"completed",response_json:args.responseJson});
      return [{id:args.id}];
    }
  } as unknown as AsyncDatabaseClient;
  const actor = (id:string) => {
    const service = new IndependentBomService(tx,{profile:{companyId:"company",pdmUserId:id},
      session:{principalId:id,appId:"ai-pdm",contractVersion:"jenfu.ai-pdm-session.v2"}} as VerifiedPrincipalRequest);
    vi.spyOn(service,"require").mockResolvedValue();
    vi.spyOn(service,"editable").mockResolvedValue({id:"work",row_version:1,payload:{lines:[],sourceDecisions:[]}} as unknown as BomWorkRow);
    vi.spyOn(service,"hydrate").mockImplementation(async payload => payload);
    return service;
  };
  const first = actor("A"), second = actor("B");
  const command = {expectedRowVersion:1,idempotencyKey:"key"}, lookup = {...command,lookupOnly:true};
  const input = {lines:[],noChildrenConfirmed:true};
  const read = (service:IndependentBomService, key="key") => service.save("bom","work",input,{...lookup,idempotencyKey:key});
  const missing = await read(second,"missing").catch(error=>error);
  expect([version,events]).toEqual([1,0]);
  const original = await first.save("bom","work",input,command);
  expect([version,events]).toEqual([2,1]);
  offline=true;
  await expect(read(first)).rejects.toThrow("receipt unavailable");
  offline=false;
  await expect(first.save("bom","work",input,command)).resolves.toEqual(original);
  await expect(first.save("bom","work",{...input,noChildrenConfirmed:false},command)).rejects.toMatchObject({status:422});
  version=3;
  await expect(read(first)).resolves.toEqual(original);
  await expect(read(second)).rejects.toMatchObject({status:missing.status,code:missing.code,message:missing.message});
  expect([version,events]).toEqual([3,1]);
  expect(first.editable).toHaveBeenCalledTimes(1);
  expect(second.editable).not.toHaveBeenCalled();
});
