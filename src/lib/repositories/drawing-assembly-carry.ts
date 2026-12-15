import { randomUUID } from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { PrincipalJobInitiator } from "@/lib/principal-job-authority";

/** Copy the selected CAD evidence, never an upload session, job lease or BOM decisions. */
export async function carryAssembly(tx: AsyncDatabaseClient, target: {
  companyId: string; workId: string; revisionId: string; sourceRevisionId: string; sourceBindingId: string;
  primaryId: string; assetId: string; actorId: string;
}, actor: PrincipalJobInitiator) {
  const params = { ...target, packageId: randomUUID(), analysisId: randomUUID(),
    principalId: actor.principalId, authority: JSON.stringify(actor) };
  await tx.execute(`INSERT INTO drawing_assembly_packages
    (id,company_id,work_id,active_work_id,revision_id,active_revision_id,created_by,
     initiator_principal_id,initiator_authority_json,idempotency_key,request_hash,file_name,byte_size,
     status,storage_object_json,archive_sha256,manifest_json,main_entry_key,configurations_json,
     selection_version,primary_binding_id,primary_asset_id,next_offset,active_at)
    SELECT :packageId,:companyId,:workId,:workId,:revisionId,:revisionId,:actorId,
      :principalId,:authority,:packageId,s.review_snapshot_hash,p.file_name,p.byte_size,
      'accepted',p.storage_object_json,p.archive_sha256,p.manifest_json,s.main_entry_key,s.configurations_json,
      s.selection_version,:primaryId,:assetId,p.byte_size,CURRENT_TIMESTAMP
    FROM drawing_assembly_review_snapshots s JOIN drawing_assembly_packages p
      ON p.company_id=s.company_id AND p.id=s.package_id AND p.revision_id=s.revision_id
      AND p.archive_sha256=s.archive_sha256 AND p.status='accepted'
      AND p.storage_object_json::jsonb->>'generation'=s.storage_generation
      AND p.storage_object_json::jsonb=s.snapshot_json::jsonb->'storageObject'
      AND p.main_entry_key=s.main_entry_key AND p.selection_version=s.selection_version
      AND p.configurations_json::jsonb=s.configurations_json::jsonb
      AND p.primary_binding_id=s.primary_binding_id AND p.primary_asset_id=s.primary_asset_id
      AND p.manifest_json::jsonb->>'sha256'=s.archive_sha256
      AND COALESCE(p.manifest_json::jsonb->'referenceImports','[]'::jsonb)
        =COALESCE(s.snapshot_json::jsonb->'referenceImports','[]'::jsonb)
    JOIN drawing_revisions source ON source.company_id=s.company_id AND source.id=s.revision_id
    JOIN drawing_revision_works target ON target.company_id=s.company_id AND target.id=:workId
      AND target.drawing_id=source.drawing_id
    JOIN drawing_revisions destination ON destination.id=:revisionId AND destination.company_id=target.company_id
      AND destination.drawing_id=target.drawing_id
    JOIN drawing_revision_files f ON f.id=:primaryId AND f.company_id=s.company_id
      AND f.drawing_revision_id=:revisionId AND f.source_file_asset_id=s.primary_asset_id
      AND f.role='cad_3d' AND f.is_primary=1 AND f.removed_at IS NULL
    WHERE s.company_id=:companyId AND s.revision_id=:sourceRevisionId AND s.effective_at IS NOT NULL
      AND s.primary_binding_id=:sourceBindingId AND s.primary_asset_id=:assetId`, params);
  await tx.execute(`INSERT INTO drawing_assembly_analysis
    (id,company_id,package_id,selection_version,initiator_principal_id,status,
     raw_result_json,result_json,result_digest,parser_version)
    SELECT :analysisId,:companyId,:packageId,s.selection_version,:principalId,a.status,
      a.raw_result_json,a.result_json,a.result_digest,a.parser_version
    FROM drawing_assembly_review_snapshots s
    JOIN drawing_assembly_packages p ON p.id=:packageId AND p.company_id=s.company_id
    JOIN drawing_assembly_analysis a ON a.package_id=s.package_id AND a.company_id=s.company_id
      AND a.selection_version=s.selection_version AND a.result_digest IS NOT NULL
    WHERE s.company_id=:companyId AND s.revision_id=:sourceRevisionId AND s.effective_at IS NOT NULL
      AND s.primary_binding_id=:sourceBindingId AND s.primary_asset_id=:assetId
      AND a.status NOT IN ('queued','running')
      AND a.parser_version=a.result_json::jsonb->>'parserVersion'
      AND a.result_json::jsonb=s.snapshot_json::jsonb->'result'`, params);
}
