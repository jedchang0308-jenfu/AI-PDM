import assert from 'node:assert/strict'
import {test} from 'node:test'
import {ensureStagingRolePriority,stagingRolePriority as policy} from './dev024-staging-role-priority-owner.mjs'

function fixture(overrides={}) {
  const state={rows:[],calls:[],writes:0,...overrides};let baseline
  const target={db:'jenfu_stg',login:'dev010-stg-aipdm-migrator@jenfu-platform-nonprod.iam',version:170010,marker:'JENFU_ENVIRONMENT=staging;DEV=DEV-010;SLICE=N1C',...state.target}
  const publication={catalog_version:policy.catalogVersion,catalog_sha256:policy.catalogSha256,...state.publication}
  const roles=policy.priority.map(role_code=>({...publication,role_code}))
  const client={query:async(sql,values=[])=>{
    state.calls.push(sql)
    if(sql.startsWith('BEGIN'))baseline=structuredClone(state.rows)
    if(sql==='ROLLBACK')state.rows=baseline
    if(sql.includes('current_database()'))return {rows:[target]}
    if(sql.includes('FROM ai_pdm_core.role_catalog_publications'))return {rows:[publication]}
    if(sql.includes('FROM ai_pdm_contract.v_application_role_catalog_v3'))return {rows:state.roles??roles}
    if(sql.includes('FROM ai_pdm_core.role_priority_versions'))return {rows:state.badReadback&&state.writes?[{...state.rows[0],status:'retired'}]:structuredClone(state.rows)}
    if(sql.startsWith('INSERT INTO ai_pdm_core.role_priority_versions')){
      state.writes++;state.rows=[{id:values[0],version_code:values[1],priority_json:values[2],status:'active',created_by:null}]
      return {rows:[],rowCount:1}
    }
    return {rows:[]}
  }}
  return {state,client}
}
test('read-only plan reports a missing baseline without writing',async()=>{
  const f=fixture();assert.equal((await ensureStagingRolePriority(f.client,{readOnly:true})).status,'MISSING')
  assert.equal(f.state.writes,0);assert.match(f.state.calls[0],/READ ONLY$/);assert.ok(!f.state.calls.some(s=>s.includes('FOR UPDATE')))
})
test('creates only the frozen priority once; replay and independent read are no-op',async()=>{
  const f=fixture();assert.equal((await ensureStagingRolePriority(f.client)).status,'CREATED')
  assert.equal((await ensureStagingRolePriority(f.client)).status,'PRESENT')
  assert.equal((await ensureStagingRolePriority(f.client,{readOnly:true})).status,'PRESENT')
  assert.equal(f.state.writes,1);assert.deepEqual(JSON.parse(f.state.rows[0].priority_json),policy.priority)
  assert.ok(f.state.calls.every(s=>!/(?:UPDATE |DELETE |GRANT |CREATE )/u.test(s)))
})
for(const target of [{db:'jenfu_prod'},{login:'dev010-stg-aipdm-runtime@jenfu-platform-nonprod.iam'},{version:170011},{marker:'JENFU_ENVIRONMENT=production'}]){
 test('rejects the wrong target '+JSON.stringify(target),async()=>{const f=fixture({target});await assert.rejects(ensureStagingRolePriority(f.client),/ROLE_PRIORITY_TARGET_MISMATCH/);assert.equal(f.state.writes,0)})
}
test('rejects catalog source drift without writing',async()=>{
  const f=fixture({publication:{catalog_sha256:'0'.repeat(64)}});await assert.rejects(ensureStagingRolePriority(f.client),/ROLE_PRIORITY_CATALOG_CONFLICT/);assert.equal(f.state.writes,0)
})
test('rejects missing, duplicate or foreign role identities',async()=>{
  for(const codes of [policy.priority.slice(1),[...policy.priority.slice(1),policy.priority[1]],[...policy.priority.slice(1),'document_admin']]){
    const f=fixture({roles:codes.map(role_code=>({role_code,catalog_version:policy.catalogVersion,catalog_sha256:policy.catalogSha256}))})
    await assert.rejects(ensureStagingRolePriority(f.client),/ROLE_PRIORITY_CATALOG_CONFLICT/);assert.equal(f.state.writes,0)
  }
})
test('preserves existing active or retired policies rather than replacing them',async()=>{
  for(const status of ['active','retired']){const rows=[{id:'existing',version_code:'existing',priority_json:'["rd"]',status,created_by:null}];const f=fixture({rows:structuredClone(rows)})
    await assert.rejects(ensureStagingRolePriority(f.client),/ROLE_PRIORITY_EXISTING_POLICY/);assert.deepEqual(f.state.rows,rows);assert.equal(f.state.writes,0)}
})
test('rolls back the insert when its readback differs',async()=>{
  const f=fixture({badReadback:true});await assert.rejects(ensureStagingRolePriority(f.client),/ROLE_PRIORITY_READBACK_FAILED/);assert.deepEqual(f.state.rows,[])
})
