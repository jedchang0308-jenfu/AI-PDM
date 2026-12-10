import {describe,it,expect} from "vitest";
import {assemblyFileRows,assemblyFileView} from "./assembly-file-tree";
import {buildBomTree,bomNeedsAttention} from "./assembly-bom-tree";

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
