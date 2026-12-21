import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedWindowsServiceDevice } from "@/lib/windows-service-device-auth";
import { personalCompanyParserClaimFilter } from "@/lib/windows-service-company-dispatch";

type PendingWork = { preview: boolean; recognition: boolean; assembly: boolean; probe: boolean };

/** Hints contain queue kinds only. The claim still checks the job session and acquires its lease. */
export async function pendingWindowsWork(client: AsyncDatabaseClient, actor: VerifiedWindowsServiceDevice, supportsAssembly: boolean) {
  const scope = (owner: string) => actor.companyParser
    ? "job.company_dispatch AND (SELECT enabled FROM dispatch)"
    : `${owner}=:ownerPrincipalId AND (${personalCompanyParserClaimFilter})`;
  const row = await client.queryOne<PendingWork>(`
    WITH dispatch AS (
      SELECT enabled FROM ai_pdm_core.windows_service_company_dispatch
      WHERE company_id=:companyId AND device_id=:deviceId
    )
    SELECT EXISTS (
      SELECT FROM ai_pdm_core.preview_jobs job WHERE job.company_id=:companyId
        AND job.requested_kind='native_thumbnail_png'
        AND ((job.status='queued' AND job.attempt_count<3)
          OR (job.status='running' AND job.updated_at<CURRENT_TIMESTAMP-interval '30 seconds'))
        AND ${scope("job.metadata_json::jsonb #>> '{initiator,principalId}'")}
    ) AS preview, EXISTS (
      SELECT FROM ai_pdm_core.drawing_recognition_sessions job WHERE job.company_id=:companyId
        AND job.attempt_count<2 AND ((job.status='queued' AND (job.not_before IS NULL OR job.not_before<=:nowIso))
          OR (job.status='extracting' AND job.heartbeat_at<CURRENT_TIMESTAMP-interval '60 seconds'))
        AND ${scope("job.initiator_principal_id")}
        AND EXISTS (SELECT FROM ai_pdm_core.drawing_recognition_sources source
          WHERE source.session_id=job.id AND source.company_id=job.company_id
            AND lower(replace(source.file_ext,'.','')) IN ('sldprt','sldasm','slddrw'))
    ) AS recognition, EXISTS (
      SELECT FROM ai_pdm_core.drawing_assembly_analysis job
        JOIN ai_pdm_core.drawing_assembly_packages pkg ON pkg.company_id=job.company_id AND pkg.id=job.package_id
          AND pkg.selection_version=job.selection_version AND pkg.active_at IS NOT NULL AND pkg.superseded_at IS NULL
        WHERE :supportsAssembly AND job.company_id=:companyId
        AND (job.status='queued' OR (job.status='running' AND job.lease_expires_at<=CURRENT_TIMESTAMP))
        AND ${scope("job.initiator_principal_id")}
    ) AS assembly, EXISTS (
      SELECT FROM ai_pdm_core.settings_secret_probe_jobs job WHERE job.company_id=:companyId
        AND job.initiator_principal_id=:ownerPrincipalId AND job.purpose='settings_secret_probe'
        AND (job.status='pending' OR (job.status='running' AND job.updated_at<CURRENT_TIMESTAMP-interval '60 seconds')
          OR (job.status IN ('passed','failed','blocked','expired') AND EXISTS (
            SELECT FROM ai_pdm_core.settings_secret_activation_intents intent
            WHERE intent.probe_job_id=job.id AND intent.company_id=job.company_id AND intent.state='pending'
          )))
    ) AS probe
  `, { companyId: actor.companyId, deviceId: actor.deviceId, supportsAssembly,
    ownerPrincipalId: actor.ownerPrincipalId ?? null, nowIso: new Date().toISOString() });
  if (!row) throw new Error("WINDOWS_SERVICE_QUEUE_UNAVAILABLE");
  return (["probe", "preview", "recognition", "assembly"] as const).filter(kind => row[kind]);
}
