-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core, ai_pdm_contract
-- contract-impact: additive ai-pdm.principal-login-state.v1
-- compatibility: additive
-- governance-review: DEV-121 / OrgMaster DEV-057
BEGIN;
SET LOCAL ROLE jenfu_ai_pdm_migrator;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Account lifecycle belongs to PDM. Consumers receive only admission metadata;
-- they never inspect PDM business tables or create/reactivate an account.
CREATE FUNCTION ai_pdm_contract.read_principal_login_state_v1(p_principal text)
RETURNS TABLE(contract_version text, principal_id text, employee_id text,
  account_type text, login_state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $state$
  SELECT 'ai-pdm.principal-login-state.v1', p_principal, account.employee_id,
    account.account_type,
    CASE WHEN account.principal_id IS NULL AND EXISTS(
        SELECT FROM ai_pdm_core.principal_identity_cutovers marker WHERE marker.principal_id=p_principal
      ) THEN 'CONFLICT'
      WHEN account.principal_id IS NULL THEN 'ABSENT'
      WHEN profile.id IS NULL THEN 'CONFLICT'
      WHEN account.account_status = 'active' AND account.system_role_enabled THEN 'ACTIVE'
      ELSE 'DISABLED' END
  FROM (SELECT p_principal AS principal_id) target
  LEFT JOIN ai_pdm_core.principal_accounts account USING (principal_id)
  LEFT JOIN ai_pdm_core.users profile ON profile.id = account.pdm_user_id
    AND profile.company_id = account.company_id
  WHERE NULLIF(p_principal, '') IS NOT NULL;
$state$;
REVOKE ALL ON FUNCTION ai_pdm_contract.read_principal_login_state_v1(text) FROM PUBLIC;
GRANT USAGE ON SCHEMA ai_pdm_contract TO jenfu_orgmaster_runtime,jenfu_ai_pdm_runtime,jenfu_ai_pdm_migrator;
GRANT EXECUTE ON FUNCTION ai_pdm_contract.read_principal_login_state_v1(text)
  TO jenfu_orgmaster_runtime, jenfu_orgmaster_migrator, jenfu_ai_pdm_runtime, jenfu_ai_pdm_migrator;
COMMENT ON FUNCTION ai_pdm_contract.read_principal_login_state_v1(text) IS
  'Single PDM account lifecycle projection for login and OrgMaster directory. ABSENT permits authorized first login only; it grants no role.';
COMMIT;
