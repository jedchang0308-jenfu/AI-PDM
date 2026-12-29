-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none; retain immutable evidence and layout adoption history
-- compatibility: additive
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;
ALTER TABLE ai_pdm_core.drawing_recognition_sessions
  ADD COLUMN batch_layout_history jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(batch_layout_history)='array');
COMMIT;
