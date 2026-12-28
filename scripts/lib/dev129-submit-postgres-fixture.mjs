/** Add only the owning application's columns used by its real canonical work,
 * strict review-package builder and submit transaction to the disposable PG fixture. */
export async function installDev129SubmitFixture(client, prefix="submit") {
  if(!/^[a-z]+$/u.test(prefix))throw new Error("INVALID_FIXTURE_PREFIX");
  const rootCode=prefix.toUpperCase();
  const installed=await client.queryOne("SELECT to_regclass('ai_pdm_core.drawing_rd_branches') AS installed");
  if(!installed?.installed)await client.execute(`
    ALTER TABLE part_roots ADD COLUMN root_code text DEFAULT 'FIXTURE';
    ALTER TABLE drawings ADD COLUMN IF NOT EXISTS formal_drawing_number_id text,ADD COLUMN IF NOT EXISTS drawing_number text,
      ADD COLUMN purpose_code text DEFAULT 'M',ADD COLUMN purpose_description text DEFAULT 'Fixture drawing',
      ADD COLUMN workspace_id text,ADD COLUMN updated_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    ALTER TABLE drawing_revisions ADD COLUMN IF NOT EXISTS revision text DEFAULT '0.1',ADD COLUMN lifecycle_state text DEFAULT 'preparing',
      ADD COLUMN IF NOT EXISTS policy_snapshot_json text DEFAULT '{}',ADD COLUMN row_version integer DEFAULT 1,ADD COLUMN created_by text,
      ADD COLUMN updated_by text,ADD COLUMN updated_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    ALTER TABLE drawing_revision_works ADD COLUMN branch_id text,ADD COLUMN target_claim_id text,
      ADD COLUMN proposed_payload text DEFAULT '{}',ADD COLUMN base_hash text DEFAULT 'fixture-base';
    ALTER TABLE canonical_workbench_states ADD COLUMN id text,ADD COLUMN entity_type text,ADD COLUMN canonical_entity_id text,
      ADD COLUMN data_layer text,ADD COLUMN branch_id text,ADD COLUMN revision_id text;
    ALTER TABLE drawing_numbers ADD COLUMN part_root_id text,ADD COLUMN record_status text DEFAULT 'Draft',
      ADD COLUMN updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,ADD COLUMN purpose_code text DEFAULT 'M',
      ADD COLUMN purpose_description text DEFAULT 'Fixture drawing',ADD COLUMN is_primary_manufacturing integer DEFAULT 0;
    ALTER TABLE part_numbers ADD COLUMN part_root_id text,ADD COLUMN IF NOT EXISTS part_name text;
    CREATE TABLE part_change_works(id text PRIMARY KEY,company_id text,part_id text,owner_user_id text,proposed_payload jsonb DEFAULT '{}');
    ALTER TABLE drawing_part_links ADD COLUMN IF NOT EXISTS link_type text DEFAULT 'reference';
    ALTER TABLE file_assets ADD COLUMN hash_algorithm text DEFAULT 'SHA-256',ADD COLUMN created_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    ALTER TABLE pdm_work_review_requests ADD COLUMN created_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    CREATE TABLE drawing_rd_branches(id text PRIMARY KEY,company_id text,drawing_id text,base_production_revision_id text,
      latest_approved_revision_id text,status text DEFAULT 'open',row_version integer DEFAULT 1);
    CREATE TABLE drawing_revision_claims(id text PRIMARY KEY,company_id text,drawing_id text,branch_id text,target_major integer,
      target_minor integer,target_label text,predecessor_revision_id text,claim_state text DEFAULT 'work');
    CREATE TABLE pdm_workbench_aggregates(id text PRIMARY KEY,company_id text,entity_type text,canonical_entity_id text,
      open_branch_count integer,row_version integer DEFAULT 1,updated_at timestamptz DEFAULT CURRENT_TIMESTAMP);
    ALTER TABLE drawing_recognition_sessions ADD COLUMN drawing_id text, ADD COLUMN IF NOT EXISTS drawing_revision_id text,
      ADD COLUMN source_context_type text, ADD COLUMN source_context_id text, ADD COLUMN source_lineage_key text,
      ADD COLUMN source_set_fingerprint text, ADD COLUMN session_purpose text, ADD COLUMN evidence_origin_session_id text,
      ADD COLUMN supersedes_session_id text, ADD COLUMN status text, ADD COLUMN created_at timestamptz;
    ALTER TABLE drawing_recognition_sessions ADD COLUMN warning_count integer DEFAULT 0,
      ADD COLUMN error_code text, ADD COLUMN error_summary text, ADD COLUMN updated_at timestamptz DEFAULT CURRENT_TIMESTAMP;
  `);
  await client.execute(`
    INSERT INTO users(id,company_id) VALUES('reviewer','company') ON CONFLICT DO NOTHING;
    INSERT INTO part_roots(id,company_id,root_code) VALUES('${prefix}-root','company','${rootCode}');
    INSERT INTO drawing_numbers(id,company_id,drawing_number,part_root_id) VALUES('${prefix}-number','company','${rootCode}-M01','${prefix}-root');
    INSERT INTO drawings(id,company_id,part_root_id,formal_drawing_number_id,drawing_number)
      VALUES('${prefix}-drawing','company','${prefix}-root','${prefix}-number','${rootCode}-M01');
    INSERT INTO drawing_revisions(id,company_id,drawing_id,revision) VALUES('${prefix}-revision','company','${prefix}-drawing','0.1');
    INSERT INTO drawing_rd_branches(id,company_id,drawing_id) VALUES('${prefix}-branch','company','${prefix}-drawing');
    INSERT INTO drawing_revision_claims(id,company_id,drawing_id,branch_id,target_major,target_minor,target_label)
      VALUES('${prefix}-claim','company','${prefix}-drawing','${prefix}-branch',0,1,'0.1');
    INSERT INTO drawing_revision_works(id,company_id,drawing_id,revision_id,owner_user_id,handling,row_version,target_label,updated_at,
      branch_id,target_claim_id,proposed_payload) VALUES('${prefix}-work','company','${prefix}-drawing','${prefix}-revision','user','owner',1,'0.1',CURRENT_TIMESTAMP,
      '${prefix}-branch','${prefix}-claim','{}');
    INSERT INTO canonical_workbench_states(company_id,work_id,handling,row_version,updated_at,id,entity_type,canonical_entity_id,
      data_layer,branch_id,revision_id) VALUES('company','${prefix}-work','owner',1,CURRENT_TIMESTAMP,'${prefix}-state','drawing',
      '${prefix}-drawing','drawing_rd','${prefix}-branch','${prefix}-revision');
    INSERT INTO pdm_workbench_aggregates(id,company_id,entity_type,canonical_entity_id,open_branch_count)
      VALUES('${prefix}-aggregate','company','drawing','${prefix}-drawing',1);
  `);
}

/** Number allocation uses the actual owner repository, command receipt and
 * outbox in the same disposable database as the assembly draft. */
export async function installDev129NumberingCreateFixture(client) {
  await client.execute(`
    ALTER TABLE part_roots ADD COLUMN item_kind text, ADD COLUMN record_status text DEFAULT 'Draft',
      ADD COLUMN rule_version_id text, ADD COLUMN created_by text, ADD COLUMN created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
      ADD COLUMN updated_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    ALTER TABLE part_numbers ADD COLUMN sequence_no integer,ADD COLUMN sequence_code text,
      ADD COLUMN item_kind text,ADD COLUMN structure_type text DEFAULT 'unclassified',ADD COLUMN is_universal integer DEFAULT 0,
      ADD COLUMN custom_specification text,ADD COLUMN series_code text,ADD COLUMN universal_reason text,
      ADD COLUMN rule_version_id text,ADD COLUMN created_by text,ADD COLUMN created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
      ADD COLUMN updated_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    ALTER TABLE drawing_numbers ADD COLUMN sequence_no integer,ADD COLUMN rule_version_id text,
      ADD COLUMN created_by text,ADD COLUMN created_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    ALTER TABLE drawings ADD COLUMN lifecycle_state text DEFAULT 'preparing';
    ALTER TABLE platform_command_receipts ADD COLUMN created_at timestamptz DEFAULT CURRENT_TIMESTAMP;
    CREATE TABLE numbering_sequences(sequence_key text PRIMARY KEY,company_id text,next_value integer,updated_at timestamptz);
    CREATE TABLE part_number_drafts(company_id text,reserved_part_number text,status text);
    CREATE TABLE number_candidate_reservations(company_id text,draft_item_type text,reservation_state text,candidate_code text);
    CREATE TABLE numbering_recovery_reservations(company_id text,number_kind text,number_value text,reservation_status text);
    CREATE TABLE audit_logs(id text PRIMARY KEY,actor_id text,action text,detail_json jsonb,company_id text,scope_kind text,created_at timestamptz);
    CREATE TABLE platform_outbox_events(id text PRIMARY KEY,company_id text,aggregate_type text,aggregate_id text,event_type text,
      schema_version integer,payload_json jsonb,actor_id text,principal_id text,platform_principal_id text,platform_organization_id text,
      correlation_id text,idempotency_key text,delivery_status text,attempt_count integer,occurred_at timestamptz,updated_at timestamptz,
      UNIQUE(company_id,event_type,idempotency_key));
  `);
}
