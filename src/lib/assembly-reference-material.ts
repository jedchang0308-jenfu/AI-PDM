import type { AsyncDatabaseClient } from "./db-async-provider";
import type { AssemblyPackageRow } from "./drawing-assembly-records";
import type { AssemblyAnalysisResult, AssemblyBomRow } from "./drawing-assembly-bom";
import type { AssemblyReferenceImport, ReferenceManifest } from "./assembly-reference";

type Package = Pick<AssemblyPackageRow,"id"|"company_id"|"manifest_json"|"archive_sha256"|"main_entry_key">;
type Material = { idx:number; id:string; part_number:string; record_status:string; drawing_numbers:string[] };
type Proof = { source:AssemblyReferenceImport; matches:Map<string,Material> };
const identity = (configuration:string, entry:string) => JSON.stringify([configuration,entry]);

// Recheck the pinned asset, binding and owner. A root-level model does not
// select a material variant. Never substitute another version with the same name.
async function materials(client:AsyncDatabaseClient, companyId:string, imports:AssemblyReferenceImport[]) {
  return client.query<Material>(`WITH refs AS (
    SELECT r.* FROM jsonb_to_recordset(CAST(:refs AS jsonb)) AS r(
      idx int, kind text, owner_id text, code text, revision_id text, label text, work_id text,
      binding_id text, asset_id text, hash text)
  ), pinned AS (
    SELECT r.*, a.linked_entity_type, a.linked_entity_id, a.document_category
    FROM refs r JOIN file_assets a ON a.id=r.asset_id AND a.content_hash=r.hash AND a.deleted_at IS NULL
  ), resolved AS (
    SELECT r.idx, r.owner_id AS part_id, r.code FROM pinned r
    WHERE r.kind='part_attachment' AND r.binding_id='part:' || r.asset_id AND r.revision_id=r.asset_id
      AND r.linked_entity_type='part_number' AND r.linked_entity_id=r.owner_id
      AND r.document_category IN ('cad_3d','intermediate','other')
    UNION ALL
    SELECT r.idx, m.part_number_id, r.code FROM pinned r
    JOIN shared_cad_model_versions m ON m.id=r.revision_id AND m.company_id=:companyId
      AND m.owner_scope='part_number' AND m.part_number_id=m.owner_id AND m.owner_id=r.owner_id
      AND m.source_file_asset_id=r.asset_id AND m.content_hash=r.hash AND m.status IN ('Draft','Pending','Released')
    WHERE r.kind='shared_model' AND r.binding_id='model:' || m.id
      AND r.linked_entity_type='part_number' AND r.linked_entity_id=m.owner_id
      AND r.document_category IN ('cad_3d','intermediate')
    UNION ALL
    SELECT r.idx, link.part_number_id, NULL FROM pinned r
    JOIN drawing_revision_files f ON f.id=r.binding_id AND f.company_id=:companyId
      AND f.source_file_asset_id=r.asset_id AND f.removed_at IS NULL AND f.role IN ('cad_3d','intermediate')
    JOIN drawing_revisions rev ON rev.id=f.drawing_revision_id AND rev.company_id=f.company_id
      AND rev.id=r.revision_id AND rev.revision=r.label AND rev.lifecycle_state<>'cancelled'
    JOIN drawings d ON d.id=rev.drawing_id AND d.company_id=f.company_id AND d.id=r.owner_id
      AND d.drawing_number=r.code AND d.lifecycle_state NOT IN ('cancelled','obsolete')
    JOIN drawing_part_links link ON link.drawing_number_id=d.formal_drawing_number_id AND link.link_type='primary_manufacturing'
    WHERE r.kind='drawing' AND (r.work_id IS NULL OR EXISTS (
      SELECT 1 FROM canonical_workbench_states s JOIN drawing_revision_work_files wf ON wf.work_id=s.work_id
      WHERE s.work_id=r.work_id AND s.company_id=f.company_id AND s.revision_id=rev.id AND s.entity_type='drawing'
        AND wf.file_binding_id=f.id AND wf.content_hash=r.hash))
  )
  SELECT DISTINCT resolved.idx,p.id,p.part_number,p.record_status,
    ARRAY(SELECT d.drawing_number FROM drawing_part_links link
      JOIN drawing_numbers d ON d.id=link.drawing_number_id AND d.company_id=p.company_id
      WHERE link.part_number_id=p.id AND link.link_type='primary_manufacturing'
        AND d.record_status NOT IN ('Obsolete','Merged','Cancelled')) AS drawing_numbers
  FROM resolved
  JOIN part_numbers p ON p.id=resolved.part_id AND p.company_id=:companyId
    AND (resolved.code IS NULL OR resolved.code=p.part_number)
    AND p.record_status NOT IN ('Obsolete','Merged','Cancelled','MainDrawingInvalid')`, {
    companyId, refs:JSON.stringify(imports.map((r,idx) => ({
      idx, kind:r.sourceKind ?? "drawing", owner_id:r.drawingId, code:r.drawingNumber, revision_id:r.revisionId,
      label:r.revision, work_id:r.workId, binding_id:r.bindingId, asset_id:r.assetId, hash:r.contentHash
    })))
  });
}

/** Caller has already checked part visibility. Apply before manual edits.
 * Never aggregate here: saved projections may already represent many instances. */
export async function applyReferenceMaterials(client:AsyncDatabaseClient, pkg:Package,
  result:AssemblyAnalysisResult, configuration?:string):Promise<AssemblyAnalysisResult> {
  let manifest:ReferenceManifest | null;
  try { manifest=typeof pkg.manifest_json==="string"?JSON.parse(pkg.manifest_json):pkg.manifest_json; }
  catch { manifest=null; }
  if(!manifest?.referenceImports?.length && !result.configurations.some(config=>config.bom.rows.some(row=>
    (row.sourceEvidence as {matchBasis?:string}|undefined)?.matchBasis==="confirmed_reference")))return result;
  const entries=new Map((manifest?.entries ?? []).map(entry=>[entry.entryKey,entry]));
  const proofs=new Map<string,Proof|null>();
  const valid:AssemblyReferenceImport[]=[];
  for(const source of manifest?.referenceImports ?? []) {
    if(configuration!==undefined && source.configuration!==configuration)continue;
    const key=identity(source.configuration,source.entryKey);
    const entry=entries.get(source.entryKey);
    if(proofs.has(key) || !pkg.archive_sha256 || manifest?.sha256!==pkg.archive_sha256 ||
       result.mainEntryKey!==pkg.main_entry_key || !entry || entry.directory || entry.relativePath!==source.relativePath ||
       entry.sha256!==source.contentHash || !/^[a-f0-9]{64}$/u.test(source.contentHash)) {
      proofs.set(key,null);
      continue;
    }
    proofs.set(key,{source,matches:new Map()});
    valid.push(source);
  }
  if(valid.length)for(const part of await materials(client,pkg.company_id,valid)) {
    const source=valid[part.idx];
    proofs.get(identity(source.configuration,source.entryKey))?.matches.set(part.id,part);
  }
  function resolve(name:string,row:AssemblyBomRow):AssemblyBomRow {
    if(!row.entryKey || row.virtual || row.disposition==="excluded" || row.cadIncludedInBom===false ||
      row.includedInBom===false || row.excludeFromBom===1)return row;
    const evidence=row.sourceEvidence as Record<string,unknown>|undefined;
    const proof=proofs.get(identity(name,row.entryKey));
    if(proof===undefined && evidence?.matchBasis!=="confirmed_reference")return row;
    const pinned=evidence?.packageId===pkg.id && evidence.archiveSha256===pkg.archive_sha256 &&
      evidence.mainEntryKey===pkg.main_entry_key && evidence.configuration===name;
    const match=pinned && proof?.matches.size===1 ? proof.matches.values().next().value : null;
    const sourceEvidence={...evidence};
    delete sourceEvidence.matchBasis;
    delete sourceEvidence.matchedFilename;
    delete sourceEvidence.sourceKind;
    const clean={...row,suggestedPartId:null,suggestedPartNumber:null,sourceEvidence};
    if(!match || (row.cadPartNumber && row.cadPartNumber!==match.part_number) ||
        (row.drawingNumber && !match.drawing_numbers.includes(row.drawingNumber)) ||
        (row.partId && row.partId!==match.id && (row.cadPartNumber || evidence?.matchBasis==="confirmed_reference"))) {
      return {...clean,partId:null,partNumber:null,partRecordStatus:null,disposition:"conflict"};
    }
    // Material identity does not resolve an unknown CAD inclusion decision.
    const undecided=row.includedInBom===null || row.cadIncludedInBom===null ||
      (row.excludeFromBom!==undefined && row.excludeFromBom!==0) ||
      (row.disposition==="needs_purpose" && row.cadIncludedInBom!==true && row.includedInBom!==true && row.excludeFromBom!==0);
    return {...clean,partId:match.id,partNumber:match.part_number,partRecordStatus:match.record_status,
      disposition:undecided?"needs_purpose":row.quantity===null?"quantity_unknown":"matched",
      cadIncludedInBom:undecided?null:true,includedInBom:undecided?null:true,
      sourceEvidence:{...sourceEvidence,matchBasis:"confirmed_reference",sourceKind:proof?.source.sourceKind ?? "drawing"}};
  }
  return {...result,configurations:result.configurations.map(config=>
    configuration!==undefined && config.name!==configuration ? config :
      {...config,bom:{...config.bom,rows:config.bom.rows.map(row=>resolve(config.name,row))}})};
}
