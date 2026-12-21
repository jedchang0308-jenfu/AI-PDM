import { recoveryResponse } from '../dev121-principal-only-recovery-server.mjs'
import { setTimeout as sleep } from 'node:timers/promises'

const serviceName = 'projects/jenfu-platform-prod/locations/asia-east1/services/ai-pdm-prod'
const code = `require('node:http').createServer((q,r)=>{
  const result=(${recoveryResponse.toString()})(q.method,q.url.split('?')[0],'/healthz')
  r.writeHead(result.status,result.headers)
  r.end(q.method==='HEAD'?undefined:result.body)
}).listen(8080,'0.0.0.0')`
function check(ok) {
  if (!ok) throw Object.assign(new Error('AIPDM_DRAIN_UNVERIFIED'), { code: 'AIPDM_DRAIN_UNVERIFIED' })
}
export function maintenanceName(fingerprint) {
  check(/^[a-f0-9]{64}$/u.test(fingerprint))
  return 'ai-pdm-prod-m' + fingerprint.slice(0, 12)
}
function template(profile, revision, image) {
  check(image?.startsWith(profile.artifact.uri + '@sha256:') && /@sha256:[a-f0-9]{64}$/u.test(image))
  return { revision, serviceAccount: profile.target.runtimeServiceAccount, timeout: '60s',
    scaling: { maxInstanceCount: 1 }, executionEnvironment: 'EXECUTION_ENVIRONMENT_GEN2',
    containers: [{ name: 'maintenance', image, command: ['/nodejs/bin/node'], args: ['-e', code],
      ports: [{ containerPort: 8080 }], resources: { limits: { cpu: '1', memory: '512Mi' } },
      startupProbe: { httpGet: { path: '/healthz', port: 8080 }, periodSeconds: 5, timeoutSeconds: 2, failureThreshold: 12 } }] }
}
function verifyMaintenance(row, expected) {
  const [app] = row.containers ?? []
  check(row.conditions?.some(c => c.type === 'Ready' && c.state === 'CONDITION_SUCCEEDED') &&
    row.serviceAccount === expected.serviceAccount && row.scaling?.maxInstanceCount === 1 &&
    !row.volumes?.length && !row.vpcAccess && row.containers.length === 1 && app.name === 'maintenance' &&
    app.image === expected.containers[0].image && !app.env?.length && !app.volumeMounts?.length &&
    JSON.stringify(app.command) === JSON.stringify(expected.containers[0].command) &&
    JSON.stringify(app.args) === JSON.stringify(expected.containers[0].args))
}
function read(t, s, rev, tagTarget) {
  t.assertServiceSettled(s)
  check(s.name === serviceName && s.uid && s.etag && t.effectiveRevision(s) === rev)
  for (const rows of [s.traffic, s.trafficStatuses]) {
    check(rows.length === 1 || (rows.length === 2 && tagTarget &&
      rows.some(r => r.tag === 'candidate-' + tagTarget.slice(-12) && r.revision === tagTarget && Number(r.percent ?? 0) === 0)))
  }
}
export function withinBudget(revision) {
  const app = revision.containers?.find(c => c.name === 'ai-pdm')
  const proxy = revision.containers?.find(c => c.name === 'cloud-sql-proxy')
  const pools = app?.env?.filter(x => x.name === 'PDM_CLOUD_SQL_POOL_MAX')
  const caps = proxy?.args?.filter(x => x.startsWith('--max-connections'))
  return revision.containers?.length === 2 && revision.scaling?.maxInstanceCount === 1 &&
    pools?.length === 1 && pools[0].value === '6' && caps?.length === 1 && caps[0] === '--max-connections=6'
}

// Route only to the fixed Node maintenance handler. Require both retired provider
// state and a complete 60 s request window plus 30 s before admitting another pool.
export async function drainServingRevision({ transport: t, profile, intent, fingerprint, image, reverse = false, wait = sleep }) {
  const maintenance = maintenanceName(fingerprint)
  const candidate = 'ai-pdm-prod-' + fingerprint.slice(0, 12)
  const outgoing = reverse ? candidate : intent.previousRevision
  const desired = template(profile, maintenance, image)
  const before = await t.getService(profile)
  const uid = before.uid
  const active = t.effectiveRevision(before)
  if (reverse && active === intent.previousRevision) {
    read(t, before, active)
    return null
  }
  check(reverse ? [maintenance, candidate].includes(active) : active === outgoing)
  read(t, before, active, reverse && candidate)
  const patch = async (s, mask, value) => {
    check(s.uid === uid && Date.parse(intent.deadlineAt) - Date.parse(t.now()) > 100000)
    await t.patchService(profile, { name: s.name, etag: s.etag, [mask]: value }, mask, intent.deadlineAt)
    return t.getService(profile)
  }
  let current = before
  if (!reverse) {
    const prior = await t.getRevision(profile, outgoing)
    check(prior.timeout === '60s' && !prior.scaling?.minInstanceCount && prior.scaling?.maxInstanceCount === 1)
    current = await patch(before, 'template', desired)
    read(t, current, outgoing)
  }
  verifyMaintenance(await t.getRevision(profile, maintenance), desired)
  if (active !== maintenance || current.traffic.length !== 1) {
    current = await patch(current, 'traffic', [{ type: 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION', revision: maintenance, percent: 100 }])
  }
  read(t, current, maintenance)
  check(current.uid === uid)
  const started = Date.parse(t.now())
  const latest = current.latestCreatedRevision?.split('/').at(-1)
  check(latest === maintenance || (reverse && latest === candidate))
  // No candidate was created when failure occurred during forward drain.
  const retiring = latest === maintenance ? intent.previousRevision : outgoing
  for (let i = 0; i < 60; i++) {
    check(Date.parse(t.now()) + 10000 < Date.parse(intent.deadlineAt))
    await wait(10000)
    const observed = await t.getService(profile)
    read(t, observed, maintenance)
    check(observed.uid === uid && observed.etag === current.etag)
    const rev = await t.getRevision(profile, retiring)
    const state = rev.conditions?.find(c => c.type === 'Active')
    if (state?.state === 'CONDITION_FAILED' && state.revisionReason === 'RETIRED' &&
        Date.parse(t.now()) - started >= 90000) {
      verifyMaintenance(await t.getRevision(profile, maintenance), desired)
      return { maintenance, etag: observed.etag, retired: retiring, observedAt: t.now() }
    }
  }
  check(false)
}
