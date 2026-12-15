-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none; owner-private editor leases for Drawing, Part and BOM work
-- compatibility: additive
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

CREATE TABLE ai_pdm_core.workbench_edit_leases (
  company_id text NOT NULL REFERENCES ai_pdm_core.companies(id) ON DELETE RESTRICT,
  work_kind text NOT NULL CHECK (work_kind IN ('drawing','part','bom')),
  work_id text NOT NULL CHECK (length(work_id) BETWEEN 1 AND 200),
  holder_user_id text NOT NULL REFERENCES ai_pdm_core.users(id) ON DELETE RESTRICT,
  session_hash text NOT NULL CHECK (session_hash ~ '^[0-9a-f]{64}$'),
  token_hash text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  generation bigint NOT NULL DEFAULT 1 CHECK (generation > 0),
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (company_id,work_kind,work_id)
);

-- Keep the expired row: generations never reset after release/reacquisition.
-- Each domain resolves the real work and its resource scope before using this table.
GRANT SELECT, INSERT, UPDATE ON ai_pdm_core.workbench_edit_leases TO jenfu_ai_pdm_runtime;
COMMIT;
