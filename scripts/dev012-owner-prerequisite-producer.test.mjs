import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { buildDev117MigrationBundle, buildDev117MigrationPackage } from './lib/dev117-ai-pdm-continuous-release.mjs'
import { assertDev117ReleaseIntent } from './lib/dev117-ai-pdm-continuous-release.mjs'
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'

import { assertDev013PredecessorReceipt, assertInfraReuseProviderJob, buildDev013TransitionAuthority, buildInfraReuseReceipt, buildReleaseIntent, buildRoutineAuthority, buildRuntimeConfigReceipt, buildSourceFreeze, parsePrerequisiteProducerArgs, resolveOwnerInputPath, resolveProtectedReleaseRef, executePrerequisiteProducer, validateHistoricalBaselineIntent } from './lib/dev012-owner-prerequisite-producer.mjs'
import { canonicalize, sha256 } from './lib/dev012-owner-release-runtime.mjs'
import { DEV013_L4_FORWARD_STEPS, dev013L4SequenceStep } from './lib/dev013-l4-transition-sequence.mjs'

const H40 = 'a'.repeat(40)
const H64 = 'b'.repeat(64)
const NOW = '2026-09-08T00:00:00.000Z'

test('database-free producer and installer verification load without a PostgreSQL driver', () => {
  const script = `
    import { registerHooks } from 'node:module';
    registerHooks({ resolve(specifier, context, nextResolve) {
      if (specifier === 'pg') throw new Error('UNEXPECTED_DATABASE_DRIVER_IMPORT');
      return nextResolve(specifier, context);
    }});
    await import('./scripts/dev117-ai-pdm-prerequisite-producer.mjs');
    await import('./scripts/lib/dev125-windows-installer-artifact.mjs');
    console.log('PASS_DB_FREE_IMPORTS');
  `
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: path.resolve(import.meta.dirname, '..'), encoding: 'utf8', windowsHide: true,
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /PASS_DB_FREE_IMPORTS/u)
})

const profile = {
  application: { id: 'platform', repository: 'owner/platform', branch: 'main' },
  target: { projectId: 'project', runtimeServiceAccount: 'runtime@project.iam.gserviceaccount.com', region: 'region' },
  artifact: { releaseBucket: 'owner-bucket', uri: 'region.pkg.dev/project/repo/app', migrationRunnerUri: 'region.pkg.dev/project/repo/migration' },
  migrations: { jobName: 'platform-prod-migration-runner', serviceAccount: 'platform-prod-migrator@project.iam.gserviceaccount.com' },
  schemas: { releaseIntent: 'owner.intent.v2' },
  runtime: { containerName: 'app', cloudSqlProxyContainer: 'proxy', cloudSqlProxyImage: 'proxy@sha256:' + 'c'.repeat(64), port: 8080, cloudSqlProxyPort: 5432, concurrency: 20, timeoutSeconds: 60, maxInstances: 1, network: 'vpc', subnet: 'subnet', cpu: '1', memory: '512Mi', startupProbePath: '/ready', cloudSqlProxyMaximumConnections: 24, cloudSqlConnectionName: 'project:region:instance' },
  environment: { requiredPlainEnvironmentNames: ['NODE_ENV'], requiredSecretNames: ['SESSION_SECRET'], allowedSecretIds: { SESSION_SECRET: 'session-secret' } },
}
const ref = (name) => ({ uri: `gs://owner-bucket/receipts/releases/REL-001/${name}.json`, sha256: H64 })
const providerJob = ({ digest = profile.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64), sourceRevision = 'f'.repeat(40) } = {}) => ({
  name: `projects/${profile.target.projectId}/locations/${profile.target.region}/jobs/${profile.migrations.jobName}`,
  uid: 'provider-job-uid', generation: '7', observedGeneration: '7', etag: 'provider-job-etag', updateTime: NOW,
  terminalCondition: { type: 'Ready', state: 'CONDITION_SUCCEEDED' },
  template: { taskCount: 1, parallelism: 1, template: { serviceAccount: profile.migrations.serviceAccount, maxRetries: 0, timeout: '1800s', containers: [{ name: 'migration', image: digest, env: [{ name: 'PDM_SOURCE_REVISION', value: sourceRevision }] }] } },
})
const sourceLock = buildSourceFreeze({ profile, releaseId: 'REL-001', observedAt: NOW, git: { clean: true, branch: 'main', sourceRevision: H40, sourceTree: 'c'.repeat(40), remoteRevision: H40 }, sourceIdentityBytes: Buffer.from('tree-manifest'), migrationBundle: { bundle: { manifestSha256: H64 } } })

test('source freeze accepts a clean detached checkout only at the exact protected remote ref', () => {
  const input = { localBranch: 'main', protectedBranch: 'main', sourceRevision: H40, remoteRevision: H40 }
  assert.equal(resolveProtectedReleaseRef(input), 'main')
  assert.equal(resolveProtectedReleaseRef({ ...input, localBranch: '' }), 'main')
  for (const changed of [
    { localBranch: 'feature/unreviewed' },
    { remoteRevision: 'c'.repeat(40) },
    { sourceRevision: 'invalid' },
  ]) assert.throws(() => resolveProtectedReleaseRef({ ...input, ...changed }), /SOURCE_NOT_FROZEN_AT_OFFICIAL_REMOTE/u)
})

test('source freeze binds clean official remote revision, canonical tree identity and migration manifest', () => {
  assert.equal(sourceLock.status, 'SOURCE_FROZEN')
  assert.equal(sourceLock.releaseAuthority, true)
  assert.equal(sourceLock.sourceSha256, sha256(Buffer.from('tree-manifest')))
  assert.throws(() => buildSourceFreeze({ profile, releaseId: 'REL-001', observedAt: NOW, git: { ...sourceLock, clean: false }, sourceIdentityBytes: Buffer.from('tree-manifest'), migrationBundle: { bundle: { manifestSha256: H64 } } }), /SOURCE_FREEZE_INPUT_INVALID/)
})

test('runtime receipt contains a complete immutable two-container template without secret bytes', () => {
  const receipt = buildRuntimeConfigReceipt({ profile, releaseId: 'REL-001', sourceLock, plainEnvironment: { NODE_ENV: 'production' }, secretVersions: { SESSION_SECRET: '7' }, observedAt: NOW })
  assert.equal(receipt.runtimeConfig.template.containers.length, 2)
  assert.equal(receipt.runtimeConfig.template.containers[0].env[1].valueSource.secretKeyRef.version, '7')
  assert.equal(JSON.stringify(receipt).includes('secret-value'), false)
})

test('release intent accepts only owner refs and release-authority prerequisites', () => {
  const input = { sourceLockRef: ref('source-lock'), authorizationPolicyRef: ref('authorization'), readinessReceiptRef: ref('readiness'), foundationReceiptRef: ref('foundation'), infraReceiptRef: ref('infra'), runtimeConfigRef: ref('runtime'), previousRevision: 'platform-00001-old', deadlineAt: '2999-01-01T00:00:00.000Z' }
  const runtime = buildRuntimeConfigReceipt({ profile, releaseId: 'REL-001', sourceLock, plainEnvironment: { NODE_ENV: 'production' }, secretVersions: { SESSION_SECRET: '7' }, observedAt: NOW })
  const common = { releaseAuthority: true, evidenceScope: 'PRODUCTION_BOUND', status: 'PASS', projectId: 'project' }
  const values = { sourceLock, authorization: { ...common, environment: 'production', remainingHumanAction: 0, expiresAt: '2999-01-01T00:00:00.000Z' }, readiness: { ...common, environment: 'production', remainingHumanAction: 0, expiresAt: '2999-01-01T00:00:00.000Z' }, foundation: { ...common, ownerApplicationId: 'shared-foundation', sourceRevision: 'f'.repeat(40) }, infra: { ...common, migrationRunnerDigest: profile.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64) }, runtimeConfig: runtime }
  const intent = buildReleaseIntent({ profile, releaseId: 'REL-001', input, sourceLock, prerequisiteValues: values, validateIntent: () => true })
  assert.equal(intent.sourceRevision, H40)
  assert.throws(() => buildReleaseIntent({ profile, releaseId: 'REL-001', input, sourceLock, prerequisiteValues: { ...values, runtimeConfig: { ...values.runtimeConfig, ownerApplicationId: 'sibling' } }, validateIntent: () => true }), /PREREQUISITE_OWNER_MISMATCH/)
  assert.throws(() => buildReleaseIntent({ profile, releaseId: 'REL-001', input, sourceLock, prerequisiteValues: { ...values, infra: { ...values.infra, sourceRevision: 'f'.repeat(40) } }, validateIntent: () => true }), /PREREQUISITE_SOURCE_MISMATCH/)
  assert.throws(() => buildReleaseIntent({ profile, releaseId: 'REL-001', input: { ...input, foundationReceiptRef: { ...ref('foundation'), uri: 'gs://sibling/receipts/foundation.json' } }, sourceLock, prerequisiteValues: values, validateIntent: () => true }), /PREREQUISITE_REF_INVALID/)
})

test('release intent consumes source-bound infra reuse and rejects a tampered receipt', () => {
  const input = { sourceLockRef: ref('source-lock'), authorizationPolicyRef: ref('authorization'), readinessReceiptRef: ref('readiness'), foundationReceiptRef: ref('foundation'), infraReceiptRef: ref('infra-reuse'), runtimeConfigRef: ref('runtime'), previousRevision: 'platform-00001-old', deadlineAt: '2999-01-01T00:00:00.000Z' }
  const foundation = { projectId: 'project', releaseAuthority: true, status: 'APPLIED', foundationManifestSha256: 'e'.repeat(64) }
  const common = { ownerApplicationId: 'platform', projectId: 'project', releaseAuthority: true, status: 'PASS', environment: 'production', remainingHumanAction: 0, expiresAt: '2999-01-01T00:00:00.000Z' }
  const core = {
    schemaVersion: 'jenfu.dev012.app-infra-reuse-receipt.v2', ownerApplicationId: 'platform', projectId: 'project', region: 'region',
    releaseId: 'REL-001', sourceRevision: H40, foundationManifestSha256: foundation.foundationManifestSha256,
    reusedInfraReceiptRef: ref('infra-original'), reusedSourceRevision: 'f'.repeat(40),
    migrationRunnerDigest: profile.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64),
    controllerImageDigest: 'region.pkg.dev/project/repo/controller@sha256:' + 'c'.repeat(64),
    providerJobReadback: assertInfraReuseProviderJob({ profile, existingInfra: { schemaVersion: 'jenfu.dev012.app-infra-reuse-receipt.v2', migrationRunnerDigest: profile.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64), sourceRevision: H40, reusedSourceRevision: 'f'.repeat(40) }, job: providerJob() }),
    mutationProfile: 'APP_INFRA_REUSE', reuseBasis: 'APPLICATION_SOURCE_ONLY_NO_INFRA_EXECUTABLE_INPUT_CHANGE',
    status: 'APPLIED', releaseAuthority: true, evidenceScope: 'PRODUCTION_PROVIDER_REUSE', observedAt: NOW,
  }
  const infra = { ...core, receiptSha256: sha256(canonicalize(core)) }
  const values = { sourceLock, authorization: common, readiness: common, foundation, infra, runtimeConfig: buildRuntimeConfigReceipt({ profile, releaseId: 'REL-001', sourceLock, plainEnvironment: { NODE_ENV: 'production' }, secretVersions: { SESSION_SECRET: '7' }, observedAt: NOW }) }
  assert.equal(buildReleaseIntent({ profile, releaseId: 'REL-001', input, sourceLock, prerequisiteValues: values, validateIntent: () => true }).infraReceiptRef.uri, input.infraReceiptRef.uri)
  assert.throws(() => buildReleaseIntent({ profile, releaseId: 'REL-001', input, sourceLock, prerequisiteValues: { ...values, infra: { ...infra, receiptSha256: '0'.repeat(64) } }, validateIntent: () => true }), /APP_INFRA_REUSE_RECEIPT_INVALID/u)
})

test('source-bound infra reuse accepts only the exact provider receipt and unchanged digests', () => {
  const foundation = { foundationManifestSha256: 'e'.repeat(64) }
  const core = {
    schemaVersion: 'jenfu.dev012.app-infra-receipt.v1', ownerApplicationId: 'platform', projectId: 'project', region: 'region',
    sourceRevision: 'f'.repeat(40), foundationManifestSha256: foundation.foundationManifestSha256,
    migrationRunnerDigest: profile.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64),
    controllerImageDigest: 'region.pkg.dev/project/repo/controller@sha256:' + 'c'.repeat(64),
    status: 'APPLIED', releaseAuthority: true, evidenceScope: 'PRODUCTION_PROVIDER',
  }
  const original = { ...core, receiptSha256: sha256(canonicalize(core)) }
  const receipt = buildInfraReuseReceipt({ profile, releaseId: 'REL-001', sourceLock, foundation, existingInfra: original, existingInfraRef: ref('original-infra'), providerJob: providerJob(), observedAt: NOW })
  assert.equal(receipt.schemaVersion, 'jenfu.dev012.app-infra-reuse-receipt.v2')
  assert.equal(receipt.sourceRevision, sourceLock.sourceRevision)
  assert.equal(receipt.reusedSourceRevision, core.sourceRevision)
  assert.equal(receipt.receiptSha256, sha256(canonicalize(Object.fromEntries(Object.entries(receipt).filter(([key]) => key !== 'receiptSha256')))))
  const currentReceipt = { ...original, schemaVersion: 'jenfu.dev012.app-infra-reuse-receipt.v2', evidenceScope: 'PRODUCTION_PROVIDER_REUSE', reusedSourceRevision: core.sourceRevision }
  currentReceipt.receiptSha256 = sha256(canonicalize(Object.fromEntries(Object.entries(currentReceipt).filter(([key]) => key !== 'receiptSha256'))))
  assert.equal(buildInfraReuseReceipt({ profile, releaseId: 'REL-001', sourceLock, foundation, existingInfra: currentReceipt, existingInfraRef: ref('original-infra'), providerJob: providerJob(), observedAt: NOW }).reusedSourceRevision, core.sourceRevision)
  const missingV2RunnerSource = { ...currentReceipt }; delete missingV2RunnerSource.reusedSourceRevision
  missingV2RunnerSource.receiptSha256 = sha256(canonicalize(Object.fromEntries(Object.entries(missingV2RunnerSource).filter(([key]) => key !== 'receiptSha256'))))
  assert.throws(() => buildInfraReuseReceipt({ profile, releaseId: 'REL-001', sourceLock, foundation, existingInfra: missingV2RunnerSource, existingInfraRef: ref('original-infra'), providerJob: providerJob(), observedAt: NOW }), /INFRA_REUSE_INPUT_INVALID/u)
  assert.throws(() => buildInfraReuseReceipt({ profile, releaseId: 'REL-001', sourceLock, foundation, existingInfra: { ...original, controllerImageDigest: 'other@sha256:' + 'c'.repeat(64) }, existingInfraRef: ref('original-infra'), providerJob: providerJob(), observedAt: NOW }), /INFRA_REUSE_INPUT_INVALID/u)
  assert.throws(() => buildInfraReuseReceipt({ profile, releaseId: 'REL-001', sourceLock, foundation, existingInfra: original, existingInfraRef: ref('original-infra'), providerJob: providerJob({ digest: profile.artifact.migrationRunnerUri + '@sha256:' + 'e'.repeat(64) }), observedAt: NOW }), /INFRA_REUSE_PROVIDER_JOB_MISMATCH/u)
  assert.throws(() => buildInfraReuseReceipt({ profile, releaseId: 'REL-001', sourceLock, foundation, existingInfra: original, existingInfraRef: ref('original-infra'), providerJob: providerJob({ sourceRevision: 'e'.repeat(40) }), observedAt: NOW }), /INFRA_REUSE_PROVIDER_JOB_MISMATCH/u)
  const splitSource = { ...original, sourceRevision: 'c'.repeat(40), reusedSourceRevision: 'f'.repeat(40) }
  splitSource.receiptSha256 = sha256(canonicalize(Object.fromEntries(Object.entries(splitSource).filter(([key]) => key !== 'receiptSha256'))))
  const splitReceipt = buildInfraReuseReceipt({ profile, releaseId: 'REL-001', sourceLock, foundation, existingInfra: splitSource, existingInfraRef: ref('original-infra'), providerJob: providerJob({ sourceRevision: 'f'.repeat(40) }), observedAt: NOW })
  assert.equal(splitReceipt.reusedSourceRevision, 'f'.repeat(40))
  for (const drift of [
    { terminalCondition: { type: 'Ready', state: 'CONDITION_FAILED' } },
    { terminalCondition: undefined, conditions: [{ type: 'Ready', state: 'CONDITION_SUCCEEDED' }] },
    { reconciling: true },
    { observedGeneration: '6' },
  ]) assert.throws(() => buildInfraReuseReceipt({ profile, releaseId: 'REL-001', sourceLock, foundation, existingInfra: original, existingInfraRef: ref('original-infra'), providerJob: { ...providerJob(), ...drift }, observedAt: NOW }), /INFRA_REUSE_PROVIDER_JOB_MISMATCH/u)
})

test('infra reuse producer reads the live migration job before publishing provider reuse evidence', async () => {
  const foundation = { foundationManifestSha256: 'e'.repeat(64) }
  const core = {
    schemaVersion: 'jenfu.dev012.app-infra-receipt.v1', ownerApplicationId: 'platform', projectId: 'project', region: 'region',
    sourceRevision: 'f'.repeat(40), foundationManifestSha256: foundation.foundationManifestSha256,
    migrationRunnerDigest: profile.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64),
    controllerImageDigest: 'region.pkg.dev/project/repo/controller@sha256:' + 'c'.repeat(64),
    status: 'APPLIED', releaseAuthority: true, evidenceScope: 'PRODUCTION_PROVIDER',
  }
  const original = { ...core, receiptSha256: sha256(canonicalize(core)) }
  const input = { schemaVersion: 'jenfu.dev012.app-infra-reuse-input.v1', sourceLockRef: ref('source-lock'), foundationReceiptRef: ref('foundation'), existingInfraReceiptRef: ref('original-infra') }
  const values = new Map([[input.sourceLockRef.uri, sourceLock], [input.foundationReceiptRef.uri, foundation], [input.existingInfraReceiptRef.uri, original]])
  const writes = [], requests = []
  const run = job => executePrerequisiteProducer({ stage: 'infra-reuse', releaseId: 'REL-001', input, profile, observedAt: NOW,
    transport: {
      readJson: async row => ({ value: values.get(row.uri) }),
      request: async url => { requests.push(url); return job },
      putJson: async (uri, value) => { writes.push({ uri, value }); return { ref: { uri, sha256: sha256(canonicalize(value)) }, value } },
    } })
  const result = await run(providerJob())
  assert.equal(result.value.providerJobReadback.migrationRunnerDigest, original.migrationRunnerDigest)
  assert.deepEqual(requests, [`https://run.googleapis.com/v2/projects/project/locations/region/jobs/${profile.migrations.jobName}`])
  assert.equal(writes.length, 1)
  writes.length = 0
  await assert.rejects(run(providerJob({ sourceRevision: 'e'.repeat(40) })), /INFRA_REUSE_PROVIDER_JOB_MISMATCH/u)
  assert.equal(writes.length, 0)

  const missingV2RunnerSource = { ...original, schemaVersion: 'jenfu.dev012.app-infra-reuse-receipt.v2', evidenceScope: 'PRODUCTION_PROVIDER_REUSE' }
  delete missingV2RunnerSource.reusedSourceRevision
  delete missingV2RunnerSource.receiptSha256
  missingV2RunnerSource.receiptSha256 = sha256(canonicalize(missingV2RunnerSource))
  const unknownSchema = { ...original, schemaVersion: 'jenfu.dev012.app-infra-receipt.unknown' }
  delete unknownSchema.receiptSha256
  unknownSchema.receiptSha256 = sha256(canonicalize(unknownSchema))
  for (const invalidReceipt of [missingV2RunnerSource, unknownSchema]) {
    values.set(input.existingInfraReceiptRef.uri, invalidReceipt)
    requests.length = 0
    writes.length = 0
    await assert.rejects(run(providerJob()), /INFRA_REUSE_INPUT_INVALID/u)
    assert.equal(requests.length, 0)
    assert.equal(writes.length, 0)
  }
})

test('AI-PDM infra reuse checks runner executable inputs before reading or publishing provider state', async () => {
  const aiProfile = { ...profile, application: { id: 'ai-pdm', repository: 'jedchang0308-jenfu/AI-PDM', branch: 'main' } }
  const aiSourceLock = { ...sourceLock, ownerApplicationId: 'ai-pdm' }
  const foundation = { foundationManifestSha256: 'e'.repeat(64) }
  const core = {
    schemaVersion: 'jenfu.dev012.app-infra-receipt.v1', ownerApplicationId: 'ai-pdm', projectId: 'project', region: 'region',
    sourceRevision: 'f'.repeat(40), foundationManifestSha256: foundation.foundationManifestSha256,
    migrationRunnerDigest: profile.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64),
    controllerImageDigest: 'region.pkg.dev/project/repo/controller@sha256:' + 'c'.repeat(64),
    status: 'APPLIED', releaseAuthority: true, evidenceScope: 'PRODUCTION_PROVIDER',
  }
  const existingInfra = { ...core, receiptSha256: sha256(canonicalize(core)) }
  const input = { schemaVersion: 'jenfu.dev012.app-infra-reuse-input.v1', sourceLockRef: ref('source-lock'), foundationReceiptRef: ref('foundation'), existingInfraReceiptRef: ref('original-infra') }
  const values = new Map([[input.sourceLockRef.uri, aiSourceLock], [input.foundationReceiptRef.uri, foundation], [input.existingInfraReceiptRef.uri, existingInfra]])
  let providerReads = 0
  let providerWrites = 0
  const base = {
    stage: 'infra-reuse', releaseId: 'REL-001', input, profile: aiProfile, root: '.', observedAt: NOW,
    transport: {
      readJson: async row => ({ value: values.get(row.uri) }),
      request: async () => { providerReads++; return providerJob() },
      putJson: async (uri, value) => { providerWrites++; return { ref: { uri, sha256: sha256(canonicalize(value)) }, value } },
    },
  }
  await assert.rejects(executePrerequisiteProducer({ ...base,
    migrationRunnerCompatibilityVerifier: () => { throw Object.assign(new Error('MIGRATION_RUNNER_SOURCE_REFRESH_REQUIRED'), { code: 'MIGRATION_RUNNER_SOURCE_REFRESH_REQUIRED' }) },
  }), /MIGRATION_RUNNER_SOURCE_REFRESH_REQUIRED/u)
  assert.equal(providerReads, 0)
  const result = await executePrerequisiteProducer({ ...base, migrationRunnerCompatibilityVerifier: ({ runnerSourceRevision }) => {
    assert.equal(runnerSourceRevision, existingInfra.sourceRevision)
    return true
  } })
  assert.equal(result.value.providerJobReadback.sourceRevision, 'f'.repeat(40))
  assert.equal(providerReads, 1)
  assert.equal(providerWrites, 1)

  const missingV2RunnerSource = { ...existingInfra, schemaVersion: 'jenfu.dev012.app-infra-reuse-receipt.v2', evidenceScope: 'PRODUCTION_PROVIDER_REUSE' }
  delete missingV2RunnerSource.reusedSourceRevision
  delete missingV2RunnerSource.receiptSha256
  missingV2RunnerSource.receiptSha256 = sha256(canonicalize(missingV2RunnerSource))
  values.set(input.existingInfraReceiptRef.uri, missingV2RunnerSource)
  providerReads = 0
  providerWrites = 0
  await assert.rejects(executePrerequisiteProducer({ ...base, migrationRunnerCompatibilityVerifier: () => true }), /INFRA_REUSE_INPUT_INVALID/u)
  assert.equal(providerReads, 0)
  assert.equal(providerWrites, 0)
})

test('AI-PDM WIF reuse requires the exact migration-only workflow binding', () => {
  const aiProfile = { ...profile, application: { id: 'ai-pdm', repository: 'jedchang0308-jenfu/AI-PDM', branch: 'main' } }
  const aiSourceLock = { ...sourceLock, ownerApplicationId: 'ai-pdm' }
  const foundation = { foundationManifestSha256: 'e'.repeat(64) }
  const workflowRef = 'jedchang0308-jenfu/AI-PDM/.github/workflows/deploy-ai-pdm-principal-migrations-production.yml@refs/heads/main'
  const core = {
    schemaVersion: 'jenfu.dev012.app-infra-receipt.v1', ownerApplicationId: 'ai-pdm', projectId: 'project', region: 'region',
    sourceRevision: 'f'.repeat(40), reusedSourceRevision: 'f'.repeat(40), foundationManifestSha256: foundation.foundationManifestSha256,
    migrationRunnerDigest: profile.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64),
    controllerImageDigest: 'region.pkg.dev/project/repo/controller@sha256:' + 'c'.repeat(64),
    mutationProfile: 'APP_INFRA_AIPDM_PRINCIPAL_MIGRATION_WIF', allowedWorkflowRefs: [workflowRef],
    status: 'APPLIED', releaseAuthority: true, evidenceScope: 'PRODUCTION_PROVIDER',
  }
  const original = { ...core, receiptSha256: sha256(canonicalize(core)) }
  assert.equal(buildInfraReuseReceipt({ profile: aiProfile, releaseId: 'REL-001', sourceLock: aiSourceLock, foundation, existingInfra: original, existingInfraRef: ref('wif-infra'), providerJob: providerJob(), observedAt: NOW }).reusedSourceRevision, core.sourceRevision)
  const missing = { ...core, allowedWorkflowRefs: [] }
  assert.throws(() => buildInfraReuseReceipt({ profile: aiProfile, releaseId: 'REL-001', sourceLock: aiSourceLock, foundation, existingInfra: { ...missing, receiptSha256: sha256(canonicalize(missing)) }, existingInfraRef: ref('wif-infra'), providerJob: providerJob(), observedAt: NOW }), /INFRA_REUSE_INPUT_INVALID/u)
})

test('routine authority binds a fresh source to the exact active baseline without inventing a controlled transition', () => {
  const runtime = buildRuntimeConfigReceipt({ profile, releaseId: 'REL-001', sourceLock, plainEnvironment: { NODE_ENV: 'production' }, secretVersions: { SESSION_SECRET: '7' }, observedAt: NOW })
  const dataCutoverCompletionRef = ref('data-cutover-completion')
  const result = buildRoutineAuthority({ profile, releaseId: 'REL-001', sourceLock, runtimeConfigReceipt: runtime, baselineIntentRef: ref('baseline-intent'), dataCutoverCompletionRef, previousRevision: 'ai-pdm-prod-00001-old', observedAt: NOW, expiresAt: '2999-01-01T00:00:00.000Z' })
  assert.equal(result.authorization.schemaVersion, 'jenfu.dev012.routine-owner-authorization.v1')
  assert.equal(result.authorization.authorizationBasis, 'OPERATOR_INVOKED_DEPLOY_PRODUCTION')
  assert.deepEqual(result.readiness.baselineIntentRef, ref('baseline-intent'))
  assert.deepEqual(result.readiness.dataCutoverCompletionRef, dataCutoverCompletionRef)
  assert.equal(result.readiness.previousRevision, 'ai-pdm-prod-00001-old')
  assert.throws(() => buildRoutineAuthority({ profile, releaseId: 'REL-001', sourceLock, runtimeConfigReceipt: runtime, baselineIntentRef: ref('baseline-intent'), dataCutoverCompletionRef: { ...dataCutoverCompletionRef, uri: 'gs://sibling/receipts/completion.json' }, previousRevision: 'ai-pdm-prod-00001-old', observedAt: NOW, expiresAt: '2999-01-01T00:00:00.000Z' }), /PREREQUISITE_REF_INVALID/)
})

for (const entryCount of [35, 38, 39, 40, 41, 51, 53, 55, 57, 59, 60, 61, 63]) test(`routine authority preserves the historical program-only predecessor under current ${entryCount} source`, () => {
  const profile35 = { application: { id: 'ai-pdm' }, migrations: { entries: [
    ...Array.from({ length: 34 }, (_, index) => ({ order: index + 1, path: index === 33 ? 'db/postgres/084_dev121_unlinked_legacy_profile_cleanup.sql' : `db/postgres/${String(index + 1).padStart(3, '0')}_fixture.sql` })),
    { order: 35, path: 'db/postgres/085_dev121_principal_role_catalog_v7.sql' },
  ] } }
  if (entryCount >= 38) profile35.migrations.entries.push(...['086_dev123_role_policy_editor_v1.sql', '087_dev123_role_policy_candidate_validation.sql', '088_dev123_recognition_job_authority.sql'].map((name,index) => ({ order:36+index,path:'db/postgres/'+name })))
  if (entryCount >= 39) profile35.migrations.entries.push({ order:39,path:'db/postgres/089_dev125_windows_service_devices.sql' })
  if (entryCount >= 40) profile35.migrations.entries.push({ order:40,path:'db/postgres/090_dev125_windows_device_owner_principal.sql' })
  if (entryCount >= 41) profile35.migrations.entries.push({ order:41,path:'db/postgres/096_dev127_platform_super_admin_consumer.sql' })
  if (entryCount >= 51) profile35.migrations.entries.push(...[
    '101_dev121_principal_session_16_hours.sql', '102_draft_numbering_delete_terminal_openswx.sql',
    '103_restore_part_preview_settings.sql', '104_dev121_principal_session_revocation.sql',
    '105_dev121_role_policy_session_guard.sql', '106_dev121_reviewer_authority.sql',
    '107_dev121_shared_work_review.sql', '108_dev121_shared_work_review_guards.sql',
    '109_dev129_assembly_packages.sql', '111_dev131_shared_windows_cad_parser.sql',
  ].map((name, index) => ({ order: 42 + index, path: `db/postgres/${name}` })))
  if (entryCount > 51) profile35.migrations.entries.push(...[
    '112_dev129_bom_source_comparison.sql', '113_dev121_principal_login_state.sql',
    '114_dev121_login_snapshot_lifetime.sql', '115_dev121_job_original_login.sql',
    '112_dev134_ai_app_sessions.sql', '113_dev134_native_catalog_consumer_acl.sql',
    '118_dev134_workbench_edit_leases.sql', '119_dev129_independent_bom.sql',
    '120_dev129_assembly_job_login.sql', '121_dev025_service_notice.sql',
    '122_dev137_recognition_batches.sql', '123_dev137_recognition_layout.sql',
  ].slice(0, entryCount - 51).map((name, index) => ({ order: 52 + index, path: `db/postgres/${name}` })))
  const historical = { programOnlyBaseline: { releaseId: 'DEV122-PROGRAM-20261011-B36-R10' } }
  const calls = []
  const validate = (value, candidateProfile) => {
    calls.push(candidateProfile.migrations.entries.length)
    if (candidateProfile.migrations.entries.length !== 34) throw Object.assign(new Error('historical baseline requires its original profile'), { code: 'PROGRAM_ONLY_BASELINE_INVALID' })
    return value
  }
  assert.deepEqual(validateHistoricalBaselineIntent(historical, profile35, validate), historical)
  assert.deepEqual(calls, [entryCount, 34])
})

test('current shared-edit and independent-BOM migrations retain exact historical baseline compatibility', () => {
  const current = JSON.parse(readFileSync(new URL('../config/release/dev117-ai-pdm-independent-production-v3.json', import.meta.url), 'utf8'))
  assert.equal(current.migrations.entries.length, 63)
  const historical = { programOnlyBaseline: { releaseId: 'DEV122-PROGRAM-20261011-B36-R10' } }
  const counts = []
  const validate = (value, candidate) => {
    counts.push(candidate.migrations.entries.length)
    if (candidate.migrations.entries.length !== 34) throw Object.assign(new Error('historical baseline'), { code: 'PROGRAM_ONLY_BASELINE_INVALID' })
    return value
  }
  assert.equal(validateHistoricalBaselineIntent(historical, current, validate), historical)
  assert.deepEqual(counts, [63, 34])
  const changed = structuredClone(current)
  changed.migrations.entries[59].path = 'db/postgres/120_unreviewed.sql'
  assert.throws(() => validateHistoricalBaselineIntent(historical, changed, validate), { code: 'PROGRAM_ONLY_BASELINE_INVALID' })
})

test('historical baseline fallback never masks a non-program-only or unrelated validation failure', () => {
  const profile35 = { application: { id: 'ai-pdm' }, migrations: { entries: [
    ...Array.from({ length: 34 }, (_, index) => ({ order: index + 1, path: index === 33 ? 'db/postgres/084_dev121_unlinked_legacy_profile_cleanup.sql' : `db/postgres/${String(index + 1).padStart(3, '0')}_fixture.sql` })),
    { order: 35, path: 'db/postgres/085_dev121_principal_role_catalog_v7.sql' },
  ] } }
  assert.throws(() => validateHistoricalBaselineIntent({}, profile35, () => { throw Object.assign(new Error('bad'), { code: 'PROGRAM_ONLY_BASELINE_INVALID' }) }), /bad/u)
  assert.throws(() => validateHistoricalBaselineIntent({ programOnlyBaseline: {} }, profile35, () => { throw Object.assign(new Error('other'), { code: 'RELEASE_INTENT_INVALID' }) }), /other/u)
})

test('routine authority validates but does not propagate the retired OpenSWX baseline binding', () => {
  const releaseBucket = 'jenfu-platform-prod-aipdm-release'
  const historical = {
    releaseId: 'DEV122-HISTORICAL-BASELINE',
    sourceRevision: H40,
    openswxWorkerRef: {
      uri: `gs://${releaseBucket}/receipts/dev-122/openswx-worker/historical.json`,
      sha256: H64,
    },
  }
  const currentProfile = { application: { id: 'ai-pdm' }, artifact: { releaseBucket }, migrations: { entries: [] } }
  const validate = (value) => {
    if (Object.hasOwn(value, 'openswxWorkerRef')) {
      throw Object.assign(new Error('retired field is not valid for a new intent'), { code: 'RELEASE_INTENT_INVALID' })
    }
    assert.deepEqual(value, { releaseId: historical.releaseId, sourceRevision: historical.sourceRevision })
    return value
  }
  assert.deepEqual(validateHistoricalBaselineIntent(historical, currentProfile, validate), historical)
  assert.throws(() => validateHistoricalBaselineIntent({ ...historical,
    openswxWorkerRef: { ...historical.openswxWorkerRef, uri: `gs://${releaseBucket}/receipts/other/historical.json` } }, currentProfile, validate),
  /retired field is not valid/u)
  assert.throws(() => validateHistoricalBaselineIntent({ ...historical,
    openswxWorkerRef: { ...historical.openswxWorkerRef, sha256: 'bad' } }, currentProfile, validate),
  /retired field is not valid/u)
})

test('DEV-013 transition authority binds provider baseline, desired runtime and verified predecessor', () => {
  const transitionProfile = structuredClone(profile)
  transitionProfile.application.id = 'ai-pdm'
  transitionProfile.target.projectId = 'jenfu-platform-prod'
  transitionProfile.target.region = 'asia-east1'
  transitionProfile.environment.requiredPlainEnvironmentNames = ['NODE_ENV', 'PDM_JENFU_SSO_HANDOFF_MODE']
  transitionProfile.environment.controlledValues = { PDM_JENFU_SSO_HANDOFF_MODE: { defaultValue: 'off', allowedValues: ['off', 'on'] } }
  const aiSourceLock = buildSourceFreeze({ profile: transitionProfile, releaseId: 'REL-001', observedAt: NOW, git: { clean: true, branch: 'main', sourceRevision: H40, sourceTree: 'c'.repeat(40), remoteRevision: H40 }, sourceIdentityBytes: Buffer.from('tree-manifest'), migrationBundle: { bundle: { manifestSha256: H64 } } })
  const previousControlledEnvironment = { PDM_JENFU_SSO_HANDOFF_MODE: null }
  const controlledEnvironment = { PDM_JENFU_SSO_HANDOFF_MODE: 'off' }
  const predecessorRef = { uri: 'gs://jenfu-platform-prod-orgmaster-release/receipts/dev013/g2.json', sha256: H64 }
  const transition = { field: 'PDM_JENFU_SSO_HANDOFF_MODE', from: null, to: 'off', action: 'guard', predecessorReceiptRef: predecessorRef }
  const currentStep = dev013L4SequenceStep('ai-pdm', transition, previousControlledEnvironment, controlledEnvironment)
  const sequenceRoot = { schemaVersion: 'jenfu.dev013.l4-sequence-root.v2', authorizationId: 'DEV013-L4-AUTH-TEST0001', authorizationStatementSha256: '1'.repeat(64), manifestSha256: '2'.repeat(64), authorizedAt: NOW, expiresAt: '2026-09-08T08:00:00.000Z', receiptRef: { uri: 'gs://jenfu-platform-prod-platform-release/receipts/dev013/root.json', sha256: 'e'.repeat(64) } }
  const terminalCore = { schemaVersion: 'jenfu.dev012.stage-receipt.v1', ownerApplicationId: 'orgmaster', releaseId: 'REL-G2', sourceRevision: 'c'.repeat(40), stage: 'terminal', previousReceiptRef: null, facts: { result: 'RELEASED', remainingHumanAction: 0, dev013Transition: { schemaVersion: 'jenfu.dev013.l4-terminal-transition.v2', sequenceRoot, sequenceStep: DEV013_L4_FORWARD_STEPS[1], predecessorReceiptRef: sequenceRoot.receiptRef } }, observedAt: NOW, status: 'PASS' }
  const terminalReceipt = { ...terminalCore, receiptSha256: sha256(canonicalize(terminalCore)) }
  const predecessorEvidence = { ...assertDev013PredecessorReceipt(terminalReceipt, predecessorRef, transitionProfile, NOW, currentStep), currentStep }
  const runtime = buildRuntimeConfigReceipt({ profile: transitionProfile, releaseId: 'REL-001', sourceLock: aiSourceLock, plainEnvironment: { NODE_ENV: 'production', ...controlledEnvironment }, secretVersions: { SESSION_SECRET: '7' }, observedAt: NOW })
  const result = buildDev013TransitionAuthority({ profile: transitionProfile, releaseId: 'REL-001', sourceLock: aiSourceLock, runtimeConfigReceipt: runtime, previousRevision: 'service-00001-old', previousControlledEnvironment, transition, predecessorEvidence, observedAt: NOW, expiresAt: '2026-09-08T08:00:00.000Z' })
  assert.equal(result.authorization.authorizationBasis, 'OPERATOR_INVOKED_DEV013_L4')
  assert.deepEqual(result.readiness.controlledEnvironment, controlledEnvironment)
  assert.equal(result.readiness.sequenceStep.stepId, 'G3_AI_PDM_GUARD')
  assert.equal(result.readiness.previousRevision, 'service-00001-old')
  assert.throws(() => buildDev013TransitionAuthority({ profile: transitionProfile, releaseId: 'REL-001', sourceLock: aiSourceLock, runtimeConfigReceipt: runtime, previousRevision: 'service-00001-old', previousControlledEnvironment: controlledEnvironment, transition, predecessorEvidence, observedAt: NOW, expiresAt: '2026-09-08T08:00:00.000Z' }), /DEV013_TRANSITION_NOOP_DENIED/)
})

test('CLI exposes the guarded DEV-013 transition authority stage', () => {
  assert.deepEqual(parsePrerequisiteProducerArgs(['--stage', 'source-freeze', '--release-id', 'REL-001']), { stage: 'source-freeze', releaseId: 'REL-001', inputPath: null })
  assert.deepEqual(parsePrerequisiteProducerArgs(['--stage', 'dev013-transition-authority', '--release-id', 'REL-001', '--input', 'output/dev-013/l4/inputs/transition.json']), { stage: 'dev013-transition-authority', releaseId: 'REL-001', inputPath: 'output/dev-013/l4/inputs/transition.json' })
  assert.deepEqual(parsePrerequisiteProducerArgs(['--stage', 'routine-authority', '--release-id', 'REL-001', '--input', 'output/dev-012/inputs/routine.json']), { stage: 'routine-authority', releaseId: 'REL-001', inputPath: 'output/dev-012/inputs/routine.json' })
  assert.throws(() => parsePrerequisiteProducerArgs(['--stage', 'release-intent', '--release-id', 'REL-001']), /INVALID_ARGUMENTS/)
  assert.equal(resolveOwnerInputPath('/owner', 'output/dev-012/inputs/runtime.json').endsWith(['owner', 'output', 'dev-012', 'inputs', 'runtime.json'].join(path.sep)), true)
  assert.equal(resolveOwnerInputPath('/owner', 'output/dev-013/l4/inputs/transition.json').endsWith(['owner', 'output', 'dev-013', 'l4', 'inputs', 'transition.json'].join(path.sep)), true)
  assert.throws(() => resolveOwnerInputPath('/owner', '../sibling/secret.json'), /INPUT_PATH_OUT_OF_SCOPE/)
})

test('AI-PDM intent producer preserves the migration fence and maintenance recovery for its real consumer', () => {
  const p = { ...profile, application: { ...profile.application, id: 'ai-pdm' },
    schemas: { releaseIntent: 'jenfu.dev117.ai-pdm-release-intent.v2' } }
  const lock = { ...sourceLock, ownerApplicationId: 'ai-pdm' }
  const input = { sourceLockRef: ref('source-lock'), authorizationPolicyRef: ref('authorization'),
    readinessReceiptRef: ref('readiness'), foundationReceiptRef: ref('foundation'), infraReceiptRef: ref('infra'),
    runtimeConfigRef: ref('runtime'), previousRevision: 'ai-pdm-prod-old', deadlineAt: '2999-01-01T00:00:00.000Z',
    principalOnlyFenceRef: { uri: 'gs://owner-bucket/receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE/fence.json', sha256: H64 },
    principalOnlyRecovery: { revision: 'ai-pdm-prod-recovery', serviceUid: 'd65f379b-a342-4eb3-ba22-109aa5f368c5',
      imageDigest: `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-recovery@sha256:${H64}`,
      receiptRef: { uri: 'gs://owner-bucket/receipts/releases/DEV121-PRINCIPAL-ONLY-RECOVERY/proof.json', sha256: H64 } },
  }
  const common = { releaseAuthority: true, evidenceScope: 'PRODUCTION_BOUND', status: 'PASS', projectId: 'project' }
  const authority = { ...common, environment: 'production', remainingHumanAction: 0, expiresAt: input.deadlineAt }
  const values = { sourceLock: lock, authorization: authority, readiness: authority,
    foundation: { ...common, ownerApplicationId: 'shared-foundation', sourceRevision: 'f'.repeat(40) },
    infra: { ...common, migrationRunnerDigest: p.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64) },
    runtimeConfig: buildRuntimeConfigReceipt({ profile: p, releaseId: 'REL-001', sourceLock: lock,
      plainEnvironment: { NODE_ENV: 'production' }, secretVersions: { SESSION_SECRET: '7' }, observedAt: NOW }) }
  const produce = (changed = {}) => buildReleaseIntent({ profile: p, releaseId: 'REL-001',
    input: { ...input, ...changed }, sourceLock: lock, prerequisiteValues: values, validateIntent: assertDev117ReleaseIntent })
  const intent = produce()
  assert.deepEqual(intent.principalOnlyFenceRef, input.principalOnlyFenceRef)
  assert.deepEqual(intent.principalOnlyRecovery, input.principalOnlyRecovery)
  assert.notEqual(intent.principalOnlyRecovery, input.principalOnlyRecovery)
  for (const changed of [
    { principalOnlyFenceRef: undefined }, { principalOnlyRecovery: undefined },
    { principalOnlyFenceRef: ref('unrelated') },
    { principalOnlyRecovery: { ...input.principalOnlyRecovery, revision: input.previousRevision } },
    { principalOnlyRecovery: { ...input.principalOnlyRecovery, receiptRef: { ...input.principalOnlyRecovery.receiptRef, uri: 'gs://sibling/receipts/proof.json' } } },
  ]) assert.throws(() => produce(changed))
})

test('AI-PDM intent producer admits reconciled migration evidence without a retired worker binding', () => {
  const bucket = 'jenfu-platform-prod-aipdm-release'
  const p = { ...profile, application: { ...profile.application, id: 'ai-pdm' },
    artifact: { ...profile.artifact, releaseBucket: bucket }, schemas: { releaseIntent: 'jenfu.dev117.ai-pdm-release-intent.v2' } }
  const lock = { ...sourceLock, ownerApplicationId: 'ai-pdm' }
  const ownRef = name => ({ uri: `gs://${bucket}/receipts/releases/REL-001/${name}.json`, sha256: H64 })
  const input = { sourceLockRef: ownRef('source-lock'), authorizationPolicyRef: ownRef('authorization'), readinessReceiptRef: ownRef('readiness'),
    foundationReceiptRef: ownRef('foundation'), infraReceiptRef: ownRef('infra'), runtimeConfigRef: ownRef('runtime'),
    previousRevision: 'ai-pdm-prod-old', deadlineAt: '2999-01-01T00:00:00.000Z',
    postAbortLedgerReadbackRef: { uri: `gs://${bucket}/receipts/releases/DEV122-RD-LEDGER-LOCAL/${'c'.repeat(64)}/ledger-readback-result.json`, sha256: 'd'.repeat(64) },
    principalOnlyFenceRef: { uri: `gs://${bucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE/${H40}/fence.json`, sha256: 'e'.repeat(64) },
    principalOnlyRecovery: { revision: 'ai-pdm-prod-recovery', serviceUid: 'd65f379b-a342-4eb3-ba22-109aa5f368c5',
      imageDigest: `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-recovery@sha256:${'f'.repeat(64)}`,
      receiptRef: { uri: `gs://${bucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-RECOVERY/${H40}.json`, sha256: '1'.repeat(64) } } }
  const common = { releaseAuthority: true, evidenceScope: 'PRODUCTION_BOUND', status: 'PASS', projectId: 'project' }
  const authority = { ...common, environment: 'production', remainingHumanAction: 0, expiresAt: input.deadlineAt }
  const runtimeConfig = buildRuntimeConfigReceipt({ profile: p, releaseId: 'REL-001', sourceLock: lock,
    plainEnvironment: { NODE_ENV: 'production' }, secretVersions: { SESSION_SECRET: '7' }, observedAt: NOW })
  const values = { sourceLock: lock, authorization: authority, readiness: authority,
    foundation: { ...common, ownerApplicationId: 'shared-foundation', sourceRevision: 'f'.repeat(40) },
    infra: { ...common, migrationRunnerDigest: p.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64) }, runtimeConfig }
  const produce = changed => buildReleaseIntent({ profile: p, releaseId: 'REL-001', input: { ...input, ...changed },
    sourceLock: lock, prerequisiteValues: values, validateIntent: assertDev117ReleaseIntent })
  assert.deepEqual(produce({}).postAbortLedgerReadbackRef, input.postAbortLedgerReadbackRef)
  const appliedRoot = `gs://${bucket}/receipts/releases/DEV122-RD-APPLIED/${'2'.repeat(64)}`
  const appliedMigrationContinuation = { schemaVersion: 'aipdm.applied-migration-continuation.v1', sourceRevision: '3'.repeat(40),
    prepareRef: { uri: `${appliedRoot}/prepare.json`, sha256: '4'.repeat(64) },
    migrateRef: { uri: `${appliedRoot}/migrate.json`, sha256: '5'.repeat(64) },
    ledgerReadbackResultRef: { uri: `gs://${bucket}/receipts/releases/DEV122-RD-LEDGER35/${'6'.repeat(64)}/ledger-readback-result.json`, sha256: '7'.repeat(64) } }
  assert.deepEqual(produce({ appliedMigrationContinuation }).appliedMigrationContinuation, appliedMigrationContinuation)
  const productionShaped = buildReleaseIntent({ profile: p, releaseId: 'REL-001', input: { ...input, appliedMigrationContinuation },
    sourceLock: lock, prerequisiteValues: values, validateIntent: assertDev117ReleaseIntent })
  assert.equal(Object.hasOwn(productionShaped, 'openswxWorkerRef'), false)
  assert.deepEqual(productionShaped.appliedMigrationContinuation, appliedMigrationContinuation)
  const aliased = structuredClone(appliedMigrationContinuation); aliased.migrateRef.uri = aliased.migrateRef.uri.replace('/migrate.json', '/../migrate.json')
  assert.throws(() => produce({ appliedMigrationContinuation: aliased }), /APPLIED_MIGRATION_CONTINUATION_INVALID/u)
  assert.throws(() => produce({ appliedMigrationContinuation,
    openswxWorkerRef: { uri: `gs://${bucket}/receipts/dev-122/openswx-worker/retired.json`, sha256: H64 } }),
  /RETIRED_WORKER_BINDING_REJECTED/u)
  for (const missing of ['postAbortLedgerReadbackRef', 'principalOnlyFenceRef', 'principalOnlyRecovery']) {
    const changed = { ...input, appliedMigrationContinuation }; delete changed[missing]
    assert.throws(() => buildReleaseIntent({ profile: p, releaseId: 'REL-001', input: changed,
      sourceLock: lock, prerequisiteValues: values, validateIntent: assertDev117ReleaseIntent }), /APPLIED_MIGRATION_CONTINUATION_INVALID|RELEASE_INTENT_INVALID/u)
  }
})

// Synthetic payloads exercise the actual producer seam; operational data stays private.
function genericCleanupProducerFixture() {
  const nativeProfile = JSON.parse(readFileSync(new URL('../config/release/dev117-ai-pdm-independent-production-v3.json', import.meta.url)))
  const n1c = JSON.parse(readFileSync(new URL('../config/platform/dev-010-n1c-ai-pdm.json', import.meta.url)))
  const packageValue = buildDev117MigrationPackage(nativeProfile, n1c)
  const base = buildDev117MigrationBundle(nativeProfile, packageValue, H40)
  const payload = { schemaVersion: 'ai-pdm.unlinked-profile-cleanup-operation.v1', ownerApplicationId: 'ai-pdm',
    sourceRevision: H40, migrationSourceSha256: base.bundle.entries[33].sourceSha256,
    operationId: '00000000-0000-4000-8000-000000000001', targetProfileId: 'fixture-profile', targetCompanyId: 'fixture-company' }
  const bytes = Buffer.from(JSON.stringify(payload))
  const cleanupRef = { uri: `gs://${nativeProfile.artifact.releaseBucket}/source/migration-bundles/dev121/unlinked-profile-cleanup/fixture.json`, generation: '7', sha256: sha256(bytes) }
  const p = { ...profile, application: { ...profile.application, id: 'ai-pdm' },
    artifact: { ...profile.artifact, releaseBucket: nativeProfile.artifact.releaseBucket }, schemas: nativeProfile.schemas }
  const lock = { ...sourceLock, ownerApplicationId: 'ai-pdm', migrationManifestSha256: base.bundle.manifestSha256 }
  const ref = name => ({ uri: `gs://${p.artifact.releaseBucket}/receipts/releases/REL-001/${name}.json`, sha256: H64 })
  const input = { sourceLockRef: ref('source-lock'), authorizationPolicyRef: ref('authorization'), readinessReceiptRef: ref('readiness'),
    foundationReceiptRef: ref('foundation'), infraReceiptRef: ref('infra'), runtimeConfigRef: ref('runtime'),
    previousRevision: 'ai-pdm-prod-old', deadlineAt: '2999-01-01T00:00:00.000Z', unlinkedProfileCleanupRef: cleanupRef }
  const common = { releaseAuthority: true, evidenceScope: 'PRODUCTION_BOUND', status: 'PASS', projectId: 'project' }
  const authority = { ...common, environment: 'production', remainingHumanAction: 0, expiresAt: input.deadlineAt }
  const values = { sourceLock: lock, authorization: authority, readiness: authority,
    foundation: { ...common, ownerApplicationId: 'shared-foundation', sourceRevision: 'f'.repeat(40) },
    infra: { ...common, migrationRunnerDigest: p.artifact.migrationRunnerUri + '@sha256:' + 'd'.repeat(64) },
    runtimeConfig: buildRuntimeConfigReceipt({ profile: p, releaseId: 'REL-001', sourceLock: lock,
      plainEnvironment: { NODE_ENV: 'production' }, secretVersions: { SESSION_SECRET: '7' }, observedAt: NOW }) }
  const build = (source, context) => { assert.equal(source, H40); return buildDev117MigrationBundle(nativeProfile, packageValue, source, context) }
  const fields = { sourceLock: 'sourceLockRef', authorization: 'authorizationPolicyRef', readiness: 'readinessReceiptRef', foundation: 'foundationReceiptRef', infra: 'infraReceiptRef', runtimeConfig: 'runtimeConfigRef' }
  const map = new Map(Object.entries(fields).map(([name, field]) => [input[field].uri, values[name]]))
  const writes = [], reads = []
  const transport = { readJson: async ref => ({ value: map.get(ref.uri) }),
    readBytes: async (uri, options) => { reads.push({ uri, options }); return { bytes, metadata: { generation: '7' } } },
    putJson: async (uri, value) => { writes.push({ uri, value }); return { ref: { uri, sha256: sha256(canonicalize(value)) }, value } } }
  const run = changed => executePrerequisiteProducer({ stage: 'release-intent', releaseId: 'REL-001', input, profile: p,
    transport, buildMigrationBundle: build, validateIntent: assertDev117ReleaseIntent, ...changed })
  return { run, input, lock, transport, writes, reads, base, bytes, payload, build }
}
test('generic cleanup producer derives a bound manifest without changing the frozen source lock', async () => {
  const f = genericCleanupProducerFixture(), original = structuredClone(f.lock)
  const result = await f.run()
  assert.deepEqual(f.lock, original)
  assert.notEqual(result.value.migrationManifestSha256, f.lock.migrationManifestSha256)
  assert.deepEqual(result.value.unlinkedProfileCleanupRef, f.input.unlinkedProfileCleanupRef)
  assert.equal(f.reads[0].options.expectedGeneration, '7')
  assert.equal(f.writes.length, 1)
  assert.equal(JSON.stringify(f.writes).includes('fixture-profile'), false)
  const { unlinkedProfileCleanupRef: _, ...plain } = f.input
  const ordinary = await f.run({ input: plain })
  assert.equal(ordinary.value.migrationManifestSha256, original.migrationManifestSha256)
  assert.equal(Object.hasOwn(ordinary.value, 'unlinkedProfileCleanupRef'), false)
})
for (const mutation of ['source-lock', 'generation', 'hash', 'payload-source', 'migration-source', 'bundle-ref', 'bundle-source']) {
  test(`generic cleanup producer rejects ${mutation} before publishing an intent`, async () => {
    const f = genericCleanupProducerFixture(), changed = {}
    if (mutation === 'source-lock') f.lock.migrationManifestSha256 = 'e'.repeat(64)
    else if (mutation === 'generation') f.transport.readBytes = async () => ({ bytes: f.bytes, generation: '8' })
    else if (mutation === 'hash') f.transport.readBytes = async () => ({ bytes: Buffer.from('changed'), generation: '7' })
    else if (mutation === 'payload-source' || mutation === 'migration-source') {
      const payload = { ...f.payload, [mutation === 'payload-source' ? 'sourceRevision' : 'migrationSourceSha256']: 'e'.repeat(mutation === 'payload-source' ? 40 : 64) }
      const bytes = Buffer.from(JSON.stringify(payload)); f.input.unlinkedProfileCleanupRef.sha256 = sha256(bytes)
      f.transport.readBytes = async () => ({ bytes, generation: '7' })
    } else changed.buildMigrationBundle = async (source, context) => {
      const result = f.build(source, context)
      if (context) {
        if (mutation === 'bundle-ref') result.bundle.unlinkedProfileCleanupRef = { ...context.unlinkedProfileCleanupRef, generation: '8' }
        else result.bundle.sourceRevision = 'e'.repeat(40)
      }
      return result
    }
    await assert.rejects(f.run(changed)); assert.equal(f.writes.length, 0)
  })
}
