import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyProductionPath, createProductionSlicePlan, isRdPermissionDatabasePath, normalizeChangedPath } from './lib/production-slice-plan.mjs'

test('formal AI release bindings and admission regression select release controls without unknown fallback',()=>{
  const plan=createProductionSlicePlan(['scripts/lib/dev134-formal-ai-bindings.mjs','scripts/dev134-formal-ai.test.mjs'])
  assert.equal(plan.classification,'AFFECTED_SLICES')
  assert.equal(plan.gates.releaseCore,true)
  assert.equal(plan.gates.full,false)
  const fixture=createProductionSlicePlan(['scripts/lib/dev134-fixture-catalog.mjs'])
  assert.equal(fixture.gates.releaseCore,true)
  assert.equal(fixture.gates.authorization,true)
  assert.equal(fixture.gates.full,false)
})

test('DEV-134 native file/cursor transport selects application, authorization and database checks',()=>{
  const plan=createProductionSlicePlan(['src/lib/ai-upload-store.ts','src/lib/ai-upload-transport.ts','src/lib/ai-workbench-transport.ts']);
  assert.equal(plan.gates.application,true);assert.equal(plan.gates.authorization,true);assert.equal(plan.gates.database,true);
  assert.equal(plan.gates.infrastructure,false);assert.equal(plan.gates.worker,false);
});
test('DEV-134 app contract and generated catalog retain app and authorization gates', () => {
  const plan = createProductionSlicePlan(['contracts/ai-app/v1/local-workload.mjs',
    'config/ai-app/native-catalog.v1.json', 'scripts/dev134-build-ai-native-catalog.mjs'])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.authorization, true)
  assert.equal(plan.gates.releaseCore, false)
  assert.equal(createProductionSlicePlan(['contracts/ai-app/v1/unknown.mjs']).classification, 'FULL')
})

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('normalizes Windows paths before classification', () => {
  assert.equal(normalizeChangedPath('.\\src\\lib\\permissions.ts'), 'src/lib/permissions.ts')
})

test('review workspace browser checks remain in the application slice', () => {
  const plan = createProductionSlicePlan(['scripts/qc-review-workspace-layout-browser.mjs'])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.desktopUi, true)
  assert.equal(plan.gates.database, false)
  assert.equal(plan.gates.releaseCore, false)
})

test('DEV-130 isolated UI and transaction runners select application checks', () => {
  const plan = createProductionSlicePlan(['scripts/qc-dev130-browser.mjs', 'scripts/qc-dev130-postgres.mjs'])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.infrastructure, false)
  assert.equal(plan.gates.worker, false)
  assert.equal(createProductionSlicePlan(['scripts/qc-dev130-unknown.mjs']).classification, 'FULL')
})

test('DEV-129 fixed-reference native evidence stays in the application slice', () => {
  const plan = createProductionSlicePlan(['scripts/qc-dev129-reference-native.mjs'])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.infrastructure, false)
  assert.equal(plan.gates.releaseCore, false)
})

test('isolated daily fluency browser evidence belongs to application checks', () => {
  const plan = createProductionSlicePlan(['scripts/qc-daily-fluency-browser.mjs'])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.desktopUi, true)
  assert.equal(plan.gates.isolatedBuild, true)
  assert.equal(plan.gates.database, false)
  assert.equal(plan.gates.infrastructure, false)
  assert.equal(createProductionSlicePlan(['scripts/qc-unknown-browser.mjs']).classification, 'FULL')
})

test('DEV-127 reviewed administration consumer paths retain authorization and actual SQL responsibility', () => {
  const plan = createProductionSlicePlan([
    'contracts/orgmaster-administration/v1/contract-manifest.json',
    'scripts/dev127-build-role-policy-registry.mjs',
    'scripts/dev127-upgrade-role-policy.mjs',
    'scripts/dev127-consumer-contract.test.mjs',
    'scripts/dev127-consumer-postgres.mjs',
    'scripts/lib/dev127-consumer-postgres-fixture.mjs',
    'db/postgres/096_dev127_platform_super_admin_consumer.sql',
  ])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.authorization, true)
  assert.equal(plan.gates.database, true)
  assert.equal(plan.gates.worker, false)
  const ownerUpgrade = createProductionSlicePlan(['scripts/dev127-upgrade-role-policy.mjs'])
  assert.equal(ownerUpgrade.gates.authorization, true)
  assert.equal(ownerUpgrade.gates.database, true)
  const bridge = createProductionSlicePlan(['scripts/lib/dev127-catalog-release-bridge.mjs','scripts/lib/dev127-catalog-job.mjs','scripts/lib/dev127-role-policy-upgrade.mjs'])
  assert.equal(bridge.classification, 'AFFECTED_SLICES')
  assert.equal(bridge.gates.releaseCore, true)
  assert.equal(bridge.gates.authorization, true)
  assert.equal(bridge.gates.database, true)
  const local = createProductionSlicePlan(['scripts/dev127-local-owner.mjs','scripts/lib/dev127-local-owner-bridge.mjs',
    'scripts/lib/dev127-local-owner-sql.test.mjs','scripts/dev127-local-owner-postgres.test.mjs',
    'db/postgres/local/097_dev127_local_owner_alignment.sql'])
  assert.equal(local.classification, 'AFFECTED_SLICES')
  assert.equal(local.gates.authorization, true)
  assert.equal(local.gates.database, true)
  assert.equal(local.gates.worker, false)
  assert.equal(createProductionSlicePlan(['contracts/orgmaster-administration/v2/unreviewed.json']).classification, 'FULL')
})

test('DEV-126 known local runtime inputs select app checks without inventing database work', () => {
  const plan = createProductionSlicePlan(['.env.example', 'scripts/start-localhost-3000.ps1', 'scripts/qc-local-dev-entrypoint.mjs', 'scripts/dev-local-process-ownership.test.mjs', 'vitest.config.ts'])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.isolatedBuild, true)
  assert.equal(plan.gates.database, false)
  assert.equal(plan.gates.worker, false)
  assert.equal(plan.gates.localRuntime, true)
  assert.equal(createProductionSlicePlan(['scripts/start-unreviewed-runtime.ps1']).classification, 'FULL')
})

test('DEV-128 data refresh and fixed test-admin startup do not inherit product release gates', () => {
  const refresh = createProductionSlicePlan([
    '.ai-doc/specs/DEV-128-masked-local-production-snapshot.md',
    '.github/workflows/build-ai-pdm-masked-local-snapshot.yml',
    '.github/workflows/export-ai-pdm-masked-local-snapshot.yml',
    'config/release/dev128-masked-local-production-snapshot.json',
    'infra/google-cloud/dev-128-masked-local-snapshot/main.tf',
    'infra/google-cloud/dev-128-masked-local-snapshot-builder/main.tf',
    'scripts/dev128-import-masked-local-snapshot.mjs',
    'scripts/dev128-masked-local-snapshot-provider.test.mjs',
    'scripts/lib/dev128-local-snapshot-import.mjs',
  ])
  assert.equal(refresh.schemaVersion, 'aipdm.production-slice-plan.v4')
  assert.equal(refresh.classification, 'LOCAL_ONLY')
  assert.deepEqual(refresh.slices, ['documentation', 'local-data-refresh'])
  assert.equal(refresh.gates.localDataRefresh, true)
  assert.deepEqual(refresh.releasePhases, [])
  for (const gate of ['full', 'application', 'authorization', 'database', 'preview', 'recognition', 'worker', 'infrastructure', 'releaseCore', 'abortController', 'dependencyAudit', 'lint', 'dbBoundary', 'nativePostgres', 'migration', 'isolatedBuild', 'desktopUi']) {
    assert.equal(refresh.gates[gate], false, gate)
  }

  const runtime = createProductionSlicePlan([
    'scripts/start-local-test-admin.ps1',
    'scripts/qc-local-dev-entrypoint.mjs',
    'scripts/dev-local-process-ownership.test.mjs',
  ])
  assert.equal(runtime.classification, 'LOCAL_ONLY')
  assert.deepEqual(runtime.slices, ['local-runtime'])
  assert.equal(runtime.gates.localRuntime, true)
  assert.deepEqual(runtime.releasePhases, [])
  for (const gate of ['full', 'application', 'authorization', 'database', 'preview', 'recognition', 'worker', 'infrastructure', 'releaseCore', 'abortController', 'dependencyAudit', 'lint', 'dbBoundary', 'nativePostgres', 'migration', 'isolatedBuild', 'desktopUi']) {
    assert.equal(runtime.gates[gate], false, gate)
  }
})

test('documentation-only changes keep product gates closed', () => {
  const plan = createProductionSlicePlan(['AGENTS.md', '.ai-doc/documentation_map.md'])
  assert.equal(plan.classification, 'DOCUMENTATION_ONLY')
  assert.equal(plan.gates.planner, true)
  assert.equal(plan.gates.application, false)
  assert.equal(plan.gates.worker, false)
  assert.equal(plan.gates.database, false)
  assert.deepEqual(plan.releasePhases, [])
  assert.deepEqual(plan.evidenceRequirements, ['documentation-contract'])
})

test('shared daily entry keeps local, auth, app and planner checks without unrelated infrastructure', () => {
  assert.deepEqual(classifyProductionPath('scripts/start-local-daily.mjs'), ['local-runtime'])
  assert.deepEqual(classifyProductionPath('scripts/dev021-integration/synthetic-http-session.mjs'), ['application', 'authorization'])
  assert.deepEqual(classifyProductionPath('scripts/dev021-integration/synthetic-http-session.node-test.mjs'), ['application', 'authorization'])
  assert.deepEqual(classifyProductionPath('scripts/dev021-integration/synthetic-http-window.mjs'), ['application'])
  const plan = createProductionSlicePlan([
    'scripts/start-local-daily.mjs',
    'scripts/start-localhost-3000.ps1',
    'scripts/qc-local-dev-entrypoint.mjs',
    'src/lib/local-sandbox-principal-runtime.ts',
    'src/lib/local-sandbox-parallel-cookies.test.ts',
    'package.json',
    'scripts/lib/production-slice-plan.mjs',
    'scripts/production-slice-plan.test.mjs',
  ])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  for (const gate of ['localRuntime', 'authorization', 'application', 'isolatedBuild', 'releaseCore', 'dependencyAudit']) {
    assert.equal(plan.gates[gate], true, gate)
  }
  for (const gate of ['full', 'database', 'infrastructure', 'preview', 'worker']) {
    assert.equal(plan.gates[gate], false, gate)
  }
  assert.equal(createProductionSlicePlan(['scripts/start-local-daily-helper.mjs']).classification, 'FULL')
})

test('RD catalog and migration route their explicit responsibilities without worker history', () => {
  const plan = createProductionSlicePlan([
    'config/access-control/jenfu-role-catalog.v7.json',
    'db/postgres/085_dev121_principal_role_catalog_v7.sql',
    'src/lib/jenfu-rd-capabilities.ts',
  ])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.authorization, true)
  assert.equal(plan.gates.database, true)
  assert.equal(plan.gates.migration, true)
  assert.equal(plan.gates.nativePostgres, true)
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.worker, false)
  assert.equal(plan.gates.preview, false)
  assert.equal(plan.gates.releaseCore, false)
  assert.ok(plan.releasePhases.includes('migrate-if-needed'))
})

test('RD database regressions are selected only for the RD permission evidence boundary', () => {
  assert.equal(isRdPermissionDatabasePath('db/postgres/085_dev121_principal_role_catalog_v7.sql'), true)
  assert.equal(isRdPermissionDatabasePath('scripts/lib/dev122-applied-migration-continuation.mjs'), true)
  assert.equal(isRdPermissionDatabasePath('scripts/dev122-rd-permission-ledger-readback.test.mjs'), true)
  assert.equal(isRdPermissionDatabasePath('db/postgres/086_unrelated_business_feature.sql'), false)
})

test('authorization-only changes do not imply database or migration work', () => {
  const plan = createProductionSlicePlan(['config/access-control/jenfu-role-catalog.v7.json'])
  assert.equal(plan.gates.authorization, true)
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.database, false)
  assert.equal(plan.gates.dbBoundary, false)
  assert.equal(plan.gates.nativePostgres, false)
  assert.equal(plan.gates.migration, false)
  assert.deepEqual(plan.releasePhases, ['preflight', 'build', 'candidate-smoke', 'activate-readback'])
  assert.deepEqual(plan.evidenceRequirements, ['actor-grant-allow-deny'])
})

test('DEV-123 editor and contract files select their authorization responsibility without unknown fallback', () => {
  for (const file of ['src/lib/role-policy-service.ts', 'src/components/access-governance/role-capability-settings.tsx',
    'src/app/api/settings/access/role-policies/drafts/route.ts', 'scripts/dev123-build-role-policy-registry.mjs',
    'scripts/dev123-role-policy-contract.test.mjs']) {
    const plan = createProductionSlicePlan([file])
    assert.equal(plan.gates.authorization, true, file)
    assert.equal(plan.gates.full, false, file)
  }
  const release = createProductionSlicePlan(['scripts/dev123-role-policy-release-contract.test.mjs'])
  assert.equal(release.gates.releaseCore, true)
  assert.equal(release.gates.full, false)
})

test('PDF preview remains independent from worker and authorization gates', () => {
  const plan = createProductionSlicePlan(['src/components/pdf-document-viewport.tsx'])
  assert.equal(plan.gates.preview, true)
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.worker, false)
  assert.equal(plan.gates.authorization, false)
  assert.equal(plan.gates.database, false)
  assert.equal(plan.gates.desktopUi, true)
  assert.equal(plan.gates.migration, false)
  assert.deepEqual(plan.evidenceRequirements, ['version-bytes-desktop'])
})

test('recognition Principal paths stay within the recognition authorization contract', () => {
  const plan = createProductionSlicePlan([
    'src/app/api/numbering/recognition-sessions/route.ts',
    'src/app/api/numbering/recognition-sessions/[sessionId]/reruns/route.ts',
    'src/lib/drawing-recognition.ts',
    'src/lib/repositories/drawing-recognition-async-repository.ts',
    'src/lib/repositories/drawing-recognition-async-repository.principal-provenance.test.ts',
    'src/lib/drawing-recognition-browser-baseline.test.ts',
  ])
  assert.deepEqual(plan.slices, ['application', 'database', 'recognition'])
  assert.equal(plan.gates.authorization, false)
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.database, true)
  assert.equal(plan.gates.recognition, true)

  const mixed = createProductionSlicePlan([
    'src/app/api/numbering/recognition-sessions/route.ts',
    'config/access-control/jenfu-role-catalog.v7.json',
  ])
  assert.equal(mixed.gates.recognition, true)
  assert.equal(mixed.gates.authorization, true)

  const unreviewed = createProductionSlicePlan([
    'src/app/api/numbering/recognition-sessions/new-sensitive-route.ts',
  ])
  assert.equal(unreviewed.gates.recognition, true)
  assert.equal(unreviewed.gates.authorization, true)

  const browserReal = createProductionSlicePlan(['scripts/qc-dev-110-browser-real.mjs'])
  assert.equal(browserReal.classification, 'AFFECTED_SLICES')
  assert.deepEqual(browserReal.slices, ['recognition'])
  assert.equal(browserReal.gates.full, false)
  assert.equal(browserReal.gates.recognition, true)
  assert.equal(browserReal.gates.worker, false)
})

test('the runtime slice checker selects application authorization without unrelated history', () => {
  const plan = createProductionSlicePlan(['scripts/qc-pdm-production-slice-numbering-draft.mjs'])
  assert.deepEqual(plan.slices, ['application', 'authorization'])
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.authorization, true)
  for (const gate of ['full', 'database', 'migration', 'worker', 'releaseCore']) {
    assert.equal(plan.gates[gate], false, gate)
  }
  // This is one known product checker, not a wildcard exemption for scripts.
  assert.equal(createProductionSlicePlan(['scripts/qc-pdm-production-slice-unknown.mjs']).gates.full, true)
})

test('worker source selects worker evidence without unrelated app build', () => {
  const plan = createProductionSlicePlan(['scripts/solidworks-document-manager-credential-probe.cs'])
  assert.equal(plan.gates.worker, true)
  assert.equal(plan.gates.releaseCore, false)
  assert.equal(plan.gates.application, false)
  assert.equal(plan.gates.database, false)
})

test('DEV-125 Windows package source selects the worker boundary without unknown fallback', () => {
  for (const file of [
    'windows-service/service/service.mjs',
    'windows-service/installer/AI-PDM-Windows-Setup.nsi',
    'worker-downloads/windows-service/.gitkeep',
    'scripts/build-dev125-windows-installer.ps1',
    'scripts/dev125-verify-windows-installer-artifact.mjs',
    'scripts/dev125-windows-installer-artifact.test.mjs',
    'scripts/dev125-production-slice-windows-service.test.mjs',
    'scripts/lib/dev125-windows-installer-artifact.mjs',
    'scripts/dev125-windows-service-contract.test.mjs',
  ]) {
    const plan = createProductionSlicePlan([file])
    assert.equal(plan.classification, 'AFFECTED_SLICES', file)
    assert.equal(plan.gates.worker, true, file)
    assert.equal(plan.gates.full, false, file)
  }
})

test('shared release control selects its own safety boundary without unrelated product gates', () => {
  for (const file of [
    '.github/workflows/ci.yml',
    'scripts/plan-production-slice.mjs',
    'scripts/lib/dev121-owner-release-proof.mjs',
    'scripts/dev125-windows-installer-evidence.test.mjs',
    'scripts/lib/dev121-preactivation-abort-continuation.mjs',
    'scripts/dev121-principal-owner-recovery.test.mjs',
    'scripts/dev122-applied-continuation-capsule-refresh.mjs',
  ]) {
    const plan = createProductionSlicePlan([file])
    assert.equal(plan.classification, 'AFFECTED_SLICES', file)
    assert.deepEqual(plan.slices, ['release-control'], file)
    assert.equal(plan.gates.releaseCore, true, file)
    for (const gate of ['application', 'authorization', 'database', 'preview', 'recognition', 'worker', 'infrastructure', 'abortController', 'dependencyAudit', 'lint', 'dbBoundary', 'nativePostgres', 'migration', 'isolatedBuild', 'desktopUi']) {
      assert.equal(plan.gates[gate], false, `${file}:${gate}`)
    }
  }
})

test('RD retry release-state changes do not inherit unrelated product gates', () => {
  const plan = createProductionSlicePlan([
    '.ai-doc/dev_task.md',
    '.ai-doc/specs/DEV-122-ai-pdm-internal-function-issues.md',
    'scripts/dev121-principal-owner-recovery.test.mjs',
    'scripts/dev122-applied-continuation-capsule-refresh.test.mjs',
    'scripts/lib/dev012-owner-prerequisite-producer.mjs',
    'scripts/lib/dev012-owner-stage-executor.mjs',
    'scripts/lib/dev121-preactivation-abort-continuation.mjs',
    'scripts/lib/dev122-applied-continuation-capsule-refresh.mjs',
  ])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.deepEqual(plan.slices, ['documentation', 'release-control'])
  assert.equal(plan.gates.releaseCore, true)
  for (const gate of ['full', 'application', 'authorization', 'database', 'preview', 'recognition', 'worker', 'infrastructure', 'abortController', 'dependencyAudit', 'lint', 'dbBoundary', 'nativePostgres', 'migration', 'isolatedBuild', 'desktopUi']) {
    assert.equal(plan.gates[gate], false, gate)
  }
  assert.deepEqual(plan.evidenceRequirements, ['source-image-revision-traffic-rollback'])
})

test('only unknown paths retain the cross-product full fallback', () => {
  const plan = createProductionSlicePlan(['scripts/unclassified-new-control.mjs'])
  assert.equal(plan.classification, 'FULL')
  assert.ok(Object.entries(plan.gates).filter(([gate]) => gate !== 'documentation').every(([, enabled]) => enabled))
})

test('abort, dependency and build gates follow their own changed responsibility', () => {
  const abort = createProductionSlicePlan(['tools/dev-117/abort-controller/server.mjs'])
  assert.equal(abort.gates.releaseCore, true)
  assert.equal(abort.gates.abortController, true)
  assert.equal(abort.gates.application, false)
  const dependency = createProductionSlicePlan(['package-lock.json'])
  assert.equal(dependency.gates.releaseCore, true)
  assert.equal(dependency.gates.application, true)
  assert.equal(dependency.gates.dependencyAudit, true)
  assert.equal(dependency.gates.isolatedBuild, true)
})

test('required CI does not couple release control to unrelated product gates', () => {
  const source = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8')
  assert.match(source, /- name: Build and verify DEV-125 Windows installer\s+if: steps\.slice\.outputs\.worker == 'true'/u)
  assert.match(source, /- name: Upload DEV-125 Windows installer evidence\s+if: steps\.slice\.outputs\.worker == 'true'/u)
  assert.match(source, /Reject high or critical production dependency findings[\s\S]*?if: steps\.slice\.outputs\.dependency_audit == 'true'/u)
  assert.match(source, /- name: Lint\s+if: steps\.slice\.outputs\.lint == 'true'/u)
  assert.match(source, /- name: Verify release and infrastructure slice\s+if: steps\.slice\.outputs\.infrastructure == 'true'/u)
  assert.match(source, /- name: Verify shared release package contracts\s+if: steps\.slice\.outputs\.infrastructure == 'true'/u)
  assert.match(source, /- name: Verify abort controller\s+if: steps\.slice\.outputs\.abort_controller == 'true'/u)
  assert.match(source, /- name: Verify DEV-128 bounded data refresh\s+if: steps\.slice\.outputs\.local_data_refresh == 'true'[\s\S]*?npm run test:dev128:masked-local-snapshot/u)
  assert.match(source, /- name: Verify fixed local test-admin runtime\s+if: steps\.slice\.outputs\.local_runtime == 'true'[\s\S]*?npm run qc:local-dev-entrypoint[\s\S]*?npm run test:local-test-admin/u)
  assert.doesNotMatch(source.match(/- name: Verify release and infrastructure slice[\s\S]*?- name: Verify application and authorization slice/u)?.[0] ?? '', /test:dev128:masked-local-snapshot/u)
  const runner = fs.readFileSync(path.join(root, 'scripts/run-production-slice-tests.mjs'), 'utf8')
  assert.match(runner, /if \(plan\.gates\.releaseCore\) groups\.push/u)
  assert.doesNotMatch(runner, /profile === 'owner' \|\| plan\.gates\.releaseCore/u)
  assert.match(source, /steps\.slice\.outputs\.database == 'true'/u)
  assert.match(source, /- name: Verify DEV-121 frozen login and original job PostgreSQL authority[\s\S]*?steps\.slice\.outputs\.database == 'true' && steps\.slice\.outputs\.authorization == 'true'[\s\S]*?node --test --test-concurrency=1 scripts\/dev121-login-snapshot-postgres\.mjs scripts\/qc-dev121-job-original-login-postgres\.mjs/u)

  assert.match(runner, /const RD_PERMISSION_DATABASE_TESTS = \[[\s\S]*dev122-rd-permission-ledger-readback\.test\.mjs[\s\S]*dev122-applied-migration-continuation\.test\.mjs/u)
  assert.match(runner, /plan\.files\.some\(isRdPermissionDatabasePath\)/u)
})

test('removing the generated Next declaration selects application and build checks', () => {
  const plan = createProductionSlicePlan(['next-env.d.ts'])
  assert.deepEqual(plan.slices, ['application'])
  assert.equal(plan.gates.isolatedBuild, true)
  assert.equal(plan.gates.full, false)
})

test('runtime-copied management policy is application input, not docs-only', () => {
  const plan = createProductionSlicePlan(['.ai-doc/reference/pdm-management-policy-draft.md'])
  assert.equal(plan.gates.application, true)
  assert.equal(plan.classification, 'AFFECTED_SLICES')
})

test('DEV-122 self-use acceptance keeps 7/29 while exposing four focused capabilities', () => {
  const acceptance = JSON.parse(fs.readFileSync(path.join(root, '.ai-doc/specs/DEV-122-self-use-acceptance.v1.json'), 'utf8'))
  assert.equal(acceptance.originalAcceptance.isActiveAcceptanceDenominator, true)
  assert.equal(acceptance.originalAcceptance.issues, 7)
  assert.equal(acceptance.originalAcceptance.groups, 29)
  assert.equal(acceptance.capabilitiesDoNotReplaceOriginalDenominator, true)
  assert.equal(acceptance.activeCapabilities.length, 4)
  assert.equal(acceptance.activeCapabilities.flatMap(capability => capability.caseIds).length, 11)
  assert.equal(acceptance.gatePolicy.authorizationImpliesDatabase, false)
})

test('required CI owns affected-slice validation and protected workflows reuse exact results', () => {
  for (const file of [
    '.github/workflows/deploy-ai-pdm-independent-production.yml',
    '.github/workflows/deploy-ai-pdm-principal-migrations-production.yml',
  ]) {
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    assert.doesNotMatch(source, /test:production-slice:affected/u, file)
    assert.doesNotMatch(source, /npm run test:dev-117:continuous/u, file)
    assert.match(source, /checks: read/u, file)
    assert.match(source, /dev012-verify-official-source\.mjs/u, file)
    assert.match(source, /fetch-depth: 0/u, file)
  }
})

test('planner requests AI COO review for the second failure without adding a release gate', () => {
  const plan = createProductionSlicePlan(['scripts/lib/dev117-ai-pdm-continuous-release.mjs'], {
    failureHistory: [{ code: 'OPENSWX_SOURCE_JOIN_INVALID' }],
    currentFailureCode: 'CHAIN_SOURCE_HASH_MISMATCH',
  })
  assert.deepEqual(plan.failurePolicy, {
    family: 'SOURCE_LINEAGE',
    occurrences: 2,
    limit: 2,
    action: 'TRIGGER_AI_COO_REVIEW',
  })
})

test('DEV-105 recognition contract runner selects its affected responsibility', () => {
  const plan = createProductionSlicePlan(['scripts/qc-dev-105-contract.mjs'])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  assert.equal(plan.gates.application, true)
  assert.equal(plan.gates.recognition, true)
  assert.equal(plan.gates.database, false)
  assert.equal(plan.gates.releaseCore, false)
})

test('reviewed recognition configuration and revision browser inputs keep their real scope', () => {
  const config = createProductionSlicePlan(['config/drawing-ocr-field-priorities.json'])
  assert.equal(config.classification, 'AFFECTED_SLICES')
  assert.equal(config.gates.recognition, true)
  assert.equal(config.gates.application, true)
  const browser = createProductionSlicePlan(['scripts/qc-dev-082-browser.mjs'])
  assert.equal(browser.classification, 'AFFECTED_SLICES')
  assert.equal(browser.gates.application, true)
  assert.equal(browser.gates.database, false)
  assert.equal(createProductionSlicePlan(['config/unknown-ocr-policy.json']).classification, 'FULL')
})
test('retired local sandbox dispatcher and its contract stay local', () => {
  for (const file of ['scripts/local-sandbox-client.mjs','scripts/local-sandbox-client.test.mjs']) {
    const plan = createProductionSlicePlan([file])
    assert.equal(plan.classification, 'LOCAL_ONLY')
    assert.equal(plan.gates.localRuntime, true)
    assert.equal(plan.gates.database, false)
    assert.equal(plan.gates.releaseCore, false)
  }
})

test('DEV-132 signed API fixture selects its login, database and application checks', () => {
  const plan = createProductionSlicePlan(['scripts/lib/dev132-api-acceptance.mjs'])
  assert.equal(plan.classification, 'AFFECTED_SLICES')
  for (const gate of ['database', 'application', 'authorization']) assert.equal(plan.gates[gate], true)
})
