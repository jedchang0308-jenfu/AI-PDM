import { execFileSync } from 'node:child_process'
import { evaluateRepeatedFailure } from './dev117-release-control-policy.mjs'

const SLICE_ORDER = Object.freeze([
  'documentation',
  'local-data-refresh',
  'local-runtime',
  'application',
  'authorization',
  'database',
  'preview',
  'recognition',
  'worker',
  'infrastructure',
  'release-control',
  'unknown',
])

// DEV-128 is a bounded production-read/local-import lane. Its own tests cover
// exact workflow binding, no-overrides execution, credential exclusion,
// encrypted transfer and fail-closed local readback. It does not change the
// serving application, release adapter, worker, preview or recognition paths.
const LOCAL_DATA_REFRESH = [
  /^\.github\/workflows\/(?:build|export)-ai-pdm-masked-local-snapshot\.yml$/u,
  /^config\/release\/dev128-masked-local-production-(?:catalog-shape|snapshot)\.json$/u,
  /^infra\/google-cloud\/dev-128-masked-local-snapshot(?:-builder)?\//u,
  /^scripts\/(?:lib\/)?dev128-(?:freeze-catalog-shape|import-masked-local-snapshot|local-snapshot-import|masked-local-snapshot|prepare-local-masked-snapshot)(?:\.|-)/u,
]

// These files select and verify the shared daily controller or the retained
// loopback-only development profile. They never enter a production image.
const LOCAL_RUNTIME = [
  /^scripts\/local-sandbox-client(?:\.test)?\.mjs$/u,
  /^scripts\/(?:install-local-parser-schema|local-parser)\.mjs$/u,
  /^scripts\/dev021-local-data-service\.mjs$/u,
  /^tools\/local-dev\/jenfu-local-data-service-1\.0\.1\.tgz$/u,
  /^scripts\/start-local-daily\.mjs$/u,
  /^scripts\/start-local-test-admin\.ps1$/u,
  /^scripts\/qc-local-dev-entrypoint\.mjs$/u,
  /^scripts\/dev-local-process-ownership\.test\.mjs$/u,
]

const RELEASE_CONTROL = [
  /^scripts\/lib\/dev127-(?:catalog-|role-policy-upgrade)(?:.*)\.mjs$/u,
  /^scripts\/(?:lib\/)?dev127-role-policy-release-gate(?:\.|-)/u,
  /^\.github\/workflows\//u,
  /^(?:Dockerfile|\.dockerignore|\.gitattributes|\.gitignore|package(?:-lock)?\.json)$/u,
  /^config\/release\//u,
  /^tools\/dev-117\//u,
  /^infra\/google-cloud\/dev-117-production-release\//u,
  /^scripts\/(?:lib\/)?dev0?12-/u,
  /^scripts\/(?:lib\/)?dev117-/u,
  /^scripts\/(?:lib\/)?dev125-(?:verify-windows-installer-artifact|windows-installer-artifact)/u,
  /^scripts\/dev125-windows-installer-evidence\.test\.mjs$/u,
  /^scripts\/(?:lib\/)?dev122-applied-continuation-capsule-refresh(?:\.|-)/u,
  /^scripts\/lib\/dev121-owner-release-proof\.mjs$/u,
  /^scripts\/lib\/dev134-(?:migration-version|fixture-catalog)\.mjs$/u,
  /^scripts\/(?:lib\/dev134-formal-ai-bindings\.mjs|dev134-formal-ai\.test\.mjs)$/u,
  /^scripts\/qc-dev-117-/u,
  /^scripts\/dev123-role-policy-release-contract\.test\.mjs$/u,
  /^scripts\/(?:lib\/)?production-slice-/u,
  /^scripts\/(?:plan|run)-production-slice(?:-|\.)/u,
]

// These modules implement release-state continuation. Their historical names
// contain "principal", but they do not define product principals, grants, or
// authorization behavior. Keep this narrow and explicit so filename keywords
// cannot pull unrelated product gates into a release-control change.
const RELEASE_CONTROL_ONLY = [
  /^scripts\/(?:lib\/)?dev121-preactivation-abort-continuation(?:\.|-)/u,
  /^scripts\/dev121-principal-owner-recovery(?:\.|-)/u,
]

const WORKER = [
  /^scripts\/qc-dev129-assembly-live-worker\.mjs$/u,
  /^scripts\/build-dev129-assembly-analyzer\.ps1$/u,
  /^scripts\/dev129-solidworks-sample-oracle\.cs$/u,
  /^windows-service\//u,
  /^worker-downloads\/windows-service\//u,
  /^scripts\/(?:lib\/)?(?:build-dev125-windows-installer|qc-dev125-windows-service|dev125-(?:verify-windows-installer-artifact|windows-installer-artifact|production-slice-windows-service))/u,
  /^scripts\/dev125-windows-service-contract\.test\.mjs$/u,
  /^scripts\/solidworks-document-manager-(?:credential-probe|metadata-exporter|preview-exporter)\.cs$/u,
  /^config\/solidworks-metadata-field-aliases\.json$/u,
]

const DATABASE = [
  /^src\/lib\/ai-(?:upload-store|workbench-transport)\.ts$/u,
  /^scripts\/lib\/dev132-api-acceptance\.mjs$/u,
  /^scripts\/(?:lib\/)?dev127-local-owner(?:-|\.)/u,
  /^scripts\/lib\/dev127-(?:catalog-|role-policy-upgrade)(?:.*)\.mjs$/u,
  /^scripts\/dev127-upgrade-role-policy\.mjs$/u,
  /^db\/postgres\//u,
  /^scripts\/qc-draft-numbering-delete-(?:transfer-race|openswx-postgres|repository-postgres)\.mjs$/u,
  /^scripts\/.*(?:postgres|migration|database-boundary)/u,
  /^src\/lib\/(?:db|postgres|database|repositories)\//u,
  /^src\/lib\/.*(?:postgres|migration|schema)/u,
]

const RD_PERMISSION_DATABASE = [
  /^db\/postgres\/085_/u,
  /^scripts\/(?:lib\/)?dev122-(?:rd-permission-ledger-readback|applied-migration-continuation)(?:\.|-)/u,
]

const AUTHORIZATION = [
  /^scripts\/(?:lib\/)?dev134-native-(?:principal-classification|input-contract|method-catalog)(?:\.test)?\.mjs$/u,
  /^scripts\/lib\/dev134-fixture-catalog\.mjs$/u,
  /^src\/lib\/ai-(?:upload-(?:store|transport)|workbench-transport)(?:\.test)?\.ts$/u,
  /^contracts\/ai-app\/v1\/local-workload\.(?:mjs|d\.mts)$/u,
  /^config\/ai-app\/native-catalog\.v1\.json$/u,
  /^scripts\/dev134-(?:build-ai-native-catalog|ai-app-postgres|test-postgres)(?:\.test)?\.mjs$/u,
  /^scripts\/lib\/dev132-api-acceptance\.mjs$/u,
  /^contracts\/local-host-handoff\/v1\//u,
  /^scripts\/(?:lib\/)?dev127-local-owner(?:-|\.)/u,
  /^scripts\/lib\/dev127-(?:catalog-|role-policy-upgrade)(?:.*)\.mjs$/u,
  /^contracts\/orgmaster-administration\/v1\//u,
  /^scripts\/(?:lib\/)?dev127-(?:build-role-policy-registry|upgrade-role-policy|consumer-contract|consumer-postgres(?:-fixture)?)(?:\.|-)/u,
  /^scripts\/dev123-(?:build-role-policy-registry|role-policy)/u,
  /^src\/(?:lib\/role-policy-|components\/access-governance\/role-capability-settings|app\/api\/settings\/access\/role-policies\/)/u,
  /^scripts\/qc-pdm-production-slice-numbering-draft\.mjs$/u,
  /^scripts\/qc-dev-121-route-classification\.mjs$/u,
  /^scripts\/qc-dev-121-first-login-postgres\.mjs$/u,
  /^config\/access-control\//u,
  /^scripts\/.*(?:role-catalog|rd-permission|principal|permission|grant|session|sso|acl)/u,
  /^src\/.*(?:principal|permission|authorization|access-control|role-catalog|grant|session|sso|acl)/u,
  /^db\/postgres\/\d+_.*(?:principal|permission|role|grant|catalog)/u,
]

const PREVIEW = [
  /^src\/.*(?:preview|pdf|file-asset|attachment|sharp)/u,
  /^scripts\/.*(?:preview|pdf|sharp)/u,
]

const RECOGNITION = [
  /^config\/drawing-ocr-field-priorities\.json$/u,
  /^scripts\/qc-dev-105-contract\.mjs$/u,
  /^src\/.*(?:recognition|ocr|tesseract)/u,
  /^scripts\/.*(?:recognition|ocr|tesseract)/u,
  /^scripts\/qc-dev-110-browser-real\.mjs$/u,
]

// These files are covered by the recognition slice's allow/deny and
// Principal-boundary contracts. Keep the exemption exact so a new sensitive
// file still selects the generic authorization gate until it is reviewed.
const RECOGNITION_AUTHORIZATION_OWNED = new Set([
  'src/app/api/numbering/recognition-sessions/route.ts',
  'src/app/api/numbering/recognition-sessions/[sessionId]/reruns/route.ts',
  'src/app/api/numbering/recognition-sessions/principal-create.test.ts',
  'src/app/api/numbering/recognition-sessions/principal-rerun.test.ts',
  'src/lib/repositories/drawing-recognition-async-repository.principal-provenance.test.ts',
])

const INFRASTRUCTURE = [
  /^infra\//u,
  /^scripts\/.*(?:terraform|iac|infrastructure)/u,
]

const APPLICATION = [
  /^scripts\/(?:lib\/)?dev134-native-(?:principal-classification|input-contract|method-catalog)(?:\.test)?\.mjs$/u,
  /^contracts\/ai-app\/v1\/local-workload\.(?:mjs|d\.mts)$/u,
  /^config\/ai-app\/native-catalog\.v1\.json$/u,
  /^scripts\/dev134-(?:build-ai-native-catalog|ai-app-postgres|test-postgres)(?:\.test)?\.mjs$/u,
  /^scripts\/lib\/dev132-api-acceptance\.mjs$/u,
  /^config\/drawing-ocr-field-priorities\.json$/u,
  /^scripts\/qc-dev-082-browser\.mjs$/u,
  /^scripts\/qc-dev-105-contract\.mjs$/u,
  /^scripts\/qc-dev129-bom-(?:workspace|native)\.mjs$/u,
  /^scripts\/qc-dev129-reference-native\.mjs$/u,
  /^scripts\/dev129-bom-quantity-fixture\.cs$/u,
  /^scripts\/dev021-integration\/(?:pdm-call-trace|pdm-window|function-counts|window-matrix|audit-upstream-coverage|safe-window-error(?:\.node-test)?)\.mjs$/u,
  /^scripts\/dev021-integration\/synthetic-http-(?:session(?:\.node-test)?|window)\.mjs$/u,
  /^scripts\/(?:install-)?local-host(?:-(?:next|receiver))?(?:\.(?:test|node-test))?\.mjs$/u,
  /^scripts\/install-local-host-people\.mjs$/u,
  /^scripts\/qc-review-workspace-layout-browser\.mjs$/u,
  /^scripts\/qc-dev130-(?:browser|postgres)\.mjs$/u,
  /^scripts\/qc-daily-fluency-browser\.mjs$/u,
  /^scripts\/qc-dev129-assembly-(?:browser|submit-browser|zip)\.mjs$/u,
  /^vitest\.config\.ts$/u,
  // DEV-126 local runtime inputs change app startup/configuration, not schema,
  // workers or cloud infrastructure. Unknown startup scripts remain FULL.
  /^\.env\.example$/u,
  /^scripts\/(?:start-localhost-3000\.ps1|qc-local-dev-entrypoint\.mjs|dev-local-process-ownership\.test\.mjs)$/u,
  /^scripts\/qc-pdm-production-slice-numbering-draft\.mjs$/u,
  /^src\//u,
  /^public\//u,
  /^next\.config\./u,
  /^next-env\.d\.ts$/u,
  /^tsconfig(?:\..+)?\.json$/u,
  /^(?:Dockerfile|\.dockerignore|package(?:-lock)?\.json)$/u,
]

const DOCUMENTATION = [
  /^AGENTS\.md$/u,
  /^\.ai-doc\//u,
  /(?:^|\/)README\.md$/u,
  /\.md$/u,
]

function matches(path, patterns) {
  return patterns.some(pattern => pattern.test(path))
}

export function normalizeChangedPath(value) {
  return String(value ?? '').trim().replaceAll('\\', '/').replace(/^\.\//u, '')
}

export function classifyProductionPath(value) {
  const path = normalizeChangedPath(value)
  const slices = new Set()
  if (!path) return ['unknown']

  if (matches(path, LOCAL_DATA_REFRESH)) return ['local-data-refresh']
  if (matches(path, LOCAL_RUNTIME)) return ['local-runtime']
  if (matches(path, RELEASE_CONTROL_ONLY)) return ['release-control']

  // This one document is copied into the production image and is therefore
  // application input, unlike the rest of .ai-doc which Docker excludes.
  if (path === '.ai-doc/reference/pdm-management-policy-draft.md') slices.add('application')
  if (matches(path, RELEASE_CONTROL)) slices.add('release-control')
  if (matches(path, WORKER)) slices.add('worker')
  if (matches(path, DATABASE)) slices.add('database')
  if (matches(path, AUTHORIZATION) && !RECOGNITION_AUTHORIZATION_OWNED.has(path)) slices.add('authorization')
  if (matches(path, PREVIEW)) slices.add('preview')
  if (matches(path, RECOGNITION)) slices.add('recognition')
  if (matches(path, INFRASTRUCTURE)) slices.add('infrastructure')
  if (matches(path, APPLICATION)) slices.add('application')

  if (slices.size === 0 && matches(path, DOCUMENTATION)) slices.add('documentation')
  if (slices.size === 0) slices.add('unknown')
  return SLICE_ORDER.filter(slice => slices.has(slice))
}

export function isRdPermissionDatabasePath(value) {
  return matches(normalizeChangedPath(value), RD_PERMISSION_DATABASE)
}

export function createProductionSlicePlan(paths, { baseRevision = null, headRevision = null, failureHistory = [], currentFailureCode = null } = {}) {
  const files = [...new Set(paths.map(normalizeChangedPath).filter(Boolean))].sort()
  const reasons = Object.fromEntries(SLICE_ORDER.map(slice => [slice, []]))
  for (const file of files) {
    for (const slice of classifyProductionPath(file)) reasons[slice].push(file)
  }
  if (files.length === 0) reasons.unknown.push('(empty-change-set)')

  const slices = SLICE_ORDER.filter(slice => reasons[slice].length > 0)
  const has = slice => slices.includes(slice)
  const full = has('unknown')
  const releaseControlAffected = has('release-control')
  const docsOnly = !full && slices.length === 1 && has('documentation')
  const localOnly = !full && !docsOnly && slices.every(slice => ['documentation', 'local-data-refresh', 'local-runtime'].includes(slice))
  const databaseAffected = full || has('database')
  const applicationAffected = full || has('application') || has('authorization') || has('preview') || has('recognition')
  const abortControllerAffected = full || files.some(file => file.startsWith('tools/dev-117/abort-controller/'))
  const gates = {
    planner: true,
    full,
    documentation: docsOnly,
    localDataRefresh: full || has('local-data-refresh'),
    localRuntime: full || has('local-runtime'),
    application: applicationAffected,
    authorization: full || has('authorization'),
    database: databaseAffected,
    preview: full || has('preview'),
    recognition: full || has('recognition'),
    worker: full || has('worker'),
    infrastructure: full || has('infrastructure'),
    // Product slices own their focused contracts. They do not inherit the
    // shared release-control suite merely because the release workflow will
    // eventually carry them. Exact-source CI and the protected owner workflow
    // remain mandatory at release time.
    releaseCore: full || releaseControlAffected,
    abortController: abortControllerAffected,
    dependencyAudit: full || files.some(file => /^(?:Dockerfile|package(?:-lock)?\.json)$/u.test(file)),
    lint: full || applicationAffected,
    dbBoundary: databaseAffected,
    nativePostgres: databaseAffected,
    migration: databaseAffected,
    isolatedBuild: applicationAffected,
    desktopUi: full || has('application') || has('preview') || has('recognition'),
  }
  const releasePhases = docsOnly || localOnly
    ? []
    : ['preflight', 'build', ...(gates.migration ? ['migrate-if-needed'] : []), 'candidate-smoke', 'activate-readback']
  const evidenceRequirements = docsOnly
    ? ['documentation-contract']
    : [
        ...(gates.localDataRefresh ? ['production-read-credential-exclusion-local-import-readback'] : []),
        ...(gates.localRuntime ? ['loopback-test-admin-fixed-startup'] : []),
        ...(gates.authorization ? ['actor-grant-allow-deny'] : []),
        ...(gates.database ? ['transaction-readback-rollback'] : []),
        ...(gates.preview ? ['version-bytes-desktop'] : []),
        ...(gates.worker ? ['job-terminal-cleanup'] : []),
        ...(gates.desktopUi && !gates.preview ? ['focused-behavior-desktop'] : []),
        ...(gates.releaseCore || gates.infrastructure ? ['source-image-revision-traffic-rollback'] : []),
      ]

  return {
    schemaVersion: 'aipdm.production-slice-plan.v4',
    baseRevision,
    headRevision,
    classification: full ? 'FULL' : docsOnly ? 'DOCUMENTATION_ONLY' : localOnly ? 'LOCAL_ONLY' : 'AFFECTED_SLICES',
    files,
    slices,
    reasons: Object.fromEntries(Object.entries(reasons).filter(([, entries]) => entries.length > 0)),
    gates,
    releasePhases,
    evidenceRequirements: [...new Set(evidenceRequirements)],
    failurePolicy: currentFailureCode
      ? evaluateRepeatedFailure(failureHistory, currentFailureCode)
      : { family: null, occurrences: 0, limit: 2, action: 'CONTINUE' },
  }
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim()
}

function validRef(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 200 && /^[A-Za-z0-9_./~^{}-]+$/u.test(value)
}

export function createProductionSlicePlanFromGit({ root = process.cwd(), base = null, head = null } = {}) {
  const requestedHead = head ?? process.env.PDM_SLICE_HEAD_SHA ?? null
  const resolvedHead = git(root, ['rev-parse', validRef(requestedHead) ? requestedHead : 'HEAD'])
  let requestedBase = base ?? process.env.PDM_SLICE_BASE_SHA ?? null
  if (!validRef(requestedBase) || /^0+$/u.test(requestedBase)) {
    try { requestedBase = git(root, ['merge-base', 'origin/main', resolvedHead]) }
    catch { requestedBase = `${resolvedHead}^1` }
  }
  const resolvedBase = git(root, ['rev-parse', requestedBase])
  const includeWorkingTree = !head && !process.env.PDM_SLICE_HEAD_SHA
  const diffArgs = includeWorkingTree
    ? ['diff', '--name-only', '--no-renames', '--diff-filter=ACDMRT', resolvedBase, '--']
    : ['diff', '--name-only', '--no-renames', '--diff-filter=ACDMRT', resolvedBase, resolvedHead, '--']
  const changed = git(root, diffArgs).split(/\r?\n/u).filter(Boolean)
  if (includeWorkingTree) {
    changed.push(...git(root, ['ls-files', '--others', '--exclude-standard']).split(/\r?\n/u).filter(Boolean))
  }
  return createProductionSlicePlan(changed, { baseRevision: resolvedBase, headRevision: resolvedHead })
}

export const productionSliceOrder = SLICE_ORDER
