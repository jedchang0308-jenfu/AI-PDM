import { expect, it, vi } from "vitest";
import { canAutomaticallyAdopt } from "./assembly-reference-automatic";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { AssemblyPackageRow } from "./drawing-assembly-records";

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
