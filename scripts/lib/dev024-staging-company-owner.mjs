// Staging-only ERP pilot prerequisite owned by AI-PDM. The caller supplies a
// connection authenticated as the existing AI-PDM staging migration identity.
const company = Object.freeze({id: 'company-jenfu', code: 'JENFU', kind: 'business', name: '鉦富'})
const select = `SELECT id,company_code,company_kind,display_name FROM ai_pdm_core.companies
  WHERE id=$1 OR company_code=$2 ORDER BY id`
const matches = rows => rows.length === 1 && rows[0].id === company.id &&
  rows[0].company_code === company.code && rows[0].company_kind === company.kind &&
  rows[0].display_name === company.name

export async function ensureStagingCompany(client) {
  const keys = [company.id, company.code]
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE')
  let inserted = 0
  try {
    await client.query("SET LOCAL lock_timeout='5s'")
    const {rows: [target]} = await client.query(`SELECT current_database() AS db,session_user AS login,
      shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database') AS marker`)
    if (target?.db !== 'jenfu_stg' || target.login !== 'dev010-stg-aipdm-migrator@jenfu-platform-nonprod.iam' ||
        target.marker !== 'JENFU_ENVIRONMENT=staging;DEV=DEV-010;SLICE=N1C') throw new Error('COMPANY_TARGET_MISMATCH')
    await client.query('SET LOCAL ROLE jenfu_ai_pdm_migrator')
    const {rows: before} = await client.query(select + ' FOR UPDATE', keys)
    if (before.length && !matches(before)) throw new Error('COMPANY_KEY_CONFLICT')
    if (!before.length) {
      const write = await client.query(`INSERT INTO ai_pdm_core.companies
        (id,company_code,company_kind,display_name) VALUES ($1,$2,$3,$4)`, [...keys, company.kind, company.name])
      if (write.rowCount !== 1) throw new Error('COMPANY_INSERT_COUNT_INVALID')
      inserted = 1
    }
    if (!matches((await client.query(select, keys)).rows)) throw new Error('COMPANY_READBACK_FAILED')
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  }
  return {status: inserted ? 'CREATED' : 'ALREADY_PRESENT', inserted, company}
}
