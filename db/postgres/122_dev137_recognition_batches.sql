-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none; recognition work fencing
-- compatibility: additive
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;
ALTER TABLE ai_pdm_core.drawing_recognition_sessions
  ADD COLUMN batch_work_id text,
  ADD COLUMN batch_generation bigint,
  ADD COLUMN batch_deadline timestamptz,
  ADD COLUMN batch_end text CHECK (batch_end IN ('completed','cancelled','timeout'));
CREATE UNIQUE INDEX recognition_one_running_batch
  ON ai_pdm_core.drawing_recognition_sessions(company_id,drawing_revision_id)
  WHERE batch_deadline IS NOT NULL AND batch_end IS NULL;
COMMIT;
