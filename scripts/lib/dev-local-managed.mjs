// App-owned lifecycle channel. No process enumeration, OS kill or Platform imports.
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { createServer, createConnection } from 'node:net'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { localHostOrigin, resolveLocalHostOptions } from './local-host-options.mjs'
import { fork } from 'node:child_process'
import path from 'node:path'

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
export async function readOwner(filename, root, mode) {
  let record
  try { record = JSON.parse(await readFile(filename, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return null; throw new Error('DEV_LOCAL_OWNER_INVALID') }
  if (record.version !== 1 || record.root !== root || record.mode !== mode ||
      !Number.isSafeInteger(record.pid) || record.pid < 1 || record.pid > 2147483647 ||
      ('cleanupFailed' in record && typeof record.cleanupFailed !== 'boolean') ||
      !Number.isInteger(record.port) || record.port < 1 || record.port > 65535 ||
      !/^[A-Za-z0-9_-]{43}$/.test(record.token ?? '')) throw new Error('DEV_LOCAL_OWNER_INVALID')
  return record
}
export function requestOwner(record, action) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: '127.0.0.1', port: record.port })
    let received = ''
    const fail = () => { socket.destroy(); reject(new Error('DEV_LOCAL_OWNER_UNVERIFIED')) }
    socket.setTimeout(2000, fail)
    socket.on('error', fail)
    socket.on('connect', () => socket.write(JSON.stringify({ token: record.token, action }) + '\n'))
    socket.on('data', chunk => {
      received += chunk
      if (received.length > 4096) return fail()
      if (!received.includes('\n')) return
      try {
        const value = JSON.parse(received.trim())
        if (value.root !== record.root || value.mode !== record.mode || value.pid !== record.pid) return fail()
        socket.destroy(); resolve(value)
      } catch { fail() }
    })
    socket.on('end', () => { if (!received.includes('\n')) fail() })
  })
}
function pidAbsent(pid) {
  try { process.kill(pid, 0); return false }
  catch (error) { if (error.code === 'ESRCH') return true; throw new Error('DEV_LOCAL_OWNER_UNVERIFIED') }
}
// The OS releases the guard even if the launcher dies during recovery.
async function withStartGuard(filename, run) {
  const win = process.platform === 'win32'
  const key = createHash('sha256').update(win ? filename.toLowerCase() : filename).digest('hex')
  const endpoint = win ? `\\\\.\\pipe\\ai-pdm-start-${key}`
    : process.platform === 'linux' ? `\0ai-pdm-start-${key}`
      : { host: '127.0.0.1', port: 40000 + parseInt(key.slice(0, 8), 16) % 20000, exclusive: true }
  const guard = createServer(socket => socket.destroy())
  try {
    await new Promise((resolve, reject) => { guard.once('error', reject); guard.listen(endpoint, resolve) })
  } catch { throw new Error('DEV_LOCAL_START_BUSY: retry --status') }
  try { return await run() } finally { await new Promise(resolve => guard.close(resolve)) }
}

async function claimOwner(filename, record, args) {
  const { root, mode } = record
  const old = await readOwner(filename, root, mode)
  if (old?.cleanupFailed) throw new Error('DEV_LOCAL_STOP_CLEANUP_FAILED')
  const options = resolveLocalHostOptions(args, root)
  const binding = JSON.parse(await readFile(options.filename, 'utf8'))
  const origin = localHostOrigin(binding, options.mode)
  const port = Number(new URL(origin).port)
  const writeOwner = () => writeFile(filename, JSON.stringify({ ...record, appPort: port }), { flag: 'wx', mode: 0o600 })
  if (!old) { await writeOwner(); return true }
  if (!pidAbsent(old.pid)) {
    const status = await requestOwner(old, 'status')
    if (status.state !== 'owner-running' || !status.childPid || old.appPort !== port ||
        pidAbsent(status.childPid)) throw new Error('DEV_LOCAL_OWNER_EXISTS: use --status')
    const response = await fetch(`http://127.0.0.1:${port}/`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(5000) }).catch(() => null)
    if (!response || response.status >= 500) throw new Error('DEV_LOCAL_OWNER_EXISTS: host not ready; use --status')
    console.log(`Local URL: ${origin} (already running)`)
    return false
  }
  if (old.appPort !== undefined && old.appPort !== port) throw new Error('DEV_LOCAL_BINDING_CHANGED')
  const probe = createServer(socket => socket.destroy())
  try {
    await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen({ host: '127.0.0.1', port, exclusive: true }, resolve) })
  } catch { throw new Error('DEV_LOCAL_RECOVERY_PORT_UNAVAILABLE: owner record retained') }
  try {
    const current = await readOwner(filename, root, mode)
    if (current?.token !== old.token || current.pid !== old.pid || current.cleanupFailed || !pidAbsent(old.pid))
      throw new Error('DEV_LOCAL_OWNER_UNVERIFIED')
    await unlink(filename)
    await writeOwner()
    console.log(`Recovered stale ${mode} owner (PID ${old.pid})`)
    return true
  } finally { await new Promise(resolve => probe.close(resolve)) }
}

export async function runManagedLocalHost({ root, controlDirectory, invocation }) {
  root = path.resolve(root)
  const { mode, action, args, entry } = invocation
  const filename = path.join(controlDirectory, `dev-local-${mode}.json`)
  if (action !== 'start') {
    const existing = await readOwner(filename, root, mode)
    if (!existing || pidAbsent(existing.pid)) {
      const state = existing?.cleanupFailed ? 'cleanup-failed' : existing ? 'stale-owner' : 'not-managed'
      console.log(JSON.stringify({ mode, state, root }))
      if (existing?.cleanupFailed) throw new Error('DEV_LOCAL_STOP_CLEANUP_FAILED')
      return
    }
    const result = await requestOwner(existing, action)
    console.log(JSON.stringify(result))
    if (action === 'stop') {
      const deadline = Date.now() + 45000
      while (Date.now() < deadline) {
        const current = await readOwner(filename, root, mode)
        if (current?.cleanupFailed) throw new Error('DEV_LOCAL_STOP_CLEANUP_FAILED')
        if (!current || current.token !== existing.token) {
          console.log(JSON.stringify({ mode, state: 'stopped', root })); return
        }
        await pause(50)
      }
      throw new Error('DEV_LOCAL_STOP_TIMEOUT: owner is still cleaning up; use --status, no forced kill performed')
    }
    return
  }
  await mkdir(controlDirectory, { recursive: true })
  let child, stopping = false, shutdownSent = false
  const shutdown = () => {
    stopping = true
    if (child?.connected && !shutdownSent) {
      shutdownSent = true
      child.send('shutdown', () => {})
    }
  }
  const onMessage = message => { if (message === 'shutdown') shutdown() }
  const token = randomBytes(32).toString('base64url')
  const server = createServer(socket => {
    socket.setTimeout(2000, () => socket.destroy())
    socket.on('error', () => {})
    let received = '', handled = false
    socket.on('data', chunk => {
      if (handled) return
      received += chunk
      if (received.length > 4096) { socket.destroy(); return }
      if (!received.includes('\n')) return
      handled = true
      try {
        const request = JSON.parse(received.trim())
        const supplied = Buffer.from(request.token ?? '')
        if (supplied.length !== token.length || !timingSafeEqual(supplied, Buffer.from(token)) ||
            !['status', 'stop'].includes(request.action)) { socket.end('{}\n'); return }
        if (request.action === 'stop') shutdown()
        socket.end(JSON.stringify({ root, mode, pid: process.pid, childPid: child?.pid ?? null,
          state: stopping ? 'stopping' : 'owner-running' }) + '\n')
      } catch { socket.destroy() }
    })
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  let recorded = false
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  process.on('message', onMessage)
  if (process.connected) process.on('disconnect', shutdown)
  try {
    recorded = await withStartGuard(filename, () => claimOwner(filename, { version: 1, root, mode,
      pid: process.pid, port: server.address().port, token }, args))
    if (!recorded) return
    if (!stopping) {
      child = fork(path.resolve(root, 'scripts/lib', entry), args, {
        cwd: root, windowsHide: true, stdio: ['inherit', 'inherit', 'inherit', 'ipc'] })
      const closed = new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
      if (stopping) shutdown()
      process.exitCode = await closed ?? 1
    }
  } finally {
    await new Promise(resolve => server.close(resolve))
    if (recorded) {
      const current = await readOwner(filename, root, mode)
      if (current?.token === token) {
        if (stopping && process.exitCode !== 0) {
          await writeFile(filename, JSON.stringify({ ...current, cleanupFailed: true }), { mode: 0o600 })
        } else await unlink(filename)
      }
    }
    process.off('SIGINT', shutdown)
    process.off('SIGTERM', shutdown)
    process.off('message', onMessage)
    process.off('disconnect', shutdown)
    if (process.connected) process.disconnect()
  }
}
