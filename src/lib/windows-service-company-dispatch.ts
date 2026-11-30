import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { CompanyParserWorkStatus } from "@/lib/windows-service-company-status";

export type CompanyParserInstance = Readonly<{
  companyId: string;
  deviceId: string;
  instanceId: string;
  credentialHash: string;
}>;

export type CompanyParserJobScope = {
  ownerPrincipalId?: string;
  companyParser?: CompanyParserInstance;
};

type DispatchRow = { device_id: string; enabled: boolean; generation: string };

export const companyParserCheckResults = ["ready", "missing_component", "key_unavailable", "native_probe_failed"] as const;
export type CompanyParserCheckResult = typeof companyParserCheckResults[number];

/** Call only after authorizing the exact job. This projection contains no device identifiers. */
export async function readCompanyParserWorkStatus(client: AsyncDatabaseClient, input: {
  companyId: string; reference: string; capability: string;
}): Promise<CompanyParserWorkStatus | null> {
  if (client.kind !== "postgres") return null;
  const row = await client.queryOne<{ enabled: boolean; online: boolean; unavailable: boolean;
    last_seen_at: Date | string | null; checked_at: Date | string }>(`
    SELECT dispatch.enabled,
      device.status='active' AND COALESCE(device.last_seen_at > CURRENT_TIMESTAMP-INTERVAL '30 seconds',false) AS online,
      COALESCE(heartbeat.status <> 'ready' AND heartbeat.last_seen_at > CURRENT_TIMESTAMP-INTERVAL '30 seconds',false) OR
        COALESCE(device.company_check_instance_id=device.instance_id AND device.company_check_result NOT IN ('ready'),false) AS unavailable,
      device.last_seen_at,CURRENT_TIMESTAMP AS checked_at
    FROM ai_pdm_core.windows_service_company_dispatch dispatch
    JOIN ai_pdm_core.windows_service_devices device ON device.id=dispatch.device_id AND device.company_id=dispatch.company_id
    LEFT JOIN ai_pdm_core.worker_capability_heartbeats heartbeat ON heartbeat.worker_id=(device.id || ':' || device.instance_id)
      AND heartbeat.capability_code=:capability
    WHERE dispatch.company_id=:companyId
  `, input);
  if (!row) return null;
  const state = !row.enabled ? "paused" : !row.online ? "offline" : row.unavailable ? "capability_unavailable" : null;
  return state ? { state, reference: input.reference, checkedAt: new Date(row.checked_at).toISOString(),
    lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at).toISOString() : null } : null;
}

export async function hasCompanyParserCheckLease(client: AsyncDatabaseClient, instance: CompanyParserInstance, checkId: string) {
  if (client.kind !== "postgres") return false;
  const row = await client.queryOne<{ allowed: boolean }>(`
    SELECT EXISTS (SELECT 1 FROM ai_pdm_core.windows_service_devices device
      WHERE device.company_id=:companyId AND device.id=:deviceId AND device.is_company_parser
        AND device.status='active' AND device.instance_id=:instanceId AND device.credential_hash=:credentialHash
        AND device.company_check_id=:checkId AND device.company_check_instance_id=:instanceId
        AND device.company_check_expires_at>CURRENT_TIMESTAMP AND device.company_check_result IS NULL) AS allowed
  `, { ...instance, checkId });
  return row?.allowed === true;
}

/** A job write locks dispatch and device so that pause, replacement and revoke fence concurrent writes. */
export async function readCompanyParserLeaseGeneration(client: AsyncDatabaseClient,
  instance: CompanyParserInstance, lock: boolean) {
  if (client.kind !== "postgres") return null;
  const row = await client.queryOne<DispatchRow>(`
    SELECT dispatch.generation::text AS generation
    FROM ai_pdm_core.windows_service_company_dispatch dispatch
    JOIN ai_pdm_core.windows_service_devices device
      ON device.id=dispatch.device_id AND device.company_id=dispatch.company_id
    WHERE dispatch.company_id=:companyId AND dispatch.enabled AND dispatch.device_id=:deviceId
      AND device.is_company_parser AND device.status='active'
      AND device.instance_id=:instanceId AND device.credential_hash=:credentialHash
    ${lock ? "FOR SHARE OF dispatch,device" : ""}
  `, instance);
  return row?.generation ?? null;
}

/** Shared work keeps its routing at creation. Paused dispatch makes it eligible for its owner again. */
export const personalCompanyParserClaimFilter = `
  NOT job.company_dispatch OR NOT EXISTS (
    SELECT 1 FROM ai_pdm_core.windows_service_company_dispatch dispatch
    WHERE dispatch.company_id=job.company_id AND dispatch.enabled
  )`;
