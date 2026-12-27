import { migrationNumber } from './dev134-migration-version.mjs'
import { formalAiBindings } from './dev134-formal-ai-bindings.mjs'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertDev117ArtifactReceipt,
  assertDev117CandidateReceipt,
  assertDev117Level4Join,
  assertDev117AppReleaseReceipt
} from './dev117-ai-pdm-independent-release.mjs'
import { assertDev116R02Receipt } from './dev116-r02-receipt.mjs'
import { createMigrationBundle } from './dev012-production-migration-runner.mjs'
import { assertPrincipalOnlyRecoveryBinding } from './dev121-principal-only-release.mjs'
import { assertUnlinkedProfileCleanupRef } from './dev121-unlinked-profile-cleanup.mjs'
import { assertAppliedMigrationContinuation, assertForwardAppliedMigrationContinuation } from './dev122-applied-migration-continuation.mjs'
import { buildAiPdmPackage, deriveAiPdmMigration } from '../dev010-n1c-ai-pdm-package.mjs'
import { isPartWorkbenchPreviewProbe } from './dev121-principal-candidate-smoke.mjs'

const H40 = /^[a-f0-9]{40}$/
const H64 = /^[a-f0-9]{64}$/
const V3_CONTRACT_SHA256 = 'e90585d9e0e329708a033f0537273ea69a40d83a3b8b8cc484b76c09898a87b0'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const sessionRevocationBindings = {
  PDM_SESSION_REVOCATION_ENABLED: '1',
  PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED: '0',
  PDM_SESSION_REVIEWER_AUTHORITY_ENABLED: '1',
  PDM_SESSION_REVOCATION_AUDIENCE: 'https://ai-pdm-prod-9536592944.asia-east1.run.app',
  PDM_SESSION_REVOCATION_PLATFORM_SUBJECT: '101029748006912113815',
  PDM_SESSION_REVOCATION_PLATFORM_EMAIL: 'platform-prod-runtime@jenfu-platform-prod.iam.gserviceaccount.com',
}
export const LEGACY_STRICT_VALIDATORS = Object.freeze({ assertDev117ArtifactReceipt, assertDev117CandidateReceipt, assertDev117Level4Join, assertDev117AppReleaseReceipt, assertDev116R02Receipt })
function fail(code, message) { const error = new Error(message); error.code = code; throw error }
export function sha256(bytes) { return createHash('sha256').update(bytes).digest('hex') }

export function assertDev117ReleaseIntent(value, profile) {
  const expected = ['schemaVersion', 'ownerApplicationId', 'releaseId', 'sourceRevision', 'sourceSha256', 'sourceLockRef', 'authorizationPolicyRef', 'readinessReceiptRef', 'foundationReceiptRef', 'infraReceiptRef', 'runtimeConfigRef', 'migrationManifestSha256', 'previousRevision', 'deadlineAt'].sort()
  if (value?.baselineIntentRef) expected.push('baselineIntentRef')
  if (value?.principalOnlyFenceRef) expected.push('principalOnlyFenceRef')
  if (value?.principalOnlyRecovery) expected.push('principalOnlyRecovery')
  if (value?.postAbortLedgerReadbackRef) expected.push('postAbortLedgerReadbackRef')
  if (Object.hasOwn(value ?? {}, 'appliedMigrationContinuation')) {
    expected.push('appliedMigrationContinuation')
    assertAppliedMigrationContinuation(value.appliedMigrationContinuation, profile.artifact.releaseBucket)
    if (!value.postAbortLedgerReadbackRef || !value.principalOnlyFenceRef || !value.principalOnlyRecovery ||
        value.programOnlyBaseline || value.unlinkedProfileCleanupRef) fail('RELEASE_INTENT_INVALID', 'Applied migration continuation requires reconciled migration authority')
  }
  if (Object.hasOwn(value ?? {}, 'forwardAppliedMigrationContinuation')) {
    expected.push('forwardAppliedMigrationContinuation')
    assertForwardAppliedMigrationContinuation(value.forwardAppliedMigrationContinuation, profile.artifact.releaseBucket)
    if (!value.appliedMigrationContinuation) fail('RELEASE_INTENT_INVALID', 'Forward continuation requires existing migration authority')
  }
  if (Object.hasOwn(value ?? {}, 'programOnlyBaseline')) fail('PROGRAM_ONLY_BASELINE_RETIRED')
  if (Object.hasOwn(value ?? {}, 'unlinkedProfileCleanupRef')) {
    expected.push('unlinkedProfileCleanupRef')
    assertUnlinkedProfileCleanupRef(value.unlinkedProfileCleanupRef, profile.artifact.releaseBucket)
    if (value.principalOnlyFenceRef || value.principalOnlyRecovery) fail('RELEASE_INTENT_INVALID', 'Cleanup cannot mix recovery modes')
  }
  expected.sort()
  if (!value || JSON.stringify(Object.keys(value).sort()) !== JSON.stringify(expected) || value.schemaVersion !== profile.schemas.releaseIntent || value.ownerApplicationId !== 'ai-pdm' || !/^[A-Z0-9][A-Z0-9-]{5,63}$/.test(value.releaseId ?? '') || !H40.test(value.sourceRevision ?? '') || !H64.test(value.sourceSha256 ?? '') || !H64.test(value.migrationManifestSha256 ?? '') || !value.previousRevision || value.previousRevision === 'latest' || !Number.isFinite(Date.parse(value.deadlineAt))) fail('RELEASE_INTENT_INVALID', 'AI-PDM release intent invalid')
  for (const name of ['sourceLockRef', 'authorizationPolicyRef', 'readinessReceiptRef', 'foundationReceiptRef', 'infraReceiptRef', 'runtimeConfigRef']) if (!new RegExp(`^gs://${profile.artifact.releaseBucket}/receipts/[A-Za-z0-9._/-]+\\.json$`).test(value[name]?.uri ?? '') || !H64.test(value[name]?.sha256 ?? '') || JSON.stringify(Object.keys(value[name] ?? {}).sort()) !== JSON.stringify(['sha256', 'uri'])) fail('RELEASE_INTENT_REF_INVALID', name)
  if (value.baselineIntentRef && (!new RegExp(`^gs://${profile.artifact.releaseBucket}/receipts/[A-Za-z0-9._/-]+\\.json$`).test(value.baselineIntentRef.uri ?? '') || !H64.test(value.baselineIntentRef.sha256 ?? '') || JSON.stringify(Object.keys(value.baselineIntentRef).sort()) !== JSON.stringify(['sha256', 'uri']))) fail('RELEASE_INTENT_REF_INVALID', 'baselineIntentRef')
  if (value.principalOnlyFenceRef && (!new RegExp(`^gs://${profile.artifact.releaseBucket}/receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE/[A-Za-z0-9._/-]+\\.json$`).test(value.principalOnlyFenceRef.uri ?? '') || !H64.test(value.principalOnlyFenceRef.sha256 ?? '') || JSON.stringify(Object.keys(value.principalOnlyFenceRef).sort()) !== JSON.stringify(['sha256', 'uri']))) fail('RELEASE_INTENT_REF_INVALID', 'principalOnlyFenceRef')
  if (value.postAbortLedgerReadbackRef && (!new RegExp(`^gs://${profile.artifact.releaseBucket}/receipts/releases/[A-Z0-9][A-Z0-9-]{5,63}/[a-f0-9]{64}/ledger-readback-result\\.json$`).test(value.postAbortLedgerReadbackRef.uri ?? '') || !H64.test(value.postAbortLedgerReadbackRef.sha256 ?? '') || JSON.stringify(Object.keys(value.postAbortLedgerReadbackRef).sort()) !== JSON.stringify(['sha256', 'uri']) || !value.principalOnlyFenceRef || !value.principalOnlyRecovery || value.programOnlyBaseline || value.unlinkedProfileCleanupRef)) fail('RELEASE_INTENT_REF_INVALID', 'postAbortLedgerReadbackRef')
  assertPrincipalOnlyRecoveryBinding(value, profile.artifact.releaseBucket)
  return value
}

export function assertDev117V3Profile(profile, v1, n1c) {
  if (profile?.schemaVersion !== 'jenfu.dev117.ai-pdm-continuous-release.v3' || profile.profileVersion !== 'CONTINUOUS_NO_DWELL_V3_DIRECT_RUN_APP' || profile.contractSha256 !== V3_CONTRACT_SHA256) fail('UNSUPPORTED_PROFILE', 'Continuous v3 profile mismatch')
  if (profile.application?.id !== 'ai-pdm' || profile.application?.repository !== 'jedchang0308-jenfu/AI-PDM' || profile.application?.branch !== 'main') fail('SOURCE_SCOPE_MISMATCH', 'AI-PDM source scope mismatch')
  const target = profile.target || {}
  if (target.projectId !== 'jenfu-platform-prod' || target.projectNumber !== '9536592944' || target.region !== 'asia-east1' || target.serviceName !== 'ai-pdm-prod' || target.canonicalOrigin !== 'https://ai-pdm-prod-9536592944.asia-east1.run.app' || target.database !== 'jenfu_prod' || JSON.stringify(target.entryPolicy) !== JSON.stringify({ ingress: 'INGRESS_TRAFFIC_ALL', defaultUriDisabled: false, invokerIamDisabled: true })) fail('TARGET_MISMATCH', 'AI-PDM target mismatch')
  const runtime = profile.runtime || {}
  if (runtime.containerName !== 'ai-pdm' || runtime.cpu !== '1' || runtime.memory !== '1Gi' || runtime.port !== 8080 || runtime.concurrency !== 20 || runtime.timeoutSeconds !== 60 || runtime.maxInstances !== 1 || runtime.poolMax !== 6 || runtime.startupProbePath !== '/login' || runtime.cloudSqlConnectionName !== 'jenfu-platform-prod:asia-east1:jenfu-platform-prod-pg' || runtime.cloudSqlProxyContainer !== 'cloud-sql-proxy' || runtime.cloudSqlProxyImage !== 'gcr.io/cloud-sql-connectors/cloud-sql-proxy:2.22.0@sha256:fa4c7308245407157c5e9c4e16f1c0f1113899d6f29dc8f8be3e30efae86467f' || runtime.cloudSqlProxyPort !== 5432 || runtime.cloudSqlProxyMaximumConnections !== runtime.poolMax || runtime.network !== 'jenfu-platform-prod-vpc' || runtime.subnet !== 'jenfu-platform-prod-runtime' || profile.artifact?.releaseBucket !== 'jenfu-platform-prod-aipdm-release' || profile.state?.backendKey !== 'dev-117/production-release/default.tfstate') fail('RUNTIME_OR_STATE_MISMATCH', 'AI-PDM runtime or state mismatch')
  if (profile.identities?.smoke !== 'aipdm-prod-smoke@jenfu-platform-prod.iam.gserviceaccount.com') fail('RUNTIME_OR_STATE_MISMATCH', 'AI-PDM smoke identity mismatch')
  if (profile.schemas?.releaseIntent !== 'jenfu.dev117.ai-pdm-release-intent.v2' || profile.schemas?.deploymentCapsule !== 'jenfu.dev117.ai-pdm-deployment-capsule.v2') fail('SCHEMA_PROFILE_MISMATCH', 'AI-PDM release/deployment capsule schema mismatch')
  if (profile.workflow?.onlyInput !== 'releaseCapsuleRef' || profile.workflow?.concurrency !== 'production-release-ai-pdm-prod') fail('WORKFLOW_CONTRACT_MISMATCH', 'AI-PDM workflow is not single-capsule')
  if (JSON.stringify(profile.workflow.jobs) !== JSON.stringify(['prepare', 'build', 'migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate', 'canonical', 'finalize'])) fail('WORKFLOW_CONTRACT_MISMATCH', 'AI-PDM workflow stage order mismatch')
  if (profile.artifact?.migrationRunnerUri !== 'asia-east1-docker.pkg.dev/jenfu-platform-prod/aipdm-release/ai-pdm-migration-runner' || profile.artifact?.migrationBundlePrefix !== 'source/migration-bundles') fail('MIGRATION_ARTIFACT_MISMATCH', 'AI-PDM migration runner/bundle mismatch')
  if (profile.build?.dockerBuilderImage !== 'gcr.io/cloud-builders/docker@sha256:3d00b6c1a9b862621c30fc74d4f2abfc62bcbdee631ed3febd31e7edbdf6252c' || profile.build?.dockerfile !== 'Dockerfile' || profile.build?.dockerTarget !== 'runner' || profile.build?.sourceArchiveFormat !== 'tar.gz' || profile.build?.requestedVerifyOption !== 'VERIFIED' || profile.build?.maximumAllowedSeverity !== 'MEDIUM' || !Number.isFinite(Date.parse(profile.build?.builderDigestObservedAt))) fail('BUILD_PROFILE_MISMATCH', 'AI-PDM build provenance profile mismatch')
  const authenticatedProbes = profile.verification?.authenticatedProbes
  const requiresPartPreviewProbe = profile.migrations?.entries?.some(entry => entry.path === 'db/postgres/103_restore_part_preview_settings.sql')
  if (profile.verification?.refreshTokenEnvironmentName !== 'DEV012_AIPDM_FIREBASE_REFRESH_TOKEN' || profile.verification?.firebaseApiKeyEnvironmentName !== 'DEV012_AIPDM_FIREBASE_API_KEY' || profile.verification?.authModePath !== '/api/auth/mode' || profile.verification?.sessionPath !== '/api/auth/jenfu-sso/start' || profile.verification?.mePath !== '/api/auth/me' || profile.verification?.logoutPath !== '/api/auth/logout' || authenticatedProbes?.length !== (requiresPartPreviewProbe ? 2 : 1) || (requiresPartPreviewProbe && !isPartWorkbenchPreviewProbe(authenticatedProbes[1])) || profile.verification?.negativeProbes?.length !== 1) fail('VERIFICATION_PROFILE_MISMATCH', 'AI-PDM automated normal-entry profile mismatch')
  if (profile.verification?.candidateSmokeMode !== 'GITHUB_PRINCIPAL_SSO_V1' || profile.verification?.brokerOrigin !== 'https://jenfu-platform-prod-9536592944.asia-east1.run.app' || profile.verification?.candidateWorkflowName !== undefined || profile.verification?.candidateRefreshTokenSecretId !== undefined) fail('VERIFICATION_PROFILE_MISMATCH', 'AI-PDM Principal candidate-smoke profile mismatch')
  if (profile.incidentRuntime?.controllerAudience !== 'https://release-controller.jenfu.internal/aipdm' || profile.incidentRuntime?.githubReadTokenSecretId !== 'aipdm-prod-controller-github-read-token' || profile.incidentRuntime?.numericSecretVersionRequired !== true || profile.incidentRuntime?.activeControlObject !== 'control/active.json') fail('INCIDENT_RUNTIME_PROFILE_MISMATCH', 'AI-PDM abort controller profile mismatch')
  if (profile.migrations?.jobName !== 'ai-pdm-prod-migration-runner' || profile.migrations?.serviceAccount !== 'aipdm-prod-migrator@jenfu-platform-prod.iam.gserviceaccount.com' || profile.migrations?.baselineCount !== 15) fail('MIGRATION_JOB_MISMATCH', 'AI-PDM migration job mismatch')
  const integrationPlain = ['PDM_STORAGE_PROVIDER', 'PDM_GCS_PROJECT_ID', 'PDM_GCS_BUCKET', 'PDM_GCS_LIVE_ENABLED', 'PDM_WORKBENCH_AUTHORITY_COMMIT', 'PDM_JENFU_PLATFORM_AUTH_MODE', 'PDM_JENFU_ENTITLEMENT_MODE', 'JENFU_FIREBASE_PROJECT_ID', 'JENFU_IDENTITY_ISSUER', 'JENFU_IDENTITY_AUDIENCE', 'PDM_JENFU_SSO_HANDOFF_MODE', 'PDM_JENFU_SSO_BROKER_ORIGIN']
  const settingsPlain = ['PDM_SETTINGS_SECRET_PROVIDER', 'PDM_GCP_PROJECT_ID', 'PDM_GCP_EXPECTED_PROJECT_NUMBER', 'PDM_SOLIDWORKS_DOCUMENT_MANAGER_SECRET_ID', 'PDM_ENABLE_GCP_SECRET_READS', 'PDM_ENABLE_GCP_SECRET_WRITES']
  const fixed = profile.environment.fixedValues || {}
  const permissionDiagnosticNames = ['PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS', 'PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS_UNTIL']
  const hasPermissionDiagnostic = permissionDiagnosticNames.some(name =>
    Object.hasOwn(fixed, name) || profile.environment.requiredPlainEnvironmentNames.includes(name))
  // Historical profiles lacked these bindings. Their archived receipts retain
  // that shape; sources using the receiver contract must carry the full set.
  const hasSessionRevocation = Object.keys(sessionRevocationBindings).some(name =>
    Object.hasOwn(fixed, name) || profile.environment.requiredPlainEnvironmentNames.includes(name))
  const hasFormalAi = Object.keys(formalAiBindings).some(name =>
    Object.hasOwn(fixed, name) || profile.environment.requiredPlainEnvironmentNames.includes(name))
  const sharedReviewWrites = 'PDM_SHARED_WORK_REVIEW_WRITE_ENABLED'
  const hasSharedReviewMigration = profile.migrations.entries.some(entry => entry.path === 'db/postgres/107_dev121_shared_work_review.sql')
  const hasSharedReviewGuard = profile.migrations.entries.some(entry => entry.path === 'db/postgres/108_dev121_shared_work_review_guards.sql')
  const expectedPlain = [...v1.environment.requiredPlainEnvironmentNames.filter((name) => !['PDM_CANDIDATE_CLOUD_RUN_SERVICE', 'PDM_CANDIDATE_CLOUD_RUN_TAG'].includes(name)), ...integrationPlain, ...settingsPlain,
    ...(hasSessionRevocation ? Object.keys(sessionRevocationBindings) : []),
    ...(hasFormalAi ? Object.keys(formalAiBindings) : []),
    ...(hasPermissionDiagnostic ? permissionDiagnosticNames : []),
    ...(hasSharedReviewMigration ? [sharedReviewWrites] : [])]
  const expectedSecrets = [...v1.environment.requiredSecretEnvironmentNames]
  if (profile.environment.optionalExtensions != null) fail('RUNTIME_EXTENSION_RETIRED', 'Runtime extensions are not supported')
  const expectedSecretIds = { ...v1.environment.allowedSecretReferences }
  if (JSON.stringify([...profile.environment.requiredPlainEnvironmentNames].sort()) !== JSON.stringify([...expectedPlain].sort()) || JSON.stringify([...profile.environment.requiredSecretNames].sort()) !== JSON.stringify([...expectedSecrets].sort())) fail('ENVIRONMENT_SET_DRIFT', 'V3 environment set must preserve owner integration and workload bindings')
  if (JSON.stringify(Object.entries(profile.environment.allowedSecretIds ?? {}).sort()) !== JSON.stringify(Object.entries(expectedSecretIds).sort())) fail('SECRET_BINDING_DRIFT', 'V3 secret bindings drifted')
  if (hasSessionRevocation && Object.entries(sessionRevocationBindings).some(([name, expected]) =>
    name === 'PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED' ? !['0', '1'].includes(fixed[name]) : fixed[name] !== expected)) {
    fail('ENVIRONMENT_VALUE_DRIFT', 'AI-PDM session revocation workload or phase mismatch')
  }
  if (hasSharedReviewMigration && (!['0', '1'].includes(fixed[sharedReviewWrites]) ||
    (fixed[sharedReviewWrites] === '1' && (!hasSharedReviewGuard || fixed.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED !== '1')))) {
    fail('ENVIRONMENT_VALUE_DRIFT', 'Shared review writes require the local permission snapshot and the review guard migration')
  }
  if (hasFormalAi && (Object.entries(formalAiBindings).some(([name, value]) => fixed[name] !== value)
    || fixed.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED !== '1'
    || !['db/postgres/112_dev134_ai_app_sessions.sql', 'db/postgres/113_dev134_native_catalog_consumer_acl.sql']
      .every(source => profile.migrations.entries.some(entry => entry.path === source)))) {
    fail('AI_RUNTIME_BINDING_DRIFT', 'Formal AI requires exact production origins, native permission snapshots and both owner migrations')
  }
  if (hasPermissionDiagnostic) {
    const expiry = fixed.PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS_UNTIL
    if (!['0', '1'].includes(fixed.PDM_SHORT_LIVED_PERMISSION_DIAGNOSTICS)
      || typeof expiry !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u.test(expiry)
      || !Number.isFinite(Date.parse(expiry))) {
      fail('ENVIRONMENT_VALUE_DRIFT', 'AI-PDM short-lived permission diagnostic binding mismatch')
    }
  }
  if (profile.environment.candidateOriginEnvironmentName !== 'PDM_RELEASE_CANDIDATE_ORIGIN'
    || fixed.PDM_PUBLIC_BASE_URL !== target.canonicalOrigin
    || fixed.PDM_SESSION_ISSUER !== target.canonicalOrigin
    || fixed.PDM_AUTH_MODE !== 'firebase_bff'
    || fixed.PDM_JENFU_PLATFORM_AUTH_MODE !== 'on'
    || fixed.PDM_JENFU_ENTITLEMENT_MODE !== 'enforce'
    || fixed.PDM_WORKBENCH_AUTHORITY_COMMIT !== '91de3a65df58dc60ddde88aab5263e9470a84565'
    || fixed.PDM_DB_PROVIDER !== 'cloud_sql_postgres'
    || fixed.PDM_CLOUD_SQL_POOL_MAX !== String(runtime.poolMax)
    || fixed.PDM_STORAGE_PROVIDER !== 'google_cloud_storage'
    || fixed.PDM_GCS_PROJECT_ID !== target.projectId
    || fixed.PDM_GCS_BUCKET !== 'jenfu-platform-prod-aipdm-files'
    || fixed.PDM_GCS_LIVE_ENABLED !== '1'
    || fixed.PDM_SETTINGS_SECRET_PROVIDER !== 'google_secret_manager'
    || fixed.PDM_GCP_PROJECT_ID !== target.projectId
    || fixed.PDM_GCP_EXPECTED_PROJECT_NUMBER !== target.projectNumber
    || fixed.PDM_SOLIDWORKS_DOCUMENT_MANAGER_SECRET_ID !== 'aipdm-prod-solidworks-document-manager-key'
    || fixed.PDM_ENABLE_GCP_SECRET_READS !== 'true'
    || fixed.PDM_ENABLE_GCP_SECRET_WRITES !== 'true'
    || fixed.JENFU_FIREBASE_PROJECT_ID !== target.projectId
    || fixed.JENFU_IDENTITY_ISSUER !== `https://securetoken.google.com/${target.projectId}`
    || fixed.JENFU_IDENTITY_AUDIENCE !== target.projectId
    || fixed.PDM_FIREBASE_PROJECT_ID !== target.projectId
    || fixed.PDM_JENFU_SSO_BROKER_ORIGIN !== 'https://jenfu-platform-prod-9536592944.asia-east1.run.app') fail('ENVIRONMENT_VALUE_DRIFT', 'AI-PDM production identity, entitlement, database, SSO guard or direct-origin environment mismatch')
  if (JSON.stringify(profile.environment.controlledValues) !== JSON.stringify({ PDM_JENFU_SSO_HANDOFF_MODE: { defaultValue: 'off', allowedValues: ['off', 'on'] } })) fail('ENVIRONMENT_VALUE_DRIFT', 'AI-PDM SSO mode transition contract mismatch')
  if (profile.operations?.CONFIGURE_ENTRYPOINT !== 'run.projects.locations.services.patch?updateMask=ingress,defaultUriDisabled,invokerIamDisabled') fail('ENTRYPOINT_OPERATION_MISSING', 'AI-PDM entrypoint mutation is not exact')
  const expectedDataCutover = { gateMode: 'CUTOVER_OR_LIVE_AUTHORITY', handoffSchema: 'jenfu.dev012.ai-pdm-data-cutover-handoff.v1', importReceiptSchema: 'jenfu.dev012.ai-pdm-data-import-receipt.v1', fenceReceiptSchema: 'jenfu.dev012.ai-pdm-data-fence-receipt.v1', teardownReceiptSchema: 'jenfu.dev012.ai-pdm-data-teardown-receipt.v1', postLiveCleanupReceiptSchema: 'jenfu.dev012.ai-pdm-data-post-live-cleanup-receipt.v1', completionReceiptSchema: 'jenfu.dev012.ai-pdm-data-post-live-cleanup-receipt.v1', postLiveCleanupRequired: true, sourceProjectId: 'jenfu-ai-pdm-prod', sourceDatabase: 'ai_pdm', targetProjectId: 'jenfu-platform-prod', targetDatabase: 'jenfu_prod', targetSchema: 'ai_pdm_core', copyTableCount: 151 }
  if (JSON.stringify(profile.dataCutover) !== JSON.stringify(expectedDataCutover)) fail('DATA_CUTOVER_PROFILE_MISMATCH', 'AI-PDM candidate must consume the one-time production data handoff')
  if (JSON.stringify(profile.edge) !== JSON.stringify({ servingDependency: false, rollbackDependency: false, ordinaryReleaseMutations: 0, disposition: 'RETAINED_UNUSED_EDGE' })) fail('EDGE_BOUNDARY_DRIFT', 'AI-PDM ordinary release must not depend on edge resources')
  const order = profile.migrations?.entries?.map((entry) => entry.path)
  const baselineOrder = n1c.migration.order
  const additions = order?.slice(baselineOrder.length)
  if (!Array.isArray(order) || order.length < baselineOrder.length || JSON.stringify(order.slice(0, baselineOrder.length)) !== JSON.stringify(baselineOrder) || profile.migrations.baselineCount !== baselineOrder.length || profile.migrations.sourceTraceOnly !== n1c.migration.sourceTraceOnly || profile.migrations.foldedVersions !== n1c.migration.foldedVersions || JSON.stringify(profile.migrations.retiredVersions) !== JSON.stringify(n1c.migration.retiredVersions) || profile.migrations.ledger !== n1c.migration.ledger) fail('MIGRATION_MANIFEST_DRIFT', 'AI-PDM historical migration prefix drifted from N1C')
  let lastVersion = Number(path.basename(baselineOrder.at(-1)).slice(0, 3))
  for (const addition of additions) {
    const version = Number(migrationNumber(addition))
    if (!Number.isInteger(version) || version <= lastVersion) fail('MIGRATION_MANIFEST_DRIFT', 'AI-PDM owner migration suffix must be forward-only')
    lastVersion = version
  }
  if (profile.migrations.entries.some((entry, index) => entry.order !== index + 1 || !H64.test(entry.sha256))) fail('MIGRATION_MANIFEST_DRIFT', 'AI-PDM migration order/checksum invalid')
  if (Object.values(profile.sideEffects).some((value) => value !== 'DISABLED')) fail('SIDE_EFFECT_ENABLED', 'Side effects must remain disabled before authorization')
  return profile
}

export function verifyDev117MigrationBytes(profile, files) {
  if (files.size !== profile.migrations.entries.length) fail('MIGRATION_SET_DRIFT', 'Migration file set must match the owner profile')
  for (const entry of profile.migrations.entries) if (!files.has(entry.path) || sha256(files.get(entry.path)) !== entry.sha256) fail('MIGRATION_CHECKSUM_MISMATCH', entry.path)
  return true
}

export function buildDev117MigrationPackage(profile, n1c) {
  const baseline = buildAiPdmPackage(n1c)
  const additions = profile.migrations.entries.slice(baseline.entries.length).map((entry) => {
    const source = fs.readFileSync(path.join(root, ...entry.path.split('/')))
    const derived = deriveAiPdmMigration(entry.path, source, n1c)
    if (sha256(source) !== entry.sha256 || derived.output.includes('ai_pdm_legacy_stage')) fail('MIGRATION_PACKAGE_INVALID', entry.path)
    return {
      version: `ai-pdm-${migrationNumber(entry.path)}`,
      name: path.basename(entry.path, '.sql').slice(4),
      sourcePath: entry.path,
      sourceSha256: entry.sha256,
      outputSha256: sha256(derived.output),
      sql: derived.output,
    }
  })
  return { entries: [...baseline.entries, ...additions] }
}

export function buildDev117MigrationBundle(profile, packageValue, sourceRevision, context = {}) {
  if (!context || Object.keys(context).some(key => key !== 'unlinkedProfileCleanupRef')) fail('MIGRATION_PACKAGE_INVALID', 'Unsupported bundle context')
  if (Object.hasOwn(context, 'unlinkedProfileCleanupRef')) assertUnlinkedProfileCleanupRef(context.unlinkedProfileCleanupRef, profile.artifact.releaseBucket)
  if (!Array.isArray(packageValue?.entries) || packageValue.entries.length !== profile.migrations.entries.length) fail('MIGRATION_PACKAGE_INVALID', 'AI-PDM package entries invalid')
  const entries = profile.migrations.entries.map((authority, index) => {
    const item = packageValue.entries[index]
    if (item.sourcePath !== authority.path || item.sourceSha256 !== authority.sha256 || !H64.test(item.outputSha256 ?? '') || typeof item.sql !== 'string' || sha256(item.sql) !== item.outputSha256) fail('MIGRATION_PACKAGE_INVALID', authority.path)
    return { order: authority.order, version: item.version, name: item.name, path: authority.path, sourceSha256: item.sourceSha256, appliedSha256: item.outputSha256, sqlBase64: Buffer.from(item.sql, 'utf8').toString('base64') }
  })
  return createMigrationBundle({ target: { ownerApplicationId: 'ai-pdm', ledger: profile.migrations.ledger, baselineCount: profile.migrations.baselineCount }, sourceRevision, entries, ...(Object.hasOwn(context, 'unlinkedProfileCleanupRef') ? { unlinkedProfileCleanupRef: context.unlinkedProfileCleanupRef } : {}) })
}

export function assertDev117WorkflowSource(source) {
  source = source.replaceAll('\r\n', '\n')
  const jobBlocks = Object.fromEntries([...source.matchAll(/\n  ([a-z][a-z-]+):\n([\s\S]*?)(?=\n  [a-z][a-z-]+:\n|$)/gu)].map((match) => [match[1], match[2]]))
  const inputBlock = source.match(/workflow_dispatch:[^\S\r\n]*\r?\n\s*inputs:[^\S\r\n]*\r?\n([\s\S]*?)\r?\n\s*concurrency:/)?.[1] || ''
  const keys = [...inputBlock.matchAll(/^\s{6}([A-Za-z0-9_-]+):/gm)].map((match) => match[1])
  if (JSON.stringify(keys) !== JSON.stringify(['releaseCapsuleRef', 'executionMode'])) fail('WORKFLOW_INPUT_DRIFT', 'Workflow accepts one capsule and a bounded execution mode')
  if (!source.includes('default: full_release') || !source.includes('options: [full_release, build_only, candidate_only, canonical_readback]')
    || !source.includes('case "$EXECUTION_MODE" in full_release|build_only|candidate_only) ;; *) exit 1 ;; esac')
    || !source.includes("  migrate:\n    name: migrate-if-needed\n    if: ${{ inputs.executionMode != 'build_only' }}\n    needs: [preflight, build]")
    || !source.includes('  candidate-smoke:\n    name: candidate-smoke\n    needs: [preflight, migrate]')
    || !source.includes("  activate-readback:\n    name: activate-readback\n    if: ${{ inputs.executionMode == 'full_release' }}\n    needs: [preflight, candidate-smoke]")
    || !source.includes("if: ${{ always() && inputs.executionMode != 'build_only' && needs.preflight.result == 'success' && contains(needs.*.result, 'failure') }}")) fail('WORKFLOW_BUILD_ONLY_BOUNDARY_DRIFT', 'Build-only must not mutate runtime; candidate-only must not activate')
  if (!source.includes('PDM_ENFORCE_DAILY_MODE_BOUNDARY: "true"')) fail('WORKFLOW_RELEASE_MODE_BOUNDARY_MISSING', 'Daily full release must reject special recovery modes')
  for (const forbidden of ['product_owner_decision:', 'artifact_receipt_ref:', 'candidate_receipt_ref:', 'level4_receipt_ref:', 'stage:']) if (source.includes(forbidden)) fail('HISTORICAL_INPUT_ACTIVE', `Forbidden v1 workflow input ${forbidden}`)
  if (!source.includes('group: production-release-ai-pdm-prod')) fail('WORKFLOW_CONCURRENCY_DRIFT', 'Concurrency must be service-wide')
  const expectedJobs = ['preflight', 'installer', 'build', 'migrate', 'candidate-smoke', 'activate-readback', 'canonical-readback', 'failure']
  const observedJobs = [...source.matchAll(/^  ([a-z][a-z-]+):$/gmu)].map((match) => match[1])
  if (JSON.stringify(observedJobs) !== JSON.stringify(expectedJobs)) fail('WORKFLOW_JOB_MISSING', 'Owner workflow must expose five logical stages plus failure recovery')
  if (!/\n  failure:[\s\S]*?needs:\s*\[preflight, installer, build, migrate, candidate-smoke, activate-readback\]/u.test(source)) fail('FINALIZE_FAILURE_WIRING_MISSING')
  if (/CAPSULE_PROVIDER_FETCH_REQUIRED|run:\s*echo\s/iu.test(source)) fail('PROVIDER_PLACEHOLDER_ACTIVE', 'Workflow contains a provider placeholder')
  const identityPreflight = "      - name: Preflight release identity configuration\n        env:\n          DEV012_AIPDM_FIREBASE_API_KEY: ${{ secrets.DEV012_AIPDM_FIREBASE_API_KEY }}\n          DEV012_AIPDM_FIREBASE_REFRESH_TOKEN: ${{ secrets.DEV012_AIPDM_FIREBASE_REFRESH_TOKEN }}\n        run: node scripts/release-identity-preflight-cli.mjs AIPDM"
  if (!source.replace(/\r\n/gu, "\n").includes(identityPreflight) || source.indexOf(identityPreflight) > source.indexOf('name: Execute prepare'))
    fail('WORKFLOW_AUTH_PREFLIGHT_DRIFT')
  if ((source.match(/^    environment: production$/gmu) ?? []).length !== 7 || (source.match(/DEV012_AIPDM_FIREBASE_REFRESH_TOKEN:/gu) ?? []).length !== 4 || (source.match(/DEV012_AIPDM_FIREBASE_API_KEY:/gu) ?? []).length !== 4 || source.includes('DEV012_AIPDM_FIREBASE_ID_TOKEN')) fail('WORKFLOW_AUTH_PREFLIGHT_DRIFT', 'Protected environment or refresh-token smoke binding drifted')
  const readback = jobBlocks['canonical-readback'] ?? ''
  const readbackRuns = [...readback.matchAll(/^\s+(?:- )?run: (.+)$/gmu)].map(match => match[1])
  if (!jobBlocks.preflight.includes("if: ${{ inputs.executionMode != 'canonical_readback' }}") ||
      !readback.includes("if: ${{ inputs.executionMode == 'canonical_readback' && github.ref == 'refs/heads/main' }}") ||
      !readback.includes('RELEASE_CAPSULE_REF: "${{ inputs.releaseCapsuleRef }}"') ||
      !readback.includes('environment: production') || !readback.includes('timeout-minutes: 15') ||
      !readback.includes('permissions: { contents: read, pull-requests: read, checks: read, id-token: write }') ||
      (readback.match(/google-github-actions\/auth@v3/gu) ?? []).length !== 1 ||
      !readback.includes('service_account: aipdm-prod-verifier@jenfu-platform-prod.iam.gserviceaccount.com') ||
      !readback.includes('workload_identity_provider: ${{ env.WIF_PROVIDER }}') ||
      !readback.includes('create_credentials_file: false') || !readback.includes('export_environment_variables: false') ||
      !readback.includes('GOOGLE_OAUTH_ACCESS_TOKEN: "${{ steps.verifier_auth.outputs.access_token }}"') ||
      !readback.includes('DEV012_AIPDM_FIREBASE_REFRESH_TOKEN: "${{ secrets.DEV012_AIPDM_FIREBASE_REFRESH_TOKEN }}"') ||
      !readback.includes('DEV012_AIPDM_FIREBASE_API_KEY: "${{ secrets.DEV012_AIPDM_FIREBASE_API_KEY }}"') ||
      JSON.stringify(readbackRuns) !== JSON.stringify(['npm ci', 'node scripts/dev012-verify-official-source.mjs',
        'node scripts/dev117-canonical-readback.mjs --release-capsule-ref "$RELEASE_CAPSULE_REF"'])) {
    fail('WORKFLOW_CANONICAL_READBACK_BOUNDARY_DRIFT', 'Readback must reuse verifier and protected smoke identity without release stages')
  }
  const migrationBinding = 'AIPDM_MIGRATION_EXECUTION_READ_TOKEN: "${{ steps.migration_execution_read_auth.outputs.access_token }}"'
  const preflightBlock = jobBlocks.preflight ?? ''
  const installerBlock = jobBlocks.installer ?? ''
  const buildBlock = jobBlocks.build ?? ''
  if (!preflightBlock.includes('permissions: { contents: read, pull-requests: read, checks: read, id-token: write }') ||
      !preflightBlock.includes('run: node scripts/dev012-verify-official-source.mjs') ||
      source.includes('test:production-slice:affected')) {
    fail('WORKFLOW_SOURCE_CHECK_DRIFT', 'Owner workflow must read exact required CI results instead of rerunning source tests')
  }
  if (!installerBlock.includes('runs-on: windows-latest') ||
      !installerBlock.includes('permissions: { contents: read }') || installerBlock.includes('actions: read') ||
      installerBlock.includes('environment: production') || installerBlock.includes('id-token: write') ||
      !installerBlock.includes('scripts/build-dev125-windows-installer.ps1 -SourceRevision $sourceRevision -Version $version') ||
      !installerBlock.includes('node scripts/dev125-verify-windows-installer-artifact.mjs --root ".tmp/dev125-windows-installer" --source-revision $sourceRevision --require-build-evidence') ||
      installerBlock.includes('gh run list') || installerBlock.includes('gh run download') || installerBlock.includes('GH_TOKEN:') ||
      !buildBlock.includes('node scripts/dev125-verify-windows-installer-artifact.mjs --root "$artifact_root" --source-revision "$GITHUB_SHA" --require-build-evidence') ||
      !installerBlock.includes('actions/upload-artifact@v4') ||
      !buildBlock.includes('permissions: { contents: read, id-token: write }') || buildBlock.includes('actions: read') ||
      buildBlock.includes('gh run list') || buildBlock.includes('gh run download') || buildBlock.includes('GH_TOKEN:') ||
      !buildBlock.includes('actions/download-artifact@v4') ||
      !buildBlock.includes('DEV125_INSTALLER_ROOT=$GITHUB_WORKSPACE')) {
    fail('WORKFLOW_INSTALLER_ARTIFACT_DRIFT', 'An isolated Windows job must build and bind the exact-source installer before the production build')
  }
  const stagePlan = {
    preflight: [{ stage: 'prepare', auth: 'verifier_auth', proof: true }],
    build: [{ stage: 'build', auth: 'builder_auth', buildRead: true }],
    migrate: [{ stage: 'migrate', auth: 'deployer_auth', proof: true }],
    'candidate-smoke': [
      { stage: 'candidate', auth: 'deployer_auth', proof: true },
      { stage: 'entrypoint', auth: 'deployer_auth' },
      { stage: 'verify', auth: 'verifier_auth', proof: true },
      { stage: 'decision', auth: 'verifier_auth' },
    ],
    'activate-readback': [
      { stage: 'activate', auth: 'deployer_auth', proof: true },
      { stage: 'canonical', auth: 'verifier_auth' },
      { stage: 'finalize', auth: 'deployer_auth', proof: true },
    ],
    failure: [{ stage: 'rollback', auth: 'deployer_auth', proof: true }],
  }
  const authActors = {
    verifier_auth: 'verifier', builder_auth: 'builder', deployer_auth: 'deployer',
    proof_builder_read_auth: 'builder', build_verifier_read_auth: 'verifier', migration_execution_read_auth: 'deployer',
  }
  const expectedAuth = {
    preflight: ['verifier_auth', 'proof_builder_read_auth', 'migration_execution_read_auth'],
    build: ['builder_auth', 'build_verifier_read_auth'],
    migrate: ['deployer_auth', 'proof_builder_read_auth'],
    'candidate-smoke': ['deployer_auth', 'proof_builder_read_auth', 'verifier_auth'],
    'activate-readback': ['deployer_auth', 'proof_builder_read_auth', 'verifier_auth'],
    failure: ['deployer_auth', 'proof_builder_read_auth'],
  }
  const proofBinding = 'AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.proof_builder_read_auth.outputs.access_token }}"'
  const buildReadBinding = 'AIPDM_BUILD_VERIFIER_READ_TOKEN: "${{ steps.build_verifier_read_auth.outputs.access_token }}"'
  for (const [job, plan] of Object.entries(stagePlan)) {
    const block = jobBlocks[job] ?? ''
    const steps = block.split(/\n      - /u).slice(1).map((value) => `\n      - ${value}`)
    const observedStages = [...block.matchAll(/scripts\/dev117-ai-pdm-continuous-release\.mjs --stage ([a-z]+) /gu)].map((match) => match[1])
    if (JSON.stringify(observedStages) !== JSON.stringify(plan.map((item) => item.stage)) ||
        (block.match(/actions\/checkout@v4/gu) ?? []).length !== 1 ||
        (block.match(/^      - run: npm ci$/gmu) ?? []).length !== 1 ||
        block.indexOf('actions/checkout@v4') > block.indexOf('google-github-actions/auth@v3')) fail('WORKFLOW_STAGE_GROUP_DRIFT', job)
    const observedAuth = [...block.matchAll(/\n      - id: ([a-z_]+_auth)\n/gu)].map((match) => match[1])
    if (JSON.stringify(observedAuth) !== JSON.stringify(expectedAuth[job])) fail('WORKFLOW_AUTH_PREFLIGHT_DRIFT', job)
    for (const auth of observedAuth) {
      const authBlock = block.match(new RegExp(`\\n      - id: ${auth}\\n([\\s\\S]*?)(?=\\n      - )`, 'u'))?.[1] ?? ''
      if (!authBlock.includes('workload_identity_provider: ${{ env.WIF_PROVIDER }}') ||
          !authBlock.includes(`service_account: aipdm-prod-${authActors[auth]}@jenfu-platform-prod.iam.gserviceaccount.com`) ||
          !authBlock.includes('token_format: access_token') || !authBlock.includes('create_credentials_file: false') ||
          !authBlock.includes('export_environment_variables: false')) fail('WORKFLOW_AUTH_PREFLIGHT_DRIFT', `${job}:${auth}`)
    }
    for (const item of plan) {
      const execute = steps.filter((value) => value.includes(`run: node scripts/dev117-ai-pdm-continuous-release.mjs --stage ${item.stage} `))
      const capsuleSource = item.stage === 'prepare' ? 'steps.bind.outputs' : 'needs.preflight.outputs'
      const primaryToken = `GOOGLE_OAUTH_ACCESS_TOKEN: "\${{ steps.${item.auth}.outputs.access_token }}"`
      const capsuleBinding = `--capsule-ref "\${{ ${capsuleSource}.capsule_uri }}" --capsule-sha256 "\${{ ${capsuleSource}.capsule_sha256 }}"`
      if (execute.length !== 1 || !execute[0].includes(primaryToken) || !execute[0].includes(capsuleBinding) ||
          execute[0].includes(proofBinding) !== Boolean(item.proof) || execute[0].includes(buildReadBinding) !== Boolean(item.buildRead)) {
        fail(item.buildRead ? 'WORKFLOW_BUILD_READBACK_AUTH_DRIFT' : 'WORKFLOW_PROOF_READBACK_AUTH_DRIFT', `${job}:${item.stage}`)
      }
    }
  }
  const prepareExecute = preflightBlock.split(/\n      - /u).filter(value => value.includes('run: node scripts/dev117-ai-pdm-continuous-release.mjs --stage prepare '))
  if (prepareExecute.length !== 1 || !prepareExecute[0].includes(migrationBinding) ||
      (source.match(/AIPDM_MIGRATION_EXECUTION_READ_TOKEN:/gu) ?? []).length !== 1 ||
      (source.match(/AIPDM_BUILD_VERIFIER_READ_TOKEN:/gu) ?? []).length !== 1 ||
      (source.match(/AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN:/gu) ?? []).length !== 7) {
    fail('WORKFLOW_MIGRATION_READBACK_AUTH_DRIFT', 'Read tokens must stay on their exact consumer stages')
  }
  if (/\.\.\/Jenfu-Platform|\.\.\/OrgMaster|checkout[^\n]+repository:/i.test(source)) fail('SIBLING_CHECKOUT_DENIED', 'Workflow references sibling source')
  return true
}

export function assertDev121MigrationOnlyWorkflowSource(source, workloadIdentitySource) {
  const inputBlock = source.match(/workflow_dispatch:[^\S\r\n]*\r?\n\s*inputs:[^\S\r\n]*\r?\n([\s\S]*?)\r?\n\s*concurrency:/)?.[1] || ''
  const inputs = [...inputBlock.matchAll(/^\s{6}([A-Za-z0-9_-]+):/gm)].map((match) => match[1])
  const jobs = [...source.matchAll(/^  ([a-z][a-z-]+):\s*$/gm)].map((match) => match[1])
  const stages = [...source.matchAll(/scripts\/dev117-ai-pdm-continuous-release\.mjs --stage ([a-z]+) --capsule-ref "\$\{\{ steps\.effective\.outputs\.capsule_uri \}\}" --capsule-sha256 "\$\{\{ steps\.effective\.outputs\.capsule_sha256 \}\}"/g)].map((match) => match[1])
  const readbackStages = [...source.matchAll(/scripts\/dev122-rd-permission-ledger-readback\.mjs --stage ([a-z]+) --capsule-ref "\$\{\{ steps\.(?:bind|effective)\.outputs\.capsule_uri \}\}" --capsule-sha256 "\$\{\{ steps\.(?:bind|effective)\.outputs\.capsule_sha256 \}\}"/g)].map((match) => match[1])
  const releaseOrApplied = "if: ${{ steps.classify.outputs.kind == 'release' || steps.classify.outputs.kind == 'applied_release' }}"
  const appliedOnly = "if: ${{ steps.classify.outputs.kind == 'applied_release' }}"
  const historicalAppliedOnly = "if: ${{ steps.classify.outputs.kind == 'applied_release' && steps.migrate.outputs.migration_disposition == 'HISTORICAL_EVIDENCE_REUSED' && steps.migrate.outputs.schema_stage_only != 'true' }}"
  const rollbackOnly = "if: ${{ failure() && steps.classify.outputs.kind == 'applied_release' && (steps.prepare.outcome == 'success' || steps.prepare.outcome == 'failure') }}"
  if (JSON.stringify(inputs) !== JSON.stringify(['releaseCapsuleRef']) ||
      JSON.stringify(jobs) !== JSON.stringify(['installer', 'migrate']) ||
      JSON.stringify(stages) !== JSON.stringify(['prepare', 'build', 'migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate', 'canonical', 'finalize', 'rollback']) ||
      JSON.stringify(readbackStages) !== JSON.stringify(['classify', 'readback']) ||
      (source.match(/^      - run:/gm) ?? []).length !== 2 ||
      source.includes('test:production-slice:affected') ||
      !/  installer:[\s\S]*?runs-on: windows-latest[\s\S]*?permissions: \{ contents: read \}[\s\S]*?build-dev125-windows-installer\.ps1[\s\S]*?dev125-verify-windows-installer-artifact\.mjs[\s\S]*?actions\/upload-artifact@v4/u.test(source) ||
      /  installer:[\s\S]*?(?:actions: read|gh run list|gh run download|GH_TOKEN:)/u.test(source.split('\n  migrate:')[0]) ||
      /  installer:[\s\S]*?(?:environment: production|id-token: write)/u.test(source.split('\n  migrate:')[0]) ||
      !source.includes('permissions: { contents: read, pull-requests: read, checks: read, id-token: write }') ||
      /  migrate:[\s\S]*?permissions: \{[^\r\n}]*actions: read/u.test(source) ||
      !source.includes('needs: installer') ||
      !source.includes('actions/download-artifact@v4') ||
      !source.includes('DEV125_INSTALLER_BIND_STATUS: "${{ needs.installer.outputs.status }}"') ||
      !source.includes('run: node scripts/dev012-verify-official-source.mjs') ||
      (source.match(/^    environment: production$/gm) ?? []).length !== 1 ||
      !source.includes('group: production-release-ai-pdm-prod') ||
      !source.includes('cancel-in-progress: false') ||
      !source.includes('PDM_APPLIED_MIGRATION_CONTINUATION_RELEASE: "true"') ||
      !source.includes("if: ${{ steps.classify.outputs.kind == 'rd_readback' }}") ||
      source.split(releaseOrApplied).length - 1 !== 5 ||
      source.split(appliedOnly).length - 1 !== 0 ||
      source.split(historicalAppliedOnly).length - 1 !== 13 ||
      source.split(rollbackOnly).length - 1 !== 3 ||
      !source.includes('GOOGLE_OAUTH_ACCESS_TOKEN: "${{ steps.verifier_auth.outputs.access_token }}"') ||
      !source.includes('GOOGLE_OAUTH_ACCESS_TOKEN: "${{ steps.deployer_auth.outputs.access_token }}"') ||
      !source.includes('node scripts/dev122-applied-continuation-capsule-refresh.mjs --capsule-ref "${{ inputs.releaseCapsuleRef }}"') ||
      !source.includes('AIPDM_REFRESH_BUILDER_TOKEN: "${{ steps.builder_auth.outputs.access_token }}"') ||
      !source.includes('AIPDM_REFRESH_DEPLOYER_TOKEN: "${{ steps.deployer_auth.outputs.access_token }}"') ||
      (source.match(/GITHUB_TOKEN: "\$\{\{ github\.token \}\}"/gu) ?? []).length !== 2 ||
      !/- id: capsule[\s\S]*?env:\s+GITHUB_TOKEN: "\$\{\{ github\.token \}\}"\s+GOOGLE_OAUTH_ACCESS_TOKEN:/u.test(source) ||
      /dev122-rd-permission-ledger-readback\.mjs --stage publish|--release-id|--deadline-at/iu.test(source) ||
      source.includes('continue-on-error:') ||
      /\b(?:gcloud|terraform|psql|curl)\b/iu.test(source)) fail('MIGRATION_ONLY_WORKFLOW_DRIFT', 'Special workflow route drifted')
  const identities = [
    ['verifier_auth', 'verifier'], ['builder_auth', 'builder'], ['deployer_auth', 'deployer'],
    ['candidate_deployer_auth', 'deployer'], ['candidate_builder_read_auth', 'builder'], ['candidate_verifier_auth', 'verifier'],
    ['activation_deployer_auth', 'deployer'], ['activation_builder_read_auth', 'builder'], ['activation_verifier_auth', 'verifier'],
    ['rollback_deployer_auth', 'deployer'], ['rollback_builder_read_auth', 'builder'],
  ]
  const stepBlocks = source.split(/\r?\n      - /u).slice(1).map((value) => `\n      - ${value}`)
  for (const [step, identity] of identities) {
    const matches = stepBlocks.filter((value) => value.startsWith(`\n      - id: ${step}\n`) || value.startsWith(`\n      - id: ${step}\r\n`))
    const block = matches.length === 1 ? matches[0] : ''
    if (!block.includes('workload_identity_provider: ${{ env.WIF_PROVIDER }}') ||
        !block.includes('service_account: aipdm-prod-' + identity + '@jenfu-platform-prod.iam.gserviceaccount.com') ||
        !block.includes('token_format: access_token') || !block.includes('create_credentials_file: false') ||
        !block.includes('export_environment_variables: false')) fail('MIGRATION_ONLY_IDENTITY_DRIFT', step)
  }
  const stageBindings = [
    ['prepare', 'steps.verifier_auth', ['AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.builder_auth.outputs.access_token }}"', 'AIPDM_MIGRATION_EXECUTION_READ_TOKEN: "${{ steps.deployer_auth.outputs.access_token }}"']],
    ['build', 'steps.builder_auth', ['AIPDM_BUILD_VERIFIER_READ_TOKEN: "${{ steps.verifier_auth.outputs.access_token }}"']],
    ['migrate', 'steps.deployer_auth', ['AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.builder_auth.outputs.access_token }}"']],
    ['candidate', 'steps.candidate_deployer_auth', ['AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.candidate_builder_read_auth.outputs.access_token }}"']],
    ['entrypoint', 'steps.candidate_deployer_auth', []],
    ['verify', 'steps.candidate_verifier_auth', ['AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.candidate_builder_read_auth.outputs.access_token }}"', 'DEV012_AIPDM_FIREBASE_REFRESH_TOKEN:', 'DEV012_AIPDM_FIREBASE_API_KEY:']],
    ['decision', 'steps.candidate_verifier_auth', []],
    ['activate', 'steps.activation_deployer_auth', ['AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.activation_builder_read_auth.outputs.access_token }}"']],
    ['canonical', 'steps.activation_verifier_auth', ['DEV012_AIPDM_FIREBASE_REFRESH_TOKEN:', 'DEV012_AIPDM_FIREBASE_API_KEY:']],
    ['finalize', 'steps.activation_deployer_auth', ['AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.activation_builder_read_auth.outputs.access_token }}"']],
    ['rollback', 'steps.rollback_deployer_auth', ['AIPDM_OWNER_PROOF_BUILDER_READ_TOKEN: "${{ steps.rollback_builder_read_auth.outputs.access_token }}"', 'PDM_RELEASE_FAILURE_CODE:']],
  ]
  for (const [stage, tokenStep, required] of stageBindings) {
    const matches = stepBlocks.filter((value) => value.includes(`run: node scripts/dev117-ai-pdm-continuous-release.mjs --stage ${stage} `))
    const block = matches.length === 1 ? matches[0] : ''
    const tokenLine = 'GOOGLE_OAUTH_ACCESS_TOKEN: "${{ ' + tokenStep + '.outputs.access_token }}"'
    if (!block.includes(tokenLine) || required.some((line) => !block.includes(line))) fail('MIGRATION_ONLY_IDENTITY_DRIFT', stage)
  }
  const expectedCondition = "assertion.repository_id == '${var.github_repository_id}' && assertion.repository_owner_id == '${var.github_repository_owner_id}' && (assertion.workflow_ref == '${local.github_rd_permission_readback_ref}' || ((assertion.workflow_ref == '${local.github_workflow_ref}' || assertion.workflow_ref == '${local.github_principal_migration_ref}') && assertion.environment == 'production')) && assertion.ref == 'refs/heads/main' && assertion.event_name == 'workflow_dispatch'"
  const observedCondition = workloadIdentitySource.match(/^  attribute_condition = "([^"]+)"$/m)?.[1]
  if (observedCondition !== expectedCondition) fail('MIGRATION_ONLY_WIF_DRIFT', 'Migration-only workflow WIF binding drifted')
  return true
}

export function buildDev117Mutation({ operation, service, updateMask, revision, trafficPercent, etag }) {
  if (service !== 'ai-pdm-prod' || !etag || revision === 'latest') fail('TARGET_MISMATCH', 'AI-PDM mutation target invalid')
  if (operation === 'CREATE_CANDIDATE' && (updateMask !== 'template' || trafficPercent !== 0)) fail('MIXED_MUTATION_MASK', 'Candidate must be template-only and zero traffic')
  if (operation === 'CONFIGURE_ENTRYPOINT' && (updateMask !== 'ingress,defaultUriDisabled,invokerIamDisabled' || revision != null || trafficPercent != null)) fail('MIXED_MUTATION_MASK', 'Entrypoint must use the exact three-field mask')
  if (['ACTIVATE', 'ROLLBACK'].includes(operation) && updateMask !== 'traffic') fail('MIXED_MUTATION_MASK', 'Activation/rollback must be traffic-only')
  return { operation, service, updateMask, revision, trafficPercent, etag }
}

export function buildDev117CandidateTag({ service, revision, tag, beforeTraffic, etag }) {
  if (service !== 'ai-pdm-prod' || !/^ai-pdm-prod-[a-z0-9-]+$/.test(revision || '') || !/^candidate-[a-f0-9]{12}$/.test(tag || '') || !etag || !Array.isArray(beforeTraffic) || beforeTraffic.some((row) => row.latestRevision === true || row.tag)) fail('CANDIDATE_TAG_INVALID', 'AI-PDM candidate tag invalid')
  return { operation: 'TAG_CANDIDATE', service, updateMask: 'traffic', etag, traffic: [...beforeTraffic, { revision, percent: 0, tag, type: 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION' }] }
}

export function assertDev117NativeJoin(value, profile) {
  const exact = ['sourceLock', 'artifact', 'candidate', 'dev116R02', 'machineDecision', 'activation', 'canonical']
  if (!value || JSON.stringify(Object.keys(value)) !== JSON.stringify(exact)) fail('NATIVE_JOIN_KEYS', 'Native join keys/order mismatch')
  if (value.dev116R02.schemaVersion !== profile.dependencies.dev116ReceiptSchema || value.candidate.revision !== value.dev116R02.candidateRevision || value.activation.revision !== value.candidate.revision || value.canonical.revision !== value.candidate.revision) fail('NATIVE_JOIN_MISMATCH', 'DEV-116/candidate/activation/canonical do not join')
  if (value.sourceLock.environment !== 'production' || value.artifact.evidenceScope === 'LOCAL_SYNTHETIC') fail('UNTRUSTED_EVIDENCE', 'Synthetic evidence cannot pass native join')
  return true
}
