#!/usr/bin/env node
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { DEV127_OPERATION } from './lib/dev127-role-policy-upgrade.mjs'
import { runDev127CatalogJob } from './lib/dev127-catalog-job.mjs'
import {
  assertMigrationBundle, NOTICE_OPERATION, noticePaths, assertStageReceipt,
  assertRunnerTarget,
  canonicalize,
  executeProductionMigration,
  metadataAccessToken,
  parseGsUri,
  parseRunnerArgs,
  publishGcsJson,
  readGcsObject,
  sha256,
} from './lib/dev012-production-migration-runner.mjs'
import {
  assertPrincipalOnlyMigrationFence,
  assertPrincipalOnlyMigrationWritersAbsent,
  readPrincipalOnlyServiceV2,
  requiresPrincipalOnlyMigrationFence,
  PRINCIPAL_ONLY_MIGRATION_ORDERS,
} from './lib/dev121-migration-fence.mjs'

import {
  UNLINKED_PROFILE_CLEANUP_PREFIX,
  assertUnlinkedProfileCleanupBundleBinding,
  readUnlinkedProfileCleanupOperation,
  executeUnlinkedProfileCleanup,
  unlinkedProfileCleanupReceipt,
} from './lib/dev121-unlinked-profile-cleanup.mjs'
const FENCE_PREFIX = 'receipts/releases/DEV121-PRINCIPAL-ONLY-MIGRATION-FENCE'

export const TARGET = Object.freeze({
  ownerApplicationId: 'ai-pdm',
  releaseBucket: 'jenfu-platform-prod-aipdm-release',
  job: 'ai-pdm-prod-migration-runner',
  login: 'aipdm-prod-migrator@jenfu-platform-prod.iam',
  ledger: 'ai_pdm_core.schema_migrations',
  baselineCount: 15,
  minimumLedgerCount: 0,
  allowFreshLedgerBootstrap: true,
  migratorRole: 'jenfu_ai_pdm_migrator',
  runtimeRole: 'jenfu_ai_pdm_runtime',
  coreSchema: 'ai_pdm_core',
  siblingCoreSchemas: ['orgmaster_core', 'platform_core'],
})

export function databaseOptions(environment, token, database = 'jenfu_prod') {
  return {
    host: environment.POSTGRES_SOCKET,
    database,
    user: environment.POSTGRES_IAM_LOGIN,
    password: token,
    ssl: false,
    application_name: 'dev012-ai-pdm-production-migrator',
    connectionTimeoutMillis: 10_000,
    query_timeout: 35_000,
    statement_timeout: 30_000,
  }
}

async function runPermissionStateReadback({ argv, environment, fetchImpl, Client }) {
  const {
    RD_PERMISSION_STATE_PREFIX,
    RD_PERMISSION_STATE_RECEIPT_PREFIX,
    assertPermissionStateOperation,
    assertPermissionStateTarget,
    buildPermissionStateReceipt,
    parsePermissionStateArgs,
    readPermissionState,
  } = await import('./lib/dev122-rd-permission-state-readback.mjs')
  const args = parsePermissionStateArgs(argv)
  assertRunnerTarget(environment, TARGET)
  assertPermissionStateTarget(environment)
  if (environment.PDM_SOURCE_REVISION !== args.sourceRevision) throw new Error('RD_PERMISSION_STATE_SOURCE_REVISION_MISMATCH')
  parseGsUri(args.operationRef, TARGET.releaseBucket, RD_PERMISSION_STATE_PREFIX)
  parseGsUri(args.outputRef, TARGET.releaseBucket, RD_PERMISSION_STATE_RECEIPT_PREFIX)
  const token = await metadataAccessToken(fetchImpl)
  const object = await readGcsObject({ uri: args.operationRef, expectedBucket: TARGET.releaseBucket,
    expectedPrefix: RD_PERMISSION_STATE_PREFIX, token, fetchImpl })
  let raw
  try { raw = JSON.parse(object.bytes.toString('utf8')) } catch { throw new Error('RD_PERMISSION_STATE_OPERATION_JSON_INVALID') }
  const operation = assertPermissionStateOperation(raw, { bytes: object.bytes,
    operationSha256: args.operationSha256, sourceRevision: args.sourceRevision })
  const database = new Client(databaseOptions(environment, token))
  await database.connect()
  try {
    const state = await readPermissionState(database, operation)
    const receipt = buildPermissionStateReceipt({ operation,
      operationRef: { uri: args.operationRef, sha256: args.operationSha256, generation: object.generation },
      outputRef: args.outputRef, observedAt: new Date().toISOString(), state })
    const publication = await publishGcsJson({ uri: args.outputRef,
      expectedBucket: TARGET.releaseBucket, expectedPrefix: RD_PERMISSION_STATE_RECEIPT_PREFIX,
      value: receipt, token, fetchImpl })
    return { ...receipt, outputGeneration: publication.generation, outputSha256: publication.sha256 }
  } finally {
    await database.end()
  }
}

export async function applyNotice(database, {owner, phase, revision}) {
  await database.query('BEGIN')
  try {
    await database.query('SET LOCAL ROLE jenfu_ai_pdm_migrator')
    const rows = await database.query(phase === 'schedule' ? `
      INSERT INTO ai_pdm_core.service_notice AS n(owner_digest,event_id,revision,starts_at,updated_at,expires_at)
      SELECT $1,gen_random_uuid(),1,t+interval '100 seconds',t,t+interval '100 seconds'
      FROM (SELECT statement_timestamp() AS t) AS times
      ON CONFLICT(singleton) DO UPDATE SET owner_digest=excluded.owner_digest,event_id=excluded.event_id,
        revision=1,starts_at=excluded.starts_at,updated_at=excluded.updated_at,expires_at=excluded.expires_at,cancelled=false
      WHERE n.owner_digest<>excluded.owner_digest AND (n.cancelled OR n.expires_at<=statement_timestamp())
      RETURNING revision, starts_at, cancelled` : `
      UPDATE ai_pdm_core.service_notice SET revision=revision+1,updated_at=statement_timestamp(),cancelled=$3,
        starts_at=statement_timestamp()+interval '100 seconds',expires_at=statement_timestamp()+interval '100 seconds'
      WHERE owner_digest=$1 AND revision=$2 AND NOT cancelled AND ($3 OR expires_at>statement_timestamp())
      RETURNING revision, starts_at, cancelled`,
    phase === 'schedule' ? [owner] : [owner,revision,phase === 'cancel'])
    if (rows.rowCount !== 1) throw new Error('SERVICE_NOTICE_CONFLICT')
    await database.query('COMMIT')
    return {revision:rows.rows[0].revision, startsAt:rows.rows[0].starts_at.toISOString(), cancelled:rows.rows[0].cancelled}
  } catch (error) { await database.query('ROLLBACK').catch(() => {}); throw error }
}

async function runNoticeJob({value, object, args, environment, token, fetchImpl, Client}) {
  const paths = noticePaths(value)
  if (paths.input !== args.bundleRef || paths.output !== args.outputRef || value.sourceRevision !== args.sourceRevision ||
      sha256(object.bytes) !== args.bundleSha256 || environment.CLOUD_RUN_TASK_INDEX !== '0' ||
      environment.CLOUD_RUN_TASK_ATTEMPT !== '0') throw new Error('SERVICE_NOTICE_JOB_INVALID')
  const read = async name => {
    const file = await readGcsObject({uri:paths.root+'/'+name+'.json',expectedBucket:paths.bucket,expectedPrefix:'receipts/releases',token,fetchImpl})
    return { value:JSON.parse(file.bytes.toString('utf8')), sha256:sha256(file.bytes) }
  }
  const [deployment, admission] = await Promise.all([read('deployment-capsule'),read('migration-admission')])
  assertStageReceipt(admission.value, {ownerApplicationId:'ai-pdm', releaseId:value.releaseId, sourceRevision:value.sourceRevision, stage:'migrate'})
  if (deployment.value.releaseIntentSha256 !== value.owner || deployment.value.ownerApplicationId !== 'ai-pdm' ||
      deployment.value.sourceRevision !== value.sourceRevision || deployment.value.migrationRunnerSourceRevision !== environment.PDM_SOURCE_REVISION ||
      admission.value.previousReceiptRef?.uri !== paths.root+'/deployment-capsule.json' || admission.value.previousReceiptRef.sha256 !== deployment.sha256 ||
      !(Date.parse(deployment.value.deadlineAt) > Date.now() + (value.phase === 'cancel' ? 0 : 100000)))
    throw new Error('SERVICE_NOTICE_ADMISSION_INVALID')
  const db = new Client(databaseOptions(environment, token))
  await db.connect()
  let state
  try { state = await applyNotice(db, value) } finally { await db.end() }
  const receipt = { ...value, state }
  await publishGcsJson({uri:paths.output,expectedBucket:paths.bucket,expectedPrefix:'receipts',value:receipt,token,fetchImpl})
  return receipt
}

export async function runMain({ argv = process.argv.slice(2), environment = process.env, fetchImpl = fetch, Client = pg.Client } = {}) {
  if (argv[0] === '--permission-operation-ref') return runPermissionStateReadback({ argv, environment, fetchImpl, Client })
  const args = parseRunnerArgs(argv)
  assertRunnerTarget(environment, TARGET)
  parseGsUri(args.bundleRef, TARGET.releaseBucket, 'source/migration-bundles')
  parseGsUri(args.outputRef, TARGET.releaseBucket, 'receipts')
  const token = await metadataAccessToken(fetchImpl)
  const object = await readGcsObject({ uri: args.bundleRef, expectedBucket: TARGET.releaseBucket, expectedPrefix: 'source/migration-bundles', token, fetchImpl })
  let value
  try { value = JSON.parse(object.bytes.toString('utf8')) } catch { throw new Error('MIGRATION_BUNDLE_JSON_INVALID') }
  if (value?.schemaVersion === DEV127_OPERATION) return runDev127CatalogJob({value,object,args,environment,token,fetchImpl,Client,databaseOptions})
  if (value?.schemaVersion === NOTICE_OPERATION)
    return runNoticeJob({ value, object, args, environment, token, fetchImpl, Client })
  const bundle = assertMigrationBundle(value, { target: TARGET, sourceRevision: args.sourceRevision, bundleSha256: args.bundleSha256, bytes: object.bytes })
  const cleanupEntry = assertUnlinkedProfileCleanupBundleBinding(bundle)
  const cleanup = cleanupEntry ? await readUnlinkedProfileCleanupOperation({
    ref: bundle.unlinkedProfileCleanupRef, sourceRevision: args.sourceRevision,
    migrationSourceSha256: cleanupEntry.sourceSha256,
    readObject: ref => readGcsObject({ uri: ref.uri, expectedBucket: TARGET.releaseBucket,
      expectedPrefix: UNLINKED_PROFILE_CLEANUP_PREFIX, expectedGeneration: ref.generation, token, fetchImpl }),
  }) : null
  const database = new Client(databaseOptions(environment, token))
  await database.connect()
  try {
    let principalOnlyFence = null
    let cleanupResult = null
    const receipt = await executeProductionMigration({
      bundle,
      database,
      target: TARGET,
      sourceRevision: args.sourceRevision,
      beforePending: async (pending) => {
        const entries = pending.filter(requiresPrincipalOnlyMigrationFence)
        if (!entries.length) return
        if (entries.some(entry => entry.order !== PRINCIPAL_ONLY_MIGRATION_ORDERS[entry.path]) || !environment.DEV121_MIGRATION_FENCE_REF ||
          !/^[a-f0-9]{64}$/u.test(environment.DEV121_MIGRATION_FENCE_SHA256 ?? '')) {
          throw new Error('DEV121_MIGRATION_073_FENCE_REQUIRED')
        }
        const fenceRef = environment.DEV121_MIGRATION_FENCE_REF
        parseGsUri(fenceRef, TARGET.releaseBucket, FENCE_PREFIX)
        const fenceObject = await readGcsObject({ uri: fenceRef,
          expectedBucket: TARGET.releaseBucket, expectedPrefix: FENCE_PREFIX,
          token, fetchImpl })
        let proof
        try { proof = JSON.parse(fenceObject.bytes.toString('utf8')) }
        catch { throw new Error('DEV121_MIGRATION_073_FENCE_INVALID') }
        const service = await readPrincipalOnlyServiceV2(token, fetchImpl)
        const state = assertPrincipalOnlyMigrationFence({ proof,
          bytes: fenceObject.bytes,
          expectedSha256: environment.DEV121_MIGRATION_FENCE_SHA256,
          service, observedAt: new Date().toISOString() })
        const writers = await assertPrincipalOnlyMigrationWritersAbsent(database)
        principalOnlyFence = { ref: fenceRef, sha256: sha256(fenceObject.bytes),
          generation: fenceObject.generation, ...state, ...writers }
      },
      afterEntry: async entry => {
        if (cleanup && entry.path === cleanupEntry.path) {
          cleanupResult = await executeUnlinkedProfileCleanup({ database, operation: cleanup })
        }
      },
      afterPending: async () => {
        if (!cleanup || cleanupResult) return
        await database.query('BEGIN')
        try {
          cleanupResult = await executeUnlinkedProfileCleanup({ database, operation: cleanup })
          await database.query('COMMIT')
        } catch (error) {
          await database.query('ROLLBACK').catch(() => undefined)
          throw error
        }
      },
      denyDatabaseConnect: async (databaseName) => {
        const denied = new Client(databaseOptions(environment, token, databaseName))
        try {
          await denied.connect()
          return false
        } catch {
          return true
        } finally {
          await denied.end().catch(() => undefined)
        }
      },
    })
    const receiptCore = { ...receipt }
    delete receiptCore.receiptSha256
    if (principalOnlyFence) receiptCore.principalOnlyFence = principalOnlyFence
    if (cleanup) receiptCore.unlinkedProfileCleanup = unlinkedProfileCleanupReceipt(cleanup, cleanupResult)
    const publishedReceipt = { ...receiptCore,
      receiptSha256: sha256(canonicalize(receiptCore)) }
    const publication = await publishGcsJson({ uri: args.outputRef, expectedBucket: TARGET.releaseBucket, expectedPrefix: 'receipts', value: publishedReceipt, token, fetchImpl })
    return { ...publishedReceipt, outputRef: args.outputRef, outputGeneration: publication.generation, outputSha256: publication.sha256 }
  } finally {
    await database.end()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runMain().then((value) => {
    const summary = value.schemaVersion === 'ai-pdm.role-policy-catalog-upgrade-receipt.v1'
      ? {schemaVersion:value.schemaVersion,phase:value.phase,state:value.state,commandId:value.commandId,
        sourceRevision:value.sourceRevision,outputRef:value.outputRef,outputGeneration:value.outputGeneration,outputSha256:value.outputSha256}
      : value.unlinkedProfileCleanup
      ? { status: value.status, ownerApplicationId: value.ownerApplicationId, sourceRevision: value.sourceRevision,
        outputRef: value.outputRef, outputGeneration: value.outputGeneration, outputSha256: value.outputSha256, receiptSha256: value.receiptSha256 }
      : value
    process.stdout.write(`${JSON.stringify(summary)}\n`)
  }).catch((error) => {
    process.stderr.write(`${error.code || error.message}\n`)
    process.exitCode = 1
  })
}
