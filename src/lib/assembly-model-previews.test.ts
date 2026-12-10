import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { assemblyModelPreviewResponse, assemblyPreviewDescriptors, selectAssemblyPreviews, validateAssemblyModelPreviews } from "./assembly-model-previews";
import type { AssemblyAnalysisResult } from "./assembly-analysis-result";
import type { AssemblyArchiveManifest } from "./assembly-archive";

describe("source and configuration bound assembly images",()=>{
  const manifest={entries:[{entryKey:"main",sha256:"a"},{entryKey:"part",sha256:"b"}]} as AssemblyArchiveManifest;
  const result=():AssemblyAnalysisResult=>({version:1,parserVersion:"solidworks-document-manager.assembly.v3",status:"complete",mainEntryKey:"main",mainCandidates:["main"],configurationNames:["Default"],
    configurations:[{name:"Default",references:{status:"passed",issues:[]},bom:{rows:[]},structure:{rows:[{occurrenceKey:"main/1",parentKey:"main",entryKey:"part",configuration:"Bent",quantity:"1",unit:"EA",disposition:"needs_number"}],externalReferences:[]}}]});
  async function fixture() {
    const png=(await sharp({create:{width:32,height:24,channels:3,background:"red"}}).png().toBuffer()).toString("base64");
    return {...result(),previews:[{entryKey:"part",configuration:"Bent",sourceSha256:"b",png}]};
  }
  it("serves a genuine PNG and keeps image bytes out of metadata",async()=>{
    const value=await fixture();validateAssemblyModelPreviews(value,manifest);
    expect(assemblyPreviewDescriptors(value)).toEqual([{entryKey:"part",configuration:"Bent",sourceSha256:"b"}]);
    const response=await assemblyModelPreviewResponse(value.previews[0]);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width).toBe(32);
    expect((await assemblyModelPreviewResponse(undefined)).status).toBe(404);
  });
  it.each(["source","configuration","entry","duplicate","size","format"])("rejects %s mismatch",async reason=>{
    const value=await fixture(),image=value.previews[0];
    if(reason==="source")image.sourceSha256="newer-revision";
    if(reason==="configuration")image.configuration="Flat";
    if(reason==="entry")image.entryKey="other-package";
    if(reason==="duplicate")value.previews.push({...image});
    if(reason==="size")image.png="A".repeat(349532);
    if(reason==="format")image.png=Buffer.from("<svg onload='alert(1)'/>").toString("base64");
    expect(()=>validateAssemblyModelPreviews(value,manifest)).toThrow("ASSEMBLY_PREVIEW_INVALID");
  });
  it("retains only selected configurations and one image per source/configuration",async()=>{
    const value=await fixture();
    expect(selectAssemblyPreviews(value,[...value.previews,...value.previews,{...value.previews[0],configuration:"Flat"}])).toEqual(value.previews);
    expect(()=>validateAssemblyModelPreviews(result(),manifest)).not.toThrow();
  });
});
