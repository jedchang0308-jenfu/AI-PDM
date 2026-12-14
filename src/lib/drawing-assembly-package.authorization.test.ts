import { beforeEach, expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";

const fixture = vi.hoisted(() => ({
  evaluate: vi.fn(), readWork: vi.fn(), queryOne: vi.fn(), assertBasis: vi.fn(), bytes: vi.fn(),
  evaluateJob: vi.fn(), admitJob: vi.fn(), query:vi.fn(), issuer:"real", dynamic:vi.fn(), legacy:vi.fn(),
}));
const client = { kind: "postgres", transactionScope: "postgres", queryOne: fixture.queryOne,query:fixture.query } as unknown as AsyncDatabaseClient;
const verified = { session: { contractVersion: "jenfu.ai-pdm-session.v2", principalId: "principal" },
  profile: { pdmUserId: "reader", companyId: "company" } } as VerifiedPrincipalRequest;
vi.mock("./db-async-provider", () => ({ getAsyncDatabaseClient: () => client }));
vi.mock("./jenfu-principal-http", () => ({ principalRequestInput: async () => ({}) }));
vi.mock("./jenfu-principal-request-guard", () => ({
  withVerifiedJenfuPrincipalRequest: async (_input: unknown, execute: (tx: AsyncDatabaseClient, actor: VerifiedPrincipalRequest) => unknown) => execute(client, verified),
}));
vi.mock("./jenfu-principal-permission-service", () => ({
  evaluatePrincipalWorkspacePermissionsInSnapshot: fixture.evaluate,
  evaluateAdmittedPrincipalWorkspacePermissionsInSnapshot: fixture.evaluateJob,
}));
vi.mock("./principal-job-authority", async original => ({
  ...await original<typeof import("./principal-job-authority")>(),
  parsePrincipalJobInitiator: () => ({ principalId: "principal", pdmUserId: "reader", companyId: "company", identityIssuer:fixture.issuer }),
  requirePrincipalJobPermissions:fixture.legacy,
  requireCurrentPrincipalJobAuthority: fixture.admitJob,
}));
vi.mock("./local-host",()=>({LOCAL_HOST_ISSUER:"local",localHostMode:()=>"standalone"}));
vi.mock("./principal-resource-capability", () => ({ authorizeDynamicResourceCapabilityInSnapshot: fixture.bytes,isDynamicRolePolicyInSnapshot:fixture.dynamic }));
vi.mock("./repositories/drawing-revision-work-async-repository", () => ({
  DrawingRevisionWorkAsyncRepository: class { readWork = fixture.readWork; assertWorkMutationBasis = fixture.assertBasis; },
}));
import { DrawingAssemblyPackageService, requireAssemblyPackageJobAuthority, type AssemblyPackageRow } from "./drawing-assembly-package";
import { assemblyFrozenResponse, type AssemblyReviewSnapshot } from "./drawing-assembly-review";
import sharp from "sharp";

let grants: Record<string, { allowed: boolean; roleCode: string | null }>;
const request = new Request("https://example.test/api/pdm/drawing-revision-works/work/assembly-packages");
const read = () => new DrawingAssemblyPackageService(client).get("fixture", request, "work");
beforeEach(() => {
  vi.clearAllMocks();
  fixture.issuer="real";
  grants = {
    "numbering.workspace.view": { allowed: true, roleCode: "viewer" },
    "numbering.workspace.update": { allowed: true, roleCode: "new-custom-cad-role" },
  };
  fixture.evaluate.mockImplementation(async (_tx, _actor, permissions: { permissionCode: string }[]) =>
    permissions.map(p => ({ ...p, ...(grants[p.permissionCode] ?? { allowed: false, roleCode: null }) })));
  fixture.readWork.mockResolvedValue({ id: "work", company_id: "company", revision_id: "revision", owner_user_id: "another-user", handling: "owner" });
  fixture.queryOne.mockResolvedValue(null);
  fixture.query.mockResolvedValue([]);
  fixture.bytes.mockResolvedValue(null);
  fixture.admitJob.mockResolvedValue(undefined);
});

it("reads a non-owned package with the same mixed view/update roles as the drawing editor", async () => {
  await expect(read()).resolves.toMatchObject({ data: null });
  expect(fixture.queryOne).toHaveBeenCalled();
  expect(fixture.bytes).not.toHaveBeenCalled();
});
it("keeps workspace view mandatory even when an RD update grant exists", async () => {
  grants["numbering.workspace.view"].allowed = false;
  await expect(read()).rejects.toMatchObject({ status: 403 });
  expect(fixture.readWork).not.toHaveBeenCalled();
});
it("checks native model byte capabilities before reading an assembly thumbnail",async()=>{
  fixture.bytes.mockResolvedValue(new Response(null,{status:403}));
  await expect(new DrawingAssemblyPackageService(client).preview("fixture",request,"work","package")).rejects.toMatchObject({status:403});
  expect(fixture.queryOne).not.toHaveBeenCalled();
});
it("does not fall back to another file hash or SW configuration",async()=>{
  fixture.queryOne.mockImplementation(async(sql:string)=>sql.includes("drawing_assembly_analysis")?
    {result_json:JSON.stringify({previews:[{entryKey:"part",configuration:"Bent",sourceSha256:"old",png:"invalid"}]})}:
    {id:"package",work_id:"work",revision_id:"revision",company_id:"company"});
  for(const params of ["previewHash=new&modelConfiguration=Bent","previewHash=old&modelConfiguration=Flat"]){
    const response=await new DrawingAssemblyPackageService(client).preview("fixture",new Request("https://example.test?previewEntryKey=part&"+params),"work","package");
    expect(response.status).toBe(404);
  }
});
it("serves the frozen image without reading the current work or generating a job",async()=>{
  const png=(await sharp({create:{width:12,height:10,channels:3,background:"red"}}).png().toBuffer()).toString("base64");
  const snapshot:AssemblyReviewSnapshot={version:1,packageId:"package",workId:"work",revisionId:"old-revision",fileName:"source.zip",byteSize:0,
    archiveSha256:"archive",storageObject:{provider:"local_repository",key:"snapshot.zip",generation:"1",byteSize:0},mainEntryKey:"main",mainRelativePath:"Main.SLDASM",selectionVersion:1,
    primaryBindingId:"binding",primaryAssetId:"asset",deliveryConfigurations:["Default"],referenceDigest:"frozen",bom:{},
    result:{version:1,parserVersion:"solidworks-document-manager.assembly.v3",status:"complete",mainEntryKey:"main",mainCandidates:["main"],configurationNames:["Default"],configurations:[],
    previews:[{entryKey:"part",configuration:"Bent",sourceSha256:"historical-hash",png}]}};
  const params=new URLSearchParams({previewEntryKey:"part",modelConfiguration:"Bent",previewHash:"historical-hash"});
  const deliver=await assemblyFrozenResponse(client,verified,snapshot,"bom","Default",params);
  const image=await deliver();expect(image.headers.get("content-type")).toBe("image/png");
  expect((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).width).toBe(12);
  expect(fixture.queryOne).not.toHaveBeenCalled();
  params.set("previewHash","current-work-hash");
  expect((await (await assemblyFrozenResponse(client,verified,snapshot,"bom","Default",params))()).status).toBe(404);
});
it("uses the view capability to read somebody else's work even without edit permission", async () => {
  grants["numbering.workspace.update"].allowed = false;
  await expect(read()).resolves.toMatchObject({ data: null });
});
it("allows an owner with view-only permission to read their own package", async () => {
  grants["numbering.workspace.update"].allowed = false;
  fixture.readWork.mockResolvedValue({ id: "work", company_id: "company", revision_id: "revision", owner_user_id: "reader" });
  await expect(read()).resolves.toMatchObject({ data: null });
});
it("keeps a company-scoped missing work inaccessible", async () => {
  fixture.readWork.mockResolvedValue(null);
  await expect(read()).rejects.toMatchObject({ status: 404 });
  expect(fixture.readWork).toHaveBeenCalledWith(client, "company", "work", false);
  expect(fixture.queryOne).not.toHaveBeenCalled();
});
it("does not turn read scope into write permission", async () => {
  grants["numbering.workspace.view"].roleCode = "rd";
  grants["numbering.workspace.update"].allowed = false;
  await expect(new DrawingAssemblyPackageService(client).start("fixture", request, "work",
    { fileName: "assembly.zip", byteSize: 22 }, "command"))
    .rejects.toMatchObject({ status: 403 });
  expect(fixture.assertBasis).not.toHaveBeenCalled();
  expect(fixture.queryOne).not.toHaveBeenCalled();
});
it.each(["view", "download"])("still requires the separate %s byte capability before reading package storage", async denied => {
  fixture.bytes.mockImplementation(async (_tx, _actor, _groups, action) => action === denied ? new Response(null, { status: 403 }) : null);
  await expect(new DrawingAssemblyPackageService(client).download("fixture", request, "work", "package"))
    .rejects.toMatchObject({ status: 403 });
  expect(fixture.bytes).toHaveBeenCalledWith(client, verified, ["drawing", "model"], denied);
  expect(fixture.queryOne).not.toHaveBeenCalled();
});
const pkg = { company_id: "company", initiator_principal_id: "principal", created_by: "reader", work_id: "work",
  revision_id: "revision", active_at: "2026-11-25", superseded_at: null, status: "accepted" } as AssemblyPackageRow;
it("checks legacy standalone permissions on the initiating session and propagates denial",async()=>{
  fixture.issuer="local";
  fixture.dynamic.mockResolvedValueOnce(false);
  fixture.legacy.mockRejectedValueOnce(Object.assign(new Error("denied"),{status:403}));
  await expect(requireAssemblyPackageJobAuthority(client,pkg)).rejects.toMatchObject({status:403});
  expect(fixture.legacy.mock.calls[0][2].map((item:{permissionCode:string})=>item.permissionCode)).toEqual([
    "numbering.drawings.view","numbering.workspace.view","numbering.workspace.update","pdm.shared_model.view"]);
  expect(fixture.admitJob).not.toHaveBeenCalled();
  expect(fixture.assertBasis).not.toHaveBeenCalled();
});
it("retains CAD download checks for standalone dynamic catalogs",async()=>{
  fixture.issuer="local";
  fixture.dynamic.mockResolvedValueOnce(true);
  await requireAssemblyPackageJobAuthority(client,pkg);
  expect(fixture.admitJob).toHaveBeenCalledOnce();
  expect(fixture.legacy).not.toHaveBeenCalled();
});
it("continues a custom-role initiator's admitted job on another owner's drawing", async () => {
  await expect(requireAssemblyPackageJobAuthority(client, pkg)).resolves.toMatchObject({ principalId: "principal" });
  expect(fixture.admitJob).toHaveBeenCalledOnce();
  expect(fixture.admitJob).toHaveBeenCalledWith(client, expect.objectContaining({principalId:"principal"}),
    {linkedEntityType:"drawing_revision",documentCategory:"cad_3d",action:"view_and_download"},
    {additionalPermissions:[{permissionKind:"action",permissionCode:"numbering.workspace.update",resourceGroup:"drawing"}]});
  expect(fixture.assertBasis).toHaveBeenCalled();
});
it("rejects background processing when the initiator's edit capability is denied", async () => {
  fixture.admitJob.mockRejectedValueOnce(Object.assign(new Error("workspace update denied"), {status:403}));
  await expect(requireAssemblyPackageJobAuthority(client, pkg)).rejects.toMatchObject({ status: 403 });
  expect(fixture.assertBasis).not.toHaveBeenCalled();
});
it("keeps the live initiator authority fence before background work", async () => {
  fixture.admitJob.mockRejectedValue(new Error("initiator revoked"));
  await expect(requireAssemblyPackageJobAuthority(client, pkg)).rejects.toThrow("initiator revoked");
  expect(fixture.evaluateJob).not.toHaveBeenCalled();
  expect(fixture.assertBasis).not.toHaveBeenCalled();
});

it.each([true,false])("refreshes work BOM publication status only with Part view authority (%s)",async allowed=>{
  const rows=[{rowKey:"row",configuration:"Default",cadPartNumber:"A0054-P01",partId:"part",partNumber:"A0054-P01",partRecordStatus:"Draft",disposition:"matched"}];
  fixture.queryOne.mockImplementation(async(sql:string)=>sql.includes("drawing_assembly_analysis")?
    {id:"analysis",status:"complete",draft_version:1,result_json:JSON.stringify({configurations:[{name:"Default",references:{status:"passed",issues:[]},bom:{rows}}]}),overrides_json:"{}"}:
    {id:"package",status:"accepted",work_id:"work",revision_id:"revision",company_id:"company",configurations_json:'["Default"]'});
  fixture.query.mockResolvedValue([{id:"part",record_status:"Released"}]);
  fixture.bytes.mockResolvedValue(allowed?null:new Response(null,{status:403}));
  const result=await new DrawingAssemblyPackageService(client).bom("fixture",request,"work","package","Default");
  if(allowed){
    expect(result.data.rows[0]).toMatchObject({partId:"part",partRecordStatus:"Released"});
    expect(fixture.query).toHaveBeenCalledWith(expect.stringContaining("company_id=:companyId"),{companyId:"company",p0:"part"});
  } else {
    expect(result.data.rows[0]).not.toHaveProperty("partId");
    expect(result.data.rows[0]).not.toHaveProperty("partNumber");
    expect(result.data.rows[0]).not.toHaveProperty("partRecordStatus");
    expect(fixture.query).not.toHaveBeenCalled();
  }
  expect(rows[0].partRecordStatus).toBe("Draft");
  const summary=await new DrawingAssemblyPackageService(client).get("fixture",request,"work","package");
  expect(summary.data?.result?.configurations[0].bom.exceptionCount).toBe(allowed?0:null);
});
it("saves inclusion separately from mapping and preserves it through quantity edits",async()=>{
  const rows=[{rowKey:"row",parentKey:null,configuration:"Default",cadPartNumber:"A0033-P01",partId:"part",
    partNumber:"A0033-P01",quantity:"2",unit:"EA",disposition:"matched",excludeFromBom:0}];
  const analysis={id:"analysis",status:"complete",draft_version:1,overrides_json:"{}",comparison_json:null,
    result_json:JSON.stringify({configurations:[{name:"Default",references:{status:"passed",issues:[]},bom:{rows}}]})};
  fixture.queryOne.mockImplementation(async(sql:string,params:Record<string,unknown>)=>{
    if(sql.startsWith("UPDATE drawing_assembly_analysis")){
      expect(params.version).toBe(analysis.draft_version);
      analysis.overrides_json=String(params.overrides);
      return {draft_version:++analysis.draft_version};
    }
    return sql.includes("drawing_assembly_analysis")?analysis:{id:"package",work_id:"work",revision_id:"revision",
      company_id:"company",active_at:"now",selection_version:1,configurations_json:'["Default"]'};
  });
  const service=new DrawingAssemblyPackageService(client);
  const edit=(patch:Record<string,unknown>)=>service.bom("fixture",request,"work","package","Default",
    {rowKey:"row",selectionVersion:1,draftVersion:analysis.draft_version,...patch});
  expect((await edit({includedInBom:false})).data.rows[0]).toMatchObject({includedInBom:false,disposition:"excluded",partId:"part",quantity:"2"});
  expect(JSON.parse(analysis.overrides_json).Default.row).toEqual({includedInBom:false});
  expect((await edit({quantity:null})).data.rows[0].includedInBom).toBe(false);
  expect((await edit({includedInBom:true})).data.rows[0]).toMatchObject({includedInBom:true,partId:"part",quantity:null,disposition:"quantity_unknown"});
  expect(rows[0]).toMatchObject({quantity:"2",disposition:"matched"});
});
