-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: private company parser dispatch and lease fencing
-- compatibility: additive
-- migration-note: existing jobs and devices remain personal
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

ALTER TABLE ai_pdm_core.windows_service_enrollments
  ADD COLUMN is_company_parser boolean NOT NULL DEFAULT false;

ALTER TABLE ai_pdm_core.windows_service_devices
  ADD COLUMN is_company_parser boolean NOT NULL DEFAULT false,
  ADD COLUMN company_check_id text,
  ADD COLUMN company_check_instance_id text,
  ADD COLUMN company_check_expires_at timestamptz,
  ADD COLUMN company_check_result text CHECK (company_check_result IN
    ('ready','missing_component','key_unavailable','native_probe_failed')),
  ADD CONSTRAINT windows_service_devices_company_device_unique UNIQUE (company_id, id);

CREATE UNIQUE INDEX windows_service_one_active_company_parser
  ON ai_pdm_core.windows_service_devices(company_id)
  WHERE is_company_parser AND status = 'active';

CREATE TABLE ai_pdm_core.windows_service_company_dispatch (
  company_id text PRIMARY KEY,
  device_id text NOT NULL,
  enabled boolean NOT NULL,
  generation bigint NOT NULL DEFAULT 1 CHECK (generation > 0),
  FOREIGN KEY (company_id, device_id)
    REFERENCES ai_pdm_core.windows_service_devices(company_id, id)
);

GRANT SELECT, INSERT, UPDATE ON ai_pdm_core.windows_service_company_dispatch TO jenfu_ai_pdm_runtime;

ALTER TABLE ai_pdm_core.preview_jobs
  ADD COLUMN company_dispatch boolean NOT NULL DEFAULT false,
  ADD COLUMN company_dispatch_lease_generation bigint;
ALTER TABLE ai_pdm_core.drawing_recognition_sessions
  ADD COLUMN company_dispatch boolean NOT NULL DEFAULT false,
  ADD COLUMN company_dispatch_lease_generation bigint;
ALTER TABLE ai_pdm_core.drawing_assembly_analysis
  ADD COLUMN company_dispatch boolean NOT NULL DEFAULT false,
  ADD COLUMN company_dispatch_lease_generation bigint;

CREATE FUNCTION ai_pdm_core.windows_service_assign_company_dispatch_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, ai_pdm_core AS $$
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM ai_pdm_core.windows_service_company_dispatch dispatch
    WHERE dispatch.company_id = NEW.company_id AND dispatch.enabled
  ) INTO NEW.company_dispatch;
  NEW.company_dispatch_lease_generation := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER preview_job_company_dispatch BEFORE INSERT ON ai_pdm_core.preview_jobs
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.windows_service_assign_company_dispatch_v1();
CREATE TRIGGER recognition_job_company_dispatch BEFORE INSERT ON ai_pdm_core.drawing_recognition_sessions
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.windows_service_assign_company_dispatch_v1();
CREATE TRIGGER assembly_job_company_dispatch BEFORE INSERT ON ai_pdm_core.drawing_assembly_analysis
  FOR EACH ROW EXECUTE FUNCTION ai_pdm_core.windows_service_assign_company_dispatch_v1();

REVOKE ALL ON FUNCTION ai_pdm_core.windows_service_assign_company_dispatch_v1()
  FROM PUBLIC, jenfu_platform_runtime, jenfu_orgmaster_runtime, jenfu_r1_verifier;

COMMIT;
