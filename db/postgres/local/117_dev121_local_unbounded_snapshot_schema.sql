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

COMMIT;
