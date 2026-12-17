import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { localHostOrigin, resolveLocalHostOptions } from './lib/local-host-options.mjs';

// Separate credentials and native work directory; never reads the installed service's credentials.
const account = process.argv[2] ?? 'administrator';
assert.ok(['administrator', 'engineer'].includes(account));
const { filename } = resolveLocalHostOptions([], process.cwd());
const origin = localHostOrigin(JSON.parse(await fs.readFile(filename, 'utf8')), 'standalone');
assert.ok(['http://localhost:1021', 'http://127.0.0.1:1021'].includes(origin));
const guard = createServer(socket => socket.destroy());
let stopping = false;
function stop() { stopping = true; }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
if (process.send) {
  process.on('message', message => { if (message === 'shutdown') stop(); });
  process.once('disconnect', stop);
}
try {
  const acquired = await new Promise((resolve, reject) => {
    guard.once('error', error => error.code === 'EADDRINUSE' ? resolve(false) : reject(error));
    guard.listen(`\\\\.\\pipe\\ai-pdm-1021-parser-${account}`, () => resolve(true));
  });
  if (acquired && !stopping) await run();
  else if (!acquired) console.log(JSON.stringify({ event: 'LOCAL_PARSER_ALREADY_RUNNING', account }));
} finally {
  if (guard.listening) guard.close();
  if (process.connected) process.disconnect();
}

async function run() {
  await fs.mkdir(path.resolve('.tmp'), { recursive: true });
  const dir = await fs.mkdtemp(path.resolve('.tmp/local-parser-'));
  process.env.ProgramData = path.join(dir, 'program-data');
  let cookie = '', deviceId, instanceId;
  const token = randomBytes(32).toString('base64url');
  const hash = value => createHash('sha256').update(value).digest('hex');
  async function request(endpoint, data, device = false, instance = false) {
    const response = await fetch(origin + endpoint, { method: data === undefined ? 'GET' : 'POST',
      redirect: 'error', signal: AbortSignal.timeout(stopping ? 5000 : 30000), headers: { origin, 'content-type': 'application/json',
        'idempotency-key': randomUUID(), ...(device ? { authorization: `Bearer ${token}` } : { cookie }),
        ...(instance ? { 'x-pdm-worker-id': `${deviceId}:${instanceId}` } : {}) },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(`${endpoint}:${response.status}:${typeof body.error === 'string' ? body.error : body.code ?? 'failed'}`), { status: response.status });
    return body;
  }
  async function revokeOwnDevice() {
    await request('/api/auth/local-host', { id: account });
    for (let attempt = 0; ; attempt++) {
      // Concurrent cleanup can conflict. Re-read before any retry, never touch another device.
      const list = await request('/api/settings/windows-service/devices');
      const own = list.devices.find(item => item.id === deviceId);
      if (!own || own.status === 'revoked') return;
      try {
        await request(`/api/settings/windows-service/devices/${deviceId}/revoke`, { expectedRowVersion: own.rowVersion });
        return;
      } catch (error) {
        if (attempt >= 2 || ![409, 503].includes(error.status)) throw error;
        await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)));
      }
    }
  }
  try {
    const mode = await request('/api/auth/mode');
    assert.equal(mode.localHostStandalone, true);
    if (stopping) return;
    await request('/api/auth/local-host', { id: account });
    const devices = await request('/api/settings/windows-service/devices');
    if (devices.devices.some(item => item.ownedByCurrentUser && item.connection === 'online' &&
        item.serviceVersion === 'local-parser' && Date.now() - Date.parse(item.lastSeenAt) < 30000)) {
      console.log(JSON.stringify({ event: 'LOCAL_PARSER_REUSED', account }));
      return;
    }
    if (stopping) return;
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
    const { runWindowsWorker } = await import(pathToFileURL(path.join(dir, 'service/worker.mjs')));
    if (stopping) return;
    await request('/api/windows-service/report', { busy: false, supportsAssembly: true }, true, true);
    console.log(JSON.stringify({ event: 'LOCAL_PARSER_READY', account, pid: process.pid, origin, deviceId, directory: dir }));
    await runWindowsWorker({ credentials: { baseUrl: origin, token }, workerId: `${deviceId}:${instanceId}`,
      isStopping: () => stopping || existsSync(path.join(dir, 'stop')),
      log: (event, detail) => console.log(JSON.stringify({ event, reason: detail?.reason })) });
  } finally {
    stopping = true;
    try {
      if (deviceId) await revokeOwnDevice();
    } finally {
      if (cookie) await request('/api/auth/logout', {}).catch(() => console.warn('LOCAL_PARSER_LOGOUT_FAILED'));
      assert.equal(path.dirname(dir), path.resolve('.tmp'));
      assert.ok(path.basename(dir).startsWith('local-parser-'));
      await fs.rm(dir, { recursive: true, force: true });
    }
    console.log(JSON.stringify({ event: 'LOCAL_PARSER_STOPPED', account, deviceId }));
  }
}
