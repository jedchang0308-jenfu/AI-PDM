import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { drainServingRevision, maintenanceName, withinBudget } from './lib/dev117-serving-drain.mjs'

function fixture() {
  let time = 0
  const profile = { target: { runtimeServiceAccount: 'runtime' }, artifact: { uri: 'test/app' } }
  const intent = { previousRevision: 'ai-pdm-prod-000000000000', deadlineAt: new Date(900000).toISOString() }
  const fingerprint = '1'.repeat(64)
  const maintenance = maintenanceName(fingerprint)
  const candidate = 'ai-pdm-prod-111111111111'
  const image = 'test/app@sha256:' + 'a'.repeat(64)
  const service = { name: 'projects/jenfu-platform-prod/locations/asia-east1/services/ai-pdm-prod',
    uid: 'uid', etag: 'start', traffic: [{ revision: intent.previousRevision, percent: 100 }] }
  const retired = { type: 'Active', state: 'CONDITION_FAILED', revisionReason: 'RETIRED' }
  const app = { timeout: '60s', scaling: { maxInstanceCount: 1 }, conditions: [retired],
    containers: [{ name: 'ai-pdm', env: [{ name: 'PDM_CLOUD_SQL_POOL_MAX', value: '6' }] },
      { name: 'cloud-sql-proxy', args: ['--max-connections=6'] }] }
  const mutations = []
  let handler
  const transport = {
    now: () => new Date(time).toISOString(),
    getService: () => structuredClone({ ...service, trafficStatuses: service.traffic }),
    effectiveRevision: s => s.traffic.find(r => r.percent === 100).revision,
    assertServiceSettled: s => assert.equal(s.reconciling, undefined),
    getRevision: (_, revision) => revision === maintenance ? handler : app,
    patchService: (_, request, mask) => {
      assert.equal(request.etag, service.etag)
      mutations.push(mask)
      service.etag += 'x'
      if (mask === 'template') {
        handler = { ...request.template, conditions: [{ type: 'Ready', state: 'CONDITION_SUCCEEDED' }] }
        service.latestCreatedRevision = handler.revision
      } else service.traffic = request.traffic
    },
  }
  const run = (reverse = false, tick) => drainServingRevision({ transport, profile, fingerprint, image, intent,
    reverse, wait: ms => { time += ms; tick?.() } })
  return { run, service, candidate, maintenance, app, mutations, transport, handler: () => handler }
}

test('old traffic remains until the DB-free handler is verified, then waits for retirement and 90 seconds', async () => {
  const f = fixture()
  const proof = await f.run()
  assert.equal(Date.parse(proof.observedAt), 90000)
  assert.deepEqual(f.mutations, ['template', 'traffic'])
  assert.equal(f.service.traffic[0].revision, f.maintenance)
  const { containers } = f.handler()
  assert.equal(containers.length, 1)
  assert.equal(containers[0].env, undefined)
  let callback
  runInNewContext(containers[0].args[1], { require(name) {
    assert.equal(name, 'node:http')
    return { createServer(fn) { callback = fn; return { listen(port) { assert.equal(port, 8080) } } } }
  } })
  for (const [url, expected] of [['/healthz', 200], ['/api/auth/me', 503], ['/', 503]]) {
    callback({ url, method: "GET" }, { writeHead(status) { assert.equal(status, expected) }, end() {} })
  }
})

test('reverse drain removes candidate tag before waiting from either active traffic or controller maintenance', async () => {
  for (const role of ['candidate', 'maintenance']) {
    const f = fixture()
    await f.run()
    f.service.latestCreatedRevision = f.candidate
    f.service.traffic = [{ revision: f[role], percent: 100 }, { revision: f.candidate, tag: 'candidate-111111111111', percent: 0 }]
    const result = await f.run(true, () => assert.equal(f.service.traffic.length, 1))
    assert.equal(result.retired, f.candidate)
    assert.equal(Date.parse(result.observedAt), 180000)
    assert.equal(withinBudget(f.app), true)
    f.app.containers[0].env[0].value = '8'
    assert.equal(withinBudget(f.app), false)
    f.app.containers[0].env[0].value = '6'
    f.app.containers[1].args = ['--max-connections=24']
    assert.equal(withinBudget(f.app), false)
  }
})

test('active, missing, drifted, tagged or ambiguous readbacks cannot admit a second pool', async () => {
  for (const alter of [f => { f.app.conditions = [] }, f => { f.app.conditions[0].state = 'CONDITION_SUCCEEDED' },
    f => { f.service.etag = 'changed' }, f => { f.service.uid = 'different' },
    f => { f.service.traffic.push({ tag: 'foreign', revision: 'foreign', percent: 0 }) },
    f => { f.handler().containers[0].env = [{ name: 'PDM_DB_PROVIDER' }] }]) {
    const f = fixture()
    await assert.rejects(f.run(false, () => alter(f)), /AIPDM_DRAIN_UNVERIFIED/u)
  }
})

test('unknown traffic outcome is never resubmitted and recovery first reads serving state', async () => {
  const f = fixture()
  assert.equal(await f.run(true), null)
  const apply = f.transport.patchService
  f.transport.patchService = (...args) => {
    apply(...args)
    if (args[2] === 'traffic') throw Error('OUTCOME_UNKNOWN')
  }
  await assert.rejects(f.run(), /OUTCOME_UNKNOWN/u)
  assert.equal((await f.run(true)).retired, 'ai-pdm-prod-000000000000')
  assert.deepEqual(f.mutations, ['template', 'traffic'])
})

test('only a sealed notice operation can use the candidate job and a cancelled notice cannot be published again', async () => {
  const { noticePaths } = await import('./lib/dev012-production-migration-runner.mjs')
  const { publishServiceNotice } = await import('./lib/dev012-owner-stage-executor.mjs')
  const profile = { artifact: {releaseBucket:'jenfu-platform-prod-aipdm-release'}, migrations:{ entries:{60:{path:'db/postgres/121_dev025_service_notice.sql'}} } }
  const intent = {releaseId:'RELEASE-01',sourceRevision:'a'.repeat(40)}
  const deployment = { value:{releaseIntentSha256:'b'.repeat(64)} }
  const rows = new Map(), calls = []
  let operation
  const transport = {
    async readBytes(uri) {
      if (!rows.has(uri)) throw Object.assign(new Error(),{code:'MISSING'})
      return {bytes:Buffer.from(JSON.stringify(rows.get(uri))),ref:{uri}}
    },
    async putJson(uri,value) {
      assert.equal(uri,noticePaths(value).input)
      assert.throws(()=>noticePaths({...value,sql:'invalid'}))
      operation=value
      return {ref:{uri,sha256:'c'.repeat(64)}}
    },
    async runMigrationJob({outputUri}) {
      assert.equal(outputUri,noticePaths(operation).output)
      calls.push(operation.phase)
      rows.set(outputUri,{...operation,state:{startsAt:new Date(Date.now()+90000).toISOString(),revision:operation.revision+1,cancelled:operation.phase==='cancel'}})
    }
  }
  const options={transport,profile,intent,deployment,wait:async ms=>assert.ok(ms>=60000)}
  await publishServiceNotice(options)
  await publishServiceNotice({...options,cancel:true})
  await publishServiceNotice({...options,cancel:true})
  await assert.rejects(publishServiceNotice(options),/SERVICE_NOTICE_CANCELLED/)
  assert.deepEqual(calls,['schedule','cancel'])
})
