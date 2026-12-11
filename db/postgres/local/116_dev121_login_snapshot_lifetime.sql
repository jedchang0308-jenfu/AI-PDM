-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none
-- compatibility: backward-compatible
-- Existing signed session limits are preserved.
BEGIN;
DO $guard$
BEGIN
  IF current_database() !~ '^jenfu_local_[a-z0-9_]+$' OR
    COALESCE(host(inet_server_addr()),'') NOT IN ('127.0.0.1','::1') THEN
    RAISE EXCEPTION 'LOCAL_HOST_TARGET_REQUIRED';
  END IF;
END
$guard$;
SET LOCAL ROLE jenfu_ai_pdm_migrator;
DROP TRIGGER IF EXISTS revoke_sessions_for_retired_catalog_v1 ON ai_pdm_core.role_catalog_publications;
DROP TRIGGER IF EXISTS revoke_sessions_for_retired_priority_v1 ON ai_pdm_core.role_priority_versions;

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
  SELECT coalesce(least(session.expires_at,session.authorization_valid_until),'infinity'::timestamptz) INTO deadline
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

-- Assignment/profile publication advances the next-login source version only.
-- Identity disable/delete remains an immediate termination event.
CREATE OR REPLACE FUNCTION ai_pdm_core.local_host_people_changed_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
BEGIN
  IF TG_OP='DELETE' THEN
    UPDATE ai_pdm_core.principal_session_records SET revoked_at=clock_timestamp(),
      revoke_reason='standalone_person_deleted'
      WHERE principal_id='pdm-standalone-' || OLD.id AND revoked_at IS NULL;
    RETURN OLD;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id THEN RAISE EXCEPTION 'LOCAL_PERSON_ID_IMMUTABLE'; END IF;
  IF NEW IS DISTINCT FROM OLD THEN NEW.version:=OLD.version+1; END IF;
  IF OLD.active AND NOT NEW.active THEN
    UPDATE ai_pdm_core.principal_session_records SET revoked_at=clock_timestamp(),
      revoke_reason='standalone_person_disabled'
      WHERE principal_id='pdm-standalone-' || OLD.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END
$body$;
COMMIT;
