// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from "vitest";
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {AssemblyBomDraft} from "./drawing-assembly-bom-draft";
const request=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/assembly-package-upload-client",()=>({assemblyRequest:request,AssemblyHttpError:class extends Error {status=409;}}));
let root:Root|undefined,container:HTMLDivElement;

it("shows root dependencies in details and preserves missing-file attention", async () => {
  const row={parentKey:"main",entryKey:"part",occurrenceKey:"main/1",reference:"Part.SLDPRT",configuration:"Default",quantity:"1",unit:"EA",disposition:"matched"};
  request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,rows:[],
    structure:{rows:[row],externalReferences:[
      {parentKey:"main",entryKey:"part",reference:"Part.SLDPRT",configuration:"Default"},
      {parentKey:"main",entryKey:null,reference:"Base.SLDPRT",configuration:"Default"}]},
    references:{status:"blocked",issues:[]}}});
  await mount(false,true,"files");
  expect(container.querySelectorAll("[data-bom-key]")).toHaveLength(1);
  const main=container.querySelector<HTMLElement>("[data-bom-root]")!;
  expect(main.querySelector('[aria-label="缺少外部參照"]')).not.toBeNull();
  await act(async () => main.click());
  const detail=container.querySelector('aside[aria-label="圖檔明細"]')!;
  expect(detail.querySelector("summary")?.textContent).toBe("缺少外部參照（1）");
  expect(detail.textContent).toContain("Base.SLDPRT");
  expect(detail.textContent).toContain("缺檔");
  const next=[...container.querySelectorAll("button")].find(button=>button.textContent==="待處理 1")!;
  await act(async () => next.click());
  expect(container.querySelector('aside[aria-label="圖檔明細"] strong')?.textContent).toBe("Base");
  expect(container.querySelector('aside[aria-label="圖檔明細"]')?.textContent).toContain("缺檔 · Base.SLDPRT");
});

it("checks the pinned PDM revision only when the source is opened",async()=>{
  const source={entryKey:"part",drawingId:"drawing",drawingNumber:"A0033-M01",revisionId:"old",revision:"0.1",contentHash:"abc",relativePath:"Part.SLDPRT"};
  request.mockResolvedValueOnce({data:{configuration:"Default",selectionVersion:1,draftVersion:1,rows:[],referenceImports:[source],
    structure:{rows:[{parentKey:"main",entryKey:"part",occurrenceKey:"main/1",reference:"Part.SLDPRT",configuration:"Default"}],externalReferences:[]}}})
    .mockResolvedValueOnce({data:{rowKey:"cw_source",drawingId:"drawing",revisionId:"old",revision:{revision:"0.1"},files:[{contentHash:"abc",fileName:"Part.SLDPRT"}]}});
  await mount(false,true,"files");
  await act(async()=>container.querySelector<HTMLButtonElement>("button[data-select]")!.click());
  const details=container.querySelector<HTMLDetailsElement>("aside details")!;
  expect(details.querySelector("summary")?.textContent).toBe("引用 PDM 檔案");
  expect(request).toHaveBeenCalledTimes(1);
  await act(async()=>{details.open=true;details.dispatchEvent(new Event("toggle"));});
  expect(request).toHaveBeenLastCalledWith("/api/numbering/drawings/drawing/history/old",expect.anything());
  expect(details.textContent).toContain("A0033-M01 · 0.1");
  expect(details.querySelector("a")?.getAttribute("href")).toBe("/numbering/drawings?detail=cw_source&historyRevision=old");
  expect(details.textContent).toContain("內容一致");
});

it("adopts a unique mother suggestion from the root",async () => {
  const draft={configuration:"Default",selectionVersion:1,draftVersion:1,rows:[],motherCandidates:[{partId:"mother",partNumber:"A0054-P01"}]};
  request.mockImplementation(async (_url,options) => ({data:options?.method==="PATCH"
    ? {...draft,draftVersion:2,parentPart:{partId:"mother",partNumber:"A0054-P01"}}:draft}));
  await mount(true,true);
  const node=container.querySelector("[data-bom-root]")!;
  expect(node.textContent).toContain("建議母件 A0054-P01");
  expect(node.querySelector("input")).toBeNull();
  await act(async () => [...node.querySelectorAll("button")].find(button=>button.textContent==="採用")!.click());
  expect(request).toHaveBeenCalledWith("/bom",expect.objectContaining({method:"PATCH",
    body:expect.stringContaining('"action":"adopt_mother_suggestion"')}));
  expect(node.textContent).not.toContain("建議母件");
  expect(node.textContent).toContain("A0054-P01");
});
it("keeps suggested component adoption explicit and bound to the current draft",async()=>{
  const row={rowKey:"r",parentKey:null,configuration:"Default",reference:"Gear.SLDPRT",quantity:"2",unit:"EA",disposition:"suggested",
    suggestedPartId:"gear-part",suggestedPartNumber:"A0033-P01"};
  const draft={configuration:"Default",selectionVersion:4,draftVersion:7,rows:[row]};
  request.mockImplementation(async(_url,options)=>({data:options?.method==="PATCH"
    ? {...draft,draftVersion:8,rows:[{...row,partNumber:"A0033-P01",disposition:"matched"}]}:draft}));
  await mount(true,true);
  expect(request.mock.calls.filter(([,options])=>options?.method==="PATCH")).toHaveLength(0);
  const adopt=[...container.querySelectorAll("button")].find(button=>button.textContent==="確認採用")!;
  await act(async()=>adopt.click());
  const patch=request.mock.calls.find(([,options])=>options?.method==="PATCH")![1];
  expect(JSON.parse(patch.body)).toMatchObject({configuration:"Default",rowKey:"r",selectionVersion:4,draftVersion:7,
    partId:"gear-part",disposition:"matched"});
  expect(container.querySelector('aside[aria-label="BOM 組件明細"] strong')?.textContent).toBe("A0033-P01");
});
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
vi.stubGlobal("React",React);
async function mount(editable:boolean,graph=false,initialView:"files"|"bom"="bom") {
  container=document.createElement("div");document.body.append(container);root=createRoot(container);
  await act(async()=>root!.render(<AssemblyBomDraft url="/bom" configurations={["Default"]} editable={editable} graph={graph} mainEntryKey="main" initialView={initialView} initialSelected={graph && initialView==="bom"?"r":undefined}/>));
}
afterEach(async()=>{await act(async()=>root?.unmount());container?.remove();root=undefined;request.mockReset();});
it("identifies missing BOM fields beside their controls without writing",async()=>{
  request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,rows:[{
    rowKey:"r",parentKey:null,configuration:"Default",reference:"Part.SLDPRT",quantity:null,unit:null,
    disposition:"needs_purpose",includedInBom:null}]}});
  await mount(true,true);
  const detail=container.querySelector('aside[aria-label="BOM 組件明細"]')!;
  const search=detail.querySelector<HTMLInputElement>('input[aria-label="查找料號"]')!;
  expect(document.getElementById(search.getAttribute("aria-describedby")!)?.textContent).toBe("尚未指定料號");
  expect(detail.querySelector("legend")?.textContent).toContain("待確認");
  for(const name of ["用量","單位"]){
    const input=detail.querySelector(`input[aria-label="${name}"]`)!;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.closest("label")?.textContent).toContain("待填寫");
  }
  expect(request.mock.calls.filter(([,options])=>options?.method==="PATCH")).toHaveLength(0);
});
it.each(["matched","excluded","no-part-access"])("does not flag a missing part for %s",async state=>{
  request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,partAccess:state!=="no-part-access",rows:[{
    rowKey:"r",parentKey:null,configuration:"Default",quantity:"1",unit:"EA",disposition:state==="excluded"?"excluded":"matched",
    includedInBom:state!=="excluded",partNumber:state==="matched"?"P001":undefined}]}});
  await mount(true,true);
  expect(container.textContent).not.toContain("尚未指定料號");
  expect(container.textContent).not.toContain("待填寫");
});
describe("draft Part use is advisory",()=>{
  it.each([false,true])("hides excluded BOM rows, retains unknown rows and restores excluded rows without writing (graph=%s)",async graph=>{
    const rows=[{rowKey:"r",entryKey:"excluded",reference:"Excluded.SLDPRT",disposition:"excluded",includedInBom:false},
      {rowKey:"kept",entryKey:"kept",reference:"Kept.SLDPRT",disposition:"matched",includedInBom:true},
      {rowKey:"unknown",entryKey:"unknown",reference:"Unknown.SLDPRT",disposition:"needs_purpose",includedInBom:null}]
      .map(row=>({...row,parentKey:"main",occurrenceKey:`main/${row.rowKey}`,configuration:"Default",quantity:"1",unit:"EA"}));
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,rows,
      structure:{rows,externalReferences:[]}}});
    await mount(false,graph,graph?"files":"bom");
    if(graph) await act(async()=>[...container.querySelectorAll("button")].find(button=>button.textContent==="查看用料 BOM →")!.click());
    const content=()=>container.querySelector(graph?'[data-bom-root]':'ul')?.parentElement?.textContent??"";
    expect(content()).not.toContain("Excluded.SLDPRT");
    expect(content()).toContain("Unknown.SLDPRT");
    const toggle=container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(toggle.checked).toBe(false);
    await act(async()=>toggle.click());
    expect(content()).toContain("Excluded.SLDPRT");
    await act(async()=>toggle.click());
    expect(content()).not.toContain("Excluded.SLDPRT");
    if(graph){
      await act(async()=>[...container.querySelectorAll('button')].find(button=>button.textContent==='← 返回圖檔結構')!.click());
      expect(container.querySelector('input[type="checkbox"]')).toBeNull();
      expect(container.textContent).toContain("Excluded");
      expect(container.textContent).toContain("Unknown");
    }
    expect(request.mock.calls.filter(([,options])=>options?.method==="PATCH")).toHaveLength(0);
  });
  it("keeps a BOM diagnostic visible while file references are complete",async()=>{
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,
      references:{status:"passed",issues:[]},issues:[{parentKey:"main",reference:"Part.SLDPRT",code:"assembly_bom_behavior_unknown"}],
      rows:[{rowKey:"r",parentKey:"main",configuration:"Default",partNumber:"A0001-P01",quantity:"1",unit:"EA",disposition:"matched"}]}});
    await mount(false,true);
    expect(container.textContent).not.toContain("圖檔結構");
    expect(container.textContent).not.toContain("3D 必要參照");
    const pending=[...container.querySelectorAll("button")].find(button=>button.textContent==="待處理 1")!;
    expect(pending.disabled).toBe(false);
    await act(async()=>pending.click());
    expect(document.activeElement?.hasAttribute("data-bom-root")).toBe(true);
  });
  it("switches to a read-only CAD tree and keeps edits in the BOM view",async()=>{
    const raw={parentKey:"main",entryKey:"part",occurrenceKey:"main/1",reference:"Part.SLDPRT",configuration:"Default",quantity:"2",unit:"EA",disposition:"material"};
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,
      references:{status:"passed",issues:[]},structure:{rows:[raw],externalReferences:[]},
      rows:[{...raw,rowKey:"r",quantity:"3",partNumber:"A0001-P01",disposition:"matched"}]}});
    await mount(true,true);
    expect(container.querySelector('aside[aria-label="BOM 組件明細"] input')).not.toBeNull();
    await act(async()=>[...container.querySelectorAll("button")].find(button=>button.textContent==="查看來源")!.click());
    const detail=container.querySelector('aside[aria-label="CAD 來源"]')!;
    expect(detail.textContent).toContain("Part.SLDPRT");
    expect(detail.querySelector("input,select")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("warns beside an unpublished material and still saves the chosen BOM purpose",async()=>{
    const draft={configuration:"Default",draftVersion:1,rows:[{rowKey:"r",configuration:"Default",partNumber:"A0054-P01",partRecordStatus:"Draft",quantity:"1",unit:"EA",disposition:"matched"}]};
    request.mockImplementation(async(_url,options)=>({data:options?.method==="PATCH"?{...draft,draftVersion:2,rows:[{...draft.rows[0],disposition:"excluded"}]}:draft}));
    await mount(true);
    expect(container.textContent).toContain("料號尚未正式發布");
    const exclude=[...container.querySelectorAll<HTMLLabelElement>('label')].find(label=>label.textContent==="不納入（圖檔保留）")!.querySelector<HTMLInputElement>('input')!;
    expect(exclude.disabled).toBe(false);
    await act(async()=>exclude.click());
    expect(request).toHaveBeenCalledWith("/bom",expect.objectContaining({method:"PATCH",body:expect.stringContaining('"includedInBom":false')}));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
  it.each([false,null])("keeps parsed inclusion %s without an automatic write",async(includedInBom)=>{
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,rows:[{
      rowKey:"r",parentKey:null,configuration:"Default",reference:"Gear.SLDPRT",quantity:"2",unit:"EA",
      disposition:includedInBom===false?"excluded":"matched",includedInBom,partNumber:"A0033-P01"}]}});
    await mount(true,true);
    if(includedInBom===false)await act(async()=>container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    const radios=[...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map(radio=>radio.checked)).toEqual([false,includedInBom===false]);
    expect(request.mock.calls.filter(([,options])=>options?.method==="PATCH")).toHaveLength(0);
  });
  it("preselects parsed inclusion without writing and preserves part mapping when toggled",async()=>{
    const row={rowKey:"r",parentKey:null,configuration:"Default",partNumber:"A0054-P01",quantity:"2",unit:"EA",disposition:"matched",includedInBom:true};
    let version=3;
    request.mockImplementation(async(_url,options)=>{
      const patch=options?.method==="PATCH"?JSON.parse(options.body):null;
      return {data:{configuration:"Default",selectionVersion:2,draftVersion:patch?++version:version,
        rows:[patch?{...row,disposition:patch.includedInBom?"matched":"excluded",includedInBom:patch.includedInBom}:row]}};
    });
    await mount(true,true);
    const radio=(text:string)=>[...container.querySelectorAll<HTMLLabelElement>('label')].find(label=>label.textContent===text)!.querySelector<HTMLInputElement>('input')!;
    expect(radio("納入").checked).toBe(true);
    expect(request.mock.calls.filter(([,options])=>options?.method==="PATCH")).toHaveLength(0);
    await act(async()=>radio("不納入（圖檔保留）").click());
    expect(container.querySelector('aside[aria-label="BOM 組件明細"]')).toBeNull();
    await act(async()=>container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(radio("不納入（圖檔保留）").checked).toBe(true);
    expect(container.querySelector('aside[aria-label="BOM 組件明細"] strong')?.textContent).toBe("A0054-P01");
    expect(container.querySelector('[aria-label="BOM 用量與料號"]')).toBeNull();
    await act(async()=>radio("納入").click());
    expect(radio("納入").checked).toBe(true);
    expect(container.querySelector('[aria-label="BOM 用量與料號"] input')?.getAttribute('value')).toBe("2");
    const patches=request.mock.calls.filter(([,options])=>options?.method==="PATCH").map(([,options])=>JSON.parse(options.body));
    expect(patches).toEqual([
      {configuration:"Default",rowKey:"r",selectionVersion:2,draftVersion:3,includedInBom:false},
      {configuration:"Default",rowKey:"r",selectionVersion:2,draftVersion:4,includedInBom:true}
    ]);
  });
  it("does not mark a Released, excluded, or unknown historical Part as unpublished",async()=>{
    request.mockResolvedValue({data:{configuration:"Default",draftVersion:1,rows:[
      {rowKey:"a",configuration:"Default",partNumber:"A0054-P01",partRecordStatus:"Released",disposition:"matched"},
      {rowKey:"b",configuration:"Default",partNumber:"A0054-P02",partRecordStatus:"Draft",disposition:"excluded"},
      {rowKey:"c",configuration:"Default",partNumber:"A0054-P03",disposition:"matched"}]}});
    await mount(false);
    expect(container.textContent).toContain("A0054-P01");
    expect(container.textContent).not.toContain("料號尚未正式發布");
  });
  it("restoring a previous CAD override also refreshes the editable quantity",async()=>{
    const row={rowKey:"r",parentKey:null,configuration:"Default",partNumber:"A0054-P01",quantity:"4",unit:"EA",disposition:"matched",
      quantityChange:{previousQuantity:"3",previousUnit:"EA",reason:"cad_changed"}};
    request.mockImplementation(async(_url,options)=>({data:{configuration:"Default",selectionVersion:2,draftVersion:options?.method==="PATCH"?2:1,
      rows:[options?.method==="PATCH"?{...row,quantity:"3"}:row]}}));
    await mount(true,true);
    const restore=[...container.querySelectorAll("button")].find(button=>button.textContent==="改回前次用量")!;
    await act(async()=>restore.click());
    const quantity=[...container.querySelectorAll("label")].find(label=>label.textContent?.startsWith("用量"))!.querySelector("input")!;
    expect(quantity.value).toBe("3");
    expect(request).toHaveBeenCalledWith("/bom",expect.objectContaining({body:expect.stringContaining('"selectionVersion":2')}));
  });
  it.each([false,true])("removes an open editor when the shared draft becomes read-only (graph=%s)",async graph=>{
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,
      rows:[{rowKey:"r",parentKey:null,configuration:"Default",partNumber:"A0054-P01",quantity:"1",unit:"EA",disposition:"matched"}]}});
    await mount(true,graph);
    if(!graph)await act(async()=>[...container.querySelectorAll("button")].find(button=>button.textContent==="更正")!.click());
    expect(container.querySelector("fieldset input")).not.toBeNull();
    await act(async()=>root!.render(<AssemblyBomDraft url="/bom" configurations={["Default"]} editable={false} graph={graph} initialSelected={graph?"r":undefined}/>));
    expect(container.querySelector("fieldset input")).toBeNull();
    expect(container.textContent).toContain("A0054-P01");
  });
  it("toggles a BOM component detail by clicking the same tree node",async()=>{
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,
      rows:[{rowKey:"r",parentKey:null,configuration:"Default",partNumber:"A0054-P01",quantity:"1",unit:"EA",disposition:"matched"}]}});
    await mount(false,true);
    expect(container.querySelector('[aria-label="目前編輯的 SOLIDWORKS 組態"]')?.closest('[role="toolbar"][aria-label="BOM 工具列"]')).not.toBeNull();
    const node=container.querySelector<HTMLButtonElement>('button[aria-label="關閉明細 A0054-P01"]')!;
    expect(container.querySelector('aside[aria-label="BOM 組件明細"]')).not.toBeNull();
    await act(async()=>node.click());
    expect(container.querySelector('aside[aria-label="BOM 組件明細"]')).toBeNull();
    const closedNode=container.querySelector<HTMLButtonElement>('button[aria-label="開啟明細 A0054-P01"]')!;
    await act(async()=>closedNode.click());
    expect(container.querySelector('aside[aria-label="BOM 組件明細"]')).not.toBeNull();
  });
  it("does not repeat the component file name in its detail",async()=>{
    const fileName="DEV-129組立圖測試用零件.SLDPRT";
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,
      rows:[{rowKey:"r",parentKey:null,configuration:"Default",reference:fileName,cadPartNumber:"TBD",quantity:"1",unit:"件",disposition:"needs_number"}]}});
    await mount(false,true);
    const detail=container.querySelector('aside[aria-label="BOM 組件明細"]')!;
    expect(detail.querySelector("strong")?.textContent).toBe(fileName);
    expect([...detail.querySelectorAll("p")].some(paragraph=>paragraph.textContent===fileName)).toBe(false);
  });
});
