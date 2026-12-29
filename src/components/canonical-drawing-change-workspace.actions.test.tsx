// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
vi.mock("@/components/drawing-detail-preview", () => ({ DrawingDetailPreview: () => <div data-testid="preview" /> }));
vi.mock("@/components/drawing-recognition-workspace-panel", () => ({ DrawingRecognitionWorkspacePanel: ({ onRunningChange }: { onRunningChange: (running: boolean) => void }) => <><button onClick={() => onRunningChange(true)}>開始辨識</button><button onClick={() => onRunningChange(false)}>停止辨識</button></> }));
vi.mock("@/components/file-dropzone", () => ({ FileDropzone: () => null }));

import { CanonicalDrawingChangeWorkspace, type DrawingWorkspacePayload } from "./canonical-drawing-change-workspace";
import { DrawingWorkSubmitAction } from "./drawing-work-submit-action";
import { resolveCanonicalWorkbenchActions, type CanonicalWorkbenchActor, type CanonicalWorkbenchStateRecord } from "@/lib/pdm-canonical-workbench-state";

let container: HTMLDivElement, root: Root, work: DrawingWorkspacePayload;
const fetchMock = vi.fn<typeof fetch>();
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const calls = (method: string) => fetchMock.mock.calls.filter(([, init]) => init?.method === method);

it.each(["save to switch tab","discard BOM then continue drawing"])("keeps the drawing revision and selected configuration when leaving an embedded BOM: %s",async scenario=>{
  const normal=fetchMock.getMockImplementation()!;
  const mother = {partId:"mother", number:"A0054-P01", name:"從動軸", status:"Released"};
  const selector = {kind:"work",id:"bom-work"};
  const payload = {version:1,mother,noChildrenConfirmed:false,source:null,sourceDecisions:[],lines:[{
    id:"child",parentId:null,partId:"part",number:"A0030-P01",name:"軸",partStatus:"Released",quantity:"1",unit:"件",included:true,origin:"manual",sourceKey:null
  }]};
  fetchMock.mockImplementation(async (input,init) => {
    if (String(input).endsWith("/assembly-packages")) return json({data:{packageId:"package-one",status:"complete",
      selectionVersion:1,mainEntryKey:"root",mainRelativePath:"A0054.SLDASM",primaryBindingId:"3d",active:true,
      bomConfigurations:[{name:"Default",rowCount:1},{name:"折彎",rowCount:1}]}});
    if (String(input).startsWith("/api/pdm/boms/assembly-entry?")) return json({data:{
      selection:{packageId:"package-one",configuration:new URL(String(input),"http://localhost").searchParams.get("configuration")},configurations:["Default","折彎"],sourceReady:true,rights:{create:true},
      mothers:[{part:mother,bom:{bomId:"bom",rows:[{selector,label:"0.1",status:"editing",readonly:false}],reviews:[]}}]}});
    if (String(input).startsWith("/api/pdm/boms/bom?")) return json({data:{bomId:"bom",selector,label:"0.1",status:"editing",readonly:false,
      rowVersion:1,openingRevisionId:null,workKind:"draft",rights:{edit:true,create:true,submit:false,review:false,publish:false},payload}});
    if (String(input).includes("/edit-sessions/bom/")) return json({data:{editable:true,owned:init?.method==="POST",generation:1,rowVersion:1}});
    if (String(input).includes("/legacy")) return json({data:{sources:[],nextCursor:null}});
    if (String(input).endsWith("/works/bom-work") && init?.method==="PATCH") {
      payload.lines = JSON.parse(String(init.body)).lines;
      return json({data:{rowVersion:2,payload}});
    }
    if (String(input).includes("/bom?")) return json({data:{structure:{rows:[],externalReferences:[]},configuration:new URL(String(input),"http://localhost").searchParams.get("configuration"),selectionVersion:1,draftVersion:1,
      rows:[{rowKey:"r",parentKey:null,configuration:"Default",partNumber:"A0030-P01",quantity:"1",unit:"EA",disposition:"matched"}]}});
    return normal(input,init);
  });
  const href=window.location.href;
  try {
    await render();await editNote("切頁保留備註");
    const fileEntry = container.querySelector<HTMLButtonElement>("#dev079-files-section .dev079-assembly-file-row button")!;
    await act(async()=>fileEntry.click());
    const tab=container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')!;
    expect(tab.textContent).toBe("圖檔結構");expect(navigation.push).not.toHaveBeenCalled();
    expect(button("圖檔結構").getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('[role="group"][aria-label="組立檢視"]')).toBeNull();
    expect(container.querySelector('[role="tablist"]')?.textContent).not.toContain("BOM");
    const configuration = () => container.querySelector<HTMLSelectElement>('select[aria-label="目前編輯的 SOLIDWORKS 組態"]')!;
    await act(async()=>{const field=configuration();field.value="折彎";field.dispatchEvent(new Event("change",{bubbles:true}));});
    expect(configuration().value).toBe("折彎");
    await act(async()=>button("開啟用料 BOM →").click());
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/assembly-entry?") && new URL(String(url),"http://localhost").searchParams.get("configuration")==="折彎")).toBe(true);
    await act(async()=>[...container.querySelectorAll("button")].find(item=>item.textContent?.startsWith("開啟 BOM 草稿"))!.click());
    await act(async()=>container.querySelector<HTMLButtonElement>('[data-bom-key="child"] button')!.click());
    const quantity=container.querySelector<HTMLInputElement>('aside[aria-label="BOM 用料明細"] input[inputmode="decimal"]')!;
    await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(quantity,"9");quantity.dispatchEvent(new Event("input",{bubbles:true}));});
    await act(async()=>[...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(item=>item.textContent==="2D 圖面")!.click());
    await act(async()=>button("繼續編輯").click());
    expect(quantity.value).toBe("9"); expect(calls("PATCH")).toHaveLength(0);
    if (scenario==="discard BOM then continue drawing") {
      await act(async()=>container.querySelector<HTMLButtonElement>('button[aria-label="返回圖號清單"]')!.click());
      await act(async()=>button("放棄修改並返回").click());
      await act(async()=>button("繼續編輯").click());
      expect(button("圖檔結構").getAttribute("aria-selected")).toBe("true");
      expect(configuration().value).toBe("折彎");
      expect(container.querySelector("textarea")?.value).toBe("切頁保留備註");
      expect(container.querySelector('aside[aria-label="BOM 用料明細"]')).toBeNull();
      expect(calls("PATCH")).toHaveLength(0);
      expect(calls("DELETE").map(([url])=>String(url))).toEqual(["/api/pdm/edit-sessions/bom/bom-work"]);
      expect(navigation.push).not.toHaveBeenCalled();
      return;
    }
    await act(async()=>button("2D 圖面").click());
    await act(async()=>button("儲存並返回").click());
    expect(container.querySelector("textarea")?.value).toBe("切頁保留備註");
    expect(payload.lines[0].quantity).toBe("9");
    expect(calls("PATCH").map(([url])=>String(url))).toEqual(["/api/pdm/boms/bom/works/bom-work"]);
  } finally {window.history.replaceState({},"",href);}
});
const button = (name: string) => {
  const result = [...container.querySelectorAll("button")].find(item => item.textContent === name);
  expect(result, name).toBeDefined();
  return result!;
};
function preview(member: boolean) {
  return { rootCode: "A0054", ...(member ? { target: { kind: "drawing", code: "A0054-M01" } } : {}),
    drawingNumbers: ["A0054-M01"], partNumbers: member ? [] : ["A0054-P01"],
    numberReuse: [
      { kind: "drawing", code: "A0054-M01", status: "reusable" },
      ...(member ? [] : [{ kind: "part", code: "A0054-P01", status: "reusable" }, { kind: "root", code: "A0054", status: "reusable" }])
    ], affectedFileAssets: 1, fileNames: ["A0054.SLDASM"], affectedAuxiliaryJobs: 0, transferReferences: [], fingerprint: "a".repeat(64) };
}
it.each(["SLDPRT", "SLDASM"])("only requests a frozen assembly package for assembly reviews (%s)", async ext => {
  if (!work.files?.some(file => file.role === "cad_3d")) throw new Error("Missing 3D CAD review fixture");
  const data = { ...work, readonly: true, files: work.files.map(file =>
    file.role === "cad_3d" ? {...file, file_name:"A0054."+ext} : file) };
  fetchMock.mockImplementation(async () => json({data:null}));
  await act(async () => root.render(<CanonicalDrawingChangeWorkspace initialData={data} reviewRequestId="review-one" />));
  const reads = fetchMock.mock.calls.filter(([url])=>String(url).endsWith("/review-requests/review-one/assembly-package"));
  expect(reads).toHaveLength(ext === "SLDASM" ? 1 : 0);
});

it("shows unformalized recognition values only from the frozen submission", async () => {
  const snapshot = { status: "extraction_partial", fields: [
    { field_key: "drawing_number", field_label: "圖號", proposed_value: "TBD", review_state: "proposed" }
  ] };
  const data = { ...work, readonly: true, recognition: null, payload: { dev130RecognitionSnapshot: snapshot } };
  fetchMock.mockImplementation(async () => json({data:null}));
  await act(async () => root.render(<CanonicalDrawingChangeWorkspace initialData={data} reviewRequestId="review-one" snapshotMode />));
  const input = document.querySelector<HTMLInputElement>('[aria-labelledby="dev079-recognition-heading"] input');
  expect(input?.value).toBe("TBD");
  expect(input?.readOnly).toBe(true);
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/recognition"))).toBe(false);
});

async function render() {
  await act(async () => root.render(<CanonicalDrawingChangeWorkspace drawingId="drawing-one" workId="work-one" />));
  const edit = [...container.querySelectorAll("button")].find(b => b.textContent === "編輯");
  if (edit) await act(async () => edit.click());
}
async function editNote(value: string) {
  const field = container.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function openDelete() { await act(async () => button("刪除").click()); }
async function selectScope(index: number) {
  await act(async () => (container.querySelectorAll<HTMLInputElement>('input[type="radio"]')[index]).click());
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).startsWith("/api/pdm/edit-sessions/drawing/") ? Promise.resolve(json({data:{
      editable:true, rowVersion:work.rowVersion, editor:null, generation:1, owned:init?.method === "POST" || init?.method === "PATCH"
    }})) : fetchMock(input,init));
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => { callback(0); return 1; });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  work = { entityType: "drawing", entityId: "drawing-one", workId: "work-one", revisionId: "revision-one", revision: "0.2", rowVersion: 4,
    interaction: { mode: "owner_edit", basisState: "preproduction", canMutateContent: true, canSubmit: true, canCancel: true, canApprove: false, canReturn: false, reasonCode: null },
    readonly: false, identity: { code: "A0054-M01" }, changeImpactRequired: true,
    payload: { changeImpact: { formState: "no_impact", fitState: "no_impact", functionState: "no_impact", note: "原備註" } },
    files: [ { id: "2d", role: "drawing_2d", file_name: "A0054.SLDDRW", is_primary: true, current_revision_upload: true },
      { id: "3d", role: "cad_3d", file_name: "A0054.SLDASM", is_primary: true, current_revision_upload: true } ] };
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input).endsWith("/assembly-packages")) return json({ data: null });
    if (init?.method === "PATCH") {
      work = { ...work, rowVersion: 5, payload: JSON.parse(String(init.body)) };
      return json({ data: { rowVersion: 5 } });
    }
    if (init?.method === "POST") return json({ data: { requestId: "review-one" } });
    if (init?.method === "DELETE") return json({ result: preview(String(input).includes("kind=")) });
    if (String(input).includes("/draft")) return json(preview(String(input).includes("kind=")));
    return json({ data: work, meta: { contractToken: "contract-one" } });
  });
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});

describe("drawing workspace return", () => {
  it.each([403, 503])("distinguishes denied access from a retryable load failure (%i)", async status => {
    fetchMock.mockResolvedValue(json({ code: "unavailable" }, status));
    await render();
    expect(container.textContent?.includes("無權查看此圖號工作")).toBe(status === 403);
    expect(container.textContent?.includes("重新載入資料")).toBe(status === 503);
    expect(container.textContent).toContain("返回圖號清單");
  });
  it("locks file actions only while recognition runs", async () => {
    await render();
    const remove = Array.from(container.querySelectorAll("button.dev079-file-remove"));
    const folder = container.querySelector<HTMLButtonElement>('button[aria-label="選取資料夾"]');
    expect(remove).toHaveLength(2);
    expect(folder?.disabled).toBe(false);
    await act(async () => button("開始辨識").click());
    expect(folder?.disabled).toBe(true);
    expect(remove.every(item => item.matches(":disabled"))).toBe(true);
    expect(button("取消編輯").disabled).toBe(false);
    await act(async () => button("停止辨識").click());
    expect(folder?.disabled).toBe(false);
    expect(remove.every(item => item.matches(":enabled"))).toBe(true);
  });
  it("reconciles a changed note after another editor saved and keeps their other fields", async () => {
    await render();
    await editNote("我的備註");
    await act(async () => window.dispatchEvent(new Event("offline")));
    work = { ...work, rowVersion: 8, payload: { serverField: "新資料",
      changeImpact: { ...work.payload.changeImpact as object, note: "同事的備註", fitState: "suspected_impact" } } };
    await act(async () => button("重新取得編輯權").click());
    expect(container.querySelector("textarea")?.disabled).toBe(true);
    expect(container.textContent).toContain("目前已儲存 · 同事的備註");
    await act(async () => button("我的輸入 · 我的備註").click());
    expect(container.querySelector("textarea")?.value).toBe("我的備註");
    await act(async () => button("儲存").click());
    const [, request] = calls("PATCH")[0];
    expect(request?.headers).toMatchObject({ "if-match": '"8"' });
    expect(JSON.parse(String(request?.body))).toMatchObject({serverField: "新資料",
      changeImpact: {note: "我的備註", fitState: "suspected_impact"}});
  });
  it.each(["繼續編輯","放棄修改並返回","儲存並返回"])("handles %s without changing the drawing version", async choice => {
    await render();
    await editNote("留在這個圖版的備註");
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="返回圖號清單"]')!.click());
    expect(container.querySelector("dialog[open]")).not.toBeNull();
    await act(async () => button(choice).click());
    expect(calls("PATCH")).toHaveLength(choice === "儲存並返回" ? 1 : 0);
    expect(navigation.push).toHaveBeenCalledTimes(choice === "繼續編輯" ? 0 : 1);
    if (choice === "繼續編輯") expect(container.querySelector("textarea")?.value).toBe("留在這個圖版的備註");
  });
  it("keeps the input and stays on the drawing after save-and-return is rejected", async () => {
    await render(); await editNote("保留備註");
    const normal = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url,init) => init?.method === "PATCH"
      ? Promise.resolve(json({error:{code:"WORKBENCH_ROW_VERSION_CONFLICT",message:"版次資料已更新"}},409)) : normal(url,init));
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="返回圖號清單"]')!.click());
    await act(async () => button("儲存並返回").click());
    expect(container.querySelector("textarea")?.value).toBe("保留備註");
    expect(container.textContent).toContain("版次資料已更新");
    expect(navigation.push).not.toHaveBeenCalled();
  });
});

describe("direct submission from Drawing detail", () => {
  const done = vi.fn();
  async function renderAction(before = () => true) {
    await act(async () => root.render(<DrawingWorkSubmitAction drawingId="drawing-one" submitHref="/api/pdm/drawing-revision-works/work-one/submit"
      disabled={false} onBeforeSubmit={before} onBusyChange={() => {}} onSubmitted={done} />));
  }
  it("reads the fresh saved work, submits it without PATCH, and refreshes the list", async () => {
    await renderAction(); await act(async () => button("送審").click());
    expect(calls("PATCH")).toHaveLength(0); expect(calls("POST")).toHaveLength(1);
    expect(calls("POST")[0][1]?.headers).toMatchObject({ "if-match": '"4"', "x-pdm-workbench-contract": "contract-one", "x-pdm-submit-source": "saved-work" });
    expect(done).toHaveBeenCalledOnce(); expect(navigation.push).not.toHaveBeenCalled();
  });
  it.each(["readiness", "server-validation"])("opens the editor only when %s requires corrections", async kind => {
    if (kind === "readiness") {
      work.interaction!.canSubmit = false;
      work.assemblyPackage = { applicable: true, canSubmit: false, reason: "組立包尚未完成" };
    }
    else fetchMock.mockImplementation(async (_url, init) => init?.method === "POST"
      ? json({ error: { code: "DRAWING_2D_REQUIRED", message: "請補齊主檔" } }, 422)
      : json({ data: work, meta: { contractToken: "contract-one" } }));
    await renderAction(); await act(async () => button("送審").click());
    expect(navigation.push).toHaveBeenCalledWith(expect.stringContaining("/numbering/drawings/drawing-one/workspace?workId=work-one"));
    expect(done).not.toHaveBeenCalled();
    expect(calls("POST")).toHaveLength(kind === "readiness" ? 0 : 1);
  });
  it.each([403, 409])("keeps a rejected %i in detail rather than navigating or resubmitting", async status => {
    fetchMock.mockImplementation(async (_url, init) => init?.method === "POST"
      ? json({ error: { message: "目前不可送審" } }, status)
      : json({ data: work, meta: { contractToken: "contract-one" } }));
    await renderAction(); await act(async () => button("送審").click());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("目前不可送審");
    expect(navigation.push).not.toHaveBeenCalled(); expect(done).not.toHaveBeenCalled(); expect(calls("POST")).toHaveLength(1);
  });
  it("does not replay a write after a lost response; recovery only refreshes status", async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "POST") throw new Error("response lost");
      return json({ data: work, meta: { contractToken: "contract-one" } });
    });
    await renderAction(); await act(async () => button("送審").click());
    expect(container.textContent).toContain("送審結果尚未確認");
    expect(container.querySelector("button")?.textContent).toBe("重新整理狀態");
    await act(async () => button("重新整理狀態").click());
    expect(calls("POST")).toHaveLength(1); expect(done).toHaveBeenCalledOnce();
  });
  it("does nothing when an unsaved matrix prevents leaving", async () => {
    await renderAction(() => false); await act(async () => button("送審").click());
    expect(fetchMock).not.toHaveBeenCalled(); expect(done).not.toHaveBeenCalled();
  });
  it("does not mistake revoked submit permission for missing content", async () => {
    work.interaction!.canSubmit = false;
    await renderAction(); await act(async () => button("送審").click());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("權限");
    expect(calls("POST")).toHaveLength(0); expect(navigation.push).not.toHaveBeenCalled();
  });
  it("does not submit a row after its detail was closed during the read", async () => {
    let finish!: (response: Response) => void;
    fetchMock.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await renderAction(); await act(async () => button("送審").click());
    await act(async () => root.render(<div>另一筆明細</div>));
    await act(async () => finish(json({ data: work, meta: { contractToken: "contract-one" } })));
    expect(calls("POST")).toHaveLength(0); expect(done).not.toHaveBeenCalled();
  });
});

describe("server-derived submit action", () => {
  const actor: CanonicalWorkbenchActor = { id: "owner", companyId: "company", canEditNonOwned: false,
    permissions: { createWork: false, updateWork: true, submitWork: true, cancelWork: true, decideReview: false, obsoleteDrawing: false } };
  const record = { entityType: "drawing", companyId: "company", workId: "work-one", handling: "owner", workOwnerId: "owner",
    canonicalEntityId: "drawing-one", basisState: "preproduction" } as CanonicalWorkbenchStateRecord;
  it("allows submit-only actors to use the saved work without granting edit permission", () => {
    const actions = resolveCanonicalWorkbenchActions(record, { ...actor, permissions: { ...actor.permissions, updateWork: false, cancelWork: false } });
    expect(actions.map(item => item.key)).toEqual(["submit_work"]);
  });
  it.each([
    { ...record, basisState: "stale" }, { ...record, workOwnerId: "another" },
    { ...record, companyId: "another" }, { ...record, handling: "review_owner" }
  ])("omits submit for an ineligible context", value => {
    expect(resolveCanonicalWorkbenchActions(value as CanonicalWorkbenchStateRecord, actor).some(item => item.key === "submit_work")).toBe(false);
  });
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Drawing owner actions", () => {
  it("never renders owner mutations for an immutable snapshot", async () => {
    await act(async () => root.render(<CanonicalDrawingChangeWorkspace initialData={{ ...work, readonly: true,
      interaction: undefined }} snapshotMode />));
    expect(container.querySelector("footer button")).toBeNull();
    expect(container.querySelector("textarea")!.disabled).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("saves in place, preserves preview and scroll, and submits with the saved row version", async () => {
    await render();
    expect([...container.querySelectorAll("footer button")].map(item => item.textContent)).toEqual(["刪除", "儲存", "取消編輯", "送審"]);
    expect(button("儲存").disabled).toBe(false);
    const panel = container.querySelector(".dev079-workspace-detail > .dev079-unified-task-content")!; panel.scrollTop = 240;
    const previewNode = container.querySelector('[data-testid="preview"]');
    await editNote("保留這筆修改");
    await act(async () => button("儲存").click());
    expect(calls("PATCH")).toHaveLength(1);
    expect(JSON.parse(String(calls("PATCH")[0][1]?.body)).changeImpact.note).toBe("保留這筆修改");
    expect(calls("PATCH")[0][1]?.headers).toMatchObject({ "if-match": '"4"', "x-pdm-workbench-contract": "contract-one" });
    expect(container.textContent).toContain("已儲存");
    expect(container.querySelector("textarea")!.value).toBe("保留這筆修改");
    expect(container.querySelector('[data-testid="preview"]')).toBe(previewNode);
    expect(panel.scrollTop).toBe(240);
    expect(container.querySelector("textarea")!.disabled).toBe(true);
    expect(navigation.push).not.toHaveBeenCalled();
    await act(async () => button("編輯").click());
    await act(async () => button("送審").click());
    expect(calls("PATCH")).toHaveLength(1);
    expect(calls("POST")[0][1]?.headers).toMatchObject({ "if-match": '"5"' });
    expect(String(calls("POST")[0][0])).toMatch(/\/submit$/u);
  });
  it("saves pending input before submitting and uses the returned version", async () => {
    await render(); await editNote("直接送審的修改");
    await act(async () => button("送審").click());
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method).map(([, init]) => init?.method)).toEqual(["PATCH", "POST"]);
    expect(calls("POST")[0][1]?.headers).toMatchObject({ "if-match": '"5"' });
  });
  it.each(["儲存", "送審"])("retains input when %s cannot save and never sends a terminal command", async action => {
    await render(); await editNote("不能丟掉");
    fetchMock.mockResolvedValue(json({ error: { message: "資料版本已改變" } }, 409));
    await act(async () => button(action).click());
    expect(container.querySelector("textarea")!.value).toBe("不能丟掉");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("資料版本已改變");
    expect(calls("POST")).toHaveLength(0);
    expect(button("儲存").disabled).toBe(false);
    expect(navigation.push).not.toHaveBeenCalled();
  });
  it("serializes saves and disables editing while a save is pending", async () => {
    await render(); await editNote("只送一次");
    let finish!: (response: Response) => void;
    fetchMock.mockImplementation(async (_url, init) => init?.method === "PATCH" ? new Promise(resolve => { finish = resolve; })
      : json({ data: { ...work, rowVersion: 5 }, meta: { contractToken: "contract-one" } }));
    const save = button("儲存");
    await act(async () => { save.click(); save.click(); });
    expect(calls("PATCH")).toHaveLength(1);
    expect(container.querySelector("textarea")!.closest("[inert]")).not.toBeNull();
    expect(button("刪除").disabled).toBe(true);
    await act(async () => finish(json({ data: { rowVersion: 5 } })));
    expect(container.querySelector("textarea")!.closest("[inert]")).toBeNull();
  });
  it("reads canonical FFF normalization after save without leaving the editor", async () => {
    await render(); await editNote("  會被正規化的備註  ");
    fetchMock.mockImplementation(async (_url, init) => init?.method === "PATCH" ? json({ data: { rowVersion: 5 } })
      : json({ data: { ...work, rowVersion: 5, payload: { changeImpact: { ...work.payload.changeImpact as object, note: "會被正規化的備註" } } }, meta: { contractToken: "fresh-contract" } }));
    await act(async () => button("儲存").click());
    expect(container.querySelector("textarea")!.value).toBe("會被正規化的備註");
    expect(navigation.push).not.toHaveBeenCalled();
  });
  it("distinguishes an accepted save from a failed readback without resending it", async () => {
    await render(); await editNote("確實已儲存");
    fetchMock.mockImplementation(async (_url, init) => init?.method === "PATCH" ? json({ data: { rowVersion: 5 } }) : json({}, 503));
    await act(async () => button("儲存").click());
    expect(calls("PATCH")).toHaveLength(1);
    expect(container.querySelector("textarea")!.value).toBe("確實已儲存");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("工作內容已儲存");
    expect(container.querySelector("textarea")!.disabled).toBe(true);
  });
  it("opens three unselected delete scopes without mutating and allows dismissal", async () => {
    await render(); await openDelete();
    const radios = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios).toHaveLength(3);
    expect(radios.some(item => item.checked)).toBe(false);
    expect(button("確認刪除").disabled).toBe(true);
    expect(container.textContent).toContain("保留編號不代表保留草稿");
    await selectScope(0); await act(async () => button("取消").click());
    expect(calls("POST")).toHaveLength(0); expect(calls("DELETE")).toHaveLength(0);
    expect(navigation.push).not.toHaveBeenCalled();
  });
  it("discards saved and unsaved work only after explicit work-scope confirmation", async () => {
    await render(); await editNote("捨棄的內容"); await openDelete(); await selectScope(0);
    expect(calls("POST")).toHaveLength(0);
    await act(async () => button("確認捨棄此版未核准的修改").click());
    expect(calls("PATCH")).toHaveLength(0); expect(calls("DELETE")).toHaveLength(0);
    expect(String(calls("POST")[0][0])).toMatch(/\/cancel$/u);
    expect(window.confirm).not.toHaveBeenCalled();
    expect(navigation.push).toHaveBeenCalledWith("/numbering/drawings");
  });
  it.each([1, 2])("confirms exact permanent scope %i using its preview fingerprint", async scope => {
    await render(); await openDelete(); await selectScope(scope);
    await act(async () => button(scope === 1 ? "確認永久刪除 A0054-M01" : "確認永久刪除 A0054 整組").click());
    expect(calls("POST")).toHaveLength(0); expect(calls("DELETE")).toHaveLength(1);
    const [href, init] = calls("DELETE")[0];
    expect(String(href).includes("kind=drawing&code=A0054-M01")).toBe(scope === 1);
    expect(JSON.parse(String(init?.body))).toEqual({ confirmDelete: true, fingerprint: "a".repeat(64) });
    expect(navigation.push).not.toHaveBeenCalled();
    await act(async () => button("完成").click());
    expect(navigation.push).toHaveBeenCalledWith("/numbering/drawings");
  });
  it("keeps a denied permanent scope disabled and retains work discard eligibility", async () => {
    await render();
    fetchMock.mockResolvedValue(json({ error: "已有核准版本，不能永久刪除" }, 403));
    await openDelete();
    const radios = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map(item => item.disabled)).toEqual([false, true, true]);
    expect(container.textContent).toContain("已有核准版本，不能永久刪除");
    expect(calls("DELETE")).toHaveLength(0);
  });
});

it("A13/A20/A25 acquires only the selected part, reads its current draft and saves one combined command",async()=>{
  const fields={partName:"閥",materialLabel:"SUS304",colorLabel:"黑色",customSpecification:null,materialCode:null,
    colorCode:null,itemKind:"manufactured" as const,isUniversal:false,surfaceTreatment:null,variantNote:null};
  work.jointRows=["P01","P02"].map(number=>({partId:number,number,formal:fields,formalVersion:1,
    fields,editable:true,workId:number+"-work",rowVersion:1,relations:"",usage:[],attachmentChanges:[],additions:0,removals:0}));
  work.common={materialLabel:"SUS316",colorLabel:""};
  const base=fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url,init)=>{
    if(String(url).includes("/edit-sessions/part/"))return json({data:{owned:true,generation:7}});
    if(String(url).endsWith("/part-change-works/P02-work"))return json({data:{workId:"P02-work",entityId:"P02",rowVersion:8,
      payload:{...fields,materialLabel:"SUS316"}}});
    return base(url,init);
  });
  await render();
  expect(calls("POST")).toHaveLength(0);
  const edit=[...container.querySelectorAll("button")].filter(b=>b.textContent==="編輯料號");
  await act(async()=>edit[1].click());
  expect(String(calls("POST")[0][0])).toMatch(/part\/P02-work$/);
  expect(container.querySelector('[aria-label="P01品名"]')).toBeNull();
  expect(container.textContent).not.toContain("採用圖面值");
  const input=container.querySelector<HTMLInputElement>('[aria-label="P02品名"]')!;
  await act(async()=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"閥體");
    input.dispatchEvent(new Event("input",{bubbles:true}));
  });
  expect(container.textContent).toContain("材質 SUS304 → SUS316");
  await editNote("同案");
  await act(async()=>button("儲存").click());
  const patch=JSON.parse(String(calls("PATCH")[0][1]?.body));
  expect(patch.changeImpact.note).toBe("同案");
  expect(patch.jointEdits).toHaveLength(1);
  expect(patch.jointEdits[0]).toMatchObject({partId:"P02",rowVersion:8,fields:{partName:"閥體",materialLabel:"SUS316"},
    headers:{"x-pdm-edit-generation":"7"}});
});
