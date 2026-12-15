-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none; app-private delegated native sessions and command receipts
-- compatibility: backward-compatible
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL ROLE jenfu_ai_pdm_migrator;

CREATE TABLE ai_pdm_core.ai_app_connections (
  connection_id text NOT NULL CHECK (char_length(connection_id) BETWEEN 1 AND 255),
  generation bigint NOT NULL CHECK (generation BETWEEN 1 AND 9007199254740991),
  revoked_at timestamptz,
  receipt_id uuid NOT NULL,
  PRIMARY KEY (connection_id, generation)
);
CREATE TABLE ai_pdm_core.ai_app_sessions (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  connection_id text NOT NULL,
  generation bigint NOT NULL,
  environment text NOT NULL,
  principal_id text NOT NULL,
  native_session_hash text NOT NULL,
  native_token text NOT NULL,
  expires_at timestamptz NOT NULL,
  authorization_version text NOT NULL,
  FOREIGN KEY (connection_id,generation) REFERENCES ai_pdm_core.ai_app_connections(connection_id,generation),
  FOREIGN KEY (principal_id,native_session_hash)
    REFERENCES ai_pdm_core.principal_session_records(principal_id,session_id_hash)
);
CREATE INDEX ai_app_session_connection ON ai_pdm_core.ai_app_sessions(connection_id,generation);
CREATE TABLE ai_pdm_core.ai_app_operations (
  principal_id text NOT NULL,
  operation_id uuid NOT NULL,
  intent_hash text NOT NULL CHECK (intent_hash ~ '^[a-f0-9]{64}$'),
  operation text NOT NULL,
  authorization_version text NOT NULL,
  state text NOT NULL CHECK(state IN ('pending','committed','failed')),
  result jsonb,
  PRIMARY KEY(principal_id,operation_id)
);
CREATE TABLE ai_pdm_core.ai_app_query_pages (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL REFERENCES ai_pdm_core.ai_app_sessions(token_hash),
  principal_id text NOT NULL,
  intent_hash text NOT NULL,
  data jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
REVOKE ALL ON ai_pdm_core.ai_app_connections,ai_pdm_core.ai_app_sessions,
  ai_pdm_core.ai_app_operations,ai_pdm_core.ai_app_query_pages FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON ai_pdm_core.ai_app_connections,ai_pdm_core.ai_app_sessions,
  ai_pdm_core.ai_app_operations,ai_pdm_core.ai_app_query_pages TO jenfu_ai_pdm_runtime;
COMMIT;
