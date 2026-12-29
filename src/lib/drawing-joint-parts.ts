import { authorizeDynamicResourceCapabilityInSnapshot } from "./principal-resource-capability";
import { describeLinks } from "./drawing-joint-summary";
import { allocateReplacement } from "./drawing-replacement-allocation";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "./jenfu-principal-permission-service";
import { allowsPartWorkHandoff } from "./pdm-edit-scope-policy";
import { CanonicalWorkbenchError } from "./pdm-canonical-workbench-contract";
import { readDrawingReleaseParts } from "./drawing-formal-release-scope";
import { PartChangeWorkAsyncRepository, rowPayload, validatePartChangePayload } from "./repositories/part-change-work-async-repository";
import { splitPartWorkPayload } from "./part-work-attachment-changes";
import { WorkbenchEditLease } from "./workbench-edit-lease";
import { workbenchEditProof } from "./workbench-edit-contract";

export type JointPartRef = {partId:string; workId:string; rowVersion:number};
export function jointRefs(value: unknown): JointPartRef[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(r => !r || typeof r.partId !== "string" || !r.partId ||
    typeof r.workId !== "string" || !r.workId || !Number.isSafeInteger(r.rowVersion) || r.rowVersion < 1)
    || new Set(value.map(r => r.partId)).size !== value.length || new Set(value.map(r => r.workId)).size !== value.length)
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST","同送料號清單無效",422);
  return value.map(({partId,workId,rowVersion})=>({partId,workId,rowVersion}));
}
export async function jointAccess(tx:AsyncDatabaseClient, actor:VerifiedPrincipalRequest) {
  const [view,update] = await evaluatePrincipalWorkspacePermissionsInSnapshot(tx,actor,
    ["numbering.workspace.view","numbering.workspace.update"].map(permissionCode=>({permissionKind:"action" as const,permissionCode,resourceGroup:"part" as const})));
  const canView=!!view?.allowed && !await authorizeDynamicResourceCapabilityInSnapshot(tx,actor,["part"],"view");
  const canEdit=canView && !!update?.allowed && !await authorizeDynamicResourceCapabilityInSnapshot(tx,actor,["part"],"edit");
  return {view:canView,update:canEdit,handoff:canEdit && allowsPartWorkHandoff(update)};
}

export async function rootDrawingCodes(tx:AsyncDatabaseClient,companyId:string,drawingId:string) {
  const numbers=await tx.query<{id:string;drawing_number:string}>(
    `SELECT n.id,n.drawing_number FROM drawings d
      JOIN drawing_numbers n ON n.part_root_id=d.part_root_id AND n.company_id=d.company_id
      WHERE d.company_id=:companyId AND d.id=:drawingId`,{companyId,drawingId});
  return new Map(numbers.map(row=>[row.id,row.drawing_number]));
}

export async function jointRows(tx:AsyncDatabaseClient, actor:VerifiedPrincipalRequest, drawingId:string) {
  const access = await jointAccess(tx,actor);
  if (!access.view) return [];
  const companyId = actor.profile.companyId;
  const repo = new PartChangeWorkAsyncRepository(tx);
  const rows = [];
  let codes:Map<string,string>|undefined;
  const members=await readDrawingReleaseParts(tx,companyId,drawingId);
  if(!members.length) return [];
  const usages=await tx.query<{part_id:string;number:string}>(`SELECT DISTINCT entry->>'partId' AS part_id,mother.part_number AS number
    FROM ai_pdm_core.pdm_bom_effective effective
    JOIN ai_pdm_core.pdm_bom_revisions rev ON rev.id=effective.revision_id AND rev.company_id=effective.company_id
    JOIN ai_pdm_core.pdm_boms b ON b.id=effective.bom_id AND b.company_id=effective.company_id
    JOIN part_numbers mother ON mother.id=b.mother_part_id AND mother.company_id=b.company_id
    CROSS JOIN LATERAL jsonb_array_elements(rev.payload::jsonb->'lines') entry
    WHERE effective.company_id=:companyId AND entry->>'partId'=ANY(:ids::text[]) AND entry->>'included' IS DISTINCT FROM 'false'
    ORDER BY number`,{companyId,ids:members.map(m=>m.id)});
  for (const member of members) {
    if (!["Released","Active"].includes(member.record_status)) continue;
    const partId = member.id;
    const master = await repo.readPart(tx,companyId,partId);
    if (!master) continue;
    const state = await tx.queryOne<{version:number;id:string|null;handling:string}>(`SELECT f.row_version AS version,w.work_id AS id,w.handling
      FROM canonical_workbench_states f LEFT JOIN canonical_workbench_states w ON w.company_id=f.company_id
      AND w.entity_type='part' AND w.data_layer='part_work' AND w.canonical_entity_id=f.canonical_entity_id
      WHERE f.company_id=:companyId AND f.entity_type='part' AND f.canonical_entity_id=:partId AND f.data_layer='part_formal'`,{companyId,partId});
    const work = state?.id ? await repo.readWork(tx,companyId,state.id) : null;
    const readable = work && (work.owner_user_id===actor.profile.pdmUserId || access.handoff);
    const draft = readable ? splitPartWorkPayload(work.proposed_payload) : null;
    const attachmentChanges=[...(draft?.additions ?? []).map(a=>"新增 "+a.name),...(draft?.removals ?? []).map(a=>"移除 "+a.name),
      ...(draft?.restorations ?? []).map(a=>"復原 "+a.name)];
    const relation=draft?.relationChange;
    if(relation) codes ??= await rootDrawingCodes(tx,companyId,drawingId);

    rows.push({partId,number:member.number,attachmentChanges,
      relations:relation ? describeLinks(relation.baseline,codes)+" → "+describeLinks(relation.proposed,codes) : "",
      usage:usages.filter(u=>u.part_id===partId).map(u=>u.number),formal:rowPayload(master),formalVersion:Number(state?.version),
      editable:access.update && !!state && (!state.id || (readable && state.handling==="owner")),
      workId:readable ? work.id : null, rowVersion:readable ? Number(work.row_version) : null,
      fields:draft?.fields ?? rowPayload(master), removals:draft?.removals.length ?? 0, additions:draft?.additions?.length ?? 0});
  }
  return rows;
}

// Called inside drawing.update. Proofs stay out of the stored payload and command receipt.
export async function saveJointParts(tx:AsyncDatabaseClient,actor:VerifiedPrincipalRequest,drawingId:string,
  previous:unknown, edits:unknown, pairs:ReplacementPair[]) {
  const refs = new Map(jointRefs(previous).map(r=>[r.partId,r]));
  if (edits === undefined) return [...refs.values()];
  const changes = jointRefs(edits);
  const access = await jointAccess(tx,actor);
  if (!access.view || !access.update) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST","無權修改料號",403);
  const companyId = actor.profile.companyId;
  const members = await readDrawingReleaseParts(tx,companyId,drawingId,true);
  const repo = new PartChangeWorkAsyncRepository(tx);
  const lease = new WorkbenchEditLease(tx);
  for (const ref of changes.sort((a,b)=>a.partId.localeCompare(b.partId))) {
    const edit = (edits as Record<string,unknown>[]).find(e=>e.partId===ref.partId)!;
    const work = await repo.readWork(tx,companyId,ref.workId,true);
    if (!members.some(m=>m.id===ref.partId && ["Released","Active"].includes(m.record_status)) ||
      !work || work.part_id!==ref.partId || Number(work.row_version)!==ref.rowVersion)
      throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT","料號或製造關聯已改變，請重新核對",409);
    if (work.owner_user_id!==actor.profile.pdmUserId && !access.handoff)
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST","無權接手料號",403);
    const scope = {companyId,kind:"part" as const,workId:ref.workId};
    const proof = workbenchEditProof({headers:new Headers(edit.headers as HeadersInit)});
    await lease.assert(scope,actor,proof);
    await repo.readLifecycleBasis(tx,companyId,work,"inspect");
    if (edit.replace !== undefined && typeof edit.replace !== "boolean") throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST","請指定換號狀態",422);
    if (edit.replace === true && !pairs.some(p=>p.sourcePartNumberId===ref.partId)) {
      const created=await allocateReplacement(tx,actor,drawingId,ref.partId);
      pairs.push({...created,sourcePartNumberId:ref.partId});
    } else if (edit.replace === false) {
      const index=pairs.findIndex(p=>p.sourcePartNumberId===ref.partId);
      if(index>=0) pairs.splice(index,1);
    }
    if(edit.fields!==undefined) {
    const result = await repo.update(tx,{companyId,workId:ref.workId,expectedRowVersion:ref.rowVersion,
      lifecycleIntent:"edit",payload:validatePartChangePayload(edit.fields)});
    refs.set(ref.partId,{...ref,rowVersion:result.rowVersion});
    }
    await lease.release(scope,actor,proof!);
  }
  return [...refs.values()];
}

export type ReplacementPair = {sourcePartNumberId:string;partId:string;number:string;sourceFields:ReturnType<typeof rowPayload>};
