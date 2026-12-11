import {beforeEach,describe,it,expect,vi} from "vitest";
import type {AsyncDatabaseClient} from "./db-async-provider";
import type {AssemblyPackageRow} from "./drawing-assembly-package";
import type {AssemblyAnalysisResult} from "./assembly-analysis-result";
const state=vi.hoisted(()=>({allowed:true, revoked:false}));
vi.mock("@/lib/principal-job-authority",async original=>{
 const authority=await original<typeof import("./principal-job-authority")>();
 return {...authority,parsePrincipalJobInitiator:()=>({principalId:"actor",companyId:"company"}),
  requirePrincipalJobPermissions:async(_client:unknown,_initiator:unknown,operations:unknown)=>{
   expect(operations).toEqual([{permissionKind:"action",permissionCode:"pdm.part.view"}]);
   if(state.revoked)throw new authority.PrincipalJobAuthorityError("PRINCIPAL_JOB_INITIATOR_REVOKED",403);
   if(!state.allowed)throw new authority.PrincipalJobAuthorityError("PRINCIPAL_JOB_RESOURCE_VIEW_DENIED",403);
  }};
});
import {projectAssemblyAnalysisResult,assemblyBomProjection} from "./drawing-assembly-bom";
beforeEach(()=>{state.allowed=true;state.revoked=false;});
describe("assembly filename matching",()=>{
 const candidate={id:"part",part_number:"A0033-P01",drawing_number:null,root_code:"A0033",record_status:"Draft"};
 const pkg={id:"pkg",company_id:"company",archive_sha256:"a".repeat(64),main_entry_key:"main",manifest_json:JSON.stringify({entries:[{entryKey:"part-file",relativePath:"Parts/A0033.SLDPRT"}]})} as AssemblyPackageRow;
 const row={occurrenceKey:"one",parentKey:"main",entryKey:"part-file",reference:"ignored.SLDPRT",configuration:"Default",quantity:"1",unit:"EA",disposition:"material"};
 const raw=(rows:unknown[])=>({mainEntryKey:"main",configurations:[{name:"Default",bom:{rows}}]}) as AssemblyAnalysisResult;
 function client(candidates:unknown[]=[candidate]){return {query:vi.fn(async()=>candidates)} as unknown as AsyncDatabaseClient;}
 it("suggests a unique root and sums identical instances without accepting the material",async()=>{
  const db=client();const result=await projectAssemblyAnalysisResult(db,pkg,raw([row,{...row,occurrenceKey:"two"}]));
  expect(result.configurations[0].bom.rows).toHaveLength(1);
  expect(result.configurations[0].bom.rows[0]).toMatchObject({partNumber:null,suggestedPartNumber:"A0033-P01",quantity:"2",disposition:"suggested",sourceEvidence:{matchBasis:"exact_manifest_filename",matchedFilename:"A0033"}});
  expect(db.query).toHaveBeenCalledWith(expect.stringContaining("p.company_id=:companyId"),expect.objectContaining({companyId:"company",n0:"A0033"}));
  const previous=await projectAssemblyAnalysisResult(client(),pkg,raw([
    {...row,cadPartNumber:candidate.part_number},{...row,occurrenceKey:"two",cadPartNumber:candidate.part_number}]));
  const oldKey=previous.configurations[0].bom.rows[0].rowKey;
  expect(result.configurations[0].bom.rows[0].rowKey).toBe(oldKey);
  expect(assemblyBomProjection(result,{Default:{[oldKey]:{quantity:"3",disposition:"matched"}}},"Default",null,true)?.rows[0]).toMatchObject({quantity:"3",partId:null,disposition:"suggested"});
 });
 it("keeps multiple material variants ambiguous and unknown roots unresolved",async()=>{
  const result=await projectAssemblyAnalysisResult(client([candidate,{...candidate,id:"second",part_number:"A0033-P02"}]),pkg,raw([row]));
  expect(result.configurations[0].bom.rows[0]).toMatchObject({partId:null,disposition:"conflict"});
  expect((await projectAssemblyAnalysisResult(client([]),pkg,raw([row]))).configurations[0].bom.rows[0].disposition).toBe("needs_purpose");
 });
 it("does not guess from reference text, override explicit CAD identity, or match virtual parts",async()=>{
  for(const change of [{entryKey:"not-in-manifest"},{cadPartNumber:"TBD"},{virtual:true}]){
   const db=client([]);await projectAssemblyAnalysisResult(db,pkg,raw([{...row,...change}]));
   expect(vi.mocked(db.query).mock.calls.some(([sql])=>sql.includes("part_roots"))).toBe(false);
  }
 });
 it("does not query PDM materials without current read permission",async()=>{
  state.allowed=false;const db=client();const result=await projectAssemblyAnalysisResult(db,pkg,raw([row]));
  expect(db.query).not.toHaveBeenCalled();expect(result.configurations[0].bom.rows[0].partId).toBeNull();expect(result.configurations[0].bom.rows[0].partRecordStatus).toBeNull();
 });
 it("stops projection when the original login has ended",async()=>{
  state.revoked=true;const db=client();
  await expect(projectAssemblyAnalysisResult(db,pkg,raw([row]))).rejects.toMatchObject({code:"PRINCIPAL_JOB_INITIATOR_REVOKED"});
  expect(db.query).not.toHaveBeenCalled();
 });
});
