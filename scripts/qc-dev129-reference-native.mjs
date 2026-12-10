import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { zipSync, unzipSync } from 'fflate';
import { validateAssemblyArchive, extractAssemblyArchiveEntry } from '../src/lib/assembly-archive.ts';
import { appendAssemblyReference, assemblyReferenceTarget } from '../src/lib/assembly-reference.ts';
import { validateAssemblyAnalysisResult } from '../src/lib/assembly-analysis-result.ts';

const option = name => { const index = process.argv.indexOf(name); return index < 0 ? null : process.argv[index + 1]; };
const archivePath = path.resolve(option('--archive') ?? process.env.DEV129_REFERENCE_NATIVE_ARCHIVE ?? '.tmp/dev129-desktop-oracle/received.zip');
const keyModule = path.resolve(option('--key-module') ?? '.tmp/dev131-pilot/local-fixture-key.mjs');
const output = path.resolve(option('--output') ?? process.env.DEV129_REFERENCE_NATIVE_OUTPUT ?? 'output/qa/dev129-reference-native-' + Date.now());
const temporaryBase = path.resolve('.tmp');
await fs.mkdir(temporaryBase, { recursive: true });
const temporary = await fs.mkdtemp(path.join(temporaryBase, 'dev129-reference-native-'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const source = bytes => ({ byteSize: bytes.length, readRange: async (start, end) => bytes.subarray(start, end),
  stream: async function* (start = 0, end = bytes.length) { yield bytes.subarray(start, end); } });
let key = null;
try {
  const reader = path.join(temporary, 'AipdmAssemblyAnalyzer.exe');
  execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', [
    '/nologo', '/platform:x64', '/target:exe', '/out:' + reader, '/reference:System.dll', '/reference:System.Core.dll',
    '/reference:System.Security.dll', '/reference:System.Web.Extensions.dll',
    path.resolve('windows-service/tools/SolidWorksDocumentManagerRuntime.cs'), path.resolve('windows-service/tools/AipdmAssemblyAnalyzer.cs')
  ], { windowsHide: true, stdio: 'pipe' });
  const original = await fs.readFile(archivePath), originalHash = sha(original);
  const originalManifest = await validateAssemblyArchive(source(original));
  const keyReader = await import(pathToFileURL(keyModule).href);
  key = await keyReader.readAuthorizedDocumentManagerKey();
  assert.ok(typeof key === 'string' && key.length > 0, 'authorized native reader key unavailable');
  async function analyze(name, bytes, mainEntryKey = null, configurations = []) {
    const manifest = await validateAssemblyArchive(source(bytes));
    const directory = path.join(temporary, name); await fs.mkdir(directory);
    const entries = unzipSync(bytes);
    for (const entry of manifest.entries) {
      const destination = path.resolve(directory, entry.relativePath);
      assert.ok(destination.startsWith(directory + path.sep));
      if (entry.directory) await fs.mkdir(destination, { recursive: true });
      else { await fs.mkdir(path.dirname(destination), { recursive: true }); await fs.writeFile(destination, entries[entry.relativePath]); }
    }
    const request = path.join(temporary, name + '.json');
    await fs.writeFile(request, JSON.stringify({ root: directory, entries: manifest.entries.filter(entry => !entry.directory), mainEntryKey, deliveryConfigurations: configurations }));
    let text;
    try { text = execFileSync(reader, [request], { windowsHide: true, encoding: 'utf8',
      env: { ...process.env, PDM_SOLIDWORKS_DOCUMENT_MANAGER_KEY: key }, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch { throw new Error('DEV129_NATIVE_REFERENCE_READER_FAILED'); }
    const result = JSON.parse(text);
    validateAssemblyAnalysisResult(result, manifest, mainEntryKey, configurations);
    assert.equal(result.parserVersion, 'solidworks-document-manager.assembly.v3');
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(path.join(output, name + '-attempt.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
      .catch(error => { if (error.code !== 'EEXIST') throw error; });
    return { manifest, result };
  }
  const requestedMain = option('--main-entry') ?? process.env.DEV129_REFERENCE_NATIVE_MAIN ?? null;
  if (requestedMain) assert.ok(originalManifest.assemblyEntryKeys.includes(requestedMain));
  const complete = await analyze('complete', original, requestedMain ?? (originalManifest.assemblyEntryKeys.length === 1 ? originalManifest.assemblyEntryKeys[0] : null));
  assert.equal(complete.result.status, 'complete', complete.result.diagnostic);
  const main = complete.result.mainEntryKey;
  const config = complete.result.configurations[0];
  const leaf = config.structure.rows.find(row => row.parentKey === main && row.entryKey && !row.virtual && !row.suppressed &&
    /\.sldprt$/iu.test(complete.manifest.entries.find(entry => entry.entryKey === row.entryKey)?.relativePath ?? ''));
  assert.ok(leaf, 'fixture must have a directly referenced native part');
  const removed = complete.manifest.entries.find(entry => entry.entryKey === leaf.entryKey);
  const files = unzipSync(original), adoptedBytes = Buffer.from(files[removed.relativePath]); delete files[removed.relativePath];
  const missingBytes = Buffer.from(zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) }));
  const missing = await analyze('missing', missingBytes, main, [config.name]);
  assert.notEqual(missing.result.configurations[0].references.status, 'passed');
  const missingRow = missing.result.configurations[0].structure.rows.find(row => !row.entryKey && row.occurrenceKey === leaf.occurrenceKey);
  assert.ok(missingRow, 'missing native reference stays visible');
  const target = assemblyReferenceTarget(missing.manifest, missing.result, main, config.name, missingRow.occurrenceKey);
  assert.equal(target.windowsKey, removed.windowsKey, 'restore at the native reference path');
  const fixed = appendAssemblyReference(missingBytes, missing.manifest, target.relativePath, adoptedBytes);
  const repaired = await analyze('repaired', fixed, main, [config.name]);
  assert.equal(repaired.result.status, 'complete');
  assert.ok(repaired.result.configurations.every(value => value.references.status === 'passed'));
  const restored = repaired.manifest.entries.find(entry => entry.relativePath === target.relativePath);
  assert.equal(restored.sha256, removed.sha256);
  assert.deepEqual(await extractAssemblyArchiveEntry(source(fixed), repaired.manifest, restored.entryKey, adoptedBytes.length), adoptedBytes);
  for (const entry of missing.manifest.entries) assert.equal(repaired.manifest.entries.find(value => value.entryKey === entry.entryKey)?.sha256, entry.sha256);
  assert.equal(sha(await fs.readFile(archivePath)), originalHash, 'original sample stays untouched');
  let nested = null;
  const sub = config.structure.rows.find(row => row.entryKey && row.entryKey !== main && complete.manifest.assemblyEntryKeys.includes(row.entryKey));
  if (sub) {
    const child = config.structure.rows.find(row => row.parentKey === sub.occurrenceKey && row.entryKey && !row.suppressed && !row.virtual);
    assert.ok(child, 'nested fixture needs a real child dependency');
    const subEntry = complete.manifest.entries.find(entry => entry.entryKey === sub.entryKey);
    const childEntry = complete.manifest.entries.find(entry => entry.entryKey === child.entryKey);
    const incompleteFiles = unzipSync(original), subBytes = Buffer.from(incompleteFiles[subEntry.relativePath]);
    delete incompleteFiles[subEntry.relativePath]; delete incompleteFiles[childEntry.relativePath];
    const absentBytes = Buffer.from(zipSync(incompleteFiles, { level: 6, mtime: new Date(2000, 0, 1) }));
    const absent = await analyze('missing-subassembly', absentBytes, main, [config.name]);
    const absentRow = absent.result.configurations[0].structure.rows.find(row => !row.entryKey && row.occurrenceKey === sub.occurrenceKey);
    assert.ok(absentRow);
    const subTarget = assemblyReferenceTarget(absent.manifest, absent.result, main, config.name, absentRow.occurrenceKey);
    const partialBytes = appendAssemblyReference(absentBytes, absent.manifest, subTarget.relativePath, subBytes);
    const partial = await analyze('partial-subassembly', partialBytes, main, [config.name]);
    assert.notEqual(partial.result.configurations[0].references.status, 'passed');
    assert.ok(partial.result.configurations[0].structure.rows.some(row => row.entryKey === sub.entryKey));
    assert.ok(partial.result.configurations[0].structure.rows.some(row => !row.entryKey && row.occurrenceKey === child.occurrenceKey));
    nested = { subassembly: subEntry.relativePath, remainingMissingChild: childEntry.relativePath, status: partial.result.status,
      references: partial.result.configurations[0].references.status, subassemblyFound: true, childStillMissing: true };
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(path.join(output, 'partial-subassembly.json'), JSON.stringify(partial.result, null, 2) + '\n', { flag: 'wx' });
  }
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(path.join(output, 'missing.zip'), missingBytes, { flag: 'wx' });
  await fs.writeFile(path.join(output, 'repaired.zip'), fixed, { flag: 'wx' });
  await fs.writeFile(path.join(output, 'source-entry.bin'), adoptedBytes, { flag: 'wx' });
  for (const [name, value] of [['complete', complete], ['missing', missing], ['repaired', repaired]])
    await fs.writeFile(path.join(output, name + '.json'), JSON.stringify(value.result, null, 2) + '\n', { flag: 'wx' });
  const receipt = { originalSha256: originalHash, nativeExecutableSha256: sha(await fs.readFile(reader)), parserVersion: repaired.result.parserVersion,
    configuration: config.name, missingReference: removed.relativePath, adoptedContentHash: removed.sha256,
    missingStatus: missing.result.status, repairedStatus: repaired.result.status, referenceStatus: repaired.result.configurations[0].references.status,
    originalEntriesPreserved: true, fixedEntryBytesEqual: true, originalSampleUnchanged: true, nested,
    scope: 'real native Document Manager reader on original/missing/repaired copied CAD; product reference path and ZIP composition; no business database writes' };
  await fs.writeFile(path.join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: 'PASS', output, ...receipt }));
} finally {
  key = null;
  if (path.dirname(temporary) !== temporaryBase || !path.basename(temporary).startsWith('dev129-reference-native-')) throw new Error('REFERENCE_NATIVE_CLEANUP_SCOPE_INVALID');
  await fs.rm(temporary, { recursive: true, force: true });
}
