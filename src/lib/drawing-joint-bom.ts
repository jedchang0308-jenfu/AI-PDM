import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";
import type { AssemblyReviewSnapshot } from "./drawing-assembly-review";
import type { JointBom } from "./pdm-review-package-contract";
import { CanonicalWorkbenchError } from "./pdm-canonical-workbench-contract";
import { IndependentBomService, bomHash, BomValidationError } from "./independent-bom/service";
import { IndependentBomReviewService } from "./independent-bom/review";
import { bomSubmissionIssues, effectiveBomLines } from "./independent-bom/contract";
import { readCurrentReviewTarget } from "./pdm-review-package";

function conflict(message: string): never {
  throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", message, 409);
}

export async function planJointBom(tx: AsyncDatabaseClient, actor: VerifiedPrincipalRequest, drawingId: string,
  assembly: AssemblyReviewSnapshot, members: { id: string }[], inspect: boolean) {
  const service = new IndependentBomService(tx, actor), companyId = service.companyId;
  const rows = await tx.query<{id:string; bom_id:string; mother_part_id:string}>(`
    SELECT w.id,w.bom_id,b.mother_part_id FROM ai_pdm_core.pdm_bom_works w
    JOIN ai_pdm_core.pdm_boms b ON b.company_id=w.company_id AND b.id=w.bom_id
    WHERE w.company_id=:companyId AND w.work_kind='draft' AND w.status IN ('editing','reviewing')
      AND w.payload->'source'->>'drawingId'=:drawingId AND b.mother_part_id=ANY(:ids::text[])
    ORDER BY w.id`, {companyId, drawingId, ids:members.map(m => m.id)});
  if (!rows.length) return;
  if (rows.length > 1) conflict("有多份用料草稿，請先確認本圖要發行的母件與組態");
  await service.require("numbering.workspace.view");
  await service.require("numbering.candidate.review.submit","edit");
  const {id:workId,bom_id:bomId,mother_part_id:motherId} = rows[0];
  await service.master(bomId,!inspect);
  const work = await service.work(bomId,workId,!inspect);
  const source = work.payload.source;
  if (work.status !== "editing" || work.payload.mother.partId !== motherId || source?.drawingId !== drawingId ||
    source.archiveSha256 !== assembly.archiveSha256 || source.mainEntryKey !== assembly.mainEntryKey ||
    !assembly.deliveryConfigurations.includes(source.configuration)) conflict("用料草稿已送審或與本版組立不符，請先核對用料 BOM");
  if (await tx.queryOne("SELECT 1 FROM workbench_edit_leases WHERE company_id=:companyId AND work_kind='bom' AND work_id=:workId AND expires_at>clock_timestamp()", {companyId,workId}))
    conflict("請先儲存並離開用料 BOM");
  await new IndependentBomReviewService(service).reviewAvailable(bomId);
  const current = await service.hydrate(work.payload,!inspect);
  const live = effectiveBomLines(current.lines);
  const children = [...new Set(live.filter(l => l.partStatus === "Draft" && !members.some(m => m.id === l.partId)).map(l => l.partId!))].sort();
  const included = new Set([...members.map(m => m.id), ...children]);
  const issues = bomSubmissionIssues(current,"formal",included);
  if (issues.length) throw new BomValidationError(issues);
  const bom: JointBom = {bomId,workId,motherId,number:current.mother.number,version:Number(work.row_version),
    hash:bomHash(work.payload),configuration:source.configuration,childIds:children,
    lines:live.map(l=>({partId:l.partId!,number:l.number!,quantity:l.quantity!,unit:l.unit}))};
  return bom;
}

export async function jointTargets(tx: AsyncDatabaseClient, companyId: string, bom: JointBom | undefined, parts: {partId:string;workId?:string}[], replacements:string[] = []) {
  const result = [];
  for (const entityId of [...(bom?.childIds ?? []),...replacements]) {
    const workId = parts.find(p=>p.partId === entityId)?.workId;
    if (!workId) conflict("找不到子件發行工作");
    const target = await readCurrentReviewTarget(tx,{companyId,entityType:"part",entityId,workId});
    if (!target) conflict("子件工作已異動");
    result.push(target);
  }
  return result;
}

// The BOM attempt shares the drawing request id and cannot be decided separately.
export async function jointTransition(tx: AsyncDatabaseClient, actor: VerifiedPrincipalRequest, reviewId: string,
  scope: JointBom, action: "submit" | "return" | "approve") {
  const service = new IndependentBomService(tx,actor), reviews = new IndependentBomReviewService(service);
  const {bomId,workId} = scope, companyId = service.companyId;
  await service.master(bomId,true);
  const work = await service.work(bomId,workId,true);
  if (bomHash(work.payload) !== scope.hash || Number(work.row_version) !== scope.version + Number(action !== "submit"))
    conflict("同案用料內容已變更，請重新核對");
  if (action === "submit") {
    await reviews.reviewAvailable(bomId);
    await tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_reviews
      (id,company_id,bom_id,purpose,status,source_work_id,source_major,source_minor,current_attempt,submitted_by,updated_by)
      VALUES(:reviewId,:companyId,:bomId,'formal','reviewing',:workId,:major,:minor,1,:actorId,:actorId)`,
      {reviewId,companyId,bomId,workId,major:Number(work.major),minor:Number(work.minor),actorId:service.userId});
    await reviews.insertAttempt(reviewId,1,work.payload,work.opening_revision_id);
    await service.setWork(work,{status:"reviewing"});
    await service.event(bomId,"submitted",{reviewId,workId},{attempt:1,purpose:"formal",drawingRequestId:reviewId});
    return;
  }
  await service.require("approval.request.decide","review");
  const review = await reviews.row(bomId,reviewId,true);
  const attempt = await reviews.attempt(review);
  if (review.status !== "reviewing" || work.status !== "reviewing" || review.source_work_id !== workId ||
    review.purpose !== "formal" || attempt.content_hash !== scope.hash) conflict("同案用料審核快照已變更");
  if (action === "return") {
    await service.setWork(work,{status:"editing"});
    await reviews.updateStatus(review,"withdrawn");
    await service.event(bomId,"withdrawn",{reviewId,workId},{attempt:1,reason:"圖面同案退回"});
    return;
  }
  await service.require("numbering.publish","publish");
  await reviews.publishApproved(review,attempt,work,"圖面同案發行");
}
