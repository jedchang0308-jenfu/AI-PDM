-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none
-- compatibility: additive
-- governance-review: AIPDM/DEV-126
-- LOCAL ONLY. Installer verifies the external loopback database before apply.
BEGIN;
DO $guard$
BEGIN
  IF current_database() !~ '^jenfu_local_[a-z0-9_]+$' OR
    COALESCE(host(inet_server_addr()),'') NOT IN ('127.0.0.1','::1') THEN
    RAISE EXCEPTION 'LOCAL_HOST_TARGET_REQUIRED';
  END IF;
END
$guard$;
CREATE TABLE IF NOT EXISTS ai_pdm_core.local_host_test_people(
  id text PRIMARY KEY, label text NOT NULL, role_id text NOT NULL,
  scope_kind text NOT NULL CHECK(scope_kind IN ('global','workspace','project')),
  scope_key text,
  active boolean NOT NULL DEFAULT true, version integer NOT NULL DEFAULT 1 CHECK(version>0)
);
ALTER TABLE ai_pdm_core.local_host_test_people OWNER TO jenfu_ai_pdm_migrator;
REVOKE ALL ON ai_pdm_core.local_host_test_people FROM PUBLIC,jenfu_ai_pdm_runtime;
GRANT SELECT ON ai_pdm_core.local_host_test_people TO jenfu_ai_pdm_runtime;
CREATE OR REPLACE FUNCTION ai_pdm_core.read_local_host_person_for_login_v1(p_id text)
RETURNS TABLE(id text,role_id text,version integer,scope_kind text,scope_key text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $person$
  SELECT person.id,person.role_id,person.version,person.scope_kind,person.scope_key FROM ai_pdm_core.local_host_test_people person
  WHERE person.id=p_id AND person.active FOR SHARE
$person$;
ALTER FUNCTION ai_pdm_core.read_local_host_person_for_login_v1(text) OWNER TO jenfu_ai_pdm_migrator;
REVOKE ALL ON FUNCTION ai_pdm_core.read_local_host_person_for_login_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_pdm_core.read_local_host_person_for_login_v1(text) TO jenfu_ai_pdm_runtime;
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
  IF NEW IS DISTINCT FROM OLD THEN
    NEW.version := OLD.version+1;
    UPDATE ai_pdm_core.principal_session_records SET revoked_at=clock_timestamp(),
      revoke_reason='standalone_assignment_changed'
      WHERE principal_id='pdm-standalone-' || OLD.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END
$body$;
ALTER FUNCTION ai_pdm_core.local_host_people_changed_v1() OWNER TO jenfu_ai_pdm_migrator;
REVOKE ALL ON FUNCTION ai_pdm_core.local_host_people_changed_v1() FROM PUBLIC;
DROP TRIGGER IF EXISTS local_host_people_changed ON ai_pdm_core.local_host_test_people;
CREATE TRIGGER local_host_people_changed BEFORE UPDATE OR DELETE ON ai_pdm_core.local_host_test_people
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.local_host_people_changed_v1();
COMMIT;
