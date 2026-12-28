// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { DrawingBatch } from "./drawing-batch";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/pdm-permission-client", () => ({ pdmPermissionFetch: request }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
afterEach(() => {
  request.mockReset();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

async function setup(parts: string[], status = 409) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const calls: string[] = [];
  const keys: string[] = [];
  const rows = parts.map((_,i) => ({rowKey:String(i),code:"D"+i,layerLabel:"正式版 1",
    actions:[{key:"submit_work",href:"/api/pdm/drawing-revision-works/"+i+"/submit"}]}));
  request.mockImplementation(async (url: string|URL, options: RequestInit) => {
    if (url instanceof URL) return Response.json({meta:{contractToken:"local"},data:{groups:[{rows}]}});
    if (url.endsWith("check-many")) return Response.json({data:parts.map((id,i) => ({
      workId:String(i),check:{partIds:[id],parts:["P"+id],summary:["P"+id+" → 新號（來源正式值已變更，請核對）"],rowVersion:1,basis:"hash"+i,warnings:[],formal:true}
    }))});
    const path = url.split("/").slice(-2).join("/");
    calls.push(path);
    keys.push(new Headers(options.headers).get("idempotency-key")!);
    if (path.startsWith("0/")) return Response.json({error:{message:"關聯已變更"}},{status});
    if (path.endsWith("=submit")) throw new Error("timeout");
    return Response.json({data:{requestId:"verified"}});
  });
  await act(async () => root.render(<DrawingBatch listUrl="/list" exit={vi.fn()}/>));
  const button = (label:string) => Array.from(host.querySelectorAll("button")).find(x=>x.textContent===label)!;
  const dialog = host.querySelector("dialog")!;
  dialog.close = vi.fn();
  dialog.showModal = vi.fn();
  await act(async () => button("全選符合條件").click());
  return {host,button,calls,keys,close:()=>act(async()=>root.unmount())};
}

it("marks only rows sharing a draft part and retains the other selections", async () => {
  const {host,button,calls,close} = await setup(["a","a","b"]);
  expect(button("送審 3 筆").disabled).toBe(true);
  expect(host.querySelectorAll("tbody tr")).toHaveLength(3);
  expect(host.textContent?.match(/共用草稿料號/g)).toHaveLength(2);
  await act(async()=>host.querySelector("tbody input")!.dispatchEvent(new MouseEvent("click",{bubbles:true})));
  expect(button("送審 2 筆").disabled).toBe(false);
  expect(calls).toEqual([]);
  expect(host.querySelector("dialog")?.textContent).toContain("Pb → 新號（來源正式值已變更，請核對）");
  expect(host.querySelectorAll("dialog li")).toHaveLength(2);
  await close();
});

it.each([409,403])("handles stale rows or revoked rights (%i), double click and timeout readback", async status => {
  const {host,button,calls,keys,close} = await setup(["a","b"],status);
  await act(async()=>button("送審 2 筆").click());
  await act(async()=>{
    for(let i=0;i<2;i++) host.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));
  });
  expect(host.textContent).toContain("關聯已變更");
  expect(calls).toEqual(["0/submit?batch=submit",...(status===403?[]:["1/submit?batch=submit","1/submit?batch=receipt"])]);
  if(status===409) {
    expect(keys[1]).toBe(keys[2]);
    expect(button("已送審 1")).toBeTruthy();
  }
  await close();
});