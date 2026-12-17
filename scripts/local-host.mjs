import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { spawn, execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
import { localHostOrigin, resolveLocalHostOptions, startSoloParsers } from './lib/local-host-options.mjs'
import { warmLocalHostReceiver } from './local-host-receiver.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const { filename, mode } = resolveLocalHostOptions(process.argv.slice(2), root)
const binding = JSON.parse(readFileSync(filename, 'utf8'))
const origin = localHostOrigin(binding, mode)
const endpoint = new URL(origin)
const database = new URL(binding.databaseUrl)
if (!['postgres:','postgresql:'].includes(database.protocol) ||
  !['127.0.0.1','localhost','[::1]'].includes(database.hostname) ||
  !/^\/jenfu_local_[a-z0-9_]+$/.test(database.pathname) ||
  ![binding.dataDirectory,binding.repositoryDirectory].every(value => path.isAbsolute(value))) throw new Error('LOCAL_HOST_BINDING_INVALID')
for (const directory of [binding.dataDirectory,binding.repositoryDirectory]) {
  const relative = path.relative(path.join(root,'data'),path.resolve(directory))
  if (!relative || relative !== '..' && !relative.startsWith('..'+path.sep) && !path.isAbsolute(relative)) throw new Error('LOCAL_HOST_PRIMARY_DATA_FORBIDDEN')
}
const env = { ...process.env, NODE_ENV:'development', PDM_LOCAL_HOST_MODE:mode,
  JENFU_LOCAL_HOST_MODE:mode, JENFU_LOCAL_HOST_RELAY_FILE:mode === 'integrated' ? binding.relayFile : '',
  PDM_AUTH_MODE:'firebase_bff', PDM_JENFU_PLATFORM_AUTH_MODE:'on', PDM_JENFU_ENTITLEMENT_MODE:'enforce',
  PDM_DB_PROVIDER:'postgres', PDM_POSTGRES_URL:database.href, PDM_POSTGRES_POOLER_MODE:'off',
  DEV010_N2_DATABASE_BOUNDARY:'required',
  PDM_DATA_DIR:binding.dataDirectory, PDM_REPOSITORY_DIR:binding.repositoryDirectory,
  PDM_STORAGE_PROVIDER:'local_repository', PDM_PUBLIC_BASE_URL:origin,
  PDM_SESSION_REVOCATION_ENABLED:'1', PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED:'1',
  PDM_SESSION_REVIEWER_AUTHORITY_ENABLED:'1', PDM_SHARED_WORK_REVIEW_WRITE_ENABLED:'1',
  PDM_SESSION_ISSUER:`ai-pdm-local-host:${mode}:${origin}`, PDM_SESSION_AUDIENCE:'ai-pdm',
  PDM_SESSION_CURRENT_KEY_ID:'local-host-v1', PDM_SESSION_CURRENT_SECRET:binding.sessionKeys?.[mode],
  PDM_JENFU_SSO_HANDOFF_MODE:mode === 'integrated' ? 'on' : 'off',
  PDM_JENFU_SSO_BROKER_ORIGIN:mode === 'integrated' ? binding.platformOrigin : '',
  PDM_LOCAL_HOST_CALLER_TOKEN:mode === 'integrated' ? binding.callerToken : '',
  PDM_NEXT_DIST_DIR:`.tmp/next-local-host-${endpoint.port}`
}
for (const key of ['PDM_LOCAL_PRINCIPAL_SANDBOX','PDM_LOCAL_TEST_ADMIN','JENFU_LOCAL_SANDBOX_MODE',
  'PDM_SESSION_PREVIOUS_KEY_ID','PDM_SESSION_PREVIOUS_SECRET']) delete env[key]
if (!/^[A-Za-z0-9_-]{43,}$/.test(env.PDM_SESSION_CURRENT_SECRET ?? '') ||
  mode === 'integrated' && (!/^[A-Za-z0-9_-]{43}$/.test(binding.callerToken ?? '') ||
    !/^http:\/\/(localhost|127\.0\.0\.1):[0-9]+$/.test(binding.platformOrigin ?? ''))) throw new Error('LOCAL_HOST_KEYS_REQUIRED')
if (process.argv.includes('--check')) {
  console.log(JSON.stringify({mode,root,origin,database:database.pathname.slice(1),dataDirectory:binding.dataDirectory,
    repositoryDirectory:binding.repositoryDirectory,callback:mode === 'integrated' ? origin+'/api/auth/jenfu-sso/callback' : null}))
} else {
  const packages = JSON.parse(readFileSync(path.join(root,'package-lock.json'),'utf8')).packages
  const missing = Object.entries(packages).filter(([key, pkg]) => {
    if (!key || pkg.optional || pkg.link) return false
    try { return JSON.parse(readFileSync(path.join(root,key,'package.json'),'utf8')).version !== pkg.version }
    catch { return true }
  }).map(([key]) => key)
  if (missing.length) throw new Error(`LOCAL_DEPENDENCIES_INVALID: ${missing.length} missing or mismatched: ${missing.slice(0,5).join(', ')}. Restore dependencies from package-lock.json.`)
  const requireLocal = createRequire(import.meta.url)
  requireLocal.resolve('next/dist/bin/next')
  requireLocal.resolve('@next/env')
  const execute = promisify(execFile)
  // Managed PostgreSQL start/stop, lock waits and Windows ownership checks can exceed 30s.
  // Only data-service lifecycle commands get this bound; OCR preparation remains 30s.
  const dataServiceTimeoutMs = 180000
  let lease, child, parsers, stopping = false, shutdownSent = false
  const startup = new AbortController()
  async function shutdown() {
    stopping = true
    startup.abort()
    // The device revoke API must remain available until both workers have left.
    await parsers?.stop()
    if (child?.connected && !shutdownSent) {
      shutdownSent = true
      child.send('shutdown', error => { if (error) console.error('LOCAL_HOST_CHILD_SHUTDOWN_SEND_FAILED') })
    }
  }
  const onMessage = message => { if (message === 'shutdown') shutdown() }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  if (process.send) {
    process.on('message', onMessage)
    process.once('disconnect', shutdown)
  }
  const consumer = 'ai-pdm:'+mode+':'+createHash('sha256').update(path.resolve(root).toLowerCase()).digest('hex').slice(0,16)+':'+randomUUID()
  const dataCommand = async (command, extra = []) => {
    if (!path.isAbsolute(binding.dataServiceCli ?? '') || !path.isAbsolute(binding.dataServiceBinding ?? '')) {
      throw new Error('LOCAL_HOST_INSTALLED_DATA_SERVICE_REQUIRED')
    }
    const started = Date.now()
    let stage = 'execute'
    try {
      const result = await execute(process.execPath,[binding.dataServiceCli,command,'--binding',binding.dataServiceBinding,
        '--consumer',consumer,'--worktree',root,...extra],{windowsHide:true,timeout:dataServiceTimeoutMs})
      stage = 'decode'
      return JSON.parse(result.stdout)
    } catch (error) {
      const elapsedMs = Date.now() - started
      const timedOut = error?.code === 'ETIMEDOUT' || (error?.killed === true && elapsedMs >= dataServiceTimeoutMs - 100)
      const code = stage === 'decode' ? 'LOCAL_HOST_DATA_SERVICE_RESPONSE_INVALID'
        : timedOut ? 'LOCAL_HOST_DATA_SERVICE_TIMEOUT' : 'LOCAL_HOST_DATA_SERVICE_FAILED'
      // execFile errors retain the full command, private binding paths, stdout and stderr.
      // Replace them rather than attaching a raw cause or printing those values.
      throw Object.assign(new Error(code), { code, operation: command, stage, timeoutMs: dataServiceTimeoutMs, elapsedMs,
        exitCode: typeof error?.code === 'number' ? error.code : null,
        processCode: typeof error?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code) ? error.code : undefined,
        signal: typeof error?.signal === 'string' && /^SIG[A-Z0-9]+$/.test(error.signal) ? error.signal : null,
        killed: error?.killed === true })
    }
  }
  try {
  if (binding.dataServiceCli) {
    lease = await dataCommand('acquire')
    if (lease.host !== database.hostname || Number(lease.port) !== Number(database.port || 5432)) {
      throw new Error('LOCAL_HOST_DATA_SERVICE_TARGET_MISMATCH')
    }
  } else if (binding.dataServiceMode !== 'external') throw new Error('LOCAL_HOST_DATA_SERVICE_BINDING_REQUIRED')
  if (!stopping) {
  // Match dev:server's existing predev step when starting Next directly.
  await execute(process.execPath,['scripts/prepare-dev-082-ocr-assets.mjs'],{cwd:root,windowsHide:true,timeout:30000})
  // An external database is owned by its provider. This launcher only starts the App.
  await new Promise((resolve,reject) => {
    const socket=net.createConnection({host:database.hostname,port:Number(database.port || 5432)})
    socket.setTimeout(5000)
    socket.once('connect',()=>{socket.destroy();resolve()})
    socket.once('error',reject)
    socket.once('timeout',()=>{socket.destroy();reject(new Error('LOCAL_HOST_DATABASE_UNAVAILABLE'))})
  })
  }
  if (!stopping) {
  child=spawn(process.execPath,['scripts/local-host-next.mjs','dev','--webpack','--hostname','127.0.0.1','--port',endpoint.port],
    {cwd:root,env,stdio:['inherit','inherit','inherit','ipc'],windowsHide:true})
  const exited = new Promise((resolve,reject)=>{
    child.once('error',reject)
    child.once('exit',code=>{process.exitCode=code ?? 1;resolve()})
  })
  {
    try {
      const ready = async () => {
        if (mode === 'integrated') {
          const routes = await warmLocalHostReceiver(origin, { signal: startup.signal })
          if (!stopping) console.log(JSON.stringify({ event: 'LOCAL_HOST_RECEIVER_READY', origin, routes }))
        }
        const signal = AbortSignal.any([startup.signal, AbortSignal.timeout(180000)])
        while (!signal.aborted) {
          const response = await fetch(origin + '/login', { method:'HEAD', redirect:'manual', signal }).catch(() => null)
          if (response?.status === 200) {
            if (!stopping && child.exitCode === null && !signal.aborted) {
              console.error(`Local URL: ${origin}`)
              parsers = startSoloParsers({ mode, origin, root, filename })
            }
            return
          }
          if (!signal.aborted) await new Promise(resolve => setTimeout(resolve, 500))
        }
        if (!startup.signal.aborted) throw new Error('LOCAL_HOST_LOGIN_NOT_READY')
      }
      await Promise.race([exited, ready()])
    } catch (error) {
      if (error?.diagnostic) console.error(JSON.stringify({ event: 'LOCAL_HOST_RECEIVER_WARMUP_FAILED', ...error.diagnostic }))
      if (!stopping) { shutdown(); await exited; throw new Error('LOCAL_HOST_WARMUP_FAILED', {cause:error}) }
    } finally { startup.abort() }
  }
  await exited
  }
  } finally {
    try {
      await parsers?.stop()
      if (lease) await dataCommand('release',['--lease',lease.lease])
    } finally {
      process.off('SIGINT', shutdown)
      process.off('SIGTERM', shutdown)
      process.off('message', onMessage)
      process.off('disconnect', shutdown)
      if (process.connected) process.disconnect()
    }
  }
}
