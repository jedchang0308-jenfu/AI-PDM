import { expect, it, vi } from "vitest";
import crypto from "node:crypto";
import { zipSync } from "fflate";
import { appendAssemblyReference, assemblyReferenceTarget } from "./assembly-reference";
import { extractAssemblyArchiveEntry, validateAssemblyArchive, type AssemblyArchiveSource } from "./assembly-archive";
import type { AssemblyAnalysisResult } from "./drawing-assembly-bom";
import { canAutomaticallyAdopt } from "./assembly-reference-automatic";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { AssemblyPackageRow } from "./drawing-assembly-records";

// assembly-reference
const source = (bytes: Buffer): AssemblyArchiveSource => ({ byteSize: bytes.length,
  readRange: async (start, end) => bytes.subarray(start, end), stream: async function* (start = 0, end = bytes.length) { yield bytes.subarray(start, end); } });
const zip = () => Buffer.from(zipSync({ "Model/Main.SLDASM": Buffer.from("original assembly"), "Model/既有.SLDPRT": Buffer.from("original part") }));

it("preserves all original CAD bytes and adds a fixed file in a valid downloadable archive", async () => {
  const original = zip(), manifest = await validateAssemblyArchive(source(original)), selected = Buffer.from("draft at adoption");
  const composed = appendAssemblyReference(original, manifest, "Model/Missing.SLDPRT", selected);
  const next = await validateAssemblyArchive(source(composed));
  expect(next.entries).toHaveLength(3);
  for (const entry of manifest.entries) {
    const retained = next.entries.find(value => value.relativePath === entry.relativePath)!;
    expect(retained.sha256).toBe(entry.sha256);
    expect(await extractAssemblyArchiveEntry(source(composed), next, retained.entryKey, 1024))
      .toEqual(await extractAssemblyArchiveEntry(source(original), manifest, entry.entryKey, 1024));
  }
  expect(next.entries.find(value => value.relativePath === "Model/Missing.SLDPRT")?.sha256)
    .toBe(crypto.createHash("sha256").update(selected).digest("hex"));
  expect(appendAssemblyReference(original, manifest, "Model/Missing.SLDPRT", selected)).toEqual(composed);
});

it("rejects path collisions, escape paths and changed original bytes", async () => {
  const original = zip(), manifest = await validateAssemblyArchive(source(original));
  expect(() => appendAssemblyReference(original, manifest, "model/MAIN.sldasm", Buffer.from("replacement"))).toThrow("已有檔案");
  expect(() => appendAssemblyReference(original, manifest, "../outside.SLDPRT", Buffer.alloc(1))).toThrow();
  expect(() => appendAssemblyReference(Buffer.concat([original, Buffer.alloc(1)]), manifest, "new.SLDPRT", Buffer.alloc(1))).toThrow("內容已變更");
});

it("derives a missing node's destination from its original CAD parent instead of accepting an arbitrary upload path", async () => {
  const original = zip(), manifest = await validateAssemblyArchive(source(original));
  const main = manifest.assemblyEntryKeys[0];
  const result = { configurations: [{ name: "Default", structure: { rows: [
    { occurrenceKey: "missing", parentKey: main, entryKey: null, reference: "C:\\CAD\\Missing.SLDPRT", configuration: "Bent", quantity: "1", unit: "EA" }
  ], externalReferences: [] } }] } as unknown as AssemblyAnalysisResult;
  expect(assemblyReferenceTarget(manifest, result, main, "Default", "missing"))
    .toMatchObject({ relativePath: "Model/Missing.SLDPRT", requestedConfiguration: "Bent" });
  expect(() => assemblyReferenceTarget(manifest, result, main, "Default", "invented")).toThrow("已變更");
  expect(() => assemblyReferenceTarget(manifest, result, main, "Other", "missing")).toThrow("解析");
  result.configurations[0].structure!.externalReferences.push({ parentKey: main, parentConfiguration: "Default", entryKey: null, reference: "Imported.step", configuration: "Default" });
  expect(assemblyReferenceTarget(manifest, result, main, "Default", `external:0:${main}`).relativePath).toBe("Model/Imported.step");
});

// assembly-reference-automatic
function fixture() {
  const main = { entryKey: "main", sha256: "main-hash" };
  const target = { configuration: "root", requestedConfiguration: "thin", rowKey: "main/2",
    relativePath: "P.SLDPRT", windowsKey: "P.SLDPRT", directory: false, reference: "P.SLDPRT" };
  const pkg = { company_id: "c", work_id: "w", revision_id: "rev", main_entry_key: "main", archive_sha256: "current",
    manifest_json: JSON.stringify({ sha256: "current", entries: [main] }) } as AssemblyPackageRow;
  const source = { bindingId: "b", assetId: "a", contentHash: "h", fileName: "P.sldprt", byteSize: 42, drawingId: "d",
    drawingNumber: "D-01", revisionId: "r", revision: "1.0", lifecycleState: "released", workId: null };
  const missing = { occurrenceKey: "main/2", parentKey: "main", configuration: "thin", reference: "P.SLDPRT", entryKey: null };
  const identity = { occurrenceKey: "main/2", drawingNumber: "", cadPartNumber: "" };
  const config = { name: "root", structure: { rows: [missing] }, bom: { rows: [identity] } };
  const instance = { ...missing, entryKey: "part" };
  const proof = { ...source, ...target, entryKey: "part" };
  const entry = { entryKey: "part", relativePath: "P.SLDPRT", sha256: "h" };
  const previous = { name: "root", structure: { rows: [instance] }, references: { status: "passed" } };
  const history = () => ({ archive_sha256: "prior",
    manifest_json: JSON.stringify({ sha256: "prior", entries: [main, entry], referenceImports: [proof] }),
    result_json: JSON.stringify({ mainEntryKey: "main", configurations: [previous] }) });
  const queryOne = vi.fn();
  const check = (candidates = [source]) => canAutomaticallyAdopt({ queryOne } as unknown as AsyncDatabaseClient,
    pkg, JSON.stringify({ configurations: [config] }), target, candidates);
  return { check, queryOne, source, history, identity, instance, proof, entry, main, previous };
}

it("never treats a filename, a hidden second candidate or an unverified configuration as proof", async () => {
  const { check, queryOne, source, identity } = fixture();
  expect(await check([source, source])).toBe(false);
  expect(await check([{ ...source, fileName: "other.SLDPRT" }])).toBe(false);
  expect(queryOne).not.toHaveBeenCalled();
  expect(await check()).toBe(false);
  identity.drawingNumber = source.drawingNumber;
  expect(await check()).toBe(false);
  expect(queryOne).toHaveBeenCalledWith(expect.stringContaining("drawing_recognition_observations"),
    expect.objectContaining({ companyId: "c", asset: "a", hash: "h", configuration: "thin" }));
  queryOne.mockResolvedValueOnce({ found: true });
  expect(await check()).toBe(true);
  identity.cadPartNumber = "conflicting";
  expect(await check()).toBe(false);
});

it("requires a pinned asset and a verified occurrence in the same work and revision", async () => {
  const { check, queryOne, history, instance, proof, entry, main, previous, identity } = fixture();
  queryOne.mockImplementation(history);
  expect(await check()).toBe(true);
  expect(queryOne).toHaveBeenCalledWith(expect.stringContaining("p.work_id=:workId"),
    expect.objectContaining({ companyId: "c", workId: "w", revisionId: "rev" }));
  for (const [object, key] of [[instance, "configuration"], [instance, "parentKey"], [instance, "occurrenceKey"],
    [proof, "assetId"], [proof, "bindingId"], [proof, "contentHash"], [entry, "sha256"], [main, "sha256"],
    [previous.references, "status"], [identity, "drawingNumber"]] as const) {
    const old = Reflect.get(object, key);
    Reflect.set(object, key, "changed");
    expect(await check(), key).toBe(false);
    Reflect.set(object, key, old);
  }
});
