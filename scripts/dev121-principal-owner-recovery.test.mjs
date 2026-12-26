import assert from 'node:assert/strict'
import test from 'node:test'
import { checkDispatchInputs, readSplitRuns } from './lib/dev121-preactivation-abort-continuation-split.mjs'
import { buildRuntimeConfig, canonicalize, createOwnerTransport, migrationSubmissionIntentUri, releasePaths, sha256, stageReceipt } from './lib/dev012-owner-release-runtime.mjs'
import { executeOwnerStage, requiresPrincipalOnlyForwardRepair, validatePrincipalRecoveryForPrepare } from './lib/dev012-owner-stage-executor.mjs'
import { createAiPdmEvidenceContext, runAiPdmEvidenceContext, descendAiPdmEvidenceContext } from './lib/dev121-owner-release-proof.mjs'
import { assertSplitAuthority, readPreActivationAbortContinuation } from './lib/dev121-preactivation-abort-continuation.mjs'
import { buildReleaseIntent, buildRuntimeConfigReceipt, buildSourceFreeze, executePrerequisiteProducer } from './lib/dev012-owner-prerequisite-producer.mjs'
import { crc32cBase64 } from './lib/dev012-production-migration-runner.mjs'
import { buildRdLedgerReadbackIntent, buildRdReadbackResult, rdReadbackJobEnvironment, rdReadbackJobProjection, rdReadbackProbeArguments, rdReadbackSha256 } from './lib/dev122-rd-permission-ledger-readback.mjs'
import { RD_PERMISSION_STATE_PGOPTIONS, RD_PERMISSION_STATE_RECEIPT_PREFIX, buildPermissionStateOperation, buildPermissionStateReceipt } from './lib/dev122-rd-permission-state-readback.mjs'
import { createAppliedContinuationRefreshTransport } from './lib/dev122-applied-continuation-capsule-refresh.mjs'
const H40 = 'a'.repeat(40)
const bucket = 'jenfu-platform-prod-aipdm-release'
const previousRevision = 'ai-pdm-prod-111111111111'
const candidateRevision = 'ai-pdm-prod-222222222222'
const candidateTag = 'candidate-0123456789ab'
const canonicalOrigin = 'https://ai-pdm-prod-9536592944.asia-east1.run.app'
const candidateOrigin = `https://${candidateTag}---ai-pdm-prod-9536592944.asia-east1.run.app`
const migrationRunnerDigest = 'asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-migration-runner@sha256:' + 'c'.repeat(64)

function recordedHarness() {
  const objects = new Map()
  const calls = { createBuild: 0, runMigrationJob: 0 }
  let generation = 0
  let service = {
    name: 'projects/jenfu-platform-prod/locations/asia-east1/services/ai-pdm-prod', etag: 'e1', reconciling: false,
    generation: '1', observedGeneration: '1', terminalCondition: { state: 'CONDITION_SUCCEEDED' },
    ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY', defaultUriDisabled: true, invokerIamDisabled: false, uri: null, urls: [],
    template: { serviceAccount: 'aipdm-prod-runtime@jenfu-platform-prod.iam.gserviceaccount.com', containers: [{ image: 'old@sha256:' + '0'.repeat(64) }] },
    traffic: [{ type: 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION', revision: previousRevision, percent: 100 }],
    trafficStatuses: [{ type: 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION', revision: previousRevision, percent: 100 }],
  }
  const encode = (value) => Buffer.from(`${canonicalize(value)}\n`)
  const readBytes = async (uri, { expectedSha256 = null } = {}) => {
    const row = objects.get(uri)
    if (!row) { const error = new Error('MISSING'); error.code = 'MISSING'; throw error }
    if (expectedSha256 && expectedSha256 !== sha256(row.bytes)) throw new Error('HASH')
    return { bytes: row.bytes, metadata: { generation: String(row.generation), crc32c: row.crc32c }, ref: { uri, sha256: sha256(row.bytes) } }
  }
  const putBytes = async (uri, bytes, options = {}) => {
    const existing = objects.get(uri)
    const expected = String(options.ifGenerationMatch ?? '0')
    if (existing && expected === '0') {
      if (!existing.bytes.equals(bytes)) throw new Error('IMMUTABILITY')
      return { ...(await readBytes(uri)), reused: true }
    }
    if (existing && expected !== String(existing.generation)) throw new Error('CAS')
    const row = { bytes: Buffer.from(bytes), generation: ++generation, crc32c: 'recorded-crc32c' }
    objects.set(uri, row)
    return { ...(await readBytes(uri)), reused: false }
  }
  const putJson = (uri, value, options) => putBytes(uri, encode(value), options)
  const readJson = async (ref) => ({ ...(await readBytes(ref.uri, { expectedSha256: ref.sha256 })), value: JSON.parse((await readBytes(ref.uri)).bytes.toString()) })
  const effectiveRevision = (value) => value.trafficStatuses.find((row) => !row.tag && Number(row.percent) === 100).revision
  const entrypointSnapshot = (value) => ({ ingress: value.ingress, defaultUriDisabled: value.defaultUriDisabled, invokerIamDisabled: value.invokerIamDisabled, uri: value.uri, urls: [...value.urls], serviceEtag: value.etag, generation: String(value.generation) })
  const transport = {
    now: () => '2026-09-08T00:00:00.000Z', readBytes, putBytes, putJson, readJson, effectiveRevision,
    assertServiceSettled(value, code = 'RUN_SERVICE_NOT_SETTLED') { if (value.reconciling !== false || value.terminalCondition?.state !== 'CONDITION_SUCCEEDED' || String(value.generation) !== String(value.observedGeneration)) throw new Error(code); return value },
    entrypointSnapshot,
    assertCanonicalEntrypoint(_profile, value) { if (value.uri !== canonicalOrigin || !value.urls.includes(canonicalOrigin) || value.ingress !== 'INGRESS_TRAFFIC_ALL' || value.defaultUriDisabled === true || value.invokerIamDisabled !== true) throw new Error('ENTRYPOINT_READBACK_MISMATCH'); return value },
    assertRevisionReady(_profile, value, artifactDigest) { if (value.conditions?.find((row) => row.type === 'Ready')?.state !== 'CONDITION_SUCCEEDED' || value.containers?.[0]?.image !== artifactDigest) throw new Error('CANDIDATE_REVISION_READBACK_MISMATCH'); return value },
    async getService() { return structuredClone(service) },
    async createBuild({ profile, intent, sourceObject }) {
      calls.createBuild += 1
      const artifactDigest = `${profile.artifact.uri}@sha256:${'d'.repeat(64)}`
      return { artifactDigest, build: { name: 'projects/p/locations/r/builds/b1', id: 'b1', projectId: profile.target.projectId, status: 'SUCCESS', serviceAccount: `projects/${profile.target.projectId}/serviceAccounts/${profile.identities.builder}`, sourceProvenance: { resolvedStorageSource: { bucket, object: sourceObject.ref.uri.split('/').slice(3).join('/'), generation: sourceObject.metadata.generation } }, results: { images: [{ name: `${profile.artifact.uri}:release-${intent.sourceRevision}`, digest: 'sha256:' + 'd'.repeat(64) }] }, options: { requestedVerifyOption: 'VERIFIED' } } }
    },
    async readArtifactImage(_profile, artifactDigest) { return { name: 'projects/p/dockerImages/i@sha256:x', uri: artifactDigest } },
    async waitArtifactEvidence({ artifactDigest }) { return { resourceUrl: `https://${artifactDigest}`, buildOccurrenceNames: ['build'], discoveryOccurrenceNames: ['discovery'], sbomOccurrenceNames: ['sbom'], vulnerabilityCount: 0, blockingVulnerabilityCount: 0, sbomExport: { resourceUrl: `https://${artifactDigest}`, discoveryOccurrence: 'discovery' }, observedAt: this.now(), status: 'PASS' } },
    async runMigrationJob({ profile, deployment, outputUri }) { calls.runMigrationJob += 1; return putJson(outputUri, { schemaVersion: 'jenfu.dev012.migration-receipt.v1', ownerApplicationId: profile.application.id, sourceRevision: deployment.sourceRevision, manifestSha256: migrationManifestSha256, boundaryStatus: 'PASS', status: 'PASS' }, { bucket, prefix: 'receipts' }) },
    async createCandidate({ artifactDigest }) {
      service = { ...service, etag: 'e2', generation: '2', observedGeneration: '2', latestCreatedRevision: candidateRevision, traffic: [...service.traffic, { revision: candidateRevision, tag: candidateTag }], trafficStatuses: [...service.trafficStatuses, { revision: candidateRevision, tag: candidateTag, uri: candidateOrigin }] }
      return { candidateRevision, tag: candidateTag, tagUri: candidateOrigin, artifactDigest, previousRevision, beforeTraffic: service.traffic.slice(0, 1), etag: 'e2', revisionName: `projects/p/revisions/${candidateRevision}` }
    },
    async getRevision(_profile, revision) { return { name: `projects/p/services/s/revisions/${revision}`, service: 'projects/p/services/s', containers: [{ image: `${profile.artifact.uri}@sha256:${'d'.repeat(64)}` }], conditions: [{ type: 'Ready', state: 'CONDITION_SUCCEEDED' }] } },
    async runAuthenticatedSmoke({ origin }) { return { origin, observations: [{ id: 'session-reload', status: 200 }], status: 'PASS', observedAt: this.now() } },
    async runInternalCandidateSmoke({ origin }) { return { origin, observations: [{ id: 'internal-candidate', status: 200 }], status: 'PASS', observedAt: this.now() } },
    async configureEntrypoint({ candidate }) {
      const before = entrypointSnapshot(service)
      assert.equal(candidate.tagUri, candidateOrigin)
      const templateHash = sha256(canonicalize(service.template)); const trafficHash = sha256(canonicalize(service.traffic))
      service = { ...service, etag: 'e-entry', generation: '3', observedGeneration: '3', ingress: 'INGRESS_TRAFFIC_ALL', defaultUriDisabled: false, invokerIamDisabled: true, uri: canonicalOrigin, urls: [canonicalOrigin] }
      return { before, after: entrypointSnapshot(service), changed: true, updateMask: 'ingress,defaultUriDisabled,invokerIamDisabled', templateSha256Before: templateHash, templateSha256After: templateHash, trafficSha256Before: trafficHash, trafficSha256After: trafficHash, providerOperationRef: { name: 'operations/entrypoint' } }
    },
    async restoreEntrypoint({ baseline }) {
      const before = entrypointSnapshot(service)
      const changed = before.ingress !== baseline.ingress || before.defaultUriDisabled !== baseline.defaultUriDisabled || before.invokerIamDisabled !== baseline.invokerIamDisabled
      if (changed) service = { ...service, etag: 'e-restore', generation: '6', observedGeneration: '6', ingress: baseline.ingress, defaultUriDisabled: baseline.defaultUriDisabled, invokerIamDisabled: baseline.invokerIamDisabled, uri: baseline.uri, urls: baseline.urls }
      return { changed, before, after: entrypointSnapshot(service), providerOperationRef: changed ? { name: 'operations/restore' } : null }
    },
    async setTraffic({ revision, candidateTag: releaseTag }) {
      service = { ...service, etag: 'e3', generation: '4', observedGeneration: '4', traffic: [{ revision, percent: 100 }, ...(releaseTag ? [{ revision, tag: releaseTag }] : [])], trafficStatuses: [{ revision, percent: 100 }, ...(releaseTag ? [{ revision, tag: releaseTag, uri: candidateOrigin }] : [])] }
      if (service.defaultUriDisabled === false) delete service.defaultUriDisabled
      return structuredClone(service)
    },
    async removeCandidateTag({ candidateRevision: exact, expectedActiveRevision }) { assert.equal(exact, candidateRevision); const tagged = service.traffic.find((row) => row.tag); if (tagged && tagged.revision !== exact) throw new Error('CANDIDATE_TAG_OWNER_MISMATCH'); assert.equal(effectiveRevision(service), expectedActiveRevision); service = { ...service, etag: 'e4', generation: '5', observedGeneration: '5', traffic: service.traffic.filter((row) => !row.tag), trafficStatuses: service.trafficStatuses.filter((row) => !row.tag) }; return structuredClone(service) },
    async publishIncident() { return { messageIds: ['1'] } },
  }
  const profile = {
    application: { id: 'ai-pdm', repository: 'owner/repo', branch: 'main' },
    profileVersion: 'CONTINUOUS_NO_DWELL_V3_DIRECT_RUN_APP', contractSha256: 'f'.repeat(64),
    target: { projectId: 'jenfu-platform-prod', projectNumber: '9536592944', region: 'asia-east1', serviceName: 'ai-pdm-prod', runtimeServiceAccount: 'aipdm-prod-runtime@jenfu-platform-prod.iam.gserviceaccount.com', canonicalOrigin, entryPolicy: { ingress: 'INGRESS_TRAFFIC_ALL', defaultUriDisabled: false, invokerIamDisabled: true } },
    runtime: { containerName: 'ai-pdm', cloudSqlProxyContainer: 'cloud-sql-proxy', cloudSqlProxyImage: `proxy@sha256:${'f'.repeat(64)}`, cloudSqlProxyPort: 5432, cloudSqlProxyMaximumConnections: 24, cloudSqlConnectionName: 'p:r:i', network: 'runtime-vpc', subnet: 'runtime-subnet', port: 8080, startupProbePath: '/ready', cpu: '1', memory: '512Mi', concurrency: 20, timeoutSeconds: 60, maxInstances: 1, poolMax: 4 },
    schemas: { releaseIntent: 'owner.intent.v2', deploymentCapsule: 'owner.deployment.v2' },
    artifact: { releaseBucket: bucket, repository: 'aipdm-release', uri: 'asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm', migrationRunnerUri: 'asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-migration-runner', migrationBundlePrefix: 'source/migration-bundles' },
    identities: { builder: 'aipdm-prod-builder@jenfu-platform-prod.iam.gserviceaccount.com' },
    build: { maximumAllowedSeverity: 'MEDIUM', dockerBuilderImage: 'gcr.io/cloud-builders/docker@sha256:3d00b6c1a9b862621c30fc74d4f2abfc62bcbdee631ed3febd31e7edbdf6252c', dockerfile: 'Dockerfile', dockerTarget: 'runner' },
    workflow: { path: '.github/workflows/deploy.yml' }, environment: { requiredPlainEnvironmentNames: ['NODE_ENV'], requiredSecretNames: ['SESSION_SECRET'], allowedSecretIds: { SESSION_SECRET: 'aipdm-prod-session-pepper' }, candidateOriginEnvironmentName: 'PORTAL_RELEASE_CANDIDATE_ORIGIN' }, sideEffects: { notification: 'DISABLED' },
  }
  const sourceIdentityBytes = Buffer.from('recorded-source-tree-manifest')
  const sourceArchiveBytes = Buffer.from('recorded-source-archive')
  const migrationBytes = Buffer.from('{"recorded":"migration"}\n')
  const migrationManifestSha256 = sha256('migration-manifest')
  const environment = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: profile.application.repository, GITHUB_REPOSITORY_ID: '1234', GITHUB_REPOSITORY_OWNER_ID: '5678', GITHUB_SHA: H40, GITHUB_WORKFLOW_SHA: H40, GITHUB_WORKFLOW_REF: 'owner/repo/.github/workflows/deploy.yml@refs/heads/main', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.actions.example', GOOGLE_OAUTH_ACCESS_TOKEN: 'x'.repeat(32), GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1' }
  return { objects, calls, transport, profile, sourceIdentityBytes, sourceArchiveBytes, migrationBytes, migrationManifestSha256, environment, service: () => service }
}
async function authorizedRecordedInput(h, releaseId) {
  const refFor = async (name, value) => (await h.transport.putJson(`gs://${bucket}/receipts/prerequisites/${releaseId}-${name}.json`, value, { bucket, prefix: 'receipts' })).ref
  const common = { releaseAuthority: true, evidenceScope: 'PROVIDER' }
  const sourceLockRef = await refFor('source-lock', { ...common, status: 'SOURCE_FROZEN', sourceRevision: H40, sourceSha256: sha256(h.sourceIdentityBytes), migrationManifestSha256: h.migrationManifestSha256, clean: true })
  const authorizationPolicyRef = await refFor('authorization', { ...common, status: 'PASS', environment: 'production', remainingHumanAction: 0, expiresAt: '2999-01-01T00:00:00.000Z' })
  const readinessReceiptRef = await refFor('readiness', { ...common, status: 'PASS', environment: 'production', remainingHumanAction: 0, expiresAt: '2999-01-01T00:00:00.000Z', projectId: 'jenfu-platform-prod' })
  const foundationReceiptRef = await refFor('foundation', { ...common, status: 'APPLIED', projectId: 'jenfu-platform-prod' })
  const infraReceiptRef = await refFor('infra', { ...common, status: 'APPLIED', projectId: 'jenfu-platform-prod', migrationRunnerDigest })
  const runtimeConfigRef = await refFor('runtime', { ...common, status: 'VERIFIED', projectId: 'jenfu-platform-prod', ...buildRuntimeConfig(h.profile, { plainEnvironment: { NODE_ENV: 'production' }, secretVersions: { SESSION_SECRET: '1' } }) })
  const intent = { schemaVersion: 'owner.intent.v2', ownerApplicationId: 'ai-pdm', releaseId, sourceRevision: H40, sourceSha256: sha256(h.sourceIdentityBytes), sourceLockRef, authorizationPolicyRef, readinessReceiptRef, foundationReceiptRef, infraReceiptRef, runtimeConfigRef, migrationManifestSha256: h.migrationManifestSha256, previousRevision, deadlineAt: '2999-01-01T00:00:00.000Z' }
  const intentResult = await h.transport.putJson(`gs://${bucket}/receipts/intents/${releaseId}.json`, intent, { bucket, prefix: 'receipts' })
  return {
    intentResult,
    input: { capsuleRef: intentResult.ref.uri, capsuleSha256: intentResult.ref.sha256, profile: h.profile, transport: h.transport, environment: h.environment, validateIntent: (value) => value, createSourceIdentity: async () => h.sourceIdentityBytes, createSourceArchive: async () => h.sourceArchiveBytes, buildMigrationBundle: async () => ({ bundle: { manifestSha256: h.migrationManifestSha256 }, bytes: h.migrationBytes, bundleSha256: sha256(h.migrationBytes) }) },
  }
}


for (const watchdogRecovered of [false, true]) test(`owner Principal-only release restores maintenance and preserves forward repair; watchdog already recovered=${watchdogRecovered}`, async () => {
  const h = recordedHarness()
  const uid = 'd65f379b-a342-4eb3-ba22-109aa5f368c5'
  const recoveryRevision = 'ai-pdm-prod-recovery-abcdef123456'
  const image = `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-recovery@sha256:${'9'.repeat(64)}`
  let active = false
  const getService = h.transport.getService
  h.transport.getService = async () => ({ ...await getService(), uid,
    generation: '2', observedGeneration: '2', updateTime: '2026-09-07T23:58:00Z',
    terminalCondition: { state: 'CONDITION_SUCCEEDED' }, template: { timeout: '60s' },
    scaling: active ? { scalingMode: 'AUTOMATIC', maxInstanceCount: 1 }
      : { scalingMode: 'MANUAL', manualInstanceCount: 0 } })
  const getRevision = h.transport.getRevision
  h.transport.getRevision = async (profile, revision) => revision === recoveryRevision
    ? { name: `projects/jenfu-platform-prod/locations/asia-east1/services/ai-pdm-prod/revisions/${revision}`,
      containers: [{ name: 'ai-pdm', image }], conditions: [{ type: 'Ready', state: 'CONDITION_SUCCEEDED' }] }
    : getRevision(profile, revision)
  const proof = await h.transport.putJson(`gs://${bucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-RECOVERY/proof.json`, {
    schemaVersion: 'ai-pdm.principal-only-recovery.v1', sourceRevision: H40,
    projectId: h.profile.target.projectId, region: h.profile.target.region, service: h.profile.target.serviceName,
    serviceUid: uid, oldRevision: previousRevision, recoveryRevision, imageDigest: image, status: 'PASS',
  }, { bucket, prefix: 'receipts' })
  const fence = await h.transport.putJson(`gs://${bucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE/proof.json`, {
    schemaVersion: 'ai-pdm.principal-only-migration-fence.v1', sourceRevision: H40,
    projectId: h.profile.target.projectId, region: h.profile.target.region, service: h.profile.target.serviceName,
    serviceUid: uid, oldRevision: previousRevision, beforeGeneration: '1', quiescentGeneration: '2',
    serviceUpdateTime: '2026-09-07T23:58:00Z', requestTimeoutSeconds: 60, status: 'QUIESCED',
  }, { bucket, prefix: 'receipts' })
  const a = await authorizedRecordedInput(h, 'REL-PRINCIPAL-ONLY-001')
  const original = (await h.transport.readJson(a.intentResult.ref)).value
  const principalOnlyRecovery = { revision: recoveryRevision, imageDigest: image,
    serviceUid: uid, receiptRef: proof.ref }
  const result = await h.transport.putJson(`gs://${bucket}/receipts/intents/REL-PRINCIPAL-BOUND-001.json`,
    { ...original, principalOnlyRecovery, principalOnlyFenceRef: fence.ref }, { bucket, prefix: 'receipts' })
  const input = { ...a.input, capsuleRef: result.ref.uri, capsuleSha256: result.ref.sha256,
    verifyRoutineRelease: async () => ({ migrationDisposition: 'UNCHANGED_VERIFIED' }) }
  const currentRevision = 'ai-pdm-prod-current-abcdef123456'
  const currentTraffic = [{ type: 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION', revision: currentRevision, percent: 100 }]
  assert.equal(await validatePrincipalRecoveryForPrepare({
    intent: { ...original, previousRevision: currentRevision, principalOnlyRecovery, principalOnlyFenceRef: fence.ref, appliedMigrationContinuation: {} },
    profile: h.profile,
    transport: { ...h.transport, readBytes: async uri => {
      if (uri === fence.ref.uri) throw new Error('APPLIED_CONTINUATION_MUST_NOT_READ_HISTORICAL_FENCE')
      return h.transport.readBytes(uri)
    } },
    service: { ...await h.transport.getService(h.profile), traffic: currentTraffic, trafficStatuses: currentTraffic },
  }), null)
  const setTraffic = h.transport.setTraffic
  const trafficCalls = []
  h.transport.setTraffic = async (args) => { trafficCalls.push(args.revision); return setTraffic(args) }
  h.transport.activatePrincipalOnly = async ({ recovery, candidateRevision, candidateTag }) => {
    assert.deepEqual(recovery, principalOnlyRecovery)
    active = true
    return setTraffic({ revision: candidateRevision, candidateTag })
  }
  for (const stage of ['prepare', 'build', 'migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate']) {
    await executeOwnerStage({ ...input, stage })
  }
  const control = JSON.parse((await h.transport.readBytes(`gs://${bucket}/control/active.json`)).bytes.toString())
  assert.equal(control.previousRevision, recoveryRevision)
  assert.equal(control.candidateRevision, candidateRevision)
  if (watchdogRecovered) await setTraffic({ revision: recoveryRevision })
  const rollback = await executeOwnerStage({ ...input, stage: 'rollback' })
  assert.equal(JSON.parse(rollback.bytes.toString()).facts.result, 'ROLLED_BACK')
  assert.equal(JSON.parse(rollback.bytes.toString()).facts.previousRevision, recoveryRevision)
  assert.deepEqual(trafficCalls, watchdogRecovered ? [] : [recoveryRevision])
  assert.equal(h.transport.effectiveRevision(await h.transport.getService()), recoveryRevision)
  assert.equal(h.service().traffic.some((row) => row.revision === previousRevision), false)
})

// Pure in-memory GCS/Build/Registry responses exercise the actual native proof,
// prerequisite producer and prepare. No provider, server, credential or DB I/O.
test('six-connection prepare rejects a changed mode before build or control publication', async () => {
  const h = recordedHarness()
  h.profile.runtime.poolMax = h.profile.runtime.cloudSqlProxyMaximumConnections = 6
  const { input } = await authorizedRecordedInput(h, 'REL-MODE-CACHE')
  const prepare = { ...input, stage: 'prepare', environment: { ...input.environment, OWNER_EXECUTION_MODE: 'build_only' } }
  const original = await executeOwnerStage(prepare)
  const before = [...h.objects.entries()].map(([uri, record]) => [uri, record.generation])
  assert.equal((await executeOwnerStage(prepare)).ref.sha256, original.ref.sha256)
  await assert.rejects(executeOwnerStage({ ...input, stage: 'prepare' }), { code: 'RELEASE_EVIDENCE_MODEL_INVALID' })
  assert.deepEqual([...h.objects.entries()].map(([uri, record]) => [uri, record.generation]), before)
  assert.equal(h.calls.createBuild + h.calls.runMigrationJob, 0)
})

function splitFixture() {
  const repository = { id: 7, full_name: 'jedchang0308-jenfu/AI-PDM' }
  const path = '.github/workflows/deploy-ai-pdm-independent-production.yml'
  const at = s => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString()
  const runs = [1, 2].map((id, i) => ({ id, workflow_id: 9, path, head_sha: H40, head_branch: 'main',
    event: 'workflow_dispatch', run_attempt: 1, actor: { id: 4 }, triggering_actor: { id: 4 },
    repository, head_repository: repository, status: 'completed', conclusion: i ? 'failure' : 'success',
    created_at: at(i * 50), run_started_at: at(i * 50 + 1), updated_at: at(i * 50 + 45) }))
  const jobs = runs.map((r, i) => {
    const span = (name, start, end, conclusion = 'success') => ({ name, conclusion, status: 'completed',
      started_at: at(i * 50 + start), completed_at: at(i * 50 + end) })
    return [ { ...span('preflight', 2, 10), steps: [span('Verify exact merged source and required CI results', 3, 4), span('Execute prepare', 5, 9)] },
      span('windows-installer-bind', 11, 12),
      { ...span('build', 13, 32, r.conclusion), steps: [span('Verify bound DEV-125 Windows installer', 14, 15), span('Execute build', 16, 30, r.conclusion)] },
      { ...span('failure', 33, 44, i ? 'success' : 'skipped'), steps: [span('Read back, roll back own traffic if needed, and publish terminal receipt', 34, 43)] },
      ...['migrate-if-needed', 'candidate-smoke', 'activate-readback', 'canonical-readback'].map(name => span(name, 0, 0, 'skipped'))
    ].map((job, j) => ({ ...job, run_id: r.id, id: 100 * r.id + j, head_sha: H40, run_attempt: 1 }))
  })
  const read = async uri => uri.startsWith('workflows/') ? { total_count: runs.length, workflow_runs: runs }
    : { total_count: 8, jobs: jobs[Number(uri.split('/')[1]) - 1] }
  const rows = Object.fromEntries(Object.entries({ prepare: 6, provenance: 23, sbom: 24, scan: 25, build: 26, deployment: 31, rollback: 86, terminal: 88 })
    .map(([name, s]) => [name, { ref: { uri: name, sha256: H40 }, metadata: { timeCreated: at(s), updated: at(s), generation: String(s), metageneration: '1' }, value: { observedAt: at(s) } }]))
  const args = { profile: { application: { repository: repository.full_name }, workflow: { path } },
    intent: { sourceRevision: H40, deadlineAt: at(120) }, baselineIntentRef: { uri: 'gs://example/intent', sha256: 'a'.repeat(64) },
    run: { id: '2', createdAt: at(50), updatedAt: at(95) }, rows, cloudBuild: { createTime: at(17), startTime: at(18), finishTime: at(22) }, verifyProvider: true }
  const calls = []
  return { args, jobs, runs, at, calls, check: () => readSplitRuns(args, read, async (...values) => { calls.push(values) }) }
}

test('distinct protected build and failed release bind the same capsule without assigning the build to the abort', async () => {
  const f = splitFixture(), result = await f.check()
  const capsule = f.args.baselineIntentRef.uri + '#sha256=' + f.args.baselineIntentRef.sha256
  assert.deepEqual(f.calls.map(call => call.slice(0, 4)), [
    [100, 'build_only', capsule, 'prepare'], [200, 'full_release', capsule, 'prepare'],
    [102, 'build_only', capsule, 'build'], [202, 'full_release', capsule, 'failed-build'], [203, 'full_release', capsule, 'rollback'],
  ])
  assert.equal(result.generations.deployment, '31')
  f.args.verifyProvider = false
  assert.deepEqual(await f.check(), result)
  f.args.rows.deployment.metadata.generation = '999'
  assert.notDeepEqual(await f.check(), result)
})

test('split proof rejects ambiguous workflow, actor, source, attempt, job, receipt, window or chronology', async () => {
  for (const mutate of [
    f => { f.runs[1].actor.id++ }, f => { f.runs[0].triggering_actor.id++ },
    f => { f.runs[0].head_sha = 'b'.repeat(40) }, f => { f.runs[1].head_branch = 'dev' },
    f => { f.runs[0].path = 'other' }, f => { f.runs[1].event = 'push' },
    f => { f.runs[1].workflow_id++ }, f => { f.runs[0].run_attempt++ },
    f => { f.runs.push(structuredClone(f.runs[0])) }, f => { f.runs[0].updated_at = f.at(51) },
    f => { f.jobs[0][0].steps[0].conclusion = 'skipped' }, f => { f.jobs[1][2].conclusion = 'success' },
    f => { f.jobs[0][2].run_id = 2 }, f => { f.jobs[1][4].conclusion = 'success' },
    f => { f.jobs[1][3].steps = [] }, f => { f.args.intent.deadlineAt = f.at(94) },
    f => { f.args.rows.build.metadata.metageneration = '2' }, f => { f.args.rows.build.metadata.generation = '' },
    f => { f.args.rows.prepare.value.observedAt = f.at(58) }, f => { f.args.rows.terminal.metadata.timeCreated = f.at(100) },
    f => { f.args.cloudBuild.finishTime = f.at(70) }, f => { f.args.cloudBuild.startTime = f.at(16) },
  ]) {
    const f = splitFixture()
    mutate(f)
    await assert.rejects(f.check(), /DEV121_SPLIT_OWNER_PROOF_INVALID/u, String(mutate))
  }
})

test('runner binding rejects absent, duplicate, contradictory modes, other capsule and unavailable logs', async () => {
  const expected = { metadata: { generation: '123' }, ref: { uri: 'gs://example/receipt', sha256: 'a'.repeat(64) } }
  const summary = JSON.stringify({ stage: 'prepare', ref: expected.ref, generation: '123', status: 'PASS' })
  const good = ['RELEASE_CAPSULE_REF: capsule', 'EXECUTION_MODE: full_release', 'OWNER_EXECUTION_MODE: full_release', summary].join('\n')
  const check = value => checkDispatchInputs(1, 'full_release', 'capsule', 'prepare', expected, async () => value)
  await check(good)
  for (const log of ['', good.replace('123', '124'), good.replace('example', 'other'), good.replace('PASS', 'FAIL'),
    good.replace(expected.ref.sha256, 'b'.repeat(64)), good + '\n' + good, good.replace('capsule', 'other'), good.replace('full_release', 'candidate_only'),
    good.replaceAll('full_release', 'build_only'), good + '\nOWNER_EXECUTION_MODE: build_only']) await assert.rejects(check(log))
  await assert.rejects(checkDispatchInputs(1, 'full_release', 'capsule', 'prepare', expected, async () => { throw Error('private') }), /^Error: DEV121_DISPATCH_INPUTS_UNAVAILABLE$/u)
})

test('failed build has the same exact signal as the terminal writer and cannot have passed', async () => {
  const owner = 'OWNER_EXECUTION_MODE: full_release\n'
  const expected = { metadata: { generation: '100' }, ref: { uri: 'gs://example/terminal', sha256: 'f'.repeat(64) } }
  const terminal = JSON.stringify({ stage: 'rollback', status: 'PASS', generation: '100', ref: expected.ref })
  const check = (stage, line) => checkDispatchInputs(12, 'full_release', 'ref', stage, expected, async () => owner + line)
  await check('failed-build', 'RELEASE_EVIDENCE_MODEL_INVALID')
  await assert.rejects(check('failed-build', 'RELEASE_EVIDENCE_MODEL_INVALID\n' + terminal))
  await check('rollback', 'PDM_RELEASE_FAILURE_CODE: RELEASE_EVIDENCE_MODEL_INVALID\n' + terminal)
  await assert.rejects(check('rollback', 'PDM_RELEASE_FAILURE_CODE: OTHER\n' + terminal))
})

test('fresh merged source needs both exact authority receipts and the unchanged serving generation', async () => {
  const baselineIntentRef = { uri: 'gs://example/failed', sha256: 'c'.repeat(64) }
  const split = { serviceGeneration: '10', releaseId: 'FAILED', generations: { deployment: '7' } }
  const result = { currentActiveRevision: previousRevision, authorityBasis: { serviceUid: 'service', sealedBuild: { split } } }
  const nextIntent = { sourceRevision: 'b'.repeat(40), releaseId: 'FRESH', previousRevision, baselineIntentRef,
    authorizationPolicyRef: 'authorization', readinessReceiptRef: 'readiness' }
  const live = { uid: 'service', generation: '10', observedGeneration: '10',
    traffic: [{ revision: previousRevision, percent: 100 }], trafficStatuses: [{ revision: previousRevision, percent: 100 }] }
  const records = Object.fromEntries(['authorization', 'readiness'].map(kind => [kind, {
    ...nextIntent, schemaVersion: 'jenfu.dev012.routine-owner-' + kind + '.v1', preActivationAbortBasis: result.authorityBasis,
  }]))
  const check = ({ source = nextIntent, data = records, service = live } = {}) => assertSplitAuthority({
    profile: { artifact: { releaseBucket: bucket } }, result, nextIntent: source, baselineIntentRef, verifyProvider: false,
    transport: { readJson: async key => ({ value: data[key] }), getService: async () => service, assertServiceSettled() {} },
  })
  await check()
  for (const change of [
    { source: null }, { source: { ...nextIntent, releaseId: split.releaseId } },
    { source: { ...nextIntent, sourceRevision: H40 } }, { source: { ...nextIntent, readinessReceiptRef: 'authorization' } },
    { service: { ...live, generation: '11', observedGeneration: '11' } }, { service: { ...live, uid: 'replacement' } },
    { service: { ...live, traffic: [{ revision: previousRevision, percent: 100, tag: 'unexpected' }] } },
  ]) await assert.rejects(check(change))
  for (const kind of Object.keys(records)) {
    const data = structuredClone(records)
    data[kind].preActivationAbortBasis.sealedBuild.split.generations.deployment = '8'
    await assert.rejects(check({ data }))
  }
})

function ordinaryAbortFixture() {
  const h = recordedHarness(), objects = new Map(), builds = new Map()
  const profile = { ...h.profile, application: { ...h.profile.application, repository: 'jedchang0308-jenfu/AI-PDM' },
    schemas: { releaseIntent: 'jenfu.dev117.ai-pdm-release-intent.v2', deploymentCapsule: 'jenfu.dev117.ai-pdm-deployment-capsule.v2' },
    environment: { ...h.profile.environment, requiredPlainEnvironmentNames: ['NODE_ENV', 'PDM_JENFU_PLATFORM_AUTH_MODE', 'PDM_JENFU_ENTITLEMENT_MODE', 'PDM_JENFU_SSO_HANDOFF_MODE'],
      controlledValues: { PDM_JENFU_SSO_HANDOFF_MODE: { defaultValue: 'on', allowedValues: ['on'] } } } }
  const modes = { NODE_ENV: 'production', PDM_JENFU_PLATFORM_AUTH_MODE: 'on', PDM_JENFU_ENTITLEMENT_MODE: 'enforce', PDM_JENFU_SSO_HANDOFF_MODE: 'on' }
  const runtime = buildRuntimeConfig(profile, { plainEnvironment: modes, secretVersions: { SESSION_SECRET: '1' } })
  const service = { ...h.service(), name: 'projects/jenfu-platform-prod/locations/asia-east1/services/ai-pdm-prod',
    uid: 'd65f379b-a342-4eb3-ba22-109aa5f368c5', ingress: 'INGRESS_TRAFFIC_ALL', defaultUriDisabled: false,
    invokerIamDisabled: true, uri: canonicalOrigin, urls: [canonicalOrigin], scaling: { scalingMode: 'AUTOMATIC', maxInstanceCount: 1 } }
  const revisions = new Map(), calls = { provider: 0, puts: 0 }
  const encode = value => Buffer.from(canonicalize(value) + '\n')
  const put = (uri, value) => {
    const bytes = encode(value), row = { bytes, value, ref: { uri, sha256: sha256(bytes) }, metadata: { generation: '7', crc32c: crc32cBase64(bytes) } }
    objects.set(uri, row); return row
  }
  const snapshot = h.transport.entrypointSnapshot(service)
  const buildRecord = (source, id, sourceObject, image) => ({ name: `projects/jenfu-platform-prod/locations/asia-east1/builds/${id}`,
    id, projectId: 'jenfu-platform-prod', status: 'SUCCESS', serviceAccount: 'projects/jenfu-platform-prod/serviceAccounts/aipdm-prod-builder@jenfu-platform-prod.iam.gserviceaccount.com',
    options: { requestedVerifyOption: 'VERIFIED' }, sourceProvenance: { resolvedStorageSource: { bucket, object: sourceObject.uri.slice(`gs://${bucket}/`.length), generation: '7' } },
    results: { images: [{ name: `${profile.artifact.uri}:release-${source}`, digest: image.split('@')[1] }] } })
  function release({ source, releaseId, revision, previous, imageDigit, anchorRef = null, released = false, preActivationAbortBasis = null,
    principalOnlyFenceRef = null, principalOnlyRecovery = null }) {
    const lock = put(`gs://${bucket}/receipts/releases/${releaseId}/source-lock.json`, buildSourceFreeze({ profile, releaseId, observedAt: '2026-09-30T00:00:00Z',
      git: { sourceRevision: source, sourceTree: 'f'.repeat(40), branch: 'main', remoteRevision: source, clean: true }, sourceIdentityBytes: h.sourceIdentityBytes, migrationBundle: { bundle: { manifestSha256: h.migrationManifestSha256 } } }))
    const runtimeRow = put(`gs://${bucket}/receipts/releases/${releaseId}/runtime-config.json`, buildRuntimeConfigReceipt({ profile, releaseId, sourceLock: lock.value, plainEnvironment: modes, secretVersions: { SESSION_SECRET: '1' }, observedAt: '2026-09-30T00:00:00Z' }))
    const dummy = put(`gs://${bucket}/receipts/releases/${releaseId}/authority.json`, { status: 'PASS', ...(preActivationAbortBasis ? { preActivationAbortBasis } : {}) })
    const intent = { schemaVersion: profile.schemas.releaseIntent, ownerApplicationId: 'ai-pdm', releaseId, sourceRevision: source,
      sourceSha256: sha256(h.sourceIdentityBytes), sourceLockRef: lock.ref, runtimeConfigRef: runtimeRow.ref,
      authorizationPolicyRef: dummy.ref, readinessReceiptRef: dummy.ref, foundationReceiptRef: dummy.ref, infraReceiptRef: dummy.ref,
      migrationManifestSha256: h.migrationManifestSha256, previousRevision: previous, deadlineAt: '2026-10-05T04:00:00Z',
      ...(anchorRef ? { baselineIntentRef: anchorRef } : {}),
      ...(principalOnlyFenceRef ? { principalOnlyFenceRef, principalOnlyRecovery } : {}) }
    const intentRow = put(`gs://${bucket}/receipts/releases/${releaseId}/release-intent.json`, intent), paths = releasePaths(profile, intent, intentRow.ref.sha256)
    const seal = (stage, facts, prev = null) => put(paths[stage], stageReceipt({ profile, intent, stage, previousReceiptRef: prev, facts, observedAt: '2026-09-30T00:00:00Z' }))
    const prerequisiteRefs = { sourceLock: lock.ref, authorization: dummy.ref, readiness: dummy.ref, foundation: dummy.ref, infra: dummy.ref, runtimeConfig: runtimeRow.ref }
    const prepare = seal('prepare', { prerequisiteRefs, previousRevision: previous, entrypointBaseline: snapshot, ...(preActivationAbortBasis ? { preActivationAbortBasis } : {}) })
    const image = `${profile.artifact.uri}@sha256:${imageDigit.repeat(64)}`
    const sourceUri = `gs://${bucket}/source/releases/${releaseId}/${intentRow.ref.sha256}/source.tar.gz`
    const archived = Buffer.from('frozen archive '+source), sourceObject = { uri: sourceUri, sha256: sha256(archived), generation: '7', crc32c: crc32cBase64(archived) }
    objects.set(sourceUri, { bytes: archived, metadata: { generation: '7', crc32c: sourceObject.crc32c } })
    const buildId = released ? '11111111-2222-3333-4444-555555555555' : `66666666-7777-8888-9999-${source.slice(0, 12)}`
    const cloudBuild = buildRecord(source, buildId, sourceObject, image); builds.set(buildId, cloudBuild)
    const provenance = put(paths.provenance, { schemaVersion: 'jenfu.dev012.build-provenance-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision: source, sourceObject, artifactDigest: image, cloudBuild, artifactRegistry: { uri: image }, status: 'PASS' })
    const build = seal('build', { artifactDigest: image, sourceObject, provenanceReceiptRef: provenance.ref }, prepare.ref)
    const migrationBundle = put(`gs://${bucket}/source/migration-bundles/${source}/${intent.migrationManifestSha256}.json`, { manifestSha256: intent.migrationManifestSha256 })
    const deployment = put(paths.deployment, { schemaVersion: profile.schemas.deploymentCapsule, ownerApplicationId: 'ai-pdm', sourceRevision: source,
      artifactDigest: image, releaseIntentRef: intentRow.ref, releaseIntentSha256: intentRow.ref.sha256, buildReceiptRef: build.ref, deadlineAt: intent.deadlineAt,
      migrationBundleRef: migrationBundle.ref, migrationRunnerDigest })
    const migrationCore = { schemaVersion: 'jenfu.dev012.migration-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision: source,
      database: 'jenfu_prod', ledger: 'ai_pdm_core.schema_migrations', manifestSha256: intent.migrationManifestSha256,
      baselineCount: 15, minimumLedgerCount: 0, ledgerBootstrap: { enabled: true, created: false }, ledgerCount: 27, applied: 0, replayed: 27,
      crossDatabaseDenials: [{ database: 'jenfu_dev', denied: true }, { database: 'jenfu_stg', denied: true }], boundaryStatus: 'PASS', executionName: `ai-pdm-prod-migration-runner-${source.slice(0, 12)}`,
      startedAt: '2026-09-30T00:02:00Z', completedAt: '2026-09-30T00:03:00Z', status: 'PASS' }
    const migration = put(paths.migrate, { ...migrationCore, receiptSha256: sha256(canonicalize(migrationCore)) })
    const migrationAdmission = put(paths.migrationAdmission, stageReceipt({ profile, intent, stage: 'migrate',
      previousReceiptRef: deployment.ref, facts: { migrationReceiptRef: migration.ref, disposition: 'FORWARD_APPLIED',
        sourceRevision: source, manifestSha256: intent.migrationManifestSha256 }, observedAt: '2026-09-30T00:03:10Z' }))
    const common = { candidateRevision: revision, artifactDigest: image }
    const candidate = seal('candidate', { ...common, previousRevision: previous, beforeTraffic: [{ revision: previous, percent: 100 }],
      migrationReceiptRef: migration.ref, migrationAdmissionRef: migrationAdmission.ref, deploymentCapsuleRef: deployment.ref }, migrationAdmission.ref)
    const entry = seal('entrypoint', { before: snapshot, after: snapshot, canonicalOrigin, changed: false, updateMask: 'ingress,defaultUriDisabled,invokerIamDisabled', templateSha256Before: 'a'.repeat(64), templateSha256After: 'a'.repeat(64), trafficSha256Before: 'b'.repeat(64), trafficSha256After: 'b'.repeat(64) }, candidate.ref)
    const smoke = { schemaVersion: 'jenfu.dev121.principal-candidate-smoke.v1', ownerApplicationId: 'ai-pdm', status: 'PASS', ...common,
      observations: [{ id: 'auth-mode', status: 200 }, { id: 'platform-session', status: 200 }, { id: 'sso-start', status: 303 }, { id: 'sso-authorize', status: 303 }, { id: 'sso-callback', status: 303 }, { id: 'target-session', status: 200 }, { id: 'authenticated-probe', status: 200 }, { id: 'unauthenticated-probe', status: 401 }, { id: 'session-revoked', status: 401 }] }
    if (released) {
      const verify = seal('verify', { ...common, smoke }, entry.ref), decision = seal('decision', { ...common, decision: 'GO' }, verify.ref)
      const activate = seal('activate', { ...common, effectiveRevision: revision }, decision.ref)
      // Native canonical producer returns the original authenticated smoke shape.
      const canonicalSmoke = { origin: canonicalOrigin, status: 'PASS', observations: smoke.observations, observedAt: '2026-09-30T00:04:00Z', tokenSource: 'GITHUB_PRODUCTION_SECRET', tokenExpiresInSeconds: 3600 }
      const canonical = seal('canonical', { ...common, origin: canonicalOrigin, smoke: canonicalSmoke }, activate.ref)
      const finalize = seal('finalize', { ...common, result: 'RELEASED', temporaryCandidateTags: 0 }, canonical.ref)
      seal('terminal', { ...common, result: 'RELEASED', databaseDisposition: 'FORWARD_APPLIED', remainingHumanAction: 0 }, finalize.ref)
    } else {
      const facts = { result: 'PRE_ACTIVATION_ABORTED', previousRevision: previous, databaseDisposition: 'FORWARD_APPLIED',
        migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migration.ref,
        entrypointRecovery: { changed: false, result: 'BASELINE_ALREADY_ACTIVE', providerOperationRef: null }, recoveryOrder: ['TRAFFIC_ROLLBACK', 'TAG_CLEANUP', 'ENTRYPOINT_BASELINE_RESTORE'] }
      const rollback = seal('rollback', facts, entry.ref)
      const { recoveryOrder: _recoveryOrder, ...terminalFacts } = facts
      seal('terminal', terminalFacts, rollback.ref)
    }
    revisions.set(revision, { name: `${service.name}/revisions/${revision}`, conditions: [{ type: 'Ready', state: 'CONDITION_SUCCEEDED' }], containers: [{ name: 'ai-pdm', image, env: Object.entries(modes).map(([name,value]) => ({ name,value })) }] })
    return { intent, intentRow, paths, seal, runtimeRow, lock, image, revision, cloudBuild, provenance, migration, migrationAdmission, candidate }
  }
  const anchor = release({ source: 'b'.repeat(40), releaseId: 'DEV121-RELEASED-ANCHOR', revision: previousRevision, previous: 'ai-pdm-prod-000000000000', imageDigit: 'b', released: true })
  const failed = release({ source: 'a'.repeat(40), releaseId: 'DEV121-FAILED-CANDIDATE', revision: candidateRevision, previous: previousRevision, imageDigit: 'c', anchorRef: anchor.intentRow.ref })
  const controlCore = { schemaVersion: 'jenfu.dev012.owner-control-head.v1', inputFingerprint: sha256(canonicalize({ ownerApplicationId: 'ai-pdm', releaseId: failed.intent.releaseId, sourceRevision: failed.intent.sourceRevision, releaseIntentSha256: failed.intentRow.ref.sha256 })),
    ownerApplicationId: 'ai-pdm', service: 'ai-pdm-prod', controlBucket: bucket, releaseId: failed.intent.releaseId, sourceRevision: failed.intent.sourceRevision,
    sourceLockSha256: failed.intent.sourceLockRef.sha256, candidateRevision, previousRevision, ownerRunRef: 'https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/42', leaseExpiresAt: '2026-09-30T00:02:00Z', deadlineAt: failed.intent.deadlineAt, state: 'FINALIZED', result: 'PRE_ACTIVATION_ABORTED' }
  const control = () => put(`gs://${bucket}/control/active.json`, { ...controlCore, controlSha256: sha256(canonicalize(controlCore)) })
  control()
  const ownerRun = { id: '42', status: 'completed', conclusion: 'failure', event: 'workflow_dispatch', headSha: failed.intent.sourceRevision }
  const fetchImpl = async url => {
    if (url.startsWith('https://cloudbuild.googleapis.com')) { calls.provider++; return Response.json(url.includes('?filter=') ? { builds: [] } : builds.get(url.split('/').at(-1))) }
    if (url.startsWith('https://artifactregistry.googleapis.com')) { calls.provider++; const digest=decodeURIComponent(url.split('/').at(-1)); return Response.json({ name: 'projects/jenfu-platform-prod/locations/asia-east1/repositories/aipdm-release/dockerImages/'+digest, uri: profile.artifact.uri.split('/').slice(0,-1).join('/')+'/'+digest }) }
    const match = /\/b\/([^/]+)\/o\/([^?]+)/u.exec(url), uri = match && 'gs://'+decodeURIComponent(match[1])+'/'+decodeURIComponent(match[2]), row=objects.get(uri)
    if (!row) return new Response('', { status: 404 })
    return url.includes('alt=media') ? new Response(row.bytes) : Response.json({ ...row.metadata,
      bucket: decodeURIComponent(match[1]), name: decodeURIComponent(match[2]), size: String(row.bytes.length) })
  }
  const transport = createOwnerTransport({ token: 'x'.repeat(25), fetchImpl, now: () => '2026-10-03T12:00:00Z' })
  Object.assign(transport, { async readBytes(uri, options={}) { const row=objects.get(uri); if(!row)throw Object.assign(new Error('MISSING'),{code:'MISSING'}); if(options.expectedSha256 && options.expectedSha256!==row.ref.sha256)throw new Error('HASH');return row },
    async readJson(ref) { const row=await this.readBytes(ref.uri,{expectedSha256:ref.sha256});return row },
    async putJson(uri,value) { calls.puts++; return put(uri,value) }, async getService(){return structuredClone(service)}, async getRevision(_p,name){return structuredClone(revisions.get(name))}, async readOwnerRun(){return ownerRun} })
  return { profile, transport, objects, put, service, revisions, calls, anchor, failed, controlCore, control, ownerRun,
    helperInput: { profile, transport, baselineIntentRef: failed.intentRow.ref }, h, runtime, modes, release }
}
for (const code of ['PRINCIPAL_SMOKE_PORTAL_LOGIN_FAILED', 'PRINCIPAL_SMOKE_REDIRECT_INVALID']) test(`drained login rollback requires restored traffic, exact migration and failed owner before fresh prepare: ${code}`, async () => {
  const h = ordinaryAbortFixture()
  h.profile.migrations = { ledger: 'ai_pdm_core.schema_migrations', migrationBootstrap: true, principalContractLedgerFloor: 27 }
  const { seal, candidate, migration, migrationAdmission } = h.failed
  const suffix = h.controlCore.inputFingerprint.slice(0, 12)
  const maintenance = 'ai-pdm-prod-m' + suffix
  h.controlCore.candidateRevision = 'ai-pdm-prod-' + suffix
  h.controlCore.result = 'ROLLED_BACK'
  h.control()
  const drained = seal('candidate', { ...candidate.value.facts, candidateRevision: h.controlCore.candidateRevision,
    previousRevision: maintenance, drain: { maintenance, retired: previousRevision } }, migrationAdmission.ref)
  const entry = seal('entrypoint', { changed: false }, drained.ref)
  const facts = { result: 'ROLLED_BACK', previousRevision, databaseDisposition: 'FORWARD_APPLIED',
    migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migration.ref,
    entrypointRecovery: { changed: false, result: 'BASELINE_ALREADY_ACTIVE' },
    failureSignal: { code, family: 'PRINCIPAL' } }
  const rollback = seal('rollback', { ...facts, recoveryOrder: ['TRAFFIC_ROLLBACK','TAG_CLEANUP','ENTRYPOINT_BASELINE_RESTORE'] }, entry.ref)
  seal('terminal', facts, rollback.ref)
  const next = await ordinaryNextRelease(h)
  assert.equal(next.values.readiness.preActivationAbortBasis.rollbackRef.sha256, rollback.ref.sha256)
  await executeOwnerStage(next.input)
  const other = code === 'PRINCIPAL_SMOKE_PORTAL_LOGIN_FAILED' ? 'PRINCIPAL_SMOKE_REDIRECT_INVALID' : 'PRINCIPAL_SMOKE_PORTAL_LOGIN_FAILED'
  seal('terminal', { ...facts, failureSignal: { code: other, family: 'PRINCIPAL' } }, rollback.ref)
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /CONTINUATION_INVALID/)
  seal('terminal', facts, rollback.ref)
  h.ownerRun.conclusion = 'success'
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /CONTINUATION_INVALID/)
  h.ownerRun.conclusion = 'failure'
  h.service.traffic[0].revision = maintenance
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /CONTINUATION_INVALID/)
  h.service.traffic[0].revision = previousRevision
  h.put(h.failed.paths.migrate, { ...migration.value, status: 'FAILED' })
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /CONTINUATION_INVALID/)
})

async function ordinaryNextRelease(h, continuation = {}, options = {}) {
  const releaseId=options.releaseId ?? 'DEV121-FRESH-CONTINUATION', source=options.source ?? 'd'.repeat(40)
  const authorityContinuation=options.authorityContinuation ?? continuation
  const lock=h.put(`gs://${bucket}/receipts/releases/${releaseId}/source-lock.json`,buildSourceFreeze({profile:h.profile,releaseId,observedAt:'2026-10-03T12:00:00Z',git:{clean:true,branch:'main',sourceRevision:source,sourceTree:'f'.repeat(40),remoteRevision:source},sourceIdentityBytes:h.h.sourceIdentityBytes,migrationBundle:{bundle:{manifestSha256:h.h.migrationManifestSha256}}}))
  const runtime=h.put(`gs://${bucket}/receipts/releases/${releaseId}/runtime-config.json`,buildRuntimeConfigReceipt({profile:h.profile,releaseId,sourceLock:lock.value,plainEnvironment:h.modes,secretVersions:{SESSION_SECRET:'1'},observedAt:'2026-10-03T12:00:00Z'}))
  const authority=await executePrerequisiteProducer({stage:'routine-authority',releaseId,input:{schemaVersion:'jenfu.dev012.routine-owner-authority-input.v1',sourceLockRef:lock.ref,runtimeConfigRef:runtime.ref,baselineIntentRef:h.failed.intentRow.ref,expiresAt:'2999-01-01T00:00:00Z',...authorityContinuation},profile:h.profile,transport:h.transport,validateIntent:()=>true,observedAt:'2026-10-03T12:00:00Z'})
  const foundation=h.put(`gs://${bucket}/receipts/releases/${releaseId}/foundation.json`,{status:'APPLIED',projectId:'jenfu-platform-prod',releaseAuthority:true,evidenceScope:'PRODUCTION_BOUND'})
  const infra=h.put(`gs://${bucket}/receipts/releases/${releaseId}/infra.json`,{status:'APPLIED',projectId:'jenfu-platform-prod',releaseAuthority:true,evidenceScope:'PRODUCTION_BOUND',migrationRunnerDigest})
  const input={sourceLockRef:lock.ref,runtimeConfigRef:runtime.ref,...authority.refs,foundationReceiptRef:foundation.ref,infraReceiptRef:infra.ref,baselineIntentRef:authority.baselineIntentRef,previousRevision,deadlineAt:'2999-01-01T00:00:00Z',...continuation}
  const values={sourceLock:lock.value,runtimeConfig:runtime.value,authorization:h.objects.get(authority.refs.authorizationPolicyRef.uri).value,readiness:authority.value,foundation:foundation.value,infra:infra.value}
  const intent=buildReleaseIntent({profile:h.profile,releaseId,input,sourceLock:lock.value,prerequisiteValues:values,validateIntent:()=>true})
  const capsule=h.put(`gs://${bucket}/receipts/releases/${releaseId}/release-intent.json`,intent)
  const environment={...h.h.environment,GITHUB_REPOSITORY:h.profile.application.repository,GITHUB_WORKFLOW_REF:h.profile.application.repository+'/'+h.profile.workflow.path+'@refs/heads/main',GITHUB_SHA:source,GITHUB_WORKFLOW_SHA:source}
  return { input:{stage:'prepare',capsuleRef:capsule.ref.uri,capsuleSha256:capsule.ref.sha256,profile:h.profile,transport:h.transport,environment,validateIntent:()=>true},capsule,authority,values }
}

async function preparedArtifactPolicyAbortFixture() {
  const h = await reconciledMigrationAbortFixture({ principalOnly: true })
  const applied = addAppliedMigrationExecution(h)
  const continuation = { ...h.continuation, appliedMigrationContinuation: applied.binding }
  const failed = await ordinaryNextRelease(h, h.continuation, {
    releaseId: 'DEV122-RD-PREPARED-BUILD-ABORT', source: '4'.repeat(40), authorityContinuation: continuation,
  })
  failed.capsule = h.put(failed.capsule.ref.uri, { ...failed.capsule.value, appliedMigrationContinuation: applied.binding })
  failed.input.capsuleSha256 = failed.capsule.ref.sha256
  const intent = failed.capsule.value, paths = releasePaths(h.profile, intent, failed.capsule.ref.sha256)
  const prerequisiteRefs = {
    sourceLock: intent.sourceLockRef, authorization: intent.authorizationPolicyRef,
    readiness: intent.readinessReceiptRef, foundation: intent.foundationReceiptRef,
    infra: intent.infraReceiptRef, runtimeConfig: intent.runtimeConfigRef,
  }
  const live = await h.transport.getService(h.profile)
  const prepareFacts = {
    prerequisiteRefs, previousRevision: intent.previousRevision,
    preActivationAbortBasis: failed.values.authorization.preActivationAbortBasis,
    entrypointBaseline: h.transport.entrypointSnapshot(live), migrationRunnerDigest,
    migrationRunnerSourceRevision: h.runnerSourceRevision,
  }
  const putPrepare = (facts = prepareFacts) => h.put(paths.prepare, stageReceipt({
    profile: h.profile, intent, stage: 'prepare', previousReceiptRef: null, facts,
    observedAt: '2026-10-03T12:01:00Z',
  }))
  const prepare = putPrepare()
  const sourceUri = `gs://${bucket}/source/releases/${intent.releaseId}/${failed.capsule.ref.sha256}/source.tar.gz`
  const sourceBytes = Buffer.from('prepared build source archive')
  const sourceSha256 = sha256(sourceBytes), sourceGeneration = '19', sourceCrc32c = crc32cBase64(sourceBytes)
  h.objects.set(sourceUri, { bytes: sourceBytes, metadata: { generation: sourceGeneration, crc32c: sourceCrc32c },
    ref: { uri: sourceUri, sha256: sourceSha256 } })
  const tag = `${h.profile.artifact.uri}:release-${intent.sourceRevision}`
  const storageSource = { bucket, object: sourceUri.slice(`gs://${bucket}/`.length), generation: sourceGeneration }
  const build = {
    name: 'projects/jenfu-platform-prod/locations/asia-east1/builds/110fa1d3-b991-41b6-b80b-3f2d86494b4c',
    id: '110fa1d3-b991-41b6-b80b-3f2d86494b4c', projectId: 'jenfu-platform-prod', status: 'SUCCESS',
    createTime: '2026-10-03T12:02:00Z', startTime: '2026-10-03T12:02:10Z', finishTime: '2026-10-03T12:05:00Z',
    source: { storageSource },
    sourceProvenance: { resolvedStorageSource: storageSource,
      fileHashes: { [`${sourceUri}#${sourceGeneration}`]: { fileHash: [{ type: 'SHA256', value: Buffer.from(sourceSha256, 'hex').toString('base64') }] } } },
    steps: [{ name: h.profile.build.dockerBuilderImage, dir: 'source', args: ['build', '--pull=false', '--no-cache', '--file', h.profile.build.dockerfile,
      '--target', h.profile.build.dockerTarget, '--build-arg', `SOURCE_REVISION=${intent.sourceRevision}`,
      '--build-arg', `SOURCE_TREE=${intent.sourceSha256}`, '--build-arg', 'SOURCE_CREATED_AT=1970-01-01T00:00:00Z',
      '--build-arg', `SOURCE_VERSION=${intent.sourceRevision}`, '--build-arg', 'SOURCE_STATE=frozen', '--tag', tag, '.'] }],
    images: [tag], results: { images: [{ name: tag, digest: `sha256:${'1'.repeat(64)}` }] },
    timeout: '1800s', queueTtl: '300s', logsBucket: `gs://${bucket}/logs/cloud-build`,
    serviceAccount: `projects/${h.profile.target.projectId}/serviceAccounts/${h.profile.identities.builder}`,
    options: { logging: 'GCS_ONLY', logStreamingOption: 'STREAM_OFF', pool: {}, requestedVerifyOption: 'VERIFIED', workerRelease: 'legacy' },
    tags: ['dev-012', 'ai-pdm', intent.releaseId.toLowerCase()],
  }
  const buildInventories = [[build], [build]]
  let buildRead = 0
  const priorRequest = h.transport.request.bind(h.transport)
  h.transport.request = async (url, ...args) => {
    if (url.startsWith('https://cloudbuild.googleapis.com/') && url.includes('/builds?filter=')) {
      const rows = buildInventories[Math.min(buildRead, buildInventories.length - 1)]
      buildRead += 1
      return { builds: structuredClone(rows) }
    }
    return priorRequest(url, ...args)
  }
  const failureSignal = { code: 'ARTIFACT_POLICY_FAILED', family: 'ARTIFACT' }
  const rollbackFacts = { result: 'PRE_ACTIVATION_ABORTED', previousRevision: intent.previousRevision,
    recoveryOrder: ['TRAFFIC_ROLLBACK', 'TAG_CLEANUP', 'ENTRYPOINT_BASELINE_RESTORE'],
    entrypointRecovery: { changed: false, result: 'NOT_REQUIRED' }, databaseDisposition: 'NOT_APPLIED', failureSignal }
  const rollback = h.put(paths.rollback, stageReceipt({ profile: h.profile, intent, stage: 'rollback', previousReceiptRef: null,
    facts: rollbackFacts, observedAt: '2026-10-03T12:06:00Z' }))
  const { recoveryOrder, ...terminalFacts } = rollbackFacts
  const terminal = h.put(paths.terminal, stageReceipt({ profile: h.profile, intent, stage: 'terminal', previousReceiptRef: rollback.ref,
    facts: terminalFacts, observedAt: '2026-10-03T12:06:10Z' }))
  const controlCore = { schemaVersion: 'jenfu.dev012.owner-control-head.v1', inputFingerprint: sha256(canonicalize({
    ownerApplicationId: 'ai-pdm', releaseId: intent.releaseId, sourceRevision: intent.sourceRevision,
    releaseIntentSha256: failed.capsule.ref.sha256 })), ownerApplicationId: 'ai-pdm', service: 'ai-pdm-prod', controlBucket: bucket,
    releaseId: intent.releaseId, sourceRevision: intent.sourceRevision, sourceLockSha256: intent.sourceLockRef.sha256,
    candidateRevision: null, previousRevision: intent.previousRevision,
    ownerRunRef: `https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/${failed.input.environment.GITHUB_RUN_ID}`,
    leaseExpiresAt: '2026-10-03T11:59:00Z', deadlineAt: intent.deadlineAt, state: 'FINALIZED', result: 'PRE_ACTIVATION_ABORTED' }
  h.put(`gs://${bucket}/control/active.json`, { ...controlCore, controlSha256: sha256(canonicalize(controlCore)) })
  Object.assign(h.ownerRun, { id: failed.input.environment.GITHUB_RUN_ID, headSha: intent.sourceRevision,
    createdAt: '2026-10-03T12:00:00Z', updatedAt: '2026-10-03T12:07:00Z' })
  const retryInput = { profile: h.profile, transport: h.transport, baselineIntentRef: failed.capsule.ref,
    verifyProvider: true, ...continuation }
  return { h, applied, continuation, failed, intent, paths, prepare, prepareFacts, putPrepare, sourceUri, sourceBytes,
    sourceSha256, sourceGeneration, build, buildInventories, rollback, terminal, retryInput }
}

test('ordinary abort producer and prepare certify the native released Principal chain, preserve control, and recheck cached prepare',async()=>{
  const h=ordinaryAbortFixture(), result=await ordinaryNextRelease(h), priorControl=h.objects.get('gs://'+bucket+'/control/active.json').bytes
  assert.equal(h.calls.provider,4)
  const prepare=await executeOwnerStage(result.input)
  assert.equal(prepare.value.facts.preActivationAbortBasis.serviceUid,h.service.uid)
  assert.deepEqual(result.values.authorization.preActivationAbortBasis,result.values.readiness.preActivationAbortBasis)
  assert.deepEqual(h.objects.get('gs://'+bucket+'/control/active.json').bytes,priorControl)
  assert.equal((await executeOwnerStage(result.input)).ref.sha256,prepare.ref.sha256)
  assert.equal(h.calls.provider,4,'prepare must use only GCS/Run and not ask verifier for Build/Registry')
  h.service.uid='e65f379b-a342-4eb3-ba22-109aa5f368c5'
  await assert.rejects(executeOwnerStage(result.input),/PREPARE_BASELINE_MISMATCH/)
})

function ordinaryPreCandidateAbortFixture(failureSignal = { code: 'CANDIDATE_BASELINE_INVALID', family: 'CANDIDATE' }) {
  const h = ordinaryAbortFixture()
  h.profile.migrations = { jobName: 'ai-pdm-prod-migration-runner' }
  const { failed, objects, controlCore, ownerRun } = h
  objects.delete(failed.paths.candidate)
  objects.delete(failed.paths.entrypoint)
  h.revisions.delete(failed.revision)
  controlCore.candidateRevision = null
  h.control()
  ownerRun.createdAt = '2026-09-30T00:00:00Z'
  ownerRun.updatedAt = '2026-09-30T00:05:00Z'
  const facts = {
    ...objects.get(failed.paths.terminal).value.facts,
    failureSignal,
    entrypointRecovery: { changed: false, result: 'NOT_REQUIRED' },
  }
  const rollback = failed.seal('rollback', {
    ...facts, recoveryOrder: ['TRAFFIC_ROLLBACK', 'TAG_CLEANUP', 'ENTRYPOINT_BASELINE_RESTORE'],
  }, failed.migrationAdmission.ref)
  failed.seal('terminal', facts, rollback.ref)
  const missingRevision = `${h.profile.target.serviceName}-${controlCore.inputFingerprint.slice(0, 12)}`
  const getRevision = h.transport.getRevision
  h.transport.getRevision = async (profile, name) => {
    const revision = await getRevision(profile, name)
    if (revision) return revision
    throw Object.assign(new Error('Cloud Run revision not found'), { code: 'MISSING' })
  }
  return { h, missingRevision }
}

test('candidate baseline abort after a verified migration admits a fresh prepare against the released serving revision', async () => {
  const { h } = ordinaryPreCandidateAbortFixture()
  const previousControl = h.control().ref.sha256
  const next = await ordinaryNextRelease(h)
  const prepare = await executeOwnerStage(next.input)
  const basis = prepare.value.facts.preActivationAbortBasis
  assert.equal(basis.schemaVersion, 'ai-pdm.principal-pre-candidate-abort-basis.v1')
  assert.equal(basis.previousRevision, previousRevision)
  assert.deepEqual(basis.stageRefs.migrationAdmission, h.failed.migrationAdmission.ref)
  assert.equal(basis.stageRefs.candidate, undefined)
  assert.equal(h.objects.get('gs://'+bucket+'/control/active.json').ref.sha256, previousControl)
})

test('candidate baseline abort refuses stage receipts, a partially created revision, and uncertain provider readback', async () => {
  for (const alter of [
    ({ h }) => h.objects.set(h.failed.paths.candidate, h.failed.candidate),
    ({ h, missingRevision }) => h.revisions.set(missingRevision, {}),
    ({ h, missingRevision }) => {
      const getRevision = h.transport.getRevision
      h.transport.getRevision = (profile, name) => {
        if (name === missingRevision) throw Object.assign(new Error('DENIED'), { code: 'DENIED' })
        return getRevision(profile, name)
      }
    },
    ({ h }) => { h.ownerRun.updatedAt = '2026-09-30T00:01:00Z' },
  ]) {
    const fixture = ordinaryPreCandidateAbortFixture()
    const { h } = fixture
    alter(fixture)
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /DEV121_PREACTIVATION_CONTINUATION_INVALID|DENIED/)
    assert.equal(h.calls.puts, 0)
  }
})

test('applied-continuation refresh facade carries the exact owner run through real routine-authority validation',async()=>{
  const h=ordinaryAbortFixture(), originalReadOwnerRun=h.transport.readOwnerRun
  let ownerRunReads=0
  const verifier={...h.transport,readOwnerRun:async(profile,ownerRunRef)=>{
    ownerRunReads+=1
    assert.equal(ownerRunRef,h.controlCore.ownerRunRef)
    return originalReadOwnerRun(profile,ownerRunRef)
  }}
  h.transport=createAppliedContinuationRefreshTransport({verifier,builder:h.transport,deployer:h.transport})
  const result=await ordinaryNextRelease(h)
  assert.equal(ownerRunReads,1)
  assert.equal(result.authority.value.preActivationAbortBasis.schemaVersion,'ai-pdm.principal-ordinary-abort-basis.v1')
  assert.deepEqual(result.authority.value.preActivationAbortBasis.failedIntentRef,h.failed.intentRow.ref)
  assert.deepEqual(result.values.authorization.preActivationAbortBasis,result.values.readiness.preActivationAbortBasis)
})

test('applied continuation retry follows the active control after a later pre-execution abort without replaying older history',async()=>{
  const h=await reconciledMigrationAbortFixture({principalOnly:true})
  const applied=addAppliedMigrationExecution(h)
  const continuation={...h.continuation,appliedMigrationContinuation:applied.binding}
  const second=await ordinaryNextRelease(h,h.continuation,{releaseId:'DEV122-RD-SECOND-ATTEMPT',source:'d'.repeat(40),authorityContinuation:continuation})
  second.capsule=h.put(second.capsule.ref.uri,{...second.capsule.value,appliedMigrationContinuation:applied.binding})
  second.input.capsuleSha256=second.capsule.ref.sha256
  const paths=releasePaths(h.profile,second.capsule.value,second.capsule.ref.sha256)
  const rollbackFacts={result:'PRE_ACTIVATION_ABORTED',previousRevision:second.capsule.value.principalOnlyRecovery.revision,
    recoveryOrder:['TRAFFIC_ROLLBACK','TAG_CLEANUP','ENTRYPOINT_BASELINE_RESTORE'],entrypointRecovery:{changed:false,result:'NOT_REQUIRED'},
    databaseDisposition:'NOT_APPLIED',failureSignal:'REPAIR_DATA_CUTOVER_BASIS_INVALID'}
  const rollback=h.put(paths.rollback,stageReceipt({profile:h.profile,intent:second.capsule.value,stage:'rollback',previousReceiptRef:null,facts:rollbackFacts,observedAt:'2026-10-03T12:00:00Z'}))
  const {recoveryOrder,...terminalFacts}=rollbackFacts
  h.put(paths.terminal,stageReceipt({profile:h.profile,intent:second.capsule.value,stage:'terminal',previousReceiptRef:rollback.ref,facts:terminalFacts,observedAt:'2026-10-03T12:00:00Z'}))
  const controlUri=`gs://${bucket}/control/active.json`
  const controlCore={schemaVersion:'jenfu.dev012.owner-control-head.v1',inputFingerprint:sha256(canonicalize({ownerApplicationId:'ai-pdm',releaseId:second.capsule.value.releaseId,
    sourceRevision:second.capsule.value.sourceRevision,releaseIntentSha256:second.capsule.ref.sha256})),ownerApplicationId:'ai-pdm',service:'ai-pdm-prod',controlBucket:bucket,
    releaseId:second.capsule.value.releaseId,sourceRevision:second.capsule.value.sourceRevision,sourceLockSha256:second.capsule.value.sourceLockRef.sha256,candidateRevision:null,
    previousRevision:second.capsule.value.principalOnlyRecovery.revision,ownerRunRef:`https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/${second.input.environment.GITHUB_RUN_ID}`,
    leaseExpiresAt:'2026-10-03T11:59:00Z',deadlineAt:second.capsule.value.deadlineAt,state:'FINALIZED',result:'PRE_ACTIVATION_ABORTED'}
  h.put(controlUri,{...controlCore,controlSha256:sha256(canonicalize(controlCore))})
  h.ownerRun.id=second.input.environment.GITHUB_RUN_ID
  h.ownerRun.headSha=second.capsule.value.sourceRevision

  const third=await ordinaryNextRelease(h,h.continuation,{releaseId:'DEV122-RD-THIRD-ATTEMPT',source:'e'.repeat(40),authorityContinuation:continuation})
  third.capsule=h.put(third.capsule.ref.uri,{...third.capsule.value,appliedMigrationContinuation:applied.binding})
  third.input.capsuleSha256=third.capsule.ref.sha256
  assert.deepEqual(third.authority.baselineIntentRef,second.capsule.ref)
  assert.deepEqual(third.capsule.value.baselineIntentRef,second.capsule.ref)
  assert.equal(third.authority.value.preActivationAbortBasis.schemaVersion,'aipdm.applied-migration-abort-basis.v1')
  assert.equal(third.authority.value.preActivationAbortBasis.failureSignal,'REPAIR_DATA_CUTOVER_BASIS_INVALID')
  assert.deepEqual(third.values.authorization.preActivationAbortBasis,third.values.readiness.preActivationAbortBasis)
  const retryInput={profile:h.profile,transport:h.transport,baselineIntentRef:second.capsule.ref,verifyProvider:true,...continuation}
  await assert.rejects(readPreActivationAbortContinuation({...retryInput,appliedMigrationContinuation:{...applied.binding,migrateRef:{...applied.binding.migrateRef,sha256:'0'.repeat(64)}}}),/DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  const traffic=structuredClone(h.service.traffic)
  h.service.traffic=[{revision:'ai-pdm-prod-unexpected',percent:100}]
  await assert.rejects(readPreActivationAbortContinuation(retryInput),/DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  h.service.traffic=traffic
  h.put(paths.prepare,{unexpected:true})
  await assert.rejects(readPreActivationAbortContinuation(retryInput),/DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  h.objects.delete(paths.prepare)
  h.ownerRun.headSha='f'.repeat(40)
  await assert.rejects(readPreActivationAbortContinuation(retryInput),/DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  h.ownerRun.headSha=second.capsule.value.sourceRevision
  assert.equal(h.calls.puts > 0,true)
})

test('applied continuation admits one prepared artifact-policy abort without promoting its provider build', async () => {
  const f = await preparedArtifactPolicyAbortFixture(), writes = f.h.calls.puts
  const result = await readPreActivationAbortContinuation(f.retryInput)
  assert.equal(result.kind, 'APPLIED_MIGRATION_ABORT')
  assert.equal(result.authorityBasis.failureSignal.code, 'ARTIFACT_POLICY_FAILED')
  assert.equal(result.authorityBasis.preparedBuild.evidenceScope, 'QUIESCENT_UNSEALED_PROVIDER_BUILD_NOT_REUSED')
  assert.equal(result.authorityBasis.preparedBuild.releaseAuthority, false)
  assert.equal(result.authorityBasis.preparedBuild.artifactPolicyPassed, false)
  assert.equal(result.authorityBasis.preparedBuild.migrationVerified, false)
  assert.equal(result.authorityBasis.preparedBuild.buildId, f.build.id)
  assert.equal(result.authorityBasis.preparedBuild.sourceObject.sha256, f.sourceSha256)
  assert.equal(result.authorityBasis.absentStages.includes('prepare'), false)
  assert.equal(result.authorityBasis.absentStages.includes('build'), true)
  assert.deepEqual(result.authorityBasis.stageRefs.prepare, f.prepare.ref)
  assert.equal(f.h.calls.puts, writes, 'continuation readback must stay read-only')

  const next = await ordinaryNextRelease(f.h, f.h.continuation, {
    releaseId: 'DEV122-RD-AFTER-POLICY-ABORT', source: 'e'.repeat(40), authorityContinuation: f.continuation,
  })
  assert.deepEqual(next.authority.baselineIntentRef, f.failed.capsule.ref)
  assert.deepEqual(next.authority.value.preActivationAbortBasis, result.authorityBasis)
  assert.equal(next.authority.value.preActivationAbortBasis.preparedBuild.releaseAuthority, false)
})

test('prepared artifact-policy abort rejects missing authority, bad joins, unstable provider state and any mutation evidence', async () => {
  const cases = [
    async f => f.h.objects.delete(f.paths.prepare),
    async f => f.putPrepare({ ...f.prepareFacts, prerequisiteRefs: { ...f.prepareFacts.prerequisiteRefs, sourceLock: f.h.failed.lock.ref } }),
    async f => { f.build.status = 'WORKING' },
    async f => { f.build.steps[0].args[6] = `SOURCE_REVISION=${'f'.repeat(40)}` },
    async f => { f.build.steps[0].entrypoint = 'bash' },
    async f => { f.build.steps[0].env = ['UNEXPECTED=1'] },
    async f => { f.build.steps[0].secretEnv = ['TOKEN'] },
    async f => { f.build.steps[0].volumes = [{ name: 'unexpected', path: '/workspace/extra' }] },
    async f => { f.build.steps[0].script = 'echo unexpected' },
    async f => { f.build.steps[0].allowFailure = true },
    async f => { f.build.steps[0].waitFor = ['-'] },
    async f => { f.build.availableSecrets = { secretManager: [{ versionName: 'projects/p/secrets/s/versions/1', env: 'TOKEN' }] } },
    async f => { f.build.secrets = [{ kmsKeyName: 'projects/p/locations/l/keyRings/r/cryptoKeys/k', secretEnv: { TOKEN: 'AA==' } }] },
    async f => { f.build.artifacts = { images: f.build.images, objects: { location: 'gs://other/output', paths: ['unexpected'] } } },
    async f => { f.build.dependencies = [{ gitSource: { repository: { url: 'https://example.invalid/repo.git' }, revision: 'main', destPath: 'dependency' } }] },
    async f => { f.build.dependencies = [{ genericArtifact: { uri: 'gs://other/dependency.tgz', destPath: 'dependency' } }] },
    async f => { f.build.gitConfig = { http: { proxySecretVersionName: 'projects/p/secrets/s/versions/1' } } },
    async f => { f.build.source.sourceFetcher = 'unexpected' },
    async f => { f.build.source.storageSource.generation = '20' },
    async f => { f.build.sourceProvenance.fileHashes[`${f.sourceUri}#${f.sourceGeneration}`].fileHash[0].value = Buffer.alloc(32).toString('base64') },
    async f => { f.build.options.pool = { name: 'projects/jenfu-platform-prod/locations/asia-east1/workerPools/unapproved' } },
    async f => { f.build.options.workerRelease = 'preview' },
    async f => {
      const duplicate = structuredClone(f.build)
      duplicate.id = '210fa1d3-b991-41b6-b80b-3f2d86494b4c'
      duplicate.name = duplicate.name.replace(f.build.id, duplicate.id)
      f.buildInventories[0].push(duplicate); f.buildInventories[1].push(duplicate)
    },
    async f => { f.buildInventories[1] = [{ ...structuredClone(f.build), finishTime: '2026-10-03T12:05:01Z' }] },
    async f => f.h.put(f.paths.provenance, { unexpected: true }),
    async f => f.h.put(f.paths.migrationAdmission, { unexpected: true }),
    async f => f.h.put(migrationSubmissionIntentUri(f.h.profile, f.paths.migrate), { unexpected: true }),
    async f => {
      const execution = structuredClone(f.h.providerExecutions[0])
      execution.name = `${f.h.jobName}/executions/ai-pdm-prod-migration-runner-current-source`
      execution.createTime = '2026-10-03T12:03:00Z'; execution.startTime = '2026-10-03T12:03:01Z'; execution.completionTime = '2026-10-03T12:04:00Z'
      execution.reconciling = false; execution.runningCount = 0
      execution.conditions = [{ type: 'Completed', state: 'CONDITION_FAILED' }]
      execution.template.containers[0].args = ['--source-revision', f.intent.sourceRevision]
      f.h.providerExecutions.push(execution)
    },
    async f => { f.h.providerExecutions[0].runningCount = 1 },
    async f => { f.h.providerExecutions[0].conditions.push({ type: 'Completed', state: 'CONDITION_FAILED' }) },
    async f => { delete f.h.providerExecutions[0].template },
    async f => { delete f.h.providerExecutions[0].template.containers },
    async f => { delete f.h.providerExecutions[0].template.containers[0].args },
    async f => {
      const readBytes = f.h.transport.readBytes.bind(f.h.transport)
      f.h.transport.readBytes = async (uri, options) => {
        if (uri === f.paths.build) throw Object.assign(new Error('DENIED'), { code: 'DENIED' })
        return readBytes(uri, options)
      }
    },
  ]
  for (const mutate of cases) {
    const f = await preparedArtifactPolicyAbortFixture()
    await mutate(f)
    await assert.rejects(readPreActivationAbortContinuation(f.retryInput), /DEV121_PREACTIVATION_CONTINUATION_INVALID|DENIED/u)
  }
})

test('applied continuation retry accepts one current-baseline rollback after activation starts without reopening historical release evidence',async()=>{
  const h=await reconciledMigrationAbortFixture({principalOnly:true})
  const applied=addAppliedMigrationExecution(h)
  const continuation={...h.continuation,appliedMigrationContinuation:applied.binding}
  const failed=await ordinaryNextRelease(h,h.continuation,{releaseId:'DEV122-RD-CANDIDATE-ABORT',source:'d'.repeat(40),authorityContinuation:continuation})
  failed.capsule=h.put(failed.capsule.ref.uri,{...failed.capsule.value,appliedMigrationContinuation:applied.binding})
  failed.input.capsuleSha256=failed.capsule.ref.sha256
  const intent=failed.capsule.value, paths=releasePaths(h.profile,intent,failed.capsule.ref.sha256)
  const artifactDigest=`${h.profile.artifact.uri}@sha256:${'8'.repeat(64)}`
  const discarded='ai-pdm-prod-candidate-aborted'
  const deployment=h.put(paths.deployment,{schemaVersion:h.profile.schemas.deploymentCapsule,ownerApplicationId:'ai-pdm',
    sourceRevision:intent.sourceRevision,artifactDigest,releaseIntentRef:failed.capsule.ref,
    releaseIntentSha256:failed.capsule.ref.sha256,deadlineAt:intent.deadlineAt})
  const migration=h.put(paths.migrationAdmission,stageReceipt({profile:h.profile,intent,stage:'migrate',previousReceiptRef:deployment.ref,facts:{
    disposition:'HISTORICAL_EVIDENCE_REUSED',manifestSha256:intent.migrationManifestSha256,
    migrationReceiptRef:applied.binding.migrateRef,sourceRevision:intent.sourceRevision},observedAt:'2026-10-03T12:00:00Z'}))
  const candidate=h.put(paths.candidate,stageReceipt({profile:h.profile,intent,stage:'candidate',previousReceiptRef:migration.ref,facts:{
    previousRevision:intent.previousRevision,beforeTraffic:[{revision:intent.previousRevision,percent:100}],candidateRevision:discarded,
    artifactDigest,deploymentCapsuleRef:deployment.ref,migrationAdmissionRef:migration.ref,
    migrationReceiptRef:applied.binding.migrateRef},observedAt:'2026-10-03T12:01:00Z'}))
  const entrypoint=h.put(paths.entrypoint,stageReceipt({profile:h.profile,intent,stage:'entrypoint',previousReceiptRef:candidate.ref,
    facts:{changed:false,canonicalOrigin:h.profile.target.canonicalOrigin},observedAt:'2026-10-03T12:02:00Z'}))
  const verify=h.put(paths.verify,stageReceipt({profile:h.profile,intent,stage:'verify',previousReceiptRef:entrypoint.ref,
    facts:{candidateReceiptRef:candidate.ref,entrypointReceiptRef:entrypoint.ref,candidateRevision:discarded,
      artifactDigest,smoke:{status:'PASS'}},observedAt:'2026-10-03T12:02:10Z'}))
  const decision=h.put(paths.decision,stageReceipt({profile:h.profile,intent,stage:'decision',previousReceiptRef:verify.ref,
    facts:{verifyReceiptRef:verify.ref,decision:'GO',remainingHumanAction:0,candidateRevision:discarded,
      artifactDigest},observedAt:'2026-10-03T12:02:20Z'}))
  const rollbackFacts={result:'ROLLED_BACK',previousRevision:intent.previousRevision,
    recoveryOrder:['TRAFFIC_ROLLBACK','TAG_CLEANUP','ENTRYPOINT_BASELINE_RESTORE'],entrypointRecovery:{changed:false,result:'BASELINE_ALREADY_ACTIVE'},
    databaseDisposition:'HISTORICAL_EVIDENCE_REUSED',migrationAdmissionRef:migration.ref,migrationEvidenceRef:applied.binding.migrateRef,
    failureSignal:{code:'PRINCIPAL_SMOKE_PORTAL_LOGIN_FAILED',family:'PRINCIPAL'}}
  const rollback=h.put(paths.rollback,stageReceipt({profile:h.profile,intent,stage:'rollback',previousReceiptRef:entrypoint.ref,
    facts:rollbackFacts,observedAt:'2026-10-03T12:03:00Z'}))
  const {recoveryOrder,...terminalFacts}=rollbackFacts
  h.put(paths.terminal,stageReceipt({profile:h.profile,intent,stage:'terminal',previousReceiptRef:rollback.ref,
    facts:terminalFacts,observedAt:'2026-10-03T12:03:00Z'}))
  h.revisions.set(discarded,{name:`${h.service.name}/revisions/${discarded}`,containers:[{name:h.profile.runtime.containerName,image:artifactDigest}],
    conditions:[{type:'Ready',state:'CONDITION_SUCCEEDED'}]})
  const controlCore={schemaVersion:'jenfu.dev012.owner-control-head.v1',inputFingerprint:sha256(canonicalize({ownerApplicationId:'ai-pdm',releaseId:intent.releaseId,
    sourceRevision:intent.sourceRevision,releaseIntentSha256:failed.capsule.ref.sha256})),ownerApplicationId:'ai-pdm',service:'ai-pdm-prod',controlBucket:bucket,
    releaseId:intent.releaseId,sourceRevision:intent.sourceRevision,sourceLockSha256:intent.sourceLockRef.sha256,candidateRevision:discarded,
    previousRevision:intent.previousRevision,ownerRunRef:`https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/${failed.input.environment.GITHUB_RUN_ID}`,
    leaseExpiresAt:'2026-10-03T11:59:00Z',deadlineAt:intent.deadlineAt,state:'FINALIZED',result:'ROLLED_BACK'}
  h.put(`gs://${bucket}/control/active.json`,{...controlCore,controlSha256:sha256(canonicalize(controlCore))})
  h.ownerRun.id=failed.input.environment.GITHUB_RUN_ID
  h.ownerRun.headSha=intent.sourceRevision
  const retryInput={profile:h.profile,transport:h.transport,baselineIntentRef:failed.capsule.ref,verifyProvider:true,...continuation}
  const readsOnlyPuts=h.calls.puts
  const result=await readPreActivationAbortContinuation(retryInput)
  assert.equal(result.kind,'APPLIED_MIGRATION_ABORT')
  assert.equal(result.authorityBasis.schemaVersion,'aipdm.applied-migration-abort-basis.v1')
  assert.equal(result.authorityBasis.databaseDisposition,'HISTORICAL_EVIDENCE_REUSED')
  assert.equal(result.authorityBasis.discardedCandidateRevision,discarded)
  assert.deepEqual(result.authorityBasis.migrationAdmissionRef,migration.ref)
  assert.deepEqual(result.authorityBasis.failureSignal,rollbackFacts.failureSignal)
  assert.equal(h.calls.puts,readsOnlyPuts)

  const controlUri=`gs://${bucket}/control/active.json`
  const savedControl=structuredClone(h.objects.get(controlUri).value)
  const savedRollback=structuredClone(h.objects.get(paths.rollback).value)
  const savedTerminal=structuredClone(h.objects.get(paths.terminal).value)
  const rewritePreviousRevision=(uri,value,revision)=>{
    const {receiptSha256:_receiptSha256,...core}=structuredClone(value)
    core.facts.previousRevision=revision
    h.put(uri,{...core,receiptSha256:sha256(canonicalize(core))})
  }
  rewritePreviousRevision(paths.rollback,savedRollback,intent.principalOnlyRecovery.revision)
  rewritePreviousRevision(paths.terminal,savedTerminal,intent.principalOnlyRecovery.revision)
  const {controlSha256:_controlSha256,...legacyControl}=savedControl
  legacyControl.previousRevision=intent.principalOnlyRecovery.revision
  h.put(controlUri,{...legacyControl,controlSha256:sha256(canonicalize(legacyControl))})
  await assert.rejects(readPreActivationAbortContinuation(retryInput),/DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  h.put(paths.rollback,savedRollback);h.put(paths.terminal,savedTerminal);h.put(controlUri,savedControl)

  const retry=await ordinaryNextRelease(h,h.continuation,{releaseId:'DEV122-RD-POST-ROLLBACK-RETRY',source:'e'.repeat(40),authorityContinuation:continuation})
  retry.capsule=h.put(retry.capsule.ref.uri,{...retry.capsule.value,appliedMigrationContinuation:applied.binding})
  retry.input.capsuleSha256=retry.capsule.ref.sha256
  assert.deepEqual(retry.authority.baselineIntentRef,failed.capsule.ref)
  assert.equal(retry.authority.value.preActivationAbortBasis.previousRevision,intent.previousRevision)
  assert.equal(requiresPrincipalOnlyForwardRepair(retry.capsule.value,result),false)
  assert.equal(requiresPrincipalOnlyForwardRepair(retry.capsule.value,{kind:'PRINCIPAL_FENCED_ABORT_RECONCILED'}),true)

  const terminal=h.objects.get(paths.terminal), {receiptSha256:_seal,...tampered}=structuredClone(terminal.value)
  tampered.facts.migrationEvidenceRef={...applied.binding.migrateRef,sha256:'0'.repeat(64)}
  h.put(paths.terminal,{...tampered,receiptSha256:sha256(canonicalize(tampered))})
  const negativeReadsOnlyPuts=h.calls.puts
  await assert.rejects(readPreActivationAbortContinuation(retryInput),/DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  assert.equal(h.calls.puts,negativeReadsOnlyPuts)
})

test('ordinary abort rejects non-Principal or incomplete native chain and current control/run/traffic/entry drift',async()=>{
  const mutations=[
    h=>h.objects.delete(h.anchor.paths.decision), h=>h.objects.delete(h.failed.paths.deployment),
    h=>h.objects.delete(h.failed.paths.migrate), h=>h.objects.delete(h.failed.paths.migrationAdmission),
    h=>h.put(h.failed.paths.activate,{result:'ACTIVATED'}),
    h=>{h.ownerRun.status='in_progress'},h=>{h.ownerRun.headSha='f'.repeat(40)},
    h=>{h.controlCore.leaseExpiresAt='2999-01-01T00:00:00Z';h.control()},h=>{h.controlCore.inputFingerprint='f'.repeat(64);h.control()},
    h=>{h.service.trafficStatuses.push({revision:candidateRevision,percent:0,tag:'candidate'})},h=>{h.service.traffic=[{revision:candidateRevision,percent:100}]},
    h=>{h.service.scaling={scalingMode:'MANUAL',manualInstanceCount:0}},h=>{h.service.scaling.maxInstanceCount=2},
    h=>{h.service.ingress='INGRESS_TRAFFIC_INTERNAL_ONLY'},h=>{h.service.urls=['https://wrong.run.app']},h=>{h.service.reconciling=true},
    h=>{h.revisions.get(previousRevision).containers[0].image=h.failed.image},
    h=>{h.revisions.get(previousRevision).containers[0].env.find(e=>e.name==='PDM_JENFU_ENTITLEMENT_MODE').value='shadow'},
    h=>{h.revisions.get(previousRevision).containers[0].env.push({name:'PDM_JENFU_SSO_HANDOFF_MODE',value:'off'})},
    h=>{const row=h.objects.get(h.anchor.paths.verify);h.put(h.anchor.paths.verify,{...row.value,facts:{...row.value.facts,smoke:{...row.value.facts.smoke,schemaVersion:'legacy.smoke'}}})},
    h=>{const row=h.objects.get(h.anchor.paths.migrate);const {receiptSha256,...core}=row.value;core.ledgerCount=19;core.replayed=19;h.put(h.anchor.paths.migrate,{...core,receiptSha256:sha256(canonicalize(core))})},
  ]
  for(const mutate of mutations){const h=ordinaryAbortFixture();mutate(h);await assert.rejects(readPreActivationAbortContinuation(h.helperInput),/CONTINUATION|OWNER_RELEASE_PROOF|MISSING|HASH|MIGRATION_GCS_METADATA_FAILED:404/)}
})

test('ordinary continuation refuses missing/unequal frozen basis, including cached receipt and live environment drift',async()=>{
  for(const scenario of ['authorization','readiness','cached','environment']){
    const h=ordinaryAbortFixture(), next=await ordinaryNextRelease(h)
    const prepare=await executeOwnerStage(next.input)
    if(scenario==='environment')h.revisions.get(previousRevision).containers[0].env.push({name:'UNREVIEWED_RUNTIME_FIELD',value:'changed'})
    else if(scenario==='cached'){const {receiptSha256,...core}=prepare.value;delete core.facts.preActivationAbortBasis;h.put(prepare.ref.uri,{...core,receiptSha256:sha256(canonicalize(core))})}
    else {const key=scenario==='authorization'?'authorizationPolicyRef':'readinessReceiptRef';const ref=next.capsule.value[key],row=h.objects.get(ref.uri);const value={...row.value};if(scenario==='authorization')delete value.preActivationAbortBasis;else value.preActivationAbortBasis={...value.preActivationAbortBasis,serviceUid:'f'.repeat(36)};const updated=h.put(ref.uri,value);const intent={...next.capsule.value,[key]:updated.ref};const capsule=h.put(next.capsule.ref.uri,intent);next.input.capsuleSha256=capsule.ref.sha256}
    await assert.rejects(executeOwnerStage(next.input),/PREPARE_BASELINE_MISMATCH/)
  }
})


test('a subsequent ordinary abort remains fail closed instead of treating an aborted predecessor as RELEASED',async()=>{
  const h=ordinaryAbortFixture()
  const second=h.release({ source:'d'.repeat(40),releaseId:'DEV121-SECOND-ABORT',revision:'ai-pdm-prod-333333333333',previous:previousRevision,imageDigit:'d',anchorRef:h.failed.intentRow.ref })
  Object.assign(h.controlCore,{releaseId:second.intent.releaseId,sourceRevision:second.intent.sourceRevision,
    sourceLockSha256:second.intent.sourceLockRef.sha256,candidateRevision:second.revision,
    inputFingerprint:sha256(canonicalize({ownerApplicationId:'ai-pdm',releaseId:second.intent.releaseId,sourceRevision:second.intent.sourceRevision,releaseIntentSha256:second.intentRow.ref.sha256}))})
  h.control();h.ownerRun.headSha=second.intent.sourceRevision
  await assert.rejects(readPreActivationAbortContinuation({...h.helperInput,baselineIntentRef:second.intentRow.ref}),/MISSING|OWNER_RELEASE_PROOF_TERMINAL_INVALID/)
  assert.equal(h.calls.puts,0)
})


test('an unexpired sealed preactivation-abort capsule rejects every normal stage before provider mutation',async()=>{
  const h=recordedHarness(), {input}=await authorizedRecordedInput(h,'REL-TERMINAL-ABORT-NONREUSE')
  for(const stage of ['prepare','build','migrate','candidate','entrypoint'])await executeOwnerStage({...input,stage})
  await executeOwnerStage({...input,stage:'rollback'})
  const objectCount=h.objects.size, calls=[]
  for(const name of ['createBuild','runMigrationJob','createCandidate','configureEntrypoint','setTraffic','activatePrincipalOnly','removeCandidateTag','restoreEntrypoint','runAuthenticatedSmoke','runInternalCandidateSmoke','putJson','putBytes']){
    const original=h.transport[name]
    h.transport[name]=async(...args)=>{calls.push(name);return original?.(...args)}
  }
  for(const stage of ['prepare','build','migrate','candidate','entrypoint','verify','decision','activate','canonical','finalize']){
    await assert.rejects(executeOwnerStage({...input,stage}),/RELEASE_ALREADY_PREACTIVATION_ABORTED/)
  }
  assert.deepEqual(calls,[])
  assert.equal(h.objects.size,objectCount)
  assert.equal(h.service().traffic.some(row=>row.tag),false)
  assert.equal(h.transport.effectiveRevision(h.service()),previousRevision)
})


function ordinaryPrebuildAbortFixture() {
  const h = ordinaryAbortFixture()
  for (const stage of ['build', 'provenance', 'deployment', 'migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate', 'canonical', 'finalize']) h.objects.delete(h.failed.paths[stage])
  const facts = { result: 'PRE_ACTIVATION_ABORTED', previousRevision, databaseDisposition: 'NOT_APPLIED',
    entrypointRecovery: { changed: false, result: 'NOT_REQUIRED' }, recoveryOrder: ['TRAFFIC_ROLLBACK', 'TAG_CLEANUP', 'ENTRYPOINT_BASELINE_RESTORE'] }
  const rollback = h.failed.seal('rollback', facts)
  const { recoveryOrder, ...terminalFacts } = facts
  h.failed.seal('terminal', terminalFacts, rollback.ref)
  h.controlCore.candidateRevision = null
  h.control()
  return h
}

test('prebuild abort permits a fresh frozen capsule while keeping the aborted capsule and provider state immutable', async () => {
  const h = ordinaryPrebuildAbortFixture(), originalControl = h.objects.get('gs://' + bucket + '/control/active.json').bytes
  const basis = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(basis.kind, 'PRINCIPAL_ORDINARY_ABORT')
  assert.equal(basis.authorityBasis.schemaVersion, 'ai-pdm.principal-prebuild-abort-basis.v1')
  assert.equal(basis.authorityBasis.databaseDisposition, 'NOT_APPLIED')
  assert.equal(basis.authorityBasis.failedSourceLockRef.sha256, h.failed.lock.ref.sha256)
  assert.equal(h.calls.provider, 3, 'failed tag is empty; only the released anchor has Build/Registry proof')
  assert.equal(h.calls.puts, 0)
  const next = await ordinaryNextRelease(h)
  assert.deepEqual(next.values.authorization.preActivationAbortBasis, next.values.readiness.preActivationAbortBasis)
  const prepare = await executeOwnerStage(next.input)
  assert.deepEqual(prepare.value.facts.preActivationAbortBasis, basis.authorityBasis)
  assert.equal((await executeOwnerStage(next.input)).ref.sha256, prepare.ref.sha256)
  assert.deepEqual(h.objects.get('gs://' + bucket + '/control/active.json').bytes, originalControl)
  assert.equal(h.objects.get(h.failed.paths.terminal).value.facts.result, 'PRE_ACTIVATION_ABORTED')
  assert.deepEqual(h.objects.get(h.failed.intentRow.ref.uri).value, h.failed.intent)
})

test('prebuild abort rejects missing seals, later-stage evidence, unknown reads and failed source/control/provider drift', async () => {
  const mutateSeal = (h, stage, change) => { const row = h.objects.get(h.failed.paths[stage]); const { receiptSha256, ...core } = structuredClone(row.value); change(core); h.put(row.ref.uri, { ...core, receiptSha256: sha256(canonicalize(core)) }) }
  const mutations = [
    ...['build', 'provenance', 'deployment', 'migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate', 'canonical', 'finalize'].map(stage => h => h.put(h.failed.paths[stage], { arbitrary: 'present' })),
    ...['prepare', 'rollback', 'terminal'].map(stage => h => h.objects.delete(h.failed.paths[stage])),
    h => mutateSeal(h, 'prepare', core => { core.previousReceiptRef = h.anchor.lock.ref }),
    h => mutateSeal(h, 'rollback', core => { core.previousReceiptRef = h.anchor.lock.ref }),
    h => mutateSeal(h, 'terminal', core => { core.previousReceiptRef = null }),
    h => mutateSeal(h, 'rollback', core => { core.facts.databaseDisposition = 'FORWARD_APPLIED' }),
    h => mutateSeal(h, 'rollback', core => { core.facts.entrypointRecovery.changed = true }),
    h => mutateSeal(h, 'rollback', core => { core.facts.previousRevision = candidateRevision }),
    h => mutateSeal(h, 'prepare', core => { core.facts.prerequisiteRefs.sourceLock = h.anchor.lock.ref }),
    h => { const row = h.failed.lock; h.put(row.ref.uri, { ...row.value, clean: false }) },
    h => { const row = h.failed.lock; const updated = h.put(row.ref.uri, { ...row.value, sourceSha256: 'f'.repeat(64) });
      h.transport.readJson = async ref => ref.uri === row.ref.uri ? updated : h.objects.get(ref.uri) },
    h => { h.ownerRun.conclusion = 'cancelled' }, h => { h.ownerRun.headSha = 'f'.repeat(40) },
    h => { h.controlCore.candidateRevision = candidateRevision; h.control() },
    h => { h.controlCore.leaseExpiresAt = '2999-01-01T00:00:00Z'; h.control() },
    h => { h.controlCore.inputFingerprint = 'f'.repeat(64); h.control() },
    h => { h.service.trafficStatuses.push({ revision: candidateRevision, tag: 'unknown', percent: 0 }) },
    h => { h.service.scaling.maxInstanceCount = 2 }, h => { h.service.uid = 'invalid' },
    h => { h.service.invokerIamDisabled = false }, h => { h.service.reconciling = true },
    h => { h.revisions.get(previousRevision).containers[0].image = h.failed.image },
    h => { h.revisions.get(previousRevision).containers[0].env.find(row => row.name === 'PDM_JENFU_ENTITLEMENT_MODE').value = 'shadow' },
    h => h.objects.delete(h.anchor.paths.decision),
    h => { const original = h.transport.readBytes; h.transport.readBytes = async (uri, options) => {
      if (uri === h.failed.paths.build) throw Object.assign(new Error('UNKNOWN_READ'), { code: 'OUTCOME_UNKNOWN' }); return original.call(h.transport, uri, options) } },
  ]
  for (const mutate of mutations) { const h = ordinaryPrebuildAbortFixture(); mutate(h); await assert.rejects(readPreActivationAbortContinuation(h.helperInput)); assert.equal(h.calls.puts, 0) }
})

test('prebuild continuation rechecks the frozen authority basis and cached prepare against live provider state', async () => {
  for (const scenario of ['authorization', 'readiness', 'cached', 'environment']) {
    const h = ordinaryPrebuildAbortFixture(), next = await ordinaryNextRelease(h), prepare = await executeOwnerStage(next.input)
    if (scenario === 'environment') h.revisions.get(previousRevision).containers[0].env.push({ name: 'UNREVIEWED_RUNTIME_FIELD', value: 'changed' })
    else if (scenario === 'cached') { const { receiptSha256, ...core } = structuredClone(prepare.value); delete core.facts.preActivationAbortBasis; h.put(prepare.ref.uri, { ...core, receiptSha256: sha256(canonicalize(core)) }) }
    else { const key = scenario === 'authorization' ? 'authorizationPolicyRef' : 'readinessReceiptRef'; const ref = next.capsule.value[key], value = structuredClone(h.objects.get(ref.uri).value);
      if (scenario === 'authorization') delete value.preActivationAbortBasis; else value.preActivationAbortBasis.serviceUid = 'unknown';
      const updated = h.put(ref.uri, value), capsule = h.put(next.capsule.ref.uri, { ...next.capsule.value, [key]: updated.ref }); next.input.capsuleSha256 = capsule.ref.sha256 }
    await assert.rejects(executeOwnerStage(next.input), /PREPARE_BASELINE_MISMATCH/)
  }
})


test('prebuild authority requires a successful exact failed-tag Build list with no unknown or existing build', async () => {
  for (const response of [{ builds: [{ id: 'unknown-build' }] }, { nextPageToken: 'more' }, { builds: {} }, { builds: null }, { nextPageToken: null }, { nextPageToken: 0 }, { unknown: true }, [], 'not-a-list', true, null]) {
    const h = ordinaryPrebuildAbortFixture(), original = h.transport.request
    h.transport.request = async (url, ...args) => { if (url.includes('/builds?filter=')) {
      if (response === null) throw Object.assign(new Error('UNKNOWN_LIST'), { code: 'OUTCOME_UNKNOWN' }); return response }
      return original.call(h.transport, url, ...args) }
    await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }))
    assert.equal(h.calls.puts, 0)
  }
})

test('prebuild prepare re-queries failed-tag Build absence after the producer and on cached replay', async () => {
  for (const cached of [false, true]) {
    for (const outcome of ['build-present', 'unknown']) {
      const h = ordinaryPrebuildAbortFixture(), next = await ordinaryNextRelease(h)
      if (cached) await executeOwnerStage(next.input)
      const original = h.transport.request, putsBefore = h.calls.puts, objectsBefore = h.objects.size
      let queries = 0
      h.transport.request = async (url, ...args) => {
        if (url.includes('/builds?filter=')) {
          queries++
          assert.equal(new URL(url).searchParams.get('filter'), 'tags=' + h.failed.intent.releaseId.toLowerCase())
          assert.equal(new URL(url).searchParams.get('pageSize'), '1')
          if (outcome === 'unknown') throw Object.assign(new Error('UNKNOWN_LIST'), { code: 'OUTCOME_UNKNOWN' })
          return { builds: [{ id: 'newly-observed-failed-build' }] }
        }
        return original.call(h.transport, url, ...args)
      }
      await assert.rejects(executeOwnerStage(next.input), outcome === 'unknown' ? /UNKNOWN_LIST/ : /DEV121_PREACTIVATION_CONTINUATION_INVALID/)
      assert.equal(queries, 1, 'cold and cached prepare both require fresh exact-tag absence')
      assert.equal(h.calls.puts, putsBefore, 'reject before any new receipt or control write')
      assert.equal(h.objects.size, objectsBefore)
    }
  }
})

async function ordinaryAfterPrebuildAbortFixture(providedHarness = null) {
  const h = providedHarness ?? ordinaryPrebuildAbortFixture()
  h.profile.migrations = { jobName: 'ai-pdm-prod-migration-runner', ledger: 'ai_pdm_core.schema_migrations',
    migrationBootstrap: true, principalContractLedgerFloor: 35 }
  const prebuild = h.failed, prebuildRun = structuredClone(h.ownerRun)
  prebuildRun.createdAt = '2026-09-30T00:00:00Z'; prebuildRun.updatedAt = providedHarness ? h.ownerRun.updatedAt : '2026-09-30T00:01:00Z'
  const basis = (await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })).authorityBasis
  const failed = h.release({ source: 'f'.repeat(40), releaseId: 'DEV121-ORDINARY-AFTER-PREBUILD',
    revision: 'ai-pdm-prod-555555555555', previous: previousRevision, imageDigit: 'f',
    anchorRef: prebuild.intentRow.ref, preActivationAbortBasis: basis })
  const currentRun = { ...prebuildRun, id: '43', headSha: failed.intent.sourceRevision,
    createdAt: '2026-09-30T00:00:00Z', updatedAt: '2026-09-30T00:05:00Z' }
  Object.assign(h.controlCore, { releaseId: failed.intent.releaseId, sourceRevision: failed.intent.sourceRevision,
    sourceLockSha256: failed.lock.ref.sha256, candidateRevision: failed.revision,
    ownerRunRef: 'https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/43',
    inputFingerprint: sha256(canonicalize({ ownerApplicationId: 'ai-pdm', releaseId: failed.intent.releaseId,
      sourceRevision: failed.intent.sourceRevision, releaseIntentSha256: failed.intentRow.ref.sha256 })) })
  h.control()
  h.transport.readOwnerRun = async (_profile, ref) => ref.endsWith('/42') ? prebuildRun : currentRun
  const deployment = h.objects.get(failed.paths.deployment).value
  const execution = { name: `projects/jenfu-platform-prod/locations/asia-east1/jobs/ai-pdm-prod-migration-runner/executions/${failed.migration.value.executionName}`,
    createTime: '2026-09-30T00:01:00Z', completionTime: '2026-09-30T00:04:00Z', succeededCount: 1,
    conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }],
    template: { containers: [{ name: 'migration', image: migrationRunnerDigest,
      args: ['--bundle-ref', deployment.migrationBundleRef.uri, '--bundle-sha256', deployment.migrationBundleRef.sha256,
        '--source-revision', failed.intent.sourceRevision, '--output-ref', failed.paths.migrate] }] } }
  const request = h.transport.request
  h.transport.request = (url, ...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')
    ? { executions: [execution] } : request(url, ...args)
  h.failed = failed; h.helperInput.baselineIntentRef = failed.intentRow.ref
  return { ...h, prebuild, basis, currentRun, execution }
}

test('ordinary forward abort may inherit one sealed zero-build predecessor before the released anchor', async () => {
  const h = await ordinaryAfterPrebuildAbortFixture()
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_ORDINARY_ABORT')
  assert.equal(continuation.authorityBasis.schemaVersion, 'ai-pdm.principal-ordinary-abort-basis.v1')
  assert.deepEqual(continuation.authorityBasis.releasedIntentRef, h.anchor.intentRow.ref)
  assert.deepEqual(continuation.authorityBasis.releasedProof, h.basis.releasedProof)
  assert.equal(continuation.currentActiveRevision, previousRevision)
  assert.equal(h.calls.puts, 0)
})


async function unpublishedAbortFixture(inherited = false) {
  const h = ordinaryPrebuildAbortFixture()
  const prior = h.failed, priorRun = structuredClone(h.ownerRun)
  if (inherited) {
    const basis = (await readPreActivationAbortContinuation(h.helperInput)).authorityBasis
    h.failed = h.release({ source: 'e'.repeat(40), releaseId: 'DEV122-PARTIAL-BUILD-ABORT', revision: candidateRevision,
      previous: previousRevision, imageDigit: 'e', anchorRef: prior.intentRow.ref, preActivationAbortBasis: basis })
  }
  const f = h.failed
  h.objects.set(f.paths.provenance, f.provenance)
  for (const stage of ['build', 'deployment', 'migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate', 'canonical', 'finalize']) h.objects.delete(f.paths[stage])
  const facts = { result: 'PRE_ACTIVATION_ABORTED', previousRevision, databaseDisposition: 'NOT_APPLIED',
    entrypointRecovery: { changed: false, result: 'NOT_REQUIRED' }, recoveryOrder: ['TRAFFIC_ROLLBACK', 'TAG_CLEANUP', 'ENTRYPOINT_BASELINE_RESTORE'] }
  const rollback = f.seal('rollback', facts), { recoveryOrder, ...terminalFacts } = facts; f.seal('terminal', terminalFacts, rollback.ref)
  const build = structuredClone(f.cloudBuild)
  Object.assign(build, { finishTime: '2026-10-01T00:03:00Z', tags: [f.intent.releaseId.toLowerCase()], source: { storageSource: build.sourceProvenance.resolvedStorageSource } })
  h.put(f.paths.provenance, { ...f.provenance.value, cloudBuild: build })
  h.put(f.paths.sbom, { schemaVersion: 'jenfu.dev012.sbom-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision: f.intent.sourceRevision,
    artifactDigest: f.image, resourceUrl: `https://${f.image}`, status: 'PASS' })
  h.put(f.paths.scan, { schemaVersion: 'jenfu.dev012.scan-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision: f.intent.sourceRevision,
    artifactDigest: f.image, blockingVulnerabilityCount: 0, maximumAllowedSeverity: 'MEDIUM', status: 'PASS' })
  Object.assign(h.controlCore, { releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, sourceLockSha256: f.lock.ref.sha256,
    ownerRunRef: 'https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/43', candidateRevision: null,
    inputFingerprint: sha256(canonicalize({ ownerApplicationId: 'ai-pdm', releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, releaseIntentSha256: f.intentRow.ref.sha256 })) })
  h.control()
  Object.assign(h.ownerRun, { id: '43', headSha: f.intent.sourceRevision, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:05:00Z' })
  h.profile.migrations = { jobName: 'ai-pdm-prod-migration-runner', ledger: 'ai_pdm_core.schema_migrations',
    migrationBootstrap: true, principalContractLedgerFloor: 35 }
  const request = h.transport.request
  h.transport.request = async (url, ...args) => {
    if (url.includes('/builds?filter=') && new URL(url).searchParams.get('filter') === `tags=${f.intent.releaseId.toLowerCase()}`) return { builds: [build] }
    if (url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')) return {}
    return request.call(h.transport, url, ...args)
  }
  h.transport.readOwnerRun = async (_profile, url) => url.endsWith('/42') && inherited ? priorRun : h.ownerRun
  h.helperInput.baselineIntentRef = f.intentRow.ref
  return { ...h, partialBuild: build, prior }
}

async function sealedPostbuildAbortFixture({ fixture = null, source = '9'.repeat(40), releaseId = 'DEV122-SEALED-POSTBUILD-ABORT', runId = '44', principalOnly = false } = {}) {
  const h = fixture ?? await unpublishedAbortFixture(false)
  const priorOwnerRun = structuredClone(h.ownerRun)
  const prior = h.failed, inheritedBasis = (await readPreActivationAbortContinuation(h.helperInput)).authorityBasis
  const principalOnlyBinding = principalOnly ? {
    principalOnlyFenceRef: h.put(`gs://${bucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE/${source}/fence-214.json`, {
      schemaVersion: 'ai-pdm.principal-only-migration-fence.v1', sourceRevision: source, projectId: 'jenfu-platform-prod',
      region: 'asia-east1', service: 'ai-pdm-prod', serviceUid: h.service.uid, oldRevision: previousRevision,
      beforeGeneration: '1', quiescentGeneration: '2', serviceUpdateTime: '2026-10-03T11:58:00Z',
      requestTimeoutSeconds: 60, status: 'QUIESCED',
    }).ref,
    principalOnlyRecovery: (() => {
      const imageDigest = `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-recovery@sha256:${'e'.repeat(64)}`
      const revision = 'ai-pdm-prod-recovery-999999999999'
      const proof = h.put(`gs://${bucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-RECOVERY/${source}.json`, {
        schemaVersion: 'ai-pdm.principal-only-recovery.v1', sourceRevision: source,
        projectId: 'jenfu-platform-prod', region: 'asia-east1', service: 'ai-pdm-prod', serviceUid: h.service.uid,
        oldRevision: previousRevision, recoveryRevision: revision, imageDigest, status: 'PASS',
      })
      return { revision, imageDigest, serviceUid: h.service.uid, receiptRef: proof.ref }
    })(),
  } : {}
  const f = h.release({ source, releaseId, revision: candidateRevision,
    previous: previousRevision, imageDigit: source[0], anchorRef: prior.intentRow.ref, preActivationAbortBasis: inheritedBasis, ...principalOnlyBinding })
  h.failed = f
  for (const stage of ['migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate', 'canonical', 'finalize']) h.objects.delete(f.paths[stage])
  const build = structuredClone(f.cloudBuild)
  Object.assign(build, { finishTime: '2026-10-02T00:03:00Z', tags: [f.intent.releaseId.toLowerCase()],
    source: { storageSource: build.sourceProvenance.resolvedStorageSource } })
  const provenance = h.put(f.paths.provenance, { ...f.provenance.value, cloudBuild: build })
  const sbom = h.put(f.paths.sbom, { schemaVersion: 'jenfu.dev012.sbom-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision: f.intent.sourceRevision,
    artifactDigest: f.image, resourceUrl: `https://${f.image}`, status: 'PASS' })
  const scan = h.put(f.paths.scan, { schemaVersion: 'jenfu.dev012.scan-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision: f.intent.sourceRevision,
    artifactDigest: f.image, blockingVulnerabilityCount: 0, maximumAllowedSeverity: h.profile.build.maximumAllowedSeverity, status: 'PASS' })
  const bundle = h.put(`gs://${bucket}/${h.profile.artifact.migrationBundlePrefix}/${f.intent.sourceRevision}/${f.intent.migrationManifestSha256}.json`, { manifestSha256: f.intent.migrationManifestSha256 })
  const prepareRow = h.objects.get(f.paths.prepare), { receiptSha256: _prepareSeal, ...prepareCore } = structuredClone(prepareRow.value)
  prepareCore.facts = { ...prepareCore.facts, migrationRunnerDigest }
  const sealedPrepare = h.put(f.paths.prepare, { ...prepareCore, receiptSha256: sha256(canonicalize(prepareCore)) })
  const buildRow = h.objects.get(f.paths.build), { receiptSha256: _buildSeal, ...buildCore } = structuredClone(buildRow.value)
  buildCore.previousReceiptRef = sealedPrepare.ref
  buildCore.facts = { ...buildCore.facts, migrationBundleRef: bundle.ref, provenanceReceiptRef: provenance.ref, sbomReceiptRef: sbom.ref, scanReceiptRef: scan.ref }
  const sealedBuild = h.put(f.paths.build, { ...buildCore, receiptSha256: sha256(canonicalize(buildCore)) })
  const deployment = h.put(f.paths.deployment, { ...h.objects.get(f.paths.deployment).value, releaseIntentSha256: f.intentRow.ref.sha256,
    sourceObject: provenance.value.sourceObject, migrationBundleRef: bundle.ref, migrationRunnerDigest,
    buildReceiptRef: sealedBuild.ref, provenanceReceiptRef: provenance.ref, sbomReceiptRef: sbom.ref, scanReceiptRef: scan.ref })
  const facts = { result: 'PRE_ACTIVATION_ABORTED', previousRevision, databaseDisposition: 'NOT_APPLIED',
    entrypointRecovery: { changed: false, result: 'NOT_REQUIRED' }, recoveryOrder: ['TRAFFIC_ROLLBACK', 'TAG_CLEANUP', 'ENTRYPOINT_BASELINE_RESTORE'] }
  const rollback = f.seal('rollback', facts), { recoveryOrder, ...terminalFacts } = facts; f.seal('terminal', terminalFacts, rollback.ref)
  Object.assign(h.controlCore, { releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, sourceLockSha256: f.lock.ref.sha256,
    ownerRunRef: `https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/${runId}`, candidateRevision: null,
    inputFingerprint: sha256(canonicalize({ ownerApplicationId: 'ai-pdm', releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, releaseIntentSha256: f.intentRow.ref.sha256 })) })
  h.control()
  Object.assign(h.ownerRun, { id: runId, headSha: f.intent.sourceRevision, createdAt: '2026-10-02T00:00:00Z', updatedAt: '2026-10-02T00:05:00Z' })
  h.profile.migrations = { jobName: 'ai-pdm-prod-migration-runner' }
  const job = 'projects/jenfu-platform-prod/locations/asia-east1/jobs/ai-pdm-prod-migration-runner'
  const laterDiagnostic = { name: `${job}/executions/ai-pdm-prod-migration-runner-later`, createTime: '2026-10-03T00:00:00Z', completionTime: '2026-10-03T00:01:00Z',
    reconciling: false, conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }],
    template: { containers: [{ name: 'migration', args: ['--permission-operation-ref', 'gs://example/readback.json', '--source-revision', (source[0] === '8' ? '7' : '8').repeat(40)] }] } }
  const request = h.transport.request
  h.transport.request = async (url, ...args) => {
    if (url.includes('/builds?filter=') && new URL(url).searchParams.get('filter') === `tags=${f.intent.releaseId.toLowerCase()}`) return { builds: [build] }
    if (url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')) return { executions: [laterDiagnostic] }
    return request.call(h.transport, url, ...args)
  }
  h.transport.readOwnerRun = async (_profile, url) => url.endsWith(`/${priorOwnerRun.id}`) ? priorOwnerRun : h.ownerRun
  h.helperInput.baselineIntentRef = f.intentRow.ref
  return { ...h, prior, inheritedBasis, build, sealedBuild, deployment, laterDiagnostic }
}

async function reconciledMigrationAbortFixture({ nativeTiming = 'provider-lag', inheritedPostbuild = false, principalOnly = false,
  currentRunnerRotated = false } = {}) {
  let h = await sealedPostbuildAbortFixture({ principalOnly })
  if (inheritedPostbuild) h = await sealedPostbuildAbortFixture({
    fixture: h,
    source: '8'.repeat(40),
    releaseId: 'DEV122-SEALED-POSTBUILD-ABORT-2',
    runId: '45',
  })
  const f = h.failed
  const serviceAccount = 'aipdm-prod-migrator@jenfu-platform-prod.iam.gserviceaccount.com'
  h.profile.migrations = { jobName: 'ai-pdm-prod-migration-runner', serviceAccount,
    ledger: 'ai_pdm_core.schema_migrations', migrationBootstrap: true, principalContractLedgerFloor: 35 }
  const jobName = `projects/${h.profile.target.projectId}/locations/${h.profile.target.region}/jobs/${h.profile.migrations.jobName}`
  const runnerSourceRevision = f.intent.sourceRevision
  const deployment = h.objects.get(f.paths.deployment)
  const submissionCore = {
    schemaVersion: 'jenfu.dev012.migration-submission-intent.v2', ownerApplicationId: 'ai-pdm', sourceRevision: f.intent.sourceRevision,
    migrationRunnerSourceRevision: runnerSourceRevision, jobName, migrationRunnerDigest: deployment.value.migrationRunnerDigest,
    migrationBundleRef: deployment.value.migrationBundleRef, outputUri: f.paths.migrate,
    args: ['--bundle-ref', deployment.value.migrationBundleRef.uri, '--bundle-sha256', deployment.value.migrationBundleRef.sha256,
      '--source-revision', f.intent.sourceRevision, '--output-ref', f.paths.migrate],
    principalOnlyFenceRef: f.intent.principalOnlyFenceRef ?? null, deadlineAt: f.intent.deadlineAt, status: 'SUBMISSION_INTENT', observedAt: '2026-10-02T00:03:00Z',
  }
  const submission = h.put(migrationSubmissionIntentUri(h.profile, f.paths.migrate), { ...submissionCore, receiptSha256: sha256(canonicalize(submissionCore)) })
  const abortRevision = principalOnly ? 'ai-pdm-prod-recovery-999999999999' : previousRevision
  const abortFacts = { result: 'PRE_ACTIVATION_ABORTED', previousRevision: abortRevision, databaseDisposition: 'UNKNOWN', migrationSubmissionIntentRef: submission.ref,
    entrypointRecovery: { changed: false, result: 'NOT_REQUIRED' }, recoveryOrder: ['TRAFFIC_ROLLBACK', 'TAG_CLEANUP', 'ENTRYPOINT_BASELINE_RESTORE'] }
  const rollback = h.put(f.paths.rollback, stageReceipt({ profile: h.profile, intent: f.intent, stage: 'rollback', previousReceiptRef: null,
    facts: abortFacts, observedAt: '2026-10-02T00:04:30Z' }))
  const { recoveryOrder: _recoveryOrder, ...terminalFacts } = abortFacts
  h.put(f.paths.terminal, stageReceipt({ profile: h.profile, intent: f.intent, stage: 'terminal', previousReceiptRef: rollback.ref,
    facts: terminalFacts, observedAt: '2026-10-02T00:05:00Z' }))

  const baseEnvironment = rdReadbackJobEnvironment(h.profile, runnerSourceRevision)
  const task = (args, environment = baseEnvironment) => ({
    serviceAccount, maxRetries: 0, timeout: '1800s',
    volumes: [{ name: 'cloudsql', cloudSqlInstance: { instances: ['jenfu-platform-prod:asia-east1:jenfu-platform-prod-pg'] } }],
    containers: [{ name: 'migration', image: deployment.value.migrationRunnerDigest, args,
      env: Object.entries(environment).map(([name, value]) => ({ name, value })),
      volumeMounts: [{ name: 'cloudsql', mountPath: '/cloudsql' }] }],
  })
  const failedEnvironment = principalOnly
    ? { ...baseEnvironment, DEV121_MIGRATION_FENCE_REF: f.intent.principalOnlyFenceRef.uri, DEV121_MIGRATION_FENCE_SHA256: f.intent.principalOnlyFenceRef.sha256 }
    : baseEnvironment
  const failedExecution = {
    name: `${jobName}/executions/ai-pdm-prod-migration-runner-failed`, createTime: '2026-10-02T00:03:30Z',
    startTime: '2026-10-02T00:03:31Z', completionTime: '2026-10-02T00:04:00Z', reconciling: false,
    taskCount: 1, parallelism: 1, succeededCount: 0, failedCount: 1, runningCount: 0,
    conditions: [{ type: 'Completed', state: 'CONDITION_FAILED' }], template: task(submissionCore.args, failedEnvironment),
  }
  delete failedExecution.template.volumes
  delete failedExecution.template.containers[0].volumeMounts

  const readbackReleaseId = 'DEV122-RD-READBACK-RECONCILE'
  const readbackWorkflowSourceRevision = '7'.repeat(40)
  const probes = [35, 34, 33].map((ledgerCount) => {
    const manifestSha256 = String(ledgerCount).at(-1).repeat(64)
    const migrationBundleRef = h.put(`gs://${bucket}/source/migration-bundles/${runnerSourceRevision}/${manifestSha256}.json`, { ledgerCount }).ref
    return { ledgerCount, terminalVersion: `ai-pdm-0${ledgerCount + 50}`, manifestSha256, migrationBundleRef }
  })
  const readbackJob = {
    name: jobName, etag: 'readback-job-etag', generation: '37', observedGeneration: '37', reconciling: false,
    terminalCondition: { state: 'CONDITION_SUCCEEDED' },
    template: { taskCount: 1, parallelism: 1, template: task(['--bundle-ref-required']) },
  }
  const readbackIntent = buildRdLedgerReadbackIntent({ releaseId: readbackReleaseId,
    workflowSourceRevision: readbackWorkflowSourceRevision, workflowSourceTree: 'c'.repeat(40), workflowSourceIdentitySha256: 'd'.repeat(64),
    runnerSourceRevision, profileSha256: 'e'.repeat(64), probes, job: readbackJob,
    observedAt: '2026-10-03T00:00:00Z', deadlineAt: '2026-10-03T02:00:00Z' })
  const readbackIntentRef = h.put(`gs://${bucket}/receipts/releases/${readbackReleaseId}/rd-permission-ledger-readback-intent.json`, readbackIntent).ref
  const readbackBase = `gs://${bucket}/receipts/releases/${readbackReleaseId}/${readbackIntentRef.sha256}`
  const receiptSeal = value => ({ ...value, receiptSha256: rdReadbackSha256(value) })
  const jobReceipt = h.put(`${readbackBase}/ledger-job-readback.json`, receiptSeal({
    schemaVersion: 'aipdm.dev122.rd-permission-ledger-job-readback.v2', ownerApplicationId: 'ai-pdm', releaseId: readbackReleaseId,
    workflowSourceRevision: readbackWorkflowSourceRevision, runnerSourceRevision, readbackIntentRef,
    projection: rdReadbackJobProjection(readbackJob), observedAt: '2026-10-03T00:00:00Z', status: 'PASS',
  }))
  const readbackExecutions = [], attempts = []
  for (const [index, probe] of probes.entries()) {
    const pass = probe.ledgerCount === 33
    const start = `2026-10-03T00:0${index + 1}:00Z`, completion = `2026-10-03T00:0${index + 1}:30Z`
    const outputUri = `${readbackBase}/ledger-probe-${probe.ledgerCount}.json`
    const execution = {
      name: `${jobName}/executions/ai-pdm-prod-migration-runner-probe${probe.ledgerCount}`,
      createTime: start, startTime: start, completionTime: completion, reconciling: false,
      taskCount: 1, parallelism: 1, succeededCount: pass ? 1 : 0, failedCount: pass ? 0 : 1, runningCount: 0,
      conditions: [{ type: 'Completed', state: pass ? 'CONDITION_SUCCEEDED' : 'CONDITION_FAILED' }],
      template: task(rdReadbackProbeArguments(readbackIntent, probe, outputUri), { ...baseEnvironment, PGOPTIONS: '-c default_transaction_read_only=on' }),
    }
    delete execution.template.volumes
    delete execution.template.containers[0].volumeMounts
    readbackExecutions.push(execution)
    const executionReceipt = h.put(`${readbackBase}/ledger-probe-${probe.ledgerCount}-execution-readback.json`, receiptSeal({
      schemaVersion: 'aipdm.dev122.rd-permission-ledger-probe-execution.v2', ownerApplicationId: 'ai-pdm', releaseId: readbackReleaseId,
      workflowSourceRevision: readbackWorkflowSourceRevision, runnerSourceRevision, readbackIntentRef, ledgerCount: probe.ledgerCount,
      executionName: execution.name, createTime: execution.createTime, startTime: execution.startTime, completionTime: execution.completionTime,
      succeededCount: execution.succeededCount, failedCount: execution.failedCount,
      completedState: execution.conditions[0].state, templateSha256: rdReadbackSha256(execution.template),
      observedAt: execution.completionTime, status: pass ? 'PASS' : 'EXPECTED_READ_ONLY_PROBE_FAILURE',
    }))
    if (!pass) attempts.push({ status: 'FAILED', ledgerCount: probe.ledgerCount, executionReadbackRef: executionReceipt.ref })
    else {
      const nativeTimes = nativeTiming === 'before-provider'
        ? { startedAt: '2026-10-03T00:02:59Z', completedAt: '2026-10-03T00:03:20Z' }
        : nativeTiming === 'after-provider'
          ? { startedAt: '2026-10-03T00:03:10Z', completedAt: '2026-10-03T00:03:40Z' }
          : { startedAt: '2026-10-03T00:03:10Z', completedAt: '2026-10-03T00:03:20Z' }
      const nativeCore = { schemaVersion: 'jenfu.dev012.migration-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision: runnerSourceRevision,
        database: 'jenfu_prod', ledger: 'ai_pdm_core.schema_migrations', manifestSha256: probe.manifestSha256,
        baselineCount: 15, minimumLedgerCount: 0, ledgerBootstrap: { enabled: true, created: false }, ledgerCount: 33,
        applied: 0, replayed: 33, crossDatabaseDenials: [{ database: 'jenfu_dev', denied: true }, { database: 'jenfu_stg', denied: true }],
        boundaryStatus: 'PASS', executionName: execution.name.split('/').at(-1), ...nativeTimes, status: 'PASS' }
      const native = h.put(outputUri, { ...nativeCore, receiptSha256: rdReadbackSha256(nativeCore) })
      attempts.push({ status: 'PASS', ledgerCount: probe.ledgerCount, executionReadbackRef: executionReceipt.ref,
        nativeReceiptRef: native.ref, completedAt: nativeCore.completedAt })
    }
  }
  const result = buildRdReadbackResult({ intent: readbackIntent, intentRef: readbackIntentRef, jobReadbackRef: jobReceipt.ref,
    attempts, successfulProbe: probes.at(-1), nativeReceiptRef: attempts.at(-1).nativeReceiptRef, observedAt: attempts.at(-1).completedAt })
  const resultRef = h.put(`${readbackBase}/ledger-readback-result.json`, result).ref
  const executions = [failedExecution, ...readbackExecutions]
  const currentStaticJob = structuredClone(readbackJob)
  if (currentRunnerRotated) {
    const currentRunnerSourceRevision = '6'.repeat(40)
    currentStaticJob.etag = 'current-job-etag'
    currentStaticJob.generation = '38'
    currentStaticJob.observedGeneration = '38'
    currentStaticJob.template.template.containers[0].image =
      `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-migration-runner@sha256:${'6'.repeat(64)}`
    currentStaticJob.template.template.containers[0].env = Object.entries(rdReadbackJobEnvironment(h.profile, currentRunnerSourceRevision))
      .map(([name, value]) => ({ name, value }))
  }
  const priorRequest = h.transport.request
  h.transport.request = async (url, ...args) => {
    if (url === `https://run.googleapis.com/v2/${jobName}`) return structuredClone(currentStaticJob)
    if (url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')) return { executions }
    const exact = executions.find(row => url === `https://run.googleapis.com/v2/${row.name}`)
    if (exact) return structuredClone(exact)
    return priorRequest.call(h.transport, url, ...args)
  }
  Object.assign(h.service, { scaling: principalOnly
    ? { scalingMode: 'AUTOMATIC', maxInstanceCount: 20 }
    : { scalingMode: 'MANUAL', manualInstanceCount: 0 }, generation: '2', observedGeneration: '2',
    updateTime: '2026-10-03T11:58:00Z', terminalCondition: { state: 'CONDITION_SUCCEEDED' }, template: { timeout: '60s' } })
  const nextSourceRevision = 'd'.repeat(40), recoverySourceRevision = '9'.repeat(40)
  const recoveryRevision = 'ai-pdm-prod-recovery-999999999999'
  const recoveryImage = `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-recovery@sha256:${'e'.repeat(64)}`
  const recoveryReceipt = h.put(`gs://${bucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-RECOVERY/${recoverySourceRevision}.json`, {
    schemaVersion: 'ai-pdm.principal-only-recovery.v1', sourceRevision: recoverySourceRevision,
    projectId: h.profile.target.projectId, region: h.profile.target.region, service: h.profile.target.serviceName,
    serviceUid: h.service.uid, oldRevision: previousRevision, recoveryRevision, imageDigest: recoveryImage, status: 'PASS',
  })
  h.revisions.set(recoveryRevision, { name: `${h.service.name}/revisions/${recoveryRevision}`,
    conditions: [{ type: 'Ready', state: 'CONDITION_SUCCEEDED' }], containers: [{ name: h.profile.runtime.containerName, image: recoveryImage }] })
  if (principalOnly) { h.controlCore.previousRevision = recoveryRevision; h.control() }
  const principalOnlyRecovery = { revision: recoveryRevision, imageDigest: recoveryImage, serviceUid: h.service.uid, receiptRef: recoveryReceipt.ref }
  const fence = h.put(`gs://${bucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE/${recoverySourceRevision}/fence-214.json`, {
    schemaVersion: 'ai-pdm.principal-only-migration-fence.v1', sourceRevision: recoverySourceRevision,
    projectId: h.profile.target.projectId, region: h.profile.target.region, service: h.profile.target.serviceName,
    serviceUid: h.service.uid, oldRevision: previousRevision, beforeGeneration: '1', quiescentGeneration: '2',
    serviceUpdateTime: h.service.updateTime, requestTimeoutSeconds: 60, status: 'QUIESCED',
  })
  const principalOnlyFenceRef = fence.ref
  const continuation = { postAbortLedgerReadbackRef: resultRef, principalOnlyFenceRef, principalOnlyRecovery }
  Object.assign(h.helperInput, continuation)
  return { ...h, submission, failedExecution, staticJob: currentStaticJob, readbackJob, readbackIntent, readbackIntentRef, result, resultRef,
    readbackExecutions, providerExecutions: executions, continuation, runnerSourceRevision, jobName, task, deployment,
    nextSourceRevision, recoverySourceRevision }
}

function addPermissionReadbackExecution(h, { sourceRevision = h.runnerSourceRevision, migrationRunnerDigest = h.deployment.value.migrationRunnerDigest, suffix = 'LOCAL' } = {}) {
  const operationId = `DEV122-RD-PERMISSION-READBACK-${suffix}`
  const operation = buildPermissionStateOperation({
    operationId,
    sourceRevision,
    migrationRunnerDigest,
    actor: {
      principalIdSha256: '1'.repeat(64), employeeIdSha256: '2'.repeat(64),
      identityIssuer: 'https://securetoken.google.com/jenfu-platform-prod', identitySubjectSha256: '3'.repeat(64),
    },
    catalogVersion: 'ai-pdm.role-catalog.2026-10-05.v6',
    catalogSha256: 'bdc8d2b8f717e4af9d48cf882d1a564a5caaabaaaacdcf20bc5db36a5b6960af',
  })
  const operationUri = `gs://${bucket}/source/rd-permission-readback/dev122-rd-permission-readback-${suffix.toLowerCase()}.json`
  const operationRow = h.put(operationUri, operation.value)
  assert.equal(operationRow.ref.sha256, operation.sha256)
  const operationRef = { ...operationRow.ref, generation: operationRow.metadata.generation }
  const outputRef = `gs://${bucket}/${RD_PERMISSION_STATE_RECEIPT_PREFIX}/${operation.sha256}/state.json`
  const args = ['--permission-operation-ref', operationUri, '--permission-operation-sha256', operation.sha256,
    '--source-revision', sourceRevision, '--permission-output-ref', outputRef]
  const submissionCore = {
    schemaVersion: 'aipdm.dev122.rd-permission-state-readback-submission.v1', ownerApplicationId: 'ai-pdm',
    workflowSourceRevision: '9'.repeat(40), sourceRevision, operationRef, outputRef,
    operationId, migrationRunnerDigest, args,
    executionEnvironment: { PGOPTIONS: RD_PERMISSION_STATE_PGOPTIONS }, observedAt: '2026-10-03T00:04:00Z', status: 'SUBMISSION_INTENT',
  }
  const submission = h.put(`gs://${bucket}/${RD_PERMISSION_STATE_RECEIPT_PREFIX}/${operation.sha256}/submission.json`,
    { ...submissionCore, receiptSha256: sha256(canonicalize(submissionCore)) })
  const execution = {
    name: `${h.jobName}/executions/ai-pdm-prod-migration-runner-permission`, createTime: '2026-10-03T00:04:10Z',
    startTime: '2026-10-03T00:04:11Z', completionTime: '2026-10-03T00:04:30Z', reconciling: false,
    taskCount: 1, parallelism: 1, succeededCount: 1, failedCount: 0, runningCount: 0,
    conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }],
    template: h.task(args, { ...rdReadbackJobEnvironment(h.profile, sourceRevision), PGOPTIONS: RD_PERMISSION_STATE_PGOPTIONS }),
  }
  execution.template.containers[0].image = migrationRunnerDigest
  delete execution.template.volumes
  delete execution.template.containers[0].volumeMounts
  const state = { database: 'jenfu_prod', databaseMutationExpected: false, transactionMode: 'REPEATABLE READ READ ONLY' }
  const output = h.put(outputRef, buildPermissionStateReceipt({ operation: operation.value, operationRef, outputRef,
    observedAt: '2026-10-03T00:04:20Z', state }))
  h.providerExecutions.push(execution)
  return { operation, operationRow, operationRef, submission, execution, output }
}

function addPriorLedgerReadbackExecutions(h, { sourceRevision = h.runnerSourceRevision, migrationRunnerDigest = h.deployment.value.migrationRunnerDigest, suffix = 'PRIOR' } = {}) {
  const releaseId = `DEV122-RD-READBACK-${suffix}`
  const job = structuredClone(h.staticJob)
  job.template.template.containers[0].image = migrationRunnerDigest
  job.template.template.containers[0].env = Object.entries(rdReadbackJobEnvironment(h.profile, sourceRevision)).map(([name, value]) => ({ name, value }))
  const probes = h.readbackIntent.probes.map(row => sourceRevision === h.runnerSourceRevision
    ? row
    : { ...row, migrationBundleRef: h.put(`gs://${bucket}/source/migration-bundles/${sourceRevision}/${row.manifestSha256}.json`, { ledgerCount: row.ledgerCount }).ref })
  const intent = buildRdLedgerReadbackIntent({
    releaseId, workflowSourceRevision: '8'.repeat(40), workflowSourceTree: 'b'.repeat(40),
    workflowSourceIdentitySha256: 'c'.repeat(64), runnerSourceRevision: sourceRevision,
    profileSha256: 'd'.repeat(64), probes, job,
    observedAt: '2026-10-02T12:00:00Z', deadlineAt: '2026-10-02T14:00:00Z',
  })
  const intentRef = h.put(`gs://${bucket}/receipts/releases/${releaseId}/rd-permission-ledger-readback-intent.json`, intent).ref
  const base = `gs://${bucket}/receipts/releases/${releaseId}/${intentRef.sha256}`
  const receiptSeal = value => ({ ...value, receiptSha256: rdReadbackSha256(value) })
  h.put(`${base}/ledger-job-readback.json`, receiptSeal({
    schemaVersion: 'aipdm.dev122.rd-permission-ledger-job-readback.v2', ownerApplicationId: 'ai-pdm', releaseId,
    workflowSourceRevision: intent.workflowSourceRevision, runnerSourceRevision: sourceRevision, readbackIntentRef: intentRef,
    projection: rdReadbackJobProjection(job), observedAt: intent.observedAt, status: 'PASS',
  }))
  const executions = []
  for (const [index, probe] of intent.probes.entries()) {
    const pass = probe.ledgerCount === 33
    const minute = index + 1, createTime = `2026-10-02T12:0${minute}:00Z`, completionTime = `2026-10-02T12:0${minute}:30Z`
    const outputUri = `${base}/ledger-probe-${probe.ledgerCount}.json`
    const execution = {
      name: `${h.jobName}/executions/ai-pdm-prod-migration-runner-prior${probe.ledgerCount}`,
      createTime, startTime: createTime, completionTime, reconciling: false,
      taskCount: 1, parallelism: 1, succeededCount: pass ? 1 : 0, failedCount: pass ? 0 : 1, runningCount: 0,
      conditions: [{ type: 'Completed', state: pass ? 'CONDITION_SUCCEEDED' : 'CONDITION_FAILED' }],
      template: h.task(rdReadbackProbeArguments(intent, probe, outputUri),
        { ...rdReadbackJobEnvironment(h.profile, sourceRevision), PGOPTIONS: '-c default_transaction_read_only=on' }),
    }
    execution.template.containers[0].image = migrationRunnerDigest
    delete execution.template.volumes
    delete execution.template.containers[0].volumeMounts
    h.put(`${base}/ledger-probe-${probe.ledgerCount}-execution-readback.json`, receiptSeal({
      schemaVersion: 'aipdm.dev122.rd-permission-ledger-probe-execution.v2', ownerApplicationId: 'ai-pdm', releaseId,
      workflowSourceRevision: intent.workflowSourceRevision, runnerSourceRevision: sourceRevision, readbackIntentRef: intentRef,
      ledgerCount: probe.ledgerCount, executionName: execution.name, createTime, startTime: createTime, completionTime,
      succeededCount: execution.succeededCount, failedCount: execution.failedCount,
      completedState: execution.conditions[0].state, templateSha256: rdReadbackSha256(execution.template), observedAt: completionTime,
      status: pass ? 'PASS' : 'EXPECTED_READ_ONLY_PROBE_FAILURE',
    }))
    if (pass) {
      const nativeCore = {
        schemaVersion: 'jenfu.dev012.migration-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision,
        database: 'jenfu_prod', ledger: 'ai_pdm_core.schema_migrations', manifestSha256: probe.manifestSha256,
        baselineCount: 15, minimumLedgerCount: 0, ledgerBootstrap: { enabled: true, created: false }, ledgerCount: 33,
        applied: 0, replayed: 33, crossDatabaseDenials: [{ database: 'jenfu_dev', denied: true }, { database: 'jenfu_stg', denied: true }],
        boundaryStatus: 'PASS', executionName: execution.name.split('/').at(-1), startedAt: `2026-10-02T12:0${minute}:10Z`,
        completedAt: `2026-10-02T12:0${minute}:20Z`, status: 'PASS',
      }
      h.put(outputUri, { ...nativeCore, receiptSha256: rdReadbackSha256(nativeCore) })
    }
    executions.push(execution)
  }
  h.providerExecutions.push(...executions)
  return { intent, intentRef, executions }
}

function addAppliedMigrationExecution(h) {
  const sourceRevision = 'd'.repeat(40), runnerSourceRevision = h.runnerSourceRevision
  const migrationRunnerDigest = h.deployment.value.migrationRunnerDigest
  const releaseId = 'DEV122-RD-APPLIED-MIGRATION'
  const intent = { ...h.failed.intent, releaseId, sourceRevision,
    postAbortLedgerReadbackRef: h.continuation.postAbortLedgerReadbackRef,
    principalOnlyFenceRef: h.continuation.principalOnlyFenceRef,
    principalOnlyRecovery: h.continuation.principalOnlyRecovery }
  const intentRow = h.put(`gs://${bucket}/receipts/releases/${releaseId}/release-intent.json`, intent)
  const paths = releasePaths(h.profile, intent, intentRow.ref.sha256)
  const prepare = h.put(paths.prepare, stageReceipt({ profile: h.profile, intent, stage: 'prepare', previousReceiptRef: null,
    facts: { migrationRunnerDigest, migrationRunnerSourceRevision: runnerSourceRevision }, observedAt: '2026-10-03T00:08:00Z' }))
  const manifestSha256 = intent.migrationManifestSha256
  const migrationBundle = h.put(`gs://${bucket}/source/migration-bundles/${sourceRevision}/${manifestSha256}.json`, { manifestSha256 })
  const deploymentValue = { schemaVersion: h.profile.schemas.deploymentCapsule, ownerApplicationId: 'ai-pdm', sourceRevision,
    artifactDigest: h.failed.image, releaseIntentRef: intentRow.ref, releaseIntentSha256: intentRow.ref.sha256,
    buildReceiptRef: prepare.ref, deadlineAt: intent.deadlineAt, migrationBundleRef: migrationBundle.ref,
    migrationRunnerDigest, migrationRunnerSourceRevision: runnerSourceRevision }
  const deployment = h.put(paths.deployment, deploymentValue)
  const args = ['--bundle-ref', migrationBundle.ref.uri, '--bundle-sha256', migrationBundle.ref.sha256,
    '--source-revision', sourceRevision, '--output-ref', paths.migrate]
  const submissionCore = { schemaVersion: 'jenfu.dev012.migration-submission-intent.v2', ownerApplicationId: 'ai-pdm', sourceRevision,
    migrationRunnerSourceRevision: runnerSourceRevision, jobName: h.jobName, migrationRunnerDigest, migrationBundleRef: migrationBundle.ref,
    outputUri: paths.migrate, args, principalOnlyFenceRef: intent.principalOnlyFenceRef, deadlineAt: intent.deadlineAt,
    status: 'SUBMISSION_INTENT', observedAt: '2026-10-03T00:09:00Z' }
  const submission = h.put(migrationSubmissionIntentUri(h.profile, paths.migrate), { ...submissionCore, receiptSha256: sha256(canonicalize(submissionCore)) })
  const fence = { ref: intent.principalOnlyFenceRef.uri, sha256: intent.principalOnlyFenceRef.sha256,
    service: 'ai-pdm-prod', uid: h.service.uid, oldRevision: previousRevision, beforeGeneration: 213, generation: 214,
    requestTimeoutSeconds: 60, drainSeconds: 90, fenceSourceRevision: intent.principalOnlyFenceRef.uri.split('/').at(-2), ownerWriterSessions: 0 }
  const migrationCore = { schemaVersion: 'jenfu.dev012.migration-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision,
    database: 'jenfu_prod', ledger: 'ai_pdm_core.schema_migrations', manifestSha256, baselineCount: 15, minimumLedgerCount: 0,
    ledgerBootstrap: { enabled: true, created: false }, ledgerCount: 35, applied: 2, replayed: 33,
    crossDatabaseDenials: [{ database: 'jenfu_dev', denied: true }, { database: 'jenfu_stg', denied: true }], boundaryStatus: 'PASS',
    executionName: 'ai-pdm-prod-migration-runner-applied', startedAt: '2026-10-03T00:10:01Z', completedAt: '2026-10-03T00:10:20Z',
    status: 'PASS', principalOnlyFence: fence }
  const migration = h.put(paths.migrate, { ...migrationCore, receiptSha256: sha256(canonicalize(migrationCore)) })

  const readbackReleaseId = 'DEV122-RD-APPLIED-LEDGER', readbackWorkflowSourceRevision = sourceRevision
  const readbackJob = structuredClone(h.readbackJob)
  readbackJob.template.template.containers[0].image = migrationRunnerDigest
  readbackJob.template.template.containers[0].env = Object.entries(rdReadbackJobEnvironment(h.profile, runnerSourceRevision)).map(([name, value]) => ({ name, value }))
  const probes = h.readbackIntent.probes.map(row => structuredClone(row))
  const readbackIntent = buildRdLedgerReadbackIntent({ releaseId: readbackReleaseId, workflowSourceRevision: readbackWorkflowSourceRevision,
    workflowSourceTree: 'c'.repeat(40), workflowSourceIdentitySha256: 'e'.repeat(64), runnerSourceRevision,
    profileSha256: h.readbackIntent.profileSha256, probes, job: readbackJob, observedAt: '2026-10-03T00:11:00Z', deadlineAt: '2026-10-03T02:00:00Z' })
  const readbackIntentRef = h.put(`gs://${bucket}/receipts/releases/${readbackReleaseId}/rd-permission-ledger-readback-intent.json`, readbackIntent).ref
  const readbackBase = `gs://${bucket}/receipts/releases/${readbackReleaseId}/${readbackIntentRef.sha256}`
  const receiptSeal = value => ({ ...value, receiptSha256: rdReadbackSha256(value) })
  const jobReceipt = h.put(`${readbackBase}/ledger-job-readback.json`, receiptSeal({
    schemaVersion: 'aipdm.dev122.rd-permission-ledger-job-readback.v2', ownerApplicationId: 'ai-pdm', releaseId: readbackReleaseId,
    workflowSourceRevision: sourceRevision, runnerSourceRevision, readbackIntentRef, projection: rdReadbackJobProjection(readbackJob),
    observedAt: '2026-10-03T00:11:10Z', status: 'PASS' }))
  const probe = probes[0], readbackOutputUri = `${readbackBase}/ledger-probe-35.json`, readbackExecutionName = `${h.jobName}/executions/ai-pdm-prod-migration-runner-applied-readback`
  const readbackExecution = { name: readbackExecutionName, createTime: '2026-10-03T00:12:00Z', startTime: '2026-10-03T00:12:01Z', completionTime: '2026-10-03T00:12:20Z',
    reconciling: false, taskCount: 1, parallelism: 1, succeededCount: 1, failedCount: 0, runningCount: 0,
    conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }],
    template: h.task(rdReadbackProbeArguments(readbackIntent, probe, readbackOutputUri), { ...rdReadbackJobEnvironment(h.profile, runnerSourceRevision), PGOPTIONS: '-c default_transaction_read_only=on' }) }
  readbackExecution.template.containers[0].image = migrationRunnerDigest
  delete readbackExecution.template.volumes; delete readbackExecution.template.containers[0].volumeMounts
  const executionReceipt = h.put(`${readbackBase}/ledger-probe-35-execution-readback.json`, receiptSeal({
    schemaVersion: 'aipdm.dev122.rd-permission-ledger-probe-execution.v2', ownerApplicationId: 'ai-pdm', releaseId: readbackReleaseId,
    workflowSourceRevision: sourceRevision, runnerSourceRevision, readbackIntentRef, ledgerCount: 35, executionName: readbackExecutionName,
    createTime: readbackExecution.createTime, startTime: readbackExecution.startTime, completionTime: readbackExecution.completionTime,
    succeededCount: 1, failedCount: 0, completedState: 'CONDITION_SUCCEEDED', templateSha256: rdReadbackSha256(readbackExecution.template),
    observedAt: readbackExecution.completionTime, status: 'PASS' }))
  const nativeCore = { schemaVersion: 'jenfu.dev012.migration-receipt.v1', ownerApplicationId: 'ai-pdm', sourceRevision: runnerSourceRevision,
    database: 'jenfu_prod', ledger: 'ai_pdm_core.schema_migrations', manifestSha256: probe.manifestSha256, baselineCount: 15, minimumLedgerCount: 0,
    ledgerBootstrap: { enabled: true, created: false }, ledgerCount: 35, applied: 0, replayed: 35,
    crossDatabaseDenials: [{ database: 'jenfu_dev', denied: true }, { database: 'jenfu_stg', denied: true }], boundaryStatus: 'PASS',
    executionName: readbackExecutionName.split('/').at(-1), startedAt: '2026-10-03T00:12:02Z', completedAt: '2026-10-03T00:12:19Z', status: 'PASS' }
  const native = h.put(readbackOutputUri, { ...nativeCore, receiptSha256: rdReadbackSha256(nativeCore) })
  const readbackResult = buildRdReadbackResult({ intent: readbackIntent, intentRef: readbackIntentRef, jobReadbackRef: jobReceipt.ref,
    attempts: [{ status: 'PASS', ledgerCount: 35, executionReadbackRef: executionReceipt.ref, nativeReceiptRef: native.ref, completedAt: nativeCore.completedAt }],
    successfulProbe: probe, nativeReceiptRef: native.ref, observedAt: nativeCore.completedAt })
  const readbackResultRef = h.put(`${readbackBase}/ledger-readback-result.json`, readbackResult).ref
  const binding = { schemaVersion: 'aipdm.applied-migration-continuation.v1', sourceRevision, prepareRef: prepare.ref, migrateRef: migration.ref, ledgerReadbackResultRef: readbackResultRef }
  const fenceEnvironment = { ...rdReadbackJobEnvironment(h.profile, runnerSourceRevision), DEV121_MIGRATION_FENCE_REF: intent.principalOnlyFenceRef.uri, DEV121_MIGRATION_FENCE_SHA256: intent.principalOnlyFenceRef.sha256 }
  const migrationExecution = { name: `${h.jobName}/executions/${migrationCore.executionName}`, createTime: '2026-10-03T00:10:00Z', startTime: '2026-10-03T00:10:01Z', completionTime: '2026-10-03T00:10:20Z',
    reconciling: false, taskCount: 1, parallelism: 1, succeededCount: 1, failedCount: 0, runningCount: 0,
    conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }], template: h.task(args, fenceEnvironment) }
  migrationExecution.template.containers[0].image = migrationRunnerDigest
  delete migrationExecution.template.volumes; delete migrationExecution.template.containers[0].volumeMounts
  h.providerExecutions.push(migrationExecution, readbackExecution)
  h.helperInput.appliedMigrationContinuation = binding
  return { binding, intentRow, prepare, migration, deployment, submission, readbackResultRef, migrationExecution, readbackExecution }
}

for (const inherited of [false, true]) test(`B28 unpublished build abort keeps partial artifact non-authoritative; inherited zero-build anchor=${inherited}`, async () => {
  const h = await unpublishedAbortFixture(inherited), before = h.objects.get(`gs://${bucket}/control/active.json`).bytes
  const result = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(result.authorityBasis.schemaVersion, 'ai-pdm.principal-unpublished-build-abort-basis.v1')
  assert.equal(result.authorityBasis.unpublishedBuild.releaseAuthority, false)
  assert.equal(result.authorityBasis.unpublishedBuild.migrationVerified, false)
  assert.equal(result.authorityBasis.unpublishedBuild.evidenceScope, 'QUIESCENT_UNPUBLISHED_BUILD_NOT_REUSED')
  assert.deepEqual(result.authorityBasis.releasedIntentRef, h.anchor.intentRow.ref)
  assert.equal(result.authorityBasis.retainedArtifactDigest, h.anchor.image)
  assert.equal(h.calls.puts, 0)
  const next = await ordinaryNextRelease(h)
  const prepare = await executeOwnerStage(next.input)
  assert.deepEqual(prepare.value.facts.preActivationAbortBasis, result.authorityBasis)
  assert.equal((await executeOwnerStage(next.input)).ref.sha256, prepare.ref.sha256)
  assert.deepEqual(h.objects.get(`gs://${bucket}/control/active.json`).bytes, before)
  assert.ok(!h.objects.has(h.failed.paths.build)); assert.ok(!h.objects.has(h.failed.paths.deployment))
})

test('sealed postbuild abort admits the production-shaped pre-migration boundary without reusing its image', async () => {
  const h = await sealedPostbuildAbortFixture(), before = h.objects.get(`gs://${bucket}/control/active.json`).bytes
  const result = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(result.authorityBasis.schemaVersion, 'ai-pdm.principal-postbuild-pre-migration-abort-basis.v1')
  assert.equal(result.authorityBasis.databaseDisposition, 'NOT_APPLIED')
  assert.equal(result.authorityBasis.sealedBuild.evidenceScope, 'QUIESCENT_SEALED_BUILD_NOT_REUSED')
  assert.equal(result.authorityBasis.sealedBuild.releaseAuthority, false)
  assert.equal(result.authorityBasis.sealedBuild.migrationVerified, false)
  assert.deepEqual(result.authorityBasis.sealedBuild.buildRef, h.sealedBuild.ref)
  assert.deepEqual(result.authorityBasis.sealedBuild.deploymentRef, h.deployment.ref)
  assert.deepEqual(result.authorityBasis.inheritedBasis, h.inheritedBasis)
  assert.deepEqual(result.authorityBasis.releasedIntentRef, h.anchor.intentRow.ref)
  assert.ok(!h.objects.has(h.failed.paths.migrate))
  assert.deepEqual(h.objects.get(`gs://${bucket}/control/active.json`).bytes, before)
  assert.equal(h.calls.puts, 0)
  const next = await ordinaryNextRelease(h), prepare = await executeOwnerStage(next.input)
  assert.deepEqual(next.values.authorization.preActivationAbortBasis, result.authorityBasis)
  assert.deepEqual(next.values.readiness.preActivationAbortBasis, result.authorityBasis)
  assert.deepEqual(prepare.value.facts.preActivationAbortBasis, result.authorityBasis)
  assert.equal((await executeOwnerStage(next.input)).ref.sha256, prepare.ref.sha256)
})

test('sealed UNKNOWN abort accepts a reconciled predecessor basis and keeps the build non-authoritative', async () => {
  const h = await reconciledMigrationAbortFixture(), before = h.objects.get(`gs://${bucket}/control/active.json`).bytes
  const prepareRow = h.objects.get(h.failed.paths.prepare), { receiptSha256: _prepareSeal, ...prepareCore } = structuredClone(prepareRow.value)
  prepareCore.facts.preActivationAbortBasis = { ...prepareCore.facts.preActivationAbortBasis,
    schemaVersion: 'ai-pdm.principal-reconciled-migration-abort-basis.v1' }
  const prepare = h.put(prepareRow.ref.uri, { ...prepareCore, receiptSha256: sha256(canonicalize(prepareCore)) })
  const buildRow = h.objects.get(h.failed.paths.build), { receiptSha256: _buildSeal, ...buildCore } = structuredClone(buildRow.value)
  buildCore.previousReceiptRef = prepare.ref
  const build = h.put(buildRow.ref.uri, { ...buildCore, receiptSha256: sha256(canonicalize(buildCore)) })
  const deploymentRow = h.objects.get(h.failed.paths.deployment), { receiptSha256: _deploymentSeal, ...deploymentCore } = structuredClone(deploymentRow.value)
  deploymentCore.buildReceiptRef = build.ref
  h.put(deploymentRow.ref.uri, { ...deploymentCore, receiptSha256: sha256(canonicalize(deploymentCore)) })
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(continuation.authorityBasis.schemaVersion, 'ai-pdm.principal-reconciled-migration-abort-basis.v1')
  assert.equal(continuation.authorityBasis.databaseDisposition, 'NOT_APPLIED')
  assert.equal(h.calls.puts, 0)
  assert.deepEqual(h.objects.get(`gs://${bucket}/control/active.json`).bytes, before)
})

for (const inheritedPostbuild of [false, true]) test(`post-abort ledger readback reconciles one failed UNKNOWN migration and carries the sealed basis into the fenced retry; inherited postbuild=${inheritedPostbuild}`, async () => {
  const h = await reconciledMigrationAbortFixture({ inheritedPostbuild }), before = h.objects.get(`gs://${bucket}/control/active.json`).bytes
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(continuation.authorityBasis.originalDatabaseDisposition, 'UNKNOWN')
  assert.equal(continuation.authorityBasis.databaseDisposition, 'NOT_APPLIED')
  assert.equal(continuation.authorityBasis.reconciliation.ledgerCount, 33)
  assert.equal(continuation.authorityBasis.reconciliation.migration085State, 'NOT_APPLIED')
  assert.equal(continuation.authorityBasis.reconciliation.workflowSourceRevision, h.readbackIntent.workflowSourceRevision)
  assert.notEqual(continuation.authorityBasis.reconciliation.workflowSourceRevision, h.failed.intent.sourceRevision)
  assert.equal(continuation.authorityBasis.reconciliation.failedExecution.completedState, 'CONDITION_FAILED')
  assert.deepEqual(continuation.authorityBasis.reconciliation.readbackResultRef, h.resultRef)
  if (inheritedPostbuild) assert.equal(h.objects.get(h.failed.paths.prepare).value.facts.preActivationAbortBasis.schemaVersion,
    'ai-pdm.principal-postbuild-pre-migration-abort-basis.v1')
  assert.equal(Object.hasOwn(h.failed.intent, 'principalOnlyFenceRef'), false)
  assert.equal(h.submission.value.principalOnlyFenceRef, null)
  assert.equal(h.calls.puts, 0)
  assert.deepEqual(h.objects.get(`gs://${bucket}/control/active.json`).bytes, before)

  const next = await ordinaryNextRelease(h, h.continuation)
  assert.equal(next.capsule.value.sourceRevision, h.nextSourceRevision)
  assert.notEqual(h.recoverySourceRevision, next.capsule.value.sourceRevision)
  assert.deepEqual(next.capsule.value.postAbortLedgerReadbackRef, h.resultRef)
  assert.deepEqual(next.values.authorization.preActivationAbortBasis, continuation.authorityBasis)
  assert.deepEqual(next.values.readiness.preActivationAbortBasis, continuation.authorityBasis)
  const prepare = await executeOwnerStage(next.input)
  assert.deepEqual(prepare.value.facts.preActivationAbortBasis, continuation.authorityBasis)
  assert.deepEqual(prepare.value.facts.principalOnlyRecovery, h.continuation.principalOnlyRecovery)

})

test('principal-only-bound abort with UNKNOWN migration reconciles before candidate exists', async () => {
  const h = await reconciledMigrationAbortFixture({ principalOnly: true })
  assert.equal(h.failed.intent.principalOnlyRecovery.revision, 'ai-pdm-prod-recovery-999999999999')
  assert.equal(h.objects.has(h.failed.paths.candidate), false)
  assert.equal(h.objects.has(h.failed.paths.migrate), false)

  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(continuation.authorityBasis.reconciliation.migration085State, 'NOT_APPLIED')
  assert.equal(continuation.authorityBasis.databaseDisposition, 'NOT_APPLIED')
  assert.equal(continuation.authorityBasis.absentStages.includes('candidate'), true)
  assert.equal(h.calls.puts, 0)

  await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput,
    postAbortLedgerReadbackRef: { ...h.continuation.postAbortLedgerReadbackRef, sha256: '0'.repeat(64) }, verifyProvider: true }))
  await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput,
    principalOnlyRecovery: { ...h.continuation.principalOnlyRecovery, revision: 'ai-pdm-prod-recovery-substituted' }, verifyProvider: true }))
  await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, postAbortLedgerReadbackRef: undefined,
    principalOnlyFenceRef: undefined, principalOnlyRecovery: undefined, verifyProvider: true }))

  h.put(h.failed.paths.candidate, { unexpected: true })
  await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }))
  assert.equal(h.calls.puts, 0)

  for (const mutate of [
    value => { value.service.scaling = { scalingMode: 'MANUAL', manualInstanceCount: 1 } },
    value => { value.service.traffic = [{ revision: candidateRevision, percent: 100 }] },
    value => { value.service.uid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
  ]) {
    const negative = await reconciledMigrationAbortFixture({ principalOnly: true })
    mutate(negative)
    await assert.rejects(readPreActivationAbortContinuation({ ...negative.helperInput, verifyProvider: true }))
    assert.equal(negative.calls.puts, 0)
  }
})

test('post-abort reconciliation keeps historical execution identity after a valid current runner rotation', async () => {
  const h = await reconciledMigrationAbortFixture({ currentRunnerRotated: true })
  const current = h.staticJob.template.template.containers[0]
  const historical = h.failedExecution.template.containers[0]
  assert.notEqual(current.image, historical.image)
  assert.notEqual(current.env.find(row => row.name === 'PDM_SOURCE_REVISION').value,
    historical.env.find(row => row.name === 'PDM_SOURCE_REVISION').value)

  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(continuation.authorityBasis.reconciliation.failedExecution.name, h.failedExecution.name)
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation rejects an unsafe or unsettled current runner after rotation', async () => {
  const mutations = [
    h => { h.staticJob.template.template.containers[0].image = 'asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-migration-runner:latest' },
    h => { h.staticJob.template.template.containers[0].image = `asia-east1-docker.pkg.dev/jenfu-platform-prod/other/ai-pdm-migration-runner@sha256:${'6'.repeat(64)}` },
    h => { h.staticJob.template.template.containers[0].env.find(row => row.name === 'PDM_SOURCE_REVISION').value = 'invalid' },
    h => { h.staticJob.template.template.containers[0].env = h.staticJob.template.template.containers[0].env.filter(row => row.name !== 'PDM_SOURCE_REVISION') },
    h => { h.staticJob.reconciling = true },
    h => { h.staticJob.observedGeneration = '37' },
    h => { h.staticJob.terminalCondition = { state: 'CONDITION_FAILED' } },
  ]
  for (const mutate of mutations) {
    const h = await reconciledMigrationAbortFixture({ currentRunnerRotated: true })
    mutate(h)
    await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }),
      /DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
    assert.equal(h.calls.puts, 0)
  }
})

test('principal-only-bound quiesced recovery accepts exact MANUAL/0 before candidate exists', async () => {
  const h = await reconciledMigrationAbortFixture({ principalOnly: true })
  h.service.scaling = { scalingMode: 'MANUAL', manualInstanceCount: 0 }
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(continuation.authorityBasis.databaseDisposition, 'NOT_APPLIED')
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation admits a sealed read-only RD permission diagnostic after the ledger readback', async () => {
  const h = await reconciledMigrationAbortFixture(), diagnostic = addPermissionReadbackExecution(h)
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(continuation.authorityBasis.reconciliation.migration085State, 'NOT_APPLIED')
  assert.equal(diagnostic.output.value.state.databaseMutationExpected, false)
  assert.equal(diagnostic.output.value.state.transactionMode, 'REPEATABLE READ READ ONLY')
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation admits a later sealed permission diagnostic after runner rotation', async () => {
  const h = await reconciledMigrationAbortFixture()
  const diagnostic = addPermissionReadbackExecution(h, {
    sourceRevision: '6'.repeat(40),
    migrationRunnerDigest: `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-migration-runner@sha256:${'6'.repeat(64)}`,
    suffix: 'ROTATED',
  })
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(diagnostic.execution.template.containers[0].image, diagnostic.operation.value.migrationRunnerDigest)
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation admits later sealed ledger and permission diagnostics after runner rotation', async () => {
  const h = await reconciledMigrationAbortFixture()
  const sourceRevision = '6'.repeat(40)
  const migrationRunnerDigest = `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-migration-runner@sha256:${'6'.repeat(64)}`
  const ledger = addPriorLedgerReadbackExecutions(h, { sourceRevision, migrationRunnerDigest, suffix: 'ROTATED' })
  const permission = addPermissionReadbackExecution(h, { sourceRevision, migrationRunnerDigest, suffix: 'ROTATED' })
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(ledger.executions.length, 3)
  assert.equal(permission.execution.template.containers[0].image, migrationRunnerDigest)
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation admits the production-shaped prior-ledger then current-ledger then permission-readback sequence', async () => {
  const h = await reconciledMigrationAbortFixture()
  const prior = addPriorLedgerReadbackExecutions(h)
  const permission = addPermissionReadbackExecution(h)
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(prior.executions.length, 3)
  assert.equal(permission.execution.succeededCount, 1)
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation admits a sealed later applied migration execution only with its continuation binding', async () => {
  const h = await reconciledMigrationAbortFixture({ principalOnly: true })
  const applied = addAppliedMigrationExecution(h)
  const continuation = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(continuation.kind, 'PRINCIPAL_FENCED_ABORT_RECONCILED')
  assert.equal(applied.migrationExecution.template.containers[0].args.at(-1), applied.binding.migrateRef.uri)
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation rejects a later migrate execution without the sealed continuation binding', async () => {
  const h = await reconciledMigrationAbortFixture()
  const applied = addAppliedMigrationExecution(h)
  delete h.helperInput.appliedMigrationContinuation
  await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }), /DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  assert.equal(applied.migrationExecution.succeededCount, 1)
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation rejects a prior ledger diagnostic without the read-only database session', async () => {
  const h = await reconciledMigrationAbortFixture(), prior = addPriorLedgerReadbackExecutions(h)
  prior.executions[0].template.containers[0].env.find(row => row.name === 'PGOPTIONS').value = '-c statement_timeout=1000'
  await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }),
    /DEV121_PREACTIVATION_CONTINUATION_INVALID|RD_READBACK/u)
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation rejects permission diagnostics with missing evidence, writable sessions, wrong resources or expanded execution', async () => {
  const mutations = [
    (h, diagnostic) => h.objects.delete(diagnostic.output.ref.uri),
    (_h, diagnostic) => { diagnostic.execution.template.containers[0].env.find(row => row.name === 'PGOPTIONS').value = '-c statement_timeout=1000' },
    (_h, diagnostic) => { diagnostic.execution.template.containers[0].args[1] = diagnostic.execution.template.containers[0].args[1].replace('rd-permission-readback', 'other') },
    (_h, diagnostic) => { diagnostic.execution.template.maxRetries = 1 },
  ]
  for (const mutate of mutations) {
    const h = await reconciledMigrationAbortFixture(), diagnostic = addPermissionReadbackExecution(h)
    mutate(h, diagnostic)
    await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }),
      /DEV121_PREACTIVATION_CONTINUATION_INVALID|RD_PERMISSION_STATE|MISSING/u)
    assert.equal(h.calls.puts, 0)
  }
})

test('post-abort reconciliation rejects an unrecognized inherited completed-build basis', async () => {
  const h = await reconciledMigrationAbortFixture({ inheritedPostbuild: true })
  const row = h.objects.get(h.failed.paths.prepare), { receiptSha256: _seal, ...core } = structuredClone(row.value)
  core.facts.preActivationAbortBasis.schemaVersion = 'ai-pdm.principal-unknown-abort-basis.v1'
  h.put(row.ref.uri, { ...core, receiptSha256: sha256(canonicalize(core)) })
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  assert.equal(h.calls.puts, 0)
})

test('post-abort reconciliation rejects missing recovery, noncanonical result, tampering, duplicate execution and non-maintenance service', async () => {
  const mutations = [
    h => { h.helperInput.principalOnlyRecovery = null },
    h => { h.helperInput.postAbortLedgerReadbackRef = { ...h.resultRef, uri: h.resultRef.uri.replace('ledger-readback-result', 'alias') } },
    h => { const row = h.objects.get(h.resultRef.uri); row.value.receiptSha256 = '0'.repeat(64); row.bytes = Buffer.from(canonicalize(row.value) + '\n') },
    h => { const duplicate = structuredClone(h.failedExecution); duplicate.name += '-duplicate'; h.providerExecutions.push(duplicate) },
    h => { const extra = structuredClone(h.failedExecution); extra.name += '-later-unbound'; extra.createTime = '2026-10-03T00:10:00Z'; extra.startTime = '2026-10-03T00:10:01Z'; extra.completionTime = '2026-10-03T00:10:30Z'; extra.template.containers[0].args = ['--bundle-ref', 'unbound']; h.providerExecutions.push(extra) },
    h => { h.failedExecution.template.volumes = []; h.failedExecution.template.containers[0].volumeMounts = [] },
    h => { h.failedExecution.template.volumes = [{ name: 'cloudsql', cloudSqlInstance: { instances: ['jenfu-platform-prod:asia-east1:jenfu-platform-prod-pg'] } }] },
    h => { h.staticJob.template.template.volumes[0].cloudSqlInstance.instances = ['other:region:database'] },
    h => { h.readbackExecutions.at(-1).template.volumes = []; h.readbackExecutions.at(-1).template.containers[0].volumeMounts = [] },
    h => { h.service.scaling = { scalingMode: 'AUTOMATIC', maxInstanceCount: 1 } },
  ]
  for (const mutate of mutations) {
    const h = await reconciledMigrationAbortFixture(); mutate(h)
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /DEV121_PREACTIVATION_CONTINUATION_INVALID|HASH|RD_READBACK|DEV121_PRINCIPAL_RECOVERY_INVALID|MISSING/u)
    assert.equal(h.calls.puts, 0)
  }
})

test('post-abort reconciliation rejects a native receipt outside its provider execution window', async () => {
  for (const nativeTiming of ['before-provider', 'after-provider']) {
    const h = await reconciledMigrationAbortFixture({ nativeTiming })
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
    assert.equal(h.calls.puts, 0)
  }
})

test('reconciled retry validates the exact fence before prepare can publish or reach a paid build', async () => {
  const h = await reconciledMigrationAbortFixture()
  const next = await ordinaryNextRelease(h, h.continuation)
  const writesBefore = h.calls.puts
  h.objects.delete(h.continuation.principalOnlyFenceRef.uri)
  await assert.rejects(executeOwnerStage(next.input), /MISSING|PREPARE_MIGRATION_FENCE_INVALID/u)
  assert.equal(h.calls.puts, writesBefore)
})

test('sealed postbuild abort rejects incomplete joins, migration evidence, overlap and matching later executions', async () => {
  const mutations = [
    h => h.objects.delete(h.failed.paths.build),
    h => h.objects.delete(h.failed.paths.deployment),
    h => h.put(h.failed.paths.migrate, { status: 'unexpected' }),
    h => h.put(h.failed.paths.migrate.replace('.json', '-submission-intent.json'), { status: 'SUBMISSION_INTENT' }),
    h => { const value = structuredClone(h.objects.get(h.failed.paths.deployment).value); value.buildReceiptRef = h.failed.lock.ref; h.put(h.failed.paths.deployment, value) },
    h => { h.laterDiagnostic.createTime = '2026-10-02T00:02:00Z'; h.laterDiagnostic.completionTime = '2026-10-02T00:03:00Z' },
    h => { h.laterDiagnostic.template.containers[0].args.push(h.failed.intent.sourceRevision) },
  ]
  for (const mutate of mutations) {
    const h = await sealedPostbuildAbortFixture(); mutate(h)
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /DEV121_PREACTIVATION_CONTINUATION_INVALID|MISSING/u)
    assert.equal(h.calls.puts, 0)
  }
})

test('B28 partial abort rejects unknown/cardinality/source/image/build and submission evidence before writes', async () => {
  const mutations = [
    h => { h.partialBuild.status = 'WORKING' }, h => { h.partialBuild.id = 'wrong' }, h => { h.partialBuild.tags = ['other'] },
    h => { h.partialBuild.serviceAccount = 'sibling' }, h => { h.partialBuild.results.images[0].digest = 'sha256:'+'f'.repeat(64) },
    h => { h.partialBuild.source.storageSource.generation = '99' }, h => { h.partialBuild.options.requestedVerifyOption = 'NOT_VERIFIED' },
    h => h.objects.delete(h.failed.paths.sbom), h => h.objects.delete(h.failed.paths.scan),
    h => h.put(h.failed.paths.sbom, { ...h.objects.get(h.failed.paths.sbom).value, sourceRevision: 'f'.repeat(40) }),
    h => h.put(h.failed.paths.scan, { ...h.objects.get(h.failed.paths.scan).value, artifactDigest: h.anchor.image }),
    h => h.put(h.failed.paths.migrate.replace('.json','-submission-intent.json'), { status: 'SUBMISSION_INTENT' }),
    h => { const request = h.transport.request; h.transport.request = (url, ...args) => url.includes('/builds?filter=') ? { builds: [h.partialBuild], nextPageToken: 'more' } : request(url,...args) },
    h => { const request = h.transport.request; h.transport.request = (url, ...args) => url.includes('/builds?filter=') ? { builds: [h.partialBuild,h.partialBuild] } : request(url,...args) },
    h => { const request = h.transport.request; h.transport.request = (url, ...args) => url.includes('/builds?filter=') ? Promise.reject(Object.assign(Error('DENIED'),{code:'DENIED'})) : request(url,...args) },
  ]
  for (const mutate of mutations) { const h = await unpublishedAbortFixture(); mutate(h); await assert.rejects(readPreActivationAbortContinuation(h.helperInput)); assert.equal(h.calls.puts, 0) }
})

test('B28 partial abort rechecks migration execution pages and rejects active, new, unknown, matching, duplicate and incomplete results', async () => {
  const old = { name: 'projects/jenfu-platform-prod/locations/asia-east1/jobs/ai-pdm-prod-migration-runner/executions/old',
    createTime: '2026-09-30T00:00:00Z', completionTime: '2026-09-30T00:01:00Z',
    conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }], template: { containers: [{ args: [] }] } }
  for (const response of [null, { executions: {} }, { executions: [{ ...old, completionTime: null }] },
    { executions: [{ ...old, createTime: '2026-10-01T00:01:00Z' }] }, { executions: [old,old] },
    { executions: [old], nextPageToken: 'loop' }, { executions: [{ ...old, name: 'sibling' }] },
    { executions: [{ ...old, template: { containers: [{ args: ['--source-revision', 'a'.repeat(40)] }] } }] }]) {
    const h = await unpublishedAbortFixture(), request = h.transport.request
    h.transport.request = (url,...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')
      ? response === null ? Promise.reject(Error('UNKNOWN')) : response : request(url,...args)
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput)); assert.equal(h.calls.puts, 0)
  }
  const h = await unpublishedAbortFixture(), request = h.transport.request
  let pages = 0
  h.transport.request = (url,...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')
    ? (++pages === 1 ? { executions: [old], nextPageToken: 'last' } : {}) : request(url,...args)
  await readPreActivationAbortContinuation(h.helperInput); assert.equal(pages, 2)
  delete h.ownerRun.createdAt
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput))
})

test('B28 inherited basis joins exact authorization/readiness and sealed predecessor instead of promoting an aborted anchor', async () => {
  for (const scenario of ['auth', 'ready', 'prior-seal', 'prior-build', 'prior-run', 'basis-anchor']) {
    const h = await unpublishedAbortFixture(true)
    if (scenario === 'auth' || scenario === 'ready') {
      const key = scenario === 'auth' ? 'authorizationPolicyRef' : 'readinessReceiptRef', ref = h.failed.intent[key]
      h.put(ref.uri, { status: 'PASS' })
    } else if (scenario === 'prior-seal') { const row = h.objects.get(h.prior.paths.terminal); h.put(row.ref.uri, { ...row.value, receiptSha256: 'f'.repeat(64) }) }
    else if (scenario === 'prior-build') h.put(h.prior.paths.provenance, { arbitrary: 'present' })
    else if (scenario === 'prior-run') h.transport.readOwnerRun = async () => h.ownerRun
    else {
      const row = h.objects.get(h.failed.paths.prepare), { receiptSha256, ...core } = structuredClone(row.value)
      core.facts.preActivationAbortBasis.releasedIntentRef = h.prior.intentRow.ref
      h.put(row.ref.uri, { ...core, receiptSha256: sha256(canonicalize(core)) })
    }
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput)); assert.equal(h.calls.puts, 0)
  }
})


async function inheritedOrdinaryAbortFixture() {
  const h = await unpublishedAbortFixture(true)
  const unpublished = h.failed, zero = h.prior
  const priorRun = { id: '42', status: 'completed', conclusion: 'failure', event: 'workflow_dispatch', headSha: zero.intent.sourceRevision,
    createdAt: '2026-09-30T00:00:00Z', updatedAt: '2026-09-30T00:05:00Z' }
  const unpublishedRun = structuredClone(h.ownerRun)
  h.transport.readOwnerRun = async (_p, ref) => ref.endsWith('/42') ? priorRun : unpublishedRun
  const basis = (await readPreActivationAbortContinuation(h.helperInput)).authorityBasis
  const f = h.release({ source: 'f'.repeat(40), releaseId: 'DEV122-B31-FORWARD-ABORT', revision: 'ai-pdm-prod-333333333333',
    previous: previousRevision, imageDigit: 'f', anchorRef: unpublished.intentRow.ref, preActivationAbortBasis: basis })
  const bundle = h.put(`gs://${bucket}/source/migration-bundles/${f.intent.sourceRevision}/${f.intent.migrationManifestSha256}.json`, { bundle: true })
  const deployment = h.put(f.paths.deployment, { ...h.objects.get(f.paths.deployment).value, migrationRunnerDigest, migrationBundleRef: bundle.ref })
  const { receiptSha256: _seal, ...migrationCore } = h.objects.get(f.paths.migrate).value
  const migration = h.put(f.paths.migrate, { ...migrationCore, executionName: 'ai-pdm-prod-migration-runner-current',
    startedAt: '2026-10-02T00:02:00Z', completedAt: '2026-10-02T00:03:00Z', receiptSha256: sha256(canonicalize({ ...migrationCore,
      executionName: 'ai-pdm-prod-migration-runner-current', startedAt: '2026-10-02T00:02:00Z', completedAt: '2026-10-02T00:03:00Z' })) })
  const migrationAdmission = h.put(f.paths.migrationAdmission, stageReceipt({ profile: h.profile, intent: f.intent, stage: 'migrate',
    previousReceiptRef: deployment.ref, facts: { migrationReceiptRef: migration.ref, disposition: 'FORWARD_APPLIED',
      sourceRevision: f.intent.sourceRevision, manifestSha256: f.intent.migrationManifestSha256 }, observedAt: '2026-10-02T00:03:10Z' }))
  const candidate = f.seal('candidate', { ...h.objects.get(f.paths.candidate).value.facts, migrationReceiptRef: migration.ref,
    migrationAdmissionRef: migrationAdmission.ref, deploymentCapsuleRef: deployment.ref }, migrationAdmission.ref)
  const entry = f.seal('entrypoint', h.objects.get(f.paths.entrypoint).value.facts, candidate.ref)
  const rollbackFacts = { ...h.objects.get(f.paths.rollback).value.facts,
    migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migration.ref }
  const rollback = f.seal('rollback', rollbackFacts, entry.ref)
  const terminalFacts = { ...h.objects.get(f.paths.terminal).value.facts,
    migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migration.ref }
  f.seal('terminal', terminalFacts, rollback.ref)
  const currentRun = { ...unpublishedRun, id: '44', headSha: f.intent.sourceRevision, createdAt: '2026-10-02T00:00:00Z', updatedAt: '2026-10-02T00:05:00Z' }
  Object.assign(h.controlCore, { releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, sourceLockSha256: f.lock.ref.sha256,
    ownerRunRef: 'https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/44', candidateRevision: f.revision,
    inputFingerprint: sha256(canonicalize({ ownerApplicationId: 'ai-pdm', releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, releaseIntentSha256: f.intentRow.ref.sha256 })) })
  h.control()
  h.transport.readOwnerRun = async (_p, ref) => ref.endsWith('/42') ? priorRun : ref.endsWith('/43') ? unpublishedRun : currentRun
  const execution = { name: 'projects/jenfu-platform-prod/locations/asia-east1/jobs/ai-pdm-prod-migration-runner/executions/ai-pdm-prod-migration-runner-current',
    createTime: '2026-10-02T00:01:00Z', completionTime: '2026-10-02T00:04:00Z', succeededCount: 1,
    conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }], template: { containers: [{ name: 'migration', image: migrationRunnerDigest,
      args: ['--bundle-ref', bundle.ref.uri, '--bundle-sha256', bundle.ref.sha256, '--source-revision', f.intent.sourceRevision, '--output-ref', f.paths.migrate] }] } }
  const request = h.transport.request
  h.transport.request = (url, ...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?') ? { executions: [execution] } : request(url, ...args)
  h.failed = f; h.helperInput.baselineIntentRef = f.intentRow.ref
  return { ...h, unpublished, zero, basis, priorRun, unpublishedRun, currentRun, execution }
}

test('B31 ordinary forward abort inherits only the sealed unpublished and zero-build lineage, cold/warm and next prepare', async () => {
  const h = await inheritedOrdinaryAbortFixture(), control = h.objects.get(`gs://${bucket}/control/active.json`).bytes
  await runAiPdmEvidenceContext(createAiPdmEvidenceContext(), async () => {
    const cold = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
    const warm = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
    assert.deepEqual(warm, cold)
    assert.equal(cold.authorityBasis.failedProof.disposition, 'migration_only')
    assert.deepEqual(cold.authorityBasis.releasedIntentRef, h.anchor.intentRow.ref)
    assert.deepEqual(cold.authorityBasis.releasedProof, h.basis.releasedProof)
    assert.equal(cold.authorityBasis.schemaVersion, 'ai-pdm.principal-ordinary-abort-basis.v1')
  })
  assert.equal(h.calls.puts, 0)
  const next = await ordinaryNextRelease(h), prepared = await executeOwnerStage(next.input)
  assert.deepEqual((await executeOwnerStage(next.input)).ref, prepared.ref)
  assert.deepEqual(prepared.value.facts.preActivationAbortBasis.releasedIntentRef, h.anchor.intentRow.ref)
  assert.deepEqual(h.objects.get(`gs://${bucket}/control/active.json`).bytes, control)
})


test('B31 inherited resolver rejects sealed lineage, source, owner, partial build, absence and retained snapshot drift without writes', async () => {
  const cases = [
    ['prior seal', h => { const row = h.objects.get(h.unpublished.paths.terminal); h.put(row.ref.uri, { ...row.value, receiptSha256: '0'.repeat(64) }) }],
    ['zero seal', h => { const row = h.objects.get(h.zero.paths.rollback); h.put(row.ref.uri, { ...row.value, receiptSha256: '0'.repeat(64) }) }],
    ['prior lock', h => h.put(h.unpublished.lock.ref.uri, { ...h.unpublished.lock.value, clean: false })],
    ['zero lock', h => h.put(h.zero.lock.ref.uri, { ...h.zero.lock.value, sourceRevision: '0'.repeat(40) })],
    ['current authorization', h => { const ref = h.failed.intent.authorizationPolicyRef; h.put(ref.uri, { status: 'PASS' }) }],
    ['prior authorization', h => { const ref = h.unpublished.intent.authorizationPolicyRef; h.put(ref.uri, { status: 'PASS' }) }],
    ['partial build image', h => { h.partialBuild.results.images[0].digest = 'sha256:'+'0'.repeat(64) }],
    ['partial finish outside owner', h => { h.partialBuild.finishTime = '2026-10-02T00:00:00Z' }],
    ['prior owner', h => { h.unpublishedRun.headSha = '0'.repeat(40) }],
    ['zero owner', h => { h.priorRun.status = 'in_progress' }],
    ['prior future owner', h => { h.unpublishedRun.updatedAt = '2999-01-01T00:00:00Z' }],
    ['overlapping owner windows', h => { h.unpublishedRun.updatedAt = h.currentRun.createdAt }],
    ['prior build present', h => h.put(h.unpublished.paths.build, { unexpected: true })],
    ['zero build present', h => h.put(h.zero.paths.provenance, { unexpected: true })],
    ['prior submission present', h => h.put(h.unpublished.paths.migrate.replace('.json', '-submission-intent.json'), { unexpected: true })],
    ['zero submission present', h => h.put(h.zero.paths.migrate.replace('.json', '-submission-intent.json'), { unexpected: true })],
    ['retained traffic', h => { h.service.traffic = [{ revision: h.failed.revision, percent: 100 }] }],
    ['retained environment', h => { h.revisions.get(previousRevision).containers[0].env.push({ name: 'DRIFT', value: 'x' }) }],
    ['unknown absence', h => { const read = h.transport.readBytes; h.transport.readBytes = (uri, opts) => uri === h.unpublished.paths.build ? Promise.reject(Object.assign(Error('UNKNOWN'), { code: 'OUTCOME_UNKNOWN' })) : read.call(h.transport, uri, opts) }],
    ['copied released proof metadata', h => { const original = h.transport.readOwnerSourceProof; h.transport.readOwnerSourceProof = async input => {
      const row = await original(input); return row.proof.disposition === 'released' ? { ...row, proof: { ...row.proof, prepare: { ...row.proof.prepare, generation: '999' } } } : row } }],
  ]
  for (const [name, mutate] of cases) {
    const h = await inheritedOrdinaryAbortFixture(); mutate(h)
    await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }), undefined, name)
    assert.equal(h.calls.puts, 0, name)
  }
})

test('B31 historical LIST requires the exact sealed current execution and rejects unknown, active, duplicate, window, args, image and count drift', async () => {
  const cases = [
    ['not found', h => ({})], ['unknown list', h => ({ unknown: true })], ['malformed list', h => ({ executions: {} })],
    ['unknown page', h => ({ executions: [h.execution], nextPageToken: 'repeat' })],
    ['duplicate row', h => ({ executions: [h.execution, h.execution] })],
    ['extra later execution', h => ({ executions: [h.execution, { ...h.execution, name: h.execution.name+'x' }] })],
    ...['name', 'completion', 'reconciling', 'conditions', 'source', 'output', 'bundle', 'runner', 'succeeded', 'failed', 'null count', 'running', 'taskCount', 'malformed args', 'duplicate flag', 'prior window', 'prior source', 'prior flag=value', 'receipt containment'].map(kind => [kind, h => {
      const row = structuredClone(h.execution), container = row.template.containers[0]
      if (kind === 'name') row.name += '/other'
      if (kind === 'completion') row.completionTime = 'invalid'
      if (kind === 'reconciling') row.reconciling = true
      if (kind === 'conditions') row.conditions.push(row.conditions[0])
      if (kind === 'source') container.args[5] = '0'.repeat(40)
      if (kind === 'output') container.args[7] = h.unpublished.paths.migrate
      if (kind === 'bundle') container.args[1] += 'other'
      if (kind === 'runner') container.image = h.anchor.image
      if (kind === 'succeeded') row.succeededCount = '1'
      if (kind === 'failed') row.failedCount = 1
      if (kind === 'null count') row.failedCount = null
      if (kind === 'running') row.runningCount = 1
      if (kind === 'taskCount') row.taskCount = 2
      if (kind === 'malformed args') container.args = ['--source-revision']
      if (kind === 'duplicate flag') container.args.push('--output-ref', h.failed.paths.migrate)
      if (kind === 'prior window') Object.assign(row, { createTime: '2026-10-01T00:01:00Z', completionTime: '2026-10-01T00:04:00Z' })
      if (kind === 'prior source') container.args[5] = h.unpublished.intent.sourceRevision
      if (kind === 'prior flag=value') container.args = [`--source-revision=${h.unpublished.intent.sourceRevision}`, `--output-ref=${h.unpublished.paths.migrate}`]
      if (kind === 'receipt containment') row.createTime = '2026-10-02T00:02:01Z'
      return { executions: [row] }
    }]),
  ]
  for (const [name, response] of cases) {
    const h = await inheritedOrdinaryAbortFixture(), request = h.transport.request
    h.transport.request = (url, ...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?') ? response(h) : request(url, ...args)
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput), undefined, name); assert.equal(h.calls.puts, 0)
  }
  const h = await inheritedOrdinaryAbortFixture(), request = h.transport.request
  const old = structuredClone(h.execution)
  old.name = old.name.replace('-current', '-prior'); old.createTime = '2026-09-29T00:00:00Z'; old.completionTime = '2026-09-29T00:01:00Z'
  old.template.containers[0].args = [`--source-revision=${h.anchor.intent.sourceRevision}`, `--output-ref=${h.anchor.paths.migrate}`]
  let queries = 0
  h.transport.request = (url, ...args) => {
    if (!url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')) return request(url, ...args)
    queries++; return new URL(url).searchParams.has('pageToken') ? { executions: [old] } : { executions: [h.execution], nextPageToken: 'last' }
  }
  await readPreActivationAbortContinuation(h.helperInput); assert.equal(queries, 4)
  let calls = 0
  h.transport.request = (url, ...args) => !url.includes('/jobs/ai-pdm-prod-migration-runner/executions?') ? request(url, ...args)
    : { executions: ++calls === 1 ? [h.execution, old] : [h.execution] }
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /CONTINUATION_INVALID/)
  h.transport.request = (url, ...args) => !url.includes('/jobs/ai-pdm-prod-migration-runner/executions?') ? request(url, ...args) : { executions: [h.execution, old] }
  for (const [field, value] of [['runningCount', 1], ['failedCount', null], ['cancelledCount', '0'], ['succeededCount', -1]]) {
    old[field] = value
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput))
    delete old[field]
  }
  for (const args of [['--unknown-migration-option', 'unused'], ['--unknown-migration-option=unused']]) {
    old.template.containers[0].args.push(...args)
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /CONTINUATION_INVALID/)
    old.template.containers[0].args.splice(-args.length)
  }
  assert.equal(h.calls.puts, 0)
})

test('B31 fixed inherited opaque branch retains depth-eight and cycle rejection', async () => {
  const h = await inheritedOrdinaryAbortFixture()
  const readAtDepth = depth => runAiPdmEvidenceContext(createAiPdmEvidenceContext(), async () => {
    const walk = (handle, n) => runAiPdmEvidenceContext(handle, () => n === depth ? readPreActivationAbortContinuation(h.helperInput)
      : walk(descendAiPdmEvidenceContext(handle, { uri: `gs://${bucket}/receipts/B31-prefix-${n}.json`, sha256: 'a'.repeat(64) }, true), n + 1))
    return walk(createAiPdmEvidenceContext(), 0)
  })
  await readAtDepth(4)
  await assert.rejects(readAtDepth(5), /GRAPH_DEPTH_INVALID/)
  await runAiPdmEvidenceContext(createAiPdmEvidenceContext(), async () => {
    const child = descendAiPdmEvidenceContext(createAiPdmEvidenceContext(), h.unpublished.intentRow.ref, true)
    await runAiPdmEvidenceContext(child, () => assert.rejects(readPreActivationAbortContinuation(h.helperInput), /GRAPH_CYCLE_OR_HASH_CONFLICT/))
  })
  assert.equal(h.calls.puts, 0)
})

// Two distinct completed owner attempts retain their own Build and migration
// evidence; neither failed capsule becomes the serving RELEASED anchor.
async function decisionOrdinaryAbortFixture() {
  const h = await inheritedOrdinaryAbortFixture()
  const ordinary = h.failed, ordinaryRun = h.currentRun, ordinaryExecution = h.execution
  const ordinaryBasis = (await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })).authorityBasis
  const f = h.release({ source: 'c'.repeat(40), releaseId: 'DEV122-B32-DECISION-ABORT', revision: 'ai-pdm-prod-444444444444',
    previous: previousRevision, imageDigit: '1', anchorRef: ordinary.intentRow.ref, preActivationAbortBasis: ordinaryBasis })
  const bundle = h.put(`gs://${bucket}/source/migration-bundles/${f.intent.sourceRevision}/${f.intent.migrationManifestSha256}.json`, { bundle: 'second-native-attempt' })
  const deployment = h.put(f.paths.deployment, { ...h.objects.get(f.paths.deployment).value, migrationRunnerDigest, migrationBundleRef: bundle.ref })
  const { receiptSha256: _seal, ...originalMigration } = h.objects.get(f.paths.migrate).value
  const core = { ...originalMigration, executionName: 'ai-pdm-prod-migration-runner-second', startedAt: '2026-10-03T00:02:00Z', completedAt: '2026-10-03T00:03:00Z' }
  const migration = h.put(f.paths.migrate, { ...core, receiptSha256: sha256(canonicalize(core)) })
  const migrationAdmission = h.put(f.paths.migrationAdmission, stageReceipt({ profile: h.profile, intent: f.intent, stage: 'migrate',
    previousReceiptRef: deployment.ref, facts: { migrationReceiptRef: migration.ref, disposition: 'FORWARD_APPLIED',
      sourceRevision: f.intent.sourceRevision, manifestSha256: f.intent.migrationManifestSha256 }, observedAt: '2026-10-03T00:03:10Z' }))
  const candidate = f.seal('candidate', { ...h.objects.get(f.paths.candidate).value.facts, migrationReceiptRef: migration.ref,
    migrationAdmissionRef: migrationAdmission.ref, deploymentCapsuleRef: deployment.ref,
    tagUri: candidateOrigin, tag: candidateTag }, migrationAdmission.ref)
  const entry = f.seal('entrypoint', h.objects.get(f.paths.entrypoint).value.facts, candidate.ref)
  const smoke = { ...structuredClone(h.objects.get(h.anchor.paths.verify).value.facts.smoke), candidateRevision: f.revision,
    artifactDigest: f.image, origin: candidateOrigin }
  const optionalSeal = (stage, facts, previousReceiptRef) => h.put(f.paths[stage], stageReceipt({ profile: h.profile, intent: f.intent, stage, facts, previousReceiptRef, observedAt: '2026-10-03T00:04:00Z' }))
  const verify = optionalSeal('verify', { candidateRevision: f.revision, artifactDigest: f.image, candidateReceiptRef: candidate.ref,
    entrypointReceiptRef: entry.ref, tagUri: candidateOrigin, providerTagUri: candidateOrigin, sideEffects: h.profile.sideEffects, smoke }, entry.ref)
  const decision = optionalSeal('decision', { candidateRevision: f.revision, artifactDigest: f.image, decision: 'GO', remainingHumanAction: 0, verifyReceiptRef: verify.ref }, verify.ref)
  const rollbackFacts = { ...h.objects.get(f.paths.rollback).value.facts,
    migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migration.ref }
  const rollback = f.seal('rollback', rollbackFacts, entry.ref)
  const terminalFacts = { ...h.objects.get(f.paths.terminal).value.facts,
    migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migration.ref }
  f.seal('terminal', terminalFacts, rollback.ref)
  const currentRun = { ...ordinaryRun, id: '45', headSha: f.intent.sourceRevision, createdAt: '2026-10-03T00:00:00Z', updatedAt: '2026-10-03T00:05:00Z' }
  Object.assign(h.controlCore, { releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, sourceLockSha256: f.lock.ref.sha256,
    ownerRunRef: 'https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/45', candidateRevision: f.revision,
    inputFingerprint: sha256(canonicalize({ ownerApplicationId: 'ai-pdm', releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, releaseIntentSha256: f.intentRow.ref.sha256 })) })
  h.control()
  h.transport.readOwnerRun = async (_p, ref) => ref.endsWith('/42') ? h.priorRun : ref.endsWith('/43') ? h.unpublishedRun : ref.endsWith('/44') ? ordinaryRun : currentRun
  const execution = { name: 'projects/jenfu-platform-prod/locations/asia-east1/jobs/ai-pdm-prod-migration-runner/executions/'+core.executionName,
    createTime: '2026-10-03T00:01:00Z', completionTime: '2026-10-03T00:04:00Z', succeededCount: 1,
    conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }], template: { containers: [{ name: 'migration', image: migrationRunnerDigest,
      args: ['--bundle-ref', bundle.ref.uri, '--bundle-sha256', bundle.ref.sha256, '--source-revision', f.intent.sourceRevision, '--output-ref', f.paths.migrate] }] } }
  const request = h.transport.request, executions = [ordinaryExecution, execution]
  h.transport.request = (url, ...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?') ? { executions } : request(url, ...args)
  h.failed = f; h.helperInput.baselineIntentRef = f.intentRow.ref
  return { ...h, ordinary, ordinaryRun, ordinaryBasis, ordinaryExecution, currentRun, execution, executions, verify, decision }
}

async function legacyDirectOrdinaryAbortFixture() {
  const h = ordinaryAbortFixture()
  h.profile.migrations = { jobName: 'ai-pdm-prod-migration-runner', ledger: 'ai_pdm_core.schema_migrations', migrationBootstrap: true, principalContractLedgerFloor: 35 }
  const prior = h.failed
  const priorRun = { id: '42', status: 'completed', conclusion: 'failure', event: 'workflow_dispatch', headSha: prior.intent.sourceRevision,
    createdAt: '2026-09-30T00:00:00Z', updatedAt: '2026-09-30T00:05:00Z' }
  h.ownerRun.id = priorRun.id; h.ownerRun.headSha = priorRun.headSha
  h.ownerRun.createdAt = priorRun.createdAt; h.ownerRun.updatedAt = priorRun.updatedAt
  const priorBasis = (await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })).authorityBasis
  const f = h.release({ source: 'c'.repeat(40), releaseId: 'DEV122-LEGACY-DIRECT-ABORT', revision: 'ai-pdm-prod-444444444444',
    previous: previousRevision, imageDigit: '1', anchorRef: prior.intentRow.ref, preActivationAbortBasis: priorBasis })
  const { receiptSha256: _seal, ...originalMigration } = h.objects.get(f.paths.migrate).value
  const migrationCore = { ...originalMigration, executionName: 'ai-pdm-prod-migration-runner-cccccccccccc', startedAt: '2026-10-02T00:02:00Z', completedAt: '2026-10-02T00:03:00Z' }
  const migration = h.put(f.paths.migrate, { ...migrationCore, receiptSha256: sha256(canonicalize(migrationCore)) })
  const migrationAdmission = h.put(f.paths.migrationAdmission, stageReceipt({ profile: h.profile, intent: f.intent, stage: 'migrate',
    previousReceiptRef: h.objects.get(f.paths.deployment).ref, facts: { migrationReceiptRef: migration.ref, disposition: 'FORWARD_APPLIED',
      sourceRevision: f.intent.sourceRevision, manifestSha256: f.intent.migrationManifestSha256 }, observedAt: '2026-10-02T00:03:10Z' }))
  const candidate = f.seal('candidate', { ...h.objects.get(f.paths.candidate).value.facts, migrationReceiptRef: migration.ref,
    migrationAdmissionRef: migrationAdmission.ref, deploymentCapsuleRef: h.objects.get(f.paths.deployment).ref,
    tagUri: candidateOrigin, tag: candidateTag }, migrationAdmission.ref)
  const entry = f.seal('entrypoint', h.objects.get(f.paths.entrypoint).value.facts, candidate.ref)
  const smoke = { ...structuredClone(h.objects.get(h.anchor.paths.verify).value.facts.smoke), candidateRevision: f.revision,
    artifactDigest: f.image, origin: candidateOrigin }
  const verify = h.put(f.paths.verify, stageReceipt({ profile: h.profile, intent: f.intent, stage: 'verify', previousReceiptRef: entry.ref,
    facts: { candidateRevision: f.revision, artifactDigest: f.image, candidateReceiptRef: candidate.ref, entrypointReceiptRef: entry.ref,
      tagUri: candidateOrigin, providerTagUri: candidateOrigin, sideEffects: h.profile.sideEffects, smoke }, observedAt: '2026-10-02T00:04:00Z' }))
  const decision = h.put(f.paths.decision, stageReceipt({ profile: h.profile, intent: f.intent, stage: 'decision', previousReceiptRef: verify.ref,
    facts: { candidateRevision: f.revision, artifactDigest: f.image, decision: 'GO', remainingHumanAction: 0, verifyReceiptRef: verify.ref }, observedAt: '2026-10-02T00:04:10Z' }))
  const rollbackFacts = { ...h.objects.get(f.paths.rollback).value.facts, migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migration.ref }
  const rollback = f.seal('rollback', rollbackFacts, entry.ref)
  const terminalFacts = { ...h.objects.get(f.paths.terminal).value.facts, migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migration.ref }
  f.seal('terminal', terminalFacts, rollback.ref)
  const currentRun = { id: '45', status: 'completed', conclusion: 'failure', event: 'workflow_dispatch', headSha: f.intent.sourceRevision,
    createdAt: '2026-10-02T00:00:00Z', updatedAt: '2026-10-02T00:05:00Z' }
  Object.assign(h.controlCore, { releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, sourceLockSha256: f.lock.ref.sha256,
    ownerRunRef: 'https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/45', candidateRevision: f.revision,
    inputFingerprint: sha256(canonicalize({ ownerApplicationId: 'ai-pdm', releaseId: f.intent.releaseId, sourceRevision: f.intent.sourceRevision, releaseIntentSha256: f.intentRow.ref.sha256 })) })
  h.control()
  h.transport.readOwnerRun = async (_p, ref) => ref.endsWith('/42') ? priorRun : currentRun
  const executionFor = (intent, paths, deployment, executionName, createdAt, completedAt) => ({
    name: `projects/jenfu-platform-prod/locations/asia-east1/jobs/ai-pdm-prod-migration-runner/executions/${executionName}`,
    createTime: createdAt, completionTime: completedAt, succeededCount: 1, failedCount: 0, cancelledCount: 0, runningCount: 0, taskCount: 1,
    conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }],
    template: { containers: [{ name: 'migration', image: deployment.value.migrationRunnerDigest, args: [
      '--bundle-ref', deployment.value.migrationBundleRef.uri, '--bundle-sha256', deployment.value.migrationBundleRef.sha256,
      '--source-revision', intent.sourceRevision, '--output-ref', paths.migrate,
    ] }] },
  })
  const priorExecution = executionFor(prior.intent, prior.paths, h.objects.get(prior.paths.deployment), prior.migration.value.executionName,
    '2026-09-30T00:01:00Z', '2026-09-30T00:04:00Z')
  const currentExecution = executionFor(f.intent, f.paths, h.objects.get(f.paths.deployment), migrationCore.executionName,
    '2026-10-02T00:01:00Z', '2026-10-02T00:04:00Z')
  const request = h.transport.request
  h.transport.request = (url, ...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')
    ? { executions: [priorExecution, currentExecution] } : request(url, ...args)
  h.failed = f; h.helperInput.baselineIntentRef = f.intentRow.ref
  return { ...h, prior, priorBasis, priorRun, currentRun, currentExecution, priorExecution, verify, decision }
}

test('B32 fixed ordinary predecessor retains native released anchor, sealed GO and two completed migrations cold/warm/next prepare', async () => {
  const h = await decisionOrdinaryAbortFixture(), control = h.objects.get(`gs://${bucket}/control/active.json`).bytes
  await runAiPdmEvidenceContext(createAiPdmEvidenceContext(), async () => {
    const cold = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
    const warm = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
    assert.deepEqual(warm, cold)
    assert.deepEqual(cold.authorityBasis.releasedIntentRef, h.anchor.intentRow.ref)
    assert.deepEqual(cold.authorityBasis.releasedProof, h.ordinaryBasis.releasedProof)
    assert.equal(cold.authorityBasis.failedProof.disposition, 'migration_only')
    assert.deepEqual(cold.authorityBasis.stageRefs.verify, h.verify.ref)
    assert.deepEqual(cold.authorityBasis.stageRefs.decision, h.decision.ref)
    assert.deepEqual(cold.authorityBasis.failedIntentRef, h.failed.intentRow.ref)
  })
  assert.equal(h.calls.puts, 0)
  const next = await ordinaryNextRelease(h), prepared = await executeOwnerStage(next.input)
  assert.deepEqual((await executeOwnerStage(next.input)).ref, prepared.ref)
  assert.deepEqual(prepared.value.facts.preActivationAbortBasis.stageRefs.decision, h.decision.ref)
  assert.deepEqual(h.objects.get(`gs://${bucket}/control/active.json`).bytes, control)
})

test('legacy direct ordinary forward-applied predecessor retains only its named released anchor and exact two-execution history', async () => {
  const h = await legacyDirectOrdinaryAbortFixture(), before = h.objects.get(`gs://${bucket}/control/active.json`).bytes
  const cold = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  const warm = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.deepEqual(warm, cold)
  assert.deepEqual(cold.authorityBasis.releasedIntentRef, h.anchor.intentRow.ref)
  assert.deepEqual(cold.authorityBasis.failedIntentRef, h.failed.intentRow.ref)
  assert.equal(cold.authorityBasis.failedProof.disposition, 'migration_only')
  assert.equal(h.calls.puts, 0)
  assert.deepEqual(h.objects.get(`gs://${bucket}/control/active.json`).bytes, before)
})

test('legacy direct ordinary predecessor rejects an extra or unbound migration execution before publication', async () => {
  const h = await legacyDirectOrdinaryAbortFixture()
  h.transport.request = url => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')
    ? { executions: [h.priorExecution, h.currentExecution, { ...h.currentExecution, name: h.currentExecution.name + '-extra' }] } : {}
  await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }), /DEV121_PREACTIVATION_CONTINUATION_INVALID/u)
  assert.equal(h.calls.puts, 0)
})

test('B32 fixed ordinary predecessor rejects verified GO, native history and retained boundary drift without publication', async () => {
  const reseal = (h, stage, mutate) => { const row = h.objects.get(h.failed.paths[stage]); const { receiptSha256, ...core } = structuredClone(row.value); mutate(core); h.put(row.ref.uri, { ...core, receiptSha256: sha256(canonicalize(core)) }) }
  const cases = [
    ['missing verify', h => h.objects.delete(h.failed.paths.verify)],
    ['bad verify seal', h => h.put(h.failed.paths.verify, { ...h.verify.value, receiptSha256: '0'.repeat(64) })],
    ['bad decision seal', h => h.put(h.failed.paths.decision, { ...h.decision.value, receiptSha256: '0'.repeat(64) })],
    ['decision non-GO', h => reseal(h, 'decision', c => { c.facts.decision = 'NO_GO' })],
    ['human action', h => reseal(h, 'decision', c => { c.facts.remainingHumanAction = 1 })],
    ['decision wrong prior', h => reseal(h, 'decision', c => { c.previousReceiptRef = h.verify.ref.uri })],
    ['decision wrong verify', h => reseal(h, 'decision', c => { c.facts.verifyReceiptRef = h.decision.ref })],
    ['decision wrong candidate', h => reseal(h, 'decision', c => { c.facts.candidateRevision = h.ordinary.revision })],
    ['verify non-PASS', h => reseal(h, 'verify', c => { c.facts.smoke.status = 'FAIL' })],
    ['verify source', h => reseal(h, 'verify', c => { c.sourceRevision = h.ordinary.intent.sourceRevision })],
    ['verify artifact', h => reseal(h, 'verify', c => { c.facts.artifactDigest = h.anchor.image })],
    ['verify entry', h => reseal(h, 'verify', c => { c.facts.entrypointReceiptRef = h.verify.ref })],
    ['verify observations', h => reseal(h, 'verify', c => { c.facts.smoke.observations.find(x => x.id === 'session-revoked').status = 200 })],
    ['enabled effects', h => { h.profile.sideEffects = { email: 'ENABLED' } }],
    ['activated capsule', h => h.put(h.failed.paths.activate, { unexpected: true })],
    ['canonical capsule', h => h.put(h.failed.paths.canonical, { unexpected: true })],
    ['unknown decision', h => { const read = h.transport.readBytes; h.transport.readBytes = (uri, opts) => uri === h.failed.paths.decision ? Promise.reject(Object.assign(Error('UNKNOWN'), { code: 'OUTCOME_UNKNOWN' })) : read.call(h.transport, uri, opts) }],
    ['prior source lock', h => h.put(h.ordinary.lock.ref.uri, { ...h.ordinary.lock.value, clean: false })],
    ['prior authorization', h => h.put(h.ordinary.intent.authorizationPolicyRef.uri, { status: 'PASS' })],
    ['prior native migrate', h => h.put(h.ordinary.paths.migrate, { ...h.objects.get(h.ordinary.paths.migrate).value, sourceRevision: h.failed.intent.sourceRevision })],
    ['prior native candidate', h => h.put(h.ordinary.paths.candidate, { unexpected: true })],
    ['prior activated', h => h.put(h.ordinary.paths.activate, { unexpected: true })],
    ['prior owner head', h => { h.ordinaryRun.headSha = '0'.repeat(40) }],
    ['overlap owners', h => { h.ordinaryRun.updatedAt = h.currentRun.createdAt }],
    ['retained tag', h => { h.service.traffic[0].tag = 'unexpected' }],
  ]
  for (const [name, mutate] of cases) { const h = await decisionOrdinaryAbortFixture(); mutate(h); await assert.rejects(readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true }), undefined, name); assert.equal(h.calls.puts, 0, name) }
})

test('B32 fixed ordinary predecessor requires both exact executions and rejects every unbound later migration', async () => {
  const cases = [
    ['missing prior', h => [h.execution]], ['missing current', h => [h.ordinaryExecution]],
    ['duplicate', h => [...h.executions, h.execution]], ['unbound third', h => [...h.executions, { ...h.execution, name: h.execution.name+'x' }]],
    ...['source','output','image','time','count','active'].map(kind => [kind, h => { const rows = structuredClone(h.executions), row = rows[0];
      if (kind === 'source') row.template.containers[0].args[5] = h.failed.intent.sourceRevision
      if (kind === 'output') row.template.containers[0].args[7] = h.failed.paths.migrate
      if (kind === 'image') row.template.containers[0].image = h.anchor.image
      if (kind === 'time') row.completionTime = h.currentRun.createdAt
      if (kind === 'count') row.failedCount = 1
      if (kind === 'active') row.reconciling = true
      return rows
    }]),
  ]
  for (const [name, rows] of cases) { const h = await decisionOrdinaryAbortFixture(), request = h.transport.request;
    h.transport.request = (url, ...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?') ? { executions: rows(h) } : request(url, ...args)
    await assert.rejects(readPreActivationAbortContinuation(h.helperInput), undefined, name); assert.equal(h.calls.puts, 0, name)
  }
  const h = await decisionOrdinaryAbortFixture(), request = h.transport.request
  let reads = 0
  h.transport.request = (url, ...args) => url.includes('/jobs/ai-pdm-prod-migration-runner/executions?') ? { executions: ++reads === 1 ? h.executions : [h.execution] } : request(url, ...args)
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput)); assert.equal(h.calls.puts, 0)
})

test('B32 fixed ordinary predecessor retains depth-eight, ninth-depth and cycle rejection', async () => {
  const h = await decisionOrdinaryAbortFixture()
  const atDepth = depth => runAiPdmEvidenceContext(createAiPdmEvidenceContext(), async () => {
    const walk = (handle, n) => runAiPdmEvidenceContext(handle, () => n === depth ? readPreActivationAbortContinuation(h.helperInput)
      : walk(descendAiPdmEvidenceContext(handle, { uri: `gs://${bucket}/receipts/B32-prefix-${n}.json`, sha256: 'a'.repeat(64) }, true), n+1))
    return walk(createAiPdmEvidenceContext(), 0)
  })
  await atDepth(3); await assert.rejects(atDepth(4), /GRAPH_DEPTH_INVALID/)
  await runAiPdmEvidenceContext(createAiPdmEvidenceContext(), async () => {
    const child = descendAiPdmEvidenceContext(createAiPdmEvidenceContext(), h.ordinary.intentRow.ref, true)
    await runAiPdmEvidenceContext(child, () => assert.rejects(readPreActivationAbortContinuation(h.helperInput), /GRAPH_CYCLE_OR_HASH_CONFLICT/))
  })
  assert.equal(h.calls.puts, 0)
})

async function ordinaryArtifactPolicyAbortFixture() {
  const provider = await preparedArtifactPolicyAbortFixture()
  const h = ordinaryPrebuildAbortFixture(), intent = h.failed.intent, paths = h.failed.paths
  h.profile.build = provider.h.profile.build
  h.profile.migrations = { jobName: 'ai-pdm-prod-migration-runner' }
  h.objects.delete(paths.migrationAdmission)
  const sourceUri = `gs://${bucket}/source/releases/${intent.releaseId}/${h.failed.intentRow.ref.sha256}/source.tar.gz`
  const row = provider.h.objects.get(provider.sourceUri)
  h.objects.set(sourceUri, { ...row, ref: { ...row.ref, uri: sourceUri } })
  const build = structuredClone(provider.build), oldTag = provider.build.images[0]
  const tag = `${h.profile.artifact.uri}:release-${intent.sourceRevision}`
  build.source.storageSource.object = sourceUri.slice(`gs://${bucket}/`.length)
  build.sourceProvenance.resolvedStorageSource = structuredClone(build.source.storageSource)
  build.sourceProvenance.fileHashes = { [`${sourceUri}#${provider.sourceGeneration}`]: provider.build.sourceProvenance.fileHashes[`${provider.sourceUri}#${provider.sourceGeneration}`] }
  build.steps[0].args = build.steps[0].args.map(value => value.replaceAll(provider.intent.sourceRevision, intent.sourceRevision).replaceAll(provider.intent.sourceSha256, intent.sourceSha256).replaceAll(oldTag, tag))
  build.images = [tag]; build.results.images[0].name = tag
  build.tags = ['dev-012', 'ai-pdm', intent.releaseId.toLowerCase()]
  build.createTime = '2026-09-30T00:00:10Z'; build.startTime = '2026-09-30T00:00:11Z'; build.finishTime = '2026-09-30T00:00:30Z'
  h.ownerRun.createdAt = '2026-09-30T00:00:00Z'; h.ownerRun.updatedAt = '2026-09-30T00:00:50Z'
  const signal = { code: 'ARTIFACT_POLICY_FAILED', family: 'ARTIFACT' }
  const rollbackFacts = { ...h.objects.get(paths.rollback).value.facts, failureSignal: signal }
  const rollback = h.failed.seal('rollback', rollbackFacts)
  h.failed.seal('terminal', { ...h.objects.get(paths.terminal).value.facts, failureSignal: signal }, rollback.ref)
  const original = h.transport.request
  h.transport.request = (url, ...args) => {
    if (url.includes('/builds?filter=') && new URL(url).searchParams.get('filter') === `tags=${intent.releaseId.toLowerCase()}`) return { builds: [structuredClone(build)] }
    if (url.includes('/jobs/ai-pdm-prod-migration-runner/executions?')) return { executions: [] }
    return original(url, ...args)
  }
  return { h, build, sourceSha256: provider.sourceSha256 }
}

test('ordinary artifact-policy abort accepts only quiescent failed build evidence and revalidates producer and prepare', async () => {
  const { h, build } = await ordinaryArtifactPolicyAbortFixture()
  const result = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.equal(result.authorityBasis.failedBuildCount, 1)
  assert.equal(result.authorityBasis.preparedBuild.buildId, build.id)
  assert.equal(result.authorityBasis.preparedBuild.releaseAuthority, false)
  assert.equal(result.authorityBasis.preparedBuild.artifactPolicyPassed, false)
  const next = await ordinaryNextRelease(h)
  const prepared = await executeOwnerStage(next.input)
  assert.deepEqual(prepared.value.facts.preActivationAbortBasis, result.authorityBasis)
  build.status = 'WORKING'
  await assert.rejects(executeOwnerStage(next.input), /CONTINUATION_INVALID/)
})

test('ordinary unsealed abort rejects unexpected recipes, artifacts, migration admission and owner failure drift', async () => {
  for (const mutate of [
    f => { f.build.steps[0].env = ['UNEXPECTED=1'] },
    f => { f.build.tags.push('unapproved') },
    f => { f.build.status = 'WORKING' },
    f => { f.build.source.storageSource.generation = '20' },
    f => f.h.put(f.h.failed.paths.migrationAdmission, { unexpected: true }),
    f => f.h.put(migrationSubmissionIntentUri(f.h.profile, f.h.failed.paths.migrate), { unexpected: true }),
    f => { const row = f.h.objects.get(f.h.failed.paths.terminal); f.h.failed.seal('terminal', { ...row.value.facts, failureSignal: { code: 'UNKNOWN', family: 'ARTIFACT' } }, row.value.previousReceiptRef) },
  ]) {
    const f = await ordinaryArtifactPolicyAbortFixture(); mutate(f)
    await assert.rejects(readPreActivationAbortContinuation({ ...f.h.helperInput, verifyProvider: true }), /CONTINUATION|MISSING/)
    assert.equal(f.h.calls.puts, 0)
  }
})

function bindUnsealedBuildSubmission(f) {
  const { h, build } = f
  const request = { source: build.source, steps: build.steps, images: build.images, timeout: build.timeout,
    queueTtl: build.queueTtl, logsBucket: build.logsBucket, serviceAccount: build.serviceAccount,
    options: { logging: 'GCS_ONLY', logStreamingOption: 'STREAM_OFF', requestedVerifyOption: 'VERIFIED' } }
  const buildInputSha256 = sha256(canonicalize({ ownerApplicationId: 'ai-pdm', sourceArchiveSha256: f.sourceSha256, request }))
  const inputTag = `owner-build-${buildInputSha256}`
  build.tags = ['dev-012', 'ai-pdm', inputTag, h.failed.intent.releaseId.toLowerCase(), 'owner-submission-1']
  const uri = `gs://${bucket}/receipts/build-inputs/${buildInputSha256}/submission-1.json`
  h.put(uri, { schemaVersion: 'jenfu.dev012.build-submission.v1', ownerApplicationId: 'ai-pdm', buildInputSha256,
    sourceArchiveSha256: f.sourceSha256, submission: 1, inputTag })
  return uri
}

async function failedDockerStepFixture() {
  const f = await ordinaryArtifactPolicyAbortFixture()
  const { h, build } = f
  const claim = bindUnsealedBuildSubmission(f)
  build.status = 'FAILURE'
  build.failureInfo = { type: 'USER_BUILD_STEP' }
  Object.assign(build.steps[0], { status: 'FAILURE', exitCode: 1 })
  delete build.results.images
  delete build.options.workerRelease
  const failureSignal = { code: 'BUILD_EXECUTION_FAILED', family: 'BUILD' }
  const rollback = h.failed.seal('rollback', { ...h.objects.get(h.failed.paths.rollback).value.facts, failureSignal })
  h.failed.seal('terminal', { ...h.objects.get(h.failed.paths.terminal).value.facts, failureSignal }, rollback.ref)
  return { h, build, claim }
}

test('failed Docker step without output proves only quiescence and revalidates on prepare', async () => {
  const { h, build } = await failedDockerStepFixture()
  const result = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  const proof = result.authorityBasis.preparedBuild
  assert.equal(proof.executionFailed, true)
  assert.equal(proof.releaseAuthority, false)
  assert.equal(proof.migrationVerified, false)
  assert.equal(Object.hasOwn(proof, 'failedArtifactDigest'), false)
  const next = await ordinaryNextRelease(h)
  const prepared = await executeOwnerStage(next.input)
  assert.deepEqual(prepared.value.facts.preActivationAbortBasis, result.authorityBasis)
  build.status = 'WORKING'
  await assert.rejects(executeOwnerStage(next.input), /CONTINUATION_INVALID/)
})

test('failed Docker recovery refuses ambiguous output, provider drift, missing claim or migration admission', async () => {
  for (const mutate of [
    f => { f.build.results.images = [{ name: f.build.images[0], digest: 'sha256:' + '1'.repeat(64) }] },
    f => { f.build.results.artifactManifest = 'unexpected' },
    f => { f.build.steps[0].exitCode = 0 },
    f => { f.build.failureInfo.type = 'PUSH_FAILED' },
    f => { f.build.status = 'CANCELLED' },
    f => { f.build.tags = ['dev-012','ai-pdm',f.h.failed.intent.releaseId.toLowerCase()] },
    f => f.h.objects.delete(f.claim),
    f => f.h.put(f.h.failed.paths.migrationAdmission, { unexpected: true }),
  ]) {
    const f = await failedDockerStepFixture()
    mutate(f)
    await assert.rejects(readPreActivationAbortContinuation({ ...f.h.helperInput, verifyProvider: true }), /CONTINUATION|MISSING/)
    assert.equal(f.h.calls.puts, 0)
  }
})

test('unsealed provider build accepts exact current submission tags only with the immutable claim', async () => {
  const f = await ordinaryArtifactPolicyAbortFixture(), { h, build } = f
  const uri = bindUnsealedBuildSubmission(f)
  assert.equal((await readPreActivationAbortContinuation(h.helperInput)).authorityBasis.preparedBuild.releaseAuthority, false)
  h.objects.delete(uri)
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /MISSING/)
  build.tags[2] = `owner-build-${'0'.repeat(64)}`
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /CONTINUATION_INVALID/)
})

test('ordinary forward abort revalidates the inherited unsealed build without promoting its artifact', async () => {
  const f = await ordinaryArtifactPolicyAbortFixture()
  const h = await ordinaryAfterPrebuildAbortFixture(f.h)
  const result = await readPreActivationAbortContinuation({ ...h.helperInput, verifyProvider: true })
  assert.deepEqual(result.authorityBasis.releasedIntentRef, h.anchor.intentRow.ref)
  assert.equal(h.basis.preparedBuild.releaseAuthority, false)
  f.build.tags[0] = 'wrong-owner'
  await assert.rejects(readPreActivationAbortContinuation(h.helperInput), /CONTINUATION_INVALID/)
})

async function consecutiveArtifactPolicyAbortFixture() {
  const f = await ordinaryArtifactPolicyAbortFixture(), { h } = f
  const first = h.failed, firstRun = structuredClone(h.ownerRun)
  const basis = (await readPreActivationAbortContinuation(h.helperInput)).authorityBasis
  const second = h.release({ source: 'd'.repeat(40), releaseId: 'DEV121-SECOND-POLICY-ABORT', revision: candidateRevision,
    previous: previousRevision, imageDigit: 'd', anchorRef: first.intentRow.ref, preActivationAbortBasis: basis })
  for (const name of ['build','provenance','deployment','migrate','migrationAdmission','candidate','entrypoint','verify','decision','activate','canonical','finalize']) h.objects.delete(second.paths[name])
  const facts = structuredClone(h.objects.get(first.paths.rollback).value.facts)
  const rollback = second.seal('rollback', facts)
  const { recoveryOrder, ...terminalFacts } = facts
  second.seal('terminal', terminalFacts, rollback.ref)
  const firstUri = `gs://${bucket}/source/releases/${first.intent.releaseId}/${first.intentRow.ref.sha256}/source.tar.gz`
  const uri = `gs://${bucket}/source/releases/${second.intent.releaseId}/${second.intentRow.ref.sha256}/source.tar.gz`
  const row = h.objects.get(firstUri)
  h.objects.set(uri, { ...row, ref: { ...row.ref, uri } })
  const build = structuredClone(f.build), oldTag = build.images[0]
  build.id = '210fa1d3-b991-41b6-b80b-3f2d86494b4c'; build.name = build.name.replace(f.build.id, build.id)
  build.source.storageSource.object = uri.slice(`gs://${bucket}/`.length)
  build.sourceProvenance.resolvedStorageSource = structuredClone(build.source.storageSource)
  build.sourceProvenance.fileHashes = { [`${uri}#${row.metadata.generation}`]: Object.values(build.sourceProvenance.fileHashes)[0] }
  const tag = `${h.profile.artifact.uri}:release-${second.intent.sourceRevision}`
  build.steps[0].args = build.steps[0].args.map(value => value.replaceAll(first.intent.sourceRevision, second.intent.sourceRevision).replaceAll(oldTag, tag))
  build.images = [tag]; build.results.images[0].name = tag; build.tags = ['dev-012','ai-pdm',second.intent.releaseId.toLowerCase()]
  build.createTime = '2026-10-01T00:00:10Z'; build.startTime = '2026-10-01T00:00:11Z'; build.finishTime = '2026-10-01T00:00:30Z'
  const secondRun = { ...firstRun, id: '43', headSha: second.intent.sourceRevision, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:01:00Z' }
  h.transport.readOwnerRun = async (_profile, ref) => ref.endsWith('/42') ? firstRun : secondRun
  const request = h.transport.request
  h.transport.request = (url, ...args) => url.includes('/builds?filter=') && new URL(url).searchParams.get('filter') === `tags=${second.intent.releaseId.toLowerCase()}`
    ? { builds: [structuredClone(build)] } : request(url, ...args)
  Object.assign(h.controlCore, { releaseId: second.intent.releaseId, sourceRevision: second.intent.sourceRevision,
    sourceLockSha256: second.lock.ref.sha256, candidateRevision: null, ownerRunRef: 'https://api.github.com/repos/jedchang0308-jenfu/AI-PDM/actions/runs/43',
    inputFingerprint: sha256(canonicalize({ ownerApplicationId:'ai-pdm',releaseId:second.intent.releaseId,sourceRevision:second.intent.sourceRevision,releaseIntentSha256:second.intentRow.ref.sha256 })) })
  h.control(); h.failed = second; h.helperInput.baselineIntentRef = second.intentRow.ref
  return { h, first, firstBuild: f.build, basis, build }
}

test('two consecutive artifact-policy aborts retain the released anchor, both failed builds and cold/cached prepare', async () => {
  const f = await consecutiveArtifactPolicyAbortFixture()
  const result = await readPreActivationAbortContinuation(f.h.helperInput)
  assert.deepEqual(result.authorityBasis.releasedIntentRef, f.h.anchor.intentRow.ref)
  assert.deepEqual(result.authorityBasis.inheritedBasis, f.basis)
  assert.equal(result.authorityBasis.preparedBuild.releaseAuthority, false)
  const next = await ordinaryNextRelease(f.h)
  const prepared = await executeOwnerStage(next.input)
  assert.equal((await executeOwnerStage(next.input)).ref.sha256, prepared.ref.sha256)
  f.firstBuild.status = 'WORKING'
  await assert.rejects(executeOwnerStage(next.input), /CONTINUATION_INVALID/)
})

test('consecutive abort rejects a forged inherited prepared-build projection before authority publication', async () => {
  const f = await consecutiveArtifactPolicyAbortFixture(), row = f.h.objects.get(f.h.failed.paths.prepare)
  const facts = structuredClone(row.value.facts)
  facts.preActivationAbortBasis.preparedBuild.failedArtifactDigest = f.h.anchor.image
  f.h.failed.seal('prepare', facts)
  await assert.rejects(readPreActivationAbortContinuation(f.h.helperInput), /CONTINUATION_INVALID/)
})

test('a failed notice job requires matching schedule, cancellation and absence of a candidate', async () => {
  const { h, missingRevision } = ordinaryPreCandidateAbortFixture({ code: 'MIGRATION_EXECUTION_FAILED', family: 'MIGRATION_STATE' })
  const owner = h.failed.intentRow.ref.sha256
  const { releaseId, sourceRevision } = h.failed.intent
  const base = 'gs://' + bucket + '/receipts/releases/' + releaseId + '/' + owner + '/notice-'
  const notice = { schemaVersion: 'ai-pdm.service-notice.v1', owner, releaseId, sourceRevision }
  const startsAt = '2026-09-30T00:03:00Z'
  h.put(base + 'schedule-0.json', { ...notice, phase: 'schedule', revision: 0, state: { revision: 1, cancelled: false, startsAt } })
  const cancel = { ...notice, phase: 'cancel', revision: 1, state: { revision: 2, cancelled: true, startsAt } }
  const reject = () => assert.rejects(readPreActivationAbortContinuation(h.helperInput), /DEV121_PREACTIVATION_CONTINUATION_INVALID/)
  await reject()
  for (const invalid of [{ ...cancel, owner: 'a'.repeat(64) }, { ...cancel, state: { ...cancel.state, cancelled: false } }]) {
    h.put(base + 'cancel-1.json', invalid)
    await reject()
  }
  h.put(base + 'cancel-1.json', cancel)
  h.revisions.set(missingRevision, {})
  await reject()
  h.revisions.delete(missingRevision)
  const next = await ordinaryNextRelease(h)
  const prepare = await executeOwnerStage(next.input)
  assert.equal(prepare.value.facts.preActivationAbortBasis.schemaVersion, 'ai-pdm.principal-pre-candidate-abort-basis.v1')
})
