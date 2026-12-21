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
import {applyReferenceMaterials} from "./assembly-reference-material";
beforeEach(()=>{state.allowed=true;state.revoked=false;});
describe("assembly filename matching",()=>{
 const candidate={id:"part",part_number:"A0033-P01",drawing_number:null,root_code:"A0033",record_status:"Draft"};
 const pkg={id:"pkg",company_id:"company",archive_sha256:"a".repeat(64),main_entry_key:"main",manifest_json:JSON.stringify({entries:[{entryKey:"part-file",relativePath:"Parts/A0033.SLDPRT"}]})} as AssemblyPackageRow;
 const row={occurrenceKey:"one",parentKey:"main",entryKey:"part-file",reference:"ignored.SLDPRT",configuration:"Default",quantity:"1",unit:"EA",disposition:"material"};
 const raw=(rows:unknown[])=>({mainEntryKey:"main",configurations:[{name:"Default",bom:{rows}}]}) as AssemblyAnalysisResult;
 function client(candidates:unknown[]=[candidate]){return {query:vi.fn(async()=>candidates)} as unknown as AsyncDatabaseClient;}
 const hash="b".repeat(64);
 const entry={entryKey:row.entryKey,relativePath:"Parts/A0033.SLDPRT",sha256:hash};
 const proof={entryKey:entry.entryKey,relativePath:entry.relativePath,configuration:"Default",sourcePackageId:"prior-pkg",
   sourceKind:"part_attachment",bindingId:"part:asset",drawingId:candidate.id,drawingNumber:candidate.part_number,
   revisionId:"asset",assetId:"asset",contentHash:hash};
 const imported=(change={})=>({...pkg,manifest_json:JSON.stringify({sha256:pkg.archive_sha256,entries:[entry],referenceImports:[{...proof,...change}]})});
 function materials(parts:unknown[]=[candidate]){
   return {query:vi.fn(async(sql:string)=>sql.includes("jsonb_to_recordset")?
     parts.map(part=>({...part as object,idx:0,drawing_numbers:["A0033-M01"]})):[candidate])} as unknown as AsyncDatabaseClient;
 }
 it("matches confirmed attachments before aggregation, refreshes legacy suggestions once and preserves manual edits",async()=>{
   const db=materials();
   const input=raw([row,{...row,occurrenceKey:"another"}]);
   const projected=await projectAssemblyAnalysisResult(db,imported(),input);
   const expected={partId:candidate.id,partNumber:candidate.part_number,quantity:"2",unit:"EA",includedInBom:true,
     disposition:"matched",sourceEvidence:{matchBasis:"confirmed_reference",sourceKind:"part_attachment"}};
   expect(projected.configurations[0].bom.rows).toHaveLength(1);
   expect(projected.configurations[0].bom.rows[0]).toMatchObject(expected);
   const legacy=await projectAssemblyAnalysisResult(db,pkg,input);
   const resolved=await applyReferenceMaterials(db,imported(),legacy,"Default");
   expect(await applyReferenceMaterials(db,imported(),resolved,"Default")).toEqual(resolved);
   expect(legacy.configurations[0].bom.rows[0].partId).toBeNull();
   expect(assemblyBomProjection(resolved,{},"Default",null,true)?.rows[0]).toMatchObject(expected);
   const key=resolved.configurations[0].bom.rows[0].rowKey;
   expect(assemblyBomProjection(resolved,{Default:{[key]:{quantity:"5",partId:"manual",partNumber:"EDIT"}}},"Default",null,true)?.rows[0])
     .toMatchObject({quantity:"5",partId:"manual",partNumber:"EDIT"});
   expect(assemblyBomProjection(resolved,{Default:{[key]:{includedInBom:false}}},"Default",null,true)?.rows[0])
     .toMatchObject({includedInBom:false,disposition:"excluded"});
 });
 it("requires the exact package, configuration, entry hash, source and a unique manufacturing link",async()=>{
   const legacy=await projectAssemblyAnalysisResult(client(),pkg,raw([row]));
   const linked=imported({sourceKind:undefined,bindingId:"file"});
   const refreshed=await applyReferenceMaterials(materials(),linked,legacy);
   expect(refreshed.configurations[0].bom.rows[0]).toMatchObject({partId:"part",sourceEvidence:{sourceKind:"drawing"}});
   for(const stale of [imported({contentHash:"c".repeat(64)}),imported({relativePath:"Other.SLDPRT"}),
      {...linked,id:"different"},{...linked,archive_sha256:"c".repeat(64)},imported({configuration:"alternate"})]){
     expect((await applyReferenceMaterials(materials(),stale,refreshed)).configurations[0].bom.rows[0].partId).toBeNull();
   }
   for(const variants of [[],[candidate,{...candidate,id:"variant"}]]) {
     expect((await applyReferenceMaterials(materials(variants),linked,refreshed)).configurations[0].bom.rows[0])
       .toMatchObject({partId:null,disposition:"conflict"});
   }
 });
 it("respects CAD part conflicts, excluded instances and denied part access for imports",async()=>{
   for(const change of [{cadPartNumber:"DIFFERENT"},{drawingNumber:"A0999-M01"},{disposition:"excluded"},{virtual:true}]) {
     const result=await projectAssemblyAnalysisResult(materials(),imported(),raw([{...row,...change}]));
     expect(result.configurations[0].bom.rows[0].partId).toBeNull();
   }
   for(const change of [{excludeFromBom:null},{disposition:"needs_purpose"},{cadIncludedInBom:null}]){
     const result=await projectAssemblyAnalysisResult(materials(),imported(),raw([{...row,...change}]));
     expect(assemblyBomProjection(result,{},"Default",null,true)?.rows[0]).toMatchObject({
       includedInBom:null,disposition:"needs_purpose",partId:candidate.id
     });
   }
   state.allowed=false;
   const db=materials();
   await projectAssemblyAnalysisResult(db,imported(),raw([row]));
   expect(db.query).not.toHaveBeenCalled();
 });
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
