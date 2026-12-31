import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { request } from 'playwright'
import pg from 'pg'
import { DatabaseSync } from 'node:sqlite'
import { captureFunctionCounts, functionDelta } from './function-counts.mjs'
import { safeFailure } from './safe-window-error.mjs'
import { app, portal, people, call, login, centralLogin, stage, consume, verifySession, validateStored, verifyOwnerSignal, warmRevocationReceiver, oldIntentLedgerProof } from './synthetic-http-session.mjs'

const [phase, windowId, attempt] = process.argv.slice(2)
if (attempt && (phase !== 'observe' || !/^[a-z0-9-]{1,12}$/.test(attempt))) throw new Error('SYNTHETIC_HTTP_BOUNDARY_INVALID')
const signalId = attempt ? `${windowId}-${attempt}` : windowId
if (!['preflight', 'baseline', 'ordinary', 'observe', 'denied-login', 'restored', 'cleanup'].includes(phase) || !/^[a-z0-9-]{1,60}$/.test(windowId ?? '')) {
  throw new Error('Use preflight|baseline|ordinary|observe|denied-login|restored|cleanup <task-window-id>')
}
const base = path.resolve('.tmp/dev021-integration'), folder = path.join(base, 'private', 'synthetic-http-' + windowId)
await fs.mkdir(folder, { recursive: true })
const contexts = [], read = async name => JSON.parse(await fs.readFile(path.join(folder, name), 'utf8'))
const save = (name, value) => fs.writeFile(path.join(folder, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
const ensure = (value, code = 'SYNTHETIC_CHECK_FAILED') => { if (!value) throw new Error(code) }
const trace = async () => (await fs.readFile(path.join(base, 'pdm-query-trace.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse)
const hash = value => createHash('sha256').update(value).digest('hex')
const pid = () => Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', '(Get-NetTCPConnection -LocalPort 12020 -State Listen).OwningProcess | Select-Object -Unique'], { windowsHide: true, encoding: 'utf8' }).trim())
async function fresh() { const context = await request.newContext({ timeout: 10000 }); contexts.push(context); return context }
async function stored(name) {
  const record = await read(name), storageState = validateStored(record, windowId)
  const context = await request.newContext({ storageState, timeout: 10000 }); contexts.push(context); return context
}
async function persist(name, context, identity = 'pdm-engineer') {
  const record = { format: 'ai-pdm.synthetic-http-state.v1', windowId, identity, storageState: await context.storageState() }
  validateStored(record, windowId); await save(name, record)
}
async function me(context, identity = 'pdm-engineer') {
  const response = await call(context, app + '/api/auth/me')
  ensure(response.status === 200); verifySession(response.body, identity); return response
}
async function measured(action, loginExpected = false) {
  const rows = await trace(), workerPid = pid(), hookHash = hash(await fs.readFile('scripts/dev021-integration/pdm-call-trace.mjs'))
  ensure(rows.some(r => r.kind === 'hook-ready' && r.pid === workerPid && r.hookSha256 === hookHash), 'NOT_RUN_ACTUAL_WORKER_HOOK_NOT_READY')
  const before = await captureFunctionCounts()
  let value = {}, actionError
  try { value = await action() } catch (error) { actionError = error }
  await new Promise(resolve => setTimeout(resolve, 1300))
  // One extra normal request allows the same idle-LIFO backend to report statistics.
  if (value.drain) await value.drain()
  const after = await captureFunctionCounts(), all = await trace(), slice = all.slice(rows.length), deltas = functionDelta(before, after)
  const count = kind => slice.filter(r => r.kind === kind).length
  const sources = [...new Set(slice.filter(r => r.kind.endsWith('sql') || r.kind === 'effective-authority').map(r => r.pid))]
  const evidence = { phase, windowId, workerPid, workerPidAfter: pid(), hookHash, traceStart: rows.length, traceEnd: all.length,
    sourcePids: sources, counts: { effective: count('effective-authority'), upstreamSql: count('upstream-sql'), upstreamHttp: count('upstream-http'), localSql: count('local-sql') },
    before, after, nonzeroFunctionDeltas: deltas.filter(r => r.calls), value: { ...value, drain: undefined },
    ...(actionError ? { actionError: safeFailure(actionError) } : {}) }
  const file = path.join(base, `synthetic-http-${windowId}-${phase}-counts-${Date.now()}.json`)
  await fs.writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' }); result.evidence.push(file)
  if (actionError) throw actionError
  ensure(evidence.workerPidAfter === workerPid && sources.every(source => rows.some(r => r.kind === 'hook-ready' && r.pid === source && r.hookSha256 === hookHash)), 'NOT_RUN_SERVER_GENERATION_CHANGED')
  ensure(count('effective-authority') === (loginExpected ? 1 : 0))
  if (loginExpected) ensure(deltas.filter(r => r.schema === 'orgmaster_contract' && r.name === 'read_ai_pdm_principal_effective_grants_v6').reduce((n, r) => n + r.calls, 0) === 1)
  else ensure(count('upstream-sql') === 0 && count('upstream-http') === 0 && count('local-sql') > 0 && deltas.every(r => r.calls === 0))
  return evidence.value
}
async function loginAndSave(name) {
  const context = await fresh()
  result.login = await measured(async () => {
    const accepted = await login(context, 'pdm-engineer'); ensure(accepted.status === 200)
    return { status: accepted.status, path: accepted.path, drain: () => me(context) }
  }, true)
  await persist(name, context); return context
}
async function restoreBusiness() {
  const context = await fresh(), accepted = await login(context, 'pdm-engineer'); ensure(accepted.status === 200)
  await persist('restored.json', context)
  const resource = await read('resource.json'), permissions = await call(context, app + '/api/numbering/permissions'), baseline = await read('permissions.json')
  ensure(permissions.status === 200 && JSON.stringify(permissions.body.pages) === JSON.stringify(baseline.pages) && JSON.stringify(permissions.body.actions) === JSON.stringify(baseline.actions))
  const url = app + '/api/pdm/drawing-revision-works/' + resource.workId, before = await call(context, url); ensure(before.status === 200)
  const updated = await call(context, url, { method: 'PATCH', data: before.body.data.payload, headers: {
    'if-match': '"' + before.body.data.rowVersion + '"', 'x-pdm-workbench-contract': before.body.meta.contractToken, 'idempotency-key': 'dev021-synthetic-restore-' + windowId } })
  ensure(updated.status === 200)
  const after = await call(context, url)
  ensure(after.status === 200 && after.body.data.rowVersion === before.body.data.rowVersion + 1 && JSON.stringify(after.body.data.payload) === JSON.stringify(before.body.data.payload))
  return { loginStatus: 200, readStatus: after.status, patchStatus: updated.status, rowVersionBefore: before.body.data.rowVersion, rowVersionAfter: after.body.data.rowVersion, payloadUnchanged: true, nestedCounters: 'NOT_MEASURED_AUTH_RECOVERY' }
}
let plan, readyWritten = false, probesWritten = false
async function signal(file, phase, value) {
  await fs.writeFile(file, JSON.stringify({ ...plan, phase, at: new Date().toISOString(), ...value }, null, 2), { flag: 'wx' })
}
async function ownerSignal(file, phase, timeoutMs = 180000) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    const stat = await fs.lstat(file).catch(error => { if (error.code !== 'ENOENT') throw error; return null })
    if (stat) { ensure(stat.isFile() && !stat.isSymbolicLink()); return verifyOwnerSignal(plan, JSON.parse(await fs.readFile(file, 'utf8')), phase) }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('NOT_RUN_OWNER_SIGNAL_TIMEOUT')
}
async function grantsAbsent(required = true) {
  const binding = JSON.parse(await fs.readFile(path.join(base, 'private/binding.json'), 'utf8')), url = new URL(binding.databaseUrl)
  ensure(url.hostname === '127.0.0.1' && url.port === '53461' && url.pathname === '/jenfu_local_shared_daily')
  const client = new pg.Client({ connectionString: binding.databaseUrl, connectionTimeoutMillis: 3000 })
  await client.connect()
  try {
    const grants = await client.query('SELECT stable_role_id FROM orgmaster_contract.read_ai_pdm_principal_effective_grants_v6($1,$2)', [people['pdm-engineer'], 'employee-local-catalog-rd'])
    const pending = await client.query('SELECT count(*)::int n FROM ai_pdm_core.reviewer_authority WHERE pending_operation_id IS NOT NULL')
    const target = await client.query('SELECT pending_operation_id::text,source_version::text FROM ai_pdm_core.reviewer_authority WHERE principal_id=$1', [people['pdm-engineer']])
    if (required) ensure(grants.rows.length === 0 && pending.rows[0].n === 0, 'NOT_RUN_WITHDRAWAL_NOT_PUBLISHED')
    return { at: new Date().toISOString(), grantCount: grants.rows.length, pendingCount: pending.rows[0].n, target: target.rows[0] ?? null }
  } finally { await client.end() }
}
async function deniedLogin() {
  const context = await fresh()
  try { const denied = await login(context, 'pdm-engineer'); ensure(denied.denied); return { denied: denied.denied } }
  finally { for (const origin of [app, portal]) await call(context, origin + '/api/auth/logout', { method: 'POST', data: {} }) }
}
const sourceFiles = ['synthetic-http-window.mjs', 'synthetic-http-session.mjs', 'function-counts.mjs', 'pdm-call-trace.mjs', 'safe-window-error.mjs']
const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, hash(await fs.readFile(new URL(file, import.meta.url)))])))
const result = { phase, windowId, result: 'FAIL', sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim(),
  sourceHashes, scope: 'central-test synthetic HTTP only; never Google/browser evidence', evidence: [] }
try {
  if (phase === 'preflight') {
    const counts = await captureFunctionCounts(), rows = await trace(), workerPid = pid()
    const hookHash = hash(await fs.readFile('scripts/dev021-integration/pdm-call-trace.mjs'))
    ensure(rows.some(r => r.kind === 'hook-ready' && r.pid === workerPid && r.hookSha256 === hookHash), 'NOT_RUN_ACTUAL_WORKER_HOOK_NOT_READY')
    result.preflight = { trackFunctions: counts.target.track_functions, trackedFunctions: counts.counts.length, workerPid, hookHash, authenticationRequests: 0 }
    result.result = 'READY_NOT_EXECUTED'
  } else if (phase === 'baseline') {
    // Retire only a bootstrap session minted by this tool family; never load a browser's state.
    if (await fs.stat(path.join(folder, 'bootstrap.json')).catch(() => null)) {
      const bootstrap = await stored('bootstrap.json')
      for (const origin of [app, portal]) ensure([200, 401, 403].includes((await call(bootstrap, origin + '/api/auth/logout', { method: 'POST', data: {} })).status))
    }
    await loginAndSave('baseline.json')
    if (!await fs.stat(path.join(folder, 'unrelated.json')).catch(() => null)) {
      const unrelated = await fresh(); ensure((await login(unrelated, 'pdm-admin')).status === 200)
      await persist('unrelated.json', unrelated, 'pdm-admin')
    } else await me(await stored('unrelated.json'), 'pdm-admin')
    result.result = 'PASS'
  } else if (phase === 'ordinary') {
    const context = await stored('baseline.json')
    result.operations = await measured(async () => {
      await me(context)
      const permissions = await call(context, app + '/api/numbering/permissions'); ensure(permissions.status === 200)
      if (!await fs.stat(path.join(folder, 'permissions.json')).catch(() => null)) await save('permissions.json', permissions.body)
      else {
        const baseline = await read('permissions.json')
        ensure(JSON.stringify(permissions.body.pages) === JSON.stringify(baseline.pages) && JSON.stringify(permissions.body.actions) === JSON.stringify(baseline.actions))
      }
      const existing = await fs.stat(path.join(folder, 'resource.json')).catch(() => null)
      if (existing) {
        const resource = await read('resource.json'), url = app + '/api/pdm/drawing-revision-works/' + resource.workId
        const before = await call(context, url); ensure(before.status === 200)
        const updated = await call(context, url, { method: 'PATCH', data: before.body.data.payload, headers: {
          'if-match': '"' + before.body.data.rowVersion + '"', 'x-pdm-workbench-contract': before.body.meta.contractToken, 'idempotency-key': 'dev021-synthetic-ordinary-' + windowId } })
        ensure(updated.status === 200)
        const after = await call(context, url); ensure(after.status === 200 && after.body.data.rowVersion === before.body.data.rowVersion + 1 && JSON.stringify(after.body.data.payload) === JSON.stringify(before.body.data.payload))
        await save('last-work.json', after.body)
        return { marker: resource.marker, workId: resource.workId, patchStatus: updated.status, readStatus: after.status, rowVersion: after.body.data.rowVersion, payloadUnchanged: true, drain: () => me(context) }
      }
      const marker = 'DEV021_SYNTHETIC_' + windowId
      const created = await call(context, app + '/api/numbering/records', { method: 'POST',
        headers: { 'idempotency-key': 'dev021-synthetic-' + windowId },
        data: { coreName: marker, itemKind: 'manufactured', structureType: 'single_part', drawingRequested: true, drawingOnly: true, drawingPurposeCode: 'M' } })
      ensure(created.status === 201 && created.body?.drawingWork?.workId)
      const resource = { workId: created.body.drawingWork.workId, drawingId: created.body.drawingWork.drawingId, marker }
      await save('resource.json', resource) // Preserve a known write result before subsequent reads/assertions.
      const work = await call(context, app + '/api/pdm/drawing-revision-works/' + resource.workId); ensure(work.status === 200)
      await save('last-work.json', work.body)
      return { marker, workId: resource.workId, createStatus: created.status, readStatus: work.status, rowVersion: work.body.data.rowVersion, drain: () => me(context) }
    })
    await save('ordinary-pass.json', { result: 'PASS', evidence: result.evidence })
    result.result = 'PASS'
  } else if (phase === 'observe') {
    const orgRoot = process.env.DEV021_ORGMASTER_ROOT
    ensure(orgRoot && path.isAbsolute(orgRoot), 'DEV021_ORGMASTER_ROOT_REQUIRED')
    const orgSignals = path.join(orgRoot, 'output/dev060-local-host')
    ensure((await fs.stat(orgSignals)).isDirectory(), 'DEV021_ORGMASTER_SIGNALS_REQUIRED')
    // Auth revocation and nested-count evidence are independent. A fresh, verified
    // bootstrap is sufficient here; the measurement window may run after restore.
    const primary = await fs.stat(path.join(folder, 'baseline.json')).catch(() => null) ? 'baseline.json' : 'bootstrap.json'
    const context = await stored(primary); await me(context)
    const resource = await read('resource.json'), resourceUrl = app + '/api/pdm/drawing-revision-works/' + resource.workId
    const priorWork = await call(context, resourceUrl); ensure(priorWork.status === 200)
    if (!await fs.stat(path.join(folder, 'permissions.json')).catch(() => null)) {
      const permissions = await call(context, app + '/api/numbering/permissions'); ensure(permissions.status === 200)
      await save('permissions.json', permissions.body)
    }
    // A separate normal synthetic actor is the unrelated-session control.
    if (!await fs.stat(path.join(folder, 'unrelated.json')).catch(() => null)) {
      const unrelated = await fresh(); ensure((await login(unrelated, 'pdm-admin')).status === 200)
      await persist('unrelated.json', unrelated, 'pdm-admin')
    }
    // Callback failures may clear their own cookies; retain an untouched native
    // observer and use two independent Portal sessions for the two old intents.
    const intentContextA = await stored(primary), intentContextB = await fresh()
    ensure((await centralLogin(intentContextB, 'pdm-engineer')).status === 200)
    const portalSourceHash = async client => {
      const cookie = (await client.storageState()).cookies.find(c => c.name === 'jenfu_portal_session_local_host_integrated')
      ensure(cookie?.value); return hash(cookie.value)
    }
    const portalSources = await Promise.all([portalSourceHash(intentContextA), portalSourceHash(intentContextB)])
    ensure(portalSources[0] !== portalSources[1])
    plan = { format: 'jenfu.dev021.pdm-owner-signal.v1', runId: signalId, principalId: people['pdm-engineer'], employeeId: 'employee-local-catalog-rd',
      assignmentId: 'local-assignment-catalog-rd-ai-pdm-role-rd', revokeCommandId: randomUUID(), restoreCommandId: randomUUID(),
      observer: { runId: signalId, pid: process.pid, sourceCommit: result.sourceCommit, sourceHashes },
      writerReadyFile: path.join(orgSignals, `pdm-${signalId}-writer-ready.json`),
      orgRevokeClosedFile: path.join(orgSignals, `pdm-${signalId}-revoked.json`), orgRestoreClosedFile: path.join(orgSignals, `pdm-${signalId}-restored.json`),
      revokeTriggerFile: path.join(base, `synthetic-http-${signalId}-ready.json`), revokeProbesFile: path.join(base, `synthetic-http-${signalId}-blocked.json`),
      completedFile: path.join(base, `synthetic-http-${signalId}-completed.json`) }
    const planFile = path.join(base, `synthetic-http-${signalId}-plan.json`)
    await fs.writeFile(planFile, JSON.stringify(plan, null, 2), { flag: 'wx' })
    console.log(JSON.stringify({ state: 'WAITING_WRITER_READY', planFile, pid: process.pid }))
    await ownerSignal(plan.writerReadyFile, 'writer-ready', 600000) // Bounded owner scheduling only; no code exists yet.
    const warmup = await request.newContext({ timeout: 30000 }); contexts.push(warmup)
    result.receiverWarmup = await warmRevocationReceiver(warmup)
    const [intent, restoreIntent] = await Promise.all([stage(intentContextA), stage(intentContextB)])
    ensure(intent.callback && restoreIntent.callback)
    const createdAt = Math.min(intent.stagedAt, restoreIntent.stagedAt), notAfter = Math.min(intent.notAfter, restoreIntent.notAfter)
    const oldIntents = [intent, restoreIntent].map((item, i) => ({ source: i === 0 ? 'A' : 'B', portalSessionSha256: portalSources[i],
      codeSha256: hash(new URL(item.callback).searchParams.get('code')), stagedAt: new Date(item.stagedAt).toISOString(), notAfter: new Date(item.notAfter).toISOString() }))
    ensure(oldIntents[0].codeSha256 !== oldIntents[1].codeSha256)
    // Task measurement only: exact synthetic hashes, read-only provider ledger.
    // No browser state, raw code or other principal's record is selected/output.
    const ledgerFile = process.env.PDM_DEV021_CODE_LEDGER_FILE
    ensure(path.isAbsolute(ledgerFile ?? '') && path.basename(ledgerFile) === 'handoff.sqlite', 'NOT_RUN_CODE_LEDGER_UNBOUND')
    const ledger = new DatabaseSync(ledgerFile, { readOnly: true, timeout: 5000 })
    let ledgerProof
    try {
      ledgerProof = oldIntentLedgerProof(ledger.prepare(`SELECT hash,sessionId,principalId,clientId,callback,expires FROM local_codes
        WHERE principalId=? AND clientId='ai-pdm' AND hash IN (?,?)`).all(people['pdm-engineer'], ...oldIntents.map(x => x.codeSha256)), oldIntents.map(x => x.codeSha256), Date.now())
    } finally { ledger.close() }
    result.beforeRevokeLedger = { at: new Date().toISOString(), rows: ledgerProof, mode: 'readOnly/exact-synthetic-hashes' }
    ensure(Date.now() < notAfter, 'NOT_RUN_OLD_INTENT_WINDOW_EXPIRED')
    const ready = { state: 'READY', windowId, identity: 'pdm-engineer', principalId: people['pdm-engineer'], createdAt: new Date(createdAt).toISOString(), notAfter: new Date(notAfter).toISOString(), intentSha256: hash(intent.callback), oldIntents, beforeRevokeLedger: result.beforeRevokeLedger }
    const readyFile = plan.revokeTriggerFile
    await signal(readyFile, 'revoke-ready', ready); readyWritten = true
    console.log(JSON.stringify({ ...ready, readyFile }))
    let oldStatus = 200
    result.checkpoint = 'waiting-old-session-denial'
    while (Date.now() < notAfter) {
      oldStatus = (await call(context, app + '/api/auth/me')).status
      if ([401, 403].includes(oldStatus)) break
      ensure(oldStatus === 200); await new Promise(resolve => setTimeout(resolve, 250))
    }
    ensure(Date.now() < notAfter && [401, 403].includes(oldStatus), 'NOT_RUN_OLD_INTENT_WINDOW_EXPIRED')
    const pendingBefore = await grantsAbsent(false)
    result.checkpoint = 'consume-old-intent'
    const rejected = await consume(intentContextA, intent)
    result.observation = { oldStatus, oldIntentDenied: rejected.denied, elapsedMs: Date.now() - createdAt, codeExpired: Date.now() >= notAfter }
    ensure(Date.now() < notAfter, 'NOT_RUN_OLD_INTENT_WINDOW_EXPIRED')
    ensure(['sso_principal_stale', 'principal_access_denied', 'principal_not_active', 'sso_code_invalid'].includes(rejected.denied))
    ensure([401, 403].includes((await call(context, app + '/api/auth/me')).status))
    const deniedWrite = () => call(context, resourceUrl, { method: 'PATCH', data: priorWork.body.data.payload, headers: {
      'if-match': '"' + priorWork.body.data.rowVersion + '"', 'x-pdm-workbench-contract': priorWork.body.meta.contractToken,
      'idempotency-key': 'dev021-synthetic-denied-' + windowId } })
    result.pendingHttp = { readStatus: (await call(context, resourceUrl)).status, writeStatus: (await deniedWrite()).status,
      before: pendingBefore, after: await grantsAbsent(false) }
    ensure([401, 403].includes(result.pendingHttp.readStatus) && [401, 403].includes(result.pendingHttp.writeStatus))
    const pendingObserved = pendingBefore.target?.pending_operation_id && result.pendingHttp.after.target?.pending_operation_id === pendingBefore.target.pending_operation_id
    if (!pendingObserved) result.pendingHttp.limitation = 'NOT_MEASURED_PENDING_FENCE_DID_NOT_ENCLOSE_HTTP_SAMPLES'
    await me(await stored('unrelated.json'), 'pdm-admin')
    result.observation.unrelatedStatus = 200
    await ownerSignal(plan.orgRevokeClosedFile, 'revoked')
    result.checkpoint = 'published-denials'
    await grantsAbsent()
    result.terminalHttp = { sessionStatus: (await call(context, app + '/api/auth/me')).status,
      readStatus: (await call(context, resourceUrl)).status, writeStatus: (await deniedWrite()).status }
    ensure(Object.values(result.terminalHttp).every(status => [401, 403].includes(status)))
    result.newLogin = await deniedLogin()
    ensure(sourceFiles.every(file => sourceHashes[file]))
    for (const file of sourceFiles) ensure(hash(await fs.readFile(new URL(file, import.meta.url))) === sourceHashes[file], 'NOT_RUN_PROBE_SOURCE_CHANGED')
    await signal(plan.revokeProbesFile, 'revoke-probes-complete', { result: pendingObserved ? 'PASS' : 'PARTIAL', observation: result.observation,
      pendingHttp: result.pendingHttp, terminalHttp: result.terminalHttp, newLogin: result.newLogin, requiresNormalRestore: true }); probesWritten = true
    console.log(JSON.stringify({ state: 'BLOCKED_CONFIRMED', windowId, blockedFile: plan.revokeProbesFile }))
    await ownerSignal(plan.orgRestoreClosedFile, 'restored')
    result.checkpoint = 'restore-business'
    ensure(Date.now() < restoreIntent.notAfter, 'NOT_RUN_OLD_INTENT_WINDOW_EXPIRED')
    const restoreRejected = await consume(intentContextB, restoreIntent)
    result.restoreOldIntent = { denied: restoreRejected.denied, elapsedMs: Date.now() - restoreIntent.stagedAt, codeExpired: Date.now() >= restoreIntent.notAfter }
    ensure(!result.restoreOldIntent.codeExpired, 'NOT_RUN_OLD_INTENT_WINDOW_EXPIRED')
    ensure(['sso_principal_stale', 'principal_access_denied', 'principal_not_active', 'sso_code_invalid'].includes(restoreRejected.denied))
    result.restore = await restoreBusiness()
    result.oldSessionAfterRestore = (await call(context, app + '/api/auth/me')).status
    ensure([401, 403].includes(result.oldSessionAfterRestore))
    result.result = pendingObserved ? 'PASS' : 'NOT_RUN_PENDING_SAMPLE'
  } else if (phase === 'denied-login') {
    await grantsAbsent()
    result.newLogin = await deniedLogin(); result.result = 'PASS'
  } else if (phase === 'restored') {
    result.operations = await restoreBusiness()
    result.result = 'PASS'
  } else {
    result.sessions = []
    for (const name of ['bootstrap.json', 'baseline.json', 'restored.json', 'unrelated.json']) {
      if (!await fs.stat(path.join(folder, name)).catch(() => null)) continue
      const context = await stored(name)
      for (const origin of [app, portal]) {
        const logout = await call(context, origin + '/api/auth/logout', { method: 'POST', data: {} })
        const after = await call(context, origin + '/api/auth/me')
        result.sessions.push({ name, origin, logoutStatus: logout.status, afterStatus: after.status })
        ensure([200, 401, 403].includes(logout.status) && [401, 403].includes(after.status))
      }
    }
    result.result = 'PASS'
  }
} catch (error) {
  result.error = safeFailure(error); result.result = result.error.code.startsWith('NOT_RUN_') ? 'NOT_RUN' : 'FAIL'; process.exitCode = 1
} finally {
  if (phase === 'observe' && plan) {
    if (readyWritten && !probesWritten) await signal(plan.revokeProbesFile, 'revoke-probes-complete', { result: 'FAIL', error: result.error, requiresNormalRestoreIfWithdrawn: true })
    await signal(plan.completedFile, result.result === 'PASS' ? 'completed' : 'failed', { result: result.result, error: result.error })
  }
  await Promise.all(contexts.map(context => context.dispose()))
  const file = path.join(base, `synthetic-http-${windowId}-${phase}-${Date.now()}.json`)
  await fs.writeFile(file, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify({ ...result, receipt: file }))
}
