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
  IF OLD.active AND (NOT NEW.active OR
      (OLD.role_id, OLD.scope_kind, OLD.scope_key) IS DISTINCT FROM
      (NEW.role_id, NEW.scope_kind, NEW.scope_key)) THEN
    UPDATE ai_pdm_core.principal_session_records SET revoked_at=clock_timestamp(),
      revoke_reason=CASE WHEN NEW.active THEN 'standalone_assignment_changed' ELSE 'standalone_person_disabled' END
      WHERE principal_id='pdm-standalone-' || OLD.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END
$body$;
COMMIT;
