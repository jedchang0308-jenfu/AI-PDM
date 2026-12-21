// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AssemblyBomTree } from "./assembly-bom-tree";
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
vi.mock("./assembly-model-preview",()=>({AssemblyModelPreview:({href,name}:{href:string;name:string})=><span data-testid="preview" data-href={href}>{name} 預覽</span>}));
it("counts six missing nodes once and cycles to distinct references not represented by the tree",async()=>{
  const host=document.createElement("div"),root=createRoot(host);document.body.append(host);
  const select=vi.fn();
  const parent={rowKey:"occ1",instanceKeys:["occ1","occ2"],entryKey:"sub",parentKey:"main",configuration:"Default",reference:"Sub.SLDASM",quantity:null,unit:null,disposition:"matched"};
  const missing=Array.from({length:6},(_,i)=>({rowKey:"m"+i,parentKey:"occ1",configuration:"Default",reference:"Parts\\P"+i+".SLDPRT",quantity:null,unit:null,disposition:"missing",fileStatus:"missing" as const}));
  const issues=missing.map((_,i)=>({parentKey:"sub",reference:"parts/p"+i+".sldprt",code:"assembly_reference_missing"}));
  const extra={...issues[0],reference:"base.SLDPRT"};
  const render=(selected:string|null,additional:typeof issues)=>act(async()=>root.render(<AssemblyBomTree kind="files" mainEntryKey="main" selected={selected}
    rows={[parent,...missing]} issues={[...issues,...additional]} onSelect={select} onToggleSelect={vi.fn()}/>));
  try {
    await render(null,[]);
    expect(host.querySelector('[aria-label="參照待處理"]')).toBeNull();
    const next=[...host.querySelectorAll("button")].find(button=>button.textContent==="待處理 6")!;
    await act(async()=>next.click());
    expect(select).toHaveBeenLastCalledWith("m0");
    const extraIssues=[extra,{...extra,parentKey:"occ2"},{...extra,parentKey:"main"}];
    await render("m5",extraIssues);
    expect(host.querySelectorAll("[data-pending]")).toHaveLength(2);
    expect(next.textContent).toBe("待處理 8");
    await act(async()=>next.click());
    expect(select).toHaveBeenLastCalledWith("occ1");
    expect(document.activeElement).toBe(host.querySelector("[data-pending]"));
    await render("occ1",extraIssues);
    await act(async()=>next.click());
    expect(select).toHaveBeenLastCalledWith("main");
  } finally {await act(async()=>root.unmount());host.remove();}
});
it("shows exact source previews without mistaking an embedded component for its owner",async()=>{
  const host=document.createElement("div"),root=createRoot(host);document.body.append(host);
  try {await act(async()=>root.render(<AssemblyBomTree kind="files" mainEntryKey="main" mainLabel="Main.SLDASM" configuration="Default" selected={null}
    onSelect={vi.fn()} onToggleSelect={vi.fn()} previewHref={(entry,config)=>`/${entry}/${config}`}
    rows={[
      {rowKey:"part",parentKey:"main",entryKey:"part",configuration:"Bent",reference:"Part.SLDPRT",quantity:null,unit:null,disposition:"matched",fileStatus:"found"},
      {rowKey:"virtual",parentKey:"main",entryKey:"main",configuration:"Default",reference:"Virtual",quantity:null,unit:null,disposition:"matched",fileStatus:"embedded",virtual:true},
    ]}/>));
  expect(host.querySelectorAll('[data-testid="preview"]')).toHaveLength(2);
  expect(host.querySelector('[data-bom-root] [data-file-type="sldasm"]')).not.toBeNull();
  expect(host.querySelector('[aria-label="開啟明細 Part.SLDPRT"] [data-file-type="sldprt"]')).not.toBeNull();
  expect(host.querySelector('[aria-label="開啟明細 Part.SLDPRT"]')?.firstElementChild?.getAttribute("data-testid")).toBe("preview");
  expect(host.querySelector('[aria-label="開啟明細 Part.SLDPRT"] [data-testid="preview"]')?.getAttribute("data-href")).toBe("/part/Bent");
  expect(host.querySelector('[aria-label="開啟明細 Virtual"] [data-testid="preview"]')).toBeNull();
  } finally {await act(async()=>root.unmount());host.remove();}
});
