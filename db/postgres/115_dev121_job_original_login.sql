-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none; owner-private original-login job binding
-- compatibility: additive
-- historical jobs retain NULL and require resubmission
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

ALTER TABLE ai_pdm_core.principal_session_records
  ADD COLUMN identity_issuer text NULL,
  ADD COLUMN identity_subject text NULL,
  ADD COLUMN account_type text NULL CHECK (account_type IS NULL OR account_type IN ('human_personal','human_privileged')),
  ADD CONSTRAINT principal_session_typed_identity_complete CHECK (
    (identity_issuer IS NULL AND identity_subject IS NULL AND account_type IS NULL) OR
    (NULLIF(identity_issuer,'') IS NOT NULL AND NULLIF(identity_subject,'') IS NOT NULL AND account_type IS NOT NULL));

DO $optional_probe_tables$
BEGIN
  IF to_regclass('ai_pdm_core.settings_secret_probe_jobs') IS NOT NULL THEN
    ALTER TABLE ai_pdm_core.settings_secret_probe_jobs ADD COLUMN initiator_authority_json jsonb NULL;
  END IF;
  IF to_regclass('ai_pdm_core.settings_secret_activation_intents') IS NOT NULL THEN
    ALTER TABLE ai_pdm_core.settings_secret_activation_intents
      ADD COLUMN session_id_hash text NULL CHECK (session_id_hash IS NULL OR session_id_hash ~ '^[0-9a-f]{64}$');
  END IF;
END;
$optional_probe_tables$;

CREATE FUNCTION ai_pdm_core.guard_settings_secret_original_login_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $body$
BEGIN
  IF TG_TABLE_NAME='settings_secret_probe_jobs' THEN
    IF NEW.initiator_authority_json IS DISTINCT FROM OLD.initiator_authority_json THEN
      RAISE EXCEPTION 'settings_secret_original_login_immutable' USING ERRCODE='23514';
    END IF;
  ELSIF TG_TABLE_NAME='settings_secret_activation_intents' THEN
    IF NEW.session_id_hash IS DISTINCT FROM OLD.session_id_hash THEN
      RAISE EXCEPTION 'settings_secret_original_login_immutable' USING ERRCODE='23514';
    END IF;
  ELSE
    IF ROW(NEW.identity_issuer,NEW.identity_subject,NEW.account_type)
       IS DISTINCT FROM ROW(OLD.identity_issuer,OLD.identity_subject,OLD.account_type) THEN
      RAISE EXCEPTION 'principal_session_typed_identity_immutable' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$body$;
REVOKE ALL ON FUNCTION ai_pdm_core.guard_settings_secret_original_login_v1() FROM PUBLIC,jenfu_ai_pdm_runtime;
DO $optional_probe_triggers$
BEGIN
  IF to_regclass('ai_pdm_core.settings_secret_probe_jobs') IS NOT NULL THEN
    CREATE TRIGGER settings_secret_probe_original_login_immutable
      BEFORE UPDATE ON ai_pdm_core.settings_secret_probe_jobs
      FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_settings_secret_original_login_v1();
  END IF;
  IF to_regclass('ai_pdm_core.settings_secret_activation_intents') IS NOT NULL THEN
    CREATE TRIGGER settings_secret_consent_original_login_immutable
      BEFORE UPDATE ON ai_pdm_core.settings_secret_activation_intents
      FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_settings_secret_original_login_v1();
  END IF;
END;
$optional_probe_triggers$;
CREATE TRIGGER principal_session_typed_identity_immutable
  BEFORE UPDATE ON ai_pdm_core.principal_session_records
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.guard_settings_secret_original_login_v1();
COMMIT;
