import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { assertStagingHandoff, canonicalize, sha256 } from './lib/dev013-ai-pdm-managed-staging.mjs'

const json = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'))
const profile = json('config/release/dev013-ai-pdm-managed-staging.json')
const expectCode = (call, code) => assert.throws(call, { code })

test('shared STG uses the Principal v2 lock and rejects legacy or mismatched producers', () => {
  const v2 = json('contracts/jenfu-sso-handoff/v2/contract-lock.json')
  assert.equal(profile.authorities.handoffContractSha256, v2.manifestSha256)
  assert.equal(assertStagingHandoff(profile, v2), profile)
  for (const lock of [json('contracts/jenfu-sso-handoff/v1/contract-lock.json'),
    { ...v2, sourceRepository: 'other' }, { ...v2, sourcePath: 'contracts/jenfu-sso-handoff/v1' },
    { ...v2, manifestSha256: '0'.repeat(64) }]) {
    expectCode(() => assertStagingHandoff(profile, lock), 'DEV013_AIPDM_HANDOFF_LOCK_INVALID')
  }
  const stale = structuredClone(profile)
  stale.authorities.handoffContractLockPath = 'contracts/jenfu-sso-handoff/v1/contract-lock.json'
  delete stale.contractSha256
  stale.contractSha256 = sha256(canonicalize(stale))
  expectCode(() => assertStagingHandoff(stale, v2), 'DEV013_AIPDM_AUTHORITY_HASH_INVALID')
})
