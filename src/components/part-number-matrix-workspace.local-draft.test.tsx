// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PartMatrixPayload } from "@/lib/part-number-matrix-contract";
import type { DraftFields } from "@/lib/pdm-local-draft";

const recovery = vi.hoisted(() => ({ current: null as any }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("./use-pdm-local-draft", () => ({ usePdmLocalDraft: (options: unknown) => {
  recovery.current = options;
  return { feedback: null, invalidated: false, clear: vi.fn() };
} }));
vi.mock("./part-maintenance-workspace-sections", () => ({ PartMaintenanceWorkspaceSections: () => null }));
vi.mock("./pdm-edit-page-frame", () => ({ PdmEditPageFrame: ({ children, actionDock, notice, error, onRetry, onReturn }: any) => <main>{notice}{error}<button data-workbench-return onClick={onReturn}>返回</button><button onClick={onRetry}>重讀</button>{children}{actionDock}</main> }));
import { PartNumberMatrixWorkspace } from "./part-number-matrix-workspace";

const payload: PartMatrixPayload = { partName: "原品名", itemKind: "manufactured", customSpecification: null, isUniversal: false, materialCode: "SUS", materialLabel: "不鏽鋼", colorCode: null, colorLabel: null, surfaceTreatment: null, variantNote: null };
function column(partId = "part-one", editable = true) {
  return { partId, partNumber: partId, sequenceNo: 1, formalRowVersion: 2, recordStatus: "Released", lifecycleIntent: "edit", canRequestRelease: false,
    handling: "owner", canEdit: editable, canSubmit: true, disabledReason: null, workId: `work-${partId}`, workRowVersion: 4, workOwner: { id: "owner" }, valueSource: "work", payload, formalPayload: payload, attachmentCount: 0, confirmedAttributes: [] };
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const matrix = () => json({ data: { root: { id: "root", code: "A0001" }, sourcePartId: "part-one", sourceRowKey: "row-one", columns: [column(), column("readonly", false)] }, meta: { contractToken: "server-command-token" } });
const key = (field: string, part = "part-one") => JSON.stringify([part, field]);
let container: HTMLDivElement, root: Root;
const fetcher = vi.fn<typeof fetch>();
beforeEach(() => {
  push.mockClear();
  vi.useFakeTimers(); vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", (input:RequestInfo | URL, init?:RequestInit) =>
    String(input).includes("/edit-sessions/part/") ? Promise.resolve(json({data:{editable:true,owned:init?.method==="POST" || init?.method==="PATCH",generation:4,rowVersion:4}})) : fetcher(input, init));
  fetcher.mockReset(); fetcher.mockImplementation(async (_input, init) => init?.method === "PATCH"
    ? json({ data: { workId: "work-part-one", rowVersion: 5, payload: JSON.parse(String(init.body)) } }) : matrix());
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); recovery.current = null; vi.useRealTimers(); vi.unstubAllGlobals(); });
async function render(partId = "part-one") { await act(async () => root.render(<PartNumberMatrixWorkspace partId={partId} workId={`work-${partId}`} />)); }
async function edit(value: string) {
  const field = container.querySelector<HTMLInputElement>('[aria-label="part-one partName"] input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const writes = () => fetcher.mock.calls.filter(([, init]) => init?.method === "PATCH" || init?.method === "POST");

it("uses the same item type labels and human-readable flags in read-only columns", async () => {
  await render();
  const values = [...container.querySelectorAll(".part-number-matrix-readonly-value")].map(item => item.textContent);
  expect(values).toContain("依圖製作件");
  expect(values).toContain("否");
  expect(values).not.toContain("manufactured");
});

it("leaves empty editable and read-only matrix fields blank", async () => {
  await render();
  const input = container.querySelector<HTMLInputElement>('[aria-label="part-one customSpecification"] input')!;
  expect(input.value).toBe("");
  expect(input.placeholder).toBe("");
  for (const key of ["customSpecification", "colorLabel", "surfaceTreatment", "variantNote"]) {
    expect(container.querySelector(`[aria-label="readonly ${key}"]`)?.textContent).toBe("");
  }
});

it("passes only editable text and persisted values to recovery and retains the 800ms If-Match autosave", async () => {
  await render();
  expect(Object.keys(recovery.current.fields)).toEqual(["partName", "customSpecification", "materialLabel", "colorLabel", "surfaceTreatment", "variantNote"].map(field => key(field)));
  expect(recovery.current.version).toContain('"work-part-one",2,4');
  expect(recovery.current.dirty).toBe(false);
  await edit("離線前品名");
  expect(recovery.current.fields[key("partName")]).toBe("離線前品名");
  expect(recovery.current.savedFields[key("partName")]).toBe("原品名");
  expect(recovery.current.dirty).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(799)); expect(writes()).toHaveLength(0);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(writes()).toHaveLength(1);
  expect(writes()[0][1]?.headers).toMatchObject({ "if-match": '"4"', "x-pdm-workbench-contract": "server-command-token", "x-pdm-edit-generation":"4" });
});

it("retries an expired token once for the same persisted version and the same command", async () => {
  await render();
  fetcher.mockResolvedValueOnce(json({error:{code:"WORKBENCH_CONTRACT_EXPIRED"}}, 409));
  fetcher.mockResolvedValueOnce(json({data:{columns:[column()]},meta:{contractToken:"fresh-token"}}));
  fetcher.mockResolvedValueOnce(json({data:{workId:"work-part-one",rowVersion:5,payload:{...payload,partName:"修改"}}}));
  await edit("修改");
  await act(async () => vi.advanceTimersByTimeAsync(800));
  const requests = writes().map(([,init]) => new Headers(init?.headers));
  expect(requests).toHaveLength(2);
  expect(requests[1].get("x-pdm-workbench-contract")).toBe("fresh-token");
  for (const header of ["idempotency-key","if-match","x-pdm-edit-generation","x-pdm-edit-token"]) {
    expect(requests[1].get(header)).toBe(requests[0].get(header));
  }
  expect(recovery.current.dirty).toBe(false);
});

it("does not retry or advance the baseline when a token refresh finds another saved version", async () => {
  await render();
  const newer = { ...column(), workRowVersion: 5, payload: { ...payload, partName: "同事已儲存" } };
  fetcher.mockImplementation(async (_url, init) => init?.method === "PATCH"
    ? json({error:{code:"WORKBENCH_CONTRACT_EXPIRED"}}, 409)
    : json({data:{columns:[newer]},meta:{contractToken:"new-token"}}));
  await edit("我的輸入");
  await act(async () => vi.advanceTimersByTimeAsync(800));
  expect(writes()).toHaveLength(1);
  expect(container.textContent).toContain("此料號已有新的儲存內容");
  expect(recovery.current.fields[key("partName")]).toBe("我的輸入");
  expect(recovery.current.savedFields[key("partName")]).toBe("原品名");
  expect(recovery.current.version).toContain('"work-part-one",2,4');
});

it("shows one lost-lock notice per Part and keeps all master fields when clearing a reconciled note", async () => {
  await render();
  const writeNote = async (value: string) => {
    const field = container.querySelector('textarea[aria-label="part-one variantNote"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  await writeNote("離線輸入");
  await act(async () => window.dispatchEvent(new Event("offline")));
  await act(async () => vi.advanceTimersByTimeAsync(900));
  expect(writes()).toHaveLength(0);
  expect(container.textContent?.match(/請取得編輯權後再儲存/g)).toHaveLength(1);
  const latest = { ...column(), workRowVersion: 7, payload: { ...payload, variantNote: "接手儲存" } };
  fetcher.mockResolvedValueOnce(json({data:{columns:[latest]},meta:{contractToken:"fresh-token"}}));
  const click = async (name: string) => act(async () => [...container.querySelectorAll("button")].find(el => el.textContent === name)!.click());
  await click("編輯");
  await click("目前已儲存：接手儲存");
  await writeNote("");
  await act(async () => vi.advanceTimersByTimeAsync(900));
  expect(writes()).toHaveLength(1);
  expect(JSON.parse(String(writes()[0][1]?.body))).toEqual(payload);
});

it("merges independent changes on takeover and waits for a choice on the same field", async () => {
  await render();
  await edit("我的新名稱");
  await act(async () => window.dispatchEvent(new Event("offline")));
  const latest = { ...column(), workRowVersion: 7, payload: { ...payload, partName: "同事的新名稱",
    materialCode: "Al", materialLabel: "鋁" } };
  fetcher.mockImplementation(async (_url, init) => init?.method === "PATCH"
    ? json({data:{workId:latest.workId,rowVersion:8,payload:JSON.parse(String(init.body))}})
    : json({data:{columns:[latest]},meta:{contractToken:"fresh-token"}}));
  const button = (label: string) => [...container.querySelectorAll("button")].find(el => el.textContent === label)!;
  await act(async () => button("編輯").click());
  expect(container.textContent).toContain("品名有修改");
  expect(button("目前已儲存：同事的新名稱")).toBeTruthy();
  await act(async () => vi.advanceTimersByTimeAsync(900));
  expect(writes()).toHaveLength(0);
  await act(async () => button("我的輸入：我的新名稱").click());
  await act(async () => vi.advanceTimersByTimeAsync(800));
  expect(writes()).toHaveLength(1);
  const [, init] = writes()[0];
  expect(init?.headers).toMatchObject({"if-match": '"7"', "x-pdm-workbench-contract":"fresh-token"});
  expect(JSON.parse(String(init?.body))).toMatchObject({partName:"我的新名稱",materialCode:"Al",materialLabel:"鋁"});
});

it("edits a second existing part only after explicitly acquiring its own lease", async () => {
  const leases: string[] = [];
  vi.stubGlobal("fetch", (url:RequestInfo | URL, init?:RequestInit) => {
    if (String(url).includes("/edit-sessions/part/")) {
      if (init?.method === "POST") leases.push(String(url));
      return Promise.resolve(json({data:{editable:true,owned:init?.method==="POST",generation:1,rowVersion:4}}));
    }
    return Promise.resolve(json({data:{root:{id:"root",code:"A"},sourcePartId:"part-one",sourceRowKey:"row",
      columns:[column(),column("second")]},meta:{contractToken:"server-command-token"}}));
  });
  await render();
  expect(leases).toEqual(["/api/pdm/edit-sessions/part/work-part-one"]);
  const second = [...container.querySelectorAll("thead th")].find(header => header.textContent?.includes("second"))!;
  await act(async () => [...second.querySelectorAll("button")].find(button => button.textContent === "編輯")!.click());
  expect(leases.at(-1)).toBe("/api/pdm/edit-sessions/part/work-second");
  expect(container.querySelector('[aria-label="second partName"] input')).not.toBeNull();
});
it("restores text through normal field rules and autosaves without restoring readonly or command fields", async () => {
  await render();
  const restored: DraftFields = { [key("partName")]: "恢復品名", [key("materialLabel")]: "鋁", [key("itemKind")]: "purchased", [key("partName", "readonly")]: "不能改", contractToken: "stale-token" };
  fetcher.mockImplementation(async (_input, init) => json({ data: { workId: "work-part-one", rowVersion: 5, payload: JSON.parse(String(init?.body)) } }));
  await act(async () => recovery.current.apply(restored));
  expect(container.textContent).toContain("已恢復文字草稿，將沿用自動儲存");
  await act(async () => vi.advanceTimersByTimeAsync(800));
  expect(writes()).toHaveLength(1);
  const body = JSON.parse(String(writes()[0][1]?.body));
  expect(body).toMatchObject({ partName: "恢復品名", materialLabel: "鋁", materialCode: null, itemKind: "manufactured" });
  expect(recovery.current.savedFields[key("partName")]).toBe("恢復品名");
  expect(recovery.current.dirty).toBe(false);
  expect(JSON.stringify(recovery.current.fields)).not.toContain("token");
});

it("retains unsaved recovery fields when ordinary autosave loses its connection", async () => {
  await render(); await edit("斷線文字");
  fetcher.mockImplementationOnce(async () => { throw new Error("fixture connection loss"); });
  await act(async () => vi.advanceTimersByTimeAsync(800));
  expect(container.textContent).toContain("fixture connection loss");
  expect(recovery.current.fields[key("partName")]).toBe("斷線文字");
  expect(recovery.current.savedFields[key("partName")]).toBe("原品名");
  expect(recovery.current.dirty).toBe(true);
});

it("does not enable a new record's recovery using the previous endpoint's fields", async () => {
  await render(); await edit("另一物件的文字");
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await render("part-two");
  expect(recovery.current.record).toContain("part-two");
  expect(recovery.current.enabled).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(writes()).toHaveLength(0);
  await act(async () => finish(matrix()));
  expect(recovery.current.enabled).toBe(true);
  expect(recovery.current.fields[key("partName")]).toBe("原品名");
});

it("cancels queued autosave and prevents late load data after invalidation", async () => {
  await render(); await edit("不能晚到儲存");
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "重讀")!.click());
  await act(async () => recovery.current.reset());
  await act(async () => finish(matrix()));
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(container.textContent).not.toContain("原品名"); expect(container.textContent).not.toContain("不能晚到儲存");
  expect(container.querySelector("table")).toBeNull(); expect(writes()).toHaveLength(0);
});

it.each([200, 409])("ignores a pending save after invalidation, including expired-token retry (%i)", async status => {
  await render(); await edit("上一位身分的文字");
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => vi.advanceTimersByTimeAsync(800));
  expect(writes()).toHaveLength(1);
  await act(async () => recovery.current.reset());
  await act(async () => finish(status === 200 ? json({ data: { workId: "work-part-one", rowVersion: 5, payload: { ...payload, partName: "遲到資料" } } }) : json({ error: { code: "WORKBENCH_CONTRACT_EXPIRED" } }, 409)));
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(fetcher).toHaveBeenCalledTimes(2); expect(container.querySelector("table")).toBeNull();
  expect(container.textContent).not.toContain("遲到資料");
});

async function clickButton(label: string) {
  const button = [...container.querySelectorAll("button")].find(item => item.textContent === label);
  expect(button).toBeDefined();
  await act(async () => button!.click());
}

it.each(["儲存並返回", "放棄修改並返回", "繼續編輯"])("pauses queued autosave until the user selects %s", async choice => {
  await render(); await edit("尚未儲存");
  await clickButton("返回");
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(writes()).toHaveLength(0);
  await clickButton(choice);
  expect(push).toHaveBeenCalledTimes(choice === "繼續編輯" ? 0 : 1);
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(writes()).toHaveLength(choice === "放棄修改並返回" ? 0 : 1);
});

it("stays on the part matrix with the entered value after save and return fails", async () => {
  await render(); await edit("需核對");
  await clickButton("返回");
  fetcher.mockImplementationOnce(async () => json({error:{message:"內容已變更"}},409));
  await clickButton("儲存並返回");
  expect(push).not.toHaveBeenCalled();
  expect(recovery.current.fields[key("partName")]).toBe("需核對");
  expect(container.textContent).toContain("內容已變更");
});

it("does not offer to discard an autosave already sent to the server", async () => {
  await render(); await edit("已送出");
  let finish!: (value: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => vi.advanceTimersByTimeAsync(800));
  await clickButton("返回");
  const dialog = () => container.querySelector("dialog")!;
  expect(dialog().textContent).toContain("正在確認儲存結果");
  expect(dialog().textContent).not.toContain("放棄修改");
  await act(async () => finish(json({data:{workId:"work-part-one",rowVersion:5,payload:{...payload,partName:"已送出"}}})));
  expect(dialog().textContent).toContain("修改已儲存");
  expect(dialog().textContent).not.toContain("放棄修改");
  await clickButton("確認返回");
  expect(writes()).toHaveLength(1);
  expect(push).toHaveBeenCalledExactlyOnceWith("/parts");
});

it("waits for in-flight autosave and saves only the newer input before returning", async () => {
  await render(); await edit("第一筆");
  let finish!: (value: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => vi.advanceTimersByTimeAsync(800));
  await edit("最後修改"); await clickButton("返回"); await clickButton("儲存並返回");
  expect(push).not.toHaveBeenCalled();
  await act(async () => finish(json({data:{workId:"work-part-one",rowVersion:5,payload:{...payload,partName:"第一筆"}}})));
  expect(writes().map(([,init]) => JSON.parse(String(init?.body)).partName)).toEqual(["第一筆","最後修改"]);
  expect(push).toHaveBeenCalledExactlyOnceWith("/parts");
});

it("saves immediately and keeps the same work open for the next edit", async () => {
  await render(); await edit("已確認名稱"); await clickButton("儲存");
  expect(writes()).toHaveLength(1);
  expect(push).not.toHaveBeenCalled();
  await edit("第二次修改"); await clickButton("儲存");
  expect(writes()[1][1]?.headers).toMatchObject({"if-match": '"5"', "x-pdm-edit-generation":"4"});
  await act(async () => vi.advanceTimersByTimeAsync(800));
  expect(writes()).toHaveLength(2);
});
