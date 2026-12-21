import crypto from "node:crypto";
import path from "node:path";
import { zipSync } from "fflate";
import { ASSEMBLY_PACKAGE_LIMITS, normalizeAssemblyEntryPath, type AssemblyArchiveManifest } from "./assembly-archive";
import { assemblyFileRows } from "./assembly-file-tree";
import type { AssemblyAnalysisResult } from "./drawing-assembly-bom";
import { CanonicalWorkbenchError } from "./pdm-canonical-workbench-contract";
import { drawingUploadRoleForExtension } from "./pdm-file-ownership";

export type AssemblyReferenceImport = {
  sourceKind?: "part_attachment" | "shared_model";
  entryKey: string; relativePath: string; reference: string; configuration: string; rowKey: string;
  sourcePackageId: string; drawingId: string; drawingNumber: string; revisionId: string;
  revision: string; lifecycleState: string; workId: string | null; bindingId: string;
  assetId: string; contentHash: string;
};
export type ReferenceManifest = AssemblyArchiveManifest & { referenceImports?: AssemblyReferenceImport[] };
export function referenceError(message: string, status: 403 | 404 | 409 | 413 | 422 = 409): never {
  throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", message, status);
}

/** Only a missing node from the saved native graph can nominate a package path. */
export function assemblyReferenceTarget(manifest: AssemblyArchiveManifest, result: AssemblyAnalysisResult | null,
  mainEntryKey: string | null, configuration: string, rowKey: string) {
  const config = result?.configurations.find(value => value.name === configuration);
  if (!config?.structure || !mainEntryKey) referenceError("請先完成圖檔結構解析");
  const rows = assemblyFileRows(config.structure, mainEntryKey);
  const row = rows.find(value => value.rowKey === rowKey);
  if (!row || row.fileStatus !== "missing" || !row.reference) referenceError("此參照已變更，請重新核對");
  const parent = row.parentKey === mainEntryKey ? mainEntryKey : rows.find(value => value.rowKey === row.parentKey)?.entryKey;
  const parentPath = manifest.entries.find(value => value.entryKey === parent)?.relativePath;
  if (!parentPath) referenceError("父件來源尚未查明，請先補齊父件");
  const reference = row.reference.replaceAll("\\", "/");
  // Native saved absolute paths resolve to the adjacent exact filename, as in
  // the reader. Relative paths retain their directory; validation fences '..'.
  const local = /^(?:[a-z]:|\/)/iu.test(reference) ? path.posix.basename(reference) : reference;
  const target = normalizeAssemblyEntryPath(path.posix.join(path.posix.dirname(parentPath), local));
  if (target.directory || !["cad_3d", "intermediate"].includes(drawingUploadRoleForExtension(target.relativePath) ?? "")) referenceError("此類參照請由上傳入口補檔", 422);
  if (manifest.entries.some(entry => entry.windowsKey === target.windowsKey)) referenceError("補入路徑已有檔案，請核對參照或由上傳入口補正");
  return { ...target, reference: row.reference, configuration, rowKey, requestedConfiguration: row.configuration };
}

/** Append one entry while retaining every original compressed record and byte. */
export function appendAssemblyReference(original: Buffer, manifest: AssemblyArchiveManifest, relativePath: string, bytes: Buffer) {
  const target = normalizeAssemblyEntryPath(relativePath);
  if (manifest.entries.some(entry => entry.windowsKey === target.windowsKey)) referenceError("補入路徑已有檔案");
  if (manifest.entries.length >= ASSEMBLY_PACKAGE_LIMITS.maxEntries ||
    manifest.entries.reduce((sum, entry) => sum + entry.byteSize, bytes.length) > ASSEMBLY_PACKAGE_LIMITS.maxExpandedBytes) referenceError("組立包內容超過限制", 413);
  if (crypto.createHash("sha256").update(original).digest("hex") !== manifest.sha256) referenceError("原組立包內容已變更");
  let end = original.length - 22;
  while (end >= Math.max(0, original.length - 65557) &&
    (original.readUInt32LE(end) !== 0x06054b50 || end + 22 + original.readUInt16LE(end + 20) !== original.length)) end--;
  if (end < 0 || original.readUInt32LE(end) !== 0x06054b50) referenceError("原組立包格式無效", 422);
  const centralStart = original.readUInt32LE(end + 16), centralSize = original.readUInt32LE(end + 12);
  const added = Buffer.from(zipSync({ [target.relativePath]: new Uint8Array(bytes) }, { level: 6, mtime: new Date(2000, 0, 1) }));
  const addedEnd = added.length - 22, addedStart = added.readUInt32LE(addedEnd + 16);
  const addedCentral = Buffer.from(added.subarray(addedStart, addedEnd));
  addedCentral.writeUInt32LE(centralStart, 42);
  const footer = Buffer.alloc(22);
  footer.writeUInt32LE(0x06054b50); footer.writeUInt16LE(manifest.entries.length + 1, 8); footer.writeUInt16LE(manifest.entries.length + 1, 10);
  footer.writeUInt32LE(centralSize + addedCentral.length, 12); footer.writeUInt32LE(centralStart + addedStart, 16);
  const size = centralStart + addedStart + centralSize + addedCentral.length + footer.length;
  if (size > ASSEMBLY_PACKAGE_LIMITS.maxArchiveBytes) referenceError("補入後 ZIP 超過 256 MiB 上限", 413);
  return Buffer.concat([original.subarray(0, centralStart), added.subarray(0, addedStart),
    original.subarray(centralStart, centralStart + centralSize), addedCentral, footer], size);
}
