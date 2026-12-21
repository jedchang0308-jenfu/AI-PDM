import { afterEach, describe, expect, it, vi } from "vitest";
import * as capabilities from "@/lib/principal-resource-capability";
import { IndependentBomAssemblyEntry } from "./assembly-entry";
import { IndependentBomService, type BomWorkRow } from "./service";
import { IndependentBomCadService } from "./cad-source";
import { compareBomCad, fillPendingReferenceLines, importBomCad, planBomCadImport, resolveBomCad, restoreBomCadManualQuantity } from "./cad";
import type { BomCadCandidate, BomCadSource, BomLine, BomPayload } from "./contract";

const candidate = (key: string, patch: Partial<BomCadCandidate> = {}): BomCadCandidate => ({ key, parentKey: null,
  partId: key, number: key, name: key, partStatus: "Released", quantity: "2", unit: "件", included: true, ...patch });
const source = (candidates: BomCadCandidate[], patch: Partial<BomCadSource> = {}): BomCadSource => ({ packageId: "package-a", analysisId: "analysis-a",
  drawingId: "drawing", revisionId: "revision-a", revisionLabel: "0.1", workId: "drawing-work", configuration: "預設", selectionVersion: 1,
  draftVersion: 1, archiveSha256: "archive-a", analysisDigest: "digest-a", mainEntryKey: "root", candidates, ...patch });
const empty = (lines: BomLine[] = []): BomPayload => ({ version: 1, mother: { partId: "mother", number: "母件", name: "組立", status: "Released" },
  lines, noChildrenConfirmed: false, source: null, sourceDecisions: [] });
const manual = (id: string, patch: Partial<BomLine> = {}): BomLine => ({ id, parentId: null, partId: id, number: id, name: id,
  partStatus: "Released", quantity: "2.5", unit: "g", included: true, origin: "manual", sourceKey: null, ...patch });
const idFor = (key: string) => `line:${key}`;
const imported = () => importBomCad(empty(), source([candidate("gear")]), ["gear"], idFor);

describe("first save from an assembly", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  function fixture() {
    const current = source([candidate("A0029-P01", { quantity: "1", unit: "EA" }), candidate("A0033-P01", { unit: "EA" })]);
    const pkg = { status: "accepted", active_at: "now", id: current.packageId, configurations_json: ["預設"] };
    const tx = { kind: "postgres", transactionScope: "postgres", execute: vi.fn(),
      query: vi.fn(async (sql: string) => sql.includes("drawing_part_links") ? [{ id: "mother" }] : []),
      queryOne: vi.fn(async (sql: string) => {
        if (sql.includes("drawing_assembly_packages")) return pkg;
        if (sql.includes("drawing_revisions")) return { drawing_id: "drawing", revision: "0.1" };
        if (sql.includes("drawing_assembly_analysis")) return { status: "complete", result_json: { configurations: [{ name: "預設" }] } };
        return sql.includes("part_numbers") ? { id: "mother" } : null;
      }) };
    const service = new IndependentBomService(tx as never, { profile: { companyId: "company", pdmUserId: "user" } } as never);
    const permission = vi.spyOn(capabilities, "authorizeDynamicResourceCapabilityInSnapshot").mockResolvedValue(null);
    vi.spyOn(IndependentBomCadService.prototype, "requireRead").mockResolvedValue(undefined);
    vi.spyOn(IndependentBomCadService.prototype, "project").mockResolvedValue(current);
    const insertWork = vi.fn().mockResolvedValue({ workId: "work" });
    const requireAccess = vi.fn();
    Object.assign(service, { require: requireAccess, rights: async () => ({ create: true, edit: true }), insertWork,
      parts: async (ids: string[]) => new Map(ids.map(id => [id, { ...empty().mother, partId: id, number: id === "mother" ? "A0053-P01" : id }])),
      command: async (_name: string, _body: unknown, _ctx: unknown, run: () => unknown) => run() });
    const entry = new IndependentBomAssemblyEntry(service);
    const selection = { packageId: current.packageId, configuration: current.configuration };
    const save = (input: Record<string, unknown>) => service.create("mother", { idempotencyKey: "save" }, selection, input);
    return { service, permission, requireAccess, tx, insertWork, current, pkg, read: () => entry.read(selection), save };
  }
  it("reads without writes and creates one edited, rehydrated payload", async () => {
    const f = fixture(), { preview, sourceToken } = await f.read();
    expect(preview?.mother.number).toBe("A0053-P01");
    expect(preview?.lines.map(row => [row.number, row.quantity, row.unit])).toEqual([["A0029-P01","1","EA"],["A0033-P01","2","EA"]]);
    expect((await f.read()).sourceToken).toBe(sourceToken);
    expect(f.tx.execute).not.toHaveBeenCalled();
    const lines = [...preview!.lines.map(line => ({ ...line, number: "forged", quantity: "6" })), manual("extra")];
    await f.save({ sourceToken, lines, noChildrenConfirmed: false });
    expect(f.requireAccess.mock.calls).toEqual([["numbering.workspace.create", "edit"], ["numbering.workspace.update", "edit"]]);
    expect(f.insertWork).toHaveBeenCalledTimes(1);
    const saved = f.insertWork.mock.calls[0][2] as BomPayload;
    expect(saved.lines.map(row => [row.number, row.quantity])).toEqual([["A0029-P01","6"],["A0033-P01","6"],["extra","2.5"]]);
    expect(saved.source).toEqual(f.current);
  });
  it("rejects forged CAD links, changed references, superseded sources and missing edit capability", async () => {
    const f = fixture(), { preview, sourceToken } = await f.read();
    const body = { sourceToken, lines: preview!.lines, noChildrenConfirmed: false };
    await expect(f.save({ ...body, sourceToken: undefined })).rejects.toMatchObject({ status: 400 });
    await expect(f.save({ ...body, lines: [{ ...body.lines[0], sourceKey: "other" }] })).rejects.toMatchObject({ status: 422 });
    f.current.candidates[0].partId = "new";
    await expect(f.save(body)).rejects.toMatchObject({ status: 409 });
    f.pkg.active_at = "";
    expect((await f.read()).preview).toBeUndefined();
    f.permission.mockResolvedValue({} as never);
    expect((await f.read()).rights.create).toBe(false);
    f.requireAccess.mockRejectedValueOnce({ status: 403 });
    await expect(f.save(body)).rejects.toMatchObject({ status: 403 });
    expect(f.tx.execute).not.toHaveBeenCalled();
    expect(f.insertWork).not.toHaveBeenCalled();
  });
  it("refuses a competing draft and reopens only the same package and configuration", async () => {
    const f = fixture(), { preview, sourceToken } = await f.read();
    Object.assign(f.service, { groups: async () => [{ mother: preview!.mother, bomId: "bom", rows: [{ selector: { kind: "work", id: "other" }, readonly: false }] }] });
    expect((await f.read()).suggestedWorkId).toBeUndefined();
    await expect(f.save({ sourceToken, lines: preview!.lines, noChildrenConfirmed: false })).rejects.toMatchObject({ status: 409 });
    expect(f.tx.execute).not.toHaveBeenCalled();
    const original = f.tx.queryOne.getMockImplementation()!;
    f.tx.queryOne.mockImplementation(async sql => sql.includes("pdm_bom_works") ? { id: "other" } : original(sql));
    expect((await f.read()).suggestedWorkId).toBe("other");
  });
  it("reports a conflicting master insert without saving a second draft", async () => {
    const f = fixture(), { preview, sourceToken } = await f.read();
    f.tx.execute.mockRejectedValueOnce({ code: "23505" });
    await expect(f.save({ sourceToken, lines: preview!.lines, noChildrenConfirmed: false })).rejects.toMatchObject({ status: 409 });
    expect(f.insertWork).not.toHaveBeenCalled();
  });
});

describe("confirmed references on a pending independent BOM", () => {
  const current = source(["A0029-P01", "A0033-P01"].map((number, i) =>
    candidate(number, { matchBasis: "confirmed_reference", sourceKind: "drawing", quantity: String(i+1), unit: "EA" })));
  const pending = () => importBomCad(empty(), source(current.candidates.map(row => ({
    ...row, matchBasis: undefined, partId: null, number: null, sourceKind: undefined
  }))), current.candidates.map(row => row.key), idFor);
  it("fills actual identities once, without mutating a read or changing the original quantities", () => {
    const draft = pending();
    const next = fillPendingReferenceLines(draft, current);
    expect(next.payload.lines.map(line => [line.partId, line.quantity, line.unit, line.included]))
      .toEqual([["A0029-P01","1","EA",true], ["A0033-P01","2","EA",true]]);
    expect(next.autoFilledLineIds).toEqual(["line:A0029-P01","line:A0033-P01"]);
    expect(draft.lines.every(line => !line.partId)).toBe(true);
    expect(draft.sourceDecisions).toHaveLength(0);
    expect(fillPendingReferenceLines(next.payload, current).autoFilledLineIds).toEqual([]);
    expect(compareBomCad(next.payload, current)).toEqual([]);
  });
  it("respects explicit choices, clear, exclusion and manual quantity", () => {
    const draft = pending();
    draft.lines[0].partId="alternate";
    draft.lines[1].quantity="4.5";
    const next=fillPendingReferenceLines(draft,current);
    expect(next.payload.lines[0].partId).toBe("alternate");
    expect(next.payload.lines[1].quantity).toBe("4.5");
    next.payload.lines[1].partId=null;
    expect(fillPendingReferenceLines(next.payload,current).autoFilledLineIds).toEqual([]);
    draft.lines[1].included=false;
    expect(fillPendingReferenceLines(draft,current).autoFilledLineIds).toEqual([]);
  });
  it("refuses newer selection, unrelated analysis, and suggestions", () => {
    for (const invalid of [{ ...current, selectionVersion:2 }, { ...current, analysisId:"another" },
      { ...current, candidates:current.candidates.map(row => ({ ...row, matchBasis:undefined })) }]) {
      expect(fillPendingReferenceLines(pending(),invalid).autoFilledLineIds).toEqual([]);
    }
  });
  it("reads without writing, revalidates on save, and never projects into reviewed work", async () => {
    const work = {id:"w",bom_id:"b",work_kind:"draft",status:"editing",major:0,minor:1,row_version:1,payload:pending()} as BomWorkRow;
    const tx = { kind:"postgres", transactionScope:"postgres", queryOne:vi.fn().mockResolvedValue(null) };
    const service = new IndependentBomService(tx as never,{profile:{companyId:"c",pdmUserId:"p"}} as never);
    const load = vi.spyOn(IndependentBomCadService.prototype,"load").mockResolvedValue(current);
    const setWork = vi.fn().mockResolvedValue(2);
    Object.assign(service, { require:async()=>{}, rights:async()=>({edit:true}), master:async()=>({}),
      work:async()=>work, editable:async()=>work, hydrate:async(payload:BomPayload)=>payload, setWork, event:async()=>{},
      command:async(_name:string,_request:unknown,_context:unknown,run:()=>Promise<unknown>)=>run() });
    try {
      const read=()=>service.read("b",{kind:"work",id:"w"});
      const first=await read();
      expect(await read()).toEqual(first);
      expect(setWork).not.toHaveBeenCalled();
      const lines=first.payload.lines;
      lines[0].quantity="8";
      lines[1].partId=null;
      const save=()=>service.save("b","w",{lines,noChildrenConfirmed:false,autoFilledLineIds:[lines[0].id]},{idempotencyKey:"save"});
      load.mockResolvedValueOnce({...current, selectionVersion:4});
      await expect(save()).rejects.toMatchObject({status:409});
      expect(setWork).not.toHaveBeenCalled();
      const saved=await save();
      expect(saved.payload.lines[0]).toMatchObject({partId:"A0029-P01",quantity:"8"});
      expect(saved.payload.sourceDecisions.map(item=>item.decision)).toEqual(["adopt","keep"]);
      expect(load).toHaveBeenLastCalledWith(work.payload.source,true);
      load.mockClear();
      work.status="reviewing";
      expect((await read()).payload).toEqual(work.payload);
      work.status="editing";
      tx.queryOne.mockResolvedValue({id:"previous-review"});
      expect((await read()).payload).toEqual(work.payload);
      expect(load).not.toHaveBeenCalled();
    } finally { load.mockRestore(); }
  });
});

describe("independent BOM fixed CAD source and deliberate per-row reconciliation", () => {
  it("keeps the original source immutable and imports unknown part IDs as pending", () => {
    const value = source([candidate("unpaired", { partId: null, number: null })]);
    const result = importBomCad(empty(), value, ["unpaired"], idFor);
    value.candidates[0].quantity = "99";
    expect(result.source?.candidates[0].quantity).toBe("2");
    expect(result.lines[0]).toMatchObject({ id: "line:unpaired", partId: null, sourceKey: "unpaired", origin: "cad" });
    expect(() => importBomCad(result, value, [], idFor)).toThrow("BOM_CAD_ALREADY_IMPORTED");
  });
  it("does not prompt for a newer revision/analysis with unchanged material, renamed part, or decimal formatting", () => {
    const newer = source([candidate("gear", { quantity: "2.00", name: "新名稱", partStatus: "Draft" })], { revisionLabel: "0.2", draftVersion: 2, packageId: "package-b" });
    expect(compareBomCad(imported(), newer)).toEqual([]);
    expect(() => compareBomCad(imported(), { ...newer, configuration: "其他組態" })).toThrow("BOM_CAD_CONFIGURATION_MISMATCH");
  });
  it("retains manual quantity when only CAD mapping changes and never changes unselected rows", () => {
    const value = imported(); value.lines[0].quantity = "3";
    value.lines.push(manual("oil"));
    const newer = source([candidate("gear", { partId: "new-gear", number: "新料號" }), candidate("shaft")]);
    const result = resolveBomCad(value, newer, [{ key: "gear", decision: "adopt" }], idFor);
    expect(result.lines[0]).toMatchObject({ id: "line:gear", partId: "new-gear", quantity: "3" });
    expect(result.lines[1]).toEqual(value.lines[1]);
    expect(compareBomCad(result, newer).map(row => row.key)).toEqual(["shaft"]);
    expect(result.source).toEqual(value.source);
  });
  it("adopts CAD 4 over manual 3 and offers explicit recovery to 3, retaining the reviewed CAD 4 baseline", () => {
    const value = imported(); value.lines[0].quantity = "3";
    const newer = source([candidate("gear", { quantity: "4" })]);
    const adopted = resolveBomCad(value, newer, [{ key: "gear", decision: "adopt" }], idFor);
    expect(adopted.lines[0].quantity).toBe("4");
    const restored = restoreBomCadManualQuantity(adopted, "gear");
    expect(restored.lines[0].quantity).toBe("3");
    expect(compareBomCad(restored, newer)).toEqual([]);
    expect(compareBomCad(restored, source([candidate("gear", { quantity: "5" })]))[0].before?.quantity).toBe("4");
  });
  it("records keep decisions and reports CAD returning to the opening value after a reviewed change", () => {
    const value = imported(); value.lines[0].quantity = "3";
    const next = source([candidate("gear", { quantity: "4" })]);
    const kept = resolveBomCad(value, next, [{ key: "gear", decision: "keep" }], idFor);
    expect(kept.lines[0].quantity).toBe("3"); expect(compareBomCad(kept, next)).toEqual([]);
    const regressed = compareBomCad(kept, source([candidate("gear")]));
    expect(regressed).toHaveLength(1); expect(regressed[0].before?.quantity).toBe("4"); expect(regressed[0].after?.quantity).toBe("2");
  });
  it("preserves manual exclusion when CAD inclusion becomes true", () => {
    const value = importBomCad(empty(), source([candidate("fixture", { included: false })]), ["fixture"], idFor);
    const result = resolveBomCad(value, source([candidate("fixture")]), [{ key: "fixture", decision: "adopt" }], idFor);
    expect(result.lines[0].included).toBe(false);
  });
  it("retains manual descendants with their missing parent ID when CAD parent is removed", () => {
    const value = imported(); value.lines.push(manual("oil", { parentId: "line:gear" }));
    const result = resolveBomCad(value, source([]), [{ key: "gear", decision: "adopt" }], idFor);
    expect(result.lines).toEqual([value.lines[1]]);
    expect(compareBomCad(result, source([]))).toEqual([]);
    expect(compareBomCad(result, source([candidate("gear")]))[0].before).toBeNull();
  });
  it("defaults a same-parent manual duplicate to unchecked while keeping another-parent use selected", () => {
    const value = empty([manual("manual-gear", { partId: "gear" })]);
    const incoming = source([candidate("gear"), candidate("subassembly"), candidate("nested-gear", { parentKey: "subassembly", partId: "gear" })]);
    const choices = planBomCadImport(value, incoming);
    expect(choices.find(row => row.key === "gear")).toMatchObject({ selected: false, duplicateLineId: "manual-gear" });
    expect(choices.find(row => row.key === "nested-gear")?.selected).toBe(true);
    const result = importBomCad(value, incoming, choices.filter(row => row.selected).map(row => row.key), idFor);
    expect(result.lines.filter(row => row.partId === "gear")).toHaveLength(2);
    expect(result.lines.find(row => row.sourceKey === "nested-gear")?.parentId).toBe("line:subassembly");
  });
  it("lets an engineer explicitly import a duplicate without overwriting or summing the manual row", () => {
    const value = empty([manual("gear", { quantity: "3.50" })]);
    const result = importBomCad(value, source([candidate("gear")]), ["gear"], idFor);
    expect(result.lines.map(row => row.quantity)).toEqual(["3.50", "2"]);
    expect(result.lines[0]).toEqual(value.lines[0]);
  });
  it("anchors imported children to a deliberately retained same-parent manual item", () => {
    const value = empty([manual("manual-sub", { partId: "sub" })]);
    const incoming = source([candidate("child", { parentKey: "sub" }), candidate("sub")]);
    const result = importBomCad(value, incoming, ["child"], idFor);
    expect(result.lines.find(row => row.sourceKey === "child")?.parentId).toBe("manual-sub");
  });
  it("uses assigned parent IDs regardless of decision order and does not turn omitted parents into root uses", () => {
    const value = imported(), next = source([candidate("gear"), candidate("child", { parentKey: "sub" }), candidate("sub")]);
    const result = resolveBomCad(value, next, [{ key: "child", decision: "adopt" }, { key: "sub", decision: "adopt" }], idFor);
    expect(result.lines.find(row => row.sourceKey === "child")?.parentId).toBe("line:sub");
    const childOnly = resolveBomCad(value, next, [{ key: "child", decision: "adopt" }], idFor);
    expect(childOnly.lines.find(row => row.sourceKey === "child")?.parentId).toBe("missing-cad:sub");
  });
  it("anchors a later CAD child to the manual parent retained during initial import", () => {
    const value = importBomCad(empty([manual("manual-sub", { partId: "sub" })]), source([candidate("sub")]), [], idFor);
    const next = source([candidate("sub"), candidate("new-child", { parentKey: "sub" })]);
    const result = resolveBomCad(value, next, [{ key: "new-child", decision: "adopt" }], idFor);
    expect(result.lines.find(row => row.sourceKey === "new-child")?.parentId).toBe("manual-sub");
  });
  it("does not borrow a manual anchor from another parent when a duplicate parent was explicitly imported", () => {
    const value = empty([manual("manual-sub", { partId: "sub" }), manual("manual-child", { partId: "child", parentId: "manual-sub" })]);
    const incoming = source([candidate("sub"), candidate("child", { parentKey: "sub" }), candidate("grandchild", { parentKey: "child" })]);
    const result = importBomCad(value, incoming, ["sub", "grandchild"], idFor);
    expect(result.lines.find(row => row.sourceKey === "grandchild")?.parentId).toBe("missing-cad:child");
  });
  it("rejects duplicate keys, invalid hierarchies, duplicate resolutions and stale non-differences", () => {
    expect(() => planBomCadImport(empty(), source([candidate("a"), candidate("a")]))).toThrow("BOM_CAD_SOURCE_INVALID");
    expect(() => planBomCadImport(empty(), source([candidate("a", { parentKey: "b" })]))).toThrow("BOM_CAD_SOURCE_INVALID");
    expect(() => resolveBomCad(imported(), source([candidate("gear")]), [{ key: "gear", decision: "keep" }], idFor)).toThrow("BOM_CAD_SELECTION_INVALID");
    const next = source([candidate("gear", { quantity: "4" })]);
    expect(() => resolveBomCad(imported(), next, [{ key: "gear", decision: "keep" }, { key: "gear", decision: "adopt" }], idFor)).toThrow("BOM_CAD_SELECTION_INVALID");
  });
});
