import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, copyFile, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fork, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:net'
import { requestOwner } from './lib/dev-local-managed.mjs'
const execute = promisify(execFile)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(predicate) {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) { const value = await predicate(); if (value) return value; await pause(20) }
  throw new Error('FIXTURE_TIMEOUT')
}
async function json(filename) { try { return JSON.parse(await readFile(filename, 'utf8')) } catch (error) { if (error.code === 'ENOENT') return null; throw error } }

for (const [mode, cleanupFails] of [['solo', false], ['joint', false], ['solo', true]]) test('native owner ' + mode + (cleanupFails ? ' cleanup failure is reported' : ': stale recovery, authenticated reuse and clean stop'), async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dev021-lifecycle-'))
  let owner, closed
  const run = args => execute(process.execPath, ['scripts/dev-local-entry.mjs', ...args], { cwd: root, windowsHide: true, timeout: 12000 })
  const recordFile = path.join(root, '.tmp', 'dev-local', `dev-local-${mode}.json`)
  const readyFile = path.join(root, 'ready.json')
  try {
    await mkdir(path.join(root, 'scripts/lib'), { recursive: true })
    await writeFile(path.join(root, 'package.json'), '{"type":"module"}')
    for (const file of ['dev-local-entry.mjs', 'lib/dev-local-invocation.mjs', 'lib/dev-local-managed.mjs', 'lib/local-host-options.mjs']) await copyFile(new URL(file, import.meta.url), path.join(root, 'scripts', file))
    const occupied = createServer()
    await new Promise(resolve => occupied.listen(0, '127.0.0.1', resolve))
    const port = occupied.address().port
    try {
      await writeFile(path.join(root, '.local-host.local.json'), JSON.stringify({ version: 1,
        origins: { [mode === 'solo' ? 'standalone' : 'integrated']: 'http://localhost:' + port } }))
      if (!cleanupFails) {
        await mkdir(path.dirname(recordFile), { recursive: true })
        const pid = Number((await execute(process.execPath, ['-p', 'process.pid'])).stdout)
        const stale = { version: 1, root, mode, pid, port, token: 'x'.repeat(43) }
        await writeFile(recordFile, JSON.stringify(stale))
        assert.equal(JSON.parse((await run([mode, '--status'])).stdout).state, 'stale-owner')
        await assert.rejects(run([mode]), error => /DEV_LOCAL_RECOVERY_PORT_UNAVAILABLE/.test(error.stderr))
        assert.deepEqual(await json(recordFile), stale)
      }
    } finally { await new Promise(resolve => occupied.close(resolve)) }
    await writeFile(path.join(root, 'scripts', 'local-host.mjs'), `
      import {createServer} from 'node:http'; import {writeFileSync} from 'node:fs';
      const server=createServer((req,res)=>res.end());
      await new Promise(resolve=>server.listen(${port},'127.0.0.1',resolve));
      writeFileSync('ready.json',JSON.stringify({port:server.address().port,args:process.argv.slice(2)}));
      let stopping=false;
      process.on('message',message=>{if(message!=='shutdown'||stopping)return;stopping=true;
        server.close(()=>setTimeout(()=>{writeFileSync('lease-released','yes');process.exit(${cleanupFails ? 2 : 0})},150));
      });
      if(process.connected)process.on('disconnect',()=>process.emit('message','shutdown'));
    `)
    owner = fork(path.join(root, 'scripts/dev-local-entry.mjs'), [mode, '--no-browser'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
    let errors = ''
    owner.stderr.on('data', data => { errors += data })
    closed = new Promise((resolve, reject) => { owner.once('error', reject); owner.once('close', code => resolve(code)) })
    const ready = await until(() => json(readyFile))
    assert.deepEqual(ready.args, mode === 'solo' ? ['--standalone', '--no-browser'] : ['--integrated', '--no-browser'])
    const record = await json(recordFile)
    const result = await run([mode, '--status'])
    const status = JSON.parse(result.stdout)
    assert.equal(status.mode, mode); assert.equal(status.state, 'owner-running')
    assert.equal(status.pid, owner.pid); assert.ok(status.childPid > 0)
    assert.equal(result.stdout.includes(record.token), false)
    await assert.rejects(requestOwner({ ...record, token: 'x'.repeat(43) }, 'stop'), /OWNER_UNVERIFIED/)
    assert.equal((await json(recordFile)).pid, owner.pid)
    assert.match((await run([mode])).stdout, /already running/)
    assert.deepEqual(await json(recordFile), record)
    const other = await run([mode === 'solo' ? 'joint' : 'solo', '--stop'])
    assert.equal(JSON.parse(other.stdout).state, 'not-managed')
    assert.equal((await json(recordFile)).pid, owner.pid)
    if (cleanupFails) {
      await assert.rejects(run([mode, '--stop']), error => /DEV_LOCAL_STOP_CLEANUP_FAILED/.test(error.stderr))
      await assert.rejects(run([mode, '--status']), error => /DEV_LOCAL_STOP_CLEANUP_FAILED/.test(error.stderr))
      assert.equal((await json(recordFile)).cleanupFailed, true)
      await assert.rejects(run([mode]), error => /DEV_LOCAL_STOP_CLEANUP_FAILED/.test(error.stderr))
    } else {
      const stopped = await run([mode, '--stop'])
      assert.equal(JSON.parse(stopped.stdout.trim().split('\n').at(-1)).state, 'stopped')
      assert.equal(await json(recordFile), null)
    }
    assert.equal(await closed, cleanupFails ? 2 : 0, errors)
    assert.equal(await readFile(path.join(root, 'lease-released'), 'utf8'), 'yes')
    // Confirm the task-owned App socket was released, without inspecting daily ports.
    const probe = createServer()
    await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(ready.port, '127.0.0.1', resolve) })
    await new Promise(resolve => probe.close(resolve))
  } finally {
    if (owner?.connected) owner.send('shutdown', () => {})
    if (closed) {
      let timer
      try { await Promise.race([closed, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('FIXTURE_CLEANUP_TIMEOUT')), 10000) })]) }
      finally { clearTimeout(timer) }
    }
    await rm(root, { recursive: true, force: true })
  }
})

test('concurrent stale recovery starts only one native child', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'pdm-owner-race-'))
  const filename = path.join(root, '.tmp/dev-local/dev-local-solo.json')
  const probe = createServer()
  try {
    await mkdir(path.join(root, 'scripts/lib'), { recursive: true })
    await mkdir(path.dirname(filename), { recursive: true })
    for (const file of ['dev-local-entry.mjs', 'lib/dev-local-invocation.mjs', 'lib/dev-local-managed.mjs', 'lib/local-host-options.mjs'])
      await copyFile(new URL(file, import.meta.url), path.join(root, 'scripts', file))
    await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve))
    const port = probe.address().port
    await new Promise(resolve => probe.close(resolve))
    const pid = Number((await execute(process.execPath, ['-p', 'process.pid'])).stdout)
    await writeFile(filename, JSON.stringify({ version: 1, root, mode: 'solo', pid, port, token: 'x'.repeat(43) }))
    const binding = path.join(root, '.local-host.local.json')
    await writeFile(binding, JSON.stringify({ version: 1, origins: { standalone: 'http://localhost:' + port } }))
    await writeFile(path.join(root, 'scripts/local-host.mjs'), `
      import { appendFileSync } from 'node:fs'
      appendFileSync('starts', '1')
      setTimeout(() => process.exit(0), 900)
    `)
    const run = () => execute(process.execPath, ['scripts/dev-local-entry.mjs', 'solo', '--no-browser'],
      { cwd: root, windowsHide: true, timeout: 10000, env: { ...process.env, PDM_LOCAL_HOST_BINDING: binding } })
    const results = await Promise.allSettled([run(), run()])
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.match(results.find(result => result.status === 'rejected').reason.stderr, /DEV_LOCAL_(START_BUSY|OWNER_EXISTS)/)
    assert.equal(await readFile(path.join(root, 'starts'), 'utf8'), '1')
    assert.equal(await json(filename), null)
  } finally {
    if (probe.listening) await new Promise(resolve => probe.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
})

test('an unverified live PID/control record never receives an OS signal or a replacement owner', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dev021-unverified-'))
  const sockets = new Set()
  const foreign = createServer(socket => { sockets.add(socket); socket.on('error', () => {}); socket.on('close', () => sockets.delete(socket)); socket.resume(); socket.end('{}\n') })
  try {
    await new Promise(resolve => foreign.listen(0, '127.0.0.1', resolve))
    await mkdir(path.join(root, 'scripts/lib'), { recursive: true })
    await mkdir(path.join(root, '.tmp', 'dev-local'), { recursive: true })
    await writeFile(path.join(root, 'package.json'), '{"type":"module"}')
    for (const file of ['dev-local-entry.mjs', 'lib/dev-local-invocation.mjs', 'lib/dev-local-managed.mjs', 'lib/local-host-options.mjs']) await copyFile(new URL(file, import.meta.url), path.join(root, 'scripts', file))
    await writeFile(path.join(root, '.local-host.local.json'), '{"version":1}')
    const filename = path.join(root, '.tmp', 'dev-local', 'dev-local-solo.json')
    const record = { version: 1, root, mode: 'solo', pid: process.pid, port: foreign.address().port, token: 'x'.repeat(43) }
    await writeFile(filename, JSON.stringify(record))
    for (const args of [['--status'], ['--stop'], []]) {
      await assert.rejects(execute(process.execPath, ['scripts/dev-local-entry.mjs', ...args], { cwd: root, windowsHide: true, timeout: 10000 }), error => /DEV_LOCAL_OWNER_(UNVERIFIED|EXISTS)/.test(error.stderr))
      assert.deepEqual(await json(filename), record)
    }
    assert.equal(foreign.listening, true)
  } finally { for (const socket of sockets) socket.destroy(); await new Promise(resolve => foreign.close(resolve)); await rm(root, { recursive: true, force: true }) }
})
