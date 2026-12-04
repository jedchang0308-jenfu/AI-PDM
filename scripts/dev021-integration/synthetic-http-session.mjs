// Dedicated synthetic HTTP sessions. Never attach to a browser or import a caller's state.
import { createHash } from 'node:crypto'
export const portal = 'http://localhost:12000'
export const app = 'http://localhost:12020'
export const issuer = 'urn:jenfu:local-principal-sandbox'
export const people = Object.freeze({ 'pdm-engineer': 'local-catalog-rd', 'pdm-admin': 'local-catalog-pdm-admin' })
export function oldIntentLedgerProof(rows, hashes, now) {
  if (hashes.length !== 2 || hashes[0] === hashes[1] || rows.length !== 2 || rows[0].sessionId === rows[1].sessionId) fail()
  return hashes.map(codeHash => {
    const row = rows.find(r => r.hash === codeHash)
    if (!row || row.principalId !== people['pdm-engineer'] || row.clientId !== 'ai-pdm' ||
        row.callback !== app + '/api/auth/jenfu-sso/callback' || typeof row.sessionId !== 'string' || !row.sessionId ||
        !(row.expires > now && row.expires <= now + 60000)) fail()
    return { codeSha256: codeHash, sourceSessionSha256: createHash('sha256').update(row.sessionId).digest('hex'),
      expiresAt: new Date(row.expires).toISOString(), active: true, unconsumed: true }
  })
}
export function verifyOwnerSignal(plan, signal, phase) {
  for (const key of ['format', 'runId', 'principalId', 'employeeId', 'assignmentId', 'revokeCommandId', 'restoreCommandId']) {
    if (signal?.[key] !== plan[key]) fail()
  }
  if (signal.phase !== phase) fail()
  return signal
}
const fail = () => { throw new Error('SYNTHETIC_HTTP_BOUNDARY_INVALID') }
export function target(input, origin, pathname) {
  if (typeof input !== 'string' || !input) fail()
  const url = new URL(input, origin)
  if (url.origin !== origin || url.username || url.password || (pathname && url.pathname !== pathname)) fail()
  return url.href
}
export function verifySession(body, identity) {
  if (!people[identity] || body?.session?.identityIssuer !== issuer || body.session.principalId !== people[identity]) fail()
  return body.session
}
export async function call(context, input, { method = 'GET', data, headers = {} } = {}) {
  const url = new URL(input, app)
  if (![app, portal].includes(url.origin) || url.username || url.password) fail()
  const response = await context.fetch(url.href, { method, maxRedirects: 0,
    headers: { ...headers, origin: url.origin }, ...(data === undefined ? {} : { data }) })
  return { status: response.status(), location: response.headers().location,
    body: await response.json().catch(() => null) }
}
export async function centralLogin(context, identity) {
  if (!people[identity]) fail()
  const response = await call(context, portal + '/api/auth/local-test/session', { method: 'POST', data: { identityId: identity } })
  if (response.status === 403) return { denied: 'central-principal-denied' }
  if (response.status !== 200) throw new Error('SYNTHETIC_CENTRAL_LOGIN_DENIED')
  const me = await call(context, portal + '/api/auth/me')
  if (me.status !== 200 || me.body?.loginSource !== 'central_test' || me.body?.user?.principalId !== people[identity]) fail()
  return { status: 200 }
}
// Next dev may dispose idle route bundles. Finish compilation before issuing
// a short-lived intent; these anonymous probes must stop at the real guard.
export async function warmRevocationReceiver(context) {
  const observations = []
  for (const origin of [portal, app]) {
    for (const suffix of ['/readback', '']) {
      const pathname = '/api/internal/pdm-session-revocation/v1' + suffix, started = Date.now()
      const response = await call(context, origin + pathname, { method: 'POST', data: {} })
      if (response.status !== 401 || response.body?.code !== 'pdm_revocation_caller_invalid') throw new Error('SYNTHETIC_RECEIVER_WARMUP_FAILED')
      observations.push({ origin, pathname, status: response.status, code: response.body.code, elapsedMs: Date.now() - started })
    }
  }
  return observations
}
export async function stage(context, returnTo = '/numbering/drawings') {
  const start = await call(context, app + '/api/auth/jenfu-sso/start?returnTo=' + encodeURIComponent(returnTo))
  if (![302, 303, 307].includes(start.status)) throw new Error('SYNTHETIC_SSO_START_FAILED')
  // Start the conservative budget before the request that issues the 60-second code.
  const stagedAt = Date.now()
  const authorize = await call(context, target(start.location, portal, '/api/sso/authorize'))
  if (authorize.status !== 303) throw new Error('SYNTHETIC_AUTHORIZE_DENIED')
  const url = new URL(authorize.location, portal)
  if (url.origin === portal && url.pathname === '/login' && url.searchParams.get('reason') === 'application-not-available') {
    return { denied: 'application-not-available' }
  }
  return { callback: target(authorize.location, app, '/api/auth/jenfu-sso/callback'), stagedAt, notAfter: stagedAt + 55000 }
}
export async function consume(context, intent) {
  if (!intent.callback) return { denied: intent.denied }
  const callback = await call(context, target(intent.callback, app, '/api/auth/jenfu-sso/callback'))
  if (![302, 303, 307].includes(callback.status)) throw new Error('SYNTHETIC_CALLBACK_FAILED')
  const result = new URL(target(callback.location, app))
  const error = result.searchParams.get('auth_error')
  if (error) {
    if (!['sso_principal_stale', 'principal_access_denied', 'principal_not_active', 'sso_code_invalid'].includes(error)) {
      throw new Error('SYNTHETIC_UNEXPECTED_CALLBACK_ERROR')
    }
    return { denied: error }
  }
  return { path: result.pathname }
}
export async function login(context, identity) {
  const central = await centralLogin(context, identity)
  if (central.denied) return central
  const result = await consume(context, await stage(context))
  if (result.denied) return result
  const me = await call(context, app + '/api/auth/me')
  if (me.status !== 200) throw new Error('SYNTHETIC_NATIVE_LOGIN_DENIED')
  verifySession(me.body, identity)
  return { status: 200, path: result.path }
}
export function validateStored(record, windowId) {
  if (record?.format !== 'ai-pdm.synthetic-http-state.v1' || record.windowId !== windowId ||
      !people[record.identity] || !Array.isArray(record.storageState?.cookies) || !record.storageState.cookies.length ||
      record.storageState.origins?.length) fail()
  let native = false
  for (const cookie of record.storageState.cookies) {
    if (cookie.domain !== 'localhost' || cookie.path !== '/' ||
        !/^(pdm_host_integrated_[a-f0-9]{12}|jenfu_portal_session_local_host_integrated|ai_pdm_sso_tx)$/.test(cookie.name)) fail()
    if (cookie.name.startsWith('pdm_host_integrated_')) {
      let claims
      try { claims = JSON.parse(Buffer.from(cookie.value.split('.')[1], 'base64url').toString()) } catch { fail() }
      verifySession({ session: claims }, record.identity); native = true
    }
  }
  if (!native) fail()
  return record.storageState
}
