-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none
-- compatibility: additive
BEGIN;
DO $target$
BEGIN
  IF current_database() !~ '^jenfu_local_[a-z0-9_]+$' OR
    COALESCE(host(inet_server_addr()),'') NOT IN ('127.0.0.1','::1') THEN
    RAISE EXCEPTION 'LOCAL_UNBOUNDED_SESSION_TARGET_REQUIRED' USING ERRCODE='42501';
  END IF;
END
$target$;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

ALTER TABLE ai_pdm_core.principal_session_records
  ADD COLUMN session_persistence text NOT NULL DEFAULT 'bounded'
    CHECK (session_persistence IN ('bounded','local-unbounded')),
  ADD COLUMN authorization_valid_until timestamptz NULL,
  ALTER COLUMN expires_at DROP NOT NULL,
  DROP CONSTRAINT principal_session_time_order,
  ADD CONSTRAINT principal_session_time_order CHECK (
    (session_persistence='bounded' AND expires_at IS NOT NULL AND
      expires_at > issued_at AND expires_at <= issued_at + interval '16 hours' AND
      authorization_valid_until IS NULL) OR
    (session_persistence='local-unbounded' AND expires_at IS NULL AND
      (authorization_valid_until IS NULL OR authorization_valid_until > issued_at))
  );

CREATE FUNCTION ai_pdm_core.guard_local_unbounded_session_target_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$
BEGIN
  IF TG_OP='UPDATE' AND
    ROW(NEW.session_persistence,NEW.authorization_valid_until) IS DISTINCT FROM
    ROW(OLD.session_persistence,OLD.authorization_valid_until) THEN
    RAISE EXCEPTION 'LOCAL_SESSION_POLICY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  IF NEW.session_persistence='local-unbounded' AND
    (current_database() !~ '^jenfu_local_[a-z0-9_]+$' OR
      COALESCE(host(inet_server_addr()),'') NOT IN ('127.0.0.1','::1')) THEN
    RAISE EXCEPTION 'LOCAL_UNBOUNDED_SESSION_TARGET_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION ai_pdm_core.guard_local_unbounded_session_target_v1() FROM PUBLIC, jenfu_ai_pdm_runtime;
CREATE TRIGGER guard_local_unbounded_session_target_v1
  BEFORE INSERT OR UPDATE OF session_persistence,authorization_valid_until ON ai_pdm_core.principal_session_records
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_local_unbounded_session_target_v1();

-- Preserve the account-command manager path for owner-local persistent
-- sessions. Keep the installed grant/Principal/AAL fences and add the native
-- authorization deadline beside the nullable server-session expiry.
DO $session_guard$
DECLARE
  signature text := 'ai_pdm_core.assert_principal_account_manager_v1(text,text,text,text,text,text)';
  function_oid oid := to_regprocedure(signature);
  definition text;
  updated text;
BEGIN
  IF function_oid IS NULL THEN RAISE EXCEPTION 'DEV021_ACCOUNT_SESSION_GUARD_MISSING'; END IF;
  definition := pg_get_functiondef(function_oid);
  updated := replace(definition,
    'session.expires_at > pg_catalog.transaction_timestamp()',
    '(session.expires_at IS NULL OR session.expires_at > pg_catalog.transaction_timestamp()) AND (session.authorization_valid_until IS NULL OR session.authorization_valid_until > pg_catalog.transaction_timestamp())');
  IF updated=definition THEN RAISE EXCEPTION 'DEV021_ACCOUNT_SESSION_GUARD_SOURCE_DRIFT'; END IF;
  EXECUTE updated;
END
$session_guard$;

CREATE OR REPLACE FUNCTION ai_pdm_core.lock_principal_session_for_command_v1(p_principal text, p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$
BEGIN
  PERFORM 1 FROM ai_pdm_core.principal_session_records
    WHERE principal_id=p_principal AND session_id_hash=p_hash AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at>clock_timestamp())
      AND (authorization_valid_until IS NULL OR authorization_valid_until>clock_timestamp())
    FOR SHARE;
  RETURN FOUND;
END;
$function$;
REVOKE ALL ON FUNCTION ai_pdm_core.lock_principal_session_for_command_v1(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_pdm_core.lock_principal_session_for_command_v1(text,text) TO jenfu_ai_pdm_runtime;

CREATE OR REPLACE FUNCTION ai_pdm_core.require_role_policy_session_manager_v1(
  p_principal text,p_hash text,p_issuer text,p_subject text
) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$
DECLARE
  deadline timestamptz;
  persistence text;
BEGIN
  PERFORM ai_pdm_core.lock_role_policy_catalog_v1();
  PERFORM 1 FROM ai_pdm_core.principal_accounts WHERE principal_id=p_principal FOR SHARE;
  PERFORM 1 FROM ai_pdm_core.principal_session_records
    WHERE principal_id=p_principal AND session_id_hash=p_hash FOR SHARE;
  SELECT least(session.expires_at,session.authorization_valid_until,authority.source_boundary),
         session.session_persistence
    INTO deadline,persistence
  FROM ai_pdm_core.principal_session_records session
  JOIN ai_pdm_core.role_policy_session_authority authority USING (principal_id,session_id_hash)
  JOIN ai_pdm_core.principal_accounts account USING (principal_id)
  JOIN ai_pdm_core.users profile ON profile.id=account.pdm_user_id AND profile.company_id=account.company_id
  JOIN ai_pdm_core.active_role_catalog catalog ON catalog.application_id='ai-pdm'
    AND catalog.catalog_version=session.permission_snapshot->>'catalogVersion'
  WHERE session.principal_id=p_principal AND session.session_id_hash=p_hash
    AND authority.identity_issuer=p_issuer AND authority.identity_subject=p_subject
    AND account.account_status='active' AND account.system_role_enabled
    AND account.account_type IN ('human_personal','human_privileged')
    AND session.revoked_at IS NULL AND session.assurance_level IN ('aal1','aal2')
    AND session.permission_snapshot->'version'='1'::jsonb
    AND session.permission_snapshot->'canManageRolePolicy'='true'::jsonb
    AND session.issued_at<=clock_timestamp()
    AND (session.expires_at IS NULL OR session.expires_at>clock_timestamp())
    AND (session.authorization_valid_until IS NULL OR session.authorization_valid_until>clock_timestamp())
    AND session.lifecycle_version=account.lifecycle_version AND session.profile_version=account.profile_version
    AND (account.session_invalid_before IS NULL OR session.issued_at>account.session_invalid_before);
  IF NOT FOUND OR (persistence='bounded' AND (deadline IS NULL OR deadline<=clock_timestamp())) OR
      (persistence='local-unbounded' AND deadline IS NOT NULL AND deadline<=clock_timestamp()) THEN
    RAISE EXCEPTION 'DEV123_MANAGER_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN deadline;
END;
$function$;
REVOKE ALL ON FUNCTION ai_pdm_core.require_role_policy_session_manager_v1(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_pdm_core.require_role_policy_session_manager_v1(text,text,text,text) TO jenfu_ai_pdm_runtime;

COMMIT;
