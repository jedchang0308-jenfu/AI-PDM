// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IndependentBomAssemblyEntry } from "@/components/independent-bom-assembly-entry";

vi.mock("@/components/independent-bom-workspace", () => ({
  IndependentBomWorkspace: ({bomId, selector, onBack, onChooseAnother}: {
    bomId:string; selector:{kind:string;id:string}; onBack:()=>void; onChooseAnother:()=>void;
  }) => <article>{bomId} {selector.kind} {selector.id}<button onClick={onBack}>返回組立圖</button><button onClick={onChooseAnother}>選擇其他 BOM</button></article>
}));
const selection = {packageId:"pkg",configuration:"彎折"};
const part = {partId:"母件",number:"A0054-P01",name:"從動軸組",status:"Released"};
const revision = {selector:{kind:"revision",id:"issued-3"},label:"3",status:"formal",readonly:true};
const entry = {selection, configurations:["預設","彎折"], mothers:[{part,bom:{bomId:"bom",rows:[revision],reviews:[]}}],
  rights:{create:true}, sourceReady:true};
let root:Root, container:HTMLDivElement;
const back = vi.fn(), config = vi.fn();
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("React",React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  container=document.createElement("div"); document.body.append(container); root=createRoot(container);
});
afterEach(async () => {await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals();});
const render = () => act(async () => root.render(<IndependentBomAssemblyEntry {...selection} configurations={entry.configurations}
  onConfigurationChange={config} onBack={back}/>));
function click(label:string) {
  return act(async () => [...container.querySelectorAll("button")].find(button=>button.textContent===label)!.click());
}
it("retains explicit creation for users who can create but cannot edit lines",async()=>{
  const fetcher=vi.fn(async (_url:string,init?:RequestInit)=>Response.json({data:init?.method==="POST"?
    {bomId:"new",workId:"w"}:{...entry,mothers:[{part,bom:null}],suggestedMotherId:part.partId,motherBasis:"unique_manufacturing"}}));
  vi.stubGlobal("fetch",fetcher);await render();
  expect(container.textContent).toContain("依唯一製造關聯帶入母件");
  expect(container.querySelector('input[type="radio"]')).toBeNull();
  expect(fetcher.mock.calls.every(([,init])=>!init?.method)).toBe(true);
  await click("建立用料 BOM");
  expect(JSON.parse(String(fetcher.mock.calls.find(([,init])=>init?.method==="POST")![1]!.body))).toEqual({motherPartId:part.partId,source:selection});
});
it("does not preselect the only historical mother without current manufacturing evidence",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:{...entry,mothers:[{part,bom:null}],suggestedMotherId:null}})));
  await render();
  expect(container.querySelector<HTMLInputElement>('input[type="radio"]')?.checked).toBe(false);
  expect([...container.querySelectorAll("button")].find(b=>b.textContent==="建立用料 BOM")?.disabled).toBe(true);
});
it("reopens only the identified work for this mother and source, with version choices still accessible",async()=>{
  const work={selector:{kind:"work",id:"matched"},label:"0.1",status:"editing",readonly:false};
  const fetcher=vi.fn(async(_url:string,_init?:RequestInit)=>Response.json({data:{...entry,suggestedWorkId:work.selector.id,suggestedMotherId:part.partId,
    mothers:[{part,bom:{bomId:"bom",rows:[revision,work],reviews:[]}}]}}));
  vi.stubGlobal("fetch",fetcher);
  await render();
  expect(container.textContent).toContain("bom work matched");
  await click("選擇其他 BOM");
  expect(container.textContent).toContain("查看已發布 BOM");
  expect(fetcher.mock.calls.every(([,init])=>!init?.method)).toBe(true);
});
it("opens the exact issued revision without creating a draft and can return to its source",async()=>{
  const draft = {selector:{kind:"work",id:"next"},label:"3.1",status:"editing",readonly:false};
  const updated = {...entry,mothers:[{part,bom:{bomId:"bom",rows:[revision,draft],reviews:[]}}]};
  const fetcher=vi.fn(async (_url:string, _init?:RequestInit)=>Response.json({data:updated}))
    .mockResolvedValueOnce(Response.json({data:entry})); vi.stubGlobal("fetch",fetcher); await render();
  expect(container.textContent).not.toContain("bom revision issued-3");
  await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent?.startsWith("查看已發布 BOM"))!.click());
  expect(container.textContent).toContain("bom revision issued-3");
  await click("選擇其他 BOM"); expect(container.textContent).toContain("A0054-P01");
  expect(container.querySelector("select")?.value).toBe("彎折");
  await click("返回圖檔結構"); expect(back).toHaveBeenCalledOnce(); expect(config).not.toHaveBeenCalled();
  expect(container.textContent).toContain("開啟 BOM 草稿 · 3.1");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.every(([,init]) => (init?.method ?? "GET") === "GET")).toBe(true);
});
it("creates only after an explicit mother selection, using exactly the current configuration",async()=>{
  const other={...part,partId:"second",number:"A0054-P02"};
  const fetcher=vi.fn(async (_url:string, init?:RequestInit) => Response.json({data:init?.method==="POST"?
    {bomId:"new",workId:"work-01"}:{...entry,mothers:[{part,bom:null},{part:other,bom:null}]}}));
  vi.stubGlobal("fetch",fetcher); await render();
  const create=[...container.querySelectorAll("button")].find(button=>button.textContent==="建立用料 BOM")!;
  expect(create.disabled).toBe(true);
  await act(async()=>container.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click());
  expect(create.disabled).toBe(false);
  await act(async()=>create.click());
  const writes=fetcher.mock.calls.filter(([,init])=>init?.method==="POST");
  expect(writes).toHaveLength(1); expect(JSON.parse(String(writes[0][1]?.body))).toEqual({motherPartId:"second",source:selection});
  expect(container.textContent).toContain("new work work-01");
});
