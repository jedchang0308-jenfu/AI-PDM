import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { runCanonicalReadback, canonicalReadbackBinding } from './lib/dev117-canonical-readback.mjs'
import { canonicalize, sha256, releasePaths, stageReceipt, ownerWorkflowAuthority } from './lib/dev012-owner-release-runtime.mjs'
import { assertDev117WorkflowSource } from './lib/dev117-ai-pdm-continuous-release.mjs'
const profile = JSON.parse(fs.readFileSync(new URL('../config/release/dev117-ai-pdm-independent-production-v3.json', import.meta.url)))
function fixture() {
  const source = 'a'.repeat(40), head = 'b'.repeat(40), image = profile.artifact.uri + '@sha256:' + 'c'.repeat(64)
  const intent = { schemaVersion: profile.schemas.releaseIntent, ownerApplicationId: 'ai-pdm', releaseId: 'AIPDM-READBACK-FIXTURE', sourceRevision: source,
    sourceLockRef: { sha256: 'd'.repeat(64) }, deadlineAt: '2020-01-01T00:00:00Z' }
  const intentUri = 'gs://' + profile.artifact.releaseBucket + '/receipts/releases/' + intent.releaseId + '/release-intent.json'
  const intentSha = sha256(Buffer.from(canonicalize(intent))), paths = releasePaths(profile, intent, intentSha)
  const control = { schemaVersion: 'jenfu.dev012.owner-control-head.v1', state: 'FINALIZED', result: 'RELEASED',
    ownerApplicationId: 'ai-pdm', controlBucket: profile.artifact.releaseBucket, service: 'ai-pdm-prod',
    releaseId: intent.releaseId, sourceRevision: source, sourceLockSha256: intent.sourceLockRef.sha256,
    candidateRevision: 'ai-pdm-prod-fixture' }
  const objects = new Map([[intentUri, intent], [paths.terminal, stageReceipt({ profile, intent, stage: 'terminal',
    observedAt: '2020-01-01T00:00:00Z', facts: { result: 'RELEASED', candidateRevision: control.candidateRevision, artifactDigest: image } })],
    [paths.canonical, stageReceipt({ profile, intent, stage: 'canonical', observedAt: '2020-01-01T00:00:00Z',
      facts: { candidateRevision: control.candidateRevision, artifactDigest: image, origin: profile.target.canonicalOrigin,
        smoke: { status: 'PASS', tokenSource: 'GITHUB_PRODUCTION_SECRET' } } })]])
  const environment = { OWNER_EXECUTION_MODE: 'canonical_readback', GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: profile.application.repository,
    GITHUB_SHA: head, GITHUB_WORKFLOW_SHA: head, GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_WORKFLOW_REF: profile.application.repository + '/.github/workflows/deploy-ai-pdm-independent-production.yml@refs/heads/main',
    GITHUB_RUN_ID: '12345', GITHUB_RUN_ATTEMPT: '1', DEV012_AIPDM_FIREBASE_REFRESH_TOKEN: 'DO-NOT-SERIALIZE-REFRESH' }
  const calls = [], outputs = [], service = { revision: control.candidateRevision }, revision = { containers: [{ name: 'ai-pdm', image }] }
  let controlReads = 0, serviceReads = 0
  const hooks = {}
  const transport = {
    async readBytes(uri) {
      calls.push(['read', uri]); let value
      if (uri.endsWith('/control/active.json')) { controlReads++; hooks.control?.(control, controlReads); value = { ...control, controlSha256: sha256(canonicalize(control)) } }
      else value = objects.get(uri)
      assert.ok(value, uri); const bytes = Buffer.from(canonicalize(value)); return { bytes, ref: { uri, sha256: sha256(bytes) } }
    },
    async getService() { calls.push(['service']); hooks.service?.(service, ++serviceReads); return service },
    assertServiceSettled() {}, assertCanonicalEntrypoint() {}, effectiveRevision: value => value.revision,
    async getRevision() { calls.push(['revision']); return revision },
    async runAuthenticatedSmoke(input) { calls.push(['smoke', input.origin]); if (hooks.smoke) return hooks.smoke(); return {
      status: 'PASS', tokenSource: 'GITHUB_PRODUCTION_SECRET', rawToken: environment.DEV012_AIPDM_FIREBASE_REFRESH_TOKEN,
      observations: [{ id: 'target-session', status: 200, body: 'PRIVATE BODY' }, { id: 'part-workbench-preview', status: 200 }, { id: 'session-revoked', status: 401 }] } },
    async putJson(uri, value, options) { calls.push(['evidence']); outputs.push({ uri, value, options }) },
  }
  const input = { profile: structuredClone(profile), capsuleRef: intentUri + '#sha256=' + intentSha, environment, root: '.', transport,
    sourceAuthorityOptions: { gitRunner: args => args[0] === 'rev-parse' ? head : '', ancestorRunner: () => true },
    releasedSourceAncestor: () => true, now: () => '2026-12-11T15:00:00Z' }
  return { input, calls, outputs, control, intent, objects, paths, service, revision, hooks }
}

test('fixed canonical readback accepts the published ancestor, ignores expired execution deadline and seals fresh observations only', async () => {
  const f = fixture(), result = await runCanonicalReadback(f.input)
  assert.equal(result.report.status, 'PASS'); assert.equal(result.report.releaseSourceRevision, 'a'.repeat(40))
  assert.equal(result.report.workflowSourceRevision, 'b'.repeat(40)); assert.equal(f.calls.filter(x => x[0] === 'smoke').length, 1)
  assert.equal(f.outputs.length, 1); assert.equal(f.outputs[0].options.ifGenerationMatch, '0')
  assert.match(result.outputRef, /receipts\/canonical-readbacks\/12345-1\/[a-f0-9]{64}\.json$/u)
  for (const field of ['releaseAuthority', 'buildPerformed', 'migrationPerformed', 'trafficMutation', 'businessDataMutation']) assert.equal(result.report[field], false)
  assert.equal(result.report.sessionLifecycleMutation, true)
  assert.doesNotMatch(JSON.stringify(result), /DO-NOT-SERIALIZE|PRIVATE BODY|rawToken/u)
})

test('unprotected context and forbidden workflow/ref fail before provider access', async () => {
  for (const change of [{ GITHUB_ACTIONS: 'false' }, { GITHUB_REF: 'refs/heads/topic' }, { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_WORKFLOW_REF: 'another/workflow' }, { OWNER_EXECUTION_MODE: 'full_release' }]) {
    const f = fixture(); Object.assign(f.input.environment, change)
    await assert.rejects(runCanonicalReadback(f.input)); assert.deepEqual(f.calls, [])
  }
})

test('rejects foreign or nonexact capsule references and targets before provider access', async () => {
  const ref = fixture().input.capsuleRef
  for (const value of [ref.replace('jenfu-platform-prod-aipdm-release', 'sibling'), ref.replace('release-intent.json', '../other.json'), ref + '&target=x', ref + '\n', ref + '"$(echo injected)']) assert.throws(() => canonicalReadbackBinding(value))
  const f = fixture(); f.input.profile.target.serviceName = 'sibling'
  await assert.rejects(runCanonicalReadback(f.input)); assert.deepEqual(f.calls, [])
})

test('pending, wrong-release or divergent published controls never use the smoke identity', async () => {
  for (const change of [{ state: 'ACTIVE' }, { result: 'ROLLED_BACK' }, { releaseId: 'AIPDM-OTHER-RELEASE' }, { sourceLockSha256: 'e'.repeat(64) }]) {
    const f = fixture(); Object.assign(f.control, change); await assert.rejects(runCanonicalReadback(f.input))
    assert.ok(!f.calls.some(x => x[0] === 'smoke')); assert.equal(f.outputs.length, 0)
  }
  const f = fixture(); f.input.releasedSourceAncestor = () => false
  await assert.rejects(runCanonicalReadback(f.input), { code: 'CANONICAL_READBACK_RELEASE_SOURCE_INVALID' })
})

test('corrupt published receipt, wrong image and wrong effective traffic block before login', async () => {
  for (const mutate of [f => { f.objects.get(f.paths.terminal).facts.result = 'OTHER' },
    f => { f.revision.containers[0].image = 'wrong@sha256:' + '1'.repeat(64) }, f => { f.service.revision = 'ai-pdm-prod-other' }]) {
    const f = fixture(); mutate(f); await assert.rejects(runCanonicalReadback(f.input))
    assert.ok(!f.calls.some(x => x[0] === 'smoke')); assert.equal(f.outputs.length, 0)
  }
})

test('preserves sanitized smoke failure, never promotes partial auth to PASS', async () => {
  for (const failure of [Object.assign(new Error('PRIVATE TOKEN'), { code: 'PRINCIPAL_SMOKE_PART_WORKBENCH_FAILED' }), new Error('PRIVATE TOKEN')]) {
    const f = fixture(); f.hooks.smoke = () => { throw failure }; const result = await runCanonicalReadback(f.input)
    assert.equal(result.report.status, 'FAIL'); assert.equal(f.outputs.length, 1); assert.doesNotMatch(JSON.stringify(result), /PRIVATE TOKEN/u)
  }
  const f = fixture(); f.hooks.smoke = () => ({ status: 'PASS', tokenSource: 'GITHUB_PRODUCTION_SECRET', observations: [{ id: 'target-session', status: 200 }] })
  assert.equal((await runCanonicalReadback(f.input)).report.failureCode, 'CANONICAL_READBACK_SMOKE_INVALID')
})

test('drift during the readback yields an immutable FAIL receipt', async () => {
  for (const mutate of [f => { f.hooks.control = (c, n) => { if (n === 2) c.sourceRevision = 'e'.repeat(40) } },
    f => { f.hooks.service = (s, n) => { if (n === 2) s.revision = 'ai-pdm-prod-other' } }]) {
    const f = fixture(); mutate(f); const result = await runCanonicalReadback(f.input)
    assert.equal(result.report.status, 'FAIL'); assert.equal(f.outputs.length, 1)
  }
})

test('readback workflow uses only the existing verifier and secrets, and cannot enter the release chain', () => {
  const source = fs.readFileSync(new URL('../.github/workflows/deploy-ai-pdm-independent-production.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
  assert.equal(assertDev117WorkflowSource(source), true)
  const block = source.match(/\n  canonical-readback:\n[\s\S]*?(?=\n  [a-z][a-z-]+:\n|$)/u)[0]
  const change = (from, to) => source.replace(block, block.replace(from, to))
  const mutations = [source.replace("if: ${{ inputs.executionMode != 'canonical_readback' }}", "if: ${{ always() }}"),
    change("if: ${{ inputs.executionMode == 'canonical_readback' && github.ref == 'refs/heads/main' }}", "if: ${{ inputs.executionMode == 'canonical_readback' }}"),
    change('--release-capsule-ref "$RELEASE_CAPSULE_REF"', '--release-capsule-ref "${{ inputs.releaseCapsuleRef }}"'),
    change('RELEASE_CAPSULE_REF: "${{ inputs.releaseCapsuleRef }}"', 'OTHER_REF: "${{ inputs.releaseCapsuleRef }}"'),
    change('node scripts/dev117-canonical-readback.mjs --release-capsule-ref', 'node scripts/dev117-ai-pdm-continuous-release.mjs --stage activate --capsule-ref')]
  for (const changed of mutations) { assert.notEqual(changed, source); assert.throws(() => assertDev117WorkflowSource(changed)) }
})

test('canonical readback mode is never admitted by the normal release-stage authority', () => {
  const f = fixture(); assert.equal(ownerWorkflowAuthority(f.input.profile, f.intent, f.input.environment).workflowAllowed, false)
})
