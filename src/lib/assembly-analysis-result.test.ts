import { describe, expect, it } from "vitest";
import { validateAssemblyAnalysisResult, type AssemblyAnalysisResult } from "./assembly-analysis-result";
import type { AssemblyArchiveManifest } from "./assembly-archive";
import sharp from "sharp";
import { assemblyModelPreviewResponse, assemblyPreviewDescriptors, selectAssemblyPreviews, validateAssemblyModelPreviews } from "./assembly-model-previews";
import { assemblyFileRows, assemblyFileView } from "./assembly-file-tree";
import { buildBomTree, bomNeedsAttention } from "./assembly-bom-tree";

// assembly-analysis-result
const manifest={assemblyEntryKeys:["main"],entries:[{entryKey:"main"},{entryKey:"part"}]} as AssemblyArchiveManifest;
const result=()=>({version:1,status:"complete",parserVersion:"solidworks-document-manager.assembly.v2",mainEntryKey:"main",mainCandidates:["main"],
  configurationNames:["Standard","Service"],configurations:[{name:"Standard",references:{status:"passed",issues:[]},
    bom:{rows:[{entryKey:"part",parentKey:"main",occurrenceKey:"bolt-1",configuration:"Default",quantity:"1",unit:"EA",disposition:"pending"}]}}]});
describe("assembly CAD results",()=>{
  it("validates a v3 source tree independently from a promoted BOM",()=>{
    const value=result();
    const promoted={...value.configurations[0].bom.rows[0],occurrenceKey:"main/1/2"};
    Object.assign(value,{parserVersion:"solidworks-document-manager.assembly.v3"});
    Object.assign(value.configurations[0],{structure:{rows:[
      {...promoted,occurrenceKey:"main/1",parentKey:"main"},
      {...promoted,parentKey:"main/1"}],externalReferences:[]},bom:{rows:[promoted],issues:[]}});
    expect(validateAssemblyAnalysisResult(value,manifest,"main",["Standard"]).configurations[0].structure?.rows).toHaveLength(2);
    Object.assign(value.configurations[0],{structure:{rows:[{...promoted,parentKey:"unknown"}],externalReferences:[]}});
    expect(()=>validateAssemblyAnalysisResult(value,manifest,"main",["Standard"])).toThrow("ASSEMBLY_RESULT_INVALID");
  });
  it("accepts checked geometry even when material is awaiting matching",()=>{
    expect(validateAssemblyAnalysisResult(result(),manifest,"main",["Standard"]).status).toBe("complete");
  });
  it.each(["solidworks-document-manager.assembly.v1","unknown-parser","latest",""])("rejects unsupported parser %s",parserVersion=>{
    const value={...result(),parserVersion};expect(()=>validateAssemblyAnalysisResult(value,manifest,"main",[])).toThrow("ASSEMBLY_RESULT_INVALID");
  });
  it("keeps incomplete delivery configurations from passing",()=>{
    expect(()=>validateAssemblyAnalysisResult(result(),manifest,"main",["Standard","Service"])).toThrow("ASSEMBLY_RESULT_INVALID");
  });
  it("rejects a row bound to a different package",()=>{
    const value=result();value.configurations[0].bom.rows[0].entryKey="missing";
    expect(()=>validateAssemblyAnalysisResult(value,manifest,"main",[])).toThrow();
  });
  it.each(["C:\\private\\part.SLDPRT","/private/part.SLDPRT","\\\\server\\part.SLDPRT","part\nsecret"])("rejects unsafe native component label %s",componentName=>{
    const value=result();Object.assign(value.configurations[0].bom.rows[0],{componentName});expect(()=>validateAssemblyAnalysisResult(value,manifest,"main",[])).toThrow();
  });
  it("requires missing-reference diagnostics for a blocked configuration",()=>{
    const value=result();value.status="blocked";value.configurations[0].references.status="blocked";
    expect(()=>validateAssemblyAnalysisResult(value,manifest,"main",[])).toThrow();
  });
});

// assembly-model-previews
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

// assembly-file-tree
it("groups identical subassemblies while keeping child counts relative to one parent", () => {
  const base={configuration:"Default",quantity:"1",unit:"EA",disposition:"matched"};
  const rows=[
    {...base,occurrenceKey:"main/a",parentKey:"main",entryKey:"sub",reference:"Sub.SLDASM"},
    {...base,occurrenceKey:"main/b",parentKey:"main",entryKey:"sub",reference:"Sub.SLDASM"},
    ...["a","b"].flatMap(parent=>[1,2].map(index=>({...base,occurrenceKey:`main/${parent}/${index}`,
      parentKey:`main/${parent}`,entryKey:"bolt",reference:"Bolt.SLDPRT"}))),
  ];
  const view=assemblyFileView(assemblyFileRows({rows,externalReferences:[]},"main"),"main");
  expect(view.rows).toHaveLength(2);
  expect(view.rows.map(row=>row.instanceCount)).toEqual([2,2]);
  expect(view.rows[1].instanceKeys).toHaveLength(4);
  expect(view.rows[1].parentKey).toBe(view.rows[0].rowKey);
});

it("separates configurations, parents, and different subassembly contents", () => {
  const base={configuration:"Default",quantity:"1",unit:"EA",disposition:"matched"};
  const rows=[
    {...base,occurrenceKey:"main/a",parentKey:"main",entryKey:"sub",reference:"Sub.SLDASM"},
    {...base,occurrenceKey:"main/b",parentKey:"main",entryKey:"sub",reference:"Sub.SLDASM"},
    {...base,occurrenceKey:"main/a/1",parentKey:"main/a",entryKey:"bolt",reference:"Bolt.SLDPRT"},
    {...base,occurrenceKey:"main/b/1",parentKey:"main/b",entryKey:"bolt",reference:"Bolt.SLDPRT",configuration:"Other"},
  ];
  const view=assemblyFileView(assemblyFileRows({rows,externalReferences:[]},"main"),"main");
  expect(view.rows).toHaveLength(4);
  expect(view.rows.every(row=>row.instanceCount===1)).toBe(true);
});

it("keeps all actual instances while removing duplicate reference nodes", () => {
  const base={configuration:"Default",quantity:"1",unit:"EA",disposition:"matched"};
  const structure={rows:[
    {...base,occurrenceKey:"main/1",parentKey:"main",entryKey:"a30",reference:"A0030.SLDPRT"},
    {...base,occurrenceKey:"main/2",parentKey:"main",entryKey:"a33",reference:"A0033.SLDPRT"},
    {...base,occurrenceKey:"main/3",parentKey:"main",entryKey:"a33",reference:"A0033.SLDPRT"},
  ],externalReferences:[
    {parentKey:"main",entryKey:"a30",reference:"A0030.SLDPRT",configuration:"Default"},
    {parentKey:"main",entryKey:"a33",reference:"A0033.SLDPRT",configuration:"Default"},
    {parentKey:"main",entryKey:"a33",reference:"A0033.SLDPRT",configuration:"Default"},
  ]};
  const source=JSON.stringify(structure);
  const view=assemblyFileView(assemblyFileRows(structure,"main"),"main");
  expect(view.rows.map(row=>[row.reference,row.instanceCount])).toEqual([["A0030.SLDPRT",1],["A0033.SLDPRT",2]]);
  expect(view.rows[1].instanceKeys).toEqual(["main/2","main/3"]);
  expect(view.dependencies).toEqual([]);
  expect(JSON.stringify(structure)).toBe(source);
});

it("keeps extra and missing dependencies under the owning instance", () => {
  const row={occurrenceKey:"main/1",parentKey:"main",entryKey:"part",reference:"Part.SLDPRT",configuration:"Default",quantity:"1",unit:"EA",disposition:"matched"};
  const view=assemblyFileView(assemblyFileRows({rows:[row],externalReferences:[
    {parentKey:"part",entryKey:"base",reference:"Base.SLDPRT",configuration:"Default"},
    {parentKey:"part",entryKey:null,reference:"Missing.SLDPRT",configuration:"Default"},
    {parentKey:"part",entryKey:"base",reference:"Base.SLDPRT",configuration:"Default"},
  ]},"main"),"main");
  expect(view.rows).toHaveLength(1);
  expect(view.dependencies.map(row=>[row.ownerKey,row.reference,row.fileStatus])).toEqual([
    ["main/1","Base.SLDPRT","found"],["main/1","Missing.SLDPRT","missing"]
  ]);
  expect(view.dependencies.filter(bomNeedsAttention)).toHaveLength(1);
});

it("keeps different configurations and unresolved root dependencies available", () => {
  const row={occurrenceKey:"main/1",parentKey:"main",entryKey:"part",reference:"Part.SLDPRT",configuration:"Default",quantity:"1",unit:"EA",disposition:"matched"};
  const view=assemblyFileView(assemblyFileRows({rows:[row],externalReferences:[
    {parentKey:"main",entryKey:"part",reference:"Part.SLDPRT",configuration:"Alternate"},
    {parentKey:"main",entryKey:null,reference:"Other.SLDPRT",configuration:"Default"},
  ]},"main"),"main");
  expect(view.dependencies).toHaveLength(2);
  expect(view.dependencies.every(row=>row.ownerKey==="main")).toBe(true);
});

describe("CAD file containment",()=>{
  it("retains excluded and promoted assemblies and locates external geometry references",()=>{
    const base={configuration:"Default",quantity:"1",unit:"EA",disposition:"excluded"};
    const rows=assemblyFileRows({rows:[
      {...base,occurrenceKey:"main/1",parentKey:"main",entryKey:"gearbox",reference:"Gearbox.SLDASM",childDisplay:"promote"},
      {...base,occurrenceKey:"main/1/2",parentKey:"main/1",entryKey:"bolt",reference:"Bolt.SLDPRT"},
      {...base,occurrenceKey:"main/3",parentKey:"main",entryKey:null,reference:"Jig.SLDPRT"},
      {...base,occurrenceKey:"main/4",parentKey:"main",entryKey:null,reference:"Suppressed.SLDPRT",suppressed:true},
    ],externalReferences:[{parentKey:"gearbox",entryKey:null,reference:"Base.SLDPRT",configuration:"Default"}]},"main");
    const tree=buildBomTree(rows,"main");
    expect(tree.children.get("main/1")?.map(row=>row.reference)).toEqual(["Bolt.SLDPRT","Base.SLDPRT"]);
    expect(rows.filter(bomNeedsAttention).map(row=>row.reference)).toEqual(["Jig.SLDPRT","Base.SLDPRT"]);
    expect(tree.unresolved).toHaveLength(0);
  });
});
