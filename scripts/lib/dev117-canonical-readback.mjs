import { spawnSync } from 'node:child_process'
import { assertDev122GitSourceAuthority } from './dev122-source-authority.mjs'
import { assertStageReceipt, canonicalize, releasePaths, sha256 } from './dev012-owner-release-runtime.mjs'

const BUCKET = 'jenfu-platform-prod-aipdm-release'
const WORKFLOW = 'jedchang0308-jenfu/AI-PDM/.github/workflows/deploy-ai-pdm-independent-production.yml@refs/heads/main'
const H40 = /^[a-f0-9]{40}$/u
const IMAGE = /^asia-east1-docker\.pkg\.dev\/jenfu-platform-prod\/aipdm-release\/ai-pdm@sha256:[a-f0-9]{64}$/u
function fail(code) { throw Object.assign(new Error(code), { code }) }
export function canonicalReadbackBinding(ref) {
  const match = /^gs:\/\/jenfu-platform-prod-aipdm-release\/receipts\/releases\/([A-Z0-9][A-Z0-9-]{5,63})\/release-intent\.json#sha256=([a-f0-9]{64})$/u.exec(ref ?? '')
  if (!match || match[0] !== ref) fail('CANONICAL_READBACK_REF_INVALID')
  return { uri: ref.split('#')[0], sha256: match[2], releaseId: match[1] }
}
function fixedProfile(profile) {
  if (profile?.application?.id !== 'ai-pdm' || profile.application.repository !== 'jedchang0308-jenfu/AI-PDM' ||
      profile.target?.projectId !== 'jenfu-platform-prod' || profile.target.region !== 'asia-east1' ||
      profile.target.serviceName !== 'ai-pdm-prod' || profile.target.canonicalOrigin !== 'https://ai-pdm-prod-9536592944.asia-east1.run.app' ||
      profile.artifact?.releaseBucket !== BUCKET || profile.artifact.uri !== 'asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm' ||
      profile.verification?.candidateSmokeMode !== 'GITHUB_PRINCIPAL_SSO_V1' ||
      profile.verification.brokerOrigin !== 'https://jenfu-platform-prod-9536592944.asia-east1.run.app') fail('CANONICAL_READBACK_PROFILE_INVALID')
}
function decode(result) {
  if (!Buffer.isBuffer(result?.bytes) || result.ref?.sha256 !== sha256(result.bytes)) fail('CANONICAL_READBACK_OBJECT_INVALID')
  try { return JSON.parse(result.bytes.toString('utf8')) } catch { fail('CANONICAL_READBACK_OBJECT_INVALID') }
}
function releasedControl(value, profile) {
  const { controlSha256, ...core } = value ?? {}
  if (controlSha256 !== sha256(canonicalize(core)) || core.schemaVersion !== 'jenfu.dev012.owner-control-head.v1' ||
      core.state !== 'FINALIZED' || core.result !== 'RELEASED' || core.ownerApplicationId !== 'ai-pdm' ||
      core.service !== profile.target.serviceName || core.controlBucket !== BUCKET || !H40.test(core.sourceRevision ?? '') ||
      !/^ai-pdm-prod-[a-z0-9-]+$/u.test(core.candidateRevision ?? '')) fail('CANONICAL_READBACK_RELEASE_INVALID')
  return value
}

/** Only session creation/logout, fixed GET probes and a new evidence object.
 * No release stage, build, migration, traffic or control writer is invoked. */
export async function runCanonicalReadback({ profile, capsuleRef, environment, root, transport,
  sourceAuthorityOptions = {}, releasedSourceAncestor = null, now = () => new Date().toISOString() }) {
  fixedProfile(profile)
  const binding = canonicalReadbackBinding(capsuleRef)
  if (environment?.OWNER_EXECUTION_MODE !== 'canonical_readback' || !/^[1-9][0-9]*$/u.test(environment.GITHUB_RUN_ID ?? '') ||
      !/^[1-9][0-9]*$/u.test(environment.GITHUB_RUN_ATTEMPT ?? '')) fail('CANONICAL_READBACK_CONTEXT_INVALID')
  assertDev122GitSourceAuthority({ environment, sourceRevision: environment.GITHUB_SHA, workflowRef: WORKFLOW, root,
    code: 'CANONICAL_READBACK_SOURCE_INVALID', ...sourceAuthorityOptions })
  const controlUri = 'gs://' + BUCKET + '/control/active.json'
  const controlRead = await transport.readBytes(controlUri, { prefixes: ['control'] })
  if (controlRead.ref.uri !== controlUri) fail('CANONICAL_READBACK_OBJECT_INVALID')
  const control = releasedControl(decode(controlRead), profile)
  if (control.releaseId !== binding.releaseId) fail('CANONICAL_READBACK_RELEASE_MISMATCH')
  const ancestor = releasedSourceAncestor ?? ((source, head) => {
    const result = spawnSync('git', ['merge-base', '--is-ancestor', source, head], { cwd: root, windowsHide: true })
    return !result.error && result.status === 0
  })
  if (!ancestor(control.sourceRevision, environment.GITHUB_SHA)) fail('CANONICAL_READBACK_RELEASE_SOURCE_INVALID')
  const intentRead = await transport.readBytes(binding.uri, { prefixes: ['receipts'], expectedSha256: binding.sha256 })
  if (intentRead.ref.uri !== binding.uri || intentRead.ref.sha256 !== binding.sha256) fail('CANONICAL_READBACK_REF_MISMATCH')
  const intent = decode(intentRead)
  if (intent.schemaVersion !== profile.schemas.releaseIntent || intent.releaseId !== control.releaseId || intent.sourceRevision !== control.sourceRevision ||
      intent.ownerApplicationId !== 'ai-pdm' || intent.sourceLockRef?.sha256 !== control.sourceLockSha256) fail('CANONICAL_READBACK_RELEASE_MISMATCH')
  // A finalized release's old execution deadline is not authority for a new deployment.
  // This lane admits only its current published identity, regardless of deadline age.
  const paths = releasePaths(profile, intent, binding.sha256)
  const readStage = async stage => {
    const raw = await transport.readBytes(paths[stage], { prefixes: ['receipts'] })
    if (raw.ref.uri !== paths[stage]) fail('CANONICAL_READBACK_OBJECT_INVALID')
    return assertStageReceipt(decode(raw), { ownerApplicationId: 'ai-pdm', releaseId: intent.releaseId,
      sourceRevision: intent.sourceRevision, stage })
  }
  const [terminal, canonical] = await Promise.all([readStage('terminal'), readStage('canonical')])
  const artifactDigest = terminal.facts?.artifactDigest
  if (terminal.facts?.result !== 'RELEASED' || !IMAGE.test(artifactDigest ?? '') ||
      terminal.facts.candidateRevision !== control.candidateRevision || canonical.facts?.candidateRevision !== control.candidateRevision ||
      canonical.facts.artifactDigest !== artifactDigest || canonical.facts.origin !== profile.target.canonicalOrigin ||
      canonical.facts.smoke?.status !== 'PASS' || canonical.facts.smoke.tokenSource !== 'GITHUB_PRODUCTION_SECRET') fail('CANONICAL_READBACK_RELEASE_MISMATCH')
  const serviceRead = async () => {
    const service = await transport.getService(profile)
    transport.assertServiceSettled(service, 'CANONICAL_READBACK_SERVICE_UNSETTLED')
    transport.assertCanonicalEntrypoint(profile, service)
    if (transport.effectiveRevision(service) !== control.candidateRevision) fail('CANONICAL_READBACK_TRAFFIC_MISMATCH')
    return service
  }
  await serviceRead()
  const revision = await transport.getRevision(profile, control.candidateRevision)
  const app = revision.containers?.filter(container => container.name === profile.runtime?.containerName)
  if (app?.length !== 1 || app[0].image !== artifactDigest) fail('CANONICAL_READBACK_IMAGE_MISMATCH')
  const startedAt = now()
  let smoke, failureCode
  try {
    smoke = await transport.runAuthenticatedSmoke({ profile, origin: profile.target.canonicalOrigin, environment })
    if (smoke?.status !== 'PASS' || smoke.tokenSource !== 'GITHUB_PRODUCTION_SECRET' ||
        !smoke.observations?.some(row => row.id === 'target-session' && row.status === 200) ||
        !smoke.observations.some(row => row.id === 'part-workbench-preview' && row.status === 200) ||
        !smoke.observations.some(row => row.id === 'session-revoked' && row.status === 401)) fail('CANONICAL_READBACK_SMOKE_INVALID')
    await serviceRead()
    const after = await transport.readBytes(controlUri, { prefixes: ['control'] })
    if (after.ref.uri !== controlUri || after.ref.sha256 !== controlRead.ref.sha256 ||
        sha256(after.bytes) !== controlRead.ref.sha256) fail('CANONICAL_READBACK_CONTROL_DRIFT')
  } catch (error) {
    failureCode = /^[A-Z][A-Z0-9_]{2,100}$/u.test(error?.code ?? '') ? error.code : 'CANONICAL_READBACK_FAILED'
  }
  // Whitelist observations. Never serialize provider bodies, identity facts or environment.
  const report = { schemaVersion: 'aipdm.canonical-readback.v1', ownerApplicationId: 'ai-pdm',
    workflowSourceRevision: environment.GITHUB_SHA, workflowRunId: environment.GITHUB_RUN_ID,
    workflowRunAttempt: environment.GITHUB_RUN_ATTEMPT, releaseId: control.releaseId,
    releaseSourceRevision: control.sourceRevision, revision: control.candidateRevision, artifactDigest,
    releaseIntentRef: { uri: binding.uri, sha256: binding.sha256 }, controlRef: { uri: controlUri, sha256: controlRead.ref.sha256 },
    origin: profile.target.canonicalOrigin, brokerOrigin: profile.verification.brokerOrigin,
    startedAt, completedAt: now(), status: failureCode ? 'FAIL' : 'PASS',
    ...(failureCode ? { failureCode } : {}),
    observations: (smoke?.observations ?? []).map(row => ({ id: row.id, status: row.status })),
    tokenSource: 'GITHUB_PRODUCTION_SECRET', releaseAuthority: false, buildPerformed: false,
    migrationPerformed: false, trafficMutation: false, businessDataMutation: false, sessionLifecycleMutation: true }
  const reportSha256 = sha256(canonicalize(report))
  const outputRef = 'gs://' + BUCKET + '/receipts/canonical-readbacks/' + environment.GITHUB_RUN_ID + '-' +
    environment.GITHUB_RUN_ATTEMPT + '/' + reportSha256 + '.json'
  await transport.putJson(outputRef, report, { bucket: BUCKET, prefix: 'receipts', ifGenerationMatch: '0' })
  return { report, reportSha256, outputRef }
}
