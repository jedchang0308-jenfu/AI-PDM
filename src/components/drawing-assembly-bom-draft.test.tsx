// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from "vitest";
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {AssemblyBomDraft} from "./drawing-assembly-bom-draft";
import {DrawingAssemblyPackagePanel} from "./drawing-assembly-package-panel";
import {AssemblyHttpError} from "@/lib/assembly-package-upload-client";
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

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
vi.stubGlobal("React",React);
async function mount(editable:boolean,graph=false,initialView:"files"|"bom"="bom") {
  container=document.createElement("div");document.body.append(container);root=createRoot(container);
  await act(async()=>root!.render(<AssemblyBomDraft url="/bom" configurations={["Default"]} editable={editable} graph={graph} mainEntryKey="main" initialView={initialView} initialSelected={graph && initialView==="bom"?"r":undefined}/>));
}
afterEach(async()=>{await act(async()=>root?.unmount());container?.remove();root=undefined;request.mockReset();});
describe("assembly reparse",()=>{
  it("searches repeated instances once and waits for version confirmation",async()=>{
    const missing={parentKey:"main",entryKey:null,reference:"A0033.SLDPRT",configuration:"Default",quantity:"1",unit:"EA",disposition:"missing"};
    request.mockResolvedValueOnce({data:{selectionVersion:3,draftVersion:1,rows:[],structure:{
      rows:["left","right"].map(occurrenceKey=>({...missing,occurrenceKey})),externalReferences:[missing,missing]}}})
      .mockResolvedValueOnce({data:[{bindingId:"b",assetId:"asset",drawingNumber:"A0033-P01",revision:"料號附件",fileName:"A0033.SLDPRT"}]});
    await mount(true,true,"files");
    expect(request).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[aria-label="從 PDM 補檔"]')).toBeNull();
    const button=container.querySelector<HTMLButtonElement>('[aria-label="開啟明細 A0033.SLDPRT"]')!;
    await act(async()=>button.click());
    expect(container.textContent).toContain("A0033-P01 · 料號附件");
    expect(container.querySelector<HTMLInputElement>('input[type=radio]')?.checked).toBe(true);
    expect(container.textContent).toMatch(/同一檔案有\s*2\s*個實例/u);
    expect(container.querySelector('[data-bom-key] [aria-label="2 個實例"]')).not.toBeNull();
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("lists known v2 missing files with an upgrade hint, without inventing a tree",async()=>{
    request.mockResolvedValueOnce({data:{selectionVersion:2,draftVersion:1,rows:[],references:{issues:[
      {code:"assembly_reference_missing",reference:"A0029.SLDPRT"}]}}});
    await mount(false,true,"files");
    expect(container.textContent).toContain("缺檔 · A0029.SLDPRT");
    expect(container.textContent).toContain("圖檔處理器");
    expect(container.querySelector("[data-bom-key]")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
  const pkg={packageId:"pack",active:true,status:"blocked",selectionVersion:2,deliveryConfigurations:["預設"],
    diagnostic:"工作原登入或來源已失效，請重新登入後重新分析組立結構本版內容。"};
  async function panel(){
    container=document.createElement("div");document.body.append(container);root=createRoot(container);
    await act(async()=>root!.render(<DrawingAssemblyPackagePanel base="/packs" editable/>));
  }
  it.each(["complete","blocked"])("has one action for missing structure and preview (%s)",async status=>{
    request.mockResolvedValueOnce({data:{...pkg,status,bomConfigurations:[{name:"預設"}]}})
      .mockResolvedValueOnce({data:{configuration:"預設",selectionVersion:2,draftVersion:1,rows:[],previewCaptureAvailable:false}});
    await panel();
    expect(container.textContent).toContain("此版未保存完整圖檔結構");
    expect(container.textContent).not.toContain("重新登入");
    expect([...container.querySelectorAll("button")].filter(b=>/重新分析組立結構|取得 3D 預覽/.test(b.textContent!))).toHaveLength(1);
  });
  it("reads back a conflict without replaying a double click or accepting stale input",async()=>{
    let read!: (value:unknown)=>void;
    request.mockResolvedValueOnce({data:pkg})
      .mockRejectedValueOnce(new AssemblyHttpError("組立包選擇已更新，請重新讀取",409))
      .mockReturnValueOnce(new Promise(resolve=>{read=resolve;}));
    await panel();
    const retry=container.querySelector("button")!;
    await act(async()=>{retry.click();retry.click();});
    expect(retry.disabled).toBe(true);
    expect(request.mock.calls.map(([url])=>url)).toEqual(["/packs","/packs/pack","/packs"]);
    expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({selectionVersion:2,retryAnalysis:true});
    await act(async()=>read({data:{...pkg,status:"queued",diagnostic:null,selectionVersion:3}}));
    expect(container.textContent).toContain("系統未自動重送");
    expect(container.textContent).toContain("等待 Windows 解析");
    expect(container.querySelector("button")).toBeNull();
    expect(request).toHaveBeenCalledTimes(3);
  });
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
  it("keeps historical quantities and CAD sources read-only even with drawing edit rights",async()=>{
    const raw={parentKey:"main",entryKey:"part",occurrenceKey:"main/1",reference:"Part.SLDPRT",configuration:"Default",quantity:"2",unit:"EA",disposition:"material"};
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,
      references:{status:"passed",issues:[]},structure:{rows:[raw],externalReferences:[]},
      rows:[{...raw,rowKey:"r",quantity:"3",partNumber:"A0001-P01",disposition:"matched"}]}});
    await mount(true,true);
    expect(container.querySelector('aside[aria-label="BOM 組件明細"] input')).toBeNull();
    expect(container.textContent).toContain("用量 3");
    expect(container.textContent).toContain("唯讀");
    await act(async()=>[...container.querySelectorAll("button")].find(button=>button.textContent==="查看來源")!.click());
    const detail=container.querySelector('aside[aria-label="CAD 來源"]')!;
    expect(detail.textContent).toContain("Part.SLDPRT");
    expect(detail.querySelector("input,select")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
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
