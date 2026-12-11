import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedWorkloadActor } from "@/lib/worker-service-auth";

export type ProbeDeviceOwner = Readonly<{ principalId: string; companyId: string }>;

export class SettingsSecretProbeDeviceError extends Error {
  readonly status = 403;
  readonly code = "WORKLOAD_FORBIDDEN";
  constructor() { super("settings secret probe device is no longer active"); }
}

/** Registered device identity only; a person is authorized separately by the job's original login. */
export async function requireFreshSettingsSecretProbeDevice(client: AsyncDatabaseClient,
  actor: VerifiedWorkloadActor, lock = true): Promise<ProbeDeviceOwner> {
  if (client.kind !== "postgres" || actor.kind !== "windows_service_device" || actor.companyParser ||
      !actor.deviceId || !actor.instanceId || actor.id !== `${actor.deviceId}:${actor.instanceId}` ||
      !actor.ownerPrincipalId || !actor.companyId || !actor.credentialHash ||
      !actor.purposes.includes("settings_secret_probe") || !actor.capabilities.includes("solidworks_document_manager")) {
    throw new SettingsSecretProbeDeviceError();
  }
  const row = await client.queryOne<{ id: string }>(`SELECT id FROM ai_pdm_core.windows_service_devices
    WHERE id=:deviceId AND company_id=:companyId AND credential_hash=:credentialHash
      AND instance_id=:instanceId AND owner_principal_id=:ownerPrincipalId
      AND status='active' AND revoked_at IS NULL AND protocol_version=1 AND NOT is_company_parser
    ${lock ? "FOR SHARE" : ""}`, {
    deviceId:actor.deviceId,companyId:actor.companyId,credentialHash:actor.credentialHash,
    instanceId:actor.instanceId,ownerPrincipalId:actor.ownerPrincipalId
  });
  if (row?.id !== actor.deviceId) throw new SettingsSecretProbeDeviceError();
  return { principalId: actor.ownerPrincipalId, companyId: actor.companyId };
}
