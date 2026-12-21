import type { AsyncDatabaseClient } from "@/lib/db-async-provider";

export const assemblyJson = <T>(value: unknown, fallback: T): T => {
  if (typeof value === "string") { try { return JSON.parse(value) as T; } catch { return fallback; } }
  return value && typeof value === "object" ? value as T : fallback;
};

export type AssemblyPackageRow = {
  id: string; company_id: string; work_id: string; revision_id: string; initiator_principal_id: string;
  initiator_authority_json: string; created_by: string; idempotency_key: string; request_hash: string;
  file_name: string; byte_size: number | string; status: string; storage_session_json: string | null;
  storage_object_json: string | null; archive_sha256: string | null; manifest_json: string | null;
  main_entry_key: string | null; configurations_json: string; selection_version: number;
  primary_binding_id: string | null; primary_asset_id: string | null; primary_conflict: number;primary_conflict_binding_id:string|null;
  upload_lease_token: string | null; upload_lease_expires_at: string | Date | null; next_offset: number | string;
  updated_at?: string | Date; active_at: string | Date | null; superseded_at: string | Date | null; diagnostic: string | null;
};
export type AssemblyAnalysisRow = { initiator_principal_id: string; initiator_authority_json: string | null; id: string; status: string; raw_result_json:string|null; result_json: string | null; result_digest: string | null;
  overrides_json: string; draft_version: number; parser_version: string | null; company_dispatch?: boolean; comparison_json?: string | null };
export async function readAssemblyPackage(client: AsyncDatabaseClient, companyId: string, packageId: string, options: {lock?: boolean} = {}) {
  return client.queryOne<AssemblyPackageRow>(`SELECT * FROM ${client.kind === "postgres" ? "ai_pdm_core." : ""}drawing_assembly_packages WHERE company_id=:companyId AND id=:packageId${options.lock && client.kind === "postgres" ? " FOR UPDATE" : ""}`, { companyId, packageId });
}
export async function readAssemblyAnalysis(client: AsyncDatabaseClient, pkg: AssemblyPackageRow) {
  return client.queryOne<AssemblyAnalysisRow>(`SELECT * FROM ${client.kind === "postgres" ? "ai_pdm_core." : ""}drawing_assembly_analysis WHERE company_id=:companyId AND package_id=:packageId AND selection_version=:selectionVersion`,
    { companyId: pkg.company_id, packageId: pkg.id, selectionVersion: Number(pkg.selection_version) });
}
