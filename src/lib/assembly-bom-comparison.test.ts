import { describe, expect, it,vi } from "vitest";
import { compareAssemblyBomSources,captureAssemblyBomSource } from "./assembly-bom-comparison";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { AssemblyAnalysisRow,AssemblyPackageRow } from "./drawing-assembly-records";
import type { AssemblyAnalysisResult, AssemblyBomRow } from "./drawing-assembly-bom";
import type { AssemblyArchiveManifest } from "./assembly-archive";

const manifest = { entries: [
  { entryKey: "root", windowsKey: "assembly/main.sldasm" },
  { entryKey: "bolt", windowsKey: "parts/bolt.sldprt" },
] } as AssemblyArchiveManifest;
function result(key: string, quantity: string, placement = "root/10", unit = "EA"): AssemblyAnalysisResult {
  return { version: 1, parserVersion: "solidworks-document-manager.assembly.v2", status: "complete",
    mainEntryKey: "root", mainCandidates: ["root"], configurationNames: ["Default"], configurations: [{
      name: "Default", references: { status: "passed", issues: [] }, bom: { rows: [{
        rowKey: key, parentKey: "root", entryKey: "bolt", occurrenceKey: placement,
        configuration: "Default", quantity, unit, disposition: "matched", partId: "part"
      }] }
    }] };
}
function compare(next = result("new", "4")) {
  return compareAssemblyBomSources({ previous: result("old", "2"), next,
    previousManifest: manifest, nextManifest: manifest, overrides: { Default: { old: { quantity: "3" } } } });
}

describe("DEV-129 source quantity decision 2B", () => {
  it("retains an explicit BOM exclusion when the same CAD component is parsed again",()=>{
    const compared=compareAssemblyBomSources({previous:result("old","2"),next:result("new","2"),previousManifest:manifest,nextManifest:manifest,
      overrides:{Default:{old:{disposition:"excluded"}}}});
    expect(compared.overrides.Default.new.disposition).toBe("excluded");
  });
  it("retains manual inclusion independently when CAD part mapping changes",()=>{
    const previous=result("old","2"),next=result("new","2");
    next.configurations[0].bom.rows[0].cadPartNumber="UPDATED";
    const compared=compareAssemblyBomSources({previous,next,previousManifest:manifest,nextManifest:manifest,
      overrides:{Default:{old:{includedInBom:false,disposition:"excluded",partId:"old-part"}}}});
    expect(compared.overrides.Default.new).toEqual({includedInBom:false});
  });
  it("retains the confirmed mother when supplementing unchanged root bytes, but resets it for a different root", () => {
    const previousManifest = { ...manifest, entries: manifest.entries.map(entry => ({ ...entry, sha256: entry.entryKey === "root" ? "root-content-A" : "part-content" })) };
    const input = { previous: result("old", "2"), next: result("new", "2"), previousManifest, nextManifest: previousManifest,
      overrides: { Default: { $mother: { partId: "mother", partNumber: "REF-P01" } } } };
    expect(compareAssemblyBomSources(input).overrides.Default.$mother?.partId).toBe("mother");
    const changed = { ...previousManifest, entries: previousManifest.entries.map(entry => entry.entryKey === "root" ? { ...entry, sha256: "root-content-B" } : entry) };
    expect(compareAssemblyBomSources({ ...input, nextManifest: changed }).overrides.Default.$mother).toBeUndefined();
  });
  it("keeps A as the manual baseline when B finished discovery without a readable BOM and C replaces B",async()=>{
    const execute=vi.fn(),source={analysisId:"analysis-A",packageId:"package-A",draftVersion:5};
    await captureAssemblyBomSource({execute} as unknown as AsyncDatabaseClient,
      {id:"package-C",company_id:"company",selection_version:1} as AssemblyPackageRow,
      {id:"analysis-B",draft_version:1,result_json:JSON.stringify({...result("unused","1"),mainEntryKey:null,configurations:[]}),
        comparison_json:JSON.stringify({version:1,source,changes:{}})} as AssemblyAnalysisRow,"package-B");
    expect(JSON.parse(execute.mock.calls[0][1].comparison).source).toEqual(source);
  });
  it("adopts changed CAD quantity and retains the manual value as restorable evidence", () => {
    const updated = compare();
    expect(updated.overrides.Default.new?.quantity).toBeUndefined();
    expect(updated.changes.Default.new).toEqual({ previousCadQuantity: "2", previousQuantity: "3", previousUnit: "EA", reason: "cad_changed" });
  });
  it("retains manual quantity when the CAD quantity did not change", () => {
    expect(compare(result("new", "2.00")).overrides.Default.new.quantity).toBe("3");
  });
  it("never carries a correction across a different CAD parent placement", () => {
    const updated = compare(result("new", "4", "root/99/10"));
    expect(updated.overrides.Default.new).toBeUndefined();
    expect(updated.changes.Default.new.reason).toBe("needs_review");
  });
  it("requires review when units change", () => {
    const updated = compare(result("new", "4", "root/10", "m"));
    expect(updated.changes.Default.new.reason).toBe("needs_review");
    expect(updated.overrides.Default.new?.quantity).toBeUndefined();
  });
  it("flags a renamed source for review without assigning the old manual number",()=>{
    const nextManifest={...manifest,entries:manifest.entries.map(entry=>entry.entryKey==="bolt"?{...entry,windowsKey:"renamed/bolt.sldprt"}:entry)};
    const updated=compareAssemblyBomSources({previous:result("old","2"),next:result("new","4"),previousManifest:manifest,nextManifest,
      overrides:{Default:{old:{quantity:"3"}}}});
    expect(updated.overrides.Default.new).toBeUndefined();
    expect(updated.changes.Default.new.reason).toBe("needs_review");
  });
  it("does not guess when one identity has two candidate rows", () => {
    const next = result("new", "4");
    next.configurations[0].bom.rows.push({ ...next.configurations[0].bom.rows[0], rowKey: "duplicate" } as AssemblyBomRow);
    expect(compare(next).overrides.Default).toEqual({});
    expect(compare(next).changes.Default.new.reason).toBe("needs_review");
  });
});
