// A failed full release cannot own a build from a different workflow run.
// Verify the producer's exact dispatch inputs, then independently reconstruct the
// immutable association from public Actions job facts during protected prepare.
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const requireProof = ok => { if (!ok) throw Error('DEV121_SPLIT_OWNER_PROOF_INVALID') }
const time = value => {
  const at = Date.parse(value)
  requireProof(Number.isFinite(at))
  return at
}
const one = values => { requireProof(values.length === 1); return values[0] }
const repository = 'jedchang0308-jenfu/AI-PDM'
const workflow = 'deploy-ai-pdm-independent-production.yml'
const failureStep = 'Read back, roll back own traffic if needed, and publish terminal receipt'

export async function checkDispatchInputs(jobId, mode, capsule, stage, expected, readLog = async id => {
  const env = { ...process.env }
  delete env.GOOGLE_OAUTH_ACCESS_TOKEN
  const { stdout } = await promisify(execFile)('gh', ['api', '--hostname', 'github.com', '--allow-escape-sequences',
    'repos/' + repository + '/actions/jobs/' + id + '/logs'], { windowsHide: true, env, timeout: 30000, maxBuffer: 2 ** 20 })
  return stdout
}) {
  requireProof(Number.isSafeInteger(jobId) && jobId > 0)
  let log
  try { log = await readLog(jobId) } catch { throw Error('DEV121_DISPATCH_INPUTS_UNAVAILABLE') }
  // Only read runner-emitted binding fields. Never return a log or CLI error.
  const lines = log.split(/\r?\n/u).map(line => line.replace(/^\S+Z +/u, ''))
  const values = key => lines.filter(line => line.startsWith(key + ': ')).map(line => line.slice(key.length + 2))
  requireProof(one([...new Set(values('OWNER_EXECUTION_MODE'))]) === mode)
  if (stage === 'prepare') requireProof(one(values('RELEASE_CAPSULE_REF')) === capsule && one(values('EXECUTION_MODE')) === mode)
  const signal = 'RELEASE_EVIDENCE_MODEL_INVALID'
  const summaries = lines.filter(line => line.startsWith('{"stage":'))
  if (stage === 'failed-build') {
    requireProof(summaries.length === 0 && lines.filter(line => line === signal).length === 1)
    return
  }
  if (stage === 'rollback') requireProof(one(values('PDM_RELEASE_FAILURE_CODE')) === signal)
  let receipt
  try { receipt = JSON.parse(one(summaries)) } catch { throw Error('DEV121_DISPATCH_RECEIPT_INVALID') }
  requireProof(receipt.stage === stage && receipt.status === 'PASS' && receipt.generation === expected.metadata.generation
    && receipt.ref?.sha256 === expected.ref.sha256 && receipt.ref.uri === expected.ref.uri)
}

async function readActions(path) {
  const result = await fetch('https://api.github.com/repos/' + repository + '/actions/' + path,
    { redirect: 'error', signal: AbortSignal.timeout(30000) })
  requireProof(result.ok)
  return result.json()
}

function inside(window, at) {
  requireProof(time(window.started_at) <= time(at) && time(at) <= time(window.completed_at))
}
function execution(job, name, conclusion) {
  const step = one(job.steps.filter(s => s.name === name))
  requireProof(step.status === 'completed' && step.conclusion === conclusion)
  inside(job, step.started_at)
  inside(job, step.completed_at)
  requireProof(time(step.started_at) <= time(step.completed_at))
  return step
}

async function inspectRun(row, intent, mode, read) {
  const success = mode === 'build_only'
  requireProof(Number.isSafeInteger(row.id) && row.id > 0 && row.path === '.github/workflows/' + workflow
    && row.head_sha === intent.sourceRevision && row.head_branch === 'main' && row.event === 'workflow_dispatch'
    && row.repository.full_name === repository && row.head_repository.full_name === repository
    && row.repository.id === row.head_repository.id && row.run_attempt === 1
    && Number.isSafeInteger(row.actor.id) && row.actor.id > 0 && row.actor.id === row.triggering_actor.id
    && row.status === 'completed' && row.conclusion === (success ? 'success' : 'failure')
    && time(row.created_at) <= time(row.run_started_at) && time(row.run_started_at) < time(row.updated_at)
    && time(row.updated_at) <= Math.min(Date.now(), time(intent.deadlineAt)))
  const { jobs, total_count: count } = await read('runs/' + row.id + '/jobs?per_page=100')
  const expected = { preflight: 'success', 'windows-installer-bind': 'success', build: row.conclusion,
    'migrate-if-needed': 'skipped', 'candidate-smoke': 'skipped', 'activate-readback': 'skipped',
    'canonical-readback': 'skipped', failure: success ? 'skipped' : 'success' }
  requireProof(count === Object.keys(expected).length && jobs.length === count && new Set(jobs.map(j => j.id)).size === count)
  const byName = {}
  for (const [name, conclusion] of Object.entries(expected)) {
    const job = one(jobs.filter(j => j.name === name))
    requireProof(job.run_id === row.id && job.head_sha === row.head_sha && job.run_attempt === 1
      && job.status === 'completed' && job.conclusion === conclusion)
    if (conclusion !== 'skipped') requireProof(time(row.run_started_at) <= time(job.started_at)
      && time(job.started_at) <= time(job.completed_at) && time(job.completed_at) <= time(row.updated_at))
    byName[name] = job
  }
  const { preflight, build, failure } = byName
  execution(preflight, 'Verify exact merged source and required CI results', 'success')
  execution(build, 'Verify bound DEV-125 Windows installer', 'success')
  requireProof(time(preflight.completed_at) <= time(byName['windows-installer-bind'].started_at)
    && time(byName['windows-installer-bind'].completed_at) <= time(build.started_at))
  if (!success) requireProof(time(build.completed_at) <= time(failure.started_at))
  return { buildJob: build, prepare: execution(preflight, 'Execute prepare', 'success'), build: execution(build, 'Execute build', row.conclusion),
    recovery: success ? null : execution(failure, failureStep, 'success'),
    binding: { runId: String(row.id), mode, preflightJobId: preflight.id, buildJobId: build.id,
      failureJobId: success ? null : failure.id, createdAt: row.created_at, updatedAt: row.updated_at } }
}

export async function readSplitRuns({ profile, intent, baselineIntentRef, run, rows, cloudBuild, verifyProvider },
  read = readActions, verifyInputs = checkDispatchInputs) {
  requireProof(profile.application.repository === repository && profile.workflow.path === '.github/workflows/' + workflow
    && /^[a-f0-9]{40}$/u.test(intent.sourceRevision))
  const query = 'workflows/' + workflow + '/runs?event=workflow_dispatch&branch=main&head_sha=' + intent.sourceRevision + '&per_page=100'
  const { workflow_runs: runs, total_count: count } = await read(query)
  requireProof(count === runs.length && count <= 100)
  const abort = one(runs.filter(r => String(r.id) === run.id))
  const original = one(runs.filter(r => time(r.created_at) <= time(rows.prepare.metadata.timeCreated)
    && time(r.updated_at) >= time(rows.deployment.metadata.timeCreated)))
  requireProof(Number.isSafeInteger(original.workflow_id) && original.workflow_id > 0
    && Number.isSafeInteger(original.repository.id) && original.repository.id > 0
    && original.id !== abort.id && original.workflow_id === abort.workflow_id
    && original.actor.id === abort.actor.id && original.repository.id === abort.repository.id
    && time(original.updated_at) < time(abort.created_at) && abort.created_at === run.createdAt && abort.updated_at === run.updatedAt
    && !runs.some(r => r !== original && r !== abort && time(r.created_at) <= time(abort.updated_at) && time(r.updated_at) >= time(original.created_at)))
  const first = await inspectRun(original, intent, 'build_only', read)
  const second = await inspectRun(abort, intent, 'full_release', read)
  requireProof(first.binding.buildJobId !== second.binding.buildJobId && first.binding.preflightJobId !== second.binding.preflightJobId)
  const generations = {}
  for (const [name, row] of Object.entries(rows)) {
    const window = name === 'prepare' ? first.prepare : ['rollback', 'terminal'].includes(name) ? second.recovery : name === 'deployment' ? first.buildJob : first.build
    // GitHub steps end at whole seconds. The final GCS acknowledgement must
    // still be inside the actual build job, with no extension of its deadline.
    inside(window, row.metadata.timeCreated)
    requireProof(/^[1-9][0-9]*$/u.test(row.metadata.generation) && row.metadata.metageneration === '1'
      && row.metadata.updated === row.metadata.timeCreated)
    generations[name] = row.metadata.generation
  }
  for (const key of ['prepare', 'build', 'rollback', 'terminal']) {
    inside(key === 'prepare' ? first.prepare : key === 'build' ? first.build : second.recovery, rows[key].value.observedAt)
  }
  const times = [rows.prepare.metadata.timeCreated, cloudBuild.createTime, cloudBuild.startTime, cloudBuild.finishTime,
    ...['provenance', 'sbom', 'scan', 'build', 'deployment', 'rollback', 'terminal'].map(k => rows[k].metadata.timeCreated)].map(time)
  requireProof(times.every((value, i) => !i || value >= times[i - 1]))
  inside(first.build, cloudBuild.createTime)
  inside(first.build, cloudBuild.finishTime)
  const capsule = baselineIntentRef.uri + '#sha256=' + baselineIntentRef.sha256
  // The prerequisite producer reads runner logs with the operator's existing gh
  // access. The owner compares both frozen authority receipts to the recomputed
  // binding; no token or log is passed to the production workflow.
  if (verifyProvider) {
    const a = first.binding, b = second.binding
    await Promise.all([
      verifyInputs(a.preflightJobId, a.mode, capsule, 'prepare', rows.prepare),
      verifyInputs(b.preflightJobId, b.mode, capsule, 'prepare', rows.prepare),
      verifyInputs(a.buildJobId, a.mode, capsule, 'build', rows.deployment),
      verifyInputs(b.buildJobId, b.mode, capsule, 'failed-build', null),
      verifyInputs(b.failureJobId, b.mode, capsule, 'rollback', rows.terminal),
    ])
  }
  const actorHash = createHash('sha256').update(String(original.actor.id)).digest('hex')
  return { original: first.binding, aborted: second.binding, generations, capsule, actorHash,
    repositoryId: original.repository.id, workflowId: original.workflow_id,
    prepare: rows.prepare.ref, deployment: rows.deployment.ref, terminal: rows.terminal.ref }
}
