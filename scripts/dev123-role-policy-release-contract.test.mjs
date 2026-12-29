import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {buildDev117MigrationBundle,buildDev117MigrationPackage} from './lib/dev117-ai-pdm-continuous-release.mjs'
import {assertAiPdmMigrationContent} from './lib/dev121-owner-release-proof.mjs'
import {canonicalize,sha256} from './lib/dev012-production-migration-runner.mjs'

const profilePath='config/release/dev117-ai-pdm-independent-production-v3.json'
const sourceRevision='a'.repeat(40), deadlineAt='2999-01-01T00:00:00.000Z'
function fixture() {
  const profile=JSON.parse(readFileSync(profilePath,'utf8'))
  const n1c=JSON.parse(readFileSync('config/platform/dev-010-n1c-ai-pdm.json','utf8'))
  const {bundle}=buildDev117MigrationBundle(profile,buildDev117MigrationPackage(profile,n1c),sourceRevision)
  const files=new Map([[profilePath,Buffer.from(canonicalize(profile))],
    ...profile.migrations.entries.map(entry=>[entry.path,readFileSync(entry.path)])])
  return {profile,bundle,files,sourceRevision,deadlineAt}
}
function reseal(input) {
  const core={...input.bundle}; delete core.manifestSha256
  input.bundle.manifestSha256=sha256(canonicalize(core))
  input.files.set(profilePath,Buffer.from(canonicalize(input.profile)))
  return input
}
test('current owner proof accepts edit leases, independent BOM and assembly login and preserves applied prefixes',()=>{
  const input=fixture()
  assert.equal(input.bundle.entries.length,63)
  assert.equal(input.bundle.baselineCount,15)
  assert.doesNotThrow(()=>assertAiPdmMigrationContent(input))
  assert.equal(input.bundle.entries[40].version,'ai-pdm-096')
  assert.equal(input.bundle.entries[41].version,'ai-pdm-101')
  assert.equal(input.bundle.entries[42].version,'ai-pdm-102')
  assert.equal(input.bundle.entries[43].version,'ai-pdm-103')
  assert.equal(input.bundle.entries[44].version,'ai-pdm-104')
  assert.equal(input.bundle.entries[45].version,'ai-pdm-105')
  assert.equal(input.bundle.entries[46].version,'ai-pdm-106')
  assert.equal(input.bundle.entries[47].version,'ai-pdm-107')
  assert.equal(input.bundle.entries[48].version,'ai-pdm-108')
  assert.equal(input.bundle.entries[49].version,'ai-pdm-109')
  assert.equal(input.bundle.entries[50].version,'ai-pdm-111')
  assert.equal(input.bundle.entries[51].version,'ai-pdm-112')
  assert.deepEqual(input.bundle.entries.slice(52).map(entry => entry.version), ['ai-pdm-113', 'ai-pdm-114', 'ai-pdm-115', 'ai-pdm-116', 'ai-pdm-117', 'ai-pdm-118', 'ai-pdm-119', 'ai-pdm-120', 'ai-pdm-121', 'ai-pdm-122', 'ai-pdm-123'])
  assert.equal(input.bundle.entries.some(entry=>/^ai-pdm-09[1-5]$/u.test(entry.version)),false)
  const n1c=JSON.parse(readFileSync('config/platform/dev-010-n1c-ai-pdm.json','utf8'))
  for (const count of [53,55,59,60]) {
    const previous=structuredClone(input.profile)
    previous.migrations.entries=previous.migrations.entries.slice(0,count)
    const prefix=buildDev117MigrationBundle(previous,buildDev117MigrationPackage(previous,n1c),sourceRevision)
    assert.deepEqual(input.bundle.entries.slice(0,count),prefix.bundle.entries)
  }
})
test('DEV-123 owner proof rejects a substituted source or applied SQL in every appended migration',()=>{
  const current = fixture()
  for(let index=35; index<current.bundle.entries.length; index++) for(const kind of ['source','applied']) {
    const input=fixture(), entry=input.bundle.entries[index]
    if(kind==='source') {
      const bytes=Buffer.concat([input.files.get(entry.path),Buffer.from('\n-- forged source\n')])
      input.files.set(entry.path,bytes); entry.sourceSha256=sha256(bytes)
      input.profile.migrations.entries[index].sha256=entry.sourceSha256
    } else {
      const bytes=Buffer.concat([Buffer.from(entry.sqlBase64,'base64'),Buffer.from('\n-- forged applied SQL\n')])
      entry.sqlBase64=bytes.toString('base64'); entry.appliedSha256=sha256(bytes)
    }
    assert.throws(()=>assertAiPdmMigrationContent(reseal(input)),/ARCHIVE_BUNDLE_INVALID/u,`${index}:${kind}`)
  }
})
test('DEV-123 source authority rejects incomplete, reordered and extended migration bundles',()=>{
  for(const mutation of ['partial36','partial37','partial54','partial56','reorder','extra','localOnly091']) {
    const input=fixture()
    if(mutation.startsWith('partial')) input.bundle.entries=input.bundle.entries.slice(0,Number(mutation.slice(7)))
    else if(mutation==='reorder') [input.bundle.entries[35],input.bundle.entries[36]]=[input.bundle.entries[36],input.bundle.entries[35]]
    else if(mutation==='localOnly091') { input.bundle.entries[40].path='db/postgres/091_dev126_local_principal_sandbox.sql'; input.bundle.entries[40].version='ai-pdm-091' }
    else input.bundle.entries.push({...input.bundle.entries[41],order:43})
    assert.throws(()=>assertAiPdmMigrationContent(reseal(input)),/ARCHIVE_BUNDLE_INVALID/u,mutation)
  }
})
