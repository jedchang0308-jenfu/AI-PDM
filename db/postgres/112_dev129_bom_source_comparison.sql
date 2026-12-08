-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none; private BOM source comparison
-- compatibility: backward-compatible
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;
ALTER TABLE ai_pdm_core.drawing_assembly_analysis ADD COLUMN comparison_json text;
COMMIT;
