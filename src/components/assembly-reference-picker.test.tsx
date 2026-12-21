// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AssemblyReferencePicker, useVerifiedReference, missingTargets } from "./assembly-reference-picker";
import type { AssemblyReferenceCandidate } from "@/lib/drawing-assembly-reference";
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/assembly-package-upload-client", () => ({ assemblyRequest: request }));
let root: Root, host: HTMLDivElement;
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("React", React);
afterEach(async () => { await act(async () => root?.unmount()); host?.remove(); request.mockReset(); vi.useRealTimers(); });

it("adopts one verified source per package only with an active edit lease",async()=>{
  const targets=missingTargets(["a","b"].map(rowKey=>({rowKey,reference:rowKey+".SLDPRT",configuration:"Default",parentKey:"root",fileStatus:"missing",quantity:null,unit:null,disposition:"missing"})));
  const match={bindingId:"id",assetId:"part",fileName:"a.SLDPRT",contentHash:"a".repeat(64)} as AssemblyReferenceCandidate;
  const done=vi.fn();
  function Harness({enabled=false,lease=false,verified=false}){
    const data=new Map(targets.map(t=>[t.row.rowKey,{data:[match],autoAdopt:verified}]));
    useVerifiedReference(targets,data,"/pkg","Default",2,1,()=>({"x-pdm-edit-token":lease?"e".repeat(32):"","x-pdm-edit-generation":"1"}),enabled,done);
    return null;
  }
  host=document.createElement("div");root=createRoot(host);
  request.mockResolvedValue({data:{packageId:"next"}});
  for(const node of [<Harness key="one" verified lease/>,<Harness key="one" enabled verified/>,<Harness key="one" enabled lease/>]){
    await act(async()=>root.render(node));
    expect(request).not.toHaveBeenCalled();
  }
  for(let i=0;i<2;i++)await act(async()=>root.render(<Harness key="one" enabled verified lease/>));
  expect(request).toHaveBeenCalledTimes(1);
  expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({automatic:true,rowKey:"a",assetId:"part",selectionVersion:2,draftVersion:1});
  expect(done).toHaveBeenCalledWith("next");
});

it("requires explicit version confirmation and sends the saved asset fingerprint, keeping retries on the same command", async () => {
  vi.useFakeTimers();
  const candidate = { bindingId: "binding", assetId: "asset-A", contentHash: "a".repeat(64), fileName: "Child.SLDPRT",
    drawingNumber: "A0030-M01", revision: "0.2", lifecycleState: "preparing" };
  request.mockImplementation(async (_url, options) => {
    if (options?.method === "PATCH") throw new Error("暫時無法讀回");
    return { data: [candidate] };
  });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<AssemblyReferencePicker url="/package" configuration="Default" rowKey="missing"
    reference="Child.SLDPRT" selectionVersion={2} draftVersion={3} onAdopted={() => {}} />));
  await act(async () => vi.advanceTimersByTimeAsync(250));
  expect(host.textContent).toContain("A0030-M01 · 0.2");
  expect(request.mock.calls.filter(call => call[1]?.method === "PATCH")).toHaveLength(0);
  await act(async () => host.querySelector<HTMLInputElement>('input[type="radio"]')!.click());
  const confirm = [...host.querySelectorAll("button")].find(button => button.textContent === "確認採用此版本")!;
  await act(async () => confirm.click());
  expect(host.textContent).toContain("暫時無法讀回");
  await act(async () => confirm.click());
  const writes = request.mock.calls.filter(call => call[1]?.method === "PATCH");
  expect(writes).toHaveLength(2);
  expect(writes[0][1].headers["idempotency-key"]).toBe(writes[1][1].headers["idempotency-key"]);
  expect(JSON.parse(writes[0][1].body)).toMatchObject({ action: "adopt-reference", assetId: "asset-A",
    bindingId: "binding", contentHash: candidate.contentHash, selectionVersion: 2, draftVersion: 3, rowKey: "missing" });
});
