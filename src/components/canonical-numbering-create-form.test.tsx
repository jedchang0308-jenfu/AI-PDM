// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ owner: "actorA", push: vi.fn(), clear: vi.fn(), invalidated: false }));
vi.mock("./pdm-permission-provider", () => ({usePdmPermissions: () => ({allowsAction: () => true})}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: fixture.push }) }));
vi.mock("./use-pdm-local-draft", () => ({ usePdmLocalDraft: () => ({ owner: fixture.owner, invalidated: fixture.invalidated, feedback: null, isCurrent: () => !fixture.invalidated, clear: fixture.clear }) }));
import { observeService } from "@/lib/pdm-service-status";
import { CanonicalNumberingCreateForm } from "./canonical-numbering-create-form";
let root: Root, host: HTMLDivElement;
let post: ReturnType<typeof vi.fn<(url: string, options: RequestInit) => Promise<Response>>>;
let fetcher: ReturnType<typeof vi.fn<(url: string, options?: RequestInit) => Promise<Response>>>;
beforeEach(() => {
  vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("crypto",webcrypto); localStorage.clear(); fixture.owner="actorA";
  fixture.push.mockReset(); fixture.clear.mockReset(); fixture.invalidated = false;
  post = vi.fn();
  fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") return post(url, options);
    if (url.includes("append-policy")) return Response.json({ root: { rootCode: "A0054", coreName: "固定座" }, nextNumbers: { part: "A0054-P03", drawingM: "A0054-M03" } });
    if (url === "/api/numbering/roots/A0054") return Response.json({ root: { coreName: "固定座" }, drawingNumbers: [
      { drawingNumber: "A0054-M01", purposeCode: "M", recordStatus: "draft" }, { drawingNumber: "A0054-M02", purposeCode: "M", recordStatus: "draft" },
      { drawingNumber: "A0054-R01", purposeCode: "R", recordStatus: "draft" }, {drawingNumber:"A0054-M99",purposeCode:"M",recordStatus:"Obsolete"}] });
    if (url.includes("series-codes")) return Response.json({ seriesCodeOptions: [] });
    const params = new URL(url, "http://localhost").searchParams;
    return Response.json({ estimated: true, content: params.get("content"), purposeCode: params.get("purposeCode"), root: "A0001", part: params.get("content") === "drawing" ? null : "A0001-P01", drawing: params.get("content") === "part" ? null : "A0001-M01" });
  });
  vi.stubGlobal("fetch", fetcher);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
async function mount(existing = false) { await act(async () => root.render(<CanonicalNumberingCreateForm initialGoal={existing ? "part" : "guided"} initialRoot={existing ? "A0054" : ""} initialFrom="drawing" />)); }
// React does not await the async handler behind onSubmit. Keep external work
// (Web Crypto, storage locks and fetch) inside act until the expected UI transition.
async function waitForSubmission(done: () => boolean) {
  const deadline = performance.now() + 2000;
  while (!done()) {
    if (performance.now() >= deadline) throw new Error("Numbering submission did not reach the expected state");
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  }
}

async function submit() {
  await act(async () => {
    host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await waitForSubmission(() => !host.querySelector('button[type="submit"] [role="status"]'));
}
async function input(label: string, value: string) {
  const target = (label === "品名" ? host.querySelector<HTMLLabelElement>(".canonical-create-confirmed-name") : [...host.querySelectorAll("label")].find(item => item.textContent?.startsWith(label)))!;
  const field = (target.control ?? target.querySelector("input,select")) as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(field.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(field, value); field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
}
it("returns a newly allocated Part to the BOM configuration and selected component", async () => {
  await act(async()=>root.render(<CanonicalNumberingCreateForm initialGoal="part" initialFrom="part"
    returnTo="/numbering/assembly-boms/workspace?workId=work&packageId=package&configuration=Default&node=bolt"/>));
  await input("主要名詞","螺絲");
  await input("品名","螺絲");
  post.mockResolvedValue(Response.json({root:{rootCode:"A0001"},partNumber:{id:"new-part",partNumber:"A0001-P01"}}));
  await submit();
  const destination=new URL(fixture.push.mock.calls[0][0],"https://pdm.local");
  expect(destination.pathname).toBe("/numbering/assembly-boms/workspace");
  expect(destination.searchParams.get("node")).toBe("bolt");
  expect(destination.searchParams.get("createdPart")).toBe("new-part");
  expect(destination.searchParams.get("configuration")).toBe("Default");
});
it("drawing-only naming keeps series and shared choices when toggling Part creation", async () => {
  await mount();
  await input("主要名詞", "馬達");
  const series = host.querySelector<HTMLInputElement>('input[list]')!;
  const shared = [...host.querySelectorAll('label')].find(label => label.textContent?.trim() === "共用件")!.querySelector('input')!;
  await input("系列代號", "JF");
  await act(async () => host.querySelectorAll<HTMLInputElement>('input[name="includePart"]')[1].click());
  expect(series.disabled).toBe(false); expect(series.value).toBe("JF"); expect(shared.disabled).toBe(false);
  expect(host.querySelector('.canonical-create-suggestion strong')?.textContent).toBe("馬達_JF");
  await act(async () => shared.click());
  expect(shared.checked).toBe(true); expect(series.disabled).toBe(true); expect(series.placeholder).toBe("共用件不分系列");
  await act(async () => host.querySelectorAll<HTMLInputElement>('input[name="includePart"]')[0].click());
  expect(shared.checked).toBe(true); expect(series.disabled).toBe(true);
  await act(async () => shared.click());
  expect(series.disabled).toBe(false); expect(series.value).toBe("JF");
  await act(async () => host.querySelectorAll<HTMLInputElement>('input[name="includePart"]')[1].click());
  await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent === "套用此品名")!.click());
  post.mockResolvedValue(Response.json({ root: { rootCode: "A0001" }, drawingNumber: { drawingNumber: "A0001-M01" }, drawingWork: { drawingId: "d", workId: "w" } }));
  await submit();
  expect(JSON.parse(String(post.mock.calls[0][1].body))).toMatchObject({ coreName: "馬達_JF", drawingOnly: true });
});
it("a changed naming suggestion preserves the confirmed name until explicitly reapplied", async () => {
  await mount(); await input("主要名詞", "馬達"); await input("系列代號", "JF");
  await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent === "套用此品名")!.click());
  const confirmed = host.querySelector<HTMLInputElement>('.canonical-create-confirmed-name input')!;
  await input("系列代號", "AB");
  expect(confirmed.value).toBe("馬達_JF"); expect(host.textContent).toContain("與目前建議不同");
  await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent === "更新為建議品名")!.click());
  expect(confirmed.value).toBe("馬達_AB"); expect(host.textContent).not.toContain("與目前建議不同");
});
it("defaults to manufactured with Part; only applicable answers affect the request and no similarity request runs", async () => {
  await mount(); expect(host.querySelector<HTMLInputElement>('input[name="includePart"][checked]')?.value).toBe("on");
  await input("主要名詞", "固定座"); await input("品名", "固定座");
  expect(host.querySelector('button[type="submit"]')?.textContent).toBe("建立");
  await act(async () => (host.querySelectorAll<HTMLInputElement>('input[name="includePart"]')[1]).click());
  expect(host.querySelector('button[type="submit"]')?.textContent).toBe("建立");
  post.mockResolvedValue(Response.json({ root: { rootCode: "A0001" }, drawingNumber: { drawingNumber: "A0001-M01" }, drawingWork: { drawingId: "d", workId: "w" } }, { status: 201 }));
  const digest = webcrypto.subtle.digest.bind(webcrypto.subtle);
  const slowDigest = vi.spyOn(webcrypto.subtle, "digest").mockImplementationOnce(async (algorithm, data) => {
    await new Promise(resolve => setTimeout(resolve, 60));
    return digest(algorithm, data);
  });
  try {
    await submit();
    expect(post).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(post.mock.calls[0][1].body))).toMatchObject({ drawingOnly: true, drawingPurposeCode: "M" });
  } finally { slowDigest.mockRestore(); }
  expect(fixture.push).toHaveBeenCalledWith(expect.stringContaining("/d/workspace?workId=w"));
  expect(fetcher.mock.calls.some(([url]) => url.includes("duplicate-check"))).toBe(false);
});
it("selected M02 is explicit, Reference is absent, and blank never auto-selects M01", async () => {
  await mount(true); const select = host.querySelector("select")!;
  expect(select.value).toBe(""); expect(select.textContent).not.toContain("R01"); expect(select.textContent).not.toContain("M99");
  await input("製造圖", "A0054-M02");
  expect(host.textContent).toContain("將連結：A0054-M02");
  post.mockResolvedValue(Response.json({ root: { rootCode: "A0054" }, partNumber: { partNumber: "A0054-P03" }, partRowKey: "row-actual" }, { status: 201 }));
  await submit(); expect(JSON.parse(String(post.mock.calls[0][1].body))).toMatchObject({ linkDrawingNumber: "A0054-M02", linkRelationType: "primary_manufacturing" });
  expect(fixture.push).toHaveBeenCalledWith("/parts?query=A0054-P03&detail=row-actual");
});
it("unknown write freezes fields and reuses the exact key/body even after a later denial", async () => {
  await mount(true);
  post.mockRejectedValueOnce(new Error("lost response")).mockResolvedValueOnce(Response.json({ error: "denied" }, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ root: { rootCode: "A0054" }, partNumber: { partNumber: "A0054-P03" } }));
  await submit(); expect(host.querySelector("fieldset:disabled")).not.toBeNull();
  await submit(); expect(host.querySelector("fieldset:disabled")).not.toBeNull();
  await submit(); expect(post.mock.calls).toHaveLength(3);
  for (const [path, lookup] of post.mock.calls.slice(1)) {
    expect(path).toBe("/api/numbering/receipt");
    expect(new Headers(lookup.headers).get("x-pdm-numbering-endpoint")).toBe(post.mock.calls[0][0]);
    expect(new Headers(lookup.headers).get("idempotency-key")).toBe(new Headers(post.mock.calls[0][1].headers).get("idempotency-key"));
    expect(lookup.body).toBe(post.mock.calls[0][1].body);
  }
  expect(fixture.clear).toHaveBeenCalledTimes(1);
});
it("a definitive validation rejection preserves text and allows correction", async () => {
  await mount(true); post.mockResolvedValue(Response.json({ error: "ROOT_LOCKED" }, { status: 409 })); await submit();
  expect(host.querySelector("fieldset:disabled")).toBeNull(); expect(host.textContent).toContain("目前不可追加"); expect(fixture.clear).not.toHaveBeenCalled();
});
it.each([{purchased:false,reference:false,label:"建立料件及製造圖",purpose:"M"},
  {purchased:true,reference:false,label:"建立料件",purpose:undefined},
  {purchased:true,reference:true,label:"建立料件及參考圖",purpose:"R"}])("$label has the exact applicable payload and opens the new Part", async scenario => {
  await mount();
  if(scenario.purchased) {
    await act(async () => host.querySelectorAll<HTMLInputElement>('input[name="includePart"]')[1].click());
    await input("料件類型","purchased");
    expect(host.querySelector('input[name="includePart"]')).toBeNull();
    if(scenario.reference) {
      await act(async () => host.querySelectorAll<HTMLInputElement>('input[name="includeReferenceDrawing"]')[0].click());
      await input("參考圖用途","供應商尺寸");
    }
  }
  await input("主要名詞","軸承");await input("品名","軸承");expect(host.querySelector('button[type="submit"]')?.textContent).toBe("建立");
  post.mockResolvedValue(Response.json({root:{rootCode:"A0001"},partNumber:{partNumber:"A0001-P01"},partRowKey:"part-row"}));
  await submit();const body=JSON.parse(String(post.mock.calls[0][1].body));
  expect(body.itemKind).toBe(scenario.purchased?"purchased":"manufactured");expect(body.drawingRequested).toBe(!scenario.purchased||scenario.reference);
  expect(body.drawingPurposeCode).toBe(scenario.purpose);expect(body.drawingOnly).toBeUndefined();
  expect(fixture.push).toHaveBeenCalledWith("/parts?query=A0001-P01&detail=part-row");
});
it("synchronous double submit sends only one command",async()=>{
  await mount(true);let acknowledge!:(response:Response)=>void;
  post.mockImplementation(()=>new Promise(resolve=>{acknowledge=resolve;}));
  await act(async()=>{const form=host.querySelector('form')!;form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});
  await waitForSubmission(() => post.mock.calls.length > 0);
  expect(post).toHaveBeenCalledTimes(1);
  await act(async()=>acknowledge(Response.json({root:{rootCode:"A0054"},partNumber:{partNumber:"A0054-P03"}})));
  expect(fixture.push).toHaveBeenCalledTimes(1);
});
it("question buttons do not steal the label from their input or select",async()=>{
  await mount();
  for(const prefix of ['料件類型','品名尾碼']){
    const label=[...host.querySelectorAll('label')].find(label=>label.textContent?.startsWith(prefix))!;
    expect(label.control).toBe(label.querySelector('select,input'));expect(label.control?.tagName).not.toBe('BUTTON');
  }
});
it("an account change cannot retry an unknown command as a different actor",async()=>{
  await mount(true);post.mockRejectedValue(new Error('unknown'));
  await submit();expect(post).toHaveBeenCalledTimes(1);fixture.invalidated=true;
  await mount(true);await submit();expect(post).toHaveBeenCalledTimes(1);expect(host.textContent).toContain('登入身分已變更');
});

it("queries the original receipt after a lost reply and never posts another allocation", async () => {
  await mount(true);
  post.mockRejectedValueOnce(new TypeError("lost")).mockResolvedValueOnce(Response.json({}, {status:409}))
    .mockResolvedValueOnce(Response.json({root:{rootCode:"A0054"},partNumber:{partNumber:"A0054-P03"}}));
  await submit(); await submit();
  expect(fixture.push).not.toHaveBeenCalled();
  await submit();
  expect(post.mock.calls.map(([path]) => path)).toEqual(["/api/numbering/roots/A0054/parts","/api/numbering/receipt","/api/numbering/receipt"]);
  expect(new Set(post.mock.calls.map(([,init]) => new Headers(init.headers).get("idempotency-key"))).size).toBe(1);
  expect(fixture.push).toHaveBeenCalledTimes(1);
});

it("disables allocation during read-only operation without dropping edits or replaying", async () => {
  await mount();
  await input("主要名詞","螺絲");
  await input("品名","螺絲");
  const button = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const field = host.querySelector<HTMLInputElement>('.canonical-create-confirmed-name input')!;
  expect(button.disabled).toBe(false);
  let stop!: () => void;
  fetcher.mockResolvedValueOnce(Response.json({version:1,state:"degraded",scope:"writes",eventId:"t",
    updatedAt:new Date(),expiresAt:new Date(Date.now()+60000)}));
  await act(async () => {stop = observeService(()=>{});});
  try {
    expect(button.disabled).toBe(true);
    expect(field.value).toBe("螺絲");
  } finally {
    fetcher.mockResolvedValueOnce(Response.json({version:1,state:"ready",scope:"all",eventId:"t",
      updatedAt:new Date(),expiresAt:new Date(Date.now()+60000)}));
    await act(async () => {window.dispatchEvent(new Event("pdm-service-check"));});
    stop();
  }
  expect(button.disabled).toBe(false);
  expect(field.value).toBe("螺絲");
  expect(post).not.toHaveBeenCalled();
});

it("reopens a lost allocation after a failed receipt read, isolated from another actor", async () => {
  const reopen = async () => {
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount(true);
  };
  await mount(true);
  post.mockRejectedValueOnce(new Error("lost write response"))
    .mockRejectedValueOnce(new Error("lost receipt response"))
    .mockResolvedValueOnce(Response.json({root:{rootCode:"A0054"},partNumber:{partNumber:"A0054-P03"}}));
  await submit();
  await submit();
  expect(fixture.push).not.toHaveBeenCalled();
  const key = new Headers(post.mock.calls[0][1].headers).get("idempotency-key")!;
  expect(JSON.stringify(localStorage)).not.toMatch(/actorA|A0054|固定座/);
  fixture.owner = "actorB";
  await reopen();
  expect(host.textContent).not.toContain(key);
  expect(post).toHaveBeenCalledTimes(2);
  fixture.owner = "actorA";
  await reopen();
  expect(post).toHaveBeenCalledTimes(2);
  await submit();
  expect(post.mock.calls.map(([path])=>path)).toEqual(["/api/numbering/roots/A0054/parts","/api/numbering/receipt","/api/numbering/receipt"]);
  expect(new Headers(post.mock.calls[2][1].headers).get("idempotency-key")).toBe(key);
  expect(post.mock.calls[2][1].body).toBe(post.mock.calls[0][1].body);
  expect(fixture.push).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(localStorage)).not.toContain(key);
});

it("refuses to allocate if the browser cannot retain the tracking key", async () => {
  await mount(true);
  const save = vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw Error("storage full");});
  try {
    await submit();
    expect(host.textContent).toContain("尚未送出");
    expect(post).not.toHaveBeenCalled();
    expect(host.querySelector("fieldset:disabled")).toBeNull();
  } finally { save.mockRestore(); }
});

it("uses the observed receipt when a sibling finishes before this form checks", async () => {
  await mount(true);
  post.mockRejectedValueOnce(new Error("lost"));
  await submit();
  const key = new Headers(post.mock.calls[0][1].headers).get("idempotency-key")!;
  await act(async () => root.unmount());
  root = createRoot(host);
  await mount(true);
  await vi.waitFor(()=>expect(host.textContent).toContain(key));
  const slot = localStorage.key(0)!;
  await act(async () => {
    localStorage.removeItem(slot);
    window.dispatchEvent(new StorageEvent("storage",{key:slot,newValue:null,oldValue:key}));
  });
  post.mockResolvedValueOnce(Response.json({root:{rootCode:"A0054"},partNumber:{partNumber:"A0054-P03"}}));
  await submit();
  expect(post.mock.calls[1][0]).toBe("/api/numbering/receipt");
  expect(new Headers(post.mock.calls[1][1].headers).get("idempotency-key")).toBe(key);
});

it("tracks the active required fields without submitting or counting optional input", async () => {
  await mount();
  const progress = () => host.querySelector(".jf-pill")?.textContent;
  expect(progress()).toContain("0 / 2");
  await input("主要名詞", "軸承");
  expect(progress()).toContain("1 / 2");
  await input("品名", "軸承");
  expect(progress()).toContain("任務完成");
  await input("規格／特性", "測試規格");
  expect(host.querySelector(".jf-message")?.textContent).toContain("謝謝");
  await input("料件類型", "purchased");
  const choices = host.querySelectorAll<HTMLInputElement>('input[name="includeReferenceDrawing"]');
  await act(async () => choices[0].click());
  expect(progress()).toContain("2 / 3");
  expect(host.querySelectorAll('input[data-task-field="pending"]')).toHaveLength(1);
  await act(async () => choices[1].click());
  expect(progress()).toContain("任務完成");
  await input("主要名詞", "  ");
  expect(progress()).toContain("1 / 2");
  expect(post).not.toHaveBeenCalled();
});

it("counts only the required reason for a fixed existing root", async () => {
  fetcher.mockImplementation(async (url: string) => url.includes("append-policy")
    ? Response.json({ root: {rootCode:"A0054", coreName:"固定座"}, reasonRequired:true, nextNumbers:{} })
    : Response.json({drawingNumbers:[]}));
  await mount(true);
  expect(host.querySelector(".jf-pill")?.textContent).toContain("0 / 1");
  await input("追加原因","試製");
  expect(host.querySelector(".jf-pill")?.textContent).toContain("任務完成");
});
