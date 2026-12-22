import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import test from 'node:test'
import { createRecoveryServer, recoveryResponse } from './dev121-principal-only-recovery-server.mjs'

const dockerfile = readFileSync(new URL('../infra/google-cloud/dev-117-production-release/principal-only-recovery.Dockerfile', import.meta.url), 'utf8')
const cloudBuild = readFileSync(new URL('../infra/google-cloud/dev-117-production-release/principal-only-recovery-cloudbuild.yaml', import.meta.url), 'utf8')

test('recovery revision exposes only a static startup probe and never authorizes a business request', () => {
  assert.equal(recoveryResponse('GET', '/login').status, 200)
  for (const [method, path] of [
    ['POST', '/login'], ['GET', '/'], ['GET', '/api/auth/me'],
    ['POST', '/api/auth/jenfu-sso/callback'], ['GET', '/api/numbering/permissions'],
    ['POST', '/api/numbering/parts'], ['GET', '/api/health/ready'],
    ['GET', '/login/anything'],
  ]) {
    const result = recoveryResponse(method, path)
    assert.equal(result.status, 503, `${method} ${path}`)
    assert.equal(result.headers['cache-control'], 'no-store')
    assert.equal(result.headers['retry-after'], '60')
    assert.equal(Object.keys(result.headers).some((name) => name === 'set-cookie' || name === 'location'), false)
  }
})

test('recovery server does not echo request secrets or set a session', async () => {
  const server = createRecoveryServer().listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const origin = `http://127.0.0.1:${server.address().port}`
    const response = await fetch(`${origin}/api/auth/me?token=secret`, {
      method: 'GET', headers: { cookie: '__session=secret' },
    })
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('set-cookie'), null)
    assert.equal(response.headers.get('location'), null)
    assert.doesNotMatch(await response.text(), /secret/u)
  } finally {
    server.close()
    await once(server, 'close')
  }
})

test('recovery image is source-labeled, pinned and isolated from app/database dependencies', () => {
  assert.match(dockerfile, /node:24\.20\.0-alpine@sha256:[a-f0-9]{64}/u)
  assert.match(dockerfile, /RUN apk upgrade --no-cache/u)
  assert.match(dockerfile, /USER 65532:65532/u)
  assert.match(dockerfile, /org\.opencontainers\.image\.revision="\$\{SOURCE_REVISION\}"/u)
  assert.match(dockerfile, /COPY --chown=65532:65532 scripts\/dev121-principal-only-recovery-server\.mjs/u)
  assert.doesNotMatch(dockerfile, /COPY .*\b(src|db|\.next|node_modules)\b/u)
  assert.match(cloudBuild, /dir: source/u)
  assert.match(cloudBuild, /SOURCE_REVISION=\$\{_SOURCE_REVISION\}/u)
  assert.match(cloudBuild, /\$\{_IMAGE_URI\}:dev121-recovery-\$\{_SOURCE_REVISION\}/u)
})

test('maintenance API and status remain public and DB-free', () => {
  const status = recoveryResponse('GET', '/api/service-status')
  assert.equal(status.status, 503)
  assert.equal(status.headers['content-type'], 'application/json')
  assert.equal(JSON.parse(status.body).state, 'maintenance')
  assert.equal(JSON.parse(recoveryResponse('POST', '/api/numbering/records').body).code, 'SERVICE_MAINTENANCE')
  assert.match(recoveryResponse('GET','/').body, /立即重試/)
})

test('first visit waits through stale/read-only service and returns once without replay', async () => {
  const { headers, body } = recoveryResponse('GET', '/')
  const script = /<script>([^<]+)<\/script>/u.exec(body)[1]
  assert.ok(headers['content-security-policy'].includes('sha256-' + createHash('sha256').update(script).digest('base64')))
  let timer, calls = 0
  const redirects = []
  const now = Date.now()
  let state = 'ready', updatedAt = new Date(0), expiresAt = new Date(0).toISOString()
  const context = {
    window: { addEventListener() {} }, document: { addEventListener() {} },
    location: { replace: (url) => redirects.push(url) },
    clearTimeout() {}, setTimeout(fn) { timer = fn }, AbortSignal, AbortController,
    Date: { now: () => now, parse: Date.parse },
    fetch: async (url, options) => {
      if (url === '/api/service-status' && !options.method && options.cache === 'no-store') calls++
      return Response.json({ version: 1, state, expiresAt, updatedAt, eventId:'test', scope:'all' })
    },
  }
  await runInNewContext(script, context)
  assert.deepEqual(redirects, [])
  expiresAt = new Date(Date.now() + 60000).toISOString()
  state = 'read_only'
  await timer()
  assert.deepEqual(redirects, [])
  state = 'ready'
  for (const [issued,end] of [[2001,90000],[1000,1000],[1000,999],[-1000,0]]) {
    updatedAt = new Date(now+issued)
    expiresAt = new Date(now+end).toISOString()
    await timer()
    assert.deepEqual(redirects, [])
  }
  updatedAt = new Date(now+2000)
  expiresAt = new Date(now+90000).toISOString()
  await timer()
  await timer()
  assert.equal(calls, 7)
  assert.deepEqual(redirects, ['/'])
})

test('rollback requires database and native anonymous denial, never replays a write', async () => {
  const script = /<script>([^<]+)<\/script>/u.exec(recoveryResponse('GET','/').body)[1]
  let timer, guard = 'wrong', db = 'unavailable'
  const redirects = [], reads = []
  const context = {
    window: { addEventListener() {} }, document: { addEventListener() {} },
    location: { replace: url => redirects.push(url) },
    clearTimeout() {}, setTimeout(fn) { timer = fn }, AbortSignal, AbortController,
    fetch: async (url, options) => {
      reads.push([url,options.method,options.credentials])
      if (url === '/api/service-status') return new Response(null,{status:404})
      if (url === '/api/health/ready') return Response.json({status:db})
      if (url === '/api/numbering/permissions') return Response.json({code:guard},{status:401})
      throw new Error(url)
    }
  }
  await runInNewContext(script, context)
  db = 'ready'
  await timer()
  assert.deepEqual(redirects, [])
  guard = 'auth_session_invalid'
  await timer()
  assert.deepEqual(redirects, ['/'])
  assert.equal(reads.length,8)
  assert.ok(reads.every(([,method,credentials])=>!method && credentials === 'omit'))
})

for (const legacy of [false,true]) test('return discards stale '+(legacy ? 'legacy guard' : 'ready')+' before navigation', async () => {
  const script = /<script>([^<]+)<\/script>/u.exec(recoveryResponse('GET','/').body)[1]
  const bus = Object.assign(new EventTarget(), { hidden:false })
  let resolveOld, calls = 0, timer
  const redirects = []
  const ready = () => Response.json({version:1,state:'ready',scope:'all',eventId:'new',
    updatedAt:new Date(),expiresAt:new Date(Date.now()+60000)})
  const context = {
    window:bus, document:bus, AbortSignal, AbortController,
    location:{replace:url=>redirects.push(url)}, clearTimeout(){}, setTimeout(fn){timer=fn},
    fetch: async path => {
      if (path === '/api/service-status') {
        calls++
        if (calls === 2) return new Response(null,{status:503})
        if (calls > 2) return ready()
        if (legacy) return new Response(null,{status:404})
      }
      if (path === '/api/health/ready') return Response.json({status:'ready'})
      return new Promise(resolve=>{resolveOld=resolve})
    }
  }
  const pending = runInNewContext(script, context)
  await new Promise(resolve=>setImmediate(resolve))
  bus.hidden = true
  bus.dispatchEvent(new Event('visibilitychange'))
  bus.dispatchEvent(new Event('offline'))
  bus.dispatchEvent(new Event('online'))
  assert.equal(calls,1)
  bus.hidden = false
  bus.dispatchEvent(new Event('visibilitychange'))
  resolveOld(legacy ? Response.json({code:'auth_session_invalid'},{status:401}) : ready())
  await pending
  assert.deepEqual(redirects,[])
  assert.equal(calls,2)
  await timer()
  bus.dispatchEvent(new Event('online'))
  assert.deepEqual(redirects,['/'])
  assert.equal(calls,3)
})
