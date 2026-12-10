import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { zipSync } from 'fflate';
import { validateAssemblyArchive } from '../src/lib/assembly-archive.ts';
import { aggregateAssemblyBomRows, assemblyBomRowKey } from '../src/lib/drawing-assembly-bom.ts';
import { compareAssemblyBomSources } from '../src/lib/assembly-bom-comparison.ts';
import { readWindowsDpapiSecret } from '../src/lib/windows-dpapi-secret-provider.ts';
import { validateAssemblyAnalysisResult } from '../src/lib/assembly-analysis-result.ts';

const root = process.cwd();
const source = process.env.DEV129_NATIVE_SOURCE;
const secretReference = process.env.DEV129_DM_SECRET_REFERENCE;
assert.ok(source && path.isAbsolute(source), 'supply an existing isolated native sample directory');
assert.ok(secretReference?.endsWith('.dpapi'), 'supply an authorized local secret reference');
const output = path.resolve(process.env.DEV129_NATIVE_OUTPUT ?? 'output/qa/dev129-bom-native-' + Date.now());
const temporaryBase = path.resolve('.tmp');
await fs.mkdir(temporaryBase, { recursive: true });
const temporary = await fs.mkdtemp(path.join(temporaryBase, 'dev129-source-native-'));
const compiler = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe';
const runtimeSource = path.resolve('windows-service/tools/SolidWorksDocumentManagerRuntime.cs');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const compile = (destination, sources) => execFileSync(compiler, [
  '/nologo', '/platform:x64', '/target:exe', '/out:' + destination,
  '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Security.dll',
  '/reference:System.Web.Extensions.dll', ...sources,
], { windowsHide: true, stdio: 'pipe' });
try {
  await fs.mkdir(output, { recursive: true });
  const fixtureRuntime = path.join(temporary, 'FixtureRuntime.cs');
  const runtimeText = await fs.readFile(runtimeSource, 'utf8');
  const writable = runtimeText.replace(/(Enum\.ToObject\(parameters\[1\]\.ParameterType, documentType\),\s*)true,/u, '$1false,');
  assert.notEqual(writable, runtimeText, 'exact copied-runtime read-only argument');
  await fs.writeFile(fixtureRuntime, writable);
  const author = path.join(temporary, 'FixtureAuthor.exe');
  const reader = path.join(temporary, 'AipdmAssemblyAnalyzer.exe');
  compile(author, [fixtureRuntime, path.resolve('scripts/dev129-bom-quantity-fixture.cs')]);
  compile(reader, [runtimeSource, path.resolve('windows-service/tools/AipdmAssemblyAnalyzer.cs')]);
  let key = await readWindowsDpapiSecret(secretReference);
  const variants = [];
  for (const [name, quantity] of [['before', '1'], ['unchanged', '1'], ['after', '2']]) {
    const directory = path.join(temporary, name);
    await fs.cp(source, directory, { recursive: true });
    if(process.env.DEV129_NATIVE_DRAWING) await fs.copyFile(process.env.DEV129_NATIVE_DRAWING,path.join(directory,'main.SLDDRW'));
    execFileSync(author, [directory, path.join(directory, 'A0033.SLDPRT')], {
      windowsHide: true, input: JSON.stringify({ key, quantity, configuration: '預設' }), stdio: ['pipe', 'pipe', 'pipe'],
    });
    await fs.writeFile(path.join(directory,'fixture-source.txt'),name);
    const entries = {};
    for (const file of await fs.readdir(directory)) {
      if (/\.(?:SLDASM|SLDPRT|SLDDRW|txt)$/iu.test(file)) entries[file] = new Uint8Array(await fs.readFile(path.join(directory, file)));
    }
    const archive = Buffer.from(zipSync(entries));
    const manifest = await validateAssemblyArchive({
      byteSize: archive.length, readRange: async (start, end) => archive.subarray(start, end),
      stream: async function* (start = 0, end = archive.length) { yield archive.subarray(start, end); },
    });
    const main = manifest.entries.find(entry => /\.sldasm$/iu.test(entry.relativePath));
    assert.ok(main);
    const requestPath = path.join(temporary, name + '.json');
    await fs.writeFile(requestPath, JSON.stringify({
      root: directory, entries: manifest.entries.filter(entry => !entry.directory), mainEntryKey: main.entryKey,
      deliveryConfigurations: ['預設'],
    }));
    const raw = JSON.parse(execFileSync(reader, [requestPath], {
      windowsHide: true, env: { ...process.env, PDM_SOLIDWORKS_DOCUMENT_MANAGER_KEY: key }, encoding: 'utf8',
    }));
    assert.equal(raw.status, 'complete', raw.diagnostic);
    validateAssemblyAnalysisResult(raw, manifest, main.entryKey, ['預設']);
    assert.equal(raw.parserVersion, 'solidworks-document-manager.assembly.v3');
    assert.ok(raw.configurations[0].structure.rows.length >= raw.configurations[0].bom.rows.length);
    const pkg = { archive_sha256: manifest.sha256, main_entry_key: main.entryKey };
    const projected = { ...raw, configurations: raw.configurations.map(config => {
      const keys = new Map(config.bom.rows.map(row => [row.occurrenceKey, assemblyBomRowKey(pkg, config.name, row)]));
      const rows = config.bom.rows.map(row => ({
        ...row, rowKey: keys.get(row.occurrenceKey), parentKey: keys.get(row.parentKey) ?? row.parentKey,
        partId: 'fixture-part-' + row.entryKey, disposition: row.disposition === 'excluded' ? 'excluded' : 'matched',
      }));
      return { ...config, bom: { rows: aggregateAssemblyBomRows(rows, [manifest.sha256, main.entryKey, config.name]) } };
    }) };
    await fs.writeFile(path.join(output, name + '.zip'), archive,{flag:'wx'});
    await fs.writeFile(path.join(output, name + '-native.json'), JSON.stringify(raw, null, 2),{flag:'wx'});
    variants.push({ manifest, projected, nativeExecutableSha256: sha256(await fs.readFile(reader)) });
  }
  key = null;
  const [before, unchanged, after] = variants;
  const target = before.manifest.entries.find(entry => entry.relativePath === 'A0033.SLDPRT');
  const oldRow = before.projected.configurations[0].bom.rows.find(row => row.entryKey === target.entryKey);
  const newRow = after.projected.configurations[0].bom.rows.find(row => row.entryKey === target.entryKey);
  assert.equal(oldRow.quantity, '2');
  assert.equal(newRow.quantity, '4');
  const result = compareAssemblyBomSources({
    previous: before.projected, next: after.projected, previousManifest: before.manifest, nextManifest: after.manifest,
    overrides: { 預設: { [oldRow.rowKey]: { quantity: '3' } } },
  });
  assert.equal(result.changes.預設[newRow.rowKey].reason, 'cad_changed');
  assert.equal(result.changes.預設[newRow.rowKey].previousQuantity, '3');
  assert.equal(result.overrides.預設[newRow.rowKey]?.quantity, undefined);
  assert.notEqual(before.manifest.sha256, after.manifest.sha256);
  const unchangedRow=unchanged.projected.configurations[0].bom.rows.find(row=>row.entryKey===target.entryKey);
  const retained=compareAssemblyBomSources({
    previous:before.projected,next:unchanged.projected,previousManifest:before.manifest,nextManifest:unchanged.manifest,
    overrides:{預設:{[oldRow.rowKey]:{quantity:'3'}}},
  });
  assert.notEqual(before.manifest.sha256,unchanged.manifest.sha256);
  assert.equal(unchangedRow.quantity,'2');
  assert.equal(retained.overrides.預設[unchangedRow.rowKey].quantity,'3');
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({
    status: 'PASS', scope: 'real copied CAD, Document Manager, production aggregation and source comparison; fixture Part IDs',
    beforeSha256: before.manifest.sha256, afterSha256: after.manifest.sha256,
    beforeCadQuantity: oldRow.quantity, manualQuantity: '3', afterCadQuantity: newRow.quantity,
    nativeExecutableSha256: before.nativeExecutableSha256,unchangedSourceManualRetained:true,
    originalFilesWritten: false, businessDatabaseWrites: false,
  }, null, 2),{flag:'wx'});
  console.log(JSON.stringify({ status: 'PASS', output, before: oldRow.quantity, manual: '3', after: newRow.quantity }));
} finally {
  assert.equal(path.dirname(temporary), temporaryBase);
  assert.ok(path.basename(temporary).startsWith('dev129-source-native-'));
  await fs.rm(temporary, { recursive: true, force: true });
}
