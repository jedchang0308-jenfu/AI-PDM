import type { AsyncDatabaseClient } from "./db-async-provider";
import type { assemblyReferenceTarget, ReferenceManifest } from "./assembly-reference";
import type { AssemblyReferenceCandidate } from "./drawing-assembly-reference";
import type { AssemblyAnalysisResult } from "./drawing-assembly-bom";
import { assemblyJson, type AssemblyPackageRow } from "./drawing-assembly-records";
import { SOLIDWORKS_NATIVE_ADAPTER_CODE } from "./drawing-recognition-adapters";

type Target = ReturnType<typeof assemblyReferenceTarget>;
export const referenceFilename = (target: Target) => target.relativePath.split("/").at(-1)!;

/** Only pass the unfiltered, first-page filename search, including its overflow row. */
export async function canAutomaticallyAdopt(tx: AsyncDatabaseClient, pkg: AssemblyPackageRow,
  resultJson: string | null, target: Target, candidates: AssemblyReferenceCandidate[]) {
  const source = candidates[0];
  if (candidates.length !== 1 || source.fileName.toLowerCase() !== referenceFilename(target).toLowerCase() ||
      !target.requestedConfiguration?.trim() || !pkg.main_entry_key || !pkg.archive_sha256) return false;
  const manifest = assemblyJson<ReferenceManifest | null>(pkg.manifest_json, null);
  const current = assemblyJson<AssemblyAnalysisResult | null>(resultJson, null);
  const config = current?.configurations.find(c => c.name === target.configuration);
  const row = config?.structure?.rows.find(r => r.occurrenceKey === target.rowKey);
  if (!manifest || manifest.sha256 !== pkg.archive_sha256 || !config?.structure || !row || row.configuration !== target.requestedConfiguration ||
      row.entryKey || row.virtual || row.suppressed || row.reference !== target.reference) return false;
  const main = manifest.entries.find(e => e.entryKey === pkg.main_entry_key);
  if (!main?.sha256) return false;
  const related = config.structure.rows.filter(r => !r.suppressed && !r.virtual && !r.entryKey &&
    typeof r.reference === "string" && r.reference.toLowerCase() === target.reference.toLowerCase());
  if (related.some(r => r.configuration !== row.configuration || r.parentKey !== row.parentKey)) return false;
  const occurrences = new Set(related.map(r => r.occurrenceKey));
  const codes = [...related, ...config.bom.rows.filter(r => r.occurrenceKey && occurrences.has(r.occurrenceKey))];
  const part = Boolean(source.sourceKind);
  if (codes.some(r => (r.cadPartNumber && (!part || r.cadPartNumber !== source.drawingNumber)) ||
      (r.drawingNumber && (part || r.drawingNumber !== source.drawingNumber)))) return false;
  const explicit = codes.some(r => r.cadPartNumber || r.drawingNumber);
  if (explicit && !source.workId && source.lifecycleState === (part ? "Released" : "released") &&
      source.sourceKind !== "shared_model") {
    const native = await tx.queryOne(`SELECT 1 FROM drawing_recognition_sources s
      JOIN drawing_recognition_adapter_results a ON a.company_id=s.company_id AND a.session_id=s.session_id AND a.source_id=s.id
      JOIN drawing_recognition_observations o ON o.company_id=s.company_id AND o.session_id=s.session_id
        AND o.source_id=s.id AND o.adapter_result_id=a.id
      WHERE s.company_id=:companyId AND s.file_asset_id=:asset AND s.content_hash=:hash
        AND a.adapter_code=:adapter AND a.status='succeeded' AND o.configuration_name=:configuration LIMIT 1`,
    { companyId: pkg.company_id, asset: source.assetId, hash: source.contentHash,
      adapter: SOLIDWORKS_NATIVE_ADAPTER_CODE, configuration: row.configuration });
    if (native) return true;
  }
  // A later replacement may itself be missing this file. Never skip a conflicting
  // version to reach an older match, or treat the main configuration as the child's.
  const previous = await tx.queryOne<{ manifest_json: string; result_json: string; archive_sha256: string }>(
    `SELECT p.manifest_json, p.archive_sha256, a.result_json FROM drawing_assembly_packages p
     LEFT JOIN drawing_assembly_analysis a ON a.company_id=p.company_id AND a.package_id=p.id AND a.selection_version=p.selection_version
     WHERE p.company_id=:companyId AND p.work_id=:workId AND p.revision_id=:revisionId AND p.status='accepted'
       AND p.superseded_at IS NOT NULL AND p.manifest_json::jsonb->'entries' @> CAST(:path AS jsonb)
     ORDER BY p.superseded_at DESC LIMIT 1`,
    { companyId: pkg.company_id, workId: pkg.work_id, revisionId: pkg.revision_id, path: JSON.stringify([{ windowsKey: target.windowsKey }]) });
  const prior = assemblyJson<ReferenceManifest | null>(previous?.manifest_json, null);
  const result = assemblyJson<AssemblyAnalysisResult | null>(previous?.result_json, null);
  if (!prior || prior.sha256 !== previous?.archive_sha256 || result?.mainEntryKey !== main.entryKey ||
      !prior.entries.some(e => e.entryKey === main.entryKey && e.sha256 === main.sha256)) return false;
  const proofs = prior.referenceImports?.filter(r => r.relativePath === target.relativePath && r.configuration === target.configuration);
  if (proofs?.length !== 1) return false;
  const proof = proofs[0];
  const old = result.configurations.find(c => c.name === target.configuration);
  const instance = old?.structure?.rows.find(r => r.occurrenceKey === row.occurrenceKey);
  if (row.parentKey !== main.entryKey) {
    const parent = config.structure.rows.find(r => r.occurrenceKey === row.parentKey);
    const oldParent = old?.structure?.rows.find(r => r.occurrenceKey === row.parentKey);
    const entry = manifest.entries.find(e => e.entryKey === parent?.entryKey);
    if (!entry || !parent || oldParent?.entryKey !== entry.entryKey || oldParent.configuration !== parent.configuration ||
        !prior.entries.some(e => e.entryKey === entry.entryKey && e.sha256 === entry.sha256)) return false;
  }
  return old?.references.status === "passed" && instance?.entryKey === proof.entryKey &&
    instance.configuration === row.configuration && instance.parentKey === row.parentKey && !instance.suppressed && !instance.virtual &&
    proof.assetId === source.assetId && proof.bindingId === source.bindingId && proof.contentHash === source.contentHash &&
    proof.drawingId === source.drawingId && proof.drawingNumber === source.drawingNumber && proof.revisionId === source.revisionId &&
    prior.entries.some(e => e.entryKey === proof.entryKey && e.relativePath === target.relativePath && e.sha256 === source.contentHash);
}
