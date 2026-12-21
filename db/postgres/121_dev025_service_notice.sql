-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none
-- compatibility: backward-compatible
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

CREATE TABLE ai_pdm_core.service_notice (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  owner_digest text NOT NULL CHECK (owner_digest ~ '^[0-9a-f]{64}$'),
  event_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  starts_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  cancelled boolean NOT NULL DEFAULT false,
  CHECK (expires_at = starts_at)
);
REVOKE ALL ON ai_pdm_core.service_notice FROM PUBLIC, jenfu_ai_pdm_runtime;
GRANT SELECT(event_id,starts_at,updated_at,expires_at,cancelled) ON ai_pdm_core.service_notice TO jenfu_ai_pdm_runtime;
COMMIT;
