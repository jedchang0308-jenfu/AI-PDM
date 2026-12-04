import test from 'node:test'
import assert from 'node:assert/strict'
import { app, portal, issuer, people, call, login, stage, validateStored, verifyOwnerSignal, warmRevocationReceiver, oldIntentLedgerProof } from './synthetic-http-session.mjs'

function context(responses) {
  const calls = []
  return { calls, async fetch(url, options) {
    calls.push({ url, ...options })
    const next = responses.shift(); assert(next, 'unexpected request')
    return { status: () => next.status, headers: () => ({ location: next.location }), json: async () => next.body }
  } }
}
test('fresh synthetic login uses the normal session, PKCE start, authorize and callback endpoints', async () => {
  const ctx = context([
    { status: 200 }, { status: 200, body: { loginSource: 'central_test', user: { principalId: people['pdm-engineer'] } } },
    { status: 303, location: portal + '/api/sso/authorize?state=test' },
    { status: 303, location: app + '/api/auth/jenfu-sso/callback?code=test&state=test' },
    { status: 303, location: '/numbering/drawings' },
    { status: 200, body: { session: { identityIssuer: issuer, principalId: people['pdm-engineer'] } } },
  ])
  assert.equal((await login(ctx, 'pdm-engineer')).status, 200)
  assert.deepEqual(ctx.calls[0].data, { identityId: 'pdm-engineer' })
  assert(ctx.calls.every(c => c.maxRedirects === 0 && c.headers.origin === new URL(c.url).origin))
})
test('foreign redirect is rejected before sending an authorization request or code', async () => {
  const ctx = context([{ status: 303, location: 'https://untrusted.invalid/api/sso/authorize?code=secret' }])
  await assert.rejects(stage(ctx), /SYNTHETIC_HTTP_BOUNDARY_INVALID/)
  assert.equal(ctx.calls.length, 1)
})
test('old-intent budget begins before code issuance and remains shorter than the code lifetime', async () => {
  const ctx = context([{ status: 303, location: portal + '/api/sso/authorize' },
    { status: 303, location: app + '/api/auth/jenfu-sso/callback?code=test&state=test' }])
  const before = Date.now(), intent = await stage(ctx)
  assert(intent.stagedAt >= before && intent.stagedAt <= Date.now())
  assert.equal(intent.notAfter - intent.stagedAt, 55000)
})
test('HTTP client rejects any origin outside the two fixed task origins', async () => {
  const ctx = context([])
  await assert.rejects(call(ctx, 'http://localhost:1020/api/auth/me'), /SYNTHETIC_HTTP_BOUNDARY_INVALID/)
  assert.equal(ctx.calls.length, 0)
})
test('a verified Google source is rejected even if its displayed principal matches', async () => {
  const ctx = context([{ status: 200 }, { status: 200, body: { loginSource: 'google', user: { principalId: people['pdm-engineer'] } } }])
  await assert.rejects(login(ctx, 'pdm-engineer'), /SYNTHETIC_HTTP_BOUNDARY_INVALID/)
  assert.equal(ctx.calls.length, 2)
})
test('only an explicit 403 is a central denial; an unavailable service is not a rejection PASS', async () => {
  assert.deepEqual(await login(context([{ status: 403 }]), 'pdm-engineer'), { denied: 'central-principal-denied' })
  await assert.rejects(login(context([{ status: 503 }]), 'pdm-engineer'), /SYNTHETIC_CENTRAL_LOGIN_DENIED/)
})
test('stored state is restricted to this synthetic window, issuer, identity and local cookie names', () => {
  const cookie = claims => ({ name: 'pdm_host_integrated_123456789abc', domain: 'localhost', path: '/', value: 'a.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.b' })
  const record = { format: 'ai-pdm.synthetic-http-state.v1', windowId: 'unit', identity: 'pdm-engineer', storageState: { cookies: [cookie({ identityIssuer: issuer, principalId: people['pdm-engineer'] })], origins: [] } }
  assert.equal(validateStored(record, 'unit'), record.storageState)
  assert.throws(() => validateStored(record, 'other'), /SYNTHETIC_HTTP_BOUNDARY_INVALID/)
  const real = structuredClone(record); real.storageState.cookies = [cookie({ identityIssuer: 'https://securetoken.google.com/jenfu-platform-nonprod', principalId: people['pdm-engineer'] })]
  assert.throws(() => validateStored(real, 'unit'), /SYNTHETIC_HTTP_BOUNDARY_INVALID/)
  const unknown = structuredClone(record); unknown.storageState.cookies.push({ name: 'unrecognized', domain: 'localhost', path: '/', value: 'secret' })
  assert.throws(() => validateStored(unknown, 'unit'), /SYNTHETIC_HTTP_BOUNDARY_INVALID/)
})
test('owner signals bind the same target, run and both exact command IDs', () => {
  const plan = { format: 'jenfu.dev021.pdm-owner-signal.v1', runId: 'unit', principalId: 'local-catalog-rd', employeeId: 'employee-local-catalog-rd', assignmentId: 'assignment', revokeCommandId: 'one', restoreCommandId: 'two' }
  assert.equal(verifyOwnerSignal(plan, { ...plan, phase: 'restored' }, 'restored').phase, 'restored')
  for (const key of Object.keys(plan)) assert.throws(() => verifyOwnerSignal(plan, { ...plan, phase: 'restored', [key]: 'wrong' }, 'restored'), /SYNTHETIC_HTTP_BOUNDARY_INVALID/)
  assert.throws(() => verifyOwnerSignal(plan, { ...plan, phase: 'writer-ready' }, 'restored'), /SYNTHETIC_HTTP_BOUNDARY_INVALID/)
})
test('receiver warmup finishes only at the real anonymous guard before any short code request', async () => {
  const ctx = context(Array.from({ length: 4 }, () => ({ status: 401, body: { code: 'pdm_revocation_caller_invalid' } })))
  const observations = await warmRevocationReceiver(ctx)
  assert.equal(observations.length, 4)
  assert(ctx.calls.every(c => c.method === 'POST' && Object.keys(c.data).length === 0 && !c.headers.authorization))
  assert(ctx.calls.every(c => /^\/api\/internal\/pdm-session-revocation\/v1(?:\/readback)?$/.test(new URL(c.url).pathname)))
})
test('warmup never treats unexpected access, unavailable service or another denial as readiness', async () => {
  for (const response of [{ status: 200 }, { status: 503 }, { status: 403 }, { status: 401, body: { code: 'different_error' } }]) {
    const ctx = context([response])
    await assert.rejects(warmRevocationReceiver(ctx), /SYNTHETIC_RECEIVER_WARMUP_FAILED/)
    assert.equal(ctx.calls.length, 1)
  }
})
test('old intent proof requires two live rows from distinct sources and emits hashes only', () => {
  const rows=['a','b'].map((hash,i)=>({hash,sessionId:'synthetic-private-'+i,principalId:people['pdm-engineer'],clientId:'ai-pdm',callback:app+'/api/auth/jenfu-sso/callback',expires:59000}))
  const proof=oldIntentLedgerProof(rows,['a','b'],1000)
  assert.equal(proof.length,2);assert.notEqual(proof[0].sourceSessionSha256,proof[1].sourceSessionSha256)
  assert(!JSON.stringify(proof).includes('synthetic-private'))
  for(const invalid of [rows.slice(1),[rows[0],{...rows[1],sessionId:rows[0].sessionId}],[rows[0],{...rows[1],expires:999}],
    [rows[0],{...rows[1],principalId:'other-principal'}]])assert.throws(()=>oldIntentLedgerProof(invalid,['a','b'],1000),/SYNTHETIC_HTTP_BOUNDARY_INVALID/)
})
