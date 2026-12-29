import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import test, { after } from 'node:test'
import { fileURLToPath } from 'node:url'
import { LEGACY_STRICT_VALIDATORS, assertDev117NativeJoin, assertDev117ReleaseIntent, assertDev117V3Profile, assertDev117WorkflowSource, assertDev121MigrationOnlyWorkflowSource, buildDev117CandidateTag, buildDev117MigrationBundle, buildDev117MigrationPackage, buildDev117Mutation, verifyDev117MigrationBytes } from './lib/dev117-ai-pdm-continuous-release.mjs'
import { assertProtectedGitHubContext, ownerWorkflowAuthority, assertRuntimeConfig, buildRuntimeConfig, resolvePlainEnvironment } from './lib/dev012-owner-release-runtime.mjs'
import { assertControlledEnvironmentAuthority, assertPreparePrerequisites, assertSessionSnapshotPredecessor, readGitBlob } from './lib/dev012-owner-stage-executor.mjs'
import { dev013L4SequenceStep } from './lib/dev013-l4-transition-sequence.mjs'
import { canonicalize } from './lib/dev012-production-migration-runner.mjs'
import { migrationDispositionFromStageResult, migrationSchemaStageOnlyFromStageResult } from './dev117-ai-pdm-continuous-release.mjs'
import { assertAiPdmMigrationContent } from './lib/dev121-owner-release-proof.mjs'
import { formalAiBindings } from './lib/dev134-formal-ai-bindings.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'))
const readText = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const profile = read('config/release/dev117-ai-pdm-independent-production-v3.json')
const v1 = read('config/release/dev117-ai-pdm-independent-production.json')
const n1c = read('config/platform/dev-010-n1c-ai-pdm.json')
const H = 'a'.repeat(64)
const ref = (name) => ({ uri: `gs://${profile.artifact.releaseBucket}/receipts/${name}.json`, sha256: H })

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex')

test('DEV-121 source-bound production profile makes receiver-only the rollback predecessor', () => {
  assert.equal(profile.environment.fixedValues.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED, '1')
  const receiverProfile = structuredClone(profile)
  // The pre-AI rollback predecessor retains its original environment shape.
  for (const name of Object.keys(formalAiBindings)) delete receiverProfile.environment.fixedValues[name]
  receiverProfile.environment.requiredPlainEnvironmentNames = receiverProfile.environment.requiredPlainEnvironmentNames
    .filter(name => !Object.hasOwn(formalAiBindings, name))
  receiverProfile.environment.fixedValues.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED = '0'
  receiverProfile.environment.fixedValues.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED = '0'
  const receiver = receiverProfile.environment.fixedValues
  assert.equal(receiver.PDM_SESSION_REVOCATION_ENABLED, '1')
  assert.equal(receiver.PDM_SESSION_REVIEWER_AUTHORITY_ENABLED, '1')
  assert.equal(receiver.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED, '0')
  assert.equal(assertDev117V3Profile(profile, v1, n1c), profile)
  const names = Object.keys(receiver).filter(name => name.startsWith('PDM_SESSION_REVOCATION_') ||
    name === 'PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED' || name === 'PDM_SESSION_REVIEWER_AUTHORITY_ENABLED')
  const environment = Object.fromEntries(names.map(name => [name, receiver[name]]))
  const fixtureRevision = { conditions: [{ type: 'Ready', state: 'CONDITION_SUCCEEDED' }], containers: [{ name: profile.runtime.containerName,
    env: Object.entries(environment).map(([name, value]) => ({ name, value })) }] }
  const snapshot = structuredClone(profile)
  snapshot.environment.fixedValues.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED = '1'
  snapshot.environment.fixedValues.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED = '0'
  assert.equal(assertDev117V3Profile(snapshot, v1, n1c), snapshot)
  const runtime = { plainEnvironment: snapshot.environment.fixedValues }
  assert.doesNotThrow(() => assertSessionSnapshotPredecessor(snapshot, runtime, fixtureRevision))
  assert.throws(() => assertSessionSnapshotPredecessor(snapshot, runtime, null), /SESSION_SNAPSHOT_REQUIRES_RECEIVER_BASELINE/u)
  const snapshotRevision = structuredClone(fixtureRevision)
  snapshotRevision.containers[0].env.find(row => row.name === 'PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED').value = '1'
  assert.doesNotThrow(() => assertSessionSnapshotPredecessor(snapshot, runtime, snapshotRevision))
  for (const [name, bad] of [
    ['PDM_SESSION_REVOCATION_ENABLED', '0'],
    ['PDM_SESSION_REVIEWER_AUTHORITY_ENABLED', '0'],
    ['PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED', 'unknown'],
    ['PDM_SESSION_REVOCATION_AUDIENCE', 'https://wrong.example'],
    ['PDM_SESSION_REVOCATION_PLATFORM_SUBJECT', '00000000'],
    ['PDM_SESSION_REVOCATION_PLATFORM_EMAIL', 'other@example.test'],
  ]) {
    const drift = structuredClone(fixtureRevision)
    drift.containers[0].env.find(row => row.name === name).value = bad
    assert.throws(() => assertSessionSnapshotPredecessor(snapshot, runtime, drift), /SESSION_SNAPSHOT_REQUIRES_RECEIVER_BASELINE/u)
    if (name !== 'PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED') {
      const invalid = structuredClone(snapshot)
      invalid.environment.fixedValues[name] = bad
      assert.throws(() => assertDev117V3Profile(invalid, v1, n1c), /session revocation workload/u)
    }
  }
  const shared = structuredClone(snapshot)
  shared.environment.fixedValues.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED = '1'
  const sharedRuntime = { plainEnvironment: shared.environment.fixedValues }
  assert.equal(assertDev117V3Profile(shared, v1, n1c), shared)
  assert.throws(() => assertSessionSnapshotPredecessor(shared, sharedRuntime, snapshotRevision),
    /SHARED_REVIEW_REQUIRES_COMPATIBLE_BASELINE/u)
  const compatible = structuredClone(snapshotRevision)
  compatible.containers[0].env.push({ name: 'PDM_SHARED_WORK_REVIEW_WRITE_ENABLED', value: '0' })
  assert.doesNotThrow(() => assertSessionSnapshotPredecessor(shared, sharedRuntime, compatible))
  shared.environment.fixedValues.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED = '0'
  assert.throws(() => assertDev117V3Profile(shared, v1, n1c), /Shared review writes require/u)
  const previous = Object.fromEntries(receiverProfile.environment.requiredPlainEnvironmentNames
    .filter(name => !Object.hasOwn(receiver, name) && !Object.hasOwn(profile.environment.controlledValues, name))
    .map(name => [name, 'existing-bound-value']))
  const receiverRuntime = buildRuntimeConfig(receiverProfile, {
    plainEnvironment: resolvePlainEnvironment(receiverProfile, previous, { PDM_JENFU_SSO_HANDOFF_MODE: 'on' }),
    secretVersions: Object.fromEntries(profile.environment.requiredSecretNames.map(name => [name, '1']))
  })
  assert.throws(() => assertRuntimeConfig(snapshot, receiverRuntime), /RUNTIME_CONFIG_READBACK_MISMATCH/u)
  assert.doesNotThrow(() => assertSessionSnapshotPredecessor(receiverProfile, receiverRuntime, null))
})

test('short-lived permission diagnostics require a fixed boolean and strict UTC expiry', () => {
  assert.equal(profile.environment.fixedValues.PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS, '0')
  assert.equal(profile.environment.fixedValues.PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS_UNTIL, '2026-11-16T04:50:00Z')
  assert.equal(assertDev117V3Profile(profile, v1, n1c), profile)
  for (const [name, value] of [
    ['PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS', 'true'],
    ['PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS_UNTIL', 'tomorrow'],
  ]) {
    const changed = structuredClone(profile)
    changed.environment.fixedValues[name] = value
    assert.throws(() => assertDev117V3Profile(changed, v1, n1c), { code: 'ENVIRONMENT_VALUE_DRIFT' })
  }
  const missing = structuredClone(profile)
  delete missing.environment.fixedValues.PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS_UNTIL
  assert.throws(() => assertDev117V3Profile(missing, v1, n1c), { code: 'ENVIRONMENT_VALUE_DRIFT' })
})

test('DEV-121 operator provider proof retains app-owned reads and removes retired OpenSWX recovery access', () => {
  const identity = readText('infra/google-cloud/dev-117-production-release/identity.tf')
  const artifact = readText('infra/google-cloud/dev-117-production-release/artifact.tf')
  const migration = readText('infra/google-cloud/dev-117-production-release/migration.tf')
  const infraPlan = read('config/release/dev117-production-release-infra-plan.json')
  const block = (source, type, name) => source.match(
    new RegExp(`resource "${type}" "${name}" \\{[\\s\\S]*?\\n\\}`, 'u'))?.[0] ?? ''
  const role = block(identity, 'google_project_iam_custom_role', 'migrator_build_get')
  const buildGrant = block(identity, 'google_project_iam_member', 'migrator_build_get')
  const imageGrant = block(artifact, 'google_artifact_registry_repository_iam_member', 'migrator_proof_image_reader')
  const sourceGrant = block(migration, 'google_storage_bucket_iam_member', 'migrator_release_source_viewer')
  const rdReadbackGrant = block(migration, 'google_storage_bucket_iam_member', 'migrator_rd_permission_readback_viewer')
  assert.match(role, /count\s+= var\.incident_runtime_enabled \? 1 : 0/u)
  assert.match(role, /permissions\s+= \["cloudbuild\.builds\.get", "serviceusage\.services\.use"\]/u)
  assert.doesNotMatch(role, /builds\.(?:create|list|update)|\bdelete\b/u)
  assert.match(buildGrant, /role\s+= google_project_iam_custom_role\.migrator_build_get\[0\]\.name/u)
  assert.match(buildGrant, /member\s+= "serviceAccount:\$\{data\.google_service_account\.migrator\.email\}"/u)
  assert.match(imageGrant, /repository\s+= google_artifact_registry_repository\.release\.name[\s\S]*role\s+= "roles\/artifactregistry\.reader"[\s\S]*data\.google_service_account\.migrator\.email/u)
  assert.match(sourceGrant, /role\s+= "roles\/storage\.objectViewer"[\s\S]*data\.google_service_account\.migrator\.email/u)
  assert.match(sourceGrant, /objects\/source\/releases\//u)
  assert.doesNotMatch(sourceGrant, /orgmaster-release|platform-release|objectAdmin/u)
  assert.match(rdReadbackGrant, /count\s+= var\.incident_runtime_enabled \? 1 : 0[\s\S]*role\s+= "roles\/storage\.objectViewer"[\s\S]*data\.google_service_account\.migrator\.email/u)
  assert.match(rdReadbackGrant, /objects\/source\/rd-permission-readback\//u)
  assert.doesNotMatch(migration, /openswx-dispatch-recovery|migrator_openswx_dispatch_recovery_viewer/iu)
  assert.doesNotMatch(rdReadbackGrant, /orgmaster-release|platform-release|objectAdmin|objectUser/u)
  const addresses = [
    'google_project_iam_custom_role.migrator_build_get[0]',
    'google_project_iam_member.migrator_build_get[0]',
    'google_artifact_registry_repository_iam_member.migrator_proof_image_reader[0]',
    'google_storage_bucket_iam_member.migrator_release_source_viewer[0]',
    'google_storage_bucket_iam_member.migrator_rd_permission_readback_viewer[0]',
  ]
  for (const address of addresses) {
    assert.equal(infraPlan.stageBAdditional.filter((item) => item === address).length, 1)
    assert.ok(!infraPlan.stageA.includes(address))
  }
  assert.deepEqual(infraPlan.stageBAdditional.filter((address) => /openswx/iu.test(address)), [])
})

function controlledPrerequisites(ownerProfile, runtimeConfig) {
  const intent = { releaseId: 'DEV013-L4-AIPDM-001', sourceRevision: 'b'.repeat(40) }
  const common = { ownerApplicationId: ownerProfile.application.id, projectId: ownerProfile.target.projectId, releaseId: intent.releaseId, sourceRevision: intent.sourceRevision, environment: 'production', observedAt: '2999-01-01T00:00:00.000Z', expiresAt: '2999-01-01T08:00:00.000Z', remainingHumanAction: 0, status: 'PASS', releaseAuthority: true, evidenceScope: 'PRODUCTION_BOUND' }
  const predecessorReceiptRef = { uri: 'gs://jenfu-platform-prod-platform-release/receipts/dev013/platform-accept.json', sha256: '9'.repeat(64) }
  const previousControlledEnvironment = { PDM_JENFU_SSO_HANDOFF_MODE: 'off' }
  const controlledEnvironment = { PDM_JENFU_SSO_HANDOFF_MODE: 'on' }
  const transition = { field: 'PDM_JENFU_SSO_HANDOFF_MODE', from: 'off', to: 'on', action: 'activate', predecessorReceiptRef }
  const sequenceStep = dev013L4SequenceStep(ownerProfile.application.id, transition, previousControlledEnvironment, controlledEnvironment)
  const sequenceRoot = { schemaVersion: 'jenfu.dev013.l4-sequence-root.v2', authorizationId: 'DEV013-L4-AUTH-TEST0001', authorizationStatementSha256: '7'.repeat(64), manifestSha256: '8'.repeat(64), authorizedAt: common.observedAt, expiresAt: common.expiresAt, receiptRef: { uri: 'gs://jenfu-platform-prod-platform-release/receipts/dev013/root.json', sha256: '8'.repeat(64) } }
  return { intent, values: {
    sourceLock: { ...common, clean: true, status: 'SOURCE_FROZEN' },
    authorization: { ...common, schemaVersion: 'jenfu.dev013.l4-owner-transition-authorization.v1', authorizationBasis: 'OPERATOR_INVOKED_DEV013_L4' },
    readiness: { ...common, schemaVersion: 'jenfu.dev013.l4-owner-transition-readiness.v2', devId: 'DEV-013', slice: '013-R1', sequenceRoot, sequenceStep, previousControlledEnvironment, controlledEnvironment, transition },
    foundation: { ...common, ownerApplicationId: 'shared-foundation' },
    infra: { ...common, migrationRunnerDigest: `${ownerProfile.artifact.migrationRunnerUri}@sha256:${'c'.repeat(64)}` },
    runtimeConfig: { ...common, status: 'VERIFIED', runtimeConfig },
  } }
}

after(() => {
  if (process.env.DEV012_EMIT_OWNER_REPORT !== '1') return
  const sources = [
    'config/release/dev117-ai-pdm-independent-production-v3.json',
    'scripts/dev117-ai-pdm-continuous-release.mjs',
    'scripts/lib/dev117-ai-pdm-continuous-release.mjs',
    'scripts/lib/dev012-owner-release-runtime.mjs',
    'scripts/lib/dev012-owner-stage-executor.mjs',
    'src/lib/request-origin.ts',
    '.github/workflows/deploy-ai-pdm-independent-production.yml',
    'package.json',
  ].map((file) => ({ file, sha256: sha256(readGitBlob(root, file)) }))
  const profileBytes = readGitBlob(root, 'config/release/dev117-ai-pdm-independent-production-v3.json')
  const historicalProfileBytes = readGitBlob(root, 'config/release/dev117-ai-pdm-independent-production-v2.json')
  const endpoint = {
    projectId: profile.target.projectId,
    projectNumber: profile.target.projectNumber,
    region: profile.target.region,
    serviceName: profile.target.serviceName,
    canonicalOrigin: profile.target.canonicalOrigin,
    entryPolicy: profile.target.entryPolicy,
  }
  console.log(`DEV012_OWNER_REPORT=${JSON.stringify({
    schemaVersion: 'jenfu.dev012.s1c-owner-report.v1',
    caseId: 'S1B-20',
    contractVersion: profile.profileVersion,
    contractSha256: profile.contractSha256,
    sourceSnapshotSha256: sha256(Buffer.from(JSON.stringify(sources))),
    sourceFiles: sources,
    ownerApplicationId: 'ai-pdm',
    ownerProfileRef: 'config/release/dev117-ai-pdm-independent-production-v3.json',
    ownerProfileSha256: sha256(profileBytes),
    historicalProfileRef: 'config/release/dev117-ai-pdm-independent-production-v2.json',
    historicalProfileSha256: sha256(historicalProfileBytes),
    ownerBoundary: { workflowJobs: profile.workflow.jobs, candidateOriginEnvironmentName: profile.environment.candidateOriginEnvironmentName, entrypointOperation: profile.operations.CONFIGURE_ENTRYPOINT, edge: profile.edge },
    expectedEndpointTuple: endpoint,
    observedEndpointTuple: endpoint,
    evidenceRefs: ['npm:test:dev-117:continuous'],
    result: 'PASS',
    failureCode: null,
    cleanup: { providerMutations: 0, databaseMutations: 0, trafficMutations: 0, credentialReads: 0, runtimeResidue: 0 },
  })}`)
})

test('S1B-20 AI-PDM v3 direct-run profile and strict v1 retention', () => {
  assertDev117V3Profile(profile, v1, n1c)
  assert.equal(profile.environment.fixedValues.PDM_JENFU_PLATFORM_AUTH_MODE, 'on')
  assert.equal(profile.environment.fixedValues.PDM_JENFU_ENTITLEMENT_MODE, 'enforce')
  assert.equal(profile.environment.controlledValues.PDM_JENFU_SSO_HANDOFF_MODE.defaultValue, 'off')
  assert.deepEqual(profile.environment.controlledValues.PDM_JENFU_SSO_HANDOFF_MODE.allowedValues, ['off', 'on'])
  assert.equal(profile.environment.fixedValues.PDM_JENFU_SSO_BROKER_ORIGIN, 'https://jenfu-platform-prod-9536592944.asia-east1.run.app')
  assert.equal(profile.environment.fixedValues.JENFU_IDENTITY_AUDIENCE, profile.target.projectId)
  const drifted = structuredClone(profile)
  drifted.environment.fixedValues.PDM_JENFU_PLATFORM_AUTH_MODE = 'off'
  assert.throws(() => assertDev117V3Profile(drifted, v1, n1c), /production identity, entitlement, database, SSO guard or direct-origin environment mismatch/u)
  const priorPlainEnvironment = Object.fromEntries(profile.environment.requiredPlainEnvironmentNames.filter((name) => !['PDM_JENFU_SSO_HANDOFF_MODE', 'PDM_JENFU_SSO_BROKER_ORIGIN'].includes(name)).map((name) => [name, profile.environment.fixedValues[name] ?? `plain-${name}`]))
  const plainEnvironment = resolvePlainEnvironment(profile, priorPlainEnvironment, { PDM_JENFU_SSO_HANDOFF_MODE: 'on' })
  const secretVersions = Object.fromEntries(profile.environment.requiredSecretNames.map((name) => [name, '1']))
  assert.equal(buildRuntimeConfig(profile, { plainEnvironment, secretVersions }).plainEnvironment.PDM_JENFU_SSO_HANDOFF_MODE, 'on')
  assert.throws(() => resolvePlainEnvironment(profile, priorPlainEnvironment, { PDM_JENFU_SSO_HANDOFF_MODE: 'accept' }), /RUNTIME_CONFIG_READBACK_MISMATCH/u)
  assert.equal(Object.keys(LEGACY_STRICT_VALIDATORS).length, 5)
  assert.ok(Object.values(LEGACY_STRICT_VALIDATORS).every((fn) => typeof fn === 'function'))
})

test('DEV-121 one serving instance shares six connections through the V3 application and proxy', () => {
  const previous = Object.fromEntries(profile.environment.requiredPlainEnvironmentNames
    .filter(name => !Object.hasOwn(profile.environment.fixedValues, name) && !Object.hasOwn(profile.environment.controlledValues, name))
    .map(name => [name, 'fixture-public-value']))
  const runtime = buildRuntimeConfig(profile, {
    plainEnvironment: resolvePlainEnvironment(profile, previous),
    secretVersions: Object.fromEntries(profile.environment.requiredSecretNames.map(name => [name, '1'])),
  })
  assertRuntimeConfig(profile, runtime)
  assert.equal(runtime.template.scaling.maxInstanceCount, 1)
  const app = runtime.template.containers.find(container => container.name === profile.runtime.containerName)
  const proxy = runtime.template.containers.find(container => container.name === profile.runtime.cloudSqlProxyContainer)
  const name = 'PDM_CLOUD_SQL_POOL_MAX'
  assert.deepEqual(app.env.filter(entry => entry.name === name), [{ name, value: '6' }])
  assert.deepEqual(proxy.args.filter(arg => arg.startsWith('--max-connections=')), ['--max-connections=6'])
  for (const delta of [{ poolMax: 8, cloudSqlProxyMaximumConnections: 8 }, { cloudSqlProxyMaximumConnections: 24 }, { maxInstances: 2 }]) {
    const drift = structuredClone(profile)
    Object.assign(drift.runtime, delta)
    assert.throws(() => assertDev117V3Profile(drift, v1, n1c), { code: 'RUNTIME_OR_STATE_MISMATCH' })
  }
  const drift = structuredClone(profile)
  drift.environment.fixedValues[name] = '8'
  assert.throws(() => assertDev117V3Profile(drift, v1, n1c), { code: 'ENVIRONMENT_VALUE_DRIFT' })
  assert.throws(() => resolvePlainEnvironment(profile, { ...previous, [name]: '8' }), /RUNTIME_CONFIG_READBACK_MISMATCH/u)
  proxy.args[proxy.args.indexOf('--max-connections=6')] = '--max-connections=24'
  assert.throws(() => assertRuntimeConfig(profile, runtime), /RUNTIME_CONFIG_READBACK_MISMATCH/u)
})

test('DEV-121 business storage runtime binds the own bucket and rejects local or credential fallback', () => {
  const bindings = {
    PDM_STORAGE_PROVIDER: 'google_cloud_storage',
    PDM_GCS_PROJECT_ID: 'jenfu-platform-prod',
    PDM_GCS_BUCKET: 'jenfu-platform-prod-aipdm-files',
    PDM_GCS_LIVE_ENABLED: '1',
  }
  const previous = Object.fromEntries(profile.environment.requiredPlainEnvironmentNames
    .filter(name => !Object.hasOwn(profile.environment.fixedValues, name) && !Object.hasOwn(profile.environment.controlledValues, name))
    .map(name => [name, 'fixture-public-value']))
  const runtime = buildRuntimeConfig(profile, {
    plainEnvironment: resolvePlainEnvironment(profile, previous),
    secretVersions: Object.fromEntries(profile.environment.requiredSecretNames.map(name => [name, '1'])),
  })
  assertRuntimeConfig(profile, runtime)
  const application = runtime.template.containers.find(container => container.name === profile.runtime.containerName)
  for (const [name, value] of Object.entries(bindings)) {
    assert.equal(runtime.plainEnvironment[name], value)
    assert.deepEqual(application.env.filter(entry => entry.name === name), [{ name, value }])
    const missing = structuredClone(profile)
    missing.environment.requiredPlainEnvironmentNames = missing.environment.requiredPlainEnvironmentNames.filter(key => key !== name)
    assert.throws(() => assertDev117V3Profile(missing, v1, n1c), { code: 'ENVIRONMENT_SET_DRIFT' })
    const missingFixedValue = structuredClone(profile)
    delete missingFixedValue.environment.fixedValues[name]
    assert.throws(() => assertDev117V3Profile(missingFixedValue, v1, n1c), { code: 'ENVIRONMENT_VALUE_DRIFT' })
    const missingRuntime = structuredClone(runtime)
    delete missingRuntime.plainEnvironment[name]
    assert.throws(() => assertRuntimeConfig(profile, missingRuntime), { code: 'RUNTIME_CONFIG_READBACK_MISMATCH' })
  }
  for (const [name, value] of [
    ['PDM_STORAGE_PROVIDER', 'local_repository'],
    ['PDM_GCS_PROJECT_ID', 'jenfu-ai-pdm-prod'],
    ['PDM_GCS_BUCKET', profile.artifact.releaseBucket],
    ['PDM_GCS_BUCKET', 'jenfu-platform-prod-orgmaster-release'],
    ['PDM_GCS_LIVE_ENABLED', '0'],
  ]) {
    const drift = structuredClone(profile)
    drift.environment.fixedValues[name] = value
    assert.throws(() => assertDev117V3Profile(drift, v1, n1c), { code: 'ENVIRONMENT_VALUE_DRIFT' })
    assert.throws(() => resolvePlainEnvironment(profile, { ...previous, [name]: value }), { code: 'RUNTIME_CONFIG_READBACK_MISMATCH' })
    const forgedRuntime = structuredClone(runtime)
    forgedRuntime.plainEnvironment[name] = value
    forgedRuntime.template.containers.find(container => container.name === profile.runtime.containerName)
      .env.find(entry => entry.name === name).value = value
    forgedRuntime.serviceTemplateSha256 = sha256(canonicalize(forgedRuntime.template))
    assert.throws(() => assertRuntimeConfig(profile, forgedRuntime), { code: 'RUNTIME_CONFIG_READBACK_MISMATCH' })
  }
  for (const name of ['GOOGLE_APPLICATION_CREDENTIALS', 'PDM_GCS_ACCESS_TOKEN', 'NEXT_PUBLIC_GCS_BUCKET']) {
    assert.ok(!profile.environment.requiredPlainEnvironmentNames.includes(name))
    assert.throws(() => resolvePlainEnvironment(profile, { ...previous, [name]: 'forbidden' }), { code: 'RUNTIME_CONFIG_READBACK_MISMATCH' })
  }
})

test('DEV-122 settings provider is a fixed server binding, never a key or a latest reference', () => {
  const bindings = { PDM_SETTINGS_SECRET_PROVIDER: 'google_secret_manager',
    PDM_GCP_PROJECT_ID: 'jenfu-platform-prod', PDM_GCP_EXPECTED_PROJECT_NUMBER: '9536592944',
    PDM_SOLIDWORKS_DOCUMENT_MANAGER_SECRET_ID: 'aipdm-prod-solidworks-document-manager-key',
    PDM_ENABLE_GCP_SECRET_READS: 'true', PDM_ENABLE_GCP_SECRET_WRITES: 'true' }
  const previous = Object.fromEntries(profile.environment.requiredPlainEnvironmentNames
    .filter(name => !Object.hasOwn(profile.environment.fixedValues, name) && !Object.hasOwn(profile.environment.controlledValues, name))
    .map(name => [name, 'fixture-public-value']))
  const runtime = buildRuntimeConfig(profile, { plainEnvironment: resolvePlainEnvironment(profile, previous),
    secretVersions: Object.fromEntries(profile.environment.requiredSecretNames.map(name => [name, '1'])) })
  for (const [name, value] of Object.entries(bindings)) {
    assert.equal(runtime.plainEnvironment[name], value)
    assert.deepEqual(runtime.template.containers.find(container => container.name === profile.runtime.containerName)
      .env.filter(entry => entry.name === name), [{ name, value }])
    const missing = structuredClone(profile)
    missing.environment.requiredPlainEnvironmentNames = missing.environment.requiredPlainEnvironmentNames.filter(key => key !== name)
    assert.throws(() => assertDev117V3Profile(missing, v1, n1c), { code: 'ENVIRONMENT_SET_DRIFT' })
    const missingFixed = structuredClone(profile)
    delete missingFixed.environment.fixedValues[name]
    assert.throws(() => assertDev117V3Profile(missingFixed, v1, n1c), { code: 'ENVIRONMENT_VALUE_DRIFT' })
    const absent = structuredClone(runtime)
    delete absent.plainEnvironment[name]
    assert.throws(() => assertRuntimeConfig(profile, absent), { code: 'RUNTIME_CONFIG_READBACK_MISMATCH' })
  }
  for (const [name, value] of [
    ['PDM_SETTINGS_SECRET_PROVIDER', 'windows_dpapi'], ['PDM_GCP_PROJECT_ID', 'jenfu-ai-pdm-prod'],
    ['PDM_GCP_PROJECT_ID', '9536592944'],
    ...['', 'jenfu-platform-prod', '9536592945', '0', '09536592944', '-1', '1.0', '1e3', ' 9536592944 ', '9536592944\n'].map(value => ['PDM_GCP_EXPECTED_PROJECT_NUMBER', value]),
    ['PDM_SOLIDWORKS_DOCUMENT_MANAGER_SECRET_ID', 'other-secret'],
    ['PDM_SOLIDWORKS_DOCUMENT_MANAGER_SECRET_ID', 'aipdm-prod-solidworks-document-manager-key/versions/latest'],
    ['PDM_ENABLE_GCP_SECRET_READS', 'false'], ['PDM_ENABLE_GCP_SECRET_WRITES', 'false']
  ]) {
    const changed = structuredClone(profile)
    changed.environment.fixedValues[name] = value
    assert.throws(() => assertDev117V3Profile(changed, v1, n1c), { code: 'ENVIRONMENT_VALUE_DRIFT' })
    assert.throws(() => resolvePlainEnvironment(profile, { ...previous, [name]: value }), { code: 'RUNTIME_CONFIG_READBACK_MISMATCH' })
    const forged = structuredClone(runtime)
    forged.plainEnvironment[name] = value
    forged.template.containers.find(container => container.name === profile.runtime.containerName).env.find(entry => entry.name === name).value = value
    forged.serviceTemplateSha256 = sha256(canonicalize(forged.template))
    assert.throws(() => assertRuntimeConfig(profile, forged), { code: 'RUNTIME_CONFIG_READBACK_MISMATCH' })
  }
  for (const name of ['PDM_SOLIDWORKS_DOCUMENT_MANAGER_KEY', 'PDM_SW_DOCUMENT_MANAGER_LICENSE_KEY',
    'SOLIDWORKS_DOCUMENT_MANAGER_KEY', 'PDM_ALLOW_WORKER_ENV_SECRET_FALLBACK', 'NEXT_PUBLIC_SOLIDWORKS_DOCUMENT_MANAGER_KEY']) {
    assert.ok(!profile.environment.requiredPlainEnvironmentNames.includes(name))
    assert.ok(!profile.environment.requiredSecretNames.includes(name))
    assert.throws(() => resolvePlainEnvironment(profile, { ...previous, [name]: 'forbidden' }), { code: 'RUNTIME_CONFIG_READBACK_MISMATCH' })
  }
})

test('DEV-122 Secret source is B-only and grants exactly add/access on the own Secret', () => {
  const source = readText('infra/google-cloud/dev-117-production-release/solidworks-document-manager-secret.tf')
  const plan = read('config/release/dev117-production-release-infra-plan.json')
  const addresses = ['google_secret_manager_secret.solidworks_document_manager[0]',
    'google_project_iam_custom_role.solidworks_document_manager_runtime[0]',
    'google_secret_manager_secret_iam_member.solidworks_document_manager_runtime[0]']
  for (const address of addresses) {
    assert.equal(plan.stageBAdditional.filter(value => value === address).length, 1)
    assert.ok(!plan.stageA.includes(address))
  }
  assert.equal((source.match(/count\s+= var\.incident_runtime_enabled \? 1 : 0/gu) ?? []).length, 3)
  assert.match(source, /secret_id\s+= "aipdm-prod-solidworks-document-manager-key"/u)
  assert.match(source, /deletion_protection\s+= true/u)
  assert.match(source, /prevent_destroy\s+= true/u)
  assert.match(source, /replication \{\s+auto \{\}/u)
  assert.match(source, /role_id\s+= "aipdmSolidworksDocumentManagerRuntime"/u)
  assert.match(source, /permissions\s+= \["secretmanager\.versions\.add", "secretmanager\.versions\.access"\]/u)
  assert.match(source, /secret_id\s+= google_secret_manager_secret\.solidworks_document_manager\[0\]\.secret_id/u)
  assert.match(source, /role\s+= google_project_iam_custom_role\.solidworks_document_manager_runtime\[0\]\.name/u)
  assert.match(source, /member\s+= "serviceAccount:\$\{data\.google_service_account\.runtime\.email\}"/u)
  assert.doesNotMatch(source, /resource "google_(?:project_iam_member|secret_manager_secret_version)"|roles\/secretmanager|secret_data|versions\.(?:destroy|delete|disable|enable)/u)
})

test('AI-PDM owner prepare requires sealed DEV-013 authority before handoff on', () => {
  const priorPlainEnvironment = Object.fromEntries(profile.environment.requiredPlainEnvironmentNames
    .filter((name) => !Object.hasOwn(profile.environment.fixedValues, name) && !Object.hasOwn(profile.environment.controlledValues, name))
    .map((name) => [name, 'fixture-public-value']))
  const plainEnvironment = resolvePlainEnvironment(profile, priorPlainEnvironment, { PDM_JENFU_SSO_HANDOFF_MODE: 'on' })
  const runtimeConfig = buildRuntimeConfig(profile, { plainEnvironment, secretVersions: Object.fromEntries(profile.environment.requiredSecretNames.map((name) => [name, '1'])) })
  const fixture = controlledPrerequisites(profile, runtimeConfig)
  assert.equal(assertPreparePrerequisites({ ...fixture, profile }).runtimeConfig, runtimeConfig)
  assert.equal(assertControlledEnvironmentAuthority({ ...fixture, profile, runtime: runtimeConfig, previousControlledEnvironment: { PDM_JENFU_SSO_HANDOFF_MODE: 'off' } }), undefined)
  fixture.values.readiness.controlledEnvironment.PDM_JENFU_SSO_HANDOFF_MODE = 'off'
  assert.throws(() => assertPreparePrerequisites({ ...fixture, profile }), /CONTROLLED_ENVIRONMENT_AUTHORITY_INVALID/u)
  const offPlain = resolvePlainEnvironment(profile, priorPlainEnvironment, { PDM_JENFU_SSO_HANDOFF_MODE: 'off' })
  const offRuntime = buildRuntimeConfig(profile, { plainEnvironment: offPlain, secretVersions: runtimeConfig.secretVersions })
  fixture.values.readiness.controlledEnvironment.PDM_JENFU_SSO_HANDOFF_MODE = 'off'
  fixture.values.readiness.transition = { ...fixture.values.readiness.transition, from: 'on', to: 'off', action: 'rollback' }
  fixture.values.readiness.previousControlledEnvironment = { PDM_JENFU_SSO_HANDOFF_MODE: 'on' }
  fixture.values.readiness.sequenceStep = dev013L4SequenceStep(profile.application.id, fixture.values.readiness.transition, fixture.values.readiness.previousControlledEnvironment, fixture.values.readiness.controlledEnvironment)
  assert.equal(assertControlledEnvironmentAuthority({ ...fixture, profile, runtime: offRuntime, previousControlledEnvironment: { PDM_JENFU_SSO_HANDOFF_MODE: 'on' } }), undefined)
})

test('AI-PDM routine release carries handoff on only from the exact active baseline', () => {
  const priorPlainEnvironment = Object.fromEntries(profile.environment.requiredPlainEnvironmentNames
    .filter((name) => !Object.hasOwn(profile.environment.fixedValues, name) && !Object.hasOwn(profile.environment.controlledValues, name))
    .map((name) => [name, 'fixture-public-value']))
  const runtimeConfig = buildRuntimeConfig(profile, { plainEnvironment: resolvePlainEnvironment(profile, priorPlainEnvironment, { PDM_JENFU_SSO_HANDOFF_MODE: 'on' }), secretVersions: Object.fromEntries(profile.environment.requiredSecretNames.map((name) => [name, '1'])) })
  const fixture = controlledPrerequisites(profile, runtimeConfig)
  fixture.intent.previousRevision = 'ai-pdm-prod-active'
  fixture.intent.baselineIntentRef = ref('baseline-intent')
  const routine = { ownerApplicationId: 'ai-pdm', projectId: profile.target.projectId, releaseId: fixture.intent.releaseId, sourceRevision: fixture.intent.sourceRevision, environment: 'production', baselineIntentRef: fixture.intent.baselineIntentRef, previousRevision: fixture.intent.previousRevision, expiresAt: '2999-01-01T08:00:00.000Z', remainingHumanAction: 0, status: 'PASS', releaseAuthority: true, evidenceScope: 'PRODUCTION_BOUND' }
  fixture.values.authorization = { ...routine, schemaVersion: 'jenfu.dev012.routine-owner-authorization.v1', authorizationBasis: 'OPERATOR_INVOKED_DEPLOY_PRODUCTION' }
  fixture.values.readiness = { ...routine, schemaVersion: 'jenfu.dev012.routine-owner-readiness.v1' }
  assert.equal(assertPreparePrerequisites({ ...fixture, profile }).runtimeConfig, runtimeConfig)
  assert.equal(assertControlledEnvironmentAuthority({ ...fixture, profile, runtime: runtimeConfig, previousControlledEnvironment: { PDM_JENFU_SSO_HANDOFF_MODE: 'on' } }), undefined)
  assert.throws(() => assertControlledEnvironmentAuthority({ ...fixture, profile, runtime: runtimeConfig, previousControlledEnvironment: { PDM_JENFU_SSO_HANDOFF_MODE: 'off' } }), /CONTROLLED_ENVIRONMENT_AUTHORITY_INVALID/u)
})

test('S1B-20 AI-PDM historical migration prefix and forward-only owner additions', () => {
  const files = new Map(profile.migrations.entries.map((entry) => [entry.path, fs.readFileSync(new URL(`../${entry.path}`, import.meta.url))]))
  assert.equal(verifyDev117MigrationBytes(profile, files), true)
  const bundle = buildDev117MigrationBundle(profile, buildDev117MigrationPackage(profile, n1c), 'a'.repeat(40))
  assert.equal(bundle.bundle.entries.length, profile.migrations.entries.length)
  assert.equal(bundle.bundle.baselineCount, 15)
  assert.deepEqual(bundle.bundle.entries.slice(17).map((entry) => entry.version),
    ['ai-pdm-067', 'ai-pdm-068', 'ai-pdm-069', 'ai-pdm-070', 'ai-pdm-071', 'ai-pdm-072', 'ai-pdm-073', 'ai-pdm-074', 'ai-pdm-075', 'ai-pdm-076', 'ai-pdm-078', 'ai-pdm-079', 'ai-pdm-080', 'ai-pdm-081', 'ai-pdm-082', 'ai-pdm-083', 'ai-pdm-084', 'ai-pdm-085', 'ai-pdm-086', 'ai-pdm-087', 'ai-pdm-088', 'ai-pdm-089', 'ai-pdm-090', 'ai-pdm-096', 'ai-pdm-101', 'ai-pdm-102', 'ai-pdm-103', 'ai-pdm-104', 'ai-pdm-105', 'ai-pdm-106', 'ai-pdm-107', 'ai-pdm-108','ai-pdm-109', 'ai-pdm-111', 'ai-pdm-112', 'ai-pdm-113', 'ai-pdm-114', 'ai-pdm-115', 'ai-pdm-116', 'ai-pdm-117', 'ai-pdm-118', 'ai-pdm-119', 'ai-pdm-120', 'ai-pdm-121', 'ai-pdm-122', 'ai-pdm-123'])
  assert.deepEqual(profile.migrations.entries[29], { order: 30,
    path: 'db/postgres/080_dev122_settings_secret_activation_intents.sql',
    sha256: '5584b7f933f61b59331f5aeb87a5fe647f52d6cb30c462c63549d017522a9713' })
  assert.deepEqual(profile.migrations.entries[30], { order: 31,
    path: 'db/postgres/081_dev121_principal_role_catalog_v6.sql',
    sha256: 'c3f4d0465e39cd54a8c8b9a676811b4c3e158aa5a1b2c7945981c05bdeef7284' })
  assert.deepEqual(profile.migrations.entries[31], { order: 32,
    path: 'db/postgres/082_dev122_openswx_auxiliary_jobs.sql',
    sha256: '9f4ff68fc4401d1c1ed6920014e841d33647aaa6a4cbdbac60573ca9b22c8000' })
  assert.deepEqual(profile.migrations.entries[32], { order: 33,
    path: 'db/postgres/083_dev121_authorized_first_login_account.sql',
    sha256: 'a99df76b8fc146a916930a05286433568aa432710d2a6eccc1c47f08ba780da9' })
  assert.deepEqual(profile.migrations.entries[33], { order: 34,
    path: 'db/postgres/084_dev121_unlinked_legacy_profile_cleanup.sql',
    sha256: '6be6eb8cdc4ffb6f83883a17220066d4f91efd0f374b32cee0b50d299eb991e1' })
  assert.equal(bundle.bundle.entries[33].sourceSha256, '6be6eb8cdc4ffb6f83883a17220066d4f91efd0f374b32cee0b50d299eb991e1')
  assert.equal(bundle.bundle.entries[33].appliedSha256, sha256(Buffer.from(bundle.bundle.entries[33].sqlBase64, 'base64')))
  assert.deepEqual(profile.migrations.entries[34], { order: 35,
    path: 'db/postgres/085_dev121_principal_role_catalog_v7.sql',
    sha256: '308fad28b4abfe1bc2106b79c1f410fad2cf2f6c2a0b3559517362f4ba6e7cba' })
  assert.deepEqual(profile.migrations.entries[35], { order: 36,
    path: 'db/postgres/086_dev123_role_policy_editor_v1.sql',
    sha256: '015749244315fb25e362770fc0a18bdab051655434b29a4d2a7cdc684345359f' })
  assert.deepEqual(profile.migrations.entries[36], { order: 37,
    path: 'db/postgres/087_dev123_role_policy_candidate_validation.sql',
    sha256: 'ce9e3dfd8591e106788faf23bbfdcbcdd6cdf00c4c4aa299e6cfe9f99a9406d6' })
  assert.deepEqual(profile.migrations.entries[37], { order: 38,
    path: 'db/postgres/088_dev123_recognition_job_authority.sql',
    sha256: '16f1a1b4655afc493ebdcb724e7a1c3bd239d9f34c581845e2de49b419728f83' })
  assert.deepEqual(profile.migrations.entries[38], { order: 39,
    path: 'db/postgres/089_dev125_windows_service_devices.sql',
    sha256: 'f4fa558338b2478c4f03aed0423f984c77f7aebcb4d6ffd12fd48d6c1080c909' })
  assert.deepEqual(profile.migrations.entries[39], { order: 40,
    path: 'db/postgres/090_dev125_windows_device_owner_principal.sql',
    sha256: '3cecca5f7d2d01e6f74885e8b103fbb94debf3dcb11d6daa60eb017eff8de36a' })
  assert.deepEqual(profile.migrations.entries[40], { order: 41, path: 'db/postgres/096_dev127_platform_super_admin_consumer.sql', sha256: 'c5a064cffc6c5f9abef085e8ed14ff11ab11c2562ccaae41f19021e49f9bf9b1' })
  assert.deepEqual(profile.migrations.entries[50], { order: 51,
    path: 'db/postgres/111_dev131_shared_windows_cad_parser.sql',
    sha256: 'd7a789b1a295f9674dd115cb3f271e79edca0f4e0ba84cf2cc3fc3be75ae6113' })
  assert.equal(bundle.bundle.entries[50].sourceSha256, 'd7a789b1a295f9674dd115cb3f271e79edca0f4e0ba84cf2cc3fc3be75ae6113')
  assert.equal(bundle.bundle.entries[50].appliedSha256, '8463ffa42ac1cd74304857505986a8d85b751ea520c6377dc877d1a864dc5379')
  assert.deepEqual(profile.migrations.entries[51], { order: 52,
    path: 'db/postgres/112_dev129_bom_source_comparison.sql',
    sha256: '215dd692fd791611468b1719cc648578badf250da8ba6e67c7837673519d6e19' })
  assert.equal(bundle.bundle.entries[51].appliedSha256, '890c384028d931e119b3fe1b42113e8f179c5844cd053ce02bd10ac26244964c')
  assert.deepEqual(profile.migrations.entries[52], { order: 53,
    path: 'db/postgres/113_dev121_principal_login_state.sql',
    sha256: 'e85409e58bc26ab008263dd3b2c17bcbb14b2b972a339fb80ba493f683d0650d' })
  assert.equal(bundle.bundle.entries[52].appliedSha256, 'f6593d72e71edda8a063e814e4d2445d2bcc58ab261506ceed3c428b8a3966e3')
  const profilePath = 'config/release/dev117-ai-pdm-independent-production-v3.json'
  const archiveFiles = new Map([[profilePath, Buffer.from(`${canonicalize(profile)}\n`)],
    ...profile.migrations.entries.map(entry => [entry.path, fs.readFileSync(new URL(`../${entry.path}`, import.meta.url))])])
  assert.equal(assertAiPdmMigrationContent({ files: archiveFiles, bundle: bundle.bundle, sourceRevision: 'a'.repeat(40), deadlineAt: '2999-01-01T00:00:00.000Z' }).migrations.entries.length, 63)
  assert.equal(bundle.bundle.entries[55].appliedSha256, 'b7dbff15543296b9d4556f1dafc10352bfa58d8340f4ccea89b89a4f59ff044f')
  assert.equal(bundle.bundle.entries[56].appliedSha256, '80b39ea867392f52f0a970f20438d8702fa8215af9afc6c9dac37233199e54ff')
  for (const index of [55, 56, 57, 58, 59, 60]) {
    const tampered = structuredClone(bundle.bundle)
    tampered.entries[index].sqlBase64 = Buffer.from('SELECT 1;\n').toString('base64')
    tampered.entries[index].appliedSha256 = sha256(Buffer.from('SELECT 1;\n'))
    const core = { ...tampered }; delete core.manifestSha256
    tampered.manifestSha256 = sha256(canonicalize(core))
    assert.throws(() => assertAiPdmMigrationContent({ files: archiveFiles, bundle: tampered, sourceRevision: 'a'.repeat(40), deadlineAt: '2999-01-01T00:00:00.000Z' }), { code: 'DEV121_OWNER_RELEASE_PROOF_ARCHIVE_BUNDLE_INVALID' })
  }
  assert.equal(bundle.bundle.entries.some(entry => /^ai-pdm-09[1-5]$/u.test(entry.version)), false)
  const insertedBeforeApplied = structuredClone(profile)
  insertedBeforeApplied.migrations.entries.splice(27, 0, insertedBeforeApplied.migrations.entries.pop())
  assert.throws(() => assertDev117V3Profile(insertedBeforeApplied, v1, n1c), { code: 'MIGRATION_MANIFEST_DRIFT' })
  assert.equal(bundle.bundle.entries.some((entry) => entry.version === 'ai-pdm-077'), false)
  assert.throws(() => verifyDev117MigrationBytes(profile, new Map([...files].slice(0, -1))), /Migration file set/u)
  const reordered = structuredClone(profile)
  reordered.migrations.entries[15].path = reordered.migrations.entries[14].path
  assert.throws(() => assertDev117V3Profile(reordered, v1, n1c), /forward-only/u)
})

test('S1B-20 AI-PDM release intent is exact, owner-bound and immutable', () => {
  const intent = { schemaVersion: profile.schemas.releaseIntent, ownerApplicationId: 'ai-pdm', releaseId: 'REL-AIPDM-001', sourceRevision: 'b'.repeat(40), sourceSha256: H, sourceLockRef: ref('source'), authorizationPolicyRef: ref('authorization'), readinessReceiptRef: ref('readiness'), foundationReceiptRef: ref('foundation'), infraReceiptRef: ref('infra'), runtimeConfigRef: ref('runtime'), migrationManifestSha256: H, previousRevision: 'ai-pdm-prod-prev', deadlineAt: '2026-09-08T01:00:00.000Z' }
  assert.equal(assertDev117ReleaseIntent(intent, profile), intent)
  assert.equal(assertDev117ReleaseIntent({ ...intent, baselineIntentRef: ref('baseline-intent') }, profile).baselineIntentRef.uri, ref('baseline-intent').uri)
  const fenceRef = { uri: `gs://${profile.artifact.releaseBucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE/fence.json`, sha256: H }
  const principalOnlyRecovery = { revision: 'ai-pdm-prod-recovery', serviceUid: 'd65f379b-a342-4eb3-ba22-109aa5f368c5',
    imageDigest: `asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-recovery@sha256:${H}`,
    receiptRef: { uri: `gs://${profile.artifact.releaseBucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-RECOVERY/recovery.json`, sha256: H } }
  assert.equal(assertDev117ReleaseIntent({ ...intent, principalOnlyFenceRef: fenceRef, principalOnlyRecovery }, profile).principalOnlyFenceRef, fenceRef)
  assert.throws(() => assertDev117ReleaseIntent({ ...intent, principalOnlyFenceRef: fenceRef }, profile), /DEV121_PRINCIPAL_RECOVERY_INVALID/u)
  assert.throws(() => assertDev117ReleaseIntent({ ...intent, principalOnlyFenceRef: ref('unrelated'), principalOnlyRecovery }, profile), /principalOnlyFenceRef/u)
  assert.throws(() => assertDev117ReleaseIntent({ ...intent, ownerApplicationId: 'platform' }, profile), /release intent invalid/i)
})

test('S1B-20 AI-PDM single-capsule workflow and mutation masks', () => {
  const source = fs.readFileSync(new URL('../.github/workflows/deploy-ai-pdm-independent-production.yml', import.meta.url), 'utf8')
  assert.equal(assertDev117WorkflowSource(source), true)
  for (const changed of [
    source.replace('runs-on: windows-latest', 'runs-on: ubuntu-latest'),
    source.replace('permissions: { contents: read }', 'permissions: { actions: read, contents: read }'),
    source.replace('scripts/build-dev125-windows-installer.ps1', 'scripts/build-untrusted-installer.ps1'),
    source.replace('permissions: { contents: read, id-token: write }', 'permissions: { actions: read, contents: read, id-token: write }'),
  ]) assert.throws(() => assertDev117WorkflowSource(changed), { code: 'WORKFLOW_INSTALLER_ARTIFACT_DRIFT' })
  assert.equal(buildDev117Mutation({ operation: 'CREATE_CANDIDATE', service: 'ai-pdm-prod', updateMask: 'template', revision: 'candidate-1', trafficPercent: 0, etag: 'e' }).trafficPercent, 0)
  assert.equal(buildDev117Mutation({ operation: 'CONFIGURE_ENTRYPOINT', service: 'ai-pdm-prod', updateMask: 'ingress,defaultUriDisabled,invokerIamDisabled', revision: null, trafficPercent: null, etag: 'e' }).updateMask, 'ingress,defaultUriDisabled,invokerIamDisabled')
  assert.equal(buildDev117CandidateTag({ service: 'ai-pdm-prod', revision: 'ai-pdm-prod-candidate-1', tag: `candidate-${'a'.repeat(12)}`, beforeTraffic: [{ revision: 'ai-pdm-prod-prev', percent: 100 }], etag: 'e' }).traffic.at(-1).percent, 0)
  assert.throws(() => buildDev117Mutation({ operation: 'ACTIVATE', service: 'ai-pdm-prod', updateMask: 'template,traffic', revision: 'latest', trafficPercent: 100, etag: 'e' }), /target invalid|traffic-only/)
})

test('S1B-20 principal workflow keeps ordinary migration bounded and admits only applied continuation completion', () => {
  const source = fs.readFileSync(new URL('../.github/workflows/deploy-ai-pdm-principal-migrations-production.yml', import.meta.url), 'utf8')
  const wif = fs.readFileSync(new URL('../infra/google-cloud/dev-117-production-release/workload-identity.tf', import.meta.url), 'utf8')
  assert.equal(assertDev121MigrationOnlyWorkflowSource(source, wif), true)
  const historicalGate = "        if: ${{ steps.classify.outputs.kind == 'applied_release' && steps.migrate.outputs.migration_disposition == 'HISTORICAL_EVIDENCE_REUSED' && steps.migrate.outputs.schema_stage_only != 'true' }}"
  const oldAppliedGate = "        if: ${{ steps.classify.outputs.kind == 'applied_release' }}"
  const cli = readText('scripts/dev117-ai-pdm-continuous-release.mjs')
  assert.equal(source.split(historicalGate).length - 1, 13)
  assert.equal(source.split(oldAppliedGate).length - 1, 0)
  assert.match(cli, /migration_disposition=\$\{migrationDisposition\}/u)
  assert.equal(migrationDispositionFromStageResult({ value: { facts: { disposition: 'HISTORICAL_EVIDENCE_REUSED' } } }), 'HISTORICAL_EVIDENCE_REUSED')
  assert.equal(migrationDispositionFromStageResult({ value: { facts: { disposition: 'FORWARD_APPLIED' } } }), 'FORWARD_APPLIED')
  assert.equal(migrationSchemaStageOnlyFromStageResult({ value: { facts: { disposition: 'HISTORICAL_EVIDENCE_REUSED', schemaStageOnly: true } } }), true)
  assert.equal(migrationSchemaStageOnlyFromStageResult({ value: { facts: { disposition: 'HISTORICAL_EVIDENCE_REUSED' } } }), false)
  assert.throws(() => migrationSchemaStageOnlyFromStageResult({ value: { facts: { schemaStageOnly: false } } }), { code: 'MIGRATION_ADMISSION_INVALID' })
  assert.throws(() => migrationDispositionFromStageResult({ value: { facts: {} } }), { code: 'MIGRATION_DISPOSITION_INVALID' })
  assert.match(fs.readFileSync(new URL('../infra/google-cloud/dev-117-production-release/locals.tf', import.meta.url), 'utf8'), /github_rd_permission_readback_ref/u)
  const duplicateSourceTest = source.replace('      - run: npm ci', '      - run: npm ci\n      - run: npm run test:production-slice:affected -- --base HEAD^1 --head HEAD --profile owner')
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(duplicateSourceTest, wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace(historicalGate, oldAppliedGate), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace(" && steps.migrate.outputs.schema_stage_only != 'true'", ''), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace('HISTORICAL_EVIDENCE_REUSED', 'FORWARD_APPLIED'), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace('HISTORICAL_EVIDENCE_REUSED', 'UNKNOWN'), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace('--stage migrate', '--stage candidate'), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace('runs-on: windows-latest', 'runs-on: ubuntu-latest'), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace('permissions: { contents: read }', 'permissions: { actions: read, contents: read }'), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace('scripts/build-dev125-windows-installer.ps1', 'scripts/build-untrusted-installer.ps1'), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace('permissions: { contents: read, pull-requests: read, checks: read, id-token: write }', 'permissions: { actions: read, contents: read, pull-requests: read, checks: read, id-token: write }'), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source.replace(/          GITHUB_TOKEN: "\$\{\{ github\.token \}\}"\r?\n(?=          GOOGLE_OAUTH_ACCESS_TOKEN:)/u, ''), wif), { code: 'MIGRATION_ONLY_WORKFLOW_DRIFT' })
  assert.throws(() => assertDev121MigrationOnlyWorkflowSource(source, wif.replace("assertion.ref == 'refs/heads/main'", "assertion.ref == 'refs/heads/feature'")), { code: 'MIGRATION_ONLY_WIF_DRIFT' })
})

test('S1B-20 principal workflow completes only an explicit applied-migration continuation', () => {
  const intent = { sourceRevision: 'a'.repeat(40) }
  const environment = {
    GITHUB_ACTIONS: 'true', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.actions.example', GOOGLE_OAUTH_ACCESS_TOKEN: 'x'.repeat(32),
    GITHUB_REPOSITORY: profile.application.repository, GITHUB_SHA: intent.sourceRevision, GITHUB_WORKFLOW_SHA: intent.sourceRevision,
    GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REPOSITORY_ID: '1260972060', GITHUB_REPOSITORY_OWNER_ID: '257207597', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1',
    GITHUB_WORKFLOW_REF: `${profile.application.repository}/.github/workflows/deploy-ai-pdm-principal-migrations-production.yml@refs/heads/main`,
  }
  const migrationOnlyWorkflowPath = '.github/workflows/deploy-ai-pdm-principal-migrations-production.yml'
  for (const stage of ['prepare', 'build', 'migrate']) {
    assert.equal(assertProtectedGitHubContext(profile, intent, environment, { stage, migrationOnlyWorkflowPath }), true)
  }
  for (const stage of ['candidate', 'activate', 'finalize']) {
    assert.throws(() => assertProtectedGitHubContext(profile, intent, environment, { stage, migrationOnlyWorkflowPath }), { code: 'GITHUB_SOURCE_AUTHORITY_MISMATCH' })
  }
  const continuationIntent = { ...intent, appliedMigrationContinuation: {} }
  const continuationEnvironment = { ...environment, PDM_APPLIED_MIGRATION_CONTINUATION_RELEASE: 'true' }
  const continuationAuthority = ownerWorkflowAuthority(profile, continuationIntent, continuationEnvironment, { stage: 'candidate', migrationOnlyWorkflowPath })
  assert.equal(continuationAuthority.executionMode, 'full_release')
  assert.equal(continuationAuthority.workerPurpose, 'full')
  for (const stage of ['prepare', 'build', 'migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate', 'canonical', 'finalize', 'rollback']) {
    assert.equal(assertProtectedGitHubContext(profile, continuationIntent, continuationEnvironment, { stage, migrationOnlyWorkflowPath }), true)
  }
  assert.throws(() => assertProtectedGitHubContext(profile, continuationIntent, environment, { stage: 'candidate', migrationOnlyWorkflowPath }), { code: 'GITHUB_SOURCE_AUTHORITY_MISMATCH' })
  assert.throws(() => assertProtectedGitHubContext(profile, continuationIntent, { ...continuationEnvironment, OWNER_EXECUTION_MODE: 'unknown' }, { stage: 'candidate', migrationOnlyWorkflowPath }), { code: 'GITHUB_SOURCE_AUTHORITY_MISMATCH' })
  assert.throws(() => assertProtectedGitHubContext(profile, intent, { ...environment, GITHUB_SHA: 'b'.repeat(40) }, { stage: 'prepare', migrationOnlyWorkflowPath }), { code: 'GITHUB_SOURCE_AUTHORITY_MISMATCH' })
  const mainWorkflow = { ...environment, GITHUB_WORKFLOW_REF: `${profile.application.repository}/${profile.workflow.path}@refs/heads/main` }
  assert.equal(assertProtectedGitHubContext(profile, intent, mainWorkflow, { stage: 'candidate', migrationOnlyWorkflowPath }), true)
})

test('S1B-20 AI-PDM DEV-116 exact candidate join', () => {
  const join = { sourceLock: { environment: 'production' }, artifact: { evidenceScope: 'PROVIDER' }, candidate: { revision: 'candidate-1' }, dev116R02: { schemaVersion: profile.dependencies.dev116ReceiptSchema, candidateRevision: 'candidate-1' }, machineDecision: { decision: 'GO' }, activation: { revision: 'candidate-1' }, canonical: { revision: 'candidate-1' } }
  assert.equal(assertDev117NativeJoin(join, profile), true)
  assert.throws(() => assertDev117NativeJoin({ ...join, dev116R02: { ...join.dev116R02, candidateRevision: 'other' } }, profile), /do not join/)
})

test('S1B-20 AI-PDM production login contains no application TOTP flow', () => {
  const clientAuth = readText('src/lib/firebase-client-auth.ts')
  const loginPage = readText('src/app/login/page.tsx')
  const styles = readText('src/app/globals.css')
  assert.match(clientAuth, /signInWithEmailAndPassword/u)
  assert.doesNotMatch(clientAuth, /TotpMultiFactorGenerator|getMultiFactorResolver|totp_required/u)
  assert.doesNotMatch(loginPage, /completeFirebaseTotp|totpChallenge|totpCode/u)
  assert.doesNotMatch(styles, /\.totp-enrollment-/u)
})

test('AI-PDM custom Cloud Build service account can act only as itself', () => {
  const identity = readText('infra/google-cloud/dev-117-production-release/identity.tf')
  const storage = readText('infra/google-cloud/dev-117-production-release/storage.tf')
  const migration = readText('infra/google-cloud/dev-117-production-release/migration.tf')
  const locals = readText('infra/google-cloud/dev-117-production-release/locals.tf')
  const candidateSmoke = readText('infra/google-cloud/dev-117-production-release/candidate-smoke.tf')
  const candidateSmokeV2 = readText('infra/google-cloud/dev-117-production-release/candidate-smoke-v2.tf')
  const infraPlan = read('config/release/dev117-production-release-infra-plan.json')
  const runtimeFirebaseViewer = identity.match(/resource "google_project_iam_member" "runtime_firebase_auth_viewer"[\s\S]*?\n\}/u)?.[0] ?? ''
  assert.match(runtimeFirebaseViewer, /count\s+= var\.incident_runtime_enabled \? 1 : 0[\s\S]*role\s+= "roles\/firebaseauth\.viewer"[\s\S]*serviceAccount:\$\{data\.google_service_account\.runtime\.email\}/u)
  assert.doesNotMatch(runtimeFirebaseViewer, /builder\.email|deployer\.email|verifier\.email|controller\.email|smoke\.email/u)
  assert.ok(infraPlan.stageBAdditional.includes('google_project_iam_member.runtime_firebase_auth_viewer[0]'))
  assert.ok(!infraPlan.stageA.includes('google_project_iam_member.runtime_firebase_auth_viewer[0]'))
  assert.match(identity, /resource "google_service_account_iam_member" "builder_act_as_self"[\s\S]*service_account_id = google_service_account\.builder\.name[\s\S]*role\s+= "roles\/iam\.serviceAccountUser"[\s\S]*member\s+= "serviceAccount:\$\{google_service_account\.builder\.email\}"/u)
  assert.ok(infraPlan.stageBAdditional.includes('google_service_account_iam_member.builder_act_as_self'))
  assert.ok(!infraPlan.stageA.includes('google_service_account_iam_member.builder_act_as_self'))
  assert.doesNotMatch(identity.match(/resource "google_service_account_iam_member" "builder_act_as_self"[\s\S]*?\n\}/u)?.[0] ?? '', /runtime|deployer|verifier|orgmaster|platform/u)
  assert.match(identity, /resource "google_project_iam_member" "builder_sbom_bucket_viewer"[\s\S]*role\s+= "roles\/storage\.bucketViewer"[\s\S]*google_service_account\.builder\.email/u)
  assert.match(identity, /resource "google_project_iam_member" "builder_sbom_note_attacher"[\s\S]*role\s+= "roles\/containeranalysis\.notes\.attacher"[\s\S]*google_service_account\.builder\.email/u)
  assert.match(storage, /resource "google_storage_bucket_iam_member" "builder_sbom_object_admin"[\s\S]*role\s+= "roles\/storage\.objectAdmin"[\s\S]*artifact_analysis_object_prefix/u)
  const verifierStorage = storage.match(/resource "google_storage_bucket_iam_member" "verifier"[\s\S]*?\n\}/u)?.[0] ?? ''
  assert.match(verifierStorage, /control_user\s+= \{ role = "roles\/storage\.objectUser", prefix = local\.control_prefix \}/u)
  assert.match(verifierStorage, /var\.incident_runtime_enabled \? \{/u)
  assert.ok(infraPlan.stageBAdditional.includes('google_storage_bucket_iam_member.verifier["control_user"]'))
  assert.ok(!infraPlan.stageA.includes('google_storage_bucket_iam_member.verifier["control_user"]'))
  for (const source of [identity.match(/resource "google_project_iam_member" "builder_sbom_bucket_viewer"[\s\S]*?\n\}/u)?.[0] ?? '', identity.match(/resource "google_project_iam_member" "builder_sbom_note_attacher"[\s\S]*?\n\}/u)?.[0] ?? '', storage.match(/resource "google_storage_bucket_iam_member" "builder_sbom_object_admin"[\s\S]*?\n\}/u)?.[0] ?? '']) assert.match(source, /count\s+= var\.incident_runtime_enabled \? 1 : 0/u)
  assert.doesNotMatch(storage.match(/resource "google_storage_bucket_iam_member" "builder_sbom_object_admin"[\s\S]*?\n\}/u)?.[0] ?? '', /orgmaster-release|platform-release/u)
  assert.match(migration, /resource "google_cloud_run_v2_job_iam_member" "migration_runner_with_overrides"[\s\S]*name\s+= google_cloud_run_v2_job\.migration\[0\]\.name[\s\S]*role\s+= "roles\/run\.jobsExecutorWithOverrides"[\s\S]*google_service_account\.deployer\.email/u)
  assert.match(migration, /resource "google_cloud_run_v2_job_iam_member" "migration_runner_viewer"[\s\S]*name\s+= google_cloud_run_v2_job\.migration\[0\]\.name[\s\S]*role\s+= "roles\/run\.viewer"[\s\S]*google_service_account\.deployer\.email/u)
  for (const address of ['google_project_iam_member.builder_sbom_bucket_viewer[0]', 'google_project_iam_member.builder_sbom_note_attacher[0]', 'google_storage_bucket_iam_member.builder_sbom_object_admin[0]']) {
    assert.ok(infraPlan.stageBAdditional.includes(address))
    assert.ok(!infraPlan.stageA.includes(address))
  }
  assert.ok(infraPlan.stageBAdditional.includes('google_cloud_run_v2_job_iam_member.migration_runner_with_overrides[0]'))
  assert.ok(infraPlan.stageBAdditional.includes('google_cloud_run_v2_job_iam_member.migration_runner_viewer[0]'))
  assert.match(candidateSmoke, /resource "google_project_iam_member" "verifier_candidate_smoke_execution_invoker"[\s\S]*role\s+= "roles\/workflows\.invoker"[\s\S]*google_service_account\.verifier\.email[\s\S]*resource\.name\.startsWith\('projects\/\$\{var\.project_id\}\/locations\/\$\{var\.region\}\/workflows\/\$\{local\.candidate_smoke_workflow\}\/executions\/'\)/u)
  assert.ok(infraPlan.stageBAdditional.includes('google_project_iam_member.verifier_candidate_smoke_execution_invoker[0]'))
  const invokerV2 = candidateSmoke.match(/resource "google_project_iam_member" "verifier_candidate_smoke_invoker_v2"[\s\S]*?\n\}/u)?.[0] ?? ''
  assert.match(invokerV2, /role\s+= "roles\/workflows\.invoker"[\s\S]*google_service_account\.verifier\.email/u)
  assert.doesNotMatch(invokerV2, /condition|builder|deployer|controller|smoke\.email/u)
  assert.ok(infraPlan.stageBAdditional.includes('google_project_iam_member.verifier_candidate_smoke_invoker_v2[0]'))
  assert.match(locals, /owner_application_id\s+= "ai-pdm"/u)
  assert.match(locals, /candidate_smoke_workflow_v2\s+= "aipdm-prod-candidate-smoke-v2"/u)
  assert.match(candidateSmoke, /owner_app != "\$\{local\.app\}"/u)
  assert.match(candidateSmokeV2, /resource "google_workflows_workflow" "candidate_smoke_v2"/u)
  assert.match(candidateSmokeV2, /google_workflows_workflow\.candidate_smoke\[0\]\.source_contents/u)
  assert.match(candidateSmokeV2, /local\.owner_application_id/u)
  assert.ok(infraPlan.stageBAdditional.includes('google_workflows_workflow.candidate_smoke_v2[0]'))
})

test('DEV-121 migrator can read only the owned Cloud Run service for migration 073', () => {
  const bindings = readText('infra/google-cloud/dev-117-production-release/service-bindings.tf')
  const profile = read('config/release/dev117-production-release-infra-plan.json')
  const block = bindings.match(/resource "google_cloud_run_v2_service_iam_member" "application_migrator_readback"[\s\S]*?\n\}/u)?.[0] ?? ''
  assert.match(block, /count\s+= var\.incident_runtime_enabled \? 1 : 0/u)
  assert.match(block, /name\s+= data\.google_cloud_run_v2_service\.application\.name/u)
  assert.match(block, /role\s+= "roles\/run\.viewer"/u)
  assert.match(block, /member\s+= "serviceAccount:\$\{data\.google_service_account\.migrator\.email\}"/u)
  assert.doesNotMatch(block, /google_project_iam_member|roles\/run\.developer|orgmaster|platform-prod/u)
  const address = 'google_cloud_run_v2_service_iam_member.application_migrator_readback[0]'
  assert.ok(profile.stageBAdditional.includes(address))
  assert.ok(!profile.stageA.includes(address))
})

test('DEV-121 workbench authority binding survives newer source and rejects profile drift', () => {
  const binding = '91de3a65df58dc60ddde88aab5263e9470a84565'
  assert.equal(profile.environment.fixedValues.PDM_WORKBENCH_AUTHORITY_COMMIT, binding)
  assert.ok(profile.environment.requiredPlainEnvironmentNames.includes('PDM_WORKBENCH_AUTHORITY_COMMIT'))
  const previous = Object.fromEntries(profile.environment.requiredPlainEnvironmentNames
    .filter(name => name !== 'PDM_WORKBENCH_AUTHORITY_COMMIT')
    .map(name => [name, profile.environment.fixedValues[name] ?? 'plain-fixture']))
  const resolved = resolvePlainEnvironment(profile, previous, { PDM_JENFU_SSO_HANDOFF_MODE: 'on' })
  assert.equal(resolved.PDM_WORKBENCH_AUTHORITY_COMMIT, binding)
  assert.equal(buildRuntimeConfig(profile, { plainEnvironment: resolved,
    secretVersions: Object.fromEntries(profile.environment.requiredSecretNames.map(name => [name, '1']))
  }).plainEnvironment.PDM_WORKBENCH_AUTHORITY_COMMIT, binding)
  for (const value of ['', 'local-dev', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']) {
    const wrong = structuredClone(profile)
    wrong.environment.fixedValues.PDM_WORKBENCH_AUTHORITY_COMMIT = value
    assert.throws(() => assertDev117V3Profile(wrong, v1, n1c), { code: 'ENVIRONMENT_VALUE_DRIFT' })
  }
})

test('DEV-125 runtime and infrastructure no longer consume or declare the retired shared worker credential', () => {
  assertDev117V3Profile(profile, v1, n1c)
  const versions = Object.fromEntries(profile.environment.requiredSecretNames.map(name => [name, '1']))
  const previous = Object.fromEntries(profile.environment.requiredPlainEnvironmentNames
    .filter(name => !Object.hasOwn(profile.environment.fixedValues, name) && !Object.hasOwn(profile.environment.controlledValues, name))
    .map(name => [name, 'fixture-public-value']))
  const runtime = buildRuntimeConfig(profile, { plainEnvironment: resolvePlainEnvironment(profile, previous), secretVersions: versions })
  const env = runtime.template.containers.find(row => row.name === profile.runtime.containerName).env
  assert.deepEqual(env.filter(row => row.name === 'PDM_WORKLOAD_AUTH_CREDENTIALS'), [])
  assert.equal(profile.environment.requiredSecretNames.includes('PDM_WORKLOAD_AUTH_CREDENTIALS'), false)
  assert.equal(Object.hasOwn(profile.environment.allowedSecretIds, 'PDM_WORKLOAD_AUTH_CREDENTIALS'), false)
  const infra = read('config/release/dev117-production-release-infra-plan.json')
  assert.deepEqual(infra.stageBAdditional.filter(item => /workload_auth_credentials|runtime_workload_credentials_accessor|migrator_openswx_dispatch_recovery_viewer/u.test(item)), [])
  assert.equal(fs.existsSync(new URL('../infra/google-cloud/dev-117-production-release/dev125-legacy-retirement.tf', import.meta.url)), false)
})

test('candidate-only keeps the exact AI-PDM workflow authority and denies activation', () => {
  const intent={sourceRevision:'a'.repeat(40)}
  const environment={GITHUB_ACTIONS:'true',ACTIONS_ID_TOKEN_REQUEST_URL:'https://token.actions.example',GOOGLE_OAUTH_ACCESS_TOKEN:'x'.repeat(32),
    GITHUB_REPOSITORY:profile.application.repository,GITHUB_SHA:intent.sourceRevision,GITHUB_WORKFLOW_SHA:intent.sourceRevision,
    GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY_ID:'1260972060',GITHUB_REPOSITORY_OWNER_ID:'257207597',
    GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',OWNER_EXECUTION_MODE:'candidate_only',
    GITHUB_WORKFLOW_REF:`${profile.application.repository}/${profile.workflow.path}@refs/heads/main`}
  for(const stage of ['prepare','build','migrate','candidate','entrypoint','verify','decision','rollback'])
    assert.equal(assertProtectedGitHubContext(profile,intent,environment,{stage}),true)
  for(const stage of ['activate','canonical','finalize'])
    assert.throws(()=>assertProtectedGitHubContext(profile,intent,environment,{stage}),{code:'CANDIDATE_ONLY_STAGE_DENIED'})
  const migrationOnlyWorkflowPath='.github/workflows/deploy-ai-pdm-principal-migrations-production.yml'
  assert.throws(()=>assertProtectedGitHubContext(profile,intent,{...environment,
    GITHUB_WORKFLOW_REF:`${profile.application.repository}/${migrationOnlyWorkflowPath}@refs/heads/main`},{stage:'migrate',migrationOnlyWorkflowPath}),{code:'GITHUB_SOURCE_AUTHORITY_MISMATCH'})
})

test('S1B-20 build-only mode retains protected owner path and cannot reach mutations', () => {
  const source = fs.readFileSync(new URL('../.github/workflows/deploy-ai-pdm-independent-production.yml', import.meta.url), 'utf8').replaceAll('\r\n','\n')
  assert.equal(assertDev117WorkflowSource(source), true)
  assert.equal(assertDev117WorkflowSource(source.replaceAll('\n', '\r\n')), true)
  for (const changed of [
    source.replace("if: ${{ inputs.executionMode != 'build_only' }}", "if: ${{ always() }}"),
    source.replace("if: ${{ inputs.executionMode == 'full_release' }}", "if: ${{ always() }}"),
    source.replace("always() && inputs.executionMode != 'build_only' &&", 'always() &&'),
    source.replace('options: [full_release, build_only, candidate_only, canonical_readback]', 'options: [full_release, arbitrary_stage]'),
    source.replace('case "$EXECUTION_MODE" in full_release|build_only|candidate_only) ;; *) exit 1 ;; esac', 'true'),
  ]) assert.throws(() => assertDev117WorkflowSource(changed), {code:'WORKFLOW_BUILD_ONLY_BOUNDARY_DRIFT'})
})

test('owner prepare consumes exact required CI evidence without replaying source tests', () => {
  const source = fs.readFileSync(new URL('../.github/workflows/deploy-ai-pdm-independent-production.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
  assert.equal(assertDev117WorkflowSource(source), true)
  const duplicate = source.replace('      - run: npm ci', '      - run: npm ci\n      - run: npm run test:production-slice:affected -- --base HEAD^1 --head HEAD --profile owner')
  assert.throws(() => assertDev117WorkflowSource(duplicate), { code: 'WORKFLOW_SOURCE_CHECK_DRIFT' })
  assert.throws(() => assertDev117WorkflowSource(source.replace('checks: read, ', '')), { code: 'WORKFLOW_SOURCE_CHECK_DRIFT' })
})

test('five-stage owner workflow keeps stage identities and proof tokens on exact consumers', () => {
  const source = readText('.github/workflows/deploy-ai-pdm-independent-production.yml').replaceAll('\r\n', '\n')
  const job = name => source.match(new RegExp(`\\n  ${name}:\\n[\\s\\S]*?(?=\\n  [a-z][a-z-]+:\\n|$)`, 'u'))?.[0]
  const proof = '          AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.proof_builder_read_auth.outputs.access_token }}"\n'
  const candidate = job('candidate-smoke'), activation = job('activate-readback')
  assert.ok(candidate); assert.ok(activation); assert.equal(assertDev117WorkflowSource(source), true)
  const mutations = [
    candidate.replace(proof, ''),
    candidate.replace('      - id: entrypoint\n        name: Configure direct Cloud Run entrypoint\n        env:\n', '      - id: entrypoint\n        name: Configure direct Cloud Run entrypoint\n        env:\n' + proof),
    candidate.replace('GOOGLE_OAUTH_ACCESS_TOKEN: "${{ steps.verifier_auth.outputs.access_token }}"', 'GOOGLE_OAUTH_ACCESS_TOKEN: "${{ steps.deployer_auth.outputs.access_token }}"'),
    activation.replace(proof, ''),
    activation.replace('      - id: canonical\n        name: Execute canonical\n        env:\n', '      - id: canonical\n        name: Execute canonical\n        env:\n' + proof),
    activation.replace('GOOGLE_OAUTH_ACCESS_TOKEN: "${{ steps.verifier_auth.outputs.access_token }}"', 'GOOGLE_OAUTH_ACCESS_TOKEN: "${{ steps.deployer_auth.outputs.access_token }}"'),
  ]
  for (const block of mutations) assert.throws(() => assertDev117WorkflowSource(source.replace(block.includes('candidate-smoke') ? candidate : activation, block)))
})

test('formal failure handling carries the executor error code without ambient human history', () => {
  const workflow = readText('.github/workflows/deploy-ai-pdm-independent-production.yml')
  const cli = readText('scripts/dev117-ai-pdm-continuous-release.mjs')
  assert.match(workflow, /PDM_RELEASE_FAILURE_CODE:/u)
  assert.match(workflow, /needs\.candidate-smoke\.outputs\.failure_code/u)
  assert.match(cli, /GITHUB_OUTPUT/u)
  assert.doesNotMatch(cli, /PDM_RELEASE_FAILURE_HISTORY_JSON/u)
})

test('build verifier token remains isolated from builder authority', () => {
  const source = readText('.github/workflows/deploy-ai-pdm-independent-production.yml').replaceAll('\r\n', '\n')
  const block = source.match(/\n  build:\n[\s\S]*?(?=\n  [a-z][a-z-]+:\n|$)/u)?.[0]
  assert.ok(block); assert.equal(assertDev117WorkflowSource(source), true)
  for (const changed of [
    block.replace('service_account: aipdm-prod-verifier@jenfu-platform-prod.iam.gserviceaccount.com', 'service_account: aipdm-prod-builder@jenfu-platform-prod.iam.gserviceaccount.com'),
    block.replace('AIPDM_BUILD_VERIFIER_READ_TOKEN: "${{ steps.build_verifier_read_auth.outputs.access_token }}"', 'AIPDM_BUILD_VERIFIER_READ_TOKEN: "${{ steps.builder_auth.outputs.access_token }}"'),
    block.replace('          export_environment_variables: false\n', ''),
  ]) assert.throws(() => assertDev117WorkflowSource(source.replace(block, changed)))
})

test('migration execution read token remains preflight-only', () => {
  const source = readText('.github/workflows/deploy-ai-pdm-independent-production.yml').replaceAll('\r\n', '\n')
  const block = source.match(/\n  preflight:\n[\s\S]*?(?=\n  [a-z][a-z-]+:\n|$)/u)?.[0]
  const auth = block?.match(/      - id: migration_execution_read_auth\n[\s\S]*?(?=      - )/u)?.[0]
  const binding = 'AIPDM_MIGRATION_EXECUTION_READ_TOKEN: "${{ steps.migration_execution_read_auth.outputs.access_token }}"'
  assert.ok(block); assert.ok(auth); assert.equal(assertDev117WorkflowSource(source), true)
  for (const changed of [
    block.replace(auth, auth.replace('aipdm-prod-deployer@', 'aipdm-prod-verifier@')),
    block.replace(binding, 'AIPDM_MIGRATION_EXECUTION_READ_TOKEN: "${{ steps.verifier_auth.outputs.access_token }}"'),
    block.replace('          '+binding+'\n', ''),
  ]) assert.throws(() => assertDev117WorkflowSource(source.replace(block, changed)))
  const cli = readText('scripts/dev117-ai-pdm-continuous-release.mjs')
  assert.match(cli, /fullOwner && args.stage === 'prepare'/u)
  assert.match(cli, /args.stage === 'prepare' \? process.env.AIPDM_MIGRATION_EXECUTION_READ_TOKEN/u)
})
