import { randomUUID } from "node:crypto";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import { bomSubmissionIssues, bomVersionLabel, effectiveBomLines, type BomPayload, type BomPurpose, type BomView, type BomReviewDetails } from "@/lib/independent-bom/contract";
import { compareBomCad } from "@/lib/independent-bom/cad";
import { IndependentBomCadService } from "@/lib/independent-bom/cad-source";
import { IndependentBomService, BomValidationError, bomHash, type BomCommandContext } from "@/lib/independent-bom/service";

export type BomReviewRow = { id: string; company_id: string; bom_id: string; purpose: BomPurpose;
  status: "reviewing" | "returned" | "withdrawn" | "released"; source_work_id: string | null; source_revision_id: string | null;
  correction_work_id: string | null; source_major: number; source_minor: number; current_attempt: number; row_version: number };
type Attempt = { payload: BomPayload; content_hash: string; comparison_revision_id: string | null; submitted_by: string; created_at: string };
export type BomReviewCommandContext = BomCommandContext & { expectedAttempt: number };
function fail(message: string, status: 400 | 404 | 409 | 422 = 422): never {
  throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", message, status);
}
const payloadOf = (value: BomPayload | string) => typeof value === "string" ? JSON.parse(value) as BomPayload : value;

/** BOM owns its reviews and release transaction. Drawing review code never
 * invokes this service or inherits its validation gates. */
export class IndependentBomReviewService {
  constructor(readonly bom: IndependentBomService) {}
  async row(bomId: string, reviewId: string, lock = false): Promise<BomReviewRow> {
    const row = await this.bom.tx.queryOne<BomReviewRow>(`SELECT * FROM ai_pdm_core.pdm_bom_reviews
      WHERE company_id=:companyId AND bom_id=:bomId AND id=:reviewId${lock ? " FOR UPDATE" : ""}`,
    { companyId: this.bom.companyId, bomId, reviewId });
    if (!row) fail("找不到這件 BOM 審核案", 404); return row;
  }
  async attempt(row: BomReviewRow, attempt = Number(row.current_attempt)): Promise<Attempt> {
    if (!Number.isSafeInteger(attempt) || attempt < 1 || attempt > Number(row.current_attempt)) fail("送審次序無效", 400);
    const value = await this.bom.tx.queryOne<Attempt>(`SELECT payload,content_hash,comparison_revision_id,submitted_by,created_at
      FROM ai_pdm_core.pdm_bom_review_attempts WHERE company_id=:companyId AND review_id=:reviewId AND attempt=:attempt`,
    { companyId: this.bom.companyId, reviewId: row.id, attempt });
    if (!value) fail("找不到這次 BOM 送審內容", 404);
    const payload = payloadOf(value.payload);
    if (bomHash(payload) !== value.content_hash) fail("送審快照校驗失敗，請聯絡管理員", 409);
    return { ...value, payload };
  }
  async pending(bomId: string, reviewId: string, context: BomReviewCommandContext) {
    await this.bom.master(bomId, true);
    const review = await this.row(bomId, reviewId, true);
    if (await this.bom.tx.queryOne("SELECT 1 FROM pdm_work_review_requests WHERE company_id=:companyId AND id=:reviewId AND request_status='pending'", { companyId: this.bom.companyId, reviewId }))
      fail("請從同案圖面審核處理整案", 409);
    if (review.status !== "reviewing") fail("這件審核案已處理，請重新開啟目前狀態", 409);
    if (Number(review.row_version) !== context.expectedRowVersion) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "審核案已更新，請重新核對", 409);
    if (!Number.isSafeInteger(context.expectedAttempt) || context.expectedAttempt !== Number(review.current_attempt)) fail("這份送審內容已被重送版本取代，請開啟最新一次送審", 409);
    return review;
  }
  async snapshot(payload: BomPayload, purpose: BomPurpose): Promise<BomPayload> {
    const current = await this.bom.hydrate(payload, true), issues = bomSubmissionIssues(current, purpose);
    let cadAtSubmission: BomPayload["cadAtSubmission"] = null;
    if (payload.source) {
      try {
        cadAtSubmission = await new IndependentBomCadService(this.bom).latest(payload.source);
      } catch (error) {
        if (!(error instanceof CanonicalWorkbenchError) || ![403, 404, 409, 422].includes(error.status)) throw error;
        // Optional CAD comparison is unavailable. Keep the saved BOM unchanged.
      }
    }
    if (issues.length) throw new BomValidationError(issues);
    // Current status is validated, while the submitted names/quantities remain
    // exactly those selected in the work or issued research source.
    return { ...payload, mother: { ...payload.mother, status: current.mother.status },
      lines: payload.lines.map((line, index) => ({ ...line, partStatus: current.lines[index].partStatus })), cadAtSubmission };
  }
  async insertAttempt(reviewId: string, attempt: number, payload: BomPayload, comparisonRevisionId: string | null) {
    await this.bom.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_review_attempts
      (company_id,review_id,attempt,payload,content_hash,comparison_revision_id,submitted_by)
      VALUES(:companyId,:reviewId,:attempt,:payload,:hash,:comparisonRevisionId,:actorId)`,
    { companyId: this.bom.companyId, reviewId, attempt, payload: JSON.stringify(payload), hash: bomHash(payload), comparisonRevisionId, actorId: this.bom.userId });
  }
  async reviewAvailable(bomId: string, exceptReviewId?: string) {
    const other = await this.bom.tx.queryOne<{ id: string; source_major: number; source_minor: number }>(`SELECT id,source_major,source_minor
      FROM ai_pdm_core.pdm_bom_reviews WHERE company_id=:companyId AND bom_id=:bomId AND status IN ('reviewing','returned') AND (:exceptId::text IS NULL OR id<>:exceptId)`,
    { companyId: this.bom.companyId, bomId, exceptId: exceptReviewId ?? null });
    if (other) fail(`${bomVersionLabel(Number(other.source_major), Number(other.source_minor))} 的審核案尚未結束，請先查看該案`, 409);
  }
  async submitWork(bomId: string, workId: string, purpose: BomPurpose, context: BomCommandContext) {
    await this.bom.require("numbering.candidate.review.submit", "edit");
    if (!["research", "formal"].includes(purpose)) fail("請選擇研發或正式發行", 400);
    return this.bom.command("review.submit-work", { bomId, workId, purpose, version: context.expectedRowVersion }, context, async () => {
      const work = await this.bom.editable(bomId, workId, context);
      const returned = await this.bom.tx.queryOne<BomReviewRow>(`SELECT * FROM ai_pdm_core.pdm_bom_reviews
        WHERE company_id=:companyId AND bom_id=:bomId AND status='returned' AND (source_work_id=:workId OR correction_work_id=:workId) FOR UPDATE`,
      { companyId: this.bom.companyId, bomId, workId });
      if (returned && returned.purpose !== purpose) fail("請沿退回案件的原發行目的更正重送，或先取消該案", 409);
      if (work.work_kind === "correction" && !returned) fail("找不到這份更正工作的退回審核案", 409);
      await this.reviewAvailable(bomId, returned?.id);
      const payload = await this.snapshot(await this.bom.hydrate(work.payload, true), purpose);
      const reviewId = returned?.id ?? randomUUID(), attempt = returned ? Number(returned.current_attempt) + 1 : 1;
      if (returned) await this.bom.tx.execute(`UPDATE ai_pdm_core.pdm_bom_reviews SET status='reviewing',current_attempt=:attempt,
        row_version=row_version+1,updated_by=:actorId,updated_at=CURRENT_TIMESTAMP WHERE company_id=:companyId AND id=:reviewId`,
      { companyId: this.bom.companyId, reviewId, attempt, actorId: this.bom.userId });
      else await this.bom.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_reviews
        (id,company_id,bom_id,purpose,status,source_work_id,source_major,source_minor,current_attempt,submitted_by,updated_by)
        VALUES(:reviewId,:companyId,:bomId,:purpose,'reviewing',:workId,:major,:minor,1,:actorId,:actorId)`,
      { reviewId, companyId: this.bom.companyId, bomId, purpose, workId, major: Number(work.major), minor: Number(work.minor), actorId: this.bom.userId });
      await this.insertAttempt(reviewId, attempt, payload, work.opening_revision_id);
      const rowVersion = await this.bom.setWork(work, { payload, status: "reviewing" });
      await this.bom.event(bomId, "submitted", { workId, reviewId }, { attempt, purpose, sourceLabel: bomVersionLabel(Number(work.major), Number(work.minor)) });
      await new WorkbenchEditLease(this.bom.tx).release({ companyId: this.bom.companyId, kind: "bom", workId }, this.bom.actor, context.proof!);
      return { bomId, reviewId, attempt, workId, rowVersion };
    });
  }
  async submitRevision(bomId: string, revisionId: string, context: BomCommandContext) {
    await this.bom.require("numbering.candidate.review.submit", "edit");
    return this.bom.command("review.submit-revision", { bomId, revisionId }, context, async () => {
      await this.bom.master(bomId, true); const revision = await this.bom.revision(bomId, revisionId);
      if (revision.kind !== "research") fail("請從已發行研發版送正式審核");
      const existing = await this.bom.tx.queryOne<{ id: string }>(`SELECT id FROM ai_pdm_core.pdm_bom_reviews
        WHERE company_id=:companyId AND bom_id=:bomId AND source_revision_id=:revisionId AND status IN ('reviewing','returned')`,
      { companyId: this.bom.companyId, bomId, revisionId });
      if (existing) return { bomId, reviewId: existing.id, existing: true };
      await this.reviewAvailable(bomId);
      const payload = await this.snapshot(revision.payload, "formal"), reviewId = randomUUID();
      await this.bom.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_reviews
        (id,company_id,bom_id,purpose,status,source_revision_id,source_major,source_minor,current_attempt,submitted_by,updated_by)
        VALUES(:reviewId,:companyId,:bomId,'formal','reviewing',:revisionId,:major,:minor,1,:actorId,:actorId)`,
      { reviewId, companyId: this.bom.companyId, bomId, revisionId, major: Number(revision.major), minor: Number(revision.minor), actorId: this.bom.userId });
      await this.insertAttempt(reviewId, 1, payload, revision.opening_revision_id);
      await this.bom.event(bomId, "submitted", { revisionId, reviewId }, { attempt: 1, purpose: "formal", sourceLabel: bomVersionLabel(Number(revision.major), Number(revision.minor)) });
      return { bomId, reviewId, attempt: 1 };
    });
  }
  async associatedWork(review: BomReviewRow) {
    const id = review.correction_work_id ?? review.source_work_id;
    if (!id) return null;
    const work = await this.bom.work(review.bom_id, id, true);
    if (work.status !== "reviewing") fail("送審工作狀態已變更，請重新核對", 409);
    return work;
  }
  async updateStatus(review: BomReviewRow, status: BomReviewRow["status"], correctionWorkId = review.correction_work_id) {
    await this.bom.tx.execute(`UPDATE ai_pdm_core.pdm_bom_reviews SET status=:status,correction_work_id=:correctionWorkId,
      row_version=row_version+1,updated_by=:actorId,updated_at=CURRENT_TIMESTAMP WHERE company_id=:companyId AND id=:reviewId`,
    { companyId: this.bom.companyId, reviewId: review.id, status, correctionWorkId, actorId: this.bom.userId });
  }
  async decide(bomId: string, reviewId: string, operation: "approve" | "return", reason: string, context: BomReviewCommandContext) {
    await this.bom.require("approval.request.decide", "review");
    if (operation === "approve") await this.bom.require("numbering.publish", "publish");
    if (!["approve", "return"].includes(operation) || reason.length > 4000 || operation === "return" && !reason.trim()) fail("退回時請填寫整份 BOM 的更正意見");
    return this.bom.command(`review.${operation}`, { bomId, reviewId, version: context.expectedRowVersion, attempt: context.expectedAttempt, reason: reason.trim() }, context, async () => {
      const review = await this.pending(bomId, reviewId, context), attempt = await this.attempt(review), work = await this.associatedWork(review);
      if (operation === "return") {
        let workId = work?.id ?? null;
        if (work) await this.bom.setWork(work, { status: "editing" });
        else {
          workId = randomUUID();
          await this.bom.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_works
            (id,company_id,bom_id,work_kind,major,minor,payload,opening_revision_id,correction_source_revision_id,created_by,updated_by)
            VALUES(:workId,:companyId,:bomId,'correction',:major,:minor,:payload,:revisionId,:revisionId,:actorId,:actorId)`,
          { workId, companyId: this.bom.companyId, bomId, major: Number(review.source_major), minor: Number(review.source_minor), payload: JSON.stringify(attempt.payload),
            revisionId: review.source_revision_id, actorId: this.bom.userId });
        }
        await this.updateStatus(review, "returned", review.source_revision_id ? workId : null);
        await this.bom.event(bomId, "returned", { reviewId, workId: workId! }, { attempt: Number(review.current_attempt), reason: reason.trim() });
        return { bomId, reviewId, workId, status: "returned", rowVersion: Number(review.row_version) + 1 };
      }
      return this.publishApproved(review, attempt, work, reason);
    });
  }

  async publishApproved(review: BomReviewRow, attempt: Attempt, work: Awaited<ReturnType<IndependentBomReviewService["associatedWork"]>>, reason: string) {
      const { id: reviewId, bom_id: bomId } = review;
      const issues = bomSubmissionIssues(await this.bom.hydrate(attempt.payload, true), review.purpose);
      if (issues.length) throw new BomValidationError(issues);
      // A parent's release pins each child BOM's effective formal definition,
      // including absence. A child's missing/in-progress BOM never gates it.
      const partIds = [...new Set(effectiveBomLines(attempt.payload.lines).flatMap(line => line.partId ? [line.partId] : []))];
      const childRows = partIds.length ? await this.bom.tx.query<{ mother_part_id: string; id: string }>(`SELECT mother_part_id,id FROM ai_pdm_core.pdm_boms
        WHERE company_id=:companyId AND mother_part_id=ANY(:partIds::text[]) ORDER BY id FOR SHARE`, { companyId: this.bom.companyId, partIds }) : [];
      const childIds = childRows.map(row => row.id);
      const effective = childIds.length ? await this.bom.tx.query<{ bom_id: string; id: string; major: number; minor: number }>(`SELECT effective.bom_id,revision.id,revision.major,revision.minor
        FROM ai_pdm_core.pdm_bom_effective effective JOIN ai_pdm_core.pdm_bom_revisions revision ON revision.company_id=effective.company_id AND revision.id=effective.revision_id
        WHERE effective.company_id=:companyId AND effective.bom_id=ANY(:childIds::text[])`, { companyId: this.bom.companyId, childIds }) : [];
      const childBomVersions: NonNullable<BomPayload["childBomVersions"]> = {};
      for (const partId of partIds) {
        const child = childRows.find(row => row.mother_part_id === partId), revision = effective.find(row => row.bom_id === child?.id);
        childBomVersions[partId] = child && revision ? { bomId: child.id, revisionId: revision.id, label: bomVersionLabel(Number(revision.major), Number(revision.minor)) } : null;
      }
      const payload = { ...attempt.payload, childBomVersions }, revisionId = randomUUID();
      const latest = review.purpose === "formal" ? await this.bom.tx.queryOne<{ major: number }>(`SELECT COALESCE(MAX(major),0)+1 AS major
        FROM ai_pdm_core.pdm_bom_revisions WHERE company_id=:companyId AND bom_id=:bomId AND kind='formal'`, { companyId: this.bom.companyId, bomId }) : null;
      const major = latest ? Number(latest.major) : Number(review.source_major), minor = review.purpose === "formal" ? 0 : Number(review.source_minor);
      const openingRevisionId = work?.opening_revision_id ?? review.source_revision_id;
      await this.bom.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_revisions
        (id,company_id,bom_id,kind,major,minor,payload,content_hash,opening_revision_id,review_id,review_attempt,created_by)
        VALUES(:revisionId,:companyId,:bomId,:kind,:major,:minor,:payload,:hash,:openingRevisionId,:reviewId,:attempt,:actorId)`,
      { revisionId, companyId: this.bom.companyId, bomId, kind: review.purpose, major, minor, payload: JSON.stringify(payload), hash: bomHash(payload),
        openingRevisionId, reviewId, attempt: Number(review.current_attempt), actorId: this.bom.userId });
      if (review.purpose === "formal") await this.bom.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_effective(company_id,bom_id,revision_id)
        VALUES(:companyId,:bomId,:revisionId) ON CONFLICT(company_id,bom_id) DO UPDATE SET revision_id=EXCLUDED.revision_id`, { companyId: this.bom.companyId, bomId, revisionId });
      if (work) await this.bom.setWork(work, { status: "released" });
      await this.updateStatus(review, "released");
      await this.bom.event(bomId, "released", { reviewId, revisionId, ...(work ? { workId: work.id } : {}) }, { attempt: Number(review.current_attempt), purpose: review.purpose, label: bomVersionLabel(major, minor), reason: reason.trim() });
      return { bomId, reviewId, revisionId, label: bomVersionLabel(major, minor), status: "released" };
  }
  async withdraw(bomId: string, reviewId: string, reason: string, context: BomReviewCommandContext) {
    await this.bom.require("numbering.candidate.review.submit");
    if (reason.length > 4000) fail("撤回原因過長");
    return this.bom.command("review.withdraw", { bomId, reviewId, reason: reason.trim(), version: context.expectedRowVersion, attempt: context.expectedAttempt }, context, async () => {
      const review = await this.pending(bomId, reviewId, context), work = await this.associatedWork(review);
      if (work) await this.bom.setWork(work, { status: review.source_revision_id ? "cancelled" : "editing" });
      await this.updateStatus(review, "withdrawn");
      await this.bom.event(bomId, "withdrawn", { reviewId, ...(work ? { workId: work.id } : {}) }, { attempt: Number(review.current_attempt), reason: reason.trim() });
      return { bomId, reviewId, workId: review.source_work_id, revisionId: review.source_revision_id, status: "withdrawn" };
    });
  }
  async read(bomId: string, reviewId: string, attemptNumber?: number, compareFormal = false) {
    await this.bom.require("numbering.workspace.view"); await this.bom.master(bomId);
    const review = await this.row(bomId, reviewId), number = attemptNumber ?? Number(review.current_attempt), attempt = await this.attempt(review, number);
    const formal = number === 1 && review.purpose === "formal" ? await this.bom.tx.queryOne<{id:string;major:number;minor:number}>(
      `SELECT revision.id,revision.major,revision.minor FROM ai_pdm_core.pdm_bom_effective effective
       JOIN ai_pdm_core.pdm_bom_revisions revision ON revision.id=effective.revision_id AND revision.company_id=effective.company_id
       WHERE effective.company_id=:companyId AND effective.bom_id=:bomId`, {companyId:this.bom.companyId,bomId}) : null;
    const alternate = formal && formal.id !== attempt.comparison_revision_id ? formal : null;
    const baselineId = alternate && compareFormal ? alternate.id : attempt.comparison_revision_id;
    const comparison = number > 1 ? (await this.attempt(review, number - 1)).payload : baselineId ? (await this.bom.revision(bomId, baselineId)).payload : null;
    const opinions = await this.bom.tx.query<{ event_type: string; detail: unknown; created_at: string; actor_name: string }>(`SELECT event.event_type,event.detail,event.created_at,actor.display_name AS actor_name
      FROM ai_pdm_core.pdm_bom_events event JOIN ai_pdm_core.users actor ON actor.id=event.actor_id
      WHERE event.company_id=:companyId AND event.review_id=:reviewId ORDER BY event.created_at,event.id`, { companyId: this.bom.companyId, reviewId });
    const attempts = await this.bom.tx.query<{ attempt: number; created_at: string; actor_name: string }>(`SELECT attempt.attempt,attempt.created_at,actor.display_name AS actor_name
      FROM ai_pdm_core.pdm_bom_review_attempts attempt JOIN ai_pdm_core.users actor ON actor.id=attempt.submitted_by
      WHERE attempt.company_id=:companyId AND attempt.review_id=:reviewId ORDER BY attempt.attempt`, { companyId: this.bom.companyId, reviewId });
    const view: BomView = { bomId, selector: { kind: "review", id: reviewId }, label: bomVersionLabel(Number(review.source_major), Number(review.source_minor)),
      status: review.status, rowVersion: Number(review.row_version), payload: attempt.payload, readonly: true, openingRevisionId: attempt.comparison_revision_id,
      reviewId, reviewAttempt: number, purpose: review.purpose, rights: await this.bom.rights() };
    const currentParts = [...(await this.bom.parts([attempt.payload.mother.partId, ...attempt.payload.lines.flatMap(line => line.partId ? [line.partId] : [])])).values()];
    let cadAfterSubmission: BomReviewDetails["cadAfterSubmission"] = { available: !attempt.payload.source, changes: [] };
    if (attempt.payload.cadAtSubmission) {
      try {
        const latest = await new IndependentBomCadService(this.bom).latest(attempt.payload.cadAtSubmission);
        const baseline = { ...attempt.payload, source: attempt.payload.cadAtSubmission, sourceDecisions: [] };
        cadAfterSubmission = { available: true, changes: compareBomCad(baseline, latest).map(diff => ({ key: diff.key, lineId: diff.line?.id ?? null, before: diff.before, after: diff.after })) };
      } catch (error) {
        if (!(error instanceof CanonicalWorkbenchError) || ![403, 404, 409, 422].includes(error.status)) throw error;
      }
    }
    return { ...view, review: { rowVersion: Number(review.row_version), currentAttempt: Number(review.current_attempt), attempts, opinions, comparison,
      ...(alternate ? {formalComparison:{label:bomVersionLabel(Number(alternate.major),Number(alternate.minor)),selected:compareFormal}} : {}),
      editableWorkId: review.correction_work_id ?? review.source_work_id, sourceRevisionId: review.source_revision_id, currentParts, cadAfterSubmission } };
  }
}
