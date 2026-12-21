-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none
-- compatibility: backward-compatible
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

-- Older workers and carried evidence have no separate job login. Never
-- populate that missing evidence from the person who later opens a drawing.
ALTER TABLE ai_pdm_core.drawing_assembly_analysis ADD COLUMN initiator_authority_json text;

CREATE FUNCTION ai_pdm_core.guard_assembly_job_login_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $body$
BEGIN
  IF ROW(NEW.initiator_principal_id, NEW.initiator_authority_json)
     IS DISTINCT FROM ROW(OLD.initiator_principal_id, OLD.initiator_authority_json) THEN
    RAISE EXCEPTION 'assembly_job_login_immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$body$;
REVOKE ALL ON FUNCTION ai_pdm_core.guard_assembly_job_login_v1() FROM PUBLIC, jenfu_ai_pdm_runtime;
CREATE TRIGGER assembly_job_login_immutable
  BEFORE UPDATE OF initiator_principal_id, initiator_authority_json ON ai_pdm_core.drawing_assembly_analysis
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_assembly_job_login_v1();
COMMIT;
