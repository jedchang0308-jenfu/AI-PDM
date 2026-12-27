// Closed staging prerequisite for the ERP pilot. No application appointments,
// users, catalog publications or existing priorities are changed by this owner.
export const stagingRolePriority = Object.freeze({
  id: 'dev024-stg-role-priority-v7',
  versionCode: 'DEV024-STG-V7-20261211',
  catalogVersion: 'ai-pdm.role-catalog.2026-10-10.v7',
  catalogSha256: '4d624b16a58299a78bc3bac4b7f39f261ec2ba34ae604f06ed7cdb7a078e01f9',
  // Preserve the application's established order, replacing the retired
  // document_admin position with the published production_planning role.
  priority: Object.freeze(['system_admin', 'pdm_admin', 'rd_manager',
    'production_planning', 'qa', 'rd', 'manufacturing', 'procurement', 'external_specialist']),
})
const fail = code => { throw new Error(code) }
const exactPriority = row => row.id === stagingRolePriority.id &&
  row.version_code === stagingRolePriority.versionCode && row.status === 'active' &&
  row.created_by === null && row.priority_json === JSON.stringify(stagingRolePriority.priority)
const sameCodes = values => JSON.stringify([...values].sort()) === JSON.stringify([...stagingRolePriority.priority].sort())
const selectPriority = 'SELECT id,version_code,priority_json,status,created_by FROM ai_pdm_core.role_priority_versions ORDER BY id'

export async function ensureStagingRolePriority(client, { readOnly = false } = {}) {
  if (typeof readOnly !== 'boolean') fail('ROLE_PRIORITY_MODE_INVALID')
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE' + (readOnly ? ' READ ONLY' : ''))
  try {
    await client.query("SET LOCAL lock_timeout='5s'")
    await client.query("SET LOCAL statement_timeout='15s'")
    const {rows: [target]} = await client.query(`SELECT current_database() AS db,session_user AS login,
      current_setting('server_version_num')::int AS version,
      shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database') AS marker`)
    if (target?.db !== 'jenfu_stg' || target.login !== 'dev010-stg-aipdm-migrator@jenfu-platform-nonprod.iam' ||
      target.version !== 170010 || target.marker !== 'JENFU_ENVIRONMENT=staging;DEV=DEV-010;SLICE=N1C') fail('ROLE_PRIORITY_TARGET_MISMATCH')
    await client.query('SET LOCAL ROLE jenfu_ai_pdm_migrator')
    if (!readOnly) await client.query("SELECT pg_advisory_xact_lock(hashtext('dev024-staging-role-priority-v7'))")
    const {rows: publications} = await client.query(`SELECT catalog_version,catalog_sha256 FROM ai_pdm_core.role_catalog_publications
      WHERE application_id='ai-pdm' AND status='active' ORDER BY catalog_version`)
    if (publications.length !== 1 || publications[0].catalog_version !== stagingRolePriority.catalogVersion ||
      publications[0].catalog_sha256 !== stagingRolePriority.catalogSha256) fail('ROLE_PRIORITY_CATALOG_CONFLICT')
    const {rows: roles} = await client.query(`SELECT catalog_version,catalog_sha256,role_code
      FROM ai_pdm_contract.v_application_role_catalog_v3 ORDER BY display_order`)
    if (roles.length !== 9 || !sameCodes(roles.map(row => row.role_code)) ||
      roles.some(row => row.catalog_version !== stagingRolePriority.catalogVersion || row.catalog_sha256 !== stagingRolePriority.catalogSha256)) fail('ROLE_PRIORITY_CATALOG_CONFLICT')
    const {rows: before} = await client.query(selectPriority + (readOnly ? '' : ' FOR UPDATE'))
    if (before.length && (before.length !== 1 || !exactPriority(before[0]))) fail('ROLE_PRIORITY_EXISTING_POLICY')
    let inserted = 0
    if (before.length === 0 && !readOnly) {
      const result = await client.query(`INSERT INTO ai_pdm_core.role_priority_versions
        (id,version_code,priority_json,status,created_by,created_at) VALUES ($1,$2,$3,'active',NULL,clock_timestamp())`,
        [stagingRolePriority.id, stagingRolePriority.versionCode, JSON.stringify(stagingRolePriority.priority)])
      if (result.rowCount !== 1) fail('ROLE_PRIORITY_INSERT_COUNT_INVALID')
      inserted = 1
    }
    if (!readOnly || before.length) {
      const {rows: after} = await client.query(selectPriority)
      if (after.length !== 1 || !exactPriority(after[0])) fail('ROLE_PRIORITY_READBACK_FAILED')
    }
    await client.query('COMMIT')
    return {status: inserted ? 'CREATED' : before.length ? 'PRESENT' : 'MISSING', inserted,
      readOnly, catalogVersion: stagingRolePriority.catalogVersion, priority: [...stagingRolePriority.priority]}
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  }
}
