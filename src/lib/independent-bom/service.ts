import { randomUUID } from "node:crypto";
import { dev087RequestHash } from "@/lib/pdm-canonical-command";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { authorizeDynamicResourceCapabilityInSnapshot } from "@/lib/principal-resource-capability";
import { readPrincipalReceipt, runPrincipalDev087Command } from "@/lib/pdm-principal-dev087-command";
import { canonicalRowKey, CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import { encodePdmWorkbenchCursor, decodePdmWorkbenchCursor, pdmWorkbenchFilterHash } from "@/lib/pdm-workbench-cursor";
import type { WorkbenchEditProof } from "@/lib/workbench-edit-contract";
import type { BomCadSelection } from "@/lib/independent-bom/cad-source";
import { fillPendingReferenceLines, importBomCad } from "@/lib/independent-bom/cad";
import { bomVersionLabel, parseBomLineEdits, effectiveBomLines, type BomPart, type BomPayload, type BomLine,
  type BomView, type BomViewSelector, type BomIssue, type BomListGroup } from "@/lib/independent-bom/contract";

export type BomCommandContext = { lookupOnly?: boolean; idempotencyKey: string; expectedRowVersion?: number; proof?: WorkbenchEditProof | null; correlationId?: string };
export type BomMasterRow = { id: string; mother_part_id: string; part_number: string; part_name: string; record_status: string };
export type BomWorkRow = { id: string; bom_id: string; company_id: string; major: number; minor: number; work_kind: "draft" | "correction";
  status: "editing" | "reviewing" | "cancelled" | "retained" | "released"; row_version: number; payload: BomPayload;
  opening_revision_id: string | null; correction_source_revision_id: string | null };
export type BomRevisionRow = { id: string; bom_id: string; company_id: string; kind: "research" | "formal" | "retained" | "cancelled";
  major: number; minor: number; payload: BomPayload; opening_revision_id: string | null; created_at: string | Date };
const permissions = ["numbering.workspace.update", "numbering.workspace.create", "numbering.candidate.review.submit", "approval.request.decide", "numbering.publish"] as const;

export class BomValidationError extends CanonicalWorkbenchError {
  constructor(readonly issues: BomIssue[]) { super("WORKBENCH_BAD_REQUEST", issues[0]?.message || "請核對 BOM 資料", 422); }
}
export const bomHash = dev087RequestHash;
function fail(message: string, status: 400 | 403 | 404 | 409 | 422 = 422): never {
  throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", message, status);
}
function asPayload(value: BomPayload | string): BomPayload { return typeof value === "string" ? JSON.parse(value) as BomPayload : value; }
function parseEdits(body: Record<string, unknown>) {
  let lines: BomLine[];
  try { lines = parseBomLineEdits(body.lines); } catch { fail("用料資料格式無效，請核對用量與階層"); }
  if (typeof body.noChildrenConfirmed !== "boolean") fail("請核對無下階用料的確認值");
  return { lines, noChildrenConfirmed: body.noChildrenConfirmed };
}
function checkOrigins(payload: BomPayload, lines: BomLine[]) {
  const previous = new Map(payload.lines.map(line => [line.id, line]));
  for (const line of lines) {
    const old = previous.get(line.id);
    if (old ? old.origin !== line.origin || old.sourceKey !== line.sourceKey : line.origin !== "manual" || line.sourceKey !== null) fail("CAD 來源須透過匯入或差異操作變更");
  }
}

/** Domain owner for independent BOM records. All methods run in the verified
 * Principal transaction supplied by the route, never a nested DB connection. */
export class IndependentBomService {
  readonly companyId: string;
  readonly userId: string;
  constructor(readonly tx: AsyncDatabaseClient, readonly actor: VerifiedPrincipalRequest) {
    if (tx.kind !== "postgres" || tx.transactionScope !== "postgres") throw new Error("BOM_VERIFIED_TRANSACTION_REQUIRED");
    this.companyId = actor.profile.companyId; this.userId = actor.profile.pdmUserId;
  }

  async require(code: string, action: "view" | "edit" | "review" | "publish" = "view") {
    const [decision] = await evaluatePrincipalWorkspacePermissionsInSnapshot(this.tx, this.actor,
      [{ permissionKind: "action", permissionCode: code, resourceGroup: "part" }]);
    if (!decision?.allowed) fail("沒有執行此 BOM 操作的權限", 403);
    const denied = await authorizeDynamicResourceCapabilityInSnapshot(this.tx, this.actor, ["part"], action);
    if (denied) fail("這份 BOM 不在可操作的範圍內", 403);
  }
  async rights() {
    const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(this.tx, this.actor,
      permissions.map(permissionCode => ({ permissionKind: "action" as const, permissionCode, resourceGroup: "part" as const })));
    const allowed = (code: typeof permissions[number]) => decisions.find(item => item.permissionCode === code)?.allowed === true;
    return { edit: allowed(permissions[0]), create: allowed(permissions[1]), submit: allowed(permissions[2]), review: allowed(permissions[3]), publish: allowed(permissions[4]) };
  }
  async command<T>(name: string, request: Record<string, unknown>, context: BomCommandContext, execute: () => Promise<T>) {
    const input = { command: `bom.${name}`, request,
      idempotencyKey: context.idempotencyKey, effectKey: `bom:${name}:${String(request.bomId ?? request.motherPartId ?? "")}`,
      correlationId: context.correlationId || randomUUID() };
    if (context.lookupOnly) {
      // Missing, uncommitted and differently bound receipts must look alike.
      const receipt = await readPrincipalReceipt<T>(this.tx, this.actor, input).catch(error => {
        if (error instanceof CanonicalWorkbenchError &&
          (error.code === "IDEMPOTENCY_KEY_REUSED" || error.code === "WORKBENCH_ROW_VERSION_CONFLICT")) return null;
        throw error;
      });
      if (!receipt) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "儲存結果待確認", 409);
      return receipt.result;
    }
    return runPrincipalDev087Command(this.tx, this.actor, input, execute);
  }
  async master(bomId: string, lock = false): Promise<BomMasterRow> {
    const row = await this.tx.queryOne<BomMasterRow>(`SELECT bom.id,bom.mother_part_id,part.part_number,part.part_name,part.record_status
      FROM ai_pdm_core.pdm_boms bom JOIN ai_pdm_core.part_numbers part ON part.id=bom.mother_part_id AND part.company_id=bom.company_id
      WHERE bom.company_id=:companyId AND bom.id=:bomId${lock ? " FOR UPDATE OF bom" : ""}`, { companyId: this.companyId, bomId });
    if (!row) fail("找不到這份 BOM", 404); return row;
  }
  async work(bomId: string, workId: string, lock = false): Promise<BomWorkRow> {
    const row = await this.tx.queryOne<BomWorkRow>(`SELECT * FROM ai_pdm_core.pdm_bom_works
      WHERE company_id=:companyId AND bom_id=:bomId AND id=:workId${lock ? " FOR UPDATE" : ""}`, { companyId: this.companyId, bomId, workId });
    if (!row) fail("找不到這份 BOM 草稿", 404); return { ...row, payload: asPayload(row.payload) };
  }
  async revision(bomId: string, revisionId: string): Promise<BomRevisionRow> {
    const row = await this.tx.queryOne<BomRevisionRow>(`SELECT * FROM ai_pdm_core.pdm_bom_revisions
      WHERE company_id=:companyId AND bom_id=:bomId AND id=:revisionId`, { companyId: this.companyId, bomId, revisionId });
    if (!row) fail("找不到指定的 BOM 版次", 404); return { ...row, payload: asPayload(row.payload) };
  }
  async editable(bomId: string, workId: string, context: BomCommandContext) {
    await this.master(bomId, true);
    const work = await this.work(bomId, workId, true);
    if (work.status !== "editing") fail("這份草稿已送審或結束，請重新開啟", 409);
    if (!Number.isSafeInteger(context.expectedRowVersion) || Number(work.row_version) !== context.expectedRowVersion) {
      throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "已儲存內容有變更，請先核對自己的輸入", 409);
    }
    await new WorkbenchEditLease(this.tx).assert({ companyId: this.companyId, kind: "bom", workId }, this.actor, context.proof);
    return work;
  }
  async event(bomId: string, type: string, refs: { workId?: string; revisionId?: string; reviewId?: string }, detail: unknown = {}) {
    await this.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_events(id,company_id,bom_id,event_type,work_id,revision_id,review_id,actor_id,detail)
      VALUES(:id,:companyId,:bomId,:type,:workId,:revisionId,:reviewId,:actorId,:detail)`,
    { id: randomUUID(), companyId: this.companyId, bomId, type, workId: refs.workId ?? null, revisionId: refs.revisionId ?? null,
      reviewId: refs.reviewId ?? null, actorId: this.userId, detail: JSON.stringify(detail) });
  }
  async setWork(work: BomWorkRow, patch: { payload?: BomPayload; status?: BomWorkRow["status"] }) {
    const rows = await this.tx.query<{ row_version: number }>(`UPDATE ai_pdm_core.pdm_bom_works
      SET payload=:payload,status=:status,row_version=row_version+1,updated_by=:actorId,updated_at=CURRENT_TIMESTAMP
      WHERE id=:workId AND company_id=:companyId AND row_version=:version RETURNING row_version`,
    { payload: JSON.stringify(patch.payload ?? work.payload), status: patch.status ?? work.status,
      actorId: this.userId, workId: work.id, companyId: this.companyId, version: Number(work.row_version) });
    if (rows.length !== 1) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "資料已變動，請核對後再儲存", 409);
    return Number(rows[0].row_version);
  }
  async parts(partIds: string[], lock = false): Promise<Map<string, BomPart>> {
    if (!partIds.length) return new Map();
    const rows = await this.tx.query<{ id: string; part_number: string; part_name: string; record_status: string }>(
      `SELECT id,part_number,part_name,record_status FROM ai_pdm_core.part_numbers
       WHERE company_id=:companyId AND id=ANY(:partIds::text[])${lock ? " FOR SHARE" : ""}`,
      { companyId: this.companyId, partIds: [...new Set(partIds)] });
    return new Map(rows.map(row => [row.id, { partId: row.id, number: row.part_number, name: row.part_name, status: row.record_status }]));
  }
  async hydrate(payload: BomPayload, lock = false): Promise<BomPayload> {
    const parts = await this.parts([payload.mother.partId, ...payload.lines.flatMap(line => line.partId ? [line.partId] : [])], lock);
    const mother = parts.get(payload.mother.partId); if (!mother) fail("母件料號已失效", 409);
    return { ...payload, mother, lines: payload.lines.map(line => {
      if (!line.partId) return { ...line, number: null, partStatus: null };
      const part = parts.get(line.partId);
      if (!part) fail("指定料號不存在或不在可見範圍內", 403);
      return { ...line, number: part.number, name: part.name, partStatus: part.status };
    }) };
  }
  async nextMinor(bomId: string, major: number) {
    const row = await this.tx.queryOne<{ next: number }>(`SELECT COALESCE(MAX(minor),0)+1 AS next FROM (
      SELECT minor FROM ai_pdm_core.pdm_bom_works WHERE company_id=:companyId AND bom_id=:bomId AND major=:major
      UNION ALL SELECT minor FROM ai_pdm_core.pdm_bom_revisions WHERE company_id=:companyId AND bom_id=:bomId AND major=:major
    ) used`, { companyId: this.companyId, bomId, major });
    return Number(row?.next ?? 1);
  }
  async openDraft(bomId: string) {
    return this.tx.queryOne<{ id: string }>(`SELECT id FROM ai_pdm_core.pdm_bom_works
      WHERE company_id=:companyId AND bom_id=:bomId AND work_kind='draft' AND status IN ('editing','reviewing')`, { companyId: this.companyId, bomId });
  }
  async insertWork(bomId: string, major: number, payload: BomPayload, openingRevisionId: string | null) {
    const workId = randomUUID(), minor = await this.nextMinor(bomId, major);
    await this.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_works
      (id,company_id,bom_id,major,minor,payload,opening_revision_id,created_by,updated_by)
      VALUES(:workId,:companyId,:bomId,:major,:minor,:payload,:openingRevisionId,:actorId,:actorId)`,
    { workId, companyId: this.companyId, bomId, major, minor, payload: JSON.stringify(payload), openingRevisionId, actorId: this.userId });
    await this.event(bomId, "created_draft", { workId }, { major, minor, openingRevisionId });
    return { bomId, workId, label: bomVersionLabel(major, minor), rowVersion: 1 };
  }

  async create(motherPartId: string, context: BomCommandContext, cadSource?: BomCadSelection, initial?: Record<string, unknown>) {
    await this.require("numbering.workspace.create", "edit");
    if (initial) {
      await this.require("numbering.workspace.update", "edit");
      if (!cadSource || typeof initial.sourceToken !== "string" || !initial.sourceToken || initial.sourceToken.length > 200) fail("請重新讀取組立用料", 400);
    }
    const edits = initial ? { ...parseEdits(initial), sourceToken: initial.sourceToken } : undefined;
    return this.command("create", { motherPartId, ...(cadSource ? { cadSource } : {}), ...edits }, context, async () => {
      const part = await this.tx.queryOne<{ id: string }>(`SELECT id FROM ai_pdm_core.part_numbers
        WHERE company_id=:companyId AND id=:partId AND record_status<>'Obsolete' FOR UPDATE`, { companyId: this.companyId, partId: motherPartId });
      if (!part) fail("請選擇有效且可操作的母件料號", 404);
      let master = await this.tx.queryOne<{ id: string }>("SELECT id FROM ai_pdm_core.pdm_boms WHERE company_id=:companyId AND mother_part_id=:partId FOR UPDATE",
        { companyId: this.companyId, partId: motherPartId });
      let firstSave: BomPayload | undefined;
      if (edits && cadSource) {
        const { IndependentBomAssemblyEntry } = await import("./assembly-entry");
        const entry = await new IndependentBomAssemblyEntry(this).read(cadSource, motherPartId, true);
        if (!entry.preview || entry.sourceToken !== edits.sourceToken) fail("組立來源或 BOM 已變更，請重新讀取並核對用料", 409);
        checkOrigins(entry.preview, edits.lines);
        firstSave = await this.hydrate({ ...entry.preview, lines: edits.lines,
          noChildrenConfirmed: edits.noChildrenConfirmed && effectiveBomLines(edits.lines).length === 0 }, true);
      }
      if (!master) {
        master = { id: randomUUID() };
        await this.tx.execute("INSERT INTO ai_pdm_core.pdm_boms(id,company_id,mother_part_id,created_by) VALUES(:id,:companyId,:partId,:actorId)",
          { id: master.id, companyId: this.companyId, partId: motherPartId, actorId: this.userId });
      }
      const existing = await this.openDraft(master.id);
      if (firstSave && existing) fail("母件已建立草稿，請重新讀取", 409);
      if (existing) return { bomId: master.id, workId: existing.id, existing: true };
      // A released definition is opened read-only. Creating a new draft from it
      // is the explicit revise operation, never an effect of create/view/search.
      const released = await this.tx.queryOne<{ id: string }>(`SELECT id FROM ai_pdm_core.pdm_bom_revisions WHERE company_id=:companyId AND bom_id=:bomId
        AND kind IN ('formal','research') ORDER BY CASE WHEN kind='formal' THEN 0 ELSE 1 END,major DESC,minor DESC LIMIT 1`, { companyId: this.companyId, bomId: master.id });
      if (firstSave && released) fail("母件已有發布版本，請重新讀取", 409);
      if (released) return { bomId: master.id, revisionId: released.id, existing: true };
      if (firstSave) return this.insertWork(master.id, 0, firstSave, null);
      const mother = (await this.parts([motherPartId])).get(motherPartId)!;
      let payload: BomPayload = { version: 1, mother, lines: [], noChildrenConfirmed: false, source: null, sourceDecisions: [] };
      if (cadSource) {
        const { IndependentBomCadService } = await import("@/lib/independent-bom/cad-source");
        const source = await new IndependentBomCadService(this).load(cadSource, true);
        payload = await this.hydrate(importBomCad(payload, source, source.candidates.map(row => row.key), () => randomUUID()));
      }
      return this.insertWork(master.id, 0, payload, null);
    }).catch((error: unknown) => {
      // Concurrent serializable writers can each see an absent master until
      // the unique constraint or snapshot conflict rejects the second insert.
      if (edits && error && typeof error === "object" && "code" in error &&
          (error.code === "23505" || error.code === "40001" || error.code === "40P01")) {
        fail("BOM 已由其他操作變更，請重新讀取並核對用料", 409);
      }
      throw error;
    });
  }

  async revise(bomId: string, revisionId: string, context: BomCommandContext) {
    await this.require("numbering.workspace.update", "edit");
    return this.command("revise", { bomId, revisionId }, context, async () => {
      await this.master(bomId, true);
      const revision = await this.revision(bomId, revisionId), existing = await this.openDraft(bomId);
      if (existing) return { bomId, workId: existing.id, existing: true };
      const formal = await this.tx.queryOne<{ major: number }>(`SELECT MAX(major) AS major FROM ai_pdm_core.pdm_bom_revisions
        WHERE company_id=:companyId AND bom_id=:bomId AND kind='formal'`, { companyId: this.companyId, bomId });
      return this.insertWork(bomId, Math.max(Number(revision.major), Number(formal?.major ?? 0)),
        { ...revision.payload, noChildrenConfirmed: false }, revision.id);
    });
  }

  private async pendingReferences(work: BomWorkRow, lock = false) {
    const unchanged = { payload: work.payload, autoFilledLineIds: [] as string[] };
    const source = work.payload.source;
    if (!source || work.work_kind !== "draft" || work.status !== "editing" ||
      !work.payload.lines.some(line => line.origin === "cad" && line.sourceKey && !line.partId && line.included !== false)) return unchanged;
    const reviewed = await this.tx.queryOne(`SELECT id FROM ai_pdm_core.pdm_bom_reviews
      WHERE company_id=:companyId AND bom_id=:bomId AND source_work_id=:workId LIMIT 1`,
    { companyId: this.companyId, bomId: work.bom_id, workId: work.id });
    if (reviewed) return unchanged;
    const { IndependentBomCadService } = await import("@/lib/independent-bom/cad-source");
    try {
      const current = await new IndependentBomCadService(this).load(source, lock);
      return fillPendingReferenceLines(work.payload, current);
    } catch (error) {
      // An unavailable CAD source must not take away access to the saved BOM.
      if (error instanceof CanonicalWorkbenchError && [403,404,409,422].includes(error.status)) return unchanged;
      throw error;
    }
  }
  async save(bomId: string, workId: string, input: unknown, context: BomCommandContext) {
    await this.require("numbering.workspace.update", "edit");
    const body = input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const { lines } = parseEdits(body);
    const autoIds = body.autoFilledLineIds;
    if (autoIds !== undefined && (!Array.isArray(autoIds) || autoIds.length > lines.length ||
        autoIds.some(value => typeof value !== "string") || new Set(autoIds).size !== autoIds.length)) fail("請重新核對自動配對的用料列");
    return this.command("save", { bomId, workId, version: context.expectedRowVersion, lines, noChildrenConfirmed: body.noChildrenConfirmed,
      ...(autoIds !== undefined ? { autoFilledLineIds: autoIds } : {}) }, context, async () => {
      const work = await this.editable(bomId, workId, context);
      checkOrigins(work.payload, lines);
      let sourceDecisions = work.payload.sourceDecisions;
      if (Array.isArray(autoIds)) {
        const pending = await this.pendingReferences(work, true);
        const pendingIds = new Set(pending.autoFilledLineIds);
        const submitted = new Map(lines.map(line => [line.id, line]));
        const expected = new Map(pending.payload.lines.map(line => [line.id, line]));
        if (autoIds.some(id => !pendingIds.has(id) || expected.get(id)?.partId !== submitted.get(id)?.partId)) {
          fail("引用料號已變更，請重新讀取並核對用料", 409);
        }
        const adopted = new Set(autoIds.map(id => expected.get(id)?.sourceKey));
        sourceDecisions = [...sourceDecisions, ...pending.payload.sourceDecisions.slice(sourceDecisions.length)
          .map(decision => adopted.has(decision.key) ? decision : { ...decision, decision: "keep" as const })];
      }
      const payload = await this.hydrate({ ...work.payload, lines, sourceDecisions, noChildrenConfirmed: body.noChildrenConfirmed === true && effectiveBomLines(lines).length === 0 });
      const rowVersion = await this.setWork(work, { payload });
      await this.event(bomId, "saved", { workId }, { rowVersion });
      return { bomId, workId, rowVersion, payload };
    });
  }

  async retainOrCancel(bomId: string, workId: string, operation: "retain" | "cancel", context: BomCommandContext) {
    await this.require("numbering.workspace.update", "edit");
    return this.command(operation, { bomId, workId, version: context.expectedRowVersion }, context, async () => {
      const work = await this.editable(bomId, workId, context);
      if (work.work_kind !== "draft" && operation === "retain") fail("退回更正工作請沿原版次繼續辦理");
      const revisionId = randomUUID();
      // Correction labels share the original issued version, so their immutable
      // attempts/events already provide history; never collide with that release.
      if (work.work_kind === "draft") await this.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_revisions
        (id,company_id,bom_id,kind,major,minor,payload,content_hash,opening_revision_id,created_by)
        VALUES(:id,:companyId,:bomId,:kind,:major,:minor,:payload,:hash,:openingRevisionId,:actorId)`,
      { id: revisionId, companyId: this.companyId, bomId, kind: operation === "retain" ? "retained" : "cancelled",
        major: work.major, minor: work.minor, payload: JSON.stringify(work.payload), hash: bomHash(work.payload),
        openingRevisionId: work.opening_revision_id, actorId: this.userId });
      await this.setWork(work, { status: operation === "retain" ? "retained" : "cancelled" });
      const ended = await this.tx.query<{ id: string }>(`UPDATE ai_pdm_core.pdm_bom_reviews
        SET status='withdrawn',row_version=row_version+1,updated_by=:actorId,updated_at=CURRENT_TIMESTAMP
        WHERE company_id=:companyId AND bom_id=:bomId AND status='returned' AND (source_work_id=:workId OR correction_work_id=:workId) RETURNING id`,
      { companyId: this.companyId, bomId, workId, actorId: this.userId });
      for (const review of ended) await this.event(bomId, "ended_returned_review", { workId, reviewId: review.id }, { operation });
      await this.event(bomId, operation === "retain" ? "retained" : "cancelled", { workId, ...(work.work_kind === "draft" ? { revisionId } : {}) });
      await new WorkbenchEditLease(this.tx).release({ companyId: this.companyId, kind: "bom", workId }, this.actor, context.proof!);
      return operation === "retain" ? this.insertWork(bomId, Number(work.major), work.payload, revisionId) : { bomId, cancelledWorkId: workId };
    });
  }

  async read(bomId: string, selector?: BomViewSelector): Promise<BomView> {
    await this.require("numbering.workspace.view"); await this.master(bomId);
    if (!selector) {
      const preferred = await this.tx.queryOne<{ id: string; kind: "work" | "revision" }>(`SELECT id,kind FROM (
        SELECT revision.id,'revision'::text AS kind,CASE WHEN revision.kind='formal' THEN 0 ELSE 1 END AS priority,revision.major,revision.minor
        FROM ai_pdm_core.pdm_bom_revisions revision LEFT JOIN ai_pdm_core.pdm_bom_effective effective ON effective.company_id=revision.company_id AND effective.revision_id=revision.id
        WHERE revision.company_id=:companyId AND revision.bom_id=:bomId AND (effective.revision_id IS NOT NULL OR revision.kind='research')
        UNION ALL SELECT id,'work',2,major,minor FROM ai_pdm_core.pdm_bom_works WHERE company_id=:companyId AND bom_id=:bomId
          AND status IN ('editing','reviewing') AND work_kind='draft'
        ) visible ORDER BY priority,major DESC,minor DESC LIMIT 1`, { companyId: this.companyId, bomId });
      if (!preferred) fail("目前沒有可開啟的 BOM 內容，請從歷史選擇版本", 404);
      selector = { kind: preferred.kind, id: preferred.id };
    }
    const rights = await this.rights();
    if (selector.kind === "work") {
      const work = await this.work(bomId, selector.id);
      const review = await this.tx.queryOne<{ id: string; purpose: "research" | "formal"; status: string; current_attempt: number }>(`SELECT id,purpose,status,current_attempt FROM ai_pdm_core.pdm_bom_reviews
        WHERE company_id=:companyId AND bom_id=:bomId AND status IN ('reviewing','returned')
          AND (source_work_id=:workId OR correction_work_id=:workId) ORDER BY created_at DESC LIMIT 1`, { companyId: this.companyId, bomId, workId: work.id });
      const pending = rights.edit && !review ? await this.pendingReferences(work) : null;
      return { bomId, selector, label: bomVersionLabel(Number(work.major), Number(work.minor)), status: review?.status === "returned" ? "returned" : work.status,
        ...(pending?.autoFilledLineIds.length ? { autoFilledLineIds: pending.autoFilledLineIds } : {}),
        rowVersion: Number(work.row_version), payload: work.status === "editing" ? await this.hydrate(pending?.payload ?? work.payload) : work.payload,
        readonly: work.status !== "editing" || !rights.edit, openingRevisionId: work.opening_revision_id, workKind: work.work_kind, reviewId: review?.id,
        purpose: review?.purpose, reviewAttempt: review ? Number(review.current_attempt) : undefined, rights };
    }
    if (selector.kind === "review") {
      const { IndependentBomReviewService } = await import("@/lib/independent-bom/review");
      return new IndependentBomReviewService(this).read(bomId, selector.id);
    }
    const revision = await this.revision(bomId, selector.id);
    const childIds = Object.keys(revision.payload.childBomVersions ?? {});
    const latest = childIds.length ? await this.tx.query<{part_id:string;bom_id:string;revision_id:string;major:number;minor:number}>(
      `SELECT bom.mother_part_id AS part_id,bom.id AS bom_id,revision.id AS revision_id,revision.major,revision.minor
       FROM ai_pdm_core.pdm_boms bom JOIN ai_pdm_core.pdm_bom_effective effective ON effective.company_id=bom.company_id AND effective.bom_id=bom.id
       JOIN ai_pdm_core.pdm_bom_revisions revision ON revision.company_id=effective.company_id AND revision.id=effective.revision_id
       WHERE bom.company_id=:companyId AND bom.mother_part_id=ANY(:childIds::text[])`, {companyId:this.companyId, childIds}) : [];
    const latestChildVersions = Object.fromEntries(latest.map(row => [row.part_id, {bomId:row.bom_id, revisionId:row.revision_id,label:bomVersionLabel(Number(row.major),Number(row.minor))}]));
    const partIds = [...new Set([revision.payload.mother.partId, ...revision.payload.lines.flatMap(line => line.partId ? [line.partId] : [])])];
    const partRows = await this.tx.query<{ canonical_entity_id: string; id: string }>(
      `SELECT canonical_entity_id, id FROM ai_pdm_core.canonical_workbench_states
       WHERE company_id = :companyId AND entity_type = 'part' AND data_layer = 'part_formal'
         AND canonical_entity_id = ANY(:partIds::text[])`, { companyId: this.companyId, partIds });
    const currentPartLinks = Object.fromEntries(partRows.map(row =>
      [row.canonical_entity_id, `/parts?detail=${encodeURIComponent(canonicalRowKey(row.id))}`]));
    return { bomId, selector, latestChildVersions, currentPartLinks, label: bomVersionLabel(Number(revision.major), Number(revision.minor)), status: revision.kind,
      rowVersion: null, payload: revision.payload, readonly: true, openingRevisionId: revision.opening_revision_id, rights };
  }

  async history(bomId: string) {
    await this.require("numbering.workspace.view"); await this.master(bomId);
    const [revisions, events] = await Promise.all([
      this.tx.query<{ id: string; kind: string; major: number; minor: number; created_at: string }>(`SELECT id,kind,major,minor,created_at
        FROM ai_pdm_core.pdm_bom_revisions WHERE company_id=:companyId AND bom_id=:bomId ORDER BY created_at DESC,id DESC`, { companyId: this.companyId, bomId }),
      this.tx.query(`SELECT event.id,event.event_type,event.work_id,event.revision_id,event.review_id,event.detail,event.created_at,actor.display_name AS actor_name
        FROM ai_pdm_core.pdm_bom_events event JOIN ai_pdm_core.users actor ON actor.id=event.actor_id
        WHERE event.company_id=:companyId AND event.bom_id=:bomId ORDER BY event.created_at DESC,event.id DESC`, { companyId: this.companyId, bomId })
    ]);
    return { revisions: revisions.map(row => ({ ...row, label: bomVersionLabel(Number(row.major), Number(row.minor)) })), events };
  }

  async groups(masters: readonly BomMasterRow[]): Promise<BomListGroup[]> {
    const ids = masters.map(row => row.id);
    const groups: BomListGroup[] = masters.map(row => ({ bomId: row.id, mother: { partId: row.mother_part_id, number: row.part_number, name: row.part_name, status: row.record_status }, rows: [], reviews: [] }));
    if (ids.length) {
      const p = { companyId: this.companyId, ids };
      const revisions = await this.tx.query<{ id: string; bom_id: string; kind: string; major: number; minor: number }>(`SELECT id,bom_id,kind,major,minor FROM (
        SELECT revision.id,revision.bom_id,revision.kind,revision.major,revision.minor,ROW_NUMBER() OVER(PARTITION BY revision.bom_id,revision.kind ORDER BY revision.major DESC,revision.minor DESC) AS position
        FROM ai_pdm_core.pdm_bom_revisions revision LEFT JOIN ai_pdm_core.pdm_bom_effective effective ON effective.company_id=revision.company_id AND effective.revision_id=revision.id
        WHERE revision.company_id=:companyId AND revision.bom_id=ANY(:ids::text[]) AND (revision.kind='research' OR effective.revision_id IS NOT NULL)
      ) latest WHERE position=1 ORDER BY CASE WHEN kind='formal' THEN 0 ELSE 1 END`, p);
      const works = await this.tx.query<{ id: string; bom_id: string; status: string; major: number; minor: number }>(`SELECT id,bom_id,status,major,minor
        FROM ai_pdm_core.pdm_bom_works WHERE company_id=:companyId AND bom_id=ANY(:ids::text[]) AND work_kind='draft' AND status IN ('editing','reviewing')`, p);
      const reviews = await this.tx.query<{ id: string; bom_id: string; status: string; source_major: number; source_minor: number }>(`SELECT id,bom_id,status,source_major,source_minor
        FROM ai_pdm_core.pdm_bom_reviews WHERE company_id=:companyId AND bom_id=ANY(:ids::text[]) AND status IN ('reviewing','returned') ORDER BY created_at DESC,id DESC`, p);
      const byId = new Map(groups.map(group => [group.bomId, group]));
      for (const row of revisions) byId.get(row.bom_id)!.rows.push({ selector: { kind: "revision", id: row.id }, label: bomVersionLabel(Number(row.major), Number(row.minor)), status: row.kind, readonly: true });
      for (const row of works) byId.get(row.bom_id)!.rows.push({ selector: { kind: "work", id: row.id }, label: bomVersionLabel(Number(row.major), Number(row.minor)), status: row.status, readonly: row.status !== "editing" });
      for (const row of reviews) byId.get(row.bom_id)!.reviews.push({ selector: { kind: "review", id: row.id }, label: bomVersionLabel(Number(row.source_major), Number(row.source_minor)), status: row.status, readonly: true });
    }
    return groups;
  }

  async list(query = "", after = "", limit = 40) {
    await this.require("numbering.workspace.view");
    const take = Math.min(100, Math.max(1, limit));
    const filterHash = pdmWorkbenchFilterHash({ namespace: "bom-v1", filters: { query: query.trim().toLocaleLowerCase(), limit: take }, companyId: this.companyId, actorId: this.userId });
    let cursor: ReturnType<typeof decodePdmWorkbenchCursor> | null = null;
    try { if (after) cursor = decodePdmWorkbenchCursor(after, filterHash, process.env, 2); }
    catch { fail("清單位置已失效，請回到第一頁重新查詢", 400); }
    const params = { companyId: this.companyId, query: `%${query.trim().toLocaleLowerCase()}%`, afterId: cursor?.rowKey ?? "", afterCode: cursor?.sortValue ?? "", take: take + 1 };
    const masters = await this.tx.query<BomMasterRow & { effective_id: string | null; created_at: string | Date }>(`SELECT bom.id,bom.mother_part_id,part.part_number,part.part_name,part.record_status,bom.created_at,effective.revision_id AS effective_id
      FROM ai_pdm_core.pdm_boms bom JOIN ai_pdm_core.part_numbers part ON part.id=bom.mother_part_id AND part.company_id=bom.company_id
      LEFT JOIN ai_pdm_core.pdm_bom_effective effective ON effective.company_id=bom.company_id AND effective.bom_id=bom.id
      WHERE bom.company_id=:companyId AND (lower(part.part_number) LIKE :query OR lower(part.part_name) LIKE :query)
        AND (:afterId='' OR part.part_number>:afterCode OR (part.part_number=:afterCode AND bom.id>:afterId))
        AND (EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_revisions rev WHERE rev.company_id=bom.company_id AND rev.bom_id=bom.id AND (rev.kind='research' OR rev.id=effective.revision_id))
          OR EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_works work WHERE work.company_id=bom.company_id AND work.bom_id=bom.id AND work.status IN ('editing','reviewing')))
      ORDER BY part.part_number,bom.id LIMIT :take`, params);
    const visible = masters.slice(0, take), groups = await this.groups(visible);
    const candidate = query.trim() ? await this.tx.queryOne<{ id: string; part_number: string; part_name: string; record_status: string }>(
      `SELECT part.id,part.part_number,part.part_name,part.record_status FROM ai_pdm_core.part_numbers part
       LEFT JOIN ai_pdm_core.pdm_boms bom ON bom.company_id=part.company_id AND bom.mother_part_id=part.id
       WHERE part.company_id=:companyId AND lower(part.part_number)=:exact AND part.record_status<>'Obsolete'
       AND (bom.id IS NULL OR (NOT EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_revisions revision WHERE revision.company_id=bom.company_id AND revision.bom_id=bom.id AND revision.kind IN ('formal','research'))
         AND NOT EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_works work WHERE work.company_id=bom.company_id AND work.bom_id=bom.id AND work.status IN ('editing','reviewing'))))`,
      { companyId: this.companyId, exact: query.trim().toLocaleLowerCase() }) : null;
    const last = visible.at(-1);
    return { groups, nextCursor: masters.length > take && last ? encodePdmWorkbenchCursor({ version: 2, filterHash,
      updatedAt: new Date(last.created_at).toISOString(), sortValue: last.part_number, rowKey: last.id, groupKey: last.id }) : null,
      candidate: candidate ? { partId: candidate.id, number: candidate.part_number, name: candidate.part_name, status: candidate.record_status } : null, rights: await this.rights() };
  }
}
