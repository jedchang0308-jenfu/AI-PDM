// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { observeService } from "@/lib/pdm-service-status";
import type { BomView } from "@/lib/independent-bom/contract";

const state = vi.hoisted(() => ({ canEdit: true, headers: vi.fn(() => ({ "x-pdm-edit-token": "token" })), lose: vi.fn(), release: vi.fn(async () => true), acquire: vi.fn(async () => true), push: vi.fn() }));
vi.mock("@/components/pdm-permission-provider", () => ({ usePdmPermissions: () => ({ state: { kind: "ready" }, allowsAction: (action: string) => action === "numbering.create" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@/components/use-workbench-edit-session", () => ({ useWorkbenchEditSession: () => ({ canEdit: state.canEdit,
  phase: state.canEdit ? "editing" : "viewing", acquisition: 1, status: { rowVersion: 1, editor: state.canEdit ? null : { name: "乙工程師" } },
  headers: state.headers, lose: state.lose, release: state.release, acquire: state.acquire }) }));
import { IndependentBomWorkspace } from "@/components/independent-bom-workspace";
import { IndependentBomAssemblyEntry } from "@/components/independent-bom-assembly-entry";

const basis: BomView = { bomId: "bom", selector: { kind: "work", id: "work" }, label: "0.1", status: "editing", rowVersion: 1,
  readonly: false, openingRevisionId: null, workKind: "draft", rights: { edit: true, create: true, submit: false, review: false, publish: false },
  payload: { version: 1, mother: { partId: "mother", number: "A0054-P01", name: "母件", status: "Released" }, source: null, sourceDecisions: [], noChildrenConfirmed: false,
    lines: [{ id: "oil", parentId: null, partId: "part", number: "A0033-P01", name: "潤滑脂", partStatus: "Released", quantity: "2", unit: "g", included: true, origin: "manual", sourceKey: null }] } };
let root: Root, container: HTMLDivElement, fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks(); state.canEdit = true; vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fetcher = vi.fn(async (_url, init) => new Response(JSON.stringify({ data: init?.method === "PATCH"
    ? { rowVersion: 2, payload: { ...basis.payload, lines: [{ ...basis.payload.lines[0], quantity: "4" }] } } : basis }), { status: 200 }));
  vi.stubGlobal("fetch", fetcher); container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
async function open() {
  await act(async () => root.render(<IndependentBomWorkspace bomId="bom" selector={{ kind: "work", id: "work" }} />));
  const button = container.querySelector<HTMLButtonElement>('[data-bom-key="oil"] button'); expect(button).not.toBeNull();
  await act(async () => button!.click());
}
it.each([200,409])("opens editable assembly lines before any write and saves the exact preview once (status=%s)",async status=>{
  state.canEdit = false;
  const selection = {packageId:"pkg",configuration:"預設"};
  const mother = {...basis.payload.mother,number:"A0053-P01"};
  const lines = ["A0029-P01","A0033-P01"].map((number,i)=>({...basis.payload.lines[0],id:String(i),partId:"p"+i,number,quantity:String(i+1),unit:"EA",origin:"cad",sourceKey:"k"+i}));
  const preview = {...basis.payload,mother,lines,source:{...selection,candidates:lines.map(line=>({...line,key:line.sourceKey,matchBasis:"confirmed_reference",sourceKind:"part_attachment"}))}};
  fetcher.mockImplementation(async(url,init)=>{
    if (url.includes("assembly-entry")) return Response.json({data:{selection,configurations:["預設"],sourceReady:true,rights:basis.rights,
      suggestedMotherId:mother.partId,motherBasis:"unique_manufacturing",mothers:[{part:mother,bom:null}],preview,sourceToken:"snapshot"}});
    if (init?.method==="POST") return status===409 ? Response.json({error:{message:"組態已變更"}},{status}) : Response.json({data:{bomId:"bom",workId:"work"}});
    return Response.json({data:basis});
  });
  const back = vi.fn();
  await act(async()=>root.render(<IndependentBomAssemblyEntry {...selection} configurations={["預設"]} onConfigurationChange={vi.fn()} onBack={back}/>));
  expect(container.textContent).toContain("依唯一製造關聯帶入母件");
  expect(container.textContent).toContain("料號附件");
  expect(container.textContent).not.toMatch(/送出審核|歷史版本|建立用料 BOM/);
  for (const line of lines) expect(container.textContent).toContain(line.number);
  await act(async()=>container.querySelector<HTMLButtonElement>('[data-bom-key="1"] button')!.click());
  const input = container.querySelector<HTMLInputElement>('[data-bom-field="quantity"]')!;
  expect(input.value).toBe("2");
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"4");input.dispatchEvent(new Event("input",{bubbles:true}));});
  const clickButton = (label:string)=>act(async()=>[...container.querySelectorAll("button")].find(b=>b.textContent===label)!.click());
  await clickButton("返回組立圖");
  expect(back).not.toHaveBeenCalled();
  await clickButton("繼續編輯");
  expect(fetcher).toHaveBeenCalledTimes(1);
  await clickButton("儲存");
  const writes=fetcher.mock.calls.filter(([,init])=>init?.method==="POST");
  expect(writes).toHaveLength(1);
  expect(writes[0][0]).toBe("/api/pdm/boms");
  expect(JSON.parse(writes[0][1].body)).toEqual({motherPartId:mother.partId,source:selection,sourceToken:"snapshot",
    lines:[lines[0],{...lines[1],quantity:"4"}],noChildrenConfirmed:false});
  if(status===409) {
    expect(container.textContent).toContain("組態已變更");
    expect(container.querySelector<HTMLInputElement>('[data-bom-field="quantity"]')?.value).toBe("4");
    expect(fetcher).toHaveBeenCalledTimes(2);
  } else expect(fetcher.mock.calls.some(([url])=>url==="/api/pdm/boms/bom?kind=work&id=work")).toBe(true);
});
it.each([true,false])("shows the pinned evidence and saves only the retained automatic matches (keep=%s)",async keep=>{
  const line={...basis.payload.lines[0],origin:"cad",sourceKey:"pin",unit:"EA"};
  const source={revisionLabel:"0.1",configuration:"預設",candidates:[{...line,key:"pin",parentKey:null,matchBasis:"confirmed_reference",sourceKind:"part_attachment"}]};
  const payload={...basis.payload,lines:[line],source};
  fetcher.mockImplementation(async(url,init)=>Response.json({data:url.endsWith("/cad")?{source,sourceToken:"s"}:
    init?.method==="PATCH"?{rowVersion:2,payload:{...payload,lines:JSON.parse(init.body).lines}}:{...basis,payload,autoFilledLineIds:["oil"]}}));
  await open();
  expect(container.textContent).toContain("已帶入 1 列料號，尚未儲存");
  expect(container.textContent).toContain("料號依據：料號附件");
  expect(fetcher.mock.calls.every(([,init])=>!init?.method)).toBe(true);
  const button=(name:string)=>[...container.querySelectorAll("button")].find(b=>b.textContent===name)!;
  if(!keep){
    await act(async()=>button("清除料號").click());
    expect(container.textContent).not.toContain("料號依據：料號附件");
  }
  await act(async()=>button("儲存").click());
  const patches=fetcher.mock.calls.filter(([,init])=>init?.method==="PATCH");
  expect(patches).toHaveLength(1);
  const body=JSON.parse(patches[0][1].body);
  expect(body.autoFilledLineIds).toEqual(keep?["oil"]:[]);
  expect(body.lines[0]).toMatchObject({quantity:"2",unit:"EA",partId:keep?"part":null});
  expect(container.textContent).toContain("已儲存");
});
it("explains forbidden BOM access without suggesting a retry or showing content", async () => {
  fetcher.mockResolvedValue(new Response(JSON.stringify({ code: "forbidden" }), { status: 403 }));
  await act(async () => root.render(<IndependentBomWorkspace bomId="bom" selector={{ kind: "work", id: "work" }} />));
  expect(container.textContent).toContain("無權查看此 BOM");
  expect(container.textContent).not.toMatch(/重試|A0054-P01|儲存/);
});
it("links a frozen component number to the current part drawer while showing its historical name", async () => {
  const selector = { kind: "revision", id: "released" } as const;
  const href = "/parts?detail=cw_70c35d69-a4b9-4926-9876-adfc3b4b8442";
  fetcher.mockImplementation(async () => Response.json({ data: { ...basis, selector, readonly: true,
    status: "formal", currentPartLinks: { part: href } } }));
  await act(async () => root.render(<IndependentBomWorkspace bomId="bom" selector={selector} />));
  await act(async () => container.querySelector<HTMLButtonElement>('[data-bom-key="oil"] button')!.click());
  const detail = container.querySelector("aside")!;
  const link = detail.querySelector("h2 a");
  expect(link?.textContent).toBe("A0033-P01");
  expect(link?.getAttribute("href")).toBe(href);
  expect(link?.getAttribute("target")).toBe("_blank");
  expect(detail.textContent).toContain("潤滑脂");
  expect(container.querySelector("[data-bom-root] a")).toBeNull();
});
it("shows the current mother's release status at the review root and preserves its submission status", async () => {
  const selector = { kind: "review", id: "review-id" } as const;
  const mother = { ...basis.payload.mother, status: "Draft" };
  fetcher.mockImplementation(async () => Response.json({ data: { ...basis, selector, readonly: true,
    status: "reviewing", reviewId: selector.id, purpose: "research", reviewAttempt: 1, payload: { ...basis.payload, mother },
    review: { currentAttempt: 1, attempts: [{ attempt: 1, actor_name: "工程師" }], opinions: [], comparison: null,
      currentParts: [{ ...mother, status: "Released" }], cadAfterSubmission: { available: true, changes: [] } } } }));
  await act(async () => root.render(<IndependentBomWorkspace bomId="bom" selector={selector} />));
  const rootNode = container.querySelector("[data-bom-root]")!;
  expect(rootNode.querySelector("summary")?.textContent).toBe("已發行");
  expect(rootNode.querySelector("details")?.textContent).toContain("送審時：尚未發行");
  expect(rootNode.textContent).not.toContain("母件料號尚未發行");
});
it("keeps editing after an acknowledged save instead of treating its own version as a takeover", async () => {
  await open();
  const input = container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!; expect(input.value).toBe("2");
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "4"); input.dispatchEvent(new Event("input", { bubbles: true })); });
  const save = [...container.querySelectorAll("button")].find(button => button.textContent === "儲存")!;
  expect(container.querySelector(".workbench-save-state")?.textContent).toBe("尚未儲存");
  expect(save.disabled).toBe(false); await act(async () => save.click());
  expect(container.querySelector(".workbench-save-state")?.textContent).toBe("已儲存");
  expect(fetcher.mock.calls.filter(call => call[1]?.method !== "PATCH")).toHaveLength(1);
  expect(container.textContent).not.toContain("同一欄位有修改"); expect(input.value).toBe("4"); expect(save.disabled).toBe(true);
  expect(state.release).not.toHaveBeenCalled(); expect(state.push).not.toHaveBeenCalled();
});
it("shows the current editor and disables fields when another page owns the lease", async () => {
  state.canEdit = false; await open();
  expect(container.textContent).toContain("乙工程師 正在編輯");
  expect(container.querySelector('input[inputmode="decimal"]')?.closest("fieldset")?.disabled).toBe(true);
  expect([...container.querySelectorAll("button")].some(button => button.textContent === "儲存")).toBe(false);
  expect(fetcher.mock.calls.every(call => !call[1]?.method)).toBe(true);
});
it("keeps the selected subtree out of the parent picker, including hidden descendants", async () => {
  const line = basis.payload.lines[0];
  const lines = [
    line, { ...line, id: "grandchild", parentId: "child", included: false },
    { ...line, id: "child", parentId: "oil" }, { ...line, id: "other" },
    { ...line, id: "orphan", parentId: "removed" }
  ];
  fetcher.mockImplementation(async () => Response.json({ data: { ...basis, payload: { ...basis.payload, lines } } }));
  await act(async () => root.render(<IndependentBomWorkspace bomId="bom" selector={{ kind: "work", id: "work" }} />));
  const select = (id: string) => act(async () => container.querySelector<HTMLButtonElement>(`[data-bom-key="${id}"] [data-select]`)!.click());
  const options = () => [...container.querySelectorAll<HTMLOptionElement>('select[data-bom-field="parentId"] option')].map(option => option.value);
  await select("oil");
  expect(options()).toEqual(["", "other", "orphan"]);
  await select("child");
  expect(options()).toEqual(["", "oil", "other", "orphan"]);
  await select("orphan");
  expect(options()).toEqual(["", "removed", "oil", "grandchild", "child", "other"]);
});
it("keeps unsaved changes across selection and clears them when the original value is restored", async () => {
  await open();
  async function quantity(value: string) {
    const input = container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  await quantity("4");
  const toggle = () => act(async () => container.querySelector<HTMLButtonElement>('[data-bom-key="oil"] [data-select]')!.click());
  await toggle();
  await toggle();
  expect(container.querySelector(".workbench-save-state")?.textContent).toBe("尚未儲存");
  await quantity("2");
  expect(container.querySelector(".workbench-save-state")?.textContent).toBe("已儲存");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("adds manual material to its selected parent or directly to the mother", async () => {
  await open();
  const click = async (label: string) => {
    const button = [...container.querySelectorAll("button")].find(item => (item.getAttribute("aria-label") || item.textContent) === label);
    expect(button).toBeDefined();
    await act(async () => button!.click());
  };
  expect([...container.querySelectorAll("aside button")].some(button => button.textContent === "加入用料")).toBe(true);
  await click("加入用料");
  await click("關閉明細");
  await click("加入用料");
  await click("儲存");
  const saved = fetcher.mock.calls.find(([,init]) => init?.method === "PATCH")!;
  const lines = JSON.parse(saved[1].body).lines;
  expect(lines).toHaveLength(3);
  expect(lines[1]).toMatchObject({ parentId: "oil", origin: "manual" });
  expect(lines[2]).toMatchObject({ parentId: null, origin: "manual" });
});
it("returns to the unnumbered row and matches the newly created part without losing local edits", async () => {
  const original = { ...basis.payload.lines[0], partId: null, number: null, partStatus: null };
  const unresolved = { ...basis, rights: { ...basis.rights, submit: true }, payload: { ...basis.payload, lines: [original] } };
  let created = false;
  fetcher.mockImplementation(async (url, init) => {
    if (String(url).startsWith("/api/numbering/search?")) return Response.json({results: created
      ? [{entityId:"new-part", displayCode:"P001", displayName:"潤滑脂", recordStatus:"Released"},
         ...["Obsolete","Merged","Cancelled"].map(status => ({entityId:status, displayCode:"P-INVALID", displayName:status, recordStatus:status}))] : []});
    if (init?.method === "PATCH") return Response.json({data:{rowVersion:2,payload:{...unresolved.payload,lines:JSON.parse(init.body).lines}}});
    return Response.json({data:unresolved});
  });
  await open();
  expect(container.querySelector('[data-bom-key="oil"] [data-select]')?.textContent).toContain("待指定料號");
  await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "送出審核")!.click());
  expect(container.textContent).toContain("待指定料號");
  const link = container.querySelector<HTMLAnchorElement>("a[data-canonical-numbering-create]")!;
  expect(link.pathname).toBe("/numbering/create");
  expect(link.target).toBe("_blank");
  const write = async (selector: string, value: string) => {
    const field = container.querySelector<HTMLInputElement>(selector)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
      field.dispatchEvent(new Event("input", {bubbles:true}));
    });
  };
  vi.useFakeTimers();
  try {
    await write('input[inputmode="decimal"]', "2.5");
    await write('input[aria-label="查找料號"]', "潤滑脂");
    await act(async () => vi.advanceTimersByTimeAsync(201).then(() => {}));
    expect(fetcher.mock.calls.filter(([url]) => String(url).startsWith("/api/numbering/search?"))).toHaveLength(1);
    created = true;
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    await act(async () => vi.advanceTimersByTimeAsync(201).then(() => {}));
    expect(container.textContent).not.toContain("P-INVALID");
    await act(async () => [...container.querySelectorAll("button")].find(b => b.textContent === "P001 潤滑脂")!.click());
  } finally { vi.useRealTimers(); }
  expect(container.textContent).not.toContain("待指定料號");
  expect(state.release).not.toHaveBeenCalled();
  expect(fetcher.mock.calls.every(([,init]) => !init?.method)).toBe(true);
  await act(async () => [...container.querySelectorAll("button")].find(b => b.textContent === "儲存")!.click());
  const saved = fetcher.mock.calls.find(([,init]) => init?.method === "PATCH")!;
  expect(JSON.parse(saved[1].body).lines).toEqual([{...original, partId:"new-part", number:"P001", quantity:"2.5"}]);
});
it("focuses the missing field, then locates the next field after the first is corrected", async () => {
  const withMissingUnit = { ...basis, rights: { ...basis.rights, submit: true }, payload: { ...basis.payload,
    lines: [{ ...basis.payload.lines[0], quantity: null, unit: "" }] } };
  fetcher.mockImplementation(async () => Response.json({ data: withMissingUnit }));
  await open();
  const submit = [...container.querySelectorAll("button")].find(button => button.textContent === "送出審核")!;
  await act(async () => { submit.focus(); submit.click(); });
  const quantity = container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
  expect(document.activeElement).toBe(quantity);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(quantity, "2");
    quantity.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { submit.focus(); submit.click(); });
  expect(document.activeElement?.closest("label")?.textContent).toBe("單位");
  expect(fetcher.mock.calls.every(([,init]) => !init?.method)).toBe(true);
});
it("keeps the second included row flagged after resolving the first, while excluded rows stay optional", async () => {
  const line = { ...basis.payload.lines[0], partId: null, number: null, partStatus: null };
  const unresolved = { ...basis, rights: { ...basis.rights, submit: true }, payload: { ...basis.payload, lines: [
    line, { ...line, id: "second", name: "扣環" }, { ...line, id: "excluded", included: false },
  ] } };
  fetcher.mockImplementation(async () => Response.json({ data: unresolved }));
  await open();
  const submit = [...container.querySelectorAll("button")].find(button => button.textContent === "送出審核")!;
  await act(async () => submit.click());
  await act(async () => {
    const exclude = [...container.querySelectorAll("aside label")].find(label => label.textContent === "不納入")!;
    (exclude.querySelector("input") as HTMLInputElement).click();
  });
  await act(async () => submit.click());
  expect(container.querySelector("aside h2")?.textContent).toBe("扣環");
  expect(container.querySelector("aside")?.textContent).toContain("待指定料號");
  expect(container.querySelector('[data-bom-key="excluded"]')).toBeNull();
  expect(fetcher.mock.calls.every(([,init]) => !init?.method)).toBe(true);
});
it("submits a valid research draft and opens the exact returned review snapshot", async ({ onTestFinished }) => {
  const previous = window.location.href;
  onTestFinished(() => window.history.replaceState(null, "", previous));
  window.history.replaceState(null, "", "/numbering/assembly-boms/workspace?bomId=bom&kind=work&id=work&returnTo=%2Fparts");
  const editable = { ...basis, rights: { ...basis.rights, submit: true } };
  fetcher.mockImplementation(async (url, init) => new Response(JSON.stringify({ data: init?.method === "POST" ? { reviewId: "exact-review" } :
    String(url).includes("/reviews/") ? { ...editable, selector: { kind: "review", id: "exact-review" }, readonly: true, status: "reviewing" } : editable }), { status: 200 }));
  await open();
  const submit = [...container.querySelectorAll("button")].find(button => button.textContent === "送出審核")!;
  await act(async () => submit.click());
  const request = fetcher.mock.calls.find(call => call[1]?.method === "POST")!;
  expect(request[0]).toContain("/works/work/submit"); expect(JSON.parse(request[1].body).purpose).toBe("research");
  expect(request[1].headers["if-match"]).toBe("1");
  expect(fetcher.mock.calls.some(call => String(call[0]).endsWith("/reviews/exact-review"))).toBe(true);
  expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
    bomId: "bom", kind: "review", id: "exact-review", returnTo: "/parts"
  });
  expect(container.textContent).toContain("審核中");
});
it("submits local changes against the exact version acknowledged by save", async () => {
  const editable = { ...basis, rights: { ...basis.rights, submit: true } };
  fetcher.mockImplementation(async (url, init) => {
    if (init?.method === "PATCH") return Response.json({ data: { rowVersion: 7, payload: { ...basis.payload, lines: JSON.parse(init.body).lines } } });
    if (init?.method === "POST") return Response.json({ data: { reviewId: "exact-review" } });
    return Response.json({ data: String(url).includes("/reviews/") ? { ...editable, selector: { kind: "review", id: "exact-review" }, readonly: true } : editable });
  });
  await open();
  const field = container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "3");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "送出審核")!.click());
  const submit = fetcher.mock.calls.find(([, init]) => init?.method === "POST")!;
  expect(submit[1].headers["if-match"]).toBe("7");
  expect(fetcher.mock.calls.filter(([url, init]) => !init?.method && String(url).includes("kind=work"))).toHaveLength(1);
});
it("locates every affected child even when formal submission fails on the mother first", async () => {
  const revision = { ...basis, selector: { kind: "revision", id: "rev" }, readonly: true, status: "research",
    rights: { ...basis.rights, submit: true }, payload: { ...basis.payload, lines: [basis.payload.lines[0],
      { ...basis.payload.lines[0], id: "pin", partId: "pin", number: "A0030-P01" }] } };
  const issues = [{ lineId: null, field: "mother", message: "母件料號尚未發行" },
    ...["oil", "pin"].map(lineId => ({ lineId, field: "partId", message: "料號尚未發行" }))];
  fetcher.mockImplementation(async (_url, init) => init?.method === "POST"
    ? new Response(JSON.stringify({ error: { code: "WORKBENCH_BAD_REQUEST", message: issues[0].message, issues } }), { status: 422 })
    : new Response(JSON.stringify({ data: revision })));
  await act(async () => root.render(<IndependentBomWorkspace bomId="bom" selector={{ kind: "revision", id: "rev" }} />));
  const button = (name: string) => [...container.querySelectorAll("button")].find(item => item.textContent === name)!;
  expect(button("待處理 0")).toBeUndefined();
  await act(async () => button("送正式審核").click());
  expect(container.querySelector("[data-bom-root]")?.textContent).toContain("母件料號尚未發行");
  expect(container.querySelectorAll('[data-attention="true"]')).toHaveLength(2);
  for (const number of ["A0033-P01", "A0030-P01"]) {
    await act(async () => button("待處理 2").click());
    const detail = container.querySelector('[aria-label="BOM 用料明細"]');
    expect(detail?.textContent).toContain(number);
    expect(detail?.textContent).toContain("料號尚未發行");
  }
});

it("lets the server resolve a selected part's current formal status and preserves its field on rejection", async () => {
  const editable = { ...basis, rights: { ...basis.rights, submit: true }, payload: { ...basis.payload, lines: [{ ...basis.payload.lines[0], partStatus: null }] } };
  fetcher.mockImplementation(async (_url, init) => init?.method === "POST" ? new Response(JSON.stringify({ error: { code: "WORKBENCH_BAD_REQUEST", message: "料號尚未發行",
    issues: [{ lineId: "oil", field: "partId", message: "料號尚未發行" }] } }), { status: 422 }) : new Response(JSON.stringify({ data: editable }), { status: 200 }));
  await open();
  const purpose = [...container.querySelectorAll("select")].find(select => [...select.options].some(option => option.value === "formal"))!;
  await act(async () => { purpose.value = "formal"; purpose.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "送出審核")!.click());
  expect(fetcher.mock.calls.some(call => call[1]?.method === "POST")).toBe(true);
  expect(container.textContent).toContain("料號尚未發行"); expect(container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')?.value).toBe("2");
  expect(state.push).not.toHaveBeenCalled();
});

it("keeps the embedded draft and its lease until the engineer resolves a parent navigation request", async () => {
  const { EmbeddedWorkbenchLeave } = await import("@/components/workbench-return-dialog");
  const guard = React.createRef<((next: () => void) => void) | null>();
  const next = vi.fn();
  await act(async () => root.render(<EmbeddedWorkbenchLeave.Provider value={guard}>
    <IndependentBomWorkspace bomId="bom" selector={{kind:"work",id:"work"}} onBack={next}/>
  </EmbeddedWorkbenchLeave.Provider>));
  await act(async () => container.querySelector<HTMLButtonElement>('[data-bom-key="oil"] button')!.click());
  const input = container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "4");
    input.dispatchEvent(new Event("input", {bubbles:true}));
  });
  await act(async () => guard.current!(next));
  expect(container.querySelector("dialog")?.open).toBe(true);
  await act(async () => [...container.querySelectorAll<HTMLButtonElement>("dialog button")].find(button => button.textContent === "繼續編輯")!.click());
  expect(input.value).toBe("4"); expect(next).not.toHaveBeenCalled(); expect(state.release).not.toHaveBeenCalled();
  await act(async () => guard.current!(next));
  await act(async () => [...container.querySelectorAll<HTMLButtonElement>("dialog button")].find(button => button.textContent === "儲存並返回")!.click());
  expect(fetcher.mock.calls.filter(call => call[1]?.method === "PATCH")).toHaveLength(1);
  expect(state.release).toHaveBeenCalledOnce(); expect(next).toHaveBeenCalledOnce();
});

it("checks the original BOM receipt after an uncertain PATCH without another write", async () => {
  fetcher.mockImplementation(async(url, init) => {
    if(init?.method === "PATCH") throw new TypeError("lost");
    if(url === "/api/numbering/receipt") return Response.json({ data:{rowVersion:2, payload:basis.payload} });
    return Response.json({data:{...basis,autoFilledLineIds:["oil"]}});
  });
  await open();
  const click = (name:string) => act(async () => { [...container.querySelectorAll("button")].find(b=>b.textContent===name)!.click(); });
  await act(async () => {
    const button = [...container.querySelectorAll("button")].find(b=>b.textContent==="儲存")!;
    button.click(); button.click();
  });
  await click("再次查詢");
  const writes = fetcher.mock.calls.filter(([,init])=>init?.method==="PATCH");
  expect(writes).toHaveLength(1);
  const receipt = fetcher.mock.calls.find(([url])=>url==="/api/numbering/receipt")!;
  expect(receipt[1].body).toBe(writes[0][1].body);
  expect(receipt[1].headers["idempotency-key"]).toBe(writes[0][1].headers["idempotency-key"]);
  expect(container.textContent).toContain("已儲存");
});

it("keeps an edited BOM when maintenance and read-only service block saving", async () => {
  await open();
  const field = container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(field,"4");
    field.dispatchEvent(new Event("input",{bubbles:true}));
  });
  const save = [...container.querySelectorAll("button")].find(button => button.textContent === "儲存")!;
  expect(save.disabled).toBe(false);
  let stop!: () => void;
  fetcher.mockResolvedValueOnce(new Response("AI-PDM 維護中，請稍後再試。",{status:503}));
  await act(async () => {stop = observeService(()=>{});});
  try {
    for (const state of ["degraded","ready"]) {
      expect(save.disabled).toBe(true);
      save.click();
      fetcher.mockResolvedValueOnce(Response.json({version:1,state,scope:state==="ready"?"all":"writes",eventId:"t",
        updatedAt:new Date(),expiresAt:new Date(Date.now()+60000)}));
      await act(async () => {window.dispatchEvent(new Event("pdm-service-check"));});
    }
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe("4");
    expect(save.disabled).toBe(false);
    expect(fetcher.mock.calls.every(([,init])=>!init?.method)).toBe(true);
  } finally { stop(); }
});

it("reconciles an intervening edit before another save and never overwrites the other version",async () => {
  await open();
  const input = container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"4");
    input.dispatchEvent(new Event("input",{bubbles:true}));
  });
  fetcher.mockImplementation(async (_url,init) => init?.method === "PATCH"
    ? Response.json({error:{code:"WORKBENCH_ROW_VERSION_CONFLICT"}},{status:409})
    : Response.json({data:{...basis,rowVersion:3,payload:{...basis.payload,lines:[{...basis.payload.lines[0],quantity:"7"}]}}}));
  await act(async () => [...container.querySelectorAll("button")].find(b=>b.textContent==="儲存")!.click());
  expect(container.textContent).toContain("同一欄位有修改");
  expect(container.textContent).toContain("目前已儲存：7");
  const mine = [...container.querySelectorAll("button")].find(b=>b.textContent==="我的輸入：4")!;
  await act(async () => mine.click());
  expect(input.value).toBe("4");
  const writes = fetcher.mock.calls.filter(([,init])=>init?.method==="PATCH");
  expect(writes).toHaveLength(1);
  expect(writes[0][1].headers["if-match"]).toBe("1");
});
