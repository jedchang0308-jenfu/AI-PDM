// Owner-only initializer/launcher for the Platform-managed DEV-023 disposable
// cluster. Reads private transport config; never prints credentials or keys.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash, randomBytes } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { buildLocalDev090MigrationSource } from './lib/dev126-local-native-bootstrap-owner.mjs'
import pg from 'pg'
import { compileOwnMigrations } from './lib/dev122-own-postgres-fixture.mjs'
import { migrationNumber } from './lib/dev134-migration-version.mjs'
import { assertOwnedFixtureCatalog } from './lib/dev134-fixture-catalog.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const task = path.resolve(root, process.env.DEV134_TASK_DIR ?? '.tmp/dev134-integration')
if (!task.startsWith(path.join(root, '.tmp') + path.sep)) throw Error('DEV134_TASK_DIR_OUTSIDE_OWNER_TMP')
const privatePath = process.env.DEV134_PLATFORM_PRIVATE_RECORD
if (!privatePath || !path.isAbsolute(privatePath)) throw Error('DEV134_PRIVATE_RECORD_REQUIRED')
const privateStat = fs.lstatSync(privatePath)
if (!privateStat.isFile() || privateStat.isSymbolicLink() || privateStat.size > 64 * 1024) throw Error('DEV134_PRIVATE_RECORD_INVALID')
const config = JSON.parse(fs.readFileSync(privatePath, 'utf8'))
if (config.format !== 'jenfu.dev023.local-owner-environment.v1' || config.database !== 'jenfu_local_dev023'
  || config.handle.host !== '127.0.0.1' || !Number.isInteger(config.handle.port)
  || config.roles.ai_pdm !== 'jenfu_ai_pdm_runtime' || config.origins.ai_pdm !== 'http://localhost:12025'
  || config.origins.platform !== 'http://localhost:12023' || process.env.K_SERVICE) throw Error('DEV134_TARGET_INVALID')
fs.mkdirSync(task, { recursive: true })
const admin = new pg.Client({ host: config.handle.host, port: config.handle.port, database: config.database,
  user: 'postgres', application_name: 'dev134-ai-pdm-owner-initializer', connectionTimeoutMillis: 5000 })
const normalize = value => path.resolve(value).replaceAll('\\', '/').toLowerCase()
const hash = value => createHash('sha256').update(value).digest('hex')
const markerVersion = 'ai-pdm.dev134.disposable-native.v1'
const profile = JSON.parse(fs.readFileSync(path.join(root, 'config/release/dev117-ai-pdm-independent-production-v3.json'), 'utf8'))
const baseline = compileOwnMigrations(root)
const additions = profile.migrations.entries.slice(baseline.length)
  .filter(entry => !/\/11[23]_dev134_/u.test(entry.path)).map(entry => {
  const source = fs.readFileSync(path.join(root, entry.path), 'utf8')
  if (hash(source) !== entry.sha256) throw Error('DEV134_SOURCE_HASH_MISMATCH')
  return { ordinal: migrationNumber(entry.path), sourcePath: entry.path, sql: source, sourceHash: hash(source) }
})
const aiSql = fs.readFileSync(path.join(root, 'db/postgres/112_dev134_ai_app_sessions.sql'), 'utf8')
const migrations = [...baseline, ...additions, { ordinal: migrationNumber('db/postgres/112_dev134_ai_app_sessions.sql'), sourcePath: 'db/postgres/112_dev134_ai_app_sessions.sql', sql: aiSql, sourceHash: hash(aiSql) }]
if (new Set(migrations.map(entry => entry.ordinal)).size !== migrations.length) throw Error('DEV134_DUPLICATE_MIGRATION_CHECKPOINT')
const expected = hash(JSON.stringify(migrations.map(entry => [entry.sourcePath, entry.sourceHash])))
function assertExistingHandoffAuthorization() {
  const file = path.join(task, 'owner-handoff-authorization.json')
  if (!fs.existsSync(file)) throw Error('DEV134_EXISTING_CONTRACT_HANDOFF_NOT_AUTHORIZED')
  const authorization = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (authorization.humanQuote !== '授權本次 disposable owner 交接'
    || authorization.target.database !== config.database || authorization.target.port !== config.handle.port
    || normalize(authorization.target.data_directory) !== normalize(config.handle.dataRoot)
    || authorization.target.definition_sha256 !== 'e19e09e08ee049a5f32b587a47d493687e51c97bd4e675501e137a8b3a4e1a9e'
    || authorization.oldSchemaOwner !== 'jenfu_platform_migrator' || authorization.newSchemaOwner !== 'jenfu_ai_pdm_migrator') {
    throw Error('DEV134_EXISTING_CONTRACT_HANDOFF_NOT_AUTHORIZED')
  }
}
async function publishBaselineCatalog() {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'config/access-control/jenfu-role-catalog.v1.json'), 'utf8'))
  await admin.query(`INSERT INTO ai_pdm_contract.role_catalog_publications
    (catalog_version,contract_version,application_id,published_at,catalog_sha256,status,published_by)
    VALUES($1,$2,$3,$4,$5,'active','DEV134 disposable source prerequisite')`,
  [catalog.catalogVersion, catalog.contractVersion, catalog.applicationId, catalog.publishedAt, catalog.catalogSha256])
  for (const [order, role] of catalog.roles.entries()) await admin.query(`INSERT INTO ai_pdm_contract.role_catalog_entries
    (catalog_version,display_order,stable_role_id,role_code,display_name,assignable,risk,subject_kind,
     recommendation_allowed,delegation_allowed,allowed_scope_kinds,assignment_tier,permissions,metadata,role_definition_hash)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
  [catalog.catalogVersion, order, role.stableRoleId, role.roleCode, role.displayName, role.assignable, role.risk, role.subjectKind,
    role.recommendationAllowed, role.delegationAllowed, JSON.stringify(role.allowedScopeKinds), role.assignmentTier,
    JSON.stringify(role.permissions), role.metadata ?? null, role.roleDefinitionHash])
  await admin.query(`INSERT INTO ai_pdm_contract.active_role_catalog(application_id,catalog_version,activated_at,activated_by,activation_reason)
    VALUES($1,$2,$3,'DEV134 fixture','committed baseline')`, [catalog.applicationId, catalog.catalogVersion, catalog.publishedAt])
}
let initialized = false
try {
  await admin.connect()
  const { rows: [state] } = await admin.query(`SELECT current_database() AS database,host(inet_server_addr()) AS address,
    inet_server_port() AS port,current_setting('data_directory') AS directory,
    to_regclass('ai_pdm_core.dev134_fixture_marker')::text AS marker,
    EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='ai_pdm_core') AS schema_exists,
    EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='ai_pdm_contract') AS contract_exists,
    (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='ai_pdm_contract') AS contract_owner`)
  if (state.database !== config.database || state.address !== '127.0.0.1' || state.port !== config.handle.port
    || normalize(state.directory) !== normalize(config.handle.dataRoot)) throw Error('DEV134_LIVE_MARKER_MISMATCH')
  let completed = []
  if (state.marker) {
    const { rows: [marker] } = await admin.query('SELECT version,source_hash,complete,completed FROM ai_pdm_core.dev134_fixture_marker')
    if (marker?.version !== markerVersion || marker.source_hash !== expected) throw Error('DEV134_EXISTING_FIXTURE_MISMATCH')
    initialized = marker.complete
    completed = marker.completed
  }
  if (!initialized) {
    if (!state.marker) {
    if (state.schema_exists) throw Error('DEV134_EXISTING_OWNER_SCHEMA_REQUIRES_REVIEW')
    if (state.contract_exists) {
    if (state.contract_owner === 'jenfu_ai_pdm_migrator') {
      const { rows } = await admin.query(`SELECT c.relname,c.relkind,pg_get_userbyid(c.relowner) AS owner,
        CASE WHEN c.relkind='v' THEN encode(sha256(convert_to(pg_get_viewdef(c.oid,true),'UTF8')),'hex') END AS definition_sha256
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='ai_pdm_contract'`)
      assertOwnedFixtureCatalog(state.contract_owner, rows)
      // 055 replaces this exact view in place. Preserve the OID used by Org's
      // already-installed grants views instead of stranding them on a renamed stub.
    } else {
      assertExistingHandoffAuthorization()
      const { rows } = await admin.query(`SELECT c.relname,c.relkind,pg_get_userbyid(c.relowner) AS owner
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='ai_pdm_contract'`)
      if (rows.length !== 1 || rows[0].relname !== 'v_application_role_catalog_v1' || rows[0].relkind !== 'v'
        || rows[0].owner !== 'jenfu_platform_migrator') throw Error('DEV134_EXISTING_CONTRACT_REQUIRES_REVIEW')
      await admin.query(`ALTER VIEW ai_pdm_contract.v_application_role_catalog_v1 RENAME TO dev134_prior_application_role_catalog_v1;
        ALTER SCHEMA ai_pdm_contract OWNER TO jenfu_ai_pdm_migrator`)
    }
    }
    await admin.query(`GRANT CREATE ON DATABASE jenfu_local_dev023 TO jenfu_ai_pdm_migrator;
      CREATE SCHEMA ai_pdm_core AUTHORIZATION jenfu_ai_pdm_migrator;
      CREATE SCHEMA IF NOT EXISTS ai_pdm_contract AUTHORIZATION jenfu_ai_pdm_migrator;
      SET search_path=ai_pdm_core,pg_catalog;
      CREATE TABLE ai_pdm_core.dev134_fixture_marker(version text PRIMARY KEY,source_hash text NOT NULL,complete boolean NOT NULL DEFAULT false,completed text[] NOT NULL DEFAULT '{}');
      ALTER TABLE ai_pdm_core.dev134_fixture_marker OWNER TO jenfu_ai_pdm_migrator`)
    await admin.query('INSERT INTO ai_pdm_core.dev134_fixture_marker(version,source_hash) VALUES($1,$2)', [markerVersion, expected])
    }
    await admin.query('SET search_path=ai_pdm_core,pg_catalog')
    // The human-authorized disposable contract handoff preserves the old
    // definition and completes its ownership before native 055's schema-wide
    // privilege hardening. Never applies to any non-fixture schema.
    if (!completed.includes('055')) {
      const { rows: archived } = await admin.query(`SELECT pg_get_userbyid(c.relowner) AS owner,
        pg_get_viewdef(c.oid,true) AS definition FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='ai_pdm_contract' AND c.relname='dev134_prior_application_role_catalog_v1' AND c.relkind='v'`)
      if (archived.length === 1 && archived[0].owner === 'jenfu_platform_migrator') {
        assertExistingHandoffAuthorization()
        if (hash(archived[0].definition) !== 'e19e09e08ee049a5f32b587a47d493687e51c97bd4e675501e137a8b3a4e1a9e') throw Error('DEV134_PRIOR_VIEW_DRIFT')
        await admin.query('ALTER VIEW ai_pdm_contract.dev134_prior_application_role_catalog_v1 OWNER TO jenfu_ai_pdm_migrator')
      }
    }
    for (const entry of migrations) {
      if (completed.includes(entry.ordinal)) continue
      try { await admin.query(entry.sql) } catch (error) { console.error(JSON.stringify({ failedMigration: entry.sourcePath, code: error.code ?? 'unknown', message: error.message })); throw Error('DEV134_MIGRATION_FAILED') }
      await admin.query('RESET ROLE; SET search_path=ai_pdm_core,pg_catalog')
      if (entry.ordinal === '055') await publishBaselineCatalog()
      await admin.query('UPDATE ai_pdm_core.dev134_fixture_marker SET completed=array_append(completed,$1)', [entry.ordinal])
    }
    await admin.query(`GRANT USAGE ON SCHEMA ai_pdm_core,ai_pdm_contract TO jenfu_ai_pdm_runtime`)
    await seedBusiness()
    await admin.query('UPDATE ai_pdm_core.dev134_fixture_marker SET complete=true WHERE version=$1', [markerVersion])
    initialized = true
  }
  await prepareNativeBusinessFixture()
  const aclPath = 'db/postgres/113_dev134_native_catalog_consumer_acl.sql'
  const aclSql = fs.readFileSync(path.join(root, aclPath), 'utf8')
  await admin.query(aclSql)
  await admin.query('RESET ROLE')
  fs.writeFileSync(path.join(task, 'owner-receipt.json'), JSON.stringify({ markerVersion, database: config.database,
    port: config.handle.port, dataDirectory: state.directory, sourceHash: expected, initialized,
    forwardContractAcl: { path: aclPath, sha256: hash(aclSql), consumer: 'jenfu_orgmaster_migrator', object: 'ai_pdm_contract.v_application_role_catalog_v1' },
    appOrigin: config.origins.ai_pdm, businessData: 'SYNTHETIC', nativeActorAcceptance: 'NOT_RUN', productionWrites: false }, null, 2))
  console.log(JSON.stringify({ status: 'OWNER_SCHEMA_READY', receipt: path.join(task, 'owner-receipt.json'), origin: config.origins.ai_pdm }))
  const definition = JSON.parse(fs.readFileSync(path.join(root, 'config/access-control/administrative-capability-definition.v1.json'), 'utf8'))
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
  const definitionSha256 = hash(JSON.stringify(canonical(definition)))
  if (definitionSha256 !== 'cb5faa69f9adf0055f0ee9fb2dd72840a94823d18a802ff8f6b8654355e630e4') throw Error('DEV134_ADMIN_DEFINITION_DRIFT')
  fs.writeFileSync(path.join(task, 'administration-definition-readback.json'), JSON.stringify({
    applicationId: definition.applicationId, definitionVersion: definition.definitionVersion, definitionSha256,
    profileId: definition.profileId, allApplicationCapabilities: definition.allApplicationCapabilities,
    definitionStorage: 'application-owned immutable source artifact consumed by src/lib/administrative-capability-definition.ts',
    nativeSchemaReceipt: path.join(task, 'owner-receipt.json'), targetDatabase: config.database, dataDirectory: state.directory,
    appOrigin: config.origins.ai_pdm, principalGrantStatus: 'NOT_GRANTED_BY_THIS_OWNER', syntheticOnly: true
  }, null, 2))
} finally { await admin.end() }

async function prepareNativeBusinessFixture() {
  const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim()
  const native = buildLocalDev090MigrationSource(fs.readFileSync(path.join(root, 'db/postgres/043_inline_relation_matrix.sql')), sourceRevision)
  await admin.query('BEGIN')
  try {
    await admin.query('SET LOCAL ROLE jenfu_ai_pdm_migrator')
    await native.before(admin)
    const { rows: [marker] } = await admin.query('SELECT completed FROM ai_pdm_core.dev134_fixture_marker FOR UPDATE')
    if (!marker.completed.includes('043-local')) {
      const { rows: [control] } = await admin.query('SELECT mode,schema_hash,expected_commit FROM ai_pdm_core.pdm_workbench_state_authority_control WHERE id=1 FOR UPDATE')
      if (control.mode !== 'legacy_only' || control.schema_hash !== 'dev087-v1' || control.expected_commit !== '') throw Error('DEV134_NATIVE_BASELINE_DRIFT')
      // Exact native forward-only source includes relation-work/quarantine guards.
      await admin.query(native.entry.sql)
      await admin.query("UPDATE ai_pdm_core.pdm_workbench_state_authority_control SET expected_commit='local-dev' WHERE id=1 AND mode='canonical_only' AND schema_hash='dev090-v1'")
      await admin.query("UPDATE ai_pdm_core.dev134_fixture_marker SET completed=array_append(completed,'043-local')")
    }
    const { rows: [control] } = await admin.query('SELECT mode,schema_hash,expected_commit FROM ai_pdm_core.pdm_workbench_state_authority_control WHERE id=1')
    if (control.mode !== 'canonical_only' || control.schema_hash !== 'dev090-v1' || control.expected_commit !== 'local-dev') throw Error('DEV134_NATIVE_AUTHORITY_DRIFT')
    const bytes = Buffer.alloc(9 * 1024 * 1024 + 31, 77)
    bytes.write('ISO-10303-21;\n/* DEV134 SYNTHETIC BYTES; NOT VALID CAD GEOMETRY */\n')
    const sha256 = hash(bytes), key = 'dev134-fixture/large-original.step'
    const file = path.join(task, 'repository', key)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    if (fs.existsSync(file)) { if (hash(fs.readFileSync(file)) !== sha256) throw Error('DEV134_FILE_FIXTURE_DRIFT') }
    else fs.writeFileSync(file, bytes, { flag: 'wx' })
    if (!marker.completed.includes('large-original-v1')) {
      // Build fixture content while preparing, then use the native allowed state
      // transition. Never disable the immutable controlled-file triggers.
      await admin.query(`INSERT INTO ai_pdm_core.drawing_numbers(id,company_id,part_root_id,drawing_number,purpose_code,sequence_no,created_by)
        VALUES('dev134-number-file','company-jenfu','dev134-root','Z9001-M04','M',4,'dev134-fixture-owner');
        INSERT INTO ai_pdm_core.drawings(id,company_id,drawing_number,lifecycle_state,formal_drawing_number_id,part_root_id,purpose_code,created_by)
        VALUES('dev134-drawing-file','company-jenfu','Z9001-M04','drawing_preparation','dev134-number-file','dev134-root','M','dev134-fixture-owner');
        INSERT INTO ai_pdm_core.drawing_revisions(id,company_id,drawing_id,revision,lifecycle_state,created_by)
        VALUES('dev134-revision-file','company-jenfu','dev134-drawing-file','1.0','preparing','dev134-fixture-owner')`)
      await admin.query(`INSERT INTO ai_pdm_core.file_assets(id,storage_provider,storage_key,file_name,file_ext,mime_type,file_size,content_hash,
        linked_entity_type,linked_entity_id,document_category,uploaded_by)
        VALUES('dev134-large-original','local_repository',$1,'DEV134-synthetic-large.step','.step','application/step',$2,$3,
        'drawing_revision','dev134-revision-file','cad_3d','dev134-fixture-owner')`, [key, bytes.length, sha256])
      await admin.query(`INSERT INTO ai_pdm_core.drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role,role_source,is_primary,created_by)
        VALUES('dev134-file-binding','company-jenfu','dev134-revision-file','dev134-large-original','cad_3d','system',1,'dev134-fixture-owner');
        UPDATE ai_pdm_core.drawing_revisions SET lifecycle_state='released' WHERE id='dev134-revision-file';
        UPDATE ai_pdm_core.drawings SET lifecycle_state='released' WHERE id='dev134-drawing-file';
        INSERT INTO ai_pdm_core.canonical_workbench_states(id,company_id,entity_type,canonical_entity_id,data_layer,revision_id)
        VALUES('dev134-file-state','company-jenfu','drawing','dev134-drawing-file','drawing_production','dev134-revision-file');
        UPDATE ai_pdm_core.dev134_fixture_marker SET completed=array_append(completed,'large-original-v1')`)
    }

    if (!marker.completed.includes('commands-v1')) {
      await admin.query(`INSERT INTO ai_pdm_core.part_roots(id,company_id,root_code,core_name,item_kind,created_by)
        VALUES('dev134-command-root','company-jenfu','Z9134','DEV134 原生命令專用合成試件','manufactured','dev134-fixture-owner');
        INSERT INTO ai_pdm_core.part_numbers(id,company_id,part_root_id,part_number,sequence_no,sequence_code,part_name,item_kind,created_by,record_status)
        VALUES('dev134-parity-command-part','company-jenfu','dev134-command-root','Z9134-P01',1,'01','DEV134 命令專用','manufactured','dev134-fixture-owner','Active');
        INSERT INTO ai_pdm_core.canonical_workbench_states(id,company_id,entity_type,canonical_entity_id,data_layer)
        VALUES('dev134-command-part-state','company-jenfu','part','dev134-parity-command-part','part_formal');
        UPDATE ai_pdm_core.dev134_fixture_marker SET completed=array_append(completed,'commands-v1')`)
    }

    if (!marker.completed.includes('workbench-state-ids-v1')) {
      const rows = [
        ...[1,2,3].map(index => [`dev134-part-state-${index}`,`dev134-part-${index}`,'part',`13400000-0000-4000-8000-00000000010${index}`]),
        ...[1,2,3].map(index => [`dev134-drawing-state-${index}`,`dev134-drawing-${index}`,'drawing',`13400000-0000-4000-8000-00000000020${index}`]),
        ['dev134-file-state','dev134-drawing-file','drawing','13400000-0000-4000-8000-000000000204'],
        ['dev134-command-part-state','dev134-parity-command-part','part','13400000-0000-4000-8000-000000000104']
      ]
      for (const [before,entity,type,id] of rows) {
        const result = await admin.query('UPDATE ai_pdm_core.canonical_workbench_states SET id=$1 WHERE id=$2 AND canonical_entity_id=$3 AND entity_type=$4 AND company_id=$5 RETURNING id', [id,before,entity,type,'company-jenfu'])
        if (result.rowCount !== 1) throw Error('DEV134_OWNED_WORKBENCH_FIXTURE_DRIFT')
        await admin.query(`INSERT INTO ai_pdm_core.pdm_workbench_aggregates(id,company_id,entity_type,canonical_entity_id)
          VALUES($1,'company-jenfu',$2,$3) ON CONFLICT(company_id,entity_type,canonical_entity_id) DO NOTHING`, [`dev134-aggregate-${entity}`,type,entity])
      }
      await admin.query("UPDATE ai_pdm_core.dev134_fixture_marker SET completed=array_append(completed,'workbench-state-ids-v1')")
    }
    const { rows: [asset] } = await admin.query("SELECT content_hash,file_size,storage_key FROM ai_pdm_core.file_assets WHERE id='dev134-large-original'")
    if (asset.content_hash !== sha256 || Number(asset.file_size) !== bytes.length || asset.storage_key !== key) throw Error('DEV134_FILE_RECORD_DRIFT')
    await admin.query('COMMIT')
    fs.writeFileSync(path.join(task, 'business-fixture-readback.json'), JSON.stringify({ syntheticOnly: true,
      database: config.database, nativeAuthority: control, nativeForward: { path: native.entry.path, sha256: native.entry.sourceSha256, sourceRevision },
      attachment: { fileAssetId: 'dev134-large-original', context: 'drawing_revision', contextId: 'dev134-revision-file', bindingId: 'dev134-file-binding',
        bytes: bytes.length, sha256, mimeType: 'application/step', geometryValidity: 'SYNTHETIC_BYTES_NOT_CAD_ACCEPTANCE' } }, null, 2))
  } catch (error) { await admin.query('ROLLBACK'); throw error }
}

async function seedBusiness() {
  await admin.query(`INSERT INTO ai_pdm_core.companies(id,company_code,display_name) VALUES('company-jenfu','JENFU','鉦富測試') ON CONFLICT DO NOTHING;
    INSERT INTO ai_pdm_core.users(id,display_name,email,role,company_id) VALUES('dev134-fixture-owner','DEV134 合成建檔者',NULL,'Engineer','company-jenfu');
    INSERT INTO ai_pdm_core.role_priority_versions(id,version_code,priority_json,status)
      VALUES('dev134-role-priority','dev134-v1','["system_admin","pdm_admin","rd_manager","production_planning","qa","rd","manufacturing","procurement","external_specialist"]','active');`)
  await admin.query(`INSERT INTO ai_pdm_core.part_roots(id,company_id,root_code,core_name,item_kind,created_by)
    VALUES('dev134-root','company-jenfu','Z9001','DEV134 完整性試件','manufactured','dev134-fixture-owner')`)
  for (let index = 1; index <= 3; index++) {
    const part = `Z9001-P${String(index).padStart(2, '0')}`
    await admin.query(`INSERT INTO ai_pdm_core.part_numbers(id,company_id,part_root_id,part_number,sequence_no,sequence_code,part_name,item_kind,created_by)
      VALUES($1,'company-jenfu','dev134-root',$2,$3,$4,$5,'manufactured','dev134-fixture-owner')`,
    [`dev134-part-${index}`, part, index, String(index).padStart(2, '0'), `DEV134 試件 ${index}`])
    await admin.query(`INSERT INTO ai_pdm_core.canonical_workbench_states
      (id,company_id,entity_type,canonical_entity_id,data_layer) VALUES($1,'company-jenfu','part',$2,'part_formal')`,
    [`dev134-part-state-${index}`, `dev134-part-${index}`])
    const drawing = `Z9001-M${String(index).padStart(2, '0')}`
    await admin.query(`INSERT INTO ai_pdm_core.drawing_numbers(id,company_id,part_root_id,drawing_number,purpose_code,sequence_no,created_by)
      VALUES($1,'company-jenfu','dev134-root',$2,'M',$3,'dev134-fixture-owner');`, [`dev134-number-${index}`, drawing, index])
    await admin.query(`INSERT INTO ai_pdm_core.drawings
      (id,company_id,drawing_number,lifecycle_state,formal_drawing_number_id,part_root_id,purpose_code,created_by)
      VALUES($1,'company-jenfu',$2,'released',$3,'dev134-root','M','dev134-fixture-owner')`,
    [`dev134-drawing-${index}`, drawing, `dev134-number-${index}`])
    for (const [revision, state] of [['1.0','superseded'], ['1.1','released']]) await admin.query(`INSERT INTO ai_pdm_core.drawing_revisions
      (id,company_id,drawing_id,revision,lifecycle_state,created_by) VALUES($1,'company-jenfu',$2,$3,$4,'dev134-fixture-owner')`,
    [`dev134-revision-${index}-${revision}`, `dev134-drawing-${index}`, revision, state])
    await admin.query(`INSERT INTO ai_pdm_core.canonical_workbench_states
      (id,company_id,entity_type,canonical_entity_id,data_layer,revision_id)
      VALUES($1,'company-jenfu','drawing',$2,'drawing_production',$3)`,
    [`dev134-drawing-state-${index}`, `dev134-drawing-${index}`, `dev134-revision-${index}-1.1`])
    await admin.query(`INSERT INTO ai_pdm_core.drawing_part_links(id,drawing_number_id,part_number_id,link_type)
      VALUES($1,$2,$3,'reference')`, [`dev134-link-${index}`, `dev134-number-${index}`, `dev134-part-${index}`])
  }
}
if (initialized && process.argv.includes('--rotate-session-key')) {
  // The caller must stop this task's runtime first. A new process loads only
  // this key: no previous-key grace period is retained after an exposure.
  const legacyFile = path.join(task, 'runtime.json'), privateFile = path.join(task, 'session.private.json')
  let generation = 0
  for (const file of [legacyFile, privateFile]) if (fs.existsSync(file)) {
    if (!fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink()) throw Error('DEV134_SESSION_KEY_RECORD_INVALID')
    const prior = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!/^[a-f0-9]{96}$/u.test(prior.sessionKey)) throw Error('DEV134_SESSION_KEY_RECORD_INVALID')
    if (file === privateFile) {
      if (prior.format !== 'ai-pdm.dev134.session-key.private.v1' || !Number.isSafeInteger(prior.generation)) throw Error('DEV134_SESSION_KEY_RECORD_INVALID')
      generation = prior.generation
    }
  }
  const nextFile = path.join(task, 'session.next.private.json')
  fs.writeFileSync(nextFile, JSON.stringify({ format: 'ai-pdm.dev134.session-key.private.v1', generation: generation + 1,
    sessionKey: randomBytes(48).toString('hex') }), { flag: 'wx', mode: 0o600 })
  fs.renameSync(nextFile, privateFile)
  if (fs.existsSync(legacyFile)) fs.unlinkSync(legacyFile)
  fs.writeFileSync(path.join(task, 'session-key-rotation-receipt.json'), JSON.stringify({
    format: 'ai-pdm.dev134.session-key-rotation.v1', database: config.database, generation: generation + 1,
    rotatedAt: new Date().toISOString(), previousKeyAccepted: false, legacySecretFileRemoved: true,
    scope: 'this task disposable PDM session signer only; shared workload keys and all other applications unchanged' }, null, 2))
}
if (initialized && process.argv.includes('--start')) {
  const runtimeConfig = path.join(task, 'session.private.json')
  const local = JSON.parse(fs.readFileSync(runtimeConfig, 'utf8'))
  if (local.format !== 'ai-pdm.dev134.session-key.private.v1' || !/^[a-f0-9]{96}$/u.test(local.sessionKey)) throw Error('DEV134_SESSION_KEY_RECORD_INVALID')
  const environment = config.environment
  const project = environment.JENFU_FIREBASE_PROJECT_ID
  const dbUrl = new URL(`postgresql://127.0.0.1:${config.handle.port}/${config.database}`)
  dbUrl.username = 'dev023_ai_pdm'; dbUrl.password = config.passwords.ai_pdm
  const env = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --dns-result-order=ipv4first`.trim(),
    NODE_ENV: 'development', PDM_AI_ENABLED: '1', PDM_AI_LOCAL_DIAGNOSTICS: '1', PDM_AI_ENVIRONMENT: 'local', PORTAL_AI_ENVIRONMENT: 'local',
    PDM_AI_ORIGIN: config.origins.ai_pdm, PDM_AI_PLATFORM_ORIGIN: config.origins.platform,
    JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY: config.keys.ai_pdm,
    JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON: JSON.stringify(config.publicKeys), PDM_DB_PROVIDER: 'postgres',
    PDM_POSTGRES_URL: dbUrl.href, DEV010_N2_DATABASE_BOUNDARY: 'required', PDM_DATA_DIR: path.join(task, 'data'),
    PDM_REPOSITORY_DIR: path.join(task, 'repository'), PDM_NEXT_DIST_DIR: '.tmp/dev134-integration/next',
    PDM_AUTH_MODE: 'firebase_bff', PDM_JENFU_PLATFORM_AUTH_MODE: 'on', PDM_JENFU_ENTITLEMENT_MODE: 'enforce',
    JENFU_FIREBASE_PROJECT_ID: project, JENFU_IDENTITY_ISSUER: environment.JENFU_IDENTITY_ISSUER,
    JENFU_IDENTITY_AUDIENCE: environment.JENFU_IDENTITY_AUDIENCE, PDM_FIREBASE_PROJECT_ID: project,
    PDM_SESSION_ISSUER: config.origins.ai_pdm, PDM_SESSION_AUDIENCE: 'ai-pdm-dev023-local',
    PDM_SESSION_CURRENT_KEY_ID: 'dev134-local', PDM_SESSION_CURRENT_SECRET: local.sessionKey,
    PDM_SESSION_REVOCATION_ENABLED: '1', PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED: '1',
    PDM_PUBLIC_BASE_URL: config.origins.ai_pdm, PDM_COOKIE_SECURE: 'false', PDM_STORAGE_PROVIDER: 'local_repository',
    PDM_BUILD_COMMIT: 'local-dev', PDM_SHARED_WORK_REVIEW_WRITE_ENABLED: '1',
    PDM_JENFU_SSO_BROKER_ORIGIN: config.origins.platform, PDM_JENFU_SSO_HANDOFF_MODE: 'on',
    PDM_JENFU_SSO_ISSUER: config.origins.platform, PDM_ENABLE_GCP_SECRET_READS: 'false', PDM_ENABLE_GCP_SECRET_WRITES: 'false' }
  delete env.PDM_SESSION_PREVIOUS_KEY_ID
  delete env.PDM_SESSION_PREVIOUS_SECRET
  fs.mkdirSync(env.PDM_DATA_DIR, { recursive: true }); fs.mkdirSync(env.PDM_REPOSITORY_DIR, { recursive: true })
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '12025'],
    { cwd: root, env, windowsHide: true, stdio: 'inherit' })
  fs.writeFileSync(path.join(task, 'runtime-owner.json'), JSON.stringify({ purpose: 'DEV-134 AI-PDM delegated/native parity',
    runnerPid: process.pid, runtimePid: child.pid, startedAt: new Date().toISOString(), port: 12025, origin: config.origins.ai_pdm, cleanup: 'owner stops exact child after Platform integration returns control' }))
  console.log(JSON.stringify({ status: 'STARTED', pid: child.pid, port: 12025, normalEntry: 'http://localhost:12025' }))
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
  child.on('exit', code => { process.exitCode = code ?? 1 })
}
