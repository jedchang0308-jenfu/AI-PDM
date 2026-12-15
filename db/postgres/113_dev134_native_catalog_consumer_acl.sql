-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_contract
-- contract-impact: existing versioned v1 catalog remains readable by its OrgMaster definer
-- compatibility: backward-compatible
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;
-- OrgMaster's existing SECURITY DEFINER grant readers consume this view.
-- Rebuilding an owner-native catalog must retain that exact contract reader.
GRANT USAGE ON SCHEMA ai_pdm_contract TO jenfu_orgmaster_migrator;
GRANT SELECT ON ai_pdm_contract.v_application_role_catalog_v1 TO jenfu_orgmaster_migrator;
COMMIT;
