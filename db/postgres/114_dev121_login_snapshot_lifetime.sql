-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core, ai_pdm_contract
-- contract-impact: additive publication receipts; existing revocation v1 preserved
-- compatibility: backward-compatible
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

DROP TRIGGER IF EXISTS revoke_sessions_for_retired_catalog_v1 ON ai_pdm_core.role_catalog_publications;
DROP TRIGGER IF EXISTS revoke_sessions_for_retired_priority_v1 ON ai_pdm_core.role_priority_versions;

-- v2 fences only issuance. Separate protocol ownership prevents a v1
-- cancellation/completion (even with the same UUID) from releasing v2.
ALTER TABLE ai_pdm_core.principal_session_issuance_controls
  ADD COLUMN pending_publication_v2_operation_id uuid,
  ADD COLUMN minimum_permission_source_version bigint CHECK(minimum_permission_source_version>=0);
CREATE FUNCTION ai_pdm_core.guard_principal_publication_protocol_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $body$
BEGIN
  IF NEW.pending_operation_id IS NOT NULL AND NEW.pending_publication_v2_operation_id IS NOT NULL THEN
    RAISE EXCEPTION 'AIPDM_SESSION_PUBLICATION_CONFLICT' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$body$;
REVOKE ALL ON FUNCTION ai_pdm_core.guard_principal_publication_protocol_v1() FROM PUBLIC,jenfu_ai_pdm_runtime;
CREATE TRIGGER guard_principal_publication_protocol_v1
  BEFORE INSERT OR UPDATE OF pending_operation_id,pending_publication_v2_operation_id
  ON ai_pdm_core.principal_session_issuance_controls
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_principal_publication_protocol_v1();
CREATE OR REPLACE FUNCTION ai_pdm_core.guard_principal_session_issuance_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE control ai_pdm_core.principal_session_issuance_controls%ROWTYPE;
BEGIN
  INSERT INTO ai_pdm_core.principal_session_issuance_controls(principal_id)
    VALUES(NEW.principal_id) ON CONFLICT(principal_id) DO NOTHING;
  SELECT * INTO STRICT control FROM ai_pdm_core.principal_session_issuance_controls
    WHERE principal_id=NEW.principal_id FOR SHARE;
  IF control.pending_operation_id IS NOT NULL OR control.pending_publication_v2_operation_id IS NOT NULL OR
    control.pending_global_count>0 OR NEW.principal_auth_epoch<control.minimum_auth_epoch OR
    NEW.authenticated_at<=control.revoked_before THEN
    RAISE EXCEPTION 'AIPDM_PRINCIPAL_SESSION_ISSUANCE_BLOCKED' USING ERRCODE='42501';
  END IF;
  IF control.minimum_permission_source_version IS NOT NULL AND (
    NEW.permission_snapshot->>'version' IS DISTINCT FROM '1' OR
    NEW.permission_snapshot->>'resolutionVersion' IS DISTINCT FROM '2' OR
    CASE WHEN coalesce(NEW.permission_snapshot->>'sourceVersion','') ~ '^(0|[1-9][0-9]{0,18})$'
      THEN (NEW.permission_snapshot->>'sourceVersion')::numeric NOT BETWEEN
        greatest(control.minimum_permission_source_version,control.last_publication_version) AND 9223372036854775807::numeric
      ELSE true END) THEN
    RAISE EXCEPTION 'AIPDM_PRINCIPAL_SESSION_ISSUANCE_BLOCKED' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$body$;

CREATE OR REPLACE FUNCTION ai_pdm_core.require_role_policy_session_manager_v1(
  p_principal text,p_hash text,p_issuer text,p_subject text
) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$
DECLARE
  deadline timestamptz;
BEGIN
  -- Catalog first, then the local account and the session row used by revocation.
  PERFORM ai_pdm_core.lock_role_policy_catalog_v1();
  PERFORM 1 FROM ai_pdm_core.principal_accounts WHERE principal_id=p_principal FOR SHARE;
  PERFORM 1 FROM ai_pdm_core.principal_session_records
    WHERE principal_id=p_principal AND session_id_hash=p_hash FOR SHARE;
  SELECT coalesce(session.expires_at,'infinity'::timestamptz) INTO deadline
  FROM ai_pdm_core.principal_session_records session
  JOIN ai_pdm_core.role_policy_session_authority authority USING (principal_id,session_id_hash)
  JOIN ai_pdm_core.principal_accounts account USING (principal_id)
  JOIN ai_pdm_core.users profile ON profile.id=account.pdm_user_id AND profile.company_id=account.company_id
  WHERE session.principal_id=p_principal AND session.session_id_hash=p_hash
    AND authority.identity_issuer=p_issuer AND authority.identity_subject=p_subject
    AND account.account_status='active' AND account.system_role_enabled
    AND account.account_type IN ('human_personal','human_privileged')
    AND session.revoked_at IS NULL AND session.assurance_level IN ('aal1','aal2')
    AND session.permission_snapshot->'version'='1'::jsonb
    AND session.permission_snapshot->'resolutionVersion'='2'::jsonb
    AND session.permission_snapshot->'canManageRolePolicy'='true'::jsonb
    AND session.issued_at<=clock_timestamp()
    AND session.lifecycle_version=account.lifecycle_version AND session.profile_version=account.profile_version
    AND (account.session_invalid_before IS NULL OR session.issued_at>account.session_invalid_before);
  IF deadline IS NULL OR deadline<=clock_timestamp() THEN
    RAISE EXCEPTION 'DEV123_MANAGER_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN deadline;
END;
$function$;

-- Account-command authority is recorded only by the existing trusted login
-- reader/provisioner. Runtime-supplied snapshot JSON is never its proof.
CREATE TABLE ai_pdm_core.account_command_session_authority (
  principal_id text NOT NULL, session_id_hash char(64) NOT NULL,
  identity_issuer text NOT NULL, identity_subject text NOT NULL,
  permission_code text NOT NULL CHECK(permission_code IN
    ('accounts.invitation.manage','accounts.lifecycle.manage','accounts.session.revoke')),
  allowed boolean NOT NULL,
  PRIMARY KEY(principal_id,session_id_hash,permission_code),
  FOREIGN KEY(principal_id,session_id_hash) REFERENCES ai_pdm_core.principal_session_records
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
REVOKE ALL ON ai_pdm_core.account_command_session_authority FROM PUBLIC,jenfu_ai_pdm_runtime;

CREATE OR REPLACE FUNCTION ai_pdm_core.record_role_policy_session_authority_v1(
  p_source jsonb,p_principal text,p_employee text,p_issuer text,p_subject text,p_hash text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
BEGIN
  INSERT INTO ai_pdm_core.role_policy_session_authority
    (principal_id,session_id_hash,identity_issuer,identity_subject,source_boundary)
  SELECT p_principal,p_hash,p_issuer,p_subject,(p_source->>'next_boundary')::timestamptz
  WHERE p_source->>'contract_version' = 'orgmaster.ai-pdm-session-authority.v1'
    AND p_source->>'source_version' IS NOT NULL
    AND (p_source->>'evaluated_at')::timestamptz = transaction_timestamp()
    AND jsonb_array_length(p_source->'accounts') BETWEEN 1 AND 2
    AND jsonb_array_length(p_source->'grants') BETWEEN 1 AND 32
    AND p_hash ~ '^[0-9a-f]{64}$'
    AND NOT EXISTS (SELECT 1 FROM ai_pdm_core.principal_session_records WHERE session_id_hash=p_hash)
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_source->'accounts') AS account(value)
      JOIN ai_pdm_core.principal_accounts local_account ON local_account.principal_id=p_principal
        AND local_account.employee_id=p_employee AND local_account.account_type=account.value->>'account_type'
      CROSS JOIN jsonb_array_elements(p_source->'grants') AS grant_row(value)
      WHERE account.value->>'contract_version'='organization.active-principal.v1'
        AND account.value->>'principal_id'=p_principal AND account.value->>'employee_id'=p_employee
        AND account.value->>'principal_issuer'=p_issuer AND account.value->>'principal_subject'=p_subject
        AND account.value->>'employee_status'='active'
        AND local_account.account_status='active' AND local_account.system_role_enabled
        AND local_account.account_type IN ('human_personal','human_privileged')
        AND grant_row.value->>'contract_version'='jenfu.orgmaster.ai-pdm-principal-grants.v6'
        AND grant_row.value->>'application_id'='ai-pdm'
        AND grant_row.value->>'principal_id'=p_principal AND grant_row.value->>'employee_id'=p_employee
        AND grant_row.value->>'grant_kind'='direct' AND grant_row.value->>'delegation_id' IS NULL
        AND grant_row.value->>'subject_kind'='principal' AND grant_row.value->>'target_principal_id'=p_principal
        AND grant_row.value->>'scope_kind'='global' AND grant_row.value->>'scope_key' IS NULL
        AND (grant_row.value->>'valid_from')::timestamptz <= transaction_timestamp()
        AND ((grant_row.value->>'valid_until') IS NULL OR
             (grant_row.value->>'valid_until')::timestamptz > transaction_timestamp())
        AND ((grant_row.value->>'stable_role_id'='role-application-system-admin'
              AND grant_row.value->>'role_code'='application_system_admin' AND grant_row.value->>'source_grant_id' IS NOT NULL)
          OR (grant_row.value->>'stable_role_id'='role-system-admin'
              AND grant_row.value->>'role_code'='system_admin' AND local_account.account_type='human_privileged'))
    );
  IF current_setting('transaction_isolation')<>'serializable' OR
    p_source->>'contract_version' IS DISTINCT FROM 'orgmaster.ai-pdm-session-authority.v1' OR
    p_source->>'source_version' IS NULL OR
    (p_source->>'evaluated_at')::timestamptz IS DISTINCT FROM transaction_timestamp() OR
    p_hash !~ '^[0-9a-f]{64}$' OR EXISTS(
      SELECT 1 FROM ai_pdm_core.principal_session_records WHERE session_id_hash=p_hash) OR NOT EXISTS(
      SELECT 1 FROM jsonb_array_elements(p_source->'accounts') entry
      JOIN ai_pdm_core.principal_accounts account ON account.principal_id=p_principal
        AND account.employee_id=p_employee AND account.account_type=entry->>'account_type'
      WHERE entry->>'contract_version'='organization.active-principal.v1'
        AND entry->>'principal_id'=p_principal AND entry->>'employee_id'=p_employee
        AND entry->>'principal_issuer'=p_issuer AND entry->>'principal_subject'=p_subject
        AND entry->>'employee_status'='active'
        AND account.account_status='active' AND account.system_role_enabled) THEN RETURN; END IF;
  INSERT INTO ai_pdm_core.account_command_session_authority
    (principal_id,session_id_hash,identity_issuer,identity_subject,permission_code,allowed)
  WITH grants AS (
    SELECT entry FROM jsonb_array_elements(p_source->'grants') entry
    WHERE entry->>'contract_version'='jenfu.orgmaster.ai-pdm-principal-grants.v6'
      AND entry->>'application_id'='ai-pdm' AND entry->>'principal_id'=p_principal
      AND entry->>'employee_id'=p_employee AND entry->>'assignment_version_id' IS NOT NULL
      AND entry->>'assignment_version' IS NOT NULL AND entry->>'published_at' IS NOT NULL
      AND (entry->>'valid_from')::timestamptz<=transaction_timestamp()
      AND ((entry->>'valid_until') IS NULL OR (entry->>'valid_until')::timestamptz>transaction_timestamp())
  ), applicable AS (
    SELECT role.permissions FROM grants
    JOIN ai_pdm_contract.v_application_role_catalog_v1 role
      ON role.stable_role_id=entry->>'stable_role_id' AND role.role_code=entry->>'role_code'
    WHERE role.contract_version='jenfu.platform-entitlement.v1' AND role.application_id='ai-pdm'
      AND role.assignable AND role.subject_kind=entry->>'subject_kind'
      AND role.allowed_scope_kinds ? (entry->>'scope_kind') AND (
        (entry->>'role_code'='pdm_admin' AND entry->>'scope_kind'='workspace'
          AND entry->>'scope_key' IN ('current','company-jenfu') AND entry->>'subject_kind'='employee') OR
        (entry->>'role_code'='system_admin' AND entry->>'scope_kind'='global'
          AND entry->>'scope_key' IS NULL AND entry->>'subject_kind'='principal'
          AND entry->>'target_principal_id'=p_principal AND entry->>'grant_kind'='direct'
          AND entry->>'delegation_id' IS NULL))
  ), decisions AS (
    SELECT permission->>'code' code,(permission->>'allowed')::boolean allowed
    FROM applicable CROSS JOIN LATERAL jsonb_array_elements(permissions) permission
    WHERE permission->>'kind'='action'
  )
  SELECT p_principal,p_hash,p_issuer,p_subject,code,
    (SELECT count(DISTINCT(entry->>'assignment_version_id',entry->>'assignment_version',entry->>'published_at')) FROM grants)=1
    AND EXISTS(SELECT 1 FROM decisions WHERE decisions.code=operation.code AND allowed)
    AND NOT EXISTS(SELECT 1 FROM decisions WHERE decisions.code=operation.code AND NOT allowed)
  FROM unnest(ARRAY['accounts.invitation.manage','accounts.lifecycle.manage','accounts.session.revoke']) operation(code);
END;
$body$;
REVOKE ALL ON FUNCTION ai_pdm_core.record_role_policy_session_authority_v1(jsonb,text,text,text,text,text)
  FROM PUBLIC,jenfu_ai_pdm_runtime;

CREATE OR REPLACE FUNCTION ai_pdm_core.assert_principal_account_manager_v1(
  p_actor_principal_id text,p_actor_identity_issuer text,p_actor_identity_subject text,
  p_actor_session_hash text,p_company_id text,p_permission_code text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
BEGIN
  IF p_company_id IS DISTINCT FROM 'company-jenfu' OR p_actor_session_hash IS NULL OR
    p_actor_session_hash !~ '^[0-9a-f]{64}$' OR p_permission_code IS NULL OR
    p_permission_code NOT IN ('accounts.invitation.manage','accounts.lifecycle.manage','accounts.session.revoke') THEN
    RAISE EXCEPTION 'AIPDM_PROVISION_ACTOR_INVALID' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM ai_pdm_core.principal_accounts WHERE principal_id=p_actor_principal_id FOR SHARE;
  PERFORM 1 FROM ai_pdm_core.principal_session_records
    WHERE principal_id=p_actor_principal_id AND session_id_hash=p_actor_session_hash FOR SHARE;
  IF NOT EXISTS(SELECT 1 FROM ai_pdm_core.account_command_session_authority
    WHERE principal_id=p_actor_principal_id AND session_id_hash=p_actor_session_hash) THEN
    RAISE EXCEPTION 'AIPDM_ACCOUNT_SESSION_RELOGIN_REQUIRED' USING ERRCODE='42501';
  END IF;
  -- Complete old snapshots remain valid for their ordinary operations. A
  -- command with no native login proof requires a new login rather than a
  -- fresh upstream lookup or elevation from caller-controlled JSON.
  IF NOT EXISTS(
    SELECT 1 FROM ai_pdm_core.principal_session_records session
    JOIN ai_pdm_core.principal_accounts account USING(principal_id)
    JOIN ai_pdm_core.users profile ON profile.id=account.pdm_user_id AND profile.company_id=account.company_id
    JOIN ai_pdm_core.account_command_session_authority authority USING(principal_id,session_id_hash)
    WHERE session.principal_id=p_actor_principal_id AND session.session_id_hash=p_actor_session_hash
      AND authority.identity_issuer=p_actor_identity_issuer AND authority.identity_subject=p_actor_identity_subject
      AND authority.permission_code=p_permission_code AND authority.allowed
      AND account.company_id=p_company_id AND account.account_status='active' AND account.system_role_enabled
      AND session.revoked_at IS NULL AND session.issued_at<=clock_timestamp()
      AND (session.expires_at IS NULL OR session.expires_at>clock_timestamp())
      AND ((to_jsonb(session)->>'authorization_valid_until') IS NULL OR
        (to_jsonb(session)->>'authorization_valid_until')::timestamptz>clock_timestamp())
      AND session.lifecycle_version=account.lifecycle_version AND session.profile_version=account.profile_version
      AND session.permission_snapshot->>'version'='1' AND session.permission_snapshot->>'resolutionVersion'='2'
      AND (account.session_invalid_before IS NULL OR session.issued_at>account.session_invalid_before)
  ) THEN RAISE EXCEPTION 'AIPDM_PROVISION_PERMISSION_DENIED' USING ERRCODE='42501'; END IF;
END;
$body$;
REVOKE ALL ON FUNCTION ai_pdm_core.assert_principal_account_manager_v1(text,text,text,text,text,text)
  FROM PUBLIC,jenfu_ai_pdm_runtime;

-- A distinct contract cannot be mistaken for a v1 revocation receipt.
CREATE TABLE ai_pdm_core.principal_session_publication_operations (
  operation_id uuid PRIMARY KEY,
  operation_hash text NOT NULL CHECK(operation_hash ~ '^[0-9a-f]{64}$'),
  principal_ids text[] NOT NULL,
  baseline_version bigint NOT NULL CHECK(baseline_version>=0),
  publication_version bigint NOT NULL CHECK(publication_version=baseline_version+1),
  phase text NOT NULL CHECK(phase IN ('prepare','published','cancelled'))
);
CREATE TABLE ai_pdm_core.principal_session_publication_events (
  event_id uuid PRIMARY KEY,
  operation_id uuid NOT NULL REFERENCES ai_pdm_core.principal_session_publication_operations,
  phase text NOT NULL CHECK(phase IN ('prepare','published','cancelled')),
  request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
  receipt jsonb NOT NULL,
  UNIQUE(operation_id,phase)
);
REVOKE ALL ON ai_pdm_core.principal_session_publication_operations,
  ai_pdm_core.principal_session_publication_events FROM PUBLIC,jenfu_ai_pdm_runtime;

CREATE FUNCTION ai_pdm_core.read_principal_session_publication_v2(
  p_event uuid,p_operation uuid,p_phase text,p_request_hash text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE prior ai_pdm_core.principal_session_publication_events%ROWTYPE;
BEGIN
  SELECT * INTO prior FROM ai_pdm_core.principal_session_publication_events
    WHERE event_id=p_event OR (operation_id=p_operation AND
      (phase=p_phase OR (phase IN ('published','cancelled') AND p_phase IN ('published','cancelled'))))
    ORDER BY (event_id=p_event) DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF prior.event_id IS DISTINCT FROM p_event OR prior.operation_id IS DISTINCT FROM p_operation OR
    prior.phase IS DISTINCT FROM p_phase OR prior.request_hash IS DISTINCT FROM p_request_hash THEN
    RAISE EXCEPTION 'AIPDM_SESSION_PUBLICATION_CONFLICT' USING ERRCODE='23505';
  END IF;
  RETURN prior.receipt;
END;
$body$;
CREATE FUNCTION ai_pdm_core.apply_principal_session_publication_v2(
  p_event uuid,p_operation uuid,p_phase text,p_request_hash text,p_operation_hash text,
  p_principals text[],p_baseline_version bigint,p_publication_version bigint
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE prior jsonb; operation ai_pdm_core.principal_session_publication_operations%ROWTYPE;
  principal text; result jsonb;
BEGIN
  IF current_setting('transaction_isolation')<>'read committed' OR p_event IS NULL OR p_operation IS NULL OR
    p_phase IS NULL OR p_phase NOT IN ('prepare','published','cancelled') OR
    p_request_hash IS NULL OR p_request_hash !~ '^[0-9a-f]{64}$' OR
    p_operation_hash IS NULL OR p_operation_hash !~ '^[0-9a-f]{64}$' OR
    coalesce(cardinality(p_principals),0) NOT BETWEEN 1 AND 4096 OR
    p_principals IS DISTINCT FROM ARRAY(SELECT DISTINCT id COLLATE "C" FROM unnest(p_principals) entry(id)
      WHERE id ~ '^[A-Za-z0-9._:@/-]{1,255}$' ORDER BY 1) OR
    p_baseline_version IS NULL OR p_baseline_version<0 OR p_publication_version IS NULL OR
    p_publication_version-p_baseline_version<>1 THEN
    RAISE EXCEPTION 'AIPDM_SESSION_PUBLICATION_INVALID' USING ERRCODE='22023';
  END IF;
  -- Serialize event identity as well as overlapping publication scopes.
  PERFORM pg_advisory_xact_lock(hashtextextended('pdm-publication-event:' || p_event,0));
  PERFORM pg_advisory_xact_lock(hashtextextended('pdm-publication-operation:' || p_operation,0));
  FOREACH principal IN ARRAY p_principals LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('pdm-publication-principal:' || principal,0));
  END LOOP;
  prior:=ai_pdm_core.read_principal_session_publication_v2(p_event,p_operation,p_phase,p_request_hash);
  IF prior IS NOT NULL THEN RETURN prior; END IF;
  SELECT * INTO operation FROM ai_pdm_core.principal_session_publication_operations
    WHERE operation_id=p_operation FOR UPDATE;
  FOREACH principal IN ARRAY p_principals LOOP
    INSERT INTO ai_pdm_core.principal_session_issuance_controls(principal_id)
      VALUES(principal) ON CONFLICT(principal_id) DO NOTHING;
    PERFORM 1 FROM ai_pdm_core.principal_session_issuance_controls
      WHERE principal_id=principal FOR UPDATE;
  END LOOP;
  IF p_phase='prepare' THEN
    IF operation.operation_id IS NOT NULL OR EXISTS(SELECT 1 FROM ai_pdm_core.principal_session_publication_operations
      WHERE phase='prepare' AND principal_ids && p_principals) OR EXISTS(
      SELECT 1 FROM ai_pdm_core.principal_session_issuance_controls
      WHERE principal_id=ANY(p_principals) AND (pending_operation_id IS NOT NULL OR
        pending_publication_v2_operation_id IS NOT NULL OR last_publication_version>p_baseline_version)) THEN
      RAISE EXCEPTION 'AIPDM_SESSION_PUBLICATION_CONFLICT' USING ERRCODE='23505';
    END IF;
    INSERT INTO ai_pdm_core.principal_session_publication_operations
      VALUES(p_operation,p_operation_hash,p_principals,p_baseline_version,p_publication_version,p_phase);
    UPDATE ai_pdm_core.principal_session_issuance_controls
      SET pending_publication_v2_operation_id=p_operation WHERE principal_id=ANY(p_principals);
  ELSE
    IF operation.operation_id IS NULL OR operation.phase<>'prepare' OR operation.operation_hash<>p_operation_hash OR
      operation.principal_ids IS DISTINCT FROM p_principals OR operation.baseline_version<>p_baseline_version OR
      operation.publication_version<>p_publication_version OR EXISTS(
        SELECT 1 FROM ai_pdm_core.principal_session_issuance_controls WHERE principal_id=ANY(p_principals) AND
          (pending_operation_id IS NOT NULL OR pending_publication_v2_operation_id IS DISTINCT FROM p_operation)) THEN
      RAISE EXCEPTION 'AIPDM_SESSION_PUBLICATION_CONFLICT' USING ERRCODE='23505';
    END IF;
    UPDATE ai_pdm_core.principal_session_publication_operations SET phase=p_phase WHERE operation_id=p_operation;
    UPDATE ai_pdm_core.principal_session_issuance_controls
      SET pending_publication_v2_operation_id=NULL,
        last_publication_version=CASE WHEN p_phase='published' THEN p_publication_version ELSE last_publication_version END,
        minimum_permission_source_version=CASE WHEN p_phase='published' THEN
          greatest(minimum_permission_source_version,p_publication_version) ELSE minimum_permission_source_version END
      WHERE principal_id=ANY(p_principals);
  END IF;
  -- The issuance row changes on both phases, invalidating a SERIALIZABLE
  -- login which read the old source before prepare or while publication ran.
  -- Existing session rows stay untouched; reviewer candidates remain separate.
  result:=jsonb_build_object('contractVersion','ai-pdm.session-publication-receipt.v2',
    'eventId',p_event,'operationId',p_operation,'phase',p_phase,'digest',p_request_hash,
    'receiptId',gen_random_uuid(),'appliedAt',to_char(clock_timestamp() AT TIME ZONE 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'sessionsPreserved',true);
  INSERT INTO ai_pdm_core.principal_session_publication_events VALUES(p_event,p_operation,p_phase,p_request_hash,result);
  RETURN result;
END;
$body$;
REVOKE ALL ON FUNCTION ai_pdm_core.read_principal_session_publication_v2(uuid,uuid,text,text),
  ai_pdm_core.apply_principal_session_publication_v2(uuid,uuid,text,text,text,text[],bigint,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_pdm_core.read_principal_session_publication_v2(uuid,uuid,text,text),
  ai_pdm_core.apply_principal_session_publication_v2(uuid,uuid,text,text,text,text[],bigint,bigint) TO jenfu_ai_pdm_runtime;
COMMIT;
