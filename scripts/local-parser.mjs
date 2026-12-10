import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Separate credentials and native work directory; never reads the installed service's credentials.
const binding = JSON.parse(await fs.readFile('.local-host.local.json', 'utf8'));
const origin = binding.origins.standalone;
assert.ok(['http://localhost:1021', 'http://127.0.0.1:1021'].includes(origin));
const dir = await fs.mkdtemp(path.resolve('.tmp/local-parser-'));
process.env.ProgramData = path.join(dir, 'program-data');
let stopping = false, cookie = '', deviceId, instanceId, heartbeat;
process.once('SIGINT', () => { stopping = true; });
process.once('SIGTERM', () => { stopping = true; });
const token = randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
async function request(endpoint, data, device = false, instance = false) {
  const response = await fetch(origin + endpoint, { method: data === undefined ? 'GET' : 'POST',
    signal: AbortSignal.timeout(120000), headers: { origin, 'content-type': 'application/json',
      'idempotency-key': randomUUID(), ...(device ? { authorization: `Bearer ${token}` } : { cookie }),
      ...(instance ? { 'x-pdm-worker-id': `${deviceId}:${instanceId}` } : {}) },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${endpoint}:${response.status}:${typeof body.error === 'string' ? body.error : body.code ?? 'failed'}`);
  return body;
}
try {
  const mode = await request('/api/auth/mode');
  assert.equal(mode.localHostStandalone, true);
  await request('/api/auth/local-host', { id: 'administrator' });
  const code = randomBytes(32).toString('base64url');
  const enrollment = await request('/api/settings/windows-service/enrollments', { requestId: randomUUID(), codeHash: hash(code) });
  deviceId = randomUUID(); instanceId = randomUUID();
  await request('/api/windows-service/enroll', { enrollmentId: enrollment.id, code, deviceId,
    credentialHash: hash(token), name: '1021 本機隔離解析機', serviceVersion: 'local-parser', protocolVersion: 1 });
  const own = await request('/api/windows-service/self', undefined, true);
  await request('/api/windows-service/start', { instanceId, expectedRowVersion: own.rowVersion,
    serviceVersion: 'local-parser', protocolVersion: 1 }, true);
  await fs.mkdir(path.join(dir, 'service'));
  await fs.cp('C:/Program Files/AI-PDM Windows Service/extractors', path.join(dir, 'extractors'), { recursive: true });
  execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', [
    '/nologo', '/platform:x64', '/target:exe', '/out:' + path.join(dir, 'extractors/AipdmAssemblyAnalyzer.exe'),
    '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Security.dll', '/reference:System.Web.Extensions.dll',
    path.resolve('windows-service/tools/SolidWorksDocumentManagerRuntime.cs'), path.resolve('windows-service/tools/AipdmAssemblyAnalyzer.cs'),
  ], { windowsHide: true, stdio: 'pipe' });
  for (const name of ['worker.mjs', 'metadata-mapper.mjs', 'assembly-analysis.mjs'])
    await fs.copyFile(path.join('windows-service/service', name), path.join(dir, 'service', name));
  await fs.copyFile('config/solidworks-metadata-field-aliases.json', path.join(dir, 'service/solidworks-metadata-field-aliases.json'));
  await fs.writeFile(path.join(dir, 'owner.json'), JSON.stringify({ purpose: '1021 isolated parser', pid: process.pid,
    origin, deviceId, startedAt: new Date().toISOString(), cleanup: 'SIGINT then revoke device and remove this directory' }));
  const pulse = () => request('/api/windows-service/heartbeat', { instanceId }, true, true);
  await pulse();
  heartbeat = setInterval(() => void pulse().catch(() => { stopping = true; }), 10000);
  console.log(JSON.stringify({ event: 'LOCAL_PARSER_READY', pid: process.pid, origin, deviceId, directory: dir }));
  const { runWindowsWorker } = await import(pathToFileURL(path.join(dir, 'service/worker.mjs')));
  await runWindowsWorker({ credentials: { baseUrl: origin, token }, workerId: `${deviceId}:${instanceId}`,
    isStopping: () => stopping || existsSync(path.join(dir, 'stop')),
    log: (event, detail) => console.log(JSON.stringify({ event, reason: detail?.reason })) });
} finally {
  stopping = true; clearInterval(heartbeat);
  if (deviceId) {
    await request('/api/auth/local-host', { id: 'administrator' });
    const own = await request('/api/windows-service/self', undefined, true).catch(async () => {
      const list = await request('/api/settings/windows-service/devices').catch(() => null);
      return list?.devices?.find(item => item.id === deviceId) ?? null;
    });
    if (own) await request(`/api/settings/windows-service/devices/${deviceId}/revoke`, { expectedRowVersion: own.rowVersion });
  }
  assert.equal(path.dirname(dir), path.resolve('.tmp'));
  assert.ok(path.basename(dir).startsWith('local-parser-'));
  await fs.rm(dir, { recursive: true, force: true });
  console.log(JSON.stringify({ event: 'LOCAL_PARSER_STOPPED', deviceId }));
}
