// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {beforeEach,afterEach,it,expect,vi} from "vitest";
const fixture=vi.hoisted(()=>({fetch:vi.fn(),allowed:true}));
vi.mock("./pdm-permission-provider",()=>({usePdmPermissions:()=>({allowsAction:()=>fixture.allowed})}));
vi.mock("@/lib/pdm-permission-client",()=>({pdmPermissionFetch:fixture.fetch}));
import {DrawingEarlyPartAction} from "./drawing-early-part-action";
let root:Root,container:HTMLDivElement;
const allocated=vi.fn(async()=>{});
beforeEach(()=>{vi.stubGlobal("React",React);vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);fixture.allowed=true;fixture.fetch.mockReset();allocated.mockClear();container=document.createElement("div");document.body.append(container);root=createRoot(container);});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();vi.unstubAllGlobals();});
async function mount(){await act(async()=>root.render(<DrawingEarlyPartAction rootCode="A0054" drawingCode="A0054-M02" workId="work-m02" disabled={false} onAllocated={allocated}/>));}
async function click(label:string){const button=[...container.querySelectorAll("button")].find(button=>button.textContent===label);expect(button).toBeTruthy();await act(async()=>button!.click());}
const policy=()=>Response.json({nextNumbers:{part:"A0054-P01"},root:{rootCode:"A0054"},locked:false});
it("retains the same allocation command after an unknown response and updates the retry UI",async()=>{
  fixture.fetch.mockResolvedValueOnce(policy()).mockRejectedValueOnce(new Error("lost response")).mockResolvedValueOnce(Response.json({partNumber:{partNumber:"A0054-P01"}}));
  await mount();await click("新增新料號");expect(container.textContent).toContain("取消");await click("建立料號並連結此圖");
  expect(container.textContent).toContain("領號結果尚待確認");expect(container.textContent).not.toContain("取消");
  await click("建立料號並連結此圖");
  const attempts=fixture.fetch.mock.calls.filter(([,options])=>options?.method==="POST");
  expect(attempts).toHaveLength(2);expect(attempts[1]).toEqual(attempts[0]);
  expect(JSON.parse(attempts[0][1].body)).toMatchObject({sourceDrawingWorkId:"work-m02",linkDrawingNumber:"A0054-M02"});
  expect(allocated).toHaveBeenCalledExactlyOnceWith("A0054-P01");expect(container.textContent).toContain("新增新料號");
});
it("releases a definitively rejected command so the preview may be cancelled",async()=>{
  fixture.fetch.mockResolvedValueOnce(policy()).mockResolvedValueOnce(Response.json({error:"ROOT_LOCKED"},{status:409}));
  await mount();await click("新增新料號");await click("建立料號並連結此圖");expect(container.textContent).toContain("取消");
  await click("取消");expect(container.textContent).not.toContain("A0054-P01");expect(allocated).not.toHaveBeenCalled();
});
it("does not expose allocation without both published capabilities",async()=>{fixture.allowed=false;await mount();expect(container.querySelector("button")).toBeNull();expect(fixture.fetch).not.toHaveBeenCalled();});
it("does not release an unknown write after a subsequent permission rejection",async()=>{
  fixture.fetch.mockResolvedValueOnce(policy()).mockRejectedValueOnce(new Error("lost acknowledgement"))
    .mockResolvedValueOnce(Response.json({error:"denied"},{status:403})).mockResolvedValueOnce(Response.json({partNumber:{partNumber:"A0054-P01"}}));
  await mount();await click("新增新料號");await click("建立料號並連結此圖");await click("建立料號並連結此圖");
  expect(container.textContent).not.toContain("取消");await click("建立料號並連結此圖");
  const attempts=fixture.fetch.mock.calls.filter(([,options])=>options?.method==="POST");
  expect(attempts).toHaveLength(3);expect(attempts[1]).toEqual(attempts[0]);expect(attempts[2]).toEqual(attempts[0]);
});
