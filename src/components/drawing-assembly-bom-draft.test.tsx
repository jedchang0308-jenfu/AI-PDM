// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from "vitest";
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {AssemblyBomDraft} from "./drawing-assembly-bom-draft";
const request=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/assembly-package-upload-client",()=>({assemblyRequest:request,AssemblyHttpError:class extends Error {status=409;}}));
let root:Root|undefined,container:HTMLDivElement;
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
vi.stubGlobal("React",React);
async function mount(editable:boolean,graph=false) {
  container=document.createElement("div");document.body.append(container);root=createRoot(container);
  await act(async()=>root!.render(<AssemblyBomDraft url="/bom" configurations={["Default"]} editable={editable} graph={graph} initialSelected={graph?"r":undefined}/>));
}
afterEach(async()=>{await act(async()=>root?.unmount());container?.remove();root=undefined;request.mockReset();});
describe("draft Part use is advisory",()=>{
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
});
