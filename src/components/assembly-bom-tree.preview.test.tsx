// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AssemblyBomTree } from "./assembly-bom-tree";
vi.mock("./assembly-model-preview",()=>({AssemblyModelPreview:({href,name}:{href:string;name:string})=><span data-testid="preview" data-href={href}>{name} 預覽</span>}));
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
