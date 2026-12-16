import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import pg from 'pg'

function requireProof(ok, reason) {
  if (!ok) throw new Error('DEV135_' + reason)
}
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

async function inspect(db, workId, lock) {
  const rows = async (sql, params) => (await db.query(sql + (lock ? ' FOR UPDATE' : ''), params)).rows
  const scopes = await rows(`SELECT w.company_id,w.drawing_id,w.id,w.row_version,w.target_claim_id,
    s.id AS state_id,s.row_version AS state_version,p.id AS source,r.id AS target,
    r.row_version AS revision_version,r.policy_snapshot_json::jsonb AS policy
    FROM drawing_revision_works w
    JOIN drawings d ON d.id=w.drawing_id AND d.company_id=w.company_id
    JOIN drawing_revision_claims c ON c.id=w.target_claim_id AND c.company_id=w.company_id
      AND c.drawing_id=w.drawing_id AND c.branch_id=w.branch_id
    JOIN canonical_workbench_states s ON s.work_id=w.id AND s.company_id=w.company_id
      AND s.entity_type='drawing' AND s.canonical_entity_id=d.id AND s.branch_id=w.branch_id
    JOIN drawing_revisions p ON p.id=c.predecessor_revision_id AND p.company_id=w.company_id AND p.drawing_id=d.id
    JOIN drawing_revisions r ON r.id=s.revision_id AND r.company_id=w.company_id AND r.drawing_id=d.id
    WHERE w.id=$1 AND d.drawing_number='A0001-M01' AND s.handling='owner'
      AND c.claim_state='work' AND c.target_label='1' AND p.revision='0.2' AND r.revision='1'
      AND r.lifecycle_state='preparing' AND r.approval_request_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM pdm_work_review_requests q WHERE q.work_id=w.id)`, [workId])
  requireProof(scopes.length === 1, 'WORK_SCOPE_OR_REVIEW')
  const scope = scopes[0]
  const receipt = scope.policy?.carryForwardReceipt
  requireProof(receipt?.schemaVersion === 1 && receipt.sourceRevisionId === scope.source &&
    receipt.targetRevisionId === scope.target && receipt.targetWorkId === workId &&
    Array.isArray(receipt.bindings) && receipt.bindings.length === 3, 'RECEIPT_SCOPE')

  const links = await rows('SELECT file_binding_id,ordinal,content_hash FROM drawing_revision_work_files WHERE work_id=$1 ORDER BY file_binding_id', [workId])
  const files = await rows(`SELECT id,drawing_revision_id,source_file_asset_id,role,role_source,sort_order,is_primary
    FROM drawing_revision_files WHERE company_id=$1 AND drawing_revision_id IN ($2,$3)
    AND removed_at IS NULL ORDER BY id`, [scope.company_id, scope.source, scope.target])
  const assets = await rows('SELECT id,content_hash FROM file_assets WHERE id=ANY($1::text[]) AND deleted_at IS NULL ORDER BY id',
    [files.map(f => f.source_file_asset_id)])
  const targets = files.filter(f => f.drawing_revision_id === scope.target)
  requireProof(targets.length === 3 && new Set(targets.map(f => f.sort_order)).size === 3, 'TARGET_COUNT_OR_ORDER')
  const pairs = receipt.bindings.map(b => {
    const source = files.find(f => f.id === b?.sourceBindingId && f.drawing_revision_id === scope.source)
    requireProof(source && source.source_file_asset_id === b.sourceFileAssetId && source.role === b.role &&
      ['drawing_2d','cad_3d','pdf','dwg_dxf'].includes(b.role), 'SOURCE_BINDING')
    requireProof(/^[a-f0-9]{64}$/i.test(b.contentHash) &&
      assets.some(a => a.id === b.sourceFileAssetId && a.content_hash === b.contentHash), 'ASSET_HASH')
    const matches = targets.filter(f => f.source_file_asset_id === b.sourceFileAssetId && f.role === b.role)
    requireProof(matches.length === 1 && matches[0].role_source === 'system' &&
      matches[0].sort_order === source.sort_order && matches[0].is_primary === source.is_primary, 'TARGET_BINDING')
    const target = matches[0]
    const valid = id => links.some(l => l.file_binding_id === id && l.ordinal === source.sort_order && l.content_hash === b.contentHash)
    requireProof(valid(target.id) && (links.length === 3 || valid(source.id)), 'LINK_MISMATCH')
    return { source: source.id, target: target.id, asset: b.sourceFileAssetId, role: b.role, ordinal: source.sort_order, hash: b.contentHash }
  })
  requireProof(new Set(pairs.flatMap(p => [p.source,p.target])).size === 6 && [3,6].includes(links.length), 'AMBIGUOUS_LINKS')
  return { scope, files, assets, links, pairs, detach: links.length === 6 ? pairs.map(p => p.source) : [] }
}

export async function repair(db, workId, apply, identity) {
  requireProof(apply === undefined || /^[a-f0-9]{64}$/.test(apply), 'INVALID_FINGERPRINT')
  await db.query(apply ? 'BEGIN ISOLATION LEVEL SERIALIZABLE' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  try {
    await db.query("SET LOCAL search_path=pg_catalog,ai_pdm_core; SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='10s'")
    const { rows: [server] } = await db.query(`SELECT current_database() AS name,oid::text AS oid,
      host(inet_server_addr()) AS host,inet_server_port() AS port,pg_postmaster_start_time() AS started
      FROM pg_database WHERE datname=current_database()`)
    requireProof(server.host === '127.0.0.1' && server.name === identity.name && server.port === identity.port &&
      server.oid === identity.oid && server.started.toISOString() === identity.started, 'DATABASE_MISMATCH')
    const before = await inspect(db, workId, Boolean(apply))
    const fingerprint = digest({ server, before })
    const result = { workId, company: before.scope.company_id, source: before.scope.source, target: before.scope.target,
      pairs: before.pairs, detach: before.detach, fingerprint, applied: 0 }
    if (apply && before.detach.length) {
      requireProof(apply === fingerprint, 'FINGERPRINT_CHANGED')
      const deleted = await db.query('DELETE FROM drawing_revision_work_files WHERE work_id=$1 AND file_binding_id=ANY($2::text[])',
        [workId, before.detach])
      const after = await inspect(db, workId, true)
      const expected = { ...before, links: before.links.filter(l => !before.detach.includes(l.file_binding_id)), detach: [] }
      requireProof(deleted.rowCount === 3 && digest(after) === digest(expected), 'POSTCONDITION')
      result.applied = deleted.rowCount
    }
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  }
}

async function main() {
  const { values } = parseArgs({ options: { 'work-id': { type: 'string' }, apply: { type: 'string' } } })
  requireProof(values['work-id'], 'WORK_ID_REQUIRED')
  const binding = JSON.parse(readFileSync(new URL('../.local-host.local.json', import.meta.url), 'utf8'))
  const url = new URL(binding.databaseUrl)
  const identity = { name: 'jenfu_local_shared_daily', port: 51870, oid: '16388', started: '2026-12-14T03:04:30.643Z' }
  requireProof(['postgres:','postgresql:'].includes(url.protocol) && url.hostname === '127.0.0.1' &&
    Number(url.port) === identity.port && url.pathname === '/' + identity.name && url.username && url.password, 'LOCAL_BINDING')
  const db = new pg.Client({ host: '127.0.0.1', port: identity.port, database: identity.name, ssl: false,
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), connectionTimeoutMillis: 5000 })
  try {
    await db.connect()
    console.log(JSON.stringify(await repair(db, values['work-id'], values.apply, identity), null, 2))
  } finally {
    await db.end()
  }
}

if (import.meta.main) main().catch(error => {
  console.error(error.message.startsWith('DEV135_') ? error.message : 'DEV135_FAILED ' + (error.code ?? 'UNKNOWN'))
  process.exitCode = 1
})
