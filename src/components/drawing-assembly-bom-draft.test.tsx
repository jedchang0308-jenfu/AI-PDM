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
  await mount(false,true);
  await act(async () => [...container.querySelectorAll("button")].find(button=>button.textContent==="圖檔結構")!.click());
  expect(container.querySelectorAll("[data-bom-key]")).toHaveLength(1);
  const main=container.querySelector<HTMLElement>("[data-bom-root]")!;
  expect(main.querySelector('[aria-label="依賴檔案待處理"]')).not.toBeNull();
  await act(async () => main.click());
  const detail=container.querySelector('aside[aria-label="圖檔明細"]')!;
  expect(detail.querySelector("summary")?.textContent).toBe("依賴檔案（1）");
  expect(detail.textContent).toContain("Base.SLDPRT");
  expect(detail.textContent).toContain("缺檔");
  const next=[...container.querySelectorAll("button")].find(button=>button.textContent==="待處理 1")!;
  await act(async () => next.click());
  expect(container.querySelector('aside[aria-label="圖檔明細"] strong')?.textContent).toBe("Base.SLDPRT");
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
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
vi.stubGlobal("React",React);
async function mount(editable:boolean,graph=false) {
  container=document.createElement("div");document.body.append(container);root=createRoot(container);
  await act(async()=>root!.render(<AssemblyBomDraft url="/bom" configurations={["Default"]} editable={editable} graph={graph} mainEntryKey="main" initialSelected={graph?"r":undefined}/>));
}
afterEach(async()=>{await act(async()=>root?.unmount());container?.remove();root=undefined;request.mockReset();});
describe("draft Part use is advisory",()=>{
  it("keeps a BOM diagnostic visible while file references are complete",async()=>{
    request.mockResolvedValue({data:{configuration:"Default",selectionVersion:1,draftVersion:1,
      references:{status:"passed",issues:[]},issues:[{parentKey:"main",reference:"Part.SLDPRT",code:"assembly_bom_behavior_unknown"}],
      rows:[{rowKey:"r",parentKey:"main",configuration:"Default",partNumber:"A0001-P01",quantity:"1",unit:"EA",disposition:"matched"}]}});
    await mount(false,true);
    const bomTab = [...container.querySelectorAll("button")].find(button => button.textContent?.includes("用料 BOM 草稿"))!;
    expect(bomTab.textContent).toContain("1 項待處理");
    const fileTab = [...container.querySelectorAll("button")].find(button => button.textContent === "圖檔結構")!;
    await act(async () => fileTab.click());
    expect(container.textContent).not.toContain("3D 必要參照");
    await act(async () => bomTab.click());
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
    await act(async()=>[...container.querySelectorAll("button")].find(button=>button.textContent==="圖檔結構")!.click());
    await act(async()=>container.querySelector<HTMLButtonElement>('[aria-label="開啟明細 Part.SLDPRT"]')!.click());
    const detail=container.querySelector('aside[aria-label="圖檔明細"]')!;
    expect(detail.textContent).toContain("Part.SLDPRT");
    expect(detail.querySelector("input,select")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("warns beside an unpublished material and still saves the chosen BOM purpose",async()=>{
    const draft={configuration:"Default",draftVersion:1,rows:[{rowKey:"r",configuration:"Default",partNumber:"A0054-P01",partRecordStatus:"Draft",quantity:"1",unit:"EA",disposition:"matched"}]};
    request.mockImplementation(async(_url,options)=>({data:options?.method==="PATCH"?{...draft,draftVersion:2,rows:[{...draft.rows[0],disposition:"needs_number"}]}:draft}));
    await mount(true);
    expect(container.textContent).toContain("料號尚未正式發布");
    const purpose=container.querySelector<HTMLSelectElement>('select[aria-label="A0054-P01 的 BOM 用途"]')!;
    expect((purpose as HTMLSelectElement).disabled).toBe(false);
    await act(async()=>{purpose.value="needs_number";purpose.dispatchEvent(new Event("change",{bubbles:true}));});
    expect(request).toHaveBeenCalledWith("/bom",expect.objectContaining({method:"PATCH",body:expect.stringContaining('"disposition":"needs_number"')}));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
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
