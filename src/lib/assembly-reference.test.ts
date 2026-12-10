import { expect, it } from "vitest";
import crypto from "node:crypto";
import { zipSync } from "fflate";
import { appendAssemblyReference, assemblyReferenceTarget } from "./assembly-reference";
import { extractAssemblyArchiveEntry, validateAssemblyArchive, type AssemblyArchiveSource } from "./assembly-archive";
import type { AssemblyAnalysisResult } from "./drawing-assembly-bom";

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
