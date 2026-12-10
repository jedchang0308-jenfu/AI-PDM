import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'

// The operator supplies a local owner connection. It is never passed to the App.
const owner = new URL(process.env.PDM_LOCAL_HOST_INSTALL_URL ?? '')
assert.ok(['postgres:','postgresql:'].includes(owner.protocol))
assert.ok(['localhost','127.0.0.1','[::1]'].includes(owner.hostname))
assert.match(owner.pathname,/^\/jenfu_local_[a-z0-9_]+$/)
assert.equal(owner.username,'postgres')
const client = new Client({ connectionString:owner.href, application_name:'pdm-dev021-local-people-install' })
await client.connect()
try {
  const state=(await client.query('SELECT current_database() AS db,host(inet_server_addr()) AS address')).rows[0]
  assert.equal('/'+state.db,owner.pathname)
  assert.ok(['127.0.0.1','::1'].includes(state.address))
  await client.query(readFileSync(new URL('../db/postgres/local/111_dev021_standalone_people.sql',import.meta.url),'utf8'))
  await client.query('BEGIN')
  for (const [id,label,role] of [['administrator','PDM 本機系統管理員','role-application-system-admin'],
    ['engineer','PDM 測試研發','role-rd'],['viewer','PDM 測試採購','role-procurement']]) {
    await client.query(`INSERT INTO ai_pdm_core.local_host_test_people(id,label,role_id,scope_kind,scope_key)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[id,label,role,
      id==='administrator'?'global':'workspace',id==='administrator'?null:'company-jenfu'])
    await client.query(`INSERT INTO ai_pdm_core.users(id,display_name,email,password_hash,role,company_id,account_status,system_role_enabled)
      VALUES($1,$2,$3,NULL,'Engineer','company-jenfu','active',1) ON CONFLICT DO NOTHING`,
      ['pdm-standalone-'+id+'-user',label,'pdm-standalone-'+id+'@local.invalid'])
    await client.query(`INSERT INTO ai_pdm_core.principal_accounts(principal_id,pdm_user_id,company_id,employee_id,account_type,
      account_status,lifecycle_version,profile_version,system_role_enabled,minimum_assurance)
      VALUES($1,$2,'company-jenfu',$3,'human_personal','active',1,1,true,'aal1') ON CONFLICT DO NOTHING`,
      ['pdm-standalone-'+id,'pdm-standalone-'+id+'-user','pdm-standalone-employee-'+id])
  }
  await client.query('COMMIT')
  const installed = await client.query("SELECT to_regprocedure('ai_pdm_core.record_local_host_administrator_session_v1(text,text)') IS NOT NULL AS present")
  if (!installed.rows[0].present) await client.query(readFileSync(new URL('../db/postgres/local/112_dev021_local_application_administrator.sql',import.meta.url),'utf8'))
  const persistence = await client.query(`SELECT count(*)::int AS columns
    FROM information_schema.columns WHERE table_schema='ai_pdm_core'
      AND table_name='principal_session_records'
      AND column_name IN ('session_persistence','authorization_valid_until')`)
  if (persistence.rows[0].columns === 0) {
    await client.query(readFileSync(new URL('../db/postgres/local/114_dev021_local_unbounded_principal_sessions.sql',import.meta.url),'utf8'))
  } else if (persistence.rows[0].columns !== 2) throw new Error('LOCAL_HOST_SESSION_SCHEMA_INCOMPLETE')
  await client.query(readFileSync(new URL('../db/postgres/local/115_dev021_local_unbounded_application_administrator.sql',import.meta.url),'utf8'))
  console.log('LOCAL_HOST_PEOPLE_INSTALLED')
} finally { await client.end() }
