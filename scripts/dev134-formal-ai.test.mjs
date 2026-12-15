import fs from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { formalAiBindings } from './lib/dev134-formal-ai-bindings.mjs'
import { migrationNumber } from './lib/dev134-migration-version.mjs'
import { buildDev046CloudSqlMigrationPackage } from './dev-046-cloudsql-migration-package.mjs'
import { compileOwnMigrations } from './lib/dev122-own-postgres-fixture.mjs'
import { assertDev117V3Profile } from './lib/dev117-ai-pdm-continuous-release.mjs'
import { buildRuntimeConfig, resolvePlainEnvironment } from './lib/dev012-owner-release-runtime.mjs'
import { assertOwnedFixtureCatalog, fixtureCatalogPlaceholderSha256 } from './lib/dev134-fixture-catalog.mjs'

const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const profile=read('config/release/dev117-ai-pdm-independent-production-v3.json')
const prior=read('config/release/dev117-ai-pdm-independent-production.json')
const n1c=read('config/platform/dev-010-n1c-ai-pdm.json')

for (const target of ['staging', 'production']) {
  test(`Docker Cloud SQL package keeps original sources and orders ledger versions for ${target}`, () => {
    const rows = buildDev046CloudSqlMigrationPackage({ target }).candidatePackage.orderedSchemaMigrations
    assert.equal(new Set(rows.map(row => row.version)).size, rows.length)
    assert.deepEqual(rows.map(row => row.version), rows.map(row => row.version).sort())
    const expected = profile.migrations.entries.filter(entry => ['112','113','114','115','116','117'].includes(migrationNumber(entry.path)))
    const affected = rows.filter(row => Number(row.version) >= 112 && Number(row.version) <= 117)
    assert.deepEqual(affected.map(row => row.version), ['112','113','114','115','116','117'])
    assert.deepEqual(affected.map(row => [row.source, row.sourceSha256]), expected.map(entry => [entry.path, entry.sha256]))
    for (const row of affected) {
      assert.ok(row.name.startsWith(row.version + '_'))
      assert.equal(row.output, `sql/${row.name}.cloudsql.sql`)
    }
  })
}

test('fixture adoption requires producer-completed ownership and exact placeholder source',()=>{
  const view={relname:'v_application_role_catalog_v1',relkind:'v',owner:'jenfu_ai_pdm_migrator',definition_sha256:fixtureCatalogPlaceholderSha256}
  assert.doesNotThrow(()=>assertOwnedFixtureCatalog('jenfu_ai_pdm_migrator',[view]))
  assert.throws(()=>assertOwnedFixtureCatalog('jenfu_platform_migrator',[view]),/PLACEHOLDER_MISMATCH/)
  for(const drift of [{owner:'jenfu_platform_migrator'},{definition_sha256:'a'.repeat(64)},{relkind:'r'},{relname:'other_view'}]){
    assert.throws(()=>assertOwnedFixtureCatalog('jenfu_ai_pdm_migrator',[{...view,...drift}]),/PLACEHOLDER_MISMATCH/)
  }
  assert.throws(()=>assertOwnedFixtureCatalog('jenfu_ai_pdm_migrator',[view,view]),/PLACEHOLDER_MISMATCH/)
})

test('formal native AI uses exact workload/environment bindings with existing secrets',()=>{
  assert.equal(assertDev117V3Profile(profile,prior,n1c),profile)
  const previous=Object.fromEntries(profile.environment.requiredPlainEnvironmentNames
    .filter(name=>!Object.hasOwn(profile.environment.fixedValues,name)&&!Object.hasOwn(profile.environment.controlledValues,name))
    .map(name=>[name,'fixture-value']))
  const runtime=buildRuntimeConfig(profile,{plainEnvironment:resolvePlainEnvironment(profile,previous),
    secretVersions:Object.fromEntries(profile.environment.requiredSecretNames.map(name=>[name,'1']))})
  for(const [name,value] of Object.entries(formalAiBindings))assert.equal(runtime.plainEnvironment[name],value)
  assert.deepEqual(Object.keys(profile.environment.allowedSecretIds).sort(),['PDM_SESSION_CURRENT_SECRET','PDM_SESSION_PREVIOUS_SECRET','PDM_WORKBENCH_CONTRACT_SECRET'])
  for(const [name] of Object.entries(formalAiBindings)){
    const drift=structuredClone(profile);drift.environment.fixedValues[name]='wrong'
    assert.throws(()=>assertDev117V3Profile(drift,prior,n1c),{code:'AI_RUNTIME_BINDING_DRIFT'})
  }
})

test('AI schema admission and native snapshot cannot be omitted while enabling AI',()=>{
  for(const source of ['db/postgres/112_dev134_ai_app_sessions.sql','db/postgres/113_dev134_native_catalog_consumer_acl.sql']){
    const drift=structuredClone(profile);drift.migrations.entries=drift.migrations.entries.filter(x=>x.path!==source)
    assert.throws(()=>assertDev117V3Profile(drift,prior,n1c),{code:'AI_RUNTIME_BINDING_DRIFT'})
  }
  const drift=structuredClone(profile);drift.environment.fixedValues.PDM_SHARED_WORK_REVIEW_WRITE_ENABLED='0'
  drift.environment.fixedValues.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED='0'
  assert.throws(()=>assertDev117V3Profile(drift,prior,n1c),{code:'AI_RUNTIME_BINDING_DRIFT'})
})

test('historical runtime without AI bindings is still readable for normal rollback',()=>{
  const historical=structuredClone(profile)
  for(const name of Object.keys(formalAiBindings))delete historical.environment.fixedValues[name]
  historical.environment.requiredPlainEnvironmentNames=historical.environment.requiredPlainEnvironmentNames.filter(name=>!Object.hasOwn(formalAiBindings,name))
  assert.equal(assertDev117V3Profile(historical,prior,n1c),historical)
})

test('disposable checkpoints and native ledger distinguish historical filenames from main112/113',()=>{
  const baseline=compileOwnMigrations(process.cwd())
  const additions=profile.migrations.entries.slice(baseline.length).filter(x=>!x.path.includes('_dev134_'))
  const paths=[...baseline.map(x=>x.sourcePath),...additions.map(x=>x.path),'db/postgres/112_dev134_ai_app_sessions.sql']
  const versions=paths.map(migrationNumber)
  assert.equal(new Set(versions).size,versions.length)
  assert.equal(migrationNumber('db/postgres/112_dev129_bom_source_comparison.sql'),'112')
  assert.equal(migrationNumber('db/postgres/113_dev121_principal_login_state.sql'),'113')
  assert.equal(migrationNumber('db/postgres/112_dev134_ai_app_sessions.sql'),'116')
  assert.equal(migrationNumber('db/postgres/113_dev134_native_catalog_consumer_acl.sql'),'117')
})
