import { migrationNumber } from './dev134-migration-version.mjs'
import { assertProgramOnlyPolicy, deriveProgramOnlyBundles, programOnlyNativeUri, programOnlyHash, sealProgramOnlyEvidence, readProgramOnlyAssociation, readProgramOnlyReleasedBaseline, PROGRAM_ONLY_DISPOSITION } from './dev117-ai-pdm-program-only-baseline.mjs'
import { setTimeout as waitForNotice } from "node:timers/promises"
import { assertMigrationBundle, NOTICE_OPERATION, noticePaths } from './dev012-production-migration-runner.mjs'
import { UNLINKED_PROFILE_CLEANUP_PREFIX, assertUnlinkedProfileCleanupRef, assertUnlinkedProfileCleanupEntry, assertUnlinkedProfileCleanupBundleBinding, readUnlinkedProfileCleanupOperation, assertUnlinkedProfileCleanupReceipt } from './dev121-unlinked-profile-cleanup.mjs'
import { readPrincipalOnlyRepairBaseline } from './dev121-principal-forward-repair.mjs'
import { readPreActivationAbortContinuation } from './dev121-preactivation-abort-continuation.mjs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { assertImmutableRef, assertProtectedGitHubContext, ownerWorkflowAuthority, assertRuntimeConfig, assertMigrationSubmissionIntent, migrationSubmissionIntentUri, candidateTagUriMatches, canonicalize, releasePaths, sha256, stageReceipt, assertStageReceipt } from './dev012-owner-release-runtime.mjs'
import { assertDataCutoverExportReceipt, assertDataCutoverFenceReceipt, assertDataCutoverHandoff, assertDataCutoverImportReceipt, assertDataCutoverTeardownReceipt } from './dev012-production-data-cutover.mjs'
import { assertOwnerTerminalReceipt, assertPostLiveCleanupReceipt, executeProviderStage } from './dev012-production-data-cutover-provider.mjs'
import { dev013L4SequenceStep, dev013TerminalTransitionFact } from './dev013-l4-transition-sequence.mjs'
import { buildDev014ConsumerConformance } from './dev014-consumer-conformance.mjs'
import { assertHistoricalPrincipalOnlyRecoveryReadback, assertPrincipalOnlyRecoveryBinding, assertPrincipalOnlyRecoveryReadback, assertReconciledPrincipalAbortBinding, principalOnlyRollbackRevision } from './dev121-principal-only-release.mjs'
import { assertPrincipalOnlyMigrationFence } from './dev121-migration-fence.mjs'
import { createAiPdmEvidenceContext, runAiPdmEvidenceContext, observationDeadline, createAiPdmMigrationHistory, assertAiPdmMigrationHistory, assertAiPdmMigrationContent, assertAiPdmMigrationEquivalent, assertAiPdmInstalledMigrationEquivalent, assertAiPdmRepairMigrationMode, assertAiPdmMigrationBundleBytes, assertMigration, assertSourceLock, parseAiPdmMigrationArchive, readAiPdmObservationInputs } from './dev121-owner-release-proof.mjs'
import { usesDev127Consumer, dev127ConsumerInstallPlan, recordDev127CompatibleArtifact, requireDev127CompatibleRollback } from './dev127-role-policy-release-gate.mjs'
import { executeDev127CatalogBridge } from './dev127-catalog-release-bridge.mjs'
import { sourceStatusIsClean } from './dev122-source-authority.mjs'
import { assertDev125WindowsInstallerReceipt, verifyDev125WindowsInstallerArtifact } from './dev125-windows-installer-artifact.mjs'
import { appliedRdPermissionSmokeSuite, assertAppliedContinuationRuntimeBinding, assertAppliedMigrationContinuation, assertAppliedMigrationReadbackSource, assertAppliedMigrationSource, readAppliedMigrationReadbackEvidence, assertForwardAppliedMigrationContinuation, assertForwardAppliedMigrationGraph, forwardAppliedMigrationProofRefs, assertForwardMigrationAssociation } from './dev122-applied-migration-continuation.mjs'
import { drainServingRevision, maintenanceName, withinBudget } from './dev117-serving-drain.mjs'
import { assertDailyReleaseMode, classifyFailureFamily, classifyReleaseMode, normalizeReleaseEvidence, profileForReleaseMode, requiresPrincipalOnlyMigrationFence, requiresPrincipalOnlyRuntimeAuthority } from './dev117-release-control-policy.mjs'

export { candidateTagUriMatches } from './dev012-owner-release-runtime.mjs'

export function assertSessionSnapshotPredecessor(profile, runtimeConfig, revision) {
  if (runtimeConfig?.plainEnvironment?.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED !== '1') return
  if (revision?.reconciling === true ||
    revision?.conditions?.find(row => row.type === 'Ready')?.state !== 'CONDITION_SUCCEEDED') {
    fail('SESSION_SNAPSHOT_REQUIRES_RECEIVER_BASELINE')
  }
  const app = revision?.containers?.find(row => row.name === profile.runtime.containerName)
  const fixed = profile.environment.fixedValues
  const expected = {
    PDM_SESSION_REVOCATION_ENABLED: '1',
    ...(fixed.PDM_SESSION_REVIEWER_AUTHORITY_ENABLED === '1'
      ? { PDM_SESSION_REVIEWER_AUTHORITY_ENABLED: '1' } : {}),
    PDM_SESSION_REVOCATION_AUDIENCE: fixed.PDM_SESSION_REVOCATION_AUDIENCE,
    PDM_SESSION_REVOCATION_PLATFORM_SUBJECT: fixed.PDM_SESSION_REVOCATION_PLATFORM_SUBJECT,
    PDM_SESSION_REVOCATION_PLATFORM_EMAIL: fixed.PDM_SESSION_REVOCATION_PLATFORM_EMAIL,
  }
  const snapshotFlags = app?.env?.filter(row => row.name === 'PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED') ?? []
  // The first activation can only follow the receiver stage. A later routine
  // release can retain snapshots and its exact, already-serving predecessor.
  if (snapshotFlags.length !== 1 || snapshotFlags[0].valueSource || !['0', '1'].includes(snapshotFlags[0].value)) {
    fail('SESSION_SNAPSHOT_REQUIRES_RECEIVER_BASELINE')
  }
  if (runtimeConfig.plainEnvironment.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED === '1') {
    const sharedReviewFlags = app?.env?.filter(row => row.name === 'PDM_SHARED_WORK_REVIEW_WRITE_ENABLED') ?? []
    if (snapshotFlags[0].value !== '1' || sharedReviewFlags.length !== 1 || sharedReviewFlags[0].valueSource ||
        !['0', '1'].includes(sharedReviewFlags[0].value)) fail('SHARED_REVIEW_REQUIRES_COMPATIBLE_BASELINE')
  }
  if (Object.entries(expected).some(([name, value]) => {
    const entries = app?.env?.filter(row => row.name === name) ?? []
    return typeof value !== 'string' || entries.length !== 1 || entries[0].value !== value || entries[0].valueSource
  })) fail('SESSION_SNAPSHOT_REQUIRES_RECEIVER_BASELINE')
}

const H40 = /^[a-f0-9]{40}$/u
const H64 = /^[a-f0-9]{64}$/u
const STAGES = new Set(['prepare', 'build', 'migrate', 'candidate', 'entrypoint', 'verify', 'decision', 'activate', 'canonical', 'finalize', 'rollback'])
const CONTROL_STATES = new Set(['CANDIDATE_CREATED', 'ENTRYPOINT_CONFIGURED', 'CANDIDATE_VERIFIED', 'GO', 'ACTIVE', 'CANONICAL_VERIFIED', 'ABORT_REQUESTED', 'FINALIZED'])
const PREPARABLE_CONTINUATIONS = new Set(['DRAIN_ROLLBACK', 'PRINCIPAL_ORDINARY_ABORT', 'PROGRAM_ONLY_ABORT', 'PRINCIPAL_FENCED_ABORT_RECONCILED', 'APPLIED_MIGRATION_ABORT'])
const PRINCIPAL_RECOVERY_CONTINUATIONS = new Set(['PRINCIPAL_FENCED_ABORT_RECONCILED', 'APPLIED_MIGRATION_ABORT'])

export function requiresPrincipalOnlyForwardRepair(intent, continuation) {
  return Boolean(intent?.baselineIntentRef) && continuation?.kind !== 'APPLIED_MIGRATION_ABORT'
}

function fail(code, detail = '') {
  const error = new Error(detail ? `${code}:${detail}` : code)
  error.code = code
  throw error
}

export function readGitBlob(root, repositoryPath, revision = 'HEAD') {
  if ((!H40.test(revision) && revision !== 'HEAD') || !/^[A-Za-z0-9._/-]+$/u.test(repositoryPath ?? '') || repositoryPath.startsWith('/') || repositoryPath.includes('../')) fail('GIT_BLOB_REF_INVALID')
  const result = spawnSync('git', ['show', `${revision}:${repositoryPath}`], { cwd: root, encoding: null, maxBuffer: 32 * 1024 * 1024, windowsHide: true })
  if (result.error || result.status !== 0 || !Buffer.isBuffer(result.stdout)) fail('GIT_SOURCE_INSPECTION_FAILED', repositoryPath)
  return result.stdout
}

export function createGitSourceReader(root) {
  const readSource = (repositoryPath, sourceRevision) => readGitBlob(root, repositoryPath, sourceRevision)
  readSource.isAncestor = (ancestor, descendant) => gitIsAncestor(root, ancestor, descendant)
  return readSource
}

export async function runReleaseSmoke({ phase, transport, profile, intent, origin, candidateTag = null,
  candidateRevision, artifactDigest, deadlineAt, environment = process.env }) {
  if (!['candidate', 'canonical'].includes(phase)) fail('RELEASE_SMOKE_PHASE_INVALID')
  let smoke
  if (Object.hasOwn(intent ?? {}, 'appliedMigrationContinuation')) {
    if (profile?.application?.id !== 'ai-pdm' || typeof transport?.runHttpSuite !== 'function') fail('RD_PERMISSION_SMOKE_INVALID')
    smoke = await transport.runHttpSuite({ origin, suite: appliedRdPermissionSmokeSuite(), environment })
  } else {
    smoke = phase === 'candidate'
      ? await transport.runInternalCandidateSmoke({ profile, origin, candidateTag, candidateRevision, artifactDigest, deadlineAt, environment })
      : await transport.runAuthenticatedSmoke({ profile, origin, environment })
  }
  if (profile.environment?.fixedValues?.PDM_SESSION_REVOCATION_ENABLED !== '1') return smoke
  // Credential-free smoke reaches the enabled route without creating events,
  // entering the producer DB reader, or widening the existing smoke identity.
  const suffixes = ['', '/readback']
  if (profile.environment?.fixedValues?.PDM_SESSION_REVIEWER_AUTHORITY_ENABLED === '1') suffixes.push('/reviewer-bootstrap')
  const receiver = await transport.runHttpSuite({ origin, suite: { probes: suffixes.map(suffix => ({
    id: suffix ? `pdm-revocation-${suffix.slice(1)}-denies-unauthenticated` : 'pdm-revocation-denies-unauthenticated',
    path: `/api/internal/pdm-session-revocation/v1${suffix}`, method: 'POST',
    expectedStatus: 401, requireProvenance: false,
  })) } })
  if (receiver.status !== 'PASS') fail('SESSION_REVOCATION_RECEIVER_SMOKE_FAILED')
  return { ...smoke, receiver }
}

export function parseOwnerStageArgs(argv, expectedBucket) {
  const value = {}
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index]
    if (!['--stage', '--capsule-ref', '--capsule-sha256'].includes(key) || !argv[index + 1]) fail('INVALID_ARGUMENTS', key)
    value[key.slice(2).replace(/-([a-z])/gu, (_, letter) => letter.toUpperCase())] = argv[index + 1]
  }
  if (Object.keys(value).length !== 3 || !STAGES.has(value.stage) || !new RegExp(`^gs://${expectedBucket}/receipts/[A-Za-z0-9._/-]+\\.json$`, 'u').test(value.capsuleRef ?? '') || !H64.test(value.capsuleSha256 ?? '')) fail('INVALID_ARGUMENTS')
  return value
}

export function createGitArchive(root, sourceRevision) {
  return createGitArchiveBytes(root, sourceRevision, [])
}

function createGitArchiveBytes(root, sourceRevision, additionalFiles) {
  if (!H40.test(sourceRevision ?? '')) fail('SOURCE_REVISION_INVALID')
  const run = (args, encoding = 'utf8') => {
    const result = spawnSync('git', args, { cwd: root, encoding, maxBuffer: 256 * 1024 * 1024, windowsHide: true })
    if (result.error || result.status !== 0) fail('GIT_SOURCE_INSPECTION_FAILED', args.join(' '))
    return result.stdout
  }
  if (String(run(['rev-parse', 'HEAD'])).trim() !== sourceRevision || !sourceStatusIsClean(String(run(['status', '--porcelain=v1', '--untracked-files=all'])).trim())) fail('SOURCE_CHECKOUT_NOT_FROZEN')
  // Keep the owner archive byte-identical across Windows checkouts. Without
  // the explicit canonical recipe,
  // core.autocrlf/core.eol can rewrite text entries and fail closed later as
  // source archive drift.
  if (!Array.isArray(additionalFiles) || additionalFiles.some(file =>
    !/^[A-Za-z0-9._/-]+$/u.test(file) || file.startsWith('/') || file.includes('../'))) fail('SOURCE_ARCHIVE_ADDITIONAL_FILE_INVALID')
  const additionalArgs = additionalFiles.flatMap(file => [
    `--prefix=source/${path.posix.dirname(file)}/`, `--add-file=${file}`
  ])
  const bytes = run(['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar',
    ...additionalArgs, '--prefix=source/', sourceRevision], null)
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) fail('SOURCE_ARCHIVE_FAILED')
  return bytes
}

export function createGitArchiveWithDev125Installer(root, sourceRevision, installerRoot) {
  if (path.resolve(installerRoot ?? '') !== path.resolve(root)) fail('DEV125_INSTALLER_ROOT_INVALID')
  const installer = verifyDev125WindowsInstallerArtifact({ root: installerRoot, sourceRevision })
  return {
    bytes: createGitArchiveBytes(root, sourceRevision, installer.relativeFiles),
    windowsInstaller: {
      sourceRevision: installer.sourceRevision,
      version: installer.version,
      protocolVersion: installer.protocolVersion,
      sha256: installer.sha256,
      fileName: installer.fileName,
      size: installer.size,
    },
  }
}

export function createGitSourceIdentity(root, sourceRevision) {
  if (!H40.test(sourceRevision ?? '')) fail('SOURCE_REVISION_INVALID')
  const run = (args, encoding = 'utf8') => {
    const result = spawnSync('git', args, { cwd: root, encoding, maxBuffer: 256 * 1024 * 1024, windowsHide: true })
    if (result.error || result.status !== 0) fail('GIT_SOURCE_INSPECTION_FAILED', args.join(' '))
    return result.stdout
  }
  if (String(run(['rev-parse', 'HEAD'])).trim() !== sourceRevision || !sourceStatusIsClean(String(run(['status', '--porcelain=v1', '--untracked-files=all'])).trim())) fail('SOURCE_CHECKOUT_NOT_FROZEN')
  const bytes = run(['ls-tree', '-r', '-z', '--full-tree', sourceRevision], null)
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) fail('SOURCE_IDENTITY_FAILED')
  return bytes
}

function assertIntentBase(intent, profile, intentRef, intentSha256) {
  const exact = ['schemaVersion', 'ownerApplicationId', 'releaseId', 'sourceRevision', 'sourceSha256', 'sourceLockRef', 'authorizationPolicyRef', 'readinessReceiptRef', 'foundationReceiptRef', 'infraReceiptRef', 'runtimeConfigRef', 'migrationManifestSha256', 'previousRevision', 'deadlineAt'].sort()
  if (intent?.baselineIntentRef) { exact.push('baselineIntentRef'); exact.sort(); assertImmutableRef(intent.baselineIntentRef, profile.artifact.releaseBucket, ['receipts']) }
  if (Object.hasOwn(intent ?? {}, 'programOnlyBaseline')) fail('PROGRAM_ONLY_BASELINE_RETIRED')
  if (intent?.principalOnlyFenceRef) {
    exact.push('principalOnlyFenceRef')
    exact.sort()
    assertImmutableRef(intent.principalOnlyFenceRef, profile.artifact.releaseBucket,
      ['receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE'])
  }
  if (intent?.principalOnlyRecovery) { exact.push('principalOnlyRecovery'); exact.sort() }
  if (intent?.postAbortLedgerReadbackRef) {
    exact.push('postAbortLedgerReadbackRef'); exact.sort()
    assertImmutableRef(intent.postAbortLedgerReadbackRef, profile.artifact.releaseBucket, ['receipts/releases'])
    if (!/^gs:\/\/jenfu-platform-prod-aipdm-release\/receipts\/releases\/[A-Z0-9][A-Z0-9-]{5,63}\/[a-f0-9]{64}\/ledger-readback-result\.json$/u.test(intent.postAbortLedgerReadbackRef.uri)
      || !intent.principalOnlyFenceRef || !intent.principalOnlyRecovery || intent.programOnlyBaseline || intent.unlinkedProfileCleanupRef) fail('RELEASE_INTENT_REF_INVALID', 'postAbortLedgerReadbackRef')
  }
  if (Object.hasOwn(intent ?? {}, 'appliedMigrationContinuation')) {
    exact.push('appliedMigrationContinuation'); exact.sort()
    assertAppliedMigrationContinuation(intent.appliedMigrationContinuation, profile.artifact.releaseBucket)
    if (!intent.postAbortLedgerReadbackRef || !intent.principalOnlyFenceRef || !intent.principalOnlyRecovery ||
        intent.programOnlyBaseline || intent.unlinkedProfileCleanupRef) fail('RELEASE_INTENT_REF_INVALID', 'appliedMigrationContinuation')
  }
  if (Object.hasOwn(intent ?? {}, 'forwardAppliedMigrationContinuation')) {
    exact.push('forwardAppliedMigrationContinuation'); exact.sort()
    assertForwardAppliedMigrationContinuation(intent.forwardAppliedMigrationContinuation, profile.artifact.releaseBucket)
    if (!intent.appliedMigrationContinuation) fail('RELEASE_INTENT_REF_INVALID', 'forwardAppliedMigrationContinuation')
  }
  if (Object.hasOwn(intent ?? {}, 'unlinkedProfileCleanupRef')) {
    if (profile.application.id !== 'ai-pdm' || intent.principalOnlyRecovery || intent.principalOnlyFenceRef) fail('UNLINKED_PROFILE_CLEANUP_INTENT_INVALID')
    exact.push('unlinkedProfileCleanupRef'); exact.sort()
    assertUnlinkedProfileCleanupRef(intent.unlinkedProfileCleanupRef, profile.artifact.releaseBucket)
  }
  if (!intent || JSON.stringify(Object.keys(intent).sort()) !== JSON.stringify(exact) || intent.schemaVersion !== profile.schemas.releaseIntent || intent.ownerApplicationId !== profile.application.id || !/^[A-Z0-9][A-Z0-9-]{5,63}$/u.test(intent.releaseId ?? '') || !H40.test(intent.sourceRevision ?? '') || !H64.test(intent.sourceSha256 ?? '') || !H64.test(intent.migrationManifestSha256 ?? '') || !intent.previousRevision || intent.previousRevision === 'latest' || !Number.isFinite(Date.parse(intent.deadlineAt)) || Date.parse(intent.deadlineAt) <= Date.now()) fail('RELEASE_INTENT_INVALID')
  assertPrincipalOnlyRecoveryBinding(intent, profile.artifact.releaseBucket)
  if (intentRef.uri.split('/')[2] !== profile.artifact.releaseBucket || intentRef.sha256 !== intentSha256) fail('RELEASE_INTENT_REF_INVALID')
  for (const name of ['sourceLockRef', 'authorizationPolicyRef', 'readinessReceiptRef', 'foundationReceiptRef', 'infraReceiptRef', 'runtimeConfigRef']) {
    const ref = intent[name]
    if (!ref || ref.uri?.split('/')[2] !== profile.artifact.releaseBucket || !ref.uri?.startsWith(`gs://${profile.artifact.releaseBucket}/receipts/`) || !H64.test(ref.sha256 ?? '')) fail('RELEASE_INTENT_REF_INVALID', name)
  }
  return intent
}

function acceptedStatus(value, statuses) {
  return value && statuses.includes(value.status) && value.releaseAuthority === true && value.evidenceScope !== 'LOCAL_SYNTHETIC'
}

export async function validatePrincipalRecoveryForPrepare({ intent, profile, transport, service }) {
  const recovery = assertPrincipalOnlyRecoveryBinding(intent, profile.artifact.releaseBucket)
  if (!recovery) return null
  const [proof, revision] = await Promise.all([
    transport.readJson(recovery.receiptRef, profile.artifact.releaseBucket, ['receipts']),
    transport.getRevision(profile, recovery.revision),
  ])
  if (!requiresPrincipalOnlyRuntimeAuthority(intent)) {
    assertHistoricalPrincipalOnlyRecoveryReadback({ intent, profile, proof: proof.value, service, revision })
    return null
  }
  assertPrincipalOnlyRecoveryReadback({ intent, profile, proof: proof.value, service, revision })
  if (!requiresPrincipalOnlyMigrationFence(intent)) return recovery
  const fence = await transport.readBytes(intent.principalOnlyFenceRef.uri, {
    prefixes: ['receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE'],
    expectedSha256: intent.principalOnlyFenceRef.sha256,
  })
  let fenceProof
  try { fenceProof = JSON.parse(fence.bytes.toString('utf8')) } catch { fail('PREPARE_MIGRATION_FENCE_INVALID') }
  try {
    assertPrincipalOnlyMigrationFence({ proof: fenceProof, bytes: fence.bytes,
      expectedSha256: intent.principalOnlyFenceRef.sha256,
      expectedFenceSourceRevision: proof.value.sourceRevision,
      service, observedAt: transport.now() })
  } catch { fail('PREPARE_MIGRATION_FENCE_INVALID') }
  return recovery
}

function assertInfraEvidence(value, profile, sourceRevision, foundation) {
  if (value?.schemaVersion === 'jenfu.dev012.app-infra-reuse-receipt.v1') fail('APP_INFRA_REUSE_RECEIPT_PROVIDER_READBACK_REQUIRED')
  if (value?.schemaVersion === 'jenfu.dev012.app-infra-reuse-receipt.v2') {
    const core = { ...value }
    delete core.receiptSha256
    if (value.ownerApplicationId !== profile.application.id || value.projectId !== profile.target.projectId || value.region !== profile.target.region
      || value.sourceRevision !== sourceRevision || value.status !== 'APPLIED' || value.releaseAuthority !== true || value.evidenceScope !== 'PRODUCTION_PROVIDER_REUSE'
      || value.mutationProfile !== 'APP_INFRA_REUSE' || value.reuseBasis !== 'APPLICATION_SOURCE_ONLY_NO_INFRA_EXECUTABLE_INPUT_CHANGE'
      || value.foundationManifestSha256 !== foundation?.foundationManifestSha256
      || !H40.test(value.reusedSourceRevision ?? '') || value.reusedSourceRevision === sourceRevision
      || value.receiptSha256 !== sha256(canonicalize(core))
      || !value.reusedInfraReceiptRef?.uri?.startsWith(`gs://${profile.artifact.releaseBucket}/receipts/`)
      || !H64.test(value.reusedInfraReceiptRef.sha256 ?? '')
      || !value.migrationRunnerDigest?.startsWith(`${profile.artifact.migrationRunnerUri}@sha256:`)
      || value.providerJobReadback?.migrationRunnerDigest !== value.migrationRunnerDigest
      || value.providerJobReadback?.sourceRevision !== value.reusedSourceRevision
      || value.providerJobReadback?.status !== 'READY'
      || !value.providerJobReadback?.name?.endsWith(`/jobs/${profile.migrations.jobName}`)
      || !value.providerJobReadback?.uid || !value.providerJobReadback?.etag || !value.providerJobReadback?.generation
      || !Number.isFinite(Date.parse(value.providerJobReadback?.updateTime))
      || !value.controllerImageDigest?.includes('@sha256:')) fail('APP_INFRA_REUSE_RECEIPT_INVALID')
  } else if (value?.sourceRevision && value.sourceRevision !== sourceRevision) fail('PREREQUISITE_SOURCE_MISMATCH', 'infra')
  return value
}

export function assertControlledEnvironmentAuthority({ intent, profile, values, runtime, previousControlledEnvironment = null }) {
  const rules = profile.environment?.controlledValues ?? {}
  const controlledEnvironment = Object.fromEntries(Object.keys(rules).sort().map((name) => [name, runtime.plainEnvironment?.[name]]))
  const sequencePreviousEnvironment = previousControlledEnvironment ?? values.readiness?.previousControlledEnvironment ?? null
  const changedNames = sequencePreviousEnvironment
    ? Object.keys(rules).filter((name) => sequencePreviousEnvironment[name] !== controlledEnvironment[name])
    : Object.entries(rules).filter(([name, rule]) => controlledEnvironment[name] !== rule.defaultValue).map(([name]) => name)
  const routine = values.readiness?.schemaVersion === 'jenfu.dev012.routine-owner-readiness.v1'
  if (routine) {
    if (!intent.baselineIntentRef
      || values.authorization?.schemaVersion !== 'jenfu.dev012.routine-owner-authorization.v1'
      || values.authorization.authorizationBasis !== 'OPERATOR_INVOKED_DEPLOY_PRODUCTION'
      || values.authorization.ownerApplicationId !== profile.application.id || values.readiness.ownerApplicationId !== profile.application.id
      || values.authorization.sourceRevision !== intent.sourceRevision || values.readiness.sourceRevision !== intent.sourceRevision
      || values.authorization.releaseId !== intent.releaseId || values.readiness.releaseId !== intent.releaseId
      || canonicalize(values.authorization.baselineIntentRef) !== canonicalize(intent.baselineIntentRef)
      || canonicalize(values.readiness.baselineIntentRef) !== canonicalize(intent.baselineIntentRef)
      || values.authorization.previousRevision !== intent.previousRevision || values.readiness.previousRevision !== intent.previousRevision
      || (previousControlledEnvironment && changedNames.length !== 0)) fail('CONTROLLED_ENVIRONMENT_AUTHORITY_INVALID')
    return
  }
  if (changedNames.length === 0) return
  const transition = values.readiness?.transition
  const predecessor = transition?.predecessorReceiptRef
  let expectedSequenceStep = null
  try { expectedSequenceStep = dev013L4SequenceStep(profile.application.id, transition, sequencePreviousEnvironment, controlledEnvironment) } catch {}
  if (values.authorization?.schemaVersion !== 'jenfu.dev013.l4-owner-transition-authorization.v1' || values.authorization.authorizationBasis !== 'OPERATOR_INVOKED_DEV013_L4'
    || values.readiness?.schemaVersion !== 'jenfu.dev013.l4-owner-transition-readiness.v2' || values.readiness.devId !== 'DEV-013' || values.readiness.slice !== '013-R1'
    || values.authorization.ownerApplicationId !== profile.application.id || values.readiness.ownerApplicationId !== profile.application.id
    || values.authorization.sourceRevision !== intent.sourceRevision || values.readiness.sourceRevision !== intent.sourceRevision || values.authorization.releaseId !== intent.releaseId || values.readiness.releaseId !== intent.releaseId
    || canonicalize(values.readiness.controlledEnvironment) !== canonicalize(controlledEnvironment)
    || canonicalize(values.readiness.sequenceStep) !== canonicalize(expectedSequenceStep)
    || values.readiness.sequenceRoot?.schemaVersion !== 'jenfu.dev013.l4-sequence-root.v2'
    || !Object.hasOwn(rules, transition?.field) || transition.to !== controlledEnvironment[transition.field] || (transition.from !== null && !rules[transition.field].allowedValues.includes(transition.from)) || !rules[transition.field].allowedValues.includes(transition.to) || transition.from === transition.to
    || !['guard', 'activate', 'advance', 'rollback'].includes(transition.action)
    || (sequencePreviousEnvironment && (changedNames.length !== 1 || transition.field !== changedNames[0] || transition.from !== sequencePreviousEnvironment[transition.field]))
    || (transition.action === 'guard' && (transition.from !== null || transition.to !== rules[transition.field].defaultValue))
    || !predecessor || canonicalize(Object.keys(predecessor).sort()) !== canonicalize(['sha256', 'uri']) || typeof predecessor.uri !== 'string' || predecessor.uri.length < 8 || !H64.test(predecessor.sha256 ?? '')) fail('CONTROLLED_ENVIRONMENT_AUTHORITY_INVALID')
}

function revisionControlledEnvironment(profile, revision) {
  const app = revision?.containers?.find((row) => row.name === profile.runtime.containerName)
  const plain = Object.fromEntries((app?.env ?? []).filter((row) => typeof row.value === 'string').map((row) => [row.name, row.value]))
  return Object.fromEntries(Object.keys(profile.environment?.controlledValues ?? {}).sort().map((name) => [name, plain[name] ?? null]))
}

export function assertPreparePrerequisites({ intent, profile, values }) {
  const revision = values.sourceLock.sourceRevision ?? values.sourceLock.headRevision ?? values.sourceLock.head
  const clean = values.sourceLock.clean ?? values.sourceLock.workingTree?.isClean
  if (!acceptedStatus(values.sourceLock, ['PASS', 'SOURCE_FROZEN']) || revision !== intent.sourceRevision || clean !== true) fail('SOURCE_LOCK_NOT_RELEASE_AUTHORITY')
  for (const name of ['authorization', 'readiness']) {
    const value = values[name]
    if (!acceptedStatus(value, ['PASS', 'READY']) || value.environment !== 'production' || value.remainingHumanAction !== 0 || !Number.isFinite(Date.parse(value.expiresAt)) || Date.parse(value.expiresAt) <= Date.now()) fail('PREPARE_PREREQUISITE_INVALID', name)
  }
  for (const name of ['foundation', 'infra', 'runtimeConfig']) if (!acceptedStatus(values[name], ['PASS', 'APPLIED', 'VERIFIED'])) fail('PREPARE_PREREQUISITE_INVALID', name)
  const project = (value) => value.projectId ?? value.targetProjectId
  if ([values.readiness, values.foundation, values.infra, values.runtimeConfig].some((value) => project(value) !== profile.target.projectId)) fail('PREPARE_TARGET_MISMATCH')
  assertInfraEvidence(values.infra, profile, intent.sourceRevision, values.foundation)
  const runtime = values.runtimeConfig.runtimeConfig ?? values.runtimeConfig
  assertRuntimeConfig(profile, runtime)
  assertControlledEnvironmentAuthority({ intent, profile, values, runtime })
  const migrationRunnerDigest = values.infra.migrationRunnerDigest ?? values.infra.artifacts?.migrationRunnerDigest
  const migrationRunnerSourceRevision = values.infra.schemaVersion === 'jenfu.dev012.app-infra-reuse-receipt.v2'
    ? values.infra.reusedSourceRevision : (values.infra.sourceRevision ?? intent.sourceRevision)
  if (!migrationRunnerDigest?.startsWith(`${profile.artifact.migrationRunnerUri}@sha256:`)) fail('MIGRATION_RUNNER_PROVENANCE_MISSING')
  if (!H40.test(migrationRunnerSourceRevision ?? '')) fail('MIGRATION_RUNNER_PROVENANCE_MISSING')
  let productionData = null
  if (profile.productionData?.required === true) {
    productionData = {
      productionDataRef: assertImmutableRef(values.readiness.productionDataRef, profile.artifact.releaseBucket, [profile.productionData.dataObjectPrefix]),
      firstPrincipalBootstrapRef: assertImmutableRef(values.readiness.firstPrincipalBootstrapRef, profile.artifact.releaseBucket, [profile.productionData.bootstrapObjectPrefix]),
    }
  }
  return { runtimeConfig: runtime, migrationRunnerDigest, migrationRunnerSourceRevision, productionData }
}

function assertPreparedReleaseEvidence(prepare, profile, intent, releaseMode) {
  const value = prepare?.value?.facts?.releaseEvidence
  if (!value || value.schemaVersion !== 'jenfu.dev117.release-evidence.v1' || value.mode !== releaseMode
    || value.source?.applicationRevision !== intent.sourceRevision || value.source.applicationSha256 !== intent.sourceSha256
    || value.source.migrationManifestSha256 !== intent.migrationManifestSha256 || value.deadlineAt !== intent.deadlineAt
    || !value.runtimeConfig || !value.readiness) fail('RELEASE_EVIDENCE_MODEL_INVALID')
  assertRuntimeConfig(profile, value.runtimeConfig)
  return value
}

function assertStage(value, profile, intent, stage) {
  return assertStageReceipt(value, { ownerApplicationId: profile.application.id, releaseId: intent.releaseId, sourceRevision: intent.sourceRevision, stage })
}

async function readNamedJson(transport, uri, profile, expectedSha256 = null, prefixes = ['receipts']) {
  const readback = await transport.readBytes(uri, { prefixes, expectedSha256 })
  let value
  try { value = JSON.parse(readback.bytes.toString('utf8')) } catch { fail('GCS_JSON_INVALID') }
  if (readback.ref.uri.split('/')[2] !== profile.artifact.releaseBucket) fail('OWNER_BUCKET_MISMATCH')
  return { ...readback, value }
}

async function optionalNamedJson(transport, uri, profile, prefixes = ['receipts']) {
  try { return await readNamedJson(transport, uri, profile, null, prefixes) } catch (error) { if (error?.code === 'MISSING') return null; throw error }
}

// Only the fixed owner candidate and its recovery use the announcement job.
export async function publishServiceNotice({transport, profile, intent, deployment, cancel = false, wait = waitForNotice}) {
  if (profile.migrations?.entries?.[60]?.path !== 'db/postgres/121_dev025_service_notice.sql' ||
      deployment.value.programOnlyBaseline) return
  const base = {schemaVersion:NOTICE_OPERATION, releaseId:intent.releaseId, owner:deployment.value.releaseIntentSha256,
    sourceRevision:intent.sourceRevision}
  async function phase(name, revision, readOnly = false) {
    const operation = {...base,phase:name,revision}
    const paths = noticePaths(operation)
    let result = await optionalNamedJson(transport,paths.output,profile)
    if (!result && readOnly) return null
    if (!result) {
      const input = await transport.putJson(paths.input, operation, {bucket:paths.bucket,prefix:'source',ifGenerationMatch:'0'})
      const migrationBundleRef = {uri:input.ref.uri,sha256:input.ref.sha256}
      await transport.runMigrationJob({profile,deployment:{...deployment.value,migrationBundleRef},
        outputUri:paths.output,deadlineAt:intent.deadlineAt})
      result = await readNamedJson(transport,paths.output,profile)
    }
    const {state,...actual} = result.value
    if (canonicalize(operation) !== canonicalize(actual) || state?.revision !== revision+1 ||
        state.cancelled !== (name === 'cancel') || !Number.isFinite(Date.parse(state.startsAt))) fail('SERVICE_NOTICE_RECEIPT_INVALID')
    return state
  }
  let state = await phase('schedule',0,cancel)
  if (!state) return
  const remaining = () => Date.parse(state.startsAt)-Date.now()
  if (cancel) {
    state = await phase('extend',1,true) ?? state
    if (remaining()>0) await phase('cancel',state.revision)
    return
  }
  if (await phase('cancel',1,true) || await phase('cancel',2,true)) fail('SERVICE_NOTICE_CANCELLED')
  if (remaining()<60000) state = await phase('extend',1)
  if (remaining()<60000 || remaining()>120000) fail('SERVICE_NOTICE_WINDOW_INVALID')
  await wait(remaining())
}

async function readStage(transport, paths, profile, intent, stage) {
  const result = await readNamedJson(transport, paths[stage], profile)
  assertStage(result.value, profile, intent, stage)
  return result
}

async function writeStage(transport, paths, profile, intent, stage, previousReceiptRef, facts) {
  const value = stageReceipt({ profile, intent, stage, previousReceiptRef, facts, observedAt: transport.now() })
  const result = await transport.putJson(paths[stage], value, { bucket: profile.artifact.releaseBucket, prefix: 'receipts' })
  return { ...result, value }
}

function assertMigrationAdmission(value, profile, intent) {
  assertStage(value, profile, intent, 'migrate')
  const facts = value.facts
  if (!facts?.migrationReceiptRef || facts.manifestSha256 !== intent.migrationManifestSha256
    || facts.sourceRevision !== intent.sourceRevision
    || !['FORWARD_APPLIED', 'HISTORICAL_EVIDENCE_REUSED', PROGRAM_ONLY_DISPOSITION].includes(facts.disposition)) {
    fail('MIGRATION_ADMISSION_INVALID')
  }
  assertImmutableRef(facts.migrationReceiptRef, profile.artifact.releaseBucket, ['receipts'])
  if (Boolean(intent.forwardAppliedMigrationContinuation) !== (facts.schemaStageOnly === true)
    || (!intent.forwardAppliedMigrationContinuation && Object.hasOwn(facts, 'schemaStageOnly'))) fail('MIGRATION_ADMISSION_INVALID')
  return value
}

async function optionalMigrationAdmission(transport, paths, profile, intent) {
  const result = await optionalNamedJson(transport, paths.migrationAdmission, profile)
  if (!result) return null
  assertMigrationAdmission(result.value, profile, intent)
  return result
}

async function writeMigrationAdmission({ transport, paths, profile, intent, deploymentRef, migrationReceiptRef, disposition }) {
  const existing = await optionalMigrationAdmission(transport, paths, profile, intent)
  if (existing) {
    if (canonicalize(existing.value.previousReceiptRef) !== canonicalize(deploymentRef)
      || canonicalize(existing.value.facts.migrationReceiptRef) !== canonicalize(migrationReceiptRef)
      || existing.value.facts.disposition !== disposition) fail('MIGRATION_ADMISSION_INVALID')
    return existing
  }
  const value = stageReceipt({ profile, intent, stage: 'migrate', previousReceiptRef: deploymentRef,
    facts: { migrationReceiptRef, disposition, sourceRevision: intent.sourceRevision, manifestSha256: intent.migrationManifestSha256,
      ...(intent.forwardAppliedMigrationContinuation ? { schemaStageOnly: true } : {}) }, observedAt: transport.now() })
  const result = await transport.putJson(paths.migrationAdmission, value, { bucket: profile.artifact.releaseBucket, prefix: 'receipts', ifGenerationMatch: '0' })
  return { ...result, value }
}

function currentFailureSignal(code) {
  const normalizedCode = /^[A-Z][A-Z0-9_]{2,127}$/u.test(String(code ?? '')) ? String(code) : 'WORKFLOW_JOB_FAILURE'
  return { code: normalizedCode, family: classifyFailureFamily(normalizedCode) }
}

function dataCutoverCleanupTransport(transport, profile) {
  const missing = (error) => {
    if (error?.code !== 'MISSING') throw error
    const translated = new Error('MIGRATION_GCS_METADATA_FAILED:404')
    translated.code = 'MIGRATION_GCS_METADATA_FAILED'
    throw translated
  }
  return {
    now: transport.now,
    readJsonByUri: async (uri, _config, prefix) => {
      try { return await readNamedJson(transport, uri, profile, null, [prefix]) } catch (error) { return missing(error) }
    },
    readJson: (reference, _config, prefix) => readNamedJson(transport, reference.uri, profile, reference.sha256, [prefix]),
    readRawObject: async (uri, _config, prefix) => {
      try {
        const result = await transport.readBytes(uri, { prefixes: [prefix] })
        return { bytes: result.bytes, generation: String(result.metadata.generation) }
      } catch (error) { return missing(error) }
    },
    deleteGcsObject: ({ uri, expectedBucket, expectedPrefix, expectedGeneration }) => transport.deleteBytes(uri, { bucket: expectedBucket, prefix: expectedPrefix, expectedGeneration }),
    publishJson: async (uri, _config, prefix, value) => {
      const result = await transport.putJson(uri, value, { bucket: profile.artifact.releaseBucket, prefix })
      return { ...result, value }
    },
  }
}

function dataCutoverGateEnabled(profile) {
  return profile.dataCutover?.gateMode === 'CUTOVER_OR_LIVE_AUTHORITY'
}

export function assertRepairDataCutoverBasis({ profile, repair, dataCutover }) {
  if (!repair || !dataCutoverGateEnabled(profile)) return true
  if (dataCutover?.status !== 'NEUTRAL_AUTHORITY_LIVE') fail('REPAIR_DATA_CUTOVER_BASIS_INVALID')
  return true
}

export async function readDataCutoverEvidence({ transport, profile, intent, readiness, dataCutoverConfig }) {
  if (!dataCutoverGateEnabled(profile)) return null
  if (!dataCutoverConfig) fail('DATA_CUTOVER_CONFIG_REQUIRED')
  const handoffInput = readiness?.dataCutoverHandoffRef ?? null
  const completionInput = readiness?.dataCutoverCompletionRef ?? null
  if (Boolean(handoffInput) === Boolean(completionInput)) fail('DATA_CUTOVER_AUTHORITY_REF_INVALID')
  if (completionInput) {
    const completionRef = assertImmutableRef(completionInput, profile.artifact.releaseBucket, ['receipts'])
    const completionResult = await readNamedJson(transport, completionRef.uri, profile, completionRef.sha256, ['receipts'])
    const completion = assertPostLiveCleanupReceipt(completionResult.value, dataCutoverConfig)
    const completedIntent = { releaseId: completion.releaseId, sourceRevision: completion.sourceRevision }
    const [completedHandoff, terminalResult] = await Promise.all([
      readDataCutoverEvidence({ transport, profile: { ...profile, dataCutover: { ...profile.dataCutover, gateMode: 'CUTOVER_OR_LIVE_AUTHORITY' } }, intent: completedIntent, readiness: { dataCutoverHandoffRef: completion.handoffReceiptRef }, dataCutoverConfig }),
      readNamedJson(transport, completion.terminalReceiptRef.uri, profile, completion.terminalReceiptRef.sha256, ['receipts']),
    ])
    const terminal = assertOwnerTerminalReceipt(terminalResult.value, completedIntent)
    if (completion.handoffReceiptSha256 !== completedHandoff.handoffSha256 || completion.terminalReceiptSha256 !== terminal.receiptSha256) fail('DATA_CUTOVER_COMPLETION_JOIN_INVALID')
    return { completionReceiptRef: completionResult.ref, handoffReceiptRef: completedHandoff.handoffReceiptRef, sourceCatalogSha256: completedHandoff.sourceCatalogSha256, targetReconciliationSha256: completedHandoff.targetReconciliationSha256, tableCount: completedHandoff.tableCount, expectedRowCount: completedHandoff.expectedRowCount, taskResourcesRemoved: true, rawBundleDeleted: true, legacyAccessFenced: true, status: 'NEUTRAL_AUTHORITY_LIVE' }
  }
  const handoffRef = assertImmutableRef(handoffInput, profile.artifact.releaseBucket, ['receipts'])
  const handoffResult = await readNamedJson(transport, handoffRef.uri, profile, handoffRef.sha256, ['receipts'])
  const handoff = assertDataCutoverHandoff(handoffResult.value, dataCutoverConfig, { releaseId: intent.releaseId, sourceRevision: intent.sourceRevision })
  const [exportResult, importResult, fenceResult, teardownResult] = await Promise.all([
    readNamedJson(transport, handoff.exportReceiptRef.uri, profile, handoff.exportReceiptRef.sha256, ['source/migration-bundles']),
    readNamedJson(transport, handoff.importReceiptRef.uri, profile, handoff.importReceiptRef.sha256, ['receipts']),
    readNamedJson(transport, handoff.fenceReceiptRef.uri, profile, handoff.fenceReceiptRef.sha256, ['receipts']),
    readNamedJson(transport, handoff.teardownReceiptRef.uri, profile, handoff.teardownReceiptRef.sha256, ['receipts']),
  ])
  const exported = assertDataCutoverExportReceipt(exportResult.value, dataCutoverConfig, { releaseId: intent.releaseId, sourceRevision: intent.sourceRevision })
  const imported = assertDataCutoverImportReceipt(importResult.value, dataCutoverConfig, { releaseId: intent.releaseId, sourceRevision: intent.sourceRevision })
  assertDataCutoverFenceReceipt(fenceResult.value, dataCutoverConfig, { releaseId: intent.releaseId, sourceRevision: intent.sourceRevision })
  const teardown = assertDataCutoverTeardownReceipt(teardownResult.value, dataCutoverConfig, { releaseId: intent.releaseId, sourceRevision: intent.sourceRevision })
  if (handoff.sourceCatalogSha256 !== exported.sourceCatalogSha256 || handoff.bundleSha256 !== exported.bundleSha256 || exported.bundleSha256 !== imported.bundleSha256 || handoff.sourceCatalogSha256 !== imported.sourceCatalogSha256 || handoff.migrationPlanSha256 !== imported.migrationPlanSha256 || handoff.targetReconciliationSha256 !== sha256(canonicalize(imported.tableReceipts)) || handoff.tableCount !== imported.tableCount || handoff.expectedRowCount !== imported.expectedRowCount || exported.sourceRowCount !== imported.expectedRowCount || handoff.teardownReceiptSha256 !== teardown.receiptSha256) fail('DATA_CUTOVER_HANDOFF_JOIN_INVALID')
  return { handoffReceiptRef: handoffResult.ref, handoffSha256: handoff.handoffSha256, exportReceiptRef: exportResult.ref, importReceiptRef: importResult.ref, fenceReceiptRef: fenceResult.ref, teardownReceiptRef: teardownResult.ref, sourceCatalogSha256: handoff.sourceCatalogSha256, targetReconciliationSha256: handoff.targetReconciliationSha256, tableCount: handoff.tableCount, expectedRowCount: handoff.expectedRowCount, taskResourcesRemoved: true, legacyAccessFenced: true, status: handoff.status }
}

function assertDeployment(value, profile, intent, intentRef, intentSha256) {
  if (value?.schemaVersion !== profile.schemas.deploymentCapsule || value.ownerApplicationId !== profile.application.id || value.releaseIntentRef?.uri !== intentRef.uri || value.releaseIntentRef?.sha256 !== intentRef.sha256 || value.releaseIntentSha256 !== intentSha256 || value.sourceRevision !== intent.sourceRevision || value.deadlineAt !== intent.deadlineAt) fail('DEPLOYMENT_CAPSULE_JOIN_INVALID')
  if (!value.artifactDigest?.startsWith(`${profile.artifact.uri}@sha256:`) || !value.migrationRunnerDigest?.startsWith(`${profile.artifact.migrationRunnerUri}@sha256:`)
    || !H40.test(value.migrationRunnerSourceRevision ?? '')) fail('DEPLOYMENT_ARTIFACT_INVALID')
  if (!H64.test(value.sourceObject?.sha256 ?? '') || !/^[1-9][0-9]*$/u.test(String(value.sourceObject?.generation ?? '')) || typeof value.sourceObject?.crc32c !== 'string') fail('DEPLOYMENT_SOURCE_INVALID')
  for (const name of ['migrationBundleRef', 'buildReceiptRef', 'provenanceReceiptRef', 'sbomReceiptRef', 'scanReceiptRef']) if (!value[name]?.uri || !H64.test(value[name]?.sha256 ?? '')) fail('DEPLOYMENT_EVIDENCE_REF_INVALID', name)
  if (intent.programOnlyBaseline) assertProgramOnlyPolicy(intent.programOnlyBaseline, { profile, intent, deployment: value })
  else if (value.programOnlyBaseline || value.sourceMigrationBundleRef) fail('DEPLOYMENT_CAPSULE_JOIN_INVALID')
  if (Object.hasOwn(value, 'openswxWorker')) fail('RETIRED_WORKER_BINDING_REJECTED')
  if (Object.hasOwn(value, 'windowsInstaller')) assertDev125WindowsInstallerReceipt(value.windowsInstaller, intent.sourceRevision)
  if (profile.productionData?.required === true) {
    assertImmutableRef(value.productionDataRef, profile.artifact.releaseBucket, [profile.productionData.dataObjectPrefix])
    assertImmutableRef(value.firstPrincipalBootstrapRef, profile.artifact.releaseBucket, [profile.productionData.bootstrapObjectPrefix])
  }
  if (dataCutoverGateEnabled(profile)) {
    const refs = [value.dataCutoverHandoffRef, value.dataCutoverCompletionRef].filter(Boolean)
    if (refs.length !== 1) fail('DATA_CUTOVER_DEPLOYMENT_AUTHORITY_INVALID')
    assertImmutableRef(refs[0], profile.artifact.releaseBucket, ['receipts'])
  }
  return value
}

async function readDeployment(transport, paths, profile, intent, intentRef, intentSha256) {
  const result = await readNamedJson(transport, paths.deployment, profile)
  assertDeployment(result.value, profile, intent, intentRef, intentSha256)
  return result
}

async function readIntentAndPaths({ transport, profile, capsuleRef, capsuleSha256, validateIntent, environment, stage, migrationOnlyWorkflowPath }) {
  const intentRef = { uri: capsuleRef, sha256: capsuleSha256 }
  const result = await transport.readJson(intentRef, profile.artifact.releaseBucket, ['receipts'])
  const workflowAuthority = ownerWorkflowAuthority(profile, result.value, environment, { stage, migrationOnlyWorkflowPath })
  const releaseMode = classifyReleaseMode({ intent: result.value, executionMode: workflowAuthority.executionMode, cutover: environment.PDM_RELEASE_MODE === 'one_time_cutover' })
  const fullOwnerAppliedContinuation = environment.PDM_ENFORCE_DAILY_MODE_BOUNDARY === 'true'
    && workflowAuthority.executionMode === 'full_release'
    && workflowAuthority.workerPurpose === 'full'
    && environment.GITHUB_WORKFLOW_REF === workflowAuthority.expectedWorkflowRef
    && workflowAuthority.appliedContinuationRelease === false
    && Object.hasOwn(result.value ?? {}, 'appliedMigrationContinuation')
    && !result.value?.programOnlyBaseline
    && !result.value?.unlinkedProfileCleanupRef
    && environment.PDM_RELEASE_MODE !== 'one_time_cutover'
  if (environment.PDM_ENFORCE_DAILY_MODE_BOUNDARY === 'true') {
    const requiredWorkflowRef = `${profile.application.repository}/${profile.workflow.path}@refs/heads/${profile.application.branch}`
    assertDailyReleaseMode({ mode: fullOwnerAppliedContinuation ? 'full_release' : releaseMode, workflowRef: environment.GITHUB_WORKFLOW_REF, requiredWorkflowRef })
  }
  if (validateIntent) validateIntent(result.value, profile)
  const intent = assertIntentBase(result.value, profile, intentRef, capsuleSha256)
  const paths = releasePaths(profile, intent, capsuleSha256)
  if (fullOwnerAppliedContinuation && stage === 'prepare') {
    const [prepared, admission] = await Promise.all([
      optionalNamedJson(transport, paths.prepare, profile),
      optionalMigrationAdmission(transport, paths, profile, intent),
    ])
    if (!prepared || !admission) fail('APPLIED_CONTINUATION_PRIOR_MIGRATION_REQUIRED')
    assertStage(prepared.value, profile, intent, 'prepare')
    assertPreparedReleaseEvidence(prepared, profile, intent, releaseMode)
  }
  return { intent, intentRef, intentReadback: result, paths, releaseMode, workflowAuthority, fullOwnerAppliedContinuation }
}

export function assertStaleControlSafeToSupersede({ current, profile, intent, ownerRun, service, activeRevision, now, candidate = null, nextState = null }) {
  const expected = ['schemaVersion', 'inputFingerprint', 'ownerApplicationId', 'service', 'controlBucket', 'releaseId', 'sourceRevision', 'sourceLockSha256', 'candidateRevision', 'previousRevision', 'ownerRunRef', 'leaseExpiresAt', 'deadlineAt', 'state', 'result', 'controlSha256'].sort()
  if (!current || JSON.stringify(Object.keys(current).sort()) !== JSON.stringify(expected)) fail('CONTROL_HEAD_INVALID')
  const { controlSha256, ...core } = current
  const runPrefix = `https://api.github.com/repos/${profile.application.repository}/actions/runs/`
  const runId = current.ownerRunRef?.startsWith(runPrefix) ? current.ownerRunRef.slice(runPrefix.length) : ''
  if (controlSha256 !== sha256(canonicalize(core)) || current.schemaVersion !== 'jenfu.dev012.owner-control-head.v1'
    || current.ownerApplicationId !== profile.application.id || current.service !== profile.target.serviceName
    || current.controlBucket !== profile.artifact.releaseBucket || !H64.test(current.inputFingerprint ?? '')
    || !H40.test(current.sourceRevision ?? '') || !H64.test(current.sourceLockSha256 ?? '')
    || !CONTROL_STATES.has(current.state) || !/^[1-9][0-9]*$/u.test(runId)
    || !Number.isFinite(Date.parse(current.leaseExpiresAt)) || !Number.isFinite(Date.parse(now))) fail('CONTROL_HEAD_INVALID')
  if (Date.parse(current.leaseExpiresAt) >= Date.parse(now)
    || ownerRun?.id !== runId || ownerRun.status !== 'completed' || !ownerRun.conclusion
    || ownerRun.event !== 'workflow_dispatch' || ownerRun.headSha !== current.sourceRevision
    || current.previousRevision !== principalOnlyRollbackRevision(intent) || activeRevision !== intent.previousRevision) fail('CONTROL_HEAD_TAKEOVER_UNSAFE')
  const configuredTags = (service?.traffic ?? []).filter((row) => row?.tag)
  const observedTags = (service?.trafficStatuses ?? []).filter((row) => row?.tag)
  if (nextState === 'CANDIDATE_CREATED') {
    const matches = (row) => row.tag === candidate?.tag && row.revision === candidate?.candidateRevision && Number(row.percent ?? 0) === 0
    if (!candidate?.tag || !candidate?.candidateRevision || configuredTags.length !== 1 || observedTags.length !== 1
      || !configuredTags.every(matches) || !observedTags.every(matches)) fail('CONTROL_HEAD_TAKEOVER_UNSAFE')
  } else if (configuredTags.length !== 0 || observedTags.length !== 0) fail('CONTROL_HEAD_TAKEOVER_UNSAFE')
  return true
}

async function writeControl({ transport, paths, profile, intent, fingerprint, candidate, state, result = null, environment }) {
  const current = await optionalNamedJson(transport, paths.control, profile, ['control'])
  if (current && current.value.inputFingerprint !== fingerprint && current.value.state !== 'FINALIZED') {
    const [ownerRun, service] = await Promise.all([
      transport.readOwnerRun(profile, current.value.ownerRunRef),
      transport.getService(profile),
    ])
    transport.assertServiceSettled(service, 'CONTROL_HEAD_TAKEOVER_UNSAFE')
    assertStaleControlSafeToSupersede({ current: current.value, profile, intent, ownerRun, service, activeRevision: transport.effectiveRevision(service), now: transport.now(), candidate, nextState: state })
  }
  if (current?.value.inputFingerprint === fingerprint) {
    const transitions = {
      CANDIDATE_CREATED: ['ENTRYPOINT_CONFIGURED', 'FINALIZED'],
      ENTRYPOINT_CONFIGURED: ['CANDIDATE_VERIFIED', 'FINALIZED'],
      CANDIDATE_VERIFIED: ['GO', 'FINALIZED'],
      GO: ['ACTIVE', 'FINALIZED'],
      ACTIVE: ['CANONICAL_VERIFIED', 'FINALIZED'],
      CANONICAL_VERIFIED: ['FINALIZED'],
      ABORT_REQUESTED: ['FINALIZED'],
      FINALIZED: [],
    }
    if (current.value.state === state && current.value.result === result) return current
    if (!(transitions[current.value.state] ?? []).includes(state)) fail('CONTROL_HEAD_TRANSITION_DENIED', `${current.value.state}->${state}`)
  }
  const expires = new Date(Math.min(Date.parse(intent.deadlineAt), Date.now() + 120_000)).toISOString()
  const core = {
    schemaVersion: 'jenfu.dev012.owner-control-head.v1', inputFingerprint: fingerprint, ownerApplicationId: profile.application.id,
    service: profile.target.serviceName, controlBucket: profile.artifact.releaseBucket, releaseId: intent.releaseId,
    sourceRevision: intent.sourceRevision, sourceLockSha256: intent.sourceLockRef.sha256, candidateRevision: candidate?.candidateRevision ?? null,
    previousRevision: profile.application.id === 'ai-pdm' && profile.runtime?.poolMax === 6 && !requiresPrincipalOnlyRuntimeAuthority(intent) && state !== 'FINALIZED' ? maintenanceName(fingerprint) : principalOnlyRollbackRevision(intent), ownerRunRef: `https://api.github.com/repos/${profile.application.repository}/actions/runs/${environment.GITHUB_RUN_ID}`,
    leaseExpiresAt: expires, deadlineAt: intent.deadlineAt, state, result,
  }
  const value = { ...core, controlSha256: sha256(canonicalize(core)) }
  return transport.putJson(paths.control, value, { bucket: profile.artifact.releaseBucket, prefix: 'control', ifGenerationMatch: current ? String(current.metadata.generation) : '0' })
}

function assertCandidateControlBaseline(value, profile, intent) {
  const { controlSha256, ...core } = value ?? {}
  if (!H64.test(controlSha256 ?? '') || controlSha256 !== sha256(canonicalize(core))
    || core.schemaVersion !== 'jenfu.dev012.owner-control-head.v1' || core.state !== 'FINALIZED' || core.result !== 'RELEASED'
    || core.ownerApplicationId !== profile.application.id || core.service !== profile.target.serviceName
    || core.candidateRevision !== intent.previousRevision
    || (intent.baselineIntentRef && intent.baselineIntentRef.uri !== `gs://${profile.artifact.releaseBucket}/receipts/releases/${core.releaseId}/release-intent.json`)) fail('CANDIDATE_ONLY_CONTROL_BASELINE_INVALID')
  return value
}

async function restoreCandidateControl({ transport, paths, profile, intent, fingerprint, candidate = null }) {
  const prepare = await readStage(transport, paths, profile, intent, 'prepare')
  const baseline = assertCandidateControlBaseline(prepare.value.facts.candidateOnlyControlBaseline, profile, intent)
  const service = await transport.getService(profile)
  transport.assertServiceSettled(service, 'CANDIDATE_ONLY_TRAFFIC_DRIFT')
  if (transport.effectiveRevision(service) !== intent.previousRevision) fail('CANDIDATE_ONLY_TRAFFIC_DRIFT')
  if (candidate) {
    const tag = service.trafficStatuses?.find(row => row.tag === candidate.tag)
    if (tag?.revision !== candidate.candidateRevision || Number(tag.percent ?? 0) !== 0
      || !candidateTagUriMatches(service, candidate, tag.uri)) fail('CANDIDATE_TAG_READBACK_MISMATCH')
  }
  const current = await readNamedJson(transport, paths.control, profile, null, ['control'])
  if (canonicalize(current.value) === canonicalize(baseline)) return
  const { controlSha256, ...core } = current.value
  if (controlSha256 !== sha256(canonicalize(core)) || core.inputFingerprint !== fingerprint
    || core.releaseId !== intent.releaseId || core.sourceRevision !== intent.sourceRevision
    || !['CANDIDATE_CREATED', 'ENTRYPOINT_CONFIGURED', 'CANDIDATE_VERIFIED', 'GO'].includes(core.state)) fail('CANDIDATE_ONLY_CONTROL_DRIFT')
  try {
    await transport.putJson(paths.control, baseline, { bucket: profile.artifact.releaseBucket, prefix: 'control', ifGenerationMatch: String(current.metadata.generation) })
  } catch (error) {
    // Read back a lost acknowledgement; never replay an uncertain CAS.
    const observed = await readNamedJson(transport, paths.control, profile, null, ['control'])
    if (canonicalize(observed.value) !== canonicalize(baseline)) throw error
  }
  const restored = await readNamedJson(transport, paths.control, profile, null, ['control'])
  if (canonicalize(restored.value) !== canonicalize(baseline)) fail('CANDIDATE_ONLY_CONTROL_DRIFT')
}

function publicBuildReceipt(build) {
  return { name: build.name, id: build.id, projectId: build.projectId, status: build.status, serviceAccount: build.serviceAccount, createTime: build.createTime, startTime: build.startTime, finishTime: build.finishTime, sourceProvenance: build.sourceProvenance, results: build.results, options: build.options }
}
function currentExecutionDeadline(intent) {
  if (!Number.isFinite(Date.parse(intent.deadlineAt)) || Date.now() >= Date.parse(intent.deadlineAt)) fail('OWNER_DEADLINE')
}
function gitIsAncestor(root, ancestor, descendant) {
  const result = spawnSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], { cwd: root, encoding: 'utf8', windowsHide: true })
  return !result.error && result.status === 0
}
function assertAppliedMigrationHistoricalIntent(value, { binding, intentRef, releaseId, profile }) {
  if (!value || value.schemaVersion !== profile.schemas.releaseIntent || value.ownerApplicationId !== 'ai-pdm' ||
      value.releaseId !== releaseId || value.sourceRevision !== binding.sourceRevision || !H64.test(value.sourceSha256 ?? '') ||
      !H64.test(value.migrationManifestSha256 ?? '') || !Number.isFinite(Date.parse(value.deadlineAt)) ||
      canonicalize(value.sourceLockRef) === undefined) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
  assertImmutableRef(value.sourceLockRef, profile.artifact.releaseBucket, ['receipts'])
  if (intentRef.uri !== `gs://${profile.artifact.releaseBucket}/receipts/releases/${releaseId}/release-intent.json`) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
  return value
}

function assertAppliedMigrationDeployment(value, { historicalIntent, intentRef, bundleRef, profile }) {
  if (!value || value.schemaVersion !== profile.schemas.deploymentCapsule || value.ownerApplicationId !== 'ai-pdm' ||
      value.sourceRevision !== historicalIntent.sourceRevision || value.deadlineAt !== historicalIntent.deadlineAt ||
      canonicalize(value.releaseIntentRef) !== canonicalize(intentRef) || value.releaseIntentSha256 !== intentRef.sha256 ||
      canonicalize(value.migrationBundleRef) !== canonicalize(bundleRef) ||
      !value.migrationRunnerDigest?.startsWith(`${profile.artifact.migrationRunnerUri}@sha256:`) ||
      !H64.test(value.migrationRunnerDigest.slice(`${profile.artifact.migrationRunnerUri}@sha256:`.length)) ||
      !H40.test(value.migrationRunnerSourceRevision ?? '')) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
  return value
}

export async function readAppliedMigrationEvidence({ binding, currentIntent, profile, transport, readSource }) {
  return runAiPdmEvidenceContext(createAiPdmEvidenceContext(), async () => {
  if (typeof readSource !== 'function') fail('APPLIED_MIGRATION_CONTINUATION_SOURCE_READER_REQUIRED')
  const bucket = profile.artifact.releaseBucket
  const match = new RegExp(`^gs://${bucket}/receipts/releases/([A-Z0-9][A-Z0-9-]{5,63})/([a-f0-9]{64})/prepare\\.json$`, 'u').exec(binding.prepareRef.uri)
  if (!match) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
  const [, releaseId, intentSha256] = match
  const root = `gs://${bucket}/receipts/releases/${releaseId}/${intentSha256}`
  const intentRef = { uri: `gs://${bucket}/receipts/releases/${releaseId}/release-intent.json`, sha256: intentSha256 }
  const intentRow = await readNamedJson(transport, intentRef.uri, profile, intentRef.sha256)
  const historicalIntent = assertAppliedMigrationHistoricalIntent(intentRow.value, { binding, intentRef, releaseId, profile })

  const [prepare, migrate, sourceLock, deployment] = await Promise.all([
    readNamedJson(transport, binding.prepareRef.uri, profile, binding.prepareRef.sha256),
    readNamedJson(transport, binding.migrateRef.uri, profile, binding.migrateRef.sha256),
    readNamedJson(transport, historicalIntent.sourceLockRef.uri, profile, historicalIntent.sourceLockRef.sha256),
    readNamedJson(transport, `${root}/deployment-capsule.json`, profile),
  ])
  assertStage(prepare.value, profile, historicalIntent, 'prepare')
  if (prepare.value.previousReceiptRef !== null || canonicalize(prepare.value.facts?.prerequisiteRefs?.sourceLock) !== canonicalize(historicalIntent.sourceLockRef)) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
  assertSourceLock(sourceLock.value, 'ai-pdm', profile.application, binding.sourceRevision, releaseId)
  if (sourceLock.value.sourceSha256 !== historicalIntent.sourceSha256 || sourceLock.value.migrationManifestSha256 !== historicalIntent.migrationManifestSha256) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
  if (migrate.value.principalOnlyFence && !historicalIntent.principalOnlyFenceRef) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
  const historicalFenceRef = requiresPrincipalOnlyMigrationFence(historicalIntent) || migrate.value.principalOnlyFence
    ? historicalIntent.principalOnlyFenceRef : null
  assertMigration(migrate.value, 'ai-pdm', profile.migrations, binding.sourceRevision, historicalIntent.migrationManifestSha256,
    historicalIntent.unlinkedProfileCleanupRef, historicalFenceRef)

  const bundleRef = deployment.value?.migrationBundleRef
  assertImmutableRef(bundleRef, bucket, ['source/migration-bundles'])
  assertAppliedMigrationDeployment(deployment.value, { historicalIntent, intentRef, bundleRef, profile })
  const bundleRow = await readNamedJson(transport, bundleRef.uri, profile, bundleRef.sha256, ['source/migration-bundles'])
  const installed = assertAiPdmMigrationBundleBytes({ bytes: bundleRow.bytes, bundle: bundleRow.value, sourceRevision: binding.sourceRevision, ref: bundleRef })
  if (installed.bundle.manifestSha256 !== historicalIntent.migrationManifestSha256) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')

  const profilePath = 'config/release/dev117-ai-pdm-independent-production-v3.json'
  let files
  try {
    // Migrations are forward-only. Read the current exact descendant and let
    // the installed bundle's immutable source hashes prove the retained
    // historical prefix. A worker-scoped historical reader must not become a
    // dependency of the database continuation.
    files = new Map([[profilePath, readSource(profilePath, currentIntent.sourceRevision)],
      ...installed.bundle.entries.map(row => [row.path, readSource(row.path, currentIntent.sourceRevision)])])
  } catch { fail('APPLIED_MIGRATION_CONTINUATION_SOURCE_INVALID') }
  // This is a historical migration projection, not a replacement source artifact.
  // Match every retained source hash before selecting its declaration from the
  // current profile. The full current bundle is validated separately below.
  const declaredProfile = JSON.parse(files.get(profilePath).toString('utf8'))
  const declaredEntries = declaredProfile?.migrations?.entries
  const installedEntries = installed.bundle.entries.map(({ order, path, sourceSha256 }) => ({ order, path, sha256: sourceSha256 }))
  if (!Array.isArray(declaredEntries) || canonicalize(declaredEntries.slice(0, installedEntries.length)) !== canonicalize(installedEntries)) fail('MIGRATION_HISTORICAL_PREFIX_INVALID')
  if (declaredEntries.length !== installedEntries.length) {
    files.set(profilePath, Buffer.from(canonicalize({ ...declaredProfile, migrations: { ...declaredProfile.migrations, entries: installedEntries } })))
  }
  // Historical parsing uses the existing bounded observation clock. The old
  // capsule's deadline remains checked against its recorded writes, never now.
  const content = assertAiPdmMigrationContent({ files, bundle: installed.bundle, sourceRevision: binding.sourceRevision, deadlineAt: observationDeadline() })
  const history = createAiPdmMigrationHistory({ sourceRevision: binding.sourceRevision, intentRef, deploymentRef: deployment.ref, candidateRef: null,
    content, receiptRef: migrate.ref, receipt: migrate.value, bundleRef, bundle: installed.bundle, bundleBytes: bundleRow.bytes })
  return { history, historicalIntent, deployment: deployment.value }
  })
}

export async function readAppliedMigrationContinuationHistory({ intent, profile, transport, buildMigrationBundle, readSource, repositoryRoot = process.cwd(), ancestorRunner = null, compatibilityRunner = null }) {
  if (!Object.hasOwn(intent ?? {}, 'appliedMigrationContinuation')) return null
  const binding = assertAppliedMigrationContinuation(intent.appliedMigrationContinuation, profile.artifact.releaseBucket)
  const isAncestor = ancestorRunner ?? ((ancestor, descendant) => gitIsAncestor(repositoryRoot, ancestor, descendant))
  assertAppliedMigrationSource(binding, intent.sourceRevision, isAncestor)
  const evidence = await readAppliedMigrationEvidence({ binding, currentIntent: intent, profile, transport, readSource })
  const history = assertAiPdmMigrationHistory(evidence.history)
  const currentRecovery = assertReconciledPrincipalAbortBinding(intent, profile.artifact.releaseBucket)
  const appliedRecovery = assertReconciledPrincipalAbortBinding(evidence.historicalIntent, profile.artifact.releaseBucket)
  if (!currentRecovery || !appliedRecovery || canonicalize(currentRecovery) !== canonicalize(appliedRecovery)) fail('APPLIED_MIGRATION_CONTINUATION_RECOVERY_INVALID')

  await readAppliedMigrationReadbackEvidence({ binding, profile, history, deployment: evidence.deployment,
    readJson: ref => transport.readJson(ref, profile.artifact.releaseBucket, ['receipts']),
    sourceVerification: async readbackIntent => {
      if (typeof buildMigrationBundle !== 'function') fail('APPLIED_MIGRATION_CONTINUATION_READBACK_INVALID')
      return assertAppliedMigrationReadbackSource({ readbackIntent, profile,
        fullMigration: await buildMigrationBundle(readbackIntent.runnerSourceRevision), installedBundle: history.installed.bundle, root: repositoryRoot,
        ancestorRunner: isAncestor, compatibilityRunner })
    } })
  return history
}
export async function readForwardAppliedMigrationHistory({ intent, profile, transport, repositoryRoot = process.cwd(), ancestorRunner = null }) {
  if (!Object.hasOwn(intent ?? {}, 'forwardAppliedMigrationContinuation')) return null
  const binding = assertForwardAppliedMigrationContinuation(intent.forwardAppliedMigrationContinuation, profile.artifact.releaseBucket)
  const prior = await transport.readJson(binding.priorIntentRef, profile.artifact.releaseBucket, ['receipts'])
  if (!H40.test(prior.value?.sourceRevision ?? '') || prior.value.releaseId === intent.releaseId
    || Object.hasOwn(prior.value, 'forwardAppliedMigrationContinuation')) fail('APPLIED_FORWARD_CONTINUATION_PROOF_INVALID')
  const isAncestor = ancestorRunner ?? ((ancestor, descendant) => gitIsAncestor(repositoryRoot, ancestor, descendant))
  if (!isAncestor(prior.value.sourceRevision, intent.sourceRevision)) fail('APPLIED_FORWARD_CONTINUATION_PROOF_INVALID')
  const admission = await transport.readJson(binding.priorMigrationAdmissionRef, profile.artifact.releaseBucket, ['receipts'])
  const observed = await transport.readOwnerSourceProof({ profile, sourceRevision: prior.value.sourceRevision,
    refs: forwardAppliedMigrationProofRefs(binding, prior.value, admission, profile.artifact.releaseBucket), verifyProvider: true })
  const graph = await readAiPdmObservationInputs(observed.proof)
  return assertAiPdmMigrationHistory(assertForwardAppliedMigrationGraph({ binding, currentIntent: intent, observed, graph, admission, profile, isAncestor }))
}
export async function readRepairStageBasis({ intent, intentRef, profile, transport, readSource, buildMigrationBundle, environment, currentDeployment = null, currentPrepare = null }) {
  currentExecutionDeadline(intent)
  if (!Object.hasOwn(intent, 'appliedMigrationContinuation')) return null
  return runAiPdmEvidenceContext(createAiPdmEvidenceContext(), async () => {
    const releaseContinuation = assertReconciledPrincipalAbortBinding(intent, profile.artifact.releaseBucket)
    if (profile.application.id !== 'ai-pdm' || !releaseContinuation || typeof buildMigrationBundle !== 'function' || typeof readSource !== 'function') fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
    const appliedHistory = await readAppliedMigrationContinuationHistory({ intent, profile, transport,
      buildMigrationBundle, readSource, repositoryRoot: environment.GITHUB_WORKSPACE ?? process.cwd() })
    const forwardHistory = await readForwardAppliedMigrationHistory({ intent, profile, transport, repositoryRoot: environment.GITHUB_WORKSPACE ?? process.cwd() })
    if (forwardHistory && assertAiPdmRepairMigrationMode(appliedHistory, forwardHistory.source.content) !== 'FORWARD_APPLIED') fail('APPLIED_FORWARD_CONTINUATION_PROOF_INVALID')
    const history = forwardHistory ?? appliedHistory
    const current = await buildMigrationBundle(intent.sourceRevision)
    const checked = assertAiPdmMigrationBundleBytes({ bytes: current.bytes, bundle: current.bundle, sourceRevision: intent.sourceRevision })
    if (checked.bundleSha256 !== current.bundleSha256 || current.bundle.manifestSha256 !== intent.migrationManifestSha256) fail('MIGRATION_MANIFEST_MISMATCH')
    const profilePath = 'config/release/dev117-ai-pdm-independent-production-v3.json'
    const files = new Map([[profilePath, readSource(profilePath, intent.sourceRevision)], ...current.bundle.entries.map(row => [row.path, readSource(row.path, intent.sourceRevision)])])
    const content = assertAiPdmMigrationContent({ files, bundle: current.bundle, sourceRevision: intent.sourceRevision, deadlineAt: intent.deadlineAt })
    const migrationMode = assertAiPdmRepairMigrationMode(history, content)
    if (forwardHistory && migrationMode !== 'HISTORICAL_EVIDENCE_REUSED') fail('APPLIED_FORWARD_CONTINUATION_PROOF_INVALID')
    const equivalent = migrationMode === 'HISTORICAL_EVIDENCE_REUSED' ? assertAiPdmInstalledMigrationEquivalent(history, content) : null
    if (currentDeployment) {
      if (!currentPrepare) fail('REPAIR_PREBUILD_PREPARE_REQUIRED')
      const observed = await transport.readOwnerSourceProof({ profile, sourceRevision: intent.sourceRevision, refs: { prepare: currentPrepare.ref, migrate: null, terminal: null }, verifyProvider: true })
      if (observed.proof.disposition !== 'build_only' || observed.proof.releaseAuthority !== false || observed.proof.migrationVerified !== false || observed.provider?.status !== 'BUILD_IMAGE_VERIFIED'
        || Object.hasOwn(observed.proof, 'migrate') || Object.hasOwn(observed.proof, 'terminal')) fail('REPAIR_PREBUILD_SOURCE_INVALID')
      const graph = await readAiPdmObservationInputs(observed.proof)
      if (graph.migrate !== null || graph.terminal !== null || graph.migrationHistory !== null || graph.repairHistory !== null || graph.repair || canonicalize(graph.intentRef) !== canonicalize(intentRef) || canonicalize(graph.chain.deployment.ref) !== canonicalize(currentDeployment.ref)) fail('REPAIR_PREBUILD_SOURCE_INVALID')
      assertAiPdmMigrationEquivalent(content, graph.content)
      if (assertAiPdmRepairMigrationMode(history, graph.content) !== migrationMode) fail('REPAIR_PREBUILD_BUNDLE_INVALID')
      if (graph.bundle.ref.sha256 !== current.bundleSha256 || canonicalize(graph.bundle.ref) !== canonicalize(currentDeployment.value.migrationBundleRef)) fail('REPAIR_PREBUILD_BUNDLE_INVALID')
    }
    currentExecutionDeadline(intent)
    return { descriptor: null, baseline: null, history, current, content, equivalent, migrationMode,
      prerequisite: null, appliedMigrationOnly: true }
  })
}
async function repairPrerequisite() { return null }
async function validateRepairMigration({ basis, transport, paths, profile, intent, deployment, receipt }) {
  if (basis.appliedMigrationOnly && intent.forwardAppliedMigrationContinuation) {
    await assertNoForwardMigrationSubmission({ transport, profile, outputUri: paths.migrate })
    assertForwardMigrationAssociation(receipt.value, { intent, deploymentRef: deployment.ref, history: basis.history })
    currentExecutionDeadline(intent)
    return receipt
  }
  if (basis.migrationMode !== 'FORWARD_APPLIED') fail('MIGRATION_RECEIPT_INVALID')
  assertMigration(receipt.value, 'ai-pdm', profile.migrations, intent.sourceRevision, intent.migrationManifestSha256, intent.unlinkedProfileCleanupRef, requiresPrincipalOnlyMigrationFence(intent) ? intent.principalOnlyFenceRef : null)
  if (receipt.value.ledgerCount !== basis.current.bundle.entries.length || receipt.value.baselineCount !== basis.current.bundle.baselineCount ||
      Date.parse(receipt.value.completedAt) > Date.parse(intent.deadlineAt)) fail('MIGRATION_RECEIPT_INVALID')
  const bundle = await transport.readBytes(deployment.value.migrationBundleRef.uri, { prefixes: ['source/migration-bundles'], expectedSha256: deployment.value.migrationBundleRef.sha256 })
  assertAiPdmMigrationBundleBytes({ bytes: bundle.bytes, bundle: basis.current.bundle, sourceRevision: intent.sourceRevision, ref: deployment.value.migrationBundleRef })
  currentExecutionDeadline(intent)
  return receipt
}
export async function assertNoForwardMigrationSubmission({ transport, profile, outputUri }) {
  // The existing migrator must seal this intent before its Job POST. A positive
  // MISSING read is required; denied/unknown reads cannot authorize a no-job path.
  try { await transport.readBytes(migrationSubmissionIntentUri(profile, outputUri), { prefixes: ['receipts'] }) }
  catch (error) { if (error?.code === 'MISSING') return true; throw error }
  fail('APPLIED_FORWARD_UNEXPECTED_MIGRATION_SUBMISSION')
}

async function readOwnerCleanupBinding({ intent, profile, transport, readSource, buildMigrationBundle }) {
  if (!Object.hasOwn(intent, 'unlinkedProfileCleanupRef')) return null
  if (typeof readSource !== 'function' || typeof buildMigrationBundle !== 'function') fail('UNLINKED_PROFILE_CLEANUP_FROZEN_SOURCE_REQUIRED')
  let sourceLock
  try { sourceLock = (await transport.readJson(intent.sourceLockRef, profile.artifact.releaseBucket, ['receipts'])).value }
  catch { fail('UNLINKED_PROFILE_CLEANUP_SOURCE_LOCK_INVALID') }
  if (!acceptedStatus(sourceLock, ['PASS', 'SOURCE_FROZEN']) || sourceLock.sourceRevision !== intent.sourceRevision
    || sourceLock.clean !== true || sourceLock.sourceSha256 !== intent.sourceSha256
    || !H64.test(sourceLock.migrationManifestSha256 ?? '')) fail('UNLINKED_PROFILE_CLEANUP_SOURCE_LOCK_INVALID')
  const target = { ownerApplicationId: profile.application.id, ledger: profile.migrations.ledger, baselineCount: profile.migrations.baselineCount }
  const baseline = await buildMigrationBundle(intent.sourceRevision)
  assertMigrationBundle(baseline.bundle, { target, sourceRevision: intent.sourceRevision, bytes: baseline.bytes, bundleSha256: baseline.bundleSha256 })
  assertUnlinkedProfileCleanupBundleBinding(baseline.bundle, undefined)
  if (baseline.bundle.manifestSha256 !== sourceLock.migrationManifestSha256) fail('UNLINKED_PROFILE_CLEANUP_SOURCE_LOCK_INVALID')
  const bound = await buildMigrationBundle(intent.sourceRevision, { unlinkedProfileCleanupRef: intent.unlinkedProfileCleanupRef })
  assertMigrationBundle(bound.bundle, { target, sourceRevision: intent.sourceRevision, bytes: bound.bytes, bundleSha256: bound.bundleSha256 })
  assertUnlinkedProfileCleanupBundleBinding(bound.bundle, intent.unlinkedProfileCleanupRef)
  const baseCore = { ...bound.bundle }; delete baseCore.manifestSha256; delete baseCore.unlinkedProfileCleanupRef
  if (bound.bundle.manifestSha256 !== intent.migrationManifestSha256
    || sha256(canonicalize(baseCore)) !== sourceLock.migrationManifestSha256) fail('UNLINKED_PROFILE_CLEANUP_SOURCE_LOCK_INVALID')
  const entries = profile.migrations?.entries?.map(row => ({ ...row, sourceSha256: row.sha256,
    version: `ai-pdm-${migrationNumber(row.path)}`,
    name: row.path?.split('/').at(-1)?.slice(4, -4) }))
  const entry = assertUnlinkedProfileCleanupEntry(entries)
  let bytes
  try { bytes = readSource(entry.path, intent.sourceRevision) } catch { fail('UNLINKED_PROFILE_CLEANUP_SOURCE_INVALID') }
  if (!Buffer.isBuffer(bytes) || sha256(bytes) !== entry.sourceSha256) fail('UNLINKED_PROFILE_CLEANUP_SOURCE_INVALID')
  return readUnlinkedProfileCleanupOperation({ ref: intent.unlinkedProfileCleanupRef,
    sourceRevision: intent.sourceRevision, migrationSourceSha256: entry.sourceSha256,
    readObject: ref => transport.readBytes(ref.uri, { prefixes: [UNLINKED_PROFILE_CLEANUP_PREFIX],
      expectedSha256: ref.sha256, expectedGeneration: ref.generation }) })
}

async function readCleanupMigrationBundle({ transport, deployment, intent, profile }) {
  const ref = deployment.migrationBundleRef
  const readback = await transport.readBytes(ref.uri, { prefixes: ['source/migration-bundles'], expectedSha256: ref.sha256 })
  if (!Buffer.isBuffer(readback?.bytes) || sha256(readback.bytes) !== ref.sha256) fail('UNLINKED_PROFILE_CLEANUP_BUNDLE_MISMATCH')
  let bundle
  try { bundle = JSON.parse(readback.bytes.toString('utf8')) } catch { fail('UNLINKED_PROFILE_CLEANUP_BUNDLE_MISMATCH') }
  const core = { ...bundle }; delete core.manifestSha256
  if (bundle.sourceRevision !== intent.sourceRevision || bundle.ownerApplicationId !== profile.application.id
    || bundle.manifestSha256 !== intent.migrationManifestSha256 || sha256(canonicalize(core)) !== bundle.manifestSha256) fail('UNLINKED_PROFILE_CLEANUP_BUNDLE_MISMATCH')
  const entry = assertUnlinkedProfileCleanupBundleBinding(bundle, intent.unlinkedProfileCleanupRef)
  const authority = profile.migrations.entries.find(row => row.path === entry.path)
  if (!authority || authority.order !== entry.order || authority.sha256 !== entry.sourceSha256) fail('UNLINKED_PROFILE_CLEANUP_BUNDLE_MISMATCH')
  return bundle
}

export async function executeOwnerStage({ stage, capsuleRef, capsuleSha256, profile, profileSha256 = profile?.contractSha256, transport, environment = process.env, validateIntent, createSourceIdentity, createSourceArchive, buildMigrationBundle, readSource, dataCutoverConfig = null, migrationOnlyWorkflowPath = null, windowsInstallerRequired = false }) {
  if (!STAGES.has(stage)) fail('STAGE_DENIED')
  const { intent, intentRef, paths, releaseMode, workflowAuthority, fullOwnerAppliedContinuation } = await readIntentAndPaths({ transport, profile, capsuleRef, capsuleSha256, validateIntent, environment, stage, migrationOnlyWorkflowPath })
  // One-time cutover is an explicit workflow responsibility. Ordinary full,
  // build-only, program-only and recovery paths retain the historical fact but
  // do not re-parse its raw handoff receipts on every release stage.
  profile = profileForReleaseMode(profile, releaseMode)
  if (profile.application.id === 'ai-pdm') {
    const originalTransport = transport
    const asyncMethods = ['readJson', 'readBytes', 'readOwnerSourceProof', 'readOwnerRun', 'getService', 'getRevision', 'request', 'putJson', 'putBytes', 'createBuild', 'readArtifactImage', 'waitArtifactEvidence', 'runMigrationJob', 'patchService', 'createCandidate', 'configureEntrypoint', 'runHttpSuite', 'runAuthenticatedSmoke', 'runInternalCandidateSmoke', 'setTraffic', 'activatePrincipalOnly', 'removeCandidateTag', 'rollbackTraffic', 'restoreEntrypoint', 'prepareProductionStorage']
    const reads = new Set(['readJson', 'readBytes', 'readOwnerSourceProof', 'readOwnerRun', 'getService', 'getRevision'])
    transport = { ...originalTransport }
    for (const name of asyncMethods) if (typeof originalTransport[name] === 'function') transport[name] = async (...args) => {
      if (workflowAuthority.executionMode === 'candidate_only' && ['setTraffic','activatePrincipalOnly','rollbackTraffic'].includes(name)) fail('CANDIDATE_ONLY_TRAFFIC_DENIED')
      currentExecutionDeadline(intent)
      const result = reads.has(name) ? await runAiPdmEvidenceContext(createAiPdmEvidenceContext(), () => originalTransport[name](...args)) : await originalTransport[name](...args)
      currentExecutionDeadline(intent)
      return result
    }
  }
  const fingerprint = sha256(canonicalize({ ownerApplicationId: profile.application.id, releaseId: intent.releaseId, sourceRevision: intent.sourceRevision, releaseIntentSha256: capsuleSha256 }))
  const exclusive = profile.application.id === 'ai-pdm' && profile.runtime?.poolMax === 6 && !requiresPrincipalOnlyRuntimeAuthority(intent)
  const servingBaseline = exclusive ? maintenanceName(fingerprint) : intent.previousRevision
  if (exclusive && workflowAuthority.executionMode === 'candidate_only') fail('SINGLE_REVISION_CANDIDATE_ONLY_DENIED')
  const dev127AppRelease = usesDev127Consumer(profile) && !requiresPrincipalOnlyRuntimeAuthority(intent)

  assertProtectedGitHubContext(profile, intent, environment, { stage, migrationOnlyWorkflowPath })
  if (stage !== 'rollback') {
    // An aborted capsule is terminal even while its original deadline is valid.
    // Reject before candidate/entry/traffic mutations; rollback remains available.
    const completed = await optionalNamedJson(transport, paths.terminal, profile)
    if (completed) {
      assertStage(completed.value, profile, intent, 'terminal')
      if (completed.value.releaseId !== intent.releaseId) fail('STAGE_RECEIPT_INVALID', 'terminal')
      if (completed.value.facts?.result === 'PRE_ACTIVATION_ABORTED') fail('RELEASE_ALREADY_PREACTIVATION_ABORTED')
    }
  }

  const programPolicy = intent.programOnlyBaseline ? assertProgramOnlyPolicy(intent.programOnlyBaseline, { profile, intent }) : null
  const validateProgramMigration = async (receipt, deployment) => readProgramOnlyAssociation({ transport, profile, intent, intentRef, deployment: deployment.value, deploymentRef: deployment.ref, receipt, associationUri: paths.migrate })
  if (programPolicy && migrationOnlyWorkflowPath && environment.GITHUB_WORKFLOW_REF === `${profile.application.repository}/${migrationOnlyWorkflowPath}@refs/heads/main`) fail('PROGRAM_ONLY_FULL_WORKFLOW_REQUIRED')
  const cleanup = ['prepare', 'build', 'migrate'].includes(stage)
    ? await readOwnerCleanupBinding({ intent, profile, transport, readSource, buildMigrationBundle }) : null

  if (stage === 'prepare') {
    const service = await transport.getService(profile)
    transport.assertServiceSettled(service, 'PREPARE_BASELINE_MISMATCH')
    if (transport.effectiveRevision(service) !== intent.previousRevision) fail('PREPARE_BASELINE_MISMATCH')
    // A cached prepare receipt cannot certify a stopped conversion or ordinary abort.
    const continuation = intent.baselineIntentRef
      ? await readPreActivationAbortContinuation({ profile, transport, baselineIntentRef: intent.baselineIntentRef, nextIntent: intent, service,
        postAbortLedgerReadbackRef: intent.postAbortLedgerReadbackRef ?? null,
        principalOnlyFenceRef: intent.principalOnlyFenceRef ?? null,
        principalOnlyRecovery: intent.principalOnlyRecovery ?? null,
        appliedMigrationContinuation: intent.appliedMigrationContinuation ?? null }) : null
    if (continuation && ((!PREPARABLE_CONTINUATIONS.has(continuation.kind)
      || (PRINCIPAL_RECOVERY_CONTINUATIONS.has(continuation.kind) && !assertPrincipalOnlyRecoveryBinding(intent, profile.artifact.releaseBucket)))
      || continuation.currentActiveRevision !== intent.previousRevision)) fail('PREPARE_BASELINE_MISMATCH')
    const existing = await optionalNamedJson(transport, paths.prepare, profile)
    if (existing) {
      assertStage(existing.value, profile, intent, 'prepare')
      // A prepare failure skips the owner failure job. Never claim control for
      // a different execution mode or turn a build-only capsule into an abort.
      if (exclusive) assertPreparedReleaseEvidence(existing, profile, intent, releaseMode)
      if (dataCutoverGateEnabled(profile) && !['DATA_READY_FOR_CANDIDATE', 'NEUTRAL_AUTHORITY_LIVE'].includes(existing.value.facts?.dataCutover?.status)) fail('DATA_CUTOVER_PREPARE_RECEIPT_INVALID')
    }
    const names = { sourceLock: 'sourceLockRef', authorization: 'authorizationPolicyRef', readiness: 'readinessReceiptRef', foundation: 'foundationReceiptRef', infra: 'infraReceiptRef', runtimeConfig: 'runtimeConfigRef' }
    const entries = await Promise.all(Object.entries(names).map(async ([name, field]) => [name, (await transport.readJson(intent[field], profile.artifact.releaseBucket, ['receipts'])).value]))
    const values = Object.fromEntries(entries)
    if (PREPARABLE_CONTINUATIONS.has(continuation?.kind)) {
      const principalRecovery = PRINCIPAL_RECOVERY_CONTINUATIONS.has(continuation.kind)
      if ((!principalRecovery && (Object.hasOwn(intent, 'principalOnlyRecovery') || Object.hasOwn(intent, 'principalOnlyFenceRef')))
        || (principalRecovery && !assertPrincipalOnlyRecoveryBinding(intent, profile.artifact.releaseBucket))
        || canonicalize(values.authorization.preActivationAbortBasis) !== canonicalize(continuation.authorityBasis)
        || canonicalize(values.readiness.preActivationAbortBasis) !== canonicalize(continuation.authorityBasis)
        || (existing && canonicalize(existing.value.facts.preActivationAbortBasis) !== canonicalize(continuation.authorityBasis))) fail('PREPARE_BASELINE_MISMATCH')
    } else if (values.authorization.preActivationAbortBasis || values.readiness.preActivationAbortBasis) fail('PREPARE_BASELINE_MISMATCH')
    const derived = assertPreparePrerequisites({ intent, profile, values })
    const requiredWorkflowRef = environment.PDM_ENFORCE_DAILY_MODE_BOUNDARY === 'true'
      ? `${profile.application.repository}/${profile.workflow.path}@refs/heads/${profile.application.branch}` : null
    const releaseEvidence = normalizeReleaseEvidence({
      intent,
      source: { ...values.sourceLock, migrationRunnerRevision: derived.migrationRunnerSourceRevision },
      receipts: values,
      runtimeConfig: derived.runtimeConfig,
      readiness: {
        schemaVersion: 'jenfu.dev117.release-readiness.v1',
        dataCutoverHandoffRef: values.readiness.dataCutoverHandoffRef ?? null,
        dataCutoverCompletionRef: values.readiness.dataCutoverCompletionRef ?? null,
        dev013Transition: dev013TerminalTransitionFact(values.readiness, intent),
      },
      executionMode: workflowAuthority.executionMode,
      workflowRef: environment.GITHUB_WORKFLOW_REF,
      requiredWorkflowRef,
      dailyAdmissionMode: fullOwnerAppliedContinuation ? 'full_release' : null,
      cutover: environment.PDM_RELEASE_MODE === 'one_time_cutover',
      now: transport.now(),
    })
    if (programPolicy) {
      const full = await buildMigrationBundle(intent.sourceRevision)
      assertProgramOnlyPolicy(programPolicy, { profile, intent, sourceLock: values.sourceLock, bundles: deriveProgramOnlyBundles({ profile, full }) })
      const bundles = deriveProgramOnlyBundles({ profile, full })
      const baseline = await readProgramOnlyReleasedBaseline({ transport, profile, baselineIntentRef: intent.baselineIntentRef, previousRevision: intent.previousRevision, bundles })
      if (derived.migrationRunnerDigest !== programPolicy.migrationRunnerDigest || baseline.migrationRunnerDigest !== programPolicy.migrationRunnerDigest) fail('PROGRAM_ONLY_BASELINE_INVALID')
    }
    assertRuntimeConfig(profile, derived.runtimeConfig)
    if (Object.hasOwn(intent, 'appliedMigrationContinuation')) assertAppliedContinuationRuntimeBinding(derived.runtimeConfig, intent)
    const dataCutover = await readDataCutoverEvidence({ transport, profile, intent, readiness: values.readiness, dataCutoverConfig })
    const repair = await readRepairStageBasis({ intent, intentRef, profile, transport, readSource, buildMigrationBundle, environment })
    assertRepairDataCutoverBasis({ profile, repair, dataCutover })
    const recovery = await validatePrincipalRecoveryForPrepare({ intent, profile, transport, service })
    if (Object.keys(profile.environment?.controlledValues ?? {}).length > 0) {
      const repair = requiresPrincipalOnlyForwardRepair(intent, continuation)
        ? await readPrincipalOnlyRepairBaseline({ profile, transport, baselineIntentRef: intent.baselineIntentRef, service }) : null
      if (repair && (!recovery || repair.activeRevision !== intent.previousRevision
        || service.scaling?.scalingMode !== 'MANUAL' || ![0, '0'].includes(service.scaling?.manualInstanceCount)
        || canonicalize(repair.runtimeConfig) !== canonicalize(derived.runtimeConfig))) fail('PRINCIPAL_ONLY_FORWARD_REPAIR_MISMATCH')
      const previous = repair ? null : await transport.getRevision(profile, intent.previousRevision)
      const previousControlledEnvironment = repair
        ? Object.fromEntries(Object.keys(profile.environment.controlledValues).map((name) => [name, repair.runtimeConfig.plainEnvironment[name]]))
        : revisionControlledEnvironment(profile, previous)
      assertControlledEnvironmentAuthority({ intent, profile, values, runtime: derived.runtimeConfig, previousControlledEnvironment })
      assertSessionSnapshotPredecessor(profile, derived.runtimeConfig, previous)
    }
    const prerequisite = await repairPrerequisite({ basis: repair, transport, paths, profile, intent, intentRef, publish: true })
    if (existing) {
      // A build-only run can pause before storage provisioning. Revalidate
      // prerequisites and the live baseline before reusing its prepare receipt.
      if (canonicalize(existing.value.facts.entrypointBaseline) !== canonicalize(transport.entrypointSnapshot(service))) fail('PREPARE_BASELINE_MISMATCH')
      if (prerequisite && canonicalize(existing.value.facts.migrationReusePrerequisiteRef) !== canonicalize(prerequisite.ref)) fail('REPAIR_PREREQUISITE_MISMATCH')
      if (repair?.migrationMode === 'FORWARD_APPLIED' && Object.hasOwn(existing.value.facts, 'migrationReusePrerequisiteRef')) fail('REPAIR_PREREQUISITE_MISMATCH')
      return existing
    }
    const candidateOnlyControlBaseline = workflowAuthority.executionMode === 'candidate_only'
      ? assertCandidateControlBaseline((await readNamedJson(transport, paths.control, profile, null, ['control'])).value, profile, intent) : null
    const administrationTransition = dev127ConsumerInstallPlan({ profile, readSource, sourceRevision: intent.sourceRevision })
    return writeStage(transport, paths, profile, intent, 'prepare', null, { ...(candidateOnlyControlBaseline ? { candidateOnlyControlBaseline } : {}), prerequisiteRefs: Object.fromEntries(Object.entries(names).map(([name, field]) => [name, intent[field]])), previousRevision: intent.previousRevision, releaseEvidence, ...(administrationTransition ? { administrationTransition } : {}), ...(PREPARABLE_CONTINUATIONS.has(continuation?.kind) ? { preActivationAbortBasis: continuation.authorityBasis } : {}), ...(recovery ? { principalOnlyRecovery: recovery } : {}), ...(prerequisite ? { migrationReusePrerequisiteRef: prerequisite.ref } : {}), runtimeServiceAccount: derived.runtimeConfig.runtimeServiceAccount, migrationRunnerDigest: derived.migrationRunnerDigest, migrationRunnerSourceRevision: derived.migrationRunnerSourceRevision, ...(derived.productionData ?? {}), ...(dataCutover ? { dataCutover } : {}), entrypointBaseline: transport.entrypointSnapshot(service), remainingHumanAction: 0 })
  }

  if (stage === 'build') {
    const prepare = await readStage(transport, paths, profile, intent, 'prepare')
    assertPreparedReleaseEvidence(prepare, profile, intent, releaseMode)
    const existing = await optionalNamedJson(transport, paths.deployment, profile)
    if (existing) assertDeployment(existing.value, profile, intent, intentRef, capsuleSha256)
    const repair = await readRepairStageBasis({ intent, intentRef, profile, transport, readSource, buildMigrationBundle, environment, currentDeployment: existing, currentPrepare: prepare })
    assertRepairDataCutoverBasis({ profile, repair, dataCutover: prepare.value.facts.dataCutover })
    const prerequisite = await repairPrerequisite({ basis: repair, transport, paths, profile, intent, intentRef })
    if (prerequisite && canonicalize(prepare.value.facts.migrationReusePrerequisiteRef) !== canonicalize(prerequisite.ref)) fail('REPAIR_PREREQUISITE_MISMATCH')
    if (repair?.migrationMode === 'FORWARD_APPLIED' && Object.hasOwn(prepare.value.facts, 'migrationReusePrerequisiteRef')) fail('REPAIR_PREREQUISITE_MISMATCH')
    if (existing) {
      assertDeployment(existing.value, profile, intent, intentRef, capsuleSha256)
      if (cleanup) await readCleanupMigrationBundle({ transport, deployment: existing.value, intent, profile })
      await readStage(transport, paths, profile, intent, 'build')
      return existing
    }
    const sourceIdentityBytes = await createSourceIdentity(intent.sourceRevision)
    if (!Buffer.isBuffer(sourceIdentityBytes) || sha256(sourceIdentityBytes) !== intent.sourceSha256) fail('SOURCE_IDENTITY_HASH_MISMATCH')
    const sourceArchiveInput = await createSourceArchive(intent.sourceRevision)
    const sourceBytes = Buffer.isBuffer(sourceArchiveInput) ? sourceArchiveInput : sourceArchiveInput?.bytes
    const windowsInstallerInput = Buffer.isBuffer(sourceArchiveInput) ? null : sourceArchiveInput?.windowsInstaller
    if (!Buffer.isBuffer(sourceBytes) || sourceBytes.length === 0) fail('SOURCE_ARCHIVE_FAILED')
    if (windowsInstallerRequired && !windowsInstallerInput) fail('DEV125_INSTALLER_RECEIPT_REQUIRED')
    const windowsInstaller = windowsInstallerInput
      ? assertDev125WindowsInstallerReceipt({ sourceRevision: windowsInstallerInput.sourceRevision,
        version: windowsInstallerInput.version, protocolVersion: windowsInstallerInput.protocolVersion,
        sha256: windowsInstallerInput.sha256 }, intent.sourceRevision)
      : null
    if (repair) {
      const archived = parseAiPdmMigrationArchive({ bytes: sourceBytes, sourceRevision: intent.sourceRevision, bundle: repair.current.bundle, deadlineAt: intent.deadlineAt })
      assertAiPdmMigrationEquivalent(repair.content, archived)
      if (assertAiPdmRepairMigrationMode(repair.history, archived) !== repair.migrationMode) fail('REPAIR_PREBUILD_BUNDLE_INVALID')
    }
    const sourceUri = `gs://${profile.artifact.releaseBucket}/source/releases/${intent.releaseId}/${capsuleSha256}/source.tar.gz`
    const sourceArchive = gzipSync(sourceBytes, { level: 9 })
    const source = await transport.putBytes(sourceUri, sourceArchive, { bucket: profile.artifact.releaseBucket, prefix: 'source', contentType: 'application/gzip' })
    const migration = repair?.current ?? await buildMigrationBundle(intent.sourceRevision,
      cleanup ? { unlinkedProfileCleanupRef: intent.unlinkedProfileCleanupRef } : undefined)
    if (migration.bundle?.manifestSha256 !== intent.migrationManifestSha256 || sha256(migration.bytes) !== migration.bundleSha256) fail('MIGRATION_MANIFEST_MISMATCH')
    if (cleanup) assertUnlinkedProfileCleanupBundleBinding(migration.bundle, intent.unlinkedProfileCleanupRef)
    const bundleUri = `gs://${profile.artifact.releaseBucket}/${profile.artifact.migrationBundlePrefix}/${intent.sourceRevision}/${migration.bundle.manifestSha256}.json`
    let bundle = await transport.putBytes(bundleUri, migration.bytes, { bucket: profile.artifact.releaseBucket, prefix: profile.artifact.migrationBundlePrefix, contentType: 'application/json' })
    let programDeployment = {}
    if (programPolicy) {
      const bundles = deriveProgramOnlyBundles({ profile, full: migration })
      assertProgramOnlyPolicy(programPolicy, { profile, intent, bundles })
      if (canonicalize(bundle.ref) !== canonicalize(programPolicy.sourceMigrationBundleRef)) fail('PROGRAM_ONLY_BASELINE_INVALID')
      programDeployment = { programOnlyBaseline: programPolicy, sourceMigrationBundleRef: bundle.ref }
      bundle = await transport.putBytes(programPolicy.effectiveMigrationBundleRef.uri, bundles.effective.bytes, { bucket: profile.artifact.releaseBucket, prefix: profile.artifact.migrationBundlePrefix, contentType: 'application/json' })
      if (canonicalize(bundle.ref) !== canonicalize(programPolicy.effectiveMigrationBundleRef)) fail('PROGRAM_ONLY_BASELINE_INVALID')
    }
    const build = await transport.createBuild({ profile, intent, sourceObject: source, deadlineAt: intent.deadlineAt,
      windowsInstaller: windowsInstallerInput })
    if (windowsInstallerRequired && canonicalize(assertDev125WindowsInstallerReceipt(build.windowsInstaller, intent.sourceRevision)) !== canonicalize(windowsInstaller)) {
      fail('DEV125_INSTALLER_BUILD_READBACK_MISMATCH')
    }
    const artifact = await transport.readArtifactImage(profile, build.artifactDigest)
    const analysis = await transport.waitArtifactEvidence({ profile, sourceRevision: intent.sourceRevision, artifactDigest: build.artifactDigest, deadlineAt: intent.deadlineAt })
    const installerEvidence = windowsInstaller ? { windowsInstaller } : {}
    const provenance = await transport.putJson(paths.provenance, { schemaVersion: 'jenfu.dev012.build-provenance-receipt.v1', ownerApplicationId: profile.application.id, sourceRevision: intent.sourceRevision, sourceObject: { ...source.ref, generation: String(source.metadata.generation), crc32c: source.metadata.crc32c }, artifactDigest: build.artifactDigest, ...installerEvidence, cloudBuild: publicBuildReceipt(build.build), artifactRegistry: artifact, status: 'PASS' }, { bucket: profile.artifact.releaseBucket, prefix: 'receipts' })
    const sbom = await transport.putJson(paths.sbom, { schemaVersion: 'jenfu.dev012.sbom-receipt.v1', ownerApplicationId: profile.application.id, sourceRevision: intent.sourceRevision, artifactDigest: build.artifactDigest, ...analysis.sbomExport, occurrenceNames: analysis.sbomOccurrenceNames, status: 'PASS' }, { bucket: profile.artifact.releaseBucket, prefix: 'receipts' })
    const scan = await transport.putJson(paths.scan, { schemaVersion: 'jenfu.dev012.scan-receipt.v1', ownerApplicationId: profile.application.id, sourceRevision: intent.sourceRevision, artifactDigest: build.artifactDigest, buildOccurrenceNames: analysis.buildOccurrenceNames, discoveryOccurrenceNames: analysis.discoveryOccurrenceNames, vulnerabilityCount: analysis.vulnerabilityCount, blockingVulnerabilityCount: analysis.blockingVulnerabilityCount, ...(analysis.rawHighOrCriticalVulnerabilityCount !== undefined ? { rawHighOrCriticalVulnerabilityCount: analysis.rawHighOrCriticalVulnerabilityCount, notAffectedAssessments: analysis.notAffectedAssessments } : {}), maximumAllowedSeverity: profile.build.maximumAllowedSeverity, observedAt: analysis.observedAt, status: 'PASS' }, { bucket: profile.artifact.releaseBucket, prefix: 'receipts' })
    const buildStage = await writeStage(transport, paths, profile, intent, 'build', prepare.ref, { artifactDigest: build.artifactDigest, sourceObject: { ...source.ref, generation: String(source.metadata.generation), crc32c: source.metadata.crc32c }, migrationBundleRef: bundle.ref, ...installerEvidence, ...programDeployment, provenanceReceiptRef: provenance.ref, sbomReceiptRef: sbom.ref, scanReceiptRef: scan.ref })
    const cutoverDeploymentAuthority = !dataCutoverGateEnabled(profile) ? {} : prepare.value.facts.dataCutover.status === 'DATA_READY_FOR_CANDIDATE' ? { dataCutoverHandoffRef: prepare.value.facts.dataCutover.handoffReceiptRef } : { dataCutoverCompletionRef: prepare.value.facts.dataCutover.completionReceiptRef }
    const deployment = { schemaVersion: profile.schemas.deploymentCapsule, ownerApplicationId: profile.application.id, releaseIntentRef: intentRef, releaseIntentSha256: capsuleSha256, sourceRevision: intent.sourceRevision, sourceObject: { ...source.ref, generation: String(source.metadata.generation), crc32c: source.metadata.crc32c }, artifactDigest: build.artifactDigest, migrationBundleRef: bundle.ref, ...installerEvidence, ...programDeployment, migrationRunnerDigest: prepare.value.facts.migrationRunnerDigest, migrationRunnerSourceRevision: prepare.value.facts.migrationRunnerSourceRevision, ...(profile.productionData?.required === true ? { productionDataRef: prepare.value.facts.productionDataRef, firstPrincipalBootstrapRef: prepare.value.facts.firstPrincipalBootstrapRef } : {}), ...cutoverDeploymentAuthority, buildReceiptRef: buildStage.ref, provenanceReceiptRef: provenance.ref, sbomReceiptRef: sbom.ref, scanReceiptRef: scan.ref, deadlineAt: intent.deadlineAt }
    assertDeployment(deployment, profile, intent, intentRef, capsuleSha256)
    return transport.putJson(paths.deployment, deployment, { bucket: profile.artifact.releaseBucket, prefix: 'receipts' })
  }

  if (stage === 'migrate') {
    const deployment = await readDeployment(transport, paths, profile, intent, intentRef, capsuleSha256)
    const admitted = await optionalMigrationAdmission(transport, paths, profile, intent)
    if (admitted) {
      if (canonicalize(admitted.value.previousReceiptRef) !== canonicalize(deployment.ref)) fail('MIGRATION_ADMISSION_INVALID')
      if (intent.forwardAppliedMigrationContinuation) {
        const basis = await readRepairStageBasis({ intent, intentRef, profile, transport, readSource, buildMigrationBundle, environment })
        if (!basis || basis.migrationMode !== 'HISTORICAL_EVIDENCE_REUSED') fail('APPLIED_FORWARD_CONTINUATION_PROOF_INVALID')
        const receipt = await readNamedJson(transport, admitted.value.facts.migrationReceiptRef.uri, profile, admitted.value.facts.migrationReceiptRef.sha256)
        await validateRepairMigration({ basis, transport, paths, profile, intent, intentRef, deployment, receipt })
      }
      return admitted
    }
    if (programPolicy) {
      let association = await optionalNamedJson(transport, paths.migrate, profile)
      if (!association) {
        const nativeUri = programOnlyNativeUri(paths.migrate)
        await transport.runMigrationJob({ profile, deployment: deployment.value, outputUri: nativeUri, deadlineAt: intent.deadlineAt })
        const [native, submission, execution, job] = await Promise.all([nativeUri, migrationSubmissionIntentUri(profile, nativeUri), `${nativeUri.slice(0, -5)}-execution-readback.json`, `${nativeUri.slice(0, -5)}-job-readback.json`].map(uri => readNamedJson(transport, uri, profile)))
        const value = sealProgramOnlyEvidence({ schemaVersion: 'aipdm.program-only-baseline-association.v1', ownerApplicationId: 'ai-pdm', releaseId: intent.releaseId, sourceRevision: intent.sourceRevision,
          releaseCapsuleRef: intentRef, deploymentCapsuleRef: deployment.ref, policySha256: programOnlyHash(programPolicy), sourceMigrationBundleRef: programPolicy.sourceMigrationBundleRef, effectiveMigrationBundleRef: programPolicy.effectiveMigrationBundleRef,
          nativeReceiptRef: native.ref, submissionIntentRef: submission.ref, executionReadbackRef: execution.ref, jobReadbackRef: job.ref, executionName: native.value.executionName,
          status: 'PASS', databaseDisposition: PROGRAM_ONLY_DISPOSITION, currentDatabaseReadPerformed: true, migrationJobSubmitted: true, migrationJobSubmissions: 1, observedAt: transport.now(), deadlineAt: intent.deadlineAt })
        const bytes = Buffer.from(`${canonicalize(value)}\n`)
        await validateProgramMigration({ value, bytes, ref: { uri: paths.migrate, sha256: sha256(bytes) } }, deployment)
        await transport.putJson(paths.migrate, value, { bucket: profile.artifact.releaseBucket, prefix: 'receipts', ifGenerationMatch: '0' })
        association = await readNamedJson(transport, paths.migrate, profile)
      }
      await validateProgramMigration(association, deployment)
      return writeMigrationAdmission({ transport, paths, profile, intent, deploymentRef: deployment.ref,
        migrationReceiptRef: association.ref, disposition: PROGRAM_ONLY_DISPOSITION })
    }
    if (cleanup) await readCleanupMigrationBundle({ transport, deployment: deployment.value, intent, profile })
    const repair = await readRepairStageBasis({ intent, intentRef, profile, transport, readSource, buildMigrationBundle, environment })
    const existing = await optionalNamedJson(transport, paths.migrate, profile)
    if (repair?.migrationMode === 'HISTORICAL_EVIDENCE_REUSED') {
      if (intent.forwardAppliedMigrationContinuation) {
          await assertNoForwardMigrationSubmission({ transport, profile, outputUri: paths.migrate })
          const receipt = existing ?? await writeStage(transport, paths, profile, intent, 'migrate', deployment.ref, {
            disposition: 'HISTORICAL_EVIDENCE_REUSED', sourceRevision: intent.sourceRevision, manifestSha256: intent.migrationManifestSha256,
            migrationReceiptRef: repair.history.installed.receiptRef, forwardAppliedMigrationContinuation: intent.forwardAppliedMigrationContinuation,
            migrationJobSubmitted: false, migrationJobSubmissions: 0, currentDatabaseReadPerformed: false, databaseLiveState: 'UNKNOWN',
          })
          await validateRepairMigration({ basis: repair, transport, paths, profile, intent, intentRef, deployment, receipt })
          return writeMigrationAdmission({ transport, paths, profile, intent, deploymentRef: deployment.ref,
            migrationReceiptRef: receipt.ref, disposition: 'HISTORICAL_EVIDENCE_REUSED' })
      }
      if (existing) fail('APPLIED_MIGRATION_CONTINUATION_PROOF_INVALID')
      const bundle = await transport.readBytes(deployment.value.migrationBundleRef.uri, { prefixes: ['source/migration-bundles'], expectedSha256: deployment.value.migrationBundleRef.sha256 })
      assertAiPdmMigrationBundleBytes({ bytes: bundle.bytes, bundle: repair.current.bundle, sourceRevision: intent.sourceRevision, ref: deployment.value.migrationBundleRef })
      return writeMigrationAdmission({ transport, paths, profile, intent, deploymentRef: deployment.ref,
        migrationReceiptRef: intent.appliedMigrationContinuation.migrateRef, disposition: 'HISTORICAL_EVIDENCE_REUSED' })
    }
    if (repair) {
      const prepare = await readStage(transport, paths, profile, intent, 'prepare')
      if (Object.hasOwn(prepare.value.facts, 'migrationReusePrerequisiteRef')) fail('REPAIR_PREREQUISITE_MISMATCH')
      const bundle = await transport.readBytes(deployment.value.migrationBundleRef.uri, { prefixes: ['source/migration-bundles'], expectedSha256: deployment.value.migrationBundleRef.sha256 })
      assertAiPdmMigrationBundleBytes({ bytes: bundle.bytes, bundle: repair.current.bundle, sourceRevision: intent.sourceRevision, ref: deployment.value.migrationBundleRef })
    }
    if (!existing) await transport.runMigrationJob({ profile, deployment: deployment.value,
      principalOnlyFenceRef: requiresPrincipalOnlyMigrationFence(intent) ? intent.principalOnlyFenceRef : null,
      outputUri: paths.migrate, deadlineAt: intent.deadlineAt })
    const receipt = existing ?? await readNamedJson(transport, paths.migrate, profile)
    if (repair) {
      await validateRepairMigration({ basis: repair, transport, paths, profile, intent, intentRef, deployment, receipt })
      return writeMigrationAdmission({ transport, paths, profile, intent, deploymentRef: deployment.ref,
        migrationReceiptRef: receipt.ref, disposition: repair.migrationMode })
    }
    assertUnlinkedProfileCleanupReceipt(receipt.value?.unlinkedProfileCleanup, intent.unlinkedProfileCleanupRef)
    if (receipt.value?.schemaVersion !== 'jenfu.dev012.migration-receipt.v1' || receipt.value.ownerApplicationId !== profile.application.id || receipt.value.sourceRevision !== intent.sourceRevision || receipt.value.manifestSha256 !== intent.migrationManifestSha256 || receipt.value.status !== 'PASS' || receipt.value.boundaryStatus !== 'PASS' || (profile.productionData?.required === true && receipt.value.productionData?.status !== 'PASS')) fail('MIGRATION_RECEIPT_INVALID')
    return writeMigrationAdmission({ transport, paths, profile, intent, deploymentRef: deployment.ref,
      migrationReceiptRef: receipt.ref, disposition: 'FORWARD_APPLIED' })
  }

  if (stage === 'candidate') {
    const deployment = await readDeployment(transport, paths, profile, intent, intentRef, capsuleSha256)
    const migration = await optionalMigrationAdmission(transport, paths, profile, intent)
    if (!migration || canonicalize(migration.value.previousReceiptRef) !== canonicalize(deployment.ref)) fail('MIGRATION_ADMISSION_INVALID')
    const prepare = await readStage(transport, paths, profile, intent, 'prepare')
    const runtimeConfig = assertPreparedReleaseEvidence(prepare, profile, intent, releaseMode).runtimeConfig
    assertRuntimeConfig(profile, runtimeConfig)
    if (Object.hasOwn(intent, 'appliedMigrationContinuation')) assertAppliedContinuationRuntimeBinding(runtimeConfig, intent)
    if (exclusive) await publishServiceNotice({transport,profile,intent,deployment})
    const drain = exclusive ? await drainServingRevision({ transport, profile, intent, fingerprint, image: deployment.value.artifactDigest }) : null
    const candidate = await transport.createCandidate({ profile, artifactDigest: deployment.value.artifactDigest, runtimeConfig, fingerprint, deadlineAt: intent.deadlineAt, principalOnly: requiresPrincipalOnlyRuntimeAuthority(intent), drain })
    if (drain) candidate.drain = drain
    if (candidate.previousRevision !== servingBaseline) fail('CANDIDATE_BASELINE_MISMATCH')
    const result = await writeStage(transport, paths, profile, intent, 'candidate', migration.ref, { deploymentCapsuleRef: deployment.ref, migrationReceiptRef: migration.value.facts.migrationReceiptRef, migrationAdmissionRef: migration.ref, ...candidate })
    await writeControl({ transport, paths, profile, intent, fingerprint, candidate, state: 'CANDIDATE_CREATED', environment })
    return result
  }

  if (stage === 'entrypoint') {
    if (!H64.test(profileSha256 ?? '')) fail('OWNER_PROFILE_SHA256_INVALID')
    const candidate = await readStage(transport, paths, profile, intent, 'candidate')
    const entrypoint = await transport.configureEntrypoint({ profile, candidate: candidate.value.facts, previousRevision: servingBaseline, deadlineAt: intent.deadlineAt })
    const result = await writeStage(transport, paths, profile, intent, 'entrypoint', candidate.ref, { profileSha256, canonicalOrigin: profile.target.canonicalOrigin, ...entrypoint })
    await writeControl({ transport, paths, profile, intent, fingerprint, candidate: candidate.value.facts, state: 'ENTRYPOINT_CONFIGURED', environment })
    return result
  }

  if (stage === 'verify') {
    const candidate = await readStage(transport, paths, profile, intent, 'candidate')
    const entrypoint = await readStage(transport, paths, profile, intent, 'entrypoint')
    if (entrypoint.value.previousReceiptRef?.uri !== candidate.ref.uri || entrypoint.value.previousReceiptRef?.sha256 !== candidate.ref.sha256 || entrypoint.value.facts.profileSha256 !== profileSha256) fail('ENTRYPOINT_RECEIPT_JOIN_INVALID')
    const service = await transport.getService(profile)
    transport.assertCanonicalEntrypoint(profile, service)
    if (requiresPrincipalOnlyRuntimeAuthority(intent) && (service.scaling?.scalingMode !== 'MANUAL' || ![0, '0'].includes(service.scaling?.manualInstanceCount))) fail('PRINCIPAL_ONLY_QUIESCENCE_LOST')
    const tag = service.trafficStatuses?.find((row) => row.tag === candidate.value.facts.tag)
    if (tag?.revision !== candidate.value.facts.candidateRevision || Number(tag.percent ?? 0) !== 0 || !candidateTagUriMatches(service, candidate.value.facts, tag.uri) || transport.effectiveRevision(service) !== servingBaseline) fail('CANDIDATE_TAG_READBACK_MISMATCH')
    const revision = await transport.getRevision(profile, candidate.value.facts.candidateRevision)
    const prepare = await readStage(transport, paths, profile, intent, 'prepare')
    const preparedEvidence = assertPreparedReleaseEvidence(prepare, profile, intent, releaseMode)
    const runtimeConfig = preparedEvidence.runtimeConfig
    transport.assertRevisionReady(profile, revision, candidate.value.facts.artifactDigest, candidate.value.facts.cloudSqlProxyResolvedImage, { runtimeConfig, origin: candidate.value.facts.tagUri })
    const dataCutover = await readDataCutoverEvidence({ transport, profile, intent, readiness: preparedEvidence.readiness, dataCutoverConfig })
    const smoke = await runReleaseSmoke({ phase: 'candidate', transport, profile, intent, origin: candidate.value.facts.tagUri,
      candidateTag: candidate.value.facts.tag, candidateRevision: candidate.value.facts.candidateRevision,
      artifactDigest: candidate.value.facts.artifactDigest, deadlineAt: intent.deadlineAt, environment })
    const result = await writeStage(transport, paths, profile, intent, 'verify', entrypoint.ref, { candidateReceiptRef: candidate.ref, entrypointReceiptRef: entrypoint.ref, candidateRevision: candidate.value.facts.candidateRevision, artifactDigest: candidate.value.facts.artifactDigest, tagUri: candidate.value.facts.tagUri, providerTagUri: tag.uri, ...(dataCutover ? { dataCutover } : {}), smoke, sideEffects: profile.sideEffects })
    await writeControl({ transport, paths, profile, intent, fingerprint, candidate: candidate.value.facts, state: 'CANDIDATE_VERIFIED', environment })
    return result
  }

  if (stage === 'decision') {
    const verify = await readStage(transport, paths, profile, intent, 'verify')
    if (verify.value.facts.smoke?.status !== 'PASS' || Object.values(profile.sideEffects).some((value) => !String(value).startsWith('DISABLED'))) fail('MACHINE_DECISION_NO_GO')
    if (workflowAuthority.executionMode === 'candidate_only') {
      const candidate = await readStage(transport, paths, profile, intent, 'candidate')
      const existing = await optionalNamedJson(transport, paths.decision, profile)
      if (existing) {
        assertStage(existing.value, profile, intent, 'decision')
        if (existing.value.facts.decision !== 'CANDIDATE_READY' || canonicalize(existing.value.facts.verifyReceiptRef) !== canonicalize(verify.ref)) fail('MACHINE_DECISION_NO_GO')
        await restoreCandidateControl({ transport, paths, profile, intent, fingerprint, candidate: candidate.value.facts })
        return existing
      }
      const result = await writeStage(transport, paths, profile, intent, 'decision', verify.ref, { decision: 'CANDIDATE_READY', candidateRevision: verify.value.facts.candidateRevision, artifactDigest: verify.value.facts.artifactDigest, verifyReceiptRef: verify.ref, remainingHumanAction: 0 })
      await restoreCandidateControl({ transport, paths, profile, intent, fingerprint, candidate: candidate.value.facts })
      return result
    }
    const result = await writeStage(transport, paths, profile, intent, 'decision', verify.ref, { decision: 'GO', candidateRevision: verify.value.facts.candidateRevision, artifactDigest: verify.value.facts.artifactDigest, verifyReceiptRef: verify.ref, remainingHumanAction: 0 })
    await writeControl({ transport, paths, profile, intent, fingerprint, candidate: verify.value.facts, state: 'GO', environment })
    return result
  }

  if (stage === 'activate') {
    const decision = await readStage(transport, paths, profile, intent, 'decision')
    if (decision.value.facts.decision !== 'GO') fail('MACHINE_DECISION_NO_GO')
    const candidate = await readStage(transport, paths, profile, intent, 'candidate')
    if (profile.environment?.fixedValues?.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED === '1') {
      const baseline = await transport.getService(profile)
      if (transport.effectiveRevision(baseline) !== servingBaseline) fail('SESSION_SNAPSHOT_REQUIRES_RECEIVER_BASELINE')
      assertSessionSnapshotPredecessor(profile, { plainEnvironment: profile.environment.fixedValues },
        await transport.getRevision(profile, intent.previousRevision))
    }
    const service = requiresPrincipalOnlyRuntimeAuthority(intent)
      ? await transport.activatePrincipalOnly({ profile, oldRevision: intent.previousRevision,
        recovery: intent.principalOnlyRecovery, candidateRevision: candidate.value.facts.candidateRevision,
        candidateTag: candidate.value.facts.tag, deadlineAt: intent.deadlineAt })
      : await transport.setTraffic({ profile, revision: candidate.value.facts.candidateRevision, candidateTag: candidate.value.facts.tag, deadlineAt: intent.deadlineAt, expectedActive: servingBaseline })
    transport.assertCanonicalEntrypoint(profile, service)
    const result = await writeStage(transport, paths, profile, intent, 'activate', decision.ref, { decisionReceiptRef: decision.ref, candidateRevision: candidate.value.facts.candidateRevision, artifactDigest: candidate.value.facts.artifactDigest, effectiveRevision: transport.effectiveRevision(service), serviceEtag: service.etag, canonicalOrigin: profile.target.canonicalOrigin, ingress: service.ingress, defaultUriDisabled: service.defaultUriDisabled === true, invokerIamDisabled: service.invokerIamDisabled === true })
    await writeControl({ transport, paths, profile, intent, fingerprint, candidate: candidate.value.facts, state: 'ACTIVE', environment })
    return result
  }

  if (stage === 'canonical') {
    const activate = await readStage(transport, paths, profile, intent, 'activate')
    const candidate = await readStage(transport, paths, profile, intent, 'candidate')
    const service = await transport.getService(profile)
    if (transport.effectiveRevision(service) !== candidate.value.facts.candidateRevision) fail('CANONICAL_REVISION_MISMATCH')
    transport.assertCanonicalEntrypoint(profile, service)
    const revision = await transport.getRevision(profile, candidate.value.facts.candidateRevision)
    const prepare = await readStage(transport, paths, profile, intent, 'prepare')
    const runtimeConfig = assertPreparedReleaseEvidence(prepare, profile, intent, releaseMode).runtimeConfig
    try { transport.assertRevisionReady(profile, revision, candidate.value.facts.artifactDigest, candidate.value.facts.cloudSqlProxyResolvedImage, { runtimeConfig, origin: candidate.value.facts.tagUri }) } catch { fail('CANONICAL_ARTIFACT_MISMATCH') }
    const smoke = await runReleaseSmoke({ phase: 'canonical', transport, profile, intent, origin: profile.target.canonicalOrigin,
      candidateRevision: candidate.value.facts.candidateRevision, artifactDigest: candidate.value.facts.artifactDigest,
      deadlineAt: intent.deadlineAt, environment })
    const result = await writeStage(transport, paths, profile, intent, 'canonical', activate.ref, { activationReceiptRef: activate.ref, origin: profile.target.canonicalOrigin, candidateRevision: candidate.value.facts.candidateRevision, artifactDigest: candidate.value.facts.artifactDigest, smoke })
    await writeControl({ transport, paths, profile, intent, fingerprint, candidate: candidate.value.facts, state: 'CANONICAL_VERIFIED', environment })
    return result
  }

  if (stage === 'finalize') {
    const released = await optionalNamedJson(transport, paths.terminal, profile)
    if (dev127AppRelease && released?.value?.facts?.result === 'RELEASED') {
      assertStage(released.value, profile, intent, 'terminal')
      const deployment = await readDeployment(transport, paths, profile, intent, intentRef, capsuleSha256)
      await executeDev127CatalogBridge({transport,profile,intentRef,deployment,paths,readSource})
      return released
    }
    const canonical = await readStage(transport, paths, profile, intent, 'canonical')
    const candidate = await readStage(transport, paths, profile, intent, 'candidate')
    const migration = await optionalMigrationAdmission(transport, paths, profile, intent)
    if (!migration) fail('MIGRATION_ADMISSION_INVALID')
    const migrationMode = migration.value.facts.disposition
    await transport.removeCandidateTag({ profile, tag: candidate.value.facts.tag, candidateRevision: candidate.value.facts.candidateRevision, expectedActiveRevision: candidate.value.facts.candidateRevision, deadlineAt: intent.deadlineAt })
    const finalized = await writeStage(transport, paths, profile, intent, 'finalize', canonical.ref, { canonicalReceiptRef: canonical.ref, candidateRevision: candidate.value.facts.candidateRevision, artifactDigest: candidate.value.facts.artifactDigest, temporaryCandidateTags: 0, result: 'RELEASED' })
    if (dev127AppRelease) await recordDev127CompatibleArtifact({ transport, profile, intent, candidate: candidate.value.facts,
      canonical, finalized, readSource })
    const conformance = buildDev014ConsumerConformance({ appId: profile.application.id, sourceRevision: intent.sourceRevision, artifactDigest: candidate.value.facts.artifactDigest.split('@').at(-1), failSeekingEvidenceRef: canonical.ref.uri, verifiedAt: transport.now() })
    const conformanceResult = await transport.putJson(`gs://${profile.artifact.releaseBucket}/${paths.root}/dev014-consumer-conformance.json`, conformance, { bucket: profile.artifact.releaseBucket, prefix: 'receipts' })
    const prepare = await readStage(transport, paths, profile, intent, 'prepare')
    const dev013Transition = assertPreparedReleaseEvidence(prepare, profile, intent, releaseMode).readiness.dev013Transition
    const terminal = stageReceipt({ profile, intent, stage: 'terminal', previousReceiptRef: finalized.ref, facts: { result: 'RELEASED', candidateRevision: candidate.value.facts.candidateRevision, artifactDigest: candidate.value.facts.artifactDigest, databaseDisposition: migrationMode, ...([PROGRAM_ONLY_DISPOSITION, 'HISTORICAL_EVIDENCE_REUSED'].includes(migrationMode) ? { migrationEvidenceRef: migration.value.facts.migrationReceiptRef } : {}), ...(migrationMode === PROGRAM_ONLY_DISPOSITION ? { currentDatabaseReadPerformed: true } : {}), remainingHumanAction: 0, dev014ConsumerConformanceRef: conformanceResult.ref, ...(dev013Transition ? { dev013Transition } : {}) }, observedAt: transport.now() })
    const terminalResult = await transport.putJson(paths.terminal, terminal, { bucket: profile.artifact.releaseBucket, prefix: 'receipts' })
    if (profile.dataCutover?.postLiveCleanupRequired === true && prepare.value.facts?.dataCutover?.status === 'DATA_READY_FOR_CANDIDATE') {
      if (!dataCutoverConfig) fail('DATA_CUTOVER_CONFIG_REQUIRED')
      const cleanup = await executeProviderStage({
        stage: 'post-live-cleanup', config: dataCutoverConfig, releaseId: intent.releaseId, sourceRevision: intent.sourceRevision,
        input: { handoffReceiptRef: prepare.value.facts?.dataCutover?.handoffReceiptRef, terminalReceiptRef: terminalResult.ref },
        transport: dataCutoverCleanupTransport(transport, profile),
      })
      assertPostLiveCleanupReceipt(cleanup.value, dataCutoverConfig, { releaseId: intent.releaseId, sourceRevision: intent.sourceRevision })
    }
    await writeControl({ transport, paths, profile, intent, fingerprint, candidate: candidate.value.facts, state: 'FINALIZED', result: 'RELEASED', environment })
    if (dev127AppRelease) {
      const deployment = await readDeployment(transport, paths, profile, intent, intentRef, capsuleSha256)
      await executeDev127CatalogBridge({transport,profile,intentRef,deployment,paths,readSource})
    }
    return terminalResult
  }

  const released = await optionalNamedJson(transport, paths.terminal, profile)
  if (dev127AppRelease && released?.value?.facts?.result === 'RELEASED') {
    assertStage(released.value, profile, intent, 'terminal')
    fail('POST_FINALIZE_OWNER_RECOVERY_REQUIRED')
  }
  const candidate = await optionalNamedJson(transport, paths.candidate, profile)
  const entrypoint = await optionalNamedJson(transport, paths.entrypoint, profile)
  const prepare = await optionalNamedJson(transport, paths.prepare, profile)
  const migrationAdmission = await optionalMigrationAdmission(transport, paths, profile, intent)
  const migration = migrationAdmission ? null : await optionalNamedJson(transport, paths.migrate, profile)
  const repair = await readRepairStageBasis({ intent, intentRef, profile, transport, readSource, buildMigrationBundle, environment })
  const failureSignal = currentFailureSignal(environment.PDM_RELEASE_FAILURE_CODE)
  if (migration && programPolicy) await validateProgramMigration(migration, await readDeployment(transport, paths, profile, intent, intentRef, capsuleSha256))
  else if (migration && repair) await validateRepairMigration({ basis: repair, transport, paths, profile, intent, intentRef, deployment: await readDeployment(transport, paths, profile, intent, intentRef, capsuleSha256), receipt: migration })
  else if (migration && (migration.value?.schemaVersion !== 'jenfu.dev012.migration-receipt.v1' || migration.value.ownerApplicationId !== profile.application.id || migration.value.sourceRevision !== intent.sourceRevision || migration.value.manifestSha256 !== intent.migrationManifestSha256 || migration.value.status !== 'PASS' || migration.value.boundaryStatus !== 'PASS' || (profile.productionData?.required === true && migration.value.productionData?.status !== 'PASS'))) fail('MIGRATION_RECEIPT_INVALID')
  const migrationOutputUri = programPolicy ? programOnlyNativeUri(paths.migrate) : paths.migrate
  const submission = migrationAdmission || migration ? null : await optionalNamedJson(transport, migrationSubmissionIntentUri(profile, migrationOutputUri), profile)
  if (submission) {
    const deployment = await readDeployment(transport, paths, profile, intent, intentRef, capsuleSha256)
    assertMigrationSubmissionIntent(submission.value, { profile, deployment: deployment.value, outputUri: migrationOutputUri, deadlineAt: intent.deadlineAt, principalOnlyFenceRef: requiresPrincipalOnlyMigrationFence(intent) ? intent.principalOnlyFenceRef : null })
  }
  const databaseDisposition = migrationAdmission ? migrationAdmission.value.facts.disposition : migration ? programPolicy ? PROGRAM_ONLY_DISPOSITION : repair?.migrationMode ?? 'FORWARD_APPLIED' : submission ? 'UNKNOWN' : 'NOT_APPLIED'
  const migrationEvidence = migrationAdmission ? { migrationAdmissionRef: migrationAdmission.ref, migrationEvidenceRef: migrationAdmission.value.facts.migrationReceiptRef, ...(databaseDisposition === PROGRAM_ONLY_DISPOSITION ? { currentDatabaseReadPerformed: true } : {}) } : migration && programPolicy ? { migrationEvidenceRef: migration.ref, currentDatabaseReadPerformed: true } : migration && repair?.migrationMode === 'HISTORICAL_EVIDENCE_REUSED' ? { migrationEvidenceRef: migration.ref } : submission ? { migrationSubmissionIntentRef: submission.ref, ...(programPolicy ? { currentDatabaseReadPerformed: false } : {}) } : programPolicy ? { currentDatabaseReadPerformed: false } : {}
  if (candidate) assertStage(candidate.value, profile, intent, 'candidate')
  const rollbackRevision = principalOnlyRollbackRevision(intent)
  let disposition = 'PRE_ACTIVATION_ABORTED'
  let entrypointRecovery = { changed: false, result: 'NOT_REQUIRED' }
  if (exclusive && migrationAdmission) {
    const deployment = await readDeployment(transport, paths, profile, intent, intentRef, capsuleSha256)
    const drained = await drainServingRevision({ transport, profile, intent, fingerprint, image: deployment.value.artifactDigest, reverse: true })
    if (drained) {
      const old = await transport.getRevision(profile, rollbackRevision)
      if (!withinBudget(old)) fail('MAINTENANCE_HELD_ROLLBACK_CAPACITY_EXCEEDED')
      await requireDev127CompatibleRollback({ transport, profile, revision: rollbackRevision })
      await transport.setTraffic({ profile, revision: rollbackRevision, deadlineAt: intent.deadlineAt,
        expectedActive: drained.maintenance, expectedEtag: drained.etag })
      if (candidate) disposition = 'ROLLED_BACK'
    } else if (!candidate) {
      // Recovery has priority. Notices self-expire even if the Job is unreachable.
      try { await publishServiceNotice({transport,profile,intent,deployment,cancel:true}) }
      catch { process.stderr.write('SERVICE_NOTICE_CANCELLATION_UNCONFIRMED\n') }
    }
  }
  if (candidate) {
    assertStage(candidate.value, profile, intent, 'candidate')
    const facts = candidate.value.facts
    let service = await transport.getService(profile)
    if (transport.effectiveRevision(service) === facts.candidateRevision) {
      if (exclusive) fail('AIPDM_DRAIN_UNVERIFIED')
      if (workflowAuthority.executionMode === 'candidate_only') fail('CANDIDATE_ONLY_TRAFFIC_DRIFT')
      // Existing Principal-only DB-free maintenance recovery retains its own
      // exact proof/readback path; ordinary application rollback needs v2.
      if (!requiresPrincipalOnlyRuntimeAuthority(intent)) {
        await requireDev127CompatibleRollback({ transport, profile, revision: rollbackRevision })
      }
      service = await transport.setTraffic({ profile, revision: rollbackRevision, deadlineAt: intent.deadlineAt })
      disposition = 'ROLLED_BACK'
    }
    const activeRevision = transport.effectiveRevision(service)
    // The abort controller may have restored maintenance before this workflow.
    if (requiresPrincipalOnlyRuntimeAuthority(intent) && activeRevision === rollbackRevision) disposition = 'ROLLED_BACK'
    if (![intent.previousRevision, rollbackRevision].includes(activeRevision)) fail('PRINCIPAL_ONLY_ROLLBACK_BASELINE_INVALID')
    await transport.removeCandidateTag({ profile, tag: facts.tag, candidateRevision: facts.candidateRevision, expectedActiveRevision: activeRevision, deadlineAt: intent.deadlineAt })
    if (!prepare) fail('PREPARE_RECEIPT_MISSING')
    assertStage(prepare.value, profile, intent, 'prepare')
    if (entrypoint) assertStage(entrypoint.value, profile, intent, 'entrypoint')
    const restored = await transport.restoreEntrypoint({ profile, baseline: prepare.value.facts.entrypointBaseline, deadlineAt: intent.deadlineAt })
    entrypointRecovery = { changed: restored.changed, result: restored.changed ? 'BASELINE_RESTORED' : 'BASELINE_ALREADY_ACTIVE', providerOperationRef: restored.providerOperationRef }
  } else {
    const deterministicRevision = `${profile.target.serviceName}-${fingerprint.slice(0, 12)}`
    const deterministicTag = `candidate-${fingerprint.slice(0, 12)}`
    const service = await transport.getService(profile)
    const tagged = service.trafficStatuses?.find((row) => row.tag === deterministicTag)
    if (tagged) {
      const activeRevision = transport.effectiveRevision(service)
      if (![intent.previousRevision, rollbackRevision].includes(activeRevision)) fail('PRINCIPAL_ONLY_ROLLBACK_BASELINE_INVALID')
      await transport.removeCandidateTag({ profile, tag: deterministicTag, candidateRevision: deterministicRevision, expectedActiveRevision: activeRevision, deadlineAt: intent.deadlineAt })
    }
  }
  if (workflowAuthority.executionMode === 'candidate_only') await restoreCandidateControl({ transport, paths, profile, intent, fingerprint })
  const rollback = await writeStage(transport, paths, profile, intent, 'rollback', entrypoint?.ref ?? candidate?.ref ?? migrationAdmission?.ref ?? migration?.ref ?? null, { result: disposition, previousRevision: rollbackRevision, recoveryOrder: ['TRAFFIC_ROLLBACK', 'TAG_CLEANUP', 'ENTRYPOINT_BASELINE_RESTORE'], entrypointRecovery, databaseDisposition, failureSignal, ...migrationEvidence })
  const terminal = stageReceipt({ profile, intent, stage: 'terminal', previousReceiptRef: rollback.ref, facts: { result: disposition, previousRevision: rollbackRevision, entrypointRecovery, databaseDisposition, failureSignal, ...migrationEvidence }, observedAt: transport.now() })
  const terminalResult = await transport.putJson(paths.terminal, terminal, { bucket: profile.artifact.releaseBucket, prefix: 'receipts' })
  await transport.publishIncident(profile, { correlationId: `${intent.releaseId}-${environment.GITHUB_RUN_ATTEMPT ?? '1'}`, ownerApplicationId: profile.application.id, sourceLockSha256: intent.sourceLockRef.sha256, eventRef: terminalResult.ref, occurredAt: transport.now() })
  if (workflowAuthority.executionMode !== 'candidate_only') await writeControl({ transport, paths, profile, intent, fingerprint, candidate: candidate?.value?.facts ?? null, state: 'FINALIZED', result: disposition, environment })
  return terminalResult
}
