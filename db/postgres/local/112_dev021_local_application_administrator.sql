-- DB-CHANGE
-- owner: ai-pdm
-- schemas: ai_pdm_core
-- contract-impact: none
-- compatibility: additive
-- governance-review: AIPDM/DEV-126
-- LOCAL ONLY. Own identity assignments never become OrgMaster grants.
BEGIN;
DO $guard$
BEGIN
  IF current_database() !~ '^jenfu_local_[a-z0-9_]+$' OR
    COALESCE(host(inet_server_addr()),'') NOT IN ('127.0.0.1','::1') THEN
    RAISE EXCEPTION 'LOCAL_HOST_TARGET_REQUIRED';
  END IF;
END
$guard$;
SET LOCAL ROLE jenfu_ai_pdm_migrator;
UPDATE ai_pdm_core.local_host_test_people
SET role_id='role-application-system-admin'
WHERE id='administrator' AND role_id='role-system-admin';
CREATE FUNCTION ai_pdm_core.record_local_host_administrator_session_v1(p_id text,p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
BEGIN
  IF current_database() !~ '^jenfu_local_[a-z0-9_]+$' OR
    COALESCE(host(inet_server_addr()),'') NOT IN ('127.0.0.1','::1') OR
    current_setting('transaction_isolation')<>'serializable' THEN
    RAISE EXCEPTION 'LOCAL_HOST_TARGET_REQUIRED';
  END IF;
  PERFORM 1 FROM ai_pdm_core.local_host_test_people
    WHERE id=p_id AND active AND role_id='role-application-system-admin'
      AND scope_kind='global' AND scope_key IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LOCAL_HOST_ADMINISTRATOR_REQUIRED' USING ERRCODE='42501'; END IF;
  INSERT INTO ai_pdm_core.role_policy_session_authority
    (principal_id,session_id_hash,identity_issuer,identity_subject,source_boundary)
  SELECT session.principal_id,session.session_id_hash,'urn:ai-pdm:standalone-test',p_id,session.expires_at
  FROM ai_pdm_core.principal_session_records session
  JOIN ai_pdm_core.principal_accounts account USING(principal_id)
  JOIN ai_pdm_core.local_host_test_people person ON person.id=p_id AND person.active
  WHERE session.principal_id='pdm-standalone-' || p_id AND session.session_id_hash=p_hash
    AND account.pdm_user_id='pdm-standalone-' || p_id || '-user'
    AND account.employee_id='pdm-standalone-employee-' || p_id
    AND account.account_status='active' AND account.system_role_enabled
    AND session.revoked_at IS NULL AND session.expires_at>clock_timestamp()
    AND session.permission_snapshot->>'canManageRolePolicy'='true'
    AND session.permission_snapshot->>'sourceVersion'='ai-pdm-local:' || person.version
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'LOCAL_HOST_ADMINISTRATOR_REQUIRED' USING ERRCODE='42501'; END IF;
  RETURN true;
END
$body$;
REVOKE ALL ON FUNCTION ai_pdm_core.record_local_host_administrator_session_v1(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_pdm_core.record_local_host_administrator_session_v1(text,text) TO jenfu_ai_pdm_runtime;
COMMIT;
