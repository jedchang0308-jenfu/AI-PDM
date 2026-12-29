import { jointSummary } from "./drawing-joint-summary";
import { jointAccess, rootDrawingCodes, type JointPartRef } from "./drawing-joint-parts";
import { planJointBom } from "./drawing-joint-bom";
import type { AssemblyReviewSnapshot } from "./drawing-assembly-review";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";
import { assertReviewAvailable } from "@/lib/repositories/pdm-work-review-async-repository";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { requireDrawingReleaseParts } from "@/lib/drawing-formal-release-scope";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { partAttachments, readCurrentReviewTarget, reviewDecisionBasisHash, reviewPackageHash, reviewPackageWorkspaceEvidenceHash, type FormalReleasePartInput } from "@/lib/pdm-review-package";
import type { FormalReleasePackage } from "@/lib/pdm-review-package-contract";
import { PDM_REVIEW_PACKAGE_MAX_TARGETS } from "@/lib/pdm-review-package-contract";
import { PartChangeWorkAsyncRepository, rowPayload } from "@/lib/repositories/part-change-work-async-repository";

/** Call inside the drawing owner's transaction. Relation mutations take the same root lock. */
export async function lockDrawingReleaseMembers(tx: AsyncDatabaseClient, companyId: string, drawingId: string) {
  if (tx.kind !== "postgres" || tx.transactionScope !== "postgres") {
    throw new CanonicalWorkbenchError("WORKBENCH_AUTHORITY_MISMATCH", "正式圖料發布需要同一筆 PostgreSQL 交易", 503);
  }
  const root = await tx.queryOne<{ id: string }>(`SELECT root.id FROM drawings drawing
    JOIN part_roots root ON root.id = drawing.part_root_id AND root.company_id = drawing.company_id
    WHERE drawing.id = :drawingId AND drawing.company_id = :companyId FOR UPDATE OF root, drawing`, { companyId, drawingId });
  if (!root) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "請重新確認圖料關聯範圍", 409);
  const members = await requireDrawingReleaseParts(tx, companyId, drawingId, true);
  if (members.length + 1 > PDM_REVIEW_PACKAGE_MAX_TARGETS) {
    throw new CanonicalWorkbenchError("REVIEW_PACKAGE_LIMIT_EXCEEDED", "圖面與製造料號超過審核包上限", 422);
  }
  return { rootId: root.id, members };
}

type PartPlan = FormalReleasePartInput | { partId: string; masterStatus: "Draft"; createFrom: number; payload: ReturnType<typeof rowPayload> };
export async function planFormalReleaseParts(tx: AsyncDatabaseClient, input: {
  companyId: string; drawingId: string; ownerUserId: string; canEditNonOwned: boolean; inspect: boolean; joint?:JointPartRef[]; replacements?:import("./drawing-joint-parts").ReplacementPair[]; assembly?: AssemblyReviewSnapshot | null; actor?: VerifiedPrincipalRequest;
}) {
  const { companyId, drawingId, ownerUserId } = input;
  const members = input.inspect ? await requireDrawingReleaseParts(tx, companyId, drawingId)
    : (await lockDrawingReleaseMembers(tx, companyId, drawingId)).members;
  const bom = input.assembly && input.actor ? await planJointBom(tx,input.actor,drawingId,input.assembly,members,input.inspect) : undefined;
  const summary:string[]=[];
  let codes:Map<string,string>|undefined;
  const sourceHashes:string[]=[];
  const replacementIds = input.replacements?.map(p=>p.partId) ?? [];
  for (const pair of input.replacements ?? []) {
    if (!members.some(m=>m.id===pair.sourcePartNumberId && ["Active","Released"].includes(m.record_status)) ||
        members.some(m=>m.id===pair.partId) || bom?.childIds.includes(pair.partId))
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT","換號來源或新號範圍已變更",409);
    const part=await tx.queryOne<{id:string; number:string; record_status:string}>(`SELECT p.id,p.part_number AS number,p.record_status
      FROM part_numbers p JOIN drawings d ON d.company_id=p.company_id AND d.part_root_id=p.part_root_id
      WHERE p.company_id=:companyId AND p.id=:partId AND p.part_number=:number AND p.record_status='Draft'
      AND d.id=:drawingId AND NOT EXISTS (SELECT 1 FROM drawing_part_links l WHERE l.part_number_id=p.id AND l.link_type='primary_manufacturing')
      ${input.inspect ? "" : "FOR UPDATE OF p"}`,{companyId,drawingId,partId:pair.partId,number:pair.number});
    if(!part) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT","替代料號已異動，請核對",409);
    const source=members.find(m=>m.id===pair.sourcePartNumberId)!;
    const original=await new PartChangeWorkAsyncRepository(tx).readPart(tx,companyId,source.id,!input.inspect);
    if(!original) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT","原料號已異動",409);
    const hash=reviewPackageHash(rowPayload(original));
    sourceHashes.push(hash);
    const changed=hash!==reviewPackageHash(pair.sourceFields);
    summary.push(source.number+" → "+pair.number+(changed ? "（來源正式值已變更，請核對）" : ""));
    members.push(part);
  }
  if (bom?.childIds.length) {
    const children = await tx.query<{id:string; number:string; record_status:string}>(
      `SELECT id,part_number AS number,record_status FROM part_numbers WHERE company_id=:companyId
      AND id=ANY(:ids::text[]) AND record_status='Draft' ORDER BY id${input.inspect ? "" : " FOR UPDATE"}`,
      {companyId,ids:bom.childIds});
    if (children.length !== bom.childIds.length) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT","用料狀態已變更",409);
    members.push(...children);
  }
  if (members.length + 1 > PDM_REVIEW_PACKAGE_MAX_TARGETS)
    throw new CanonicalWorkbenchError("REVIEW_PACKAGE_LIMIT_EXCEEDED", "圖面與製造料號超過審核包上限", 422);
  const lock = input.inspect ? "" : " FOR UPDATE";
  const repository = new PartChangeWorkAsyncRepository(tx);
  const parts: PartPlan[] = [];
  const selected = new Map(input.joint?.map(ref=>[ref.partId,ref]));
  const access = selected.size && input.actor ? await jointAccess(tx,input.actor) : null;
  if (selected.size && (!access?.view || !access.update))
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST","無權同送料號",403);
  for (const id of selected.keys()) if (!members.some(m=>m.id===id && ["Active","Released"].includes(m.record_status)))
    throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT","同送料號關聯已改變",409);
  for (const part of members) {
    const ref = selected.get(part.id);
    if (!ref && (part.record_status === "Active" || part.record_status === "Released")) {
      parts.push({ partId: part.id, masterStatus: part.record_status });
      continue;
    }
    if(part.record_status==="Draft") summary.push(part.number+"　首次發行");
    await assertReviewAvailable(tx, companyId, "part", part.id);
    const params = { companyId, partId: part.id };
    const existing = await tx.queryOne<{ id: string }>(
      "SELECT id FROM part_change_works WHERE company_id = :companyId AND part_id = :partId" + lock, params);
    const workId = existing?.id;
    if (ref && ref.workId!==workId) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT","同送工作已變更",409);
    if (!workId) {
      const formal = await tx.queryOne<{ row_version: number }>(`SELECT row_version FROM canonical_workbench_states
        WHERE company_id = :companyId AND entity_type = 'part' AND canonical_entity_id = :partId AND data_layer = 'part_formal'${lock}`, params);
      if (!formal) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", `料號 ${part.number} 缺少現行版本，請重新確認`, 409);
      const master = await repository.readPart(tx, companyId, part.id, !input.inspect);
      if (!master || master.record_status !== "Draft") throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號已變更，請重新核對", 409);
      parts.push({ partId: part.id, masterStatus: "Draft", createFrom: Number(formal.row_version), payload: rowPayload(master) });
      continue;
    }
    const work = await repository.readWork(tx, companyId, workId, !input.inspect);
    const state = await tx.queryOne<{ handling: string }>(`SELECT handling FROM canonical_workbench_states WHERE company_id = :companyId
      AND canonical_entity_id = :partId AND entity_type = 'part' AND data_layer = 'part_work' AND work_id = :workId${lock}`, { ...params, workId });
    if (!work || state?.handling !== "owner" || (ref && Number(work.row_version)!==ref.rowVersion)) {
      throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", `料號 ${part.number} 目前無法送審，請確認既有工作狀態。`, 409);
    }
    if (work.owner_user_id !== ownerUserId && !(ref ? access?.handoff : input.canEditNonOwned)) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", `無權將料號 ${part.number} 的工作送審`, 403);
    }
    if (await tx.queryOne(`SELECT 1 FROM workbench_edit_leases WHERE company_id=:companyId AND work_kind='part'
      AND work_id=:workId AND expires_at>clock_timestamp()`, { companyId, workId })) {
      throw new CanonicalWorkbenchError("WORKBENCH_EDIT_LOCK_REQUIRED", "同送料號正在編輯，請先儲存離開", 409);
    }
    // First release belongs to this drawing review. Returning it leaves the independent Part work's intent intact.
    const lifecycle = await repository.readLifecycleBasis(tx, companyId, { ...work, lifecycle_intent: ref ? "edit" : "first_release" }, input.inspect ? "inspect" : "submit");
    const payload = typeof work.proposed_payload === "string" ? JSON.parse(work.proposed_payload) : work.proposed_payload;
    const replacement = input.replacements?.find(pair=>pair.partId===part.id);
    if (payload.relationChange) codes ??= await rootDrawingCodes(tx,companyId,drawingId);
    if (replacement) summary.push(...jointSummary(part.number,replacement.sourceFields,payload,[],codes));
    if(ref) {
      const original=await repository.readPart(tx,companyId,part.id,!input.inspect);
      if(!original) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT","同送料號已異動",409);
      summary.push(...jointSummary(part.number,rowPayload(original),payload,[],codes));
    }
    parts.push({ partId: part.id, masterStatus: part.record_status as "Active"|"Released"|"Draft", workId, workRowVersion: Number(work.row_version), lifecycle, payload });
  }
  return { members, parts, bom, replacementIds,summary,sourceHashes };
}

export async function prepareFormalReleaseParts(tx: AsyncDatabaseClient, companyId: string, ownerUserId: string, plan: PartPlan[]) {
  const repository = new PartChangeWorkAsyncRepository(tx);
  const parts: FormalReleasePartInput[] = [];
  for (const part of plan) {
    if (!("createFrom" in part)) {
      // The drawing matrix contains only effective attachments. Approval reads
      // the submitted work as well, including staged uploads and restorations.
      if ("workId" in part && (part.payload.attachmentAdditions || part.payload.attachmentRestorations)) {
        const attachments = await partAttachments(tx, { companyId, partId: part.partId, restorationWorkId: part.workId });
        parts.push({ ...part, attachments });
      } else {
        parts.push(part);
      }
      continue;
    }
    const created = await repository.create(tx, { companyId, ownerUserId, partId: part.partId, expectedFormalRowVersion: part.createFrom });
    const work = await repository.readWork(tx, companyId, created.workId, true);
    if (!work || reviewDecisionBasisHash({ payload: created.payload }) !== reviewDecisionBasisHash({ payload: part.payload }))
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "同送料號已變更，請重新核對", 409);
    const lifecycle = await repository.readLifecycleBasis(tx, companyId, { ...work, lifecycle_intent: "first_release" });
    parts.push({ partId: part.partId, masterStatus: "Draft", workId: work.id, workRowVersion: Number(work.row_version), lifecycle, payload: created.payload });
  }
  return parts;
}

type ReviewIdentity = { id: string; companyId: string; reviewCycleId: string };

/** The immutable request names the owner of these Part work locks, including during a return after relation drift. */
export async function setFormalReleaseHandling(tx: AsyncDatabaseClient, review: ReviewIdentity, envelope: FormalReleasePackage, returning: boolean) {
  for (const member of envelope.manufacturing.members) {
    if (!member.firstRelease) continue;
    const changed = await tx.queryOne<{ id: string }>(`UPDATE canonical_workbench_states state
      SET handling = :next, row_version = state.row_version + 1, updated_at = CURRENT_TIMESTAMP
      WHERE state.company_id = :companyId AND state.canonical_entity_id = :partId AND state.work_id = :workId
        AND state.entity_type = 'part' AND state.data_layer = 'part_work' AND state.handling = :previous
        AND EXISTS (SELECT 1 FROM pdm_work_review_requests request WHERE request.company_id = state.company_id
          AND request.id = :id AND request.review_cycle_id = :reviewCycleId AND request.snapshot_hash = :hash
          AND request.request_status = 'pending')
        AND NOT EXISTS (SELECT 1 FROM pdm_work_review_requests other WHERE other.company_id = state.company_id
          AND other.id <> :id AND (other.work_id = state.work_id OR
            (other.snapshot_payload->'manufacturing'->'members') @> CAST(:member AS jsonb)))
      RETURNING state.id`, { ...review, hash: envelope.packageHash, partId: member.partId, workId: member.firstRelease.workId,
      member: JSON.stringify([{ firstRelease: { workId: member.firstRelease.workId } }]),
      previous: returning ? "review_owner" : "owner", next: returning ? "owner" : "review_owner" });
    if (!changed) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "料號審核工作已變更，請重新確認", 409);
  }
}

export async function validateFormalReleaseWorks(tx: AsyncDatabaseClient, companyId: string, drawingId: string, envelope: FormalReleasePackage) {
  const drift = () => new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "圖料關聯或料號內容已變更，請退回修改後重新送審。", 409);
  const { members, rootId } = await lockDrawingReleaseMembers(tx, companyId, drawingId);
  const statuses = new Map(members.map(member => [member.id, member.record_status]));
  const replacements=(envelope.decisionBasis.payload.replacementPairs ?? []) as unknown as import("./drawing-joint-parts").ReplacementPair[];
  const childIds = [...(envelope.manufacturing.bom?.childIds ?? []),...replacements.map(p=>p.partId)];
  if (childIds?.length) {
    const rows = await tx.query<{id:string;record_status:string}>("SELECT id,record_status FROM part_numbers WHERE company_id=:companyId AND id=ANY(:childIds::text[]) ORDER BY id FOR UPDATE",{companyId,childIds});
    for (const row of rows) statuses.set(row.id,row.record_status);
  }
  if (rootId !== envelope.root.id || statuses.size !== envelope.manufacturing.members.length) throw drift();
  const repository = new PartChangeWorkAsyncRepository(tx);
  const works = [];
  for (const member of envelope.manufacturing.members) {
    if (statuses.get(member.partId) !== member.masterStatus) throw drift();
    const first = member.firstRelease;
    const workspace = await readCurrentReviewTarget(tx, { companyId, entityId: member.partId,
      entityType: "part", workId: first?.workId });
    if (!workspace || reviewPackageWorkspaceEvidenceHash(workspace) !== member.workspaceHash) throw drift();
    if (!first) continue;
    const current = await repository.readWork(tx, companyId, first.workId, true);
    const state = await tx.queryOne<{ handling: string }>(`SELECT handling FROM canonical_workbench_states
      WHERE company_id = :companyId AND canonical_entity_id = :partId AND work_id = :workId
        AND entity_type = 'part' AND data_layer = 'part_work' FOR UPDATE`, { companyId, partId: member.partId, workId: first.workId });
    if (!current || current.part_id !== member.partId || Number(current.row_version) !== first.workRowVersion || state?.handling !== "review_owner") throw drift();
    const work = { ...current, lifecycle_intent: member.masterStatus==="Draft" ? "first_release" as const : "edit" as const };
    const lifecycle = await repository.readLifecycleBasis(tx, companyId, work);
    if (reviewDecisionBasisHash({ payload: workspace.payload, lifecycle, workRowVersion: first.workRowVersion }) !== first.decisionHash) throw drift();
    works.push({ work, lifecycle, expectedWorkRowVersion: first.workRowVersion });
  }
  return works;
}

export async function publishFormalReleaseWorks(tx: AsyncDatabaseClient, review: ReviewIdentity, envelope: FormalReleasePackage,
  works: Awaited<ReturnType<typeof validateFormalReleaseWorks>>, actor: { reviewerPrincipalId: string; reviewerProfileId: string }) {
  const repository = new PartChangeWorkAsyncRepository(tx);
  for (const work of works) {
    await repository.formalize(tx, { ...work, companyId: review.companyId, reviewCycleId: review.reviewCycleId,
      approval: { requestId: review.id, packageHash: envelope.packageHash, ...actor } });
  }
  const replacements=(envelope.decisionBasis.payload.replacementPairs ?? []) as unknown as import("./drawing-joint-parts").ReplacementPair[];
  for(const pair of replacements) {
    const link=await tx.queryOne(`INSERT INTO drawing_part_links (id,drawing_number_id,part_number_id,link_type,created_by)
      SELECT :id,d.formal_drawing_number_id,p.id,'primary_manufacturing',:actor FROM drawings d
      JOIN part_numbers p ON p.company_id=d.company_id AND p.part_root_id=d.part_root_id
      WHERE d.id=:drawingId AND d.company_id=:companyId AND p.id=:partId AND p.part_number=:number
      AND NOT EXISTS (SELECT 1 FROM drawing_part_links l WHERE l.part_number_id=p.id AND l.link_type='primary_manufacturing')
      RETURNING id`,{id:crypto.randomUUID(),actor:actor.reviewerProfileId,drawingId:envelope.primaryTargetKey.slice(8),
        companyId:review.companyId,partId:pair.partId,number:pair.number});
    if(!link) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT","替代料號關聯已改變",409);
  }
  const manufacturing = envelope.manufacturing.members.filter(m => !envelope.manufacturing.bom?.childIds.includes(m.partId));
  const before = manufacturing.map(member => ({ partId: member.partId, status: member.masterStatus,
    workId: member.firstRelease?.workId ?? null, workspaceHash: member.workspaceHash }));
  const drawing = envelope.targets.find(target => target.targetKey === envelope.primaryTargetKey)!.workspace;
  const basis = { schemaVersion: "pdm-formal-drawing-part-usage-v1", companyId: review.companyId, requestId: review.id,
    reviewCycleId: review.reviewCycleId, ...actor, drawingId: envelope.primaryTargetKey.slice("drawing:".length),
    revisionId: envelope.decisionBasis.revisionId, drawingNumber: drawing.identity.code, revision: drawing.identity.revision,
    usage: "manufacturing_basis", scopeHash: envelope.manufacturing.scopeHash, packageHash: envelope.packageHash,
    parts: manufacturing.map(member => ({ partId: member.partId, workspaceHash: member.workspaceHash,
      status: member.masterStatus==="Draft" ? "Released" : member.masterStatus, firstReleaseHash: member.masterStatus==="Draft" ? member.firstRelease?.decisionHash ?? null : null })) };
  await tx.execute(`INSERT INTO relation_approved_change_snapshots
    (id, company_id, root_id, before_tree, after_tree, content_hash, formalized_at)
    VALUES (:id, :companyId, :rootId, :before, :basis, :hash, CURRENT_TIMESTAMP)`,
    { id: review.reviewCycleId, companyId: review.companyId, rootId: envelope.root.id, before: JSON.stringify(before),
      basis: JSON.stringify(basis), hash: reviewPackageHash({ before, basis }) });
}
