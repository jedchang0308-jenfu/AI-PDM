import crypto from "node:crypto";
import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import { allowsPartWorkHandoff } from "@/lib/pdm-edit-scope-policy";
import type { PartWorkEdit, WorkbenchEditProof } from "@/lib/workbench-edit-contract";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { canonicalRowKey, CanonicalWorkbenchError, type CanonicalRelationMatrixCell, type CanonicalRelationMatrixProjection, type DrawingWorkPartSelection } from "@/lib/pdm-canonical-workbench-contract";
import { DrawingRevisionWorkAsyncRepository } from "@/lib/repositories/drawing-revision-work-async-repository";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { replayCanonicalTerminalReceipt, runCanonicalIdempotentCommand } from "@/lib/pdm-canonical-command";
import { runPrincipalDev087Command } from "@/lib/pdm-principal-dev087-command";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { reconcileSldasmAssemblyEvidenceForDrawing } from "@/lib/sldasm-assembly-evidence";
import { PartChangeWorkService } from "@/lib/part-change-work";
import { PartChangeWorkAsyncRepository } from "@/lib/repositories/part-change-work-async-repository";
import { splitPartWorkPayload } from "@/lib/part-work-attachment-changes";
import { readPartRelationLinks, type PartRelationLink } from "@/lib/part-work-relation-changes";

type RelationAuthorityClient = Pick<AsyncDatabaseClient, "kind" | "query" | "queryOne" | "execute"> & {
  transaction?: AsyncDatabaseClient["transaction"];
};

export type RelationMatrixChange = {
  drawingNumberId: string;
  partNumberId: string;
  relationType: "manufacturing_basis" | "reference" | null;
};

export type FormalRelationLinkInput = {
  drawingNumberId: string;
  partNumberId: string;
  relationType: "manufacturing_basis" | "reference";
};

type AxisRow = { kind: "drawing" | "part"; id: string; number: string; root_id: string; navigation_row_id: string | null };
type LinkRow = { drawing_number_id: string; part_number_id: string; link_type: "primary_manufacturing" | "reference" };

function canonicalMatrixJson(input: {
  rootId: string;
  rootCode: string;
  drawings: Array<{ id: string; number: string }>;
  parts: Array<{ id: string; number: string }>;
  cells: CanonicalRelationMatrixCell[];
}) {
  return JSON.stringify({
    rootId: input.rootId,
    rootCode: input.rootCode,
    drawings: input.drawings.map((item) => ({ id: item.id, number: item.number })),
    parts: input.parts.map((item) => ({ id: item.id, number: item.number })),
    cells: input.cells.map((cell) => ({ drawingNumberId: cell.drawingNumberId, partNumberId: cell.partNumberId, relationType: cell.relationType }))
  });
}

function etagFor(input: Parameters<typeof canonicalMatrixJson>[0]) {
  return crypto.createHash("sha256").update(canonicalMatrixJson(input)).digest("hex");
}

function normalizeIfMatch(value: string | null | undefined) {
  const normalized = value?.trim().replace(/^W\//u, "").replace(/^"|"$/gu, "") ?? "";
  return normalized || null;
}

async function assertUnreleasedRelationWrite(client: RelationAuthorityClient, input: { companyId: string; partId?: string; rootId?: string }) {
  if (client.kind !== "postgres") return;
  const released = await client.queryOne(`SELECT id FROM part_numbers WHERE company_id = :companyId
    AND ${input.partId ? "id = :partId" : "part_root_id = :rootId"} AND record_status IN ('Released','Active') LIMIT 1 FOR UPDATE`, input);
  if (released) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "已發布料號的關聯須從圖料關聯工作修改並送審", 409);
}

export class RelationFormalAuthorityRepository {
  constructor(private readonly client: RelationAuthorityClient) {}

  async rootForEntity(input: { companyId: string; entityType: "drawing" | "part"; entityId: string }) {
    const row = input.entityType === "drawing"
      ? await this.client.queryOne<{ root_id: string }>(`SELECT part_root_id AS root_id FROM drawings WHERE company_id = :companyId AND id = :entityId`, input)
      : await this.client.queryOne<{ root_id: string }>(`SELECT part_root_id AS root_id FROM part_numbers WHERE company_id = :companyId AND id = :entityId`, input);
    return row?.root_id ?? null;
  }

  async getMatrix(input: { companyId: string; rootId: string; actorId?: string; workId?: string; sharedWorkId?: string }): Promise<CanonicalRelationMatrixProjection> {
    const matrix = await this.readMatrix(this.client, input);
    return (input.actorId || input.workId) && this.client.kind === "postgres" ? this.overlayWorkRelations(this.client, input, matrix) : matrix;
  }

  private async overlayWorkRelations(client: RelationAuthorityClient, input: { companyId: string; rootId: string; actorId?: string; workId?: string; sharedWorkId?: string }, matrix: CanonicalRelationMatrixProjection) {
    const works = await client.query<{ part_id: string; proposed_payload: unknown }>(
      `SELECT work.part_id, work.proposed_payload FROM part_change_works work JOIN part_numbers part ON part.id = work.part_id
       WHERE work.company_id = :companyId AND part.company_id = work.company_id AND part.part_root_id = :rootId
         AND ${input.workId ? "work.id = :workId" : input.sharedWorkId ? "(work.owner_user_id = :actorId OR work.id = :sharedWorkId)" : "work.owner_user_id = :actorId"} AND work.proposed_payload ? 'relationChange'`, input);
    const next = { ...matrix, cells: [...matrix.cells], pendingPartIds: [] as string[] };
    for (const work of works) {
      const change = splitPartWorkPayload(work.proposed_payload).relationChange;
      if (!change) continue;
      next.pendingPartIds.push(work.part_id);
      next.cells = next.cells.filter(cell => cell.partNumberId !== work.part_id);
      next.cells.push(...change.proposed.map(link => ({ ...link, partNumberId: work.part_id,
        drawingNumber: matrix.drawings.find(drawing => drawing.id === link.drawingNumberId)?.number ?? "",
        partNumber: matrix.parts.find(part => part.id === work.part_id)?.number ?? "" })));
    }
    if (!next.pendingPartIds.length) return matrix;
    next.cells.sort((a,b) => a.drawingNumberId.localeCompare(b.drawingNumberId) || a.partNumberId.localeCompare(b.partNumberId));
    return { ...next, matrixEtag: etagFor(next) };
  }

  async upsertPair(input: { companyId: string; drawingNumberId: string; partNumberId: string; relationType: "manufacturing_basis" | "reference"; actorId: string | null; id?: string }) {
    if (this.client.transaction) return this.client.transaction((tx) => this.upsertPairInClient(tx, input));
    return this.upsertPairInClient(this.client, input);
  }

  async upsertPairInClient(client: RelationAuthorityClient, input: { companyId: string; drawingNumberId: string; partNumberId: string; relationType: "manufacturing_basis" | "reference"; actorId: string | null; id?: string }) {
    const scope = await client.queryOne<{ root_id: string }>(`SELECT drawing.part_root_id AS root_id
      FROM drawing_numbers drawing JOIN part_numbers part ON part.part_root_id = drawing.part_root_id
      WHERE drawing.company_id = :companyId AND part.company_id = :companyId
        AND drawing.id = :drawingNumberId AND part.id = :partNumberId`, input);
    if (!scope) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖號與料號不屬於同一圖料根號", 422);
    await client.queryOne(`SELECT id FROM part_roots WHERE id = :rootId AND company_id = :companyId${client.kind === "postgres" ? " FOR UPDATE" : ""}`, { companyId: input.companyId, rootId: scope.root_id });
    const existing = await client.queryOne<{ link_type: string }>(
      `SELECT link.link_type FROM drawing_part_links link JOIN part_numbers part ON part.id = link.part_number_id
       WHERE link.drawing_number_id = :drawingNumberId AND link.part_number_id = :partNumberId
         AND part.company_id = :companyId AND part.record_status IN ('Released','Active')`, input);
    if (existing?.link_type === (input.relationType === "manufacturing_basis" ? "primary_manufacturing" : "reference")) return;
    await assertUnreleasedRelationWrite(client, { companyId: input.companyId, partId: input.partNumberId });
    if (input.relationType === "manufacturing_basis") {
      await client.execute(`UPDATE drawing_part_links SET link_type = 'reference'
        WHERE part_number_id = :partNumberId AND link_type = 'primary_manufacturing' AND drawing_number_id <> :drawingNumberId`, input);
    }
    await client.execute(`DELETE FROM drawing_part_links WHERE drawing_number_id = :drawingNumberId AND part_number_id = :partNumberId`, input);
    await client.execute(`INSERT INTO drawing_part_links (id, drawing_number_id, part_number_id, link_type, created_by)
      VALUES (:id, :drawingNumberId, :partNumberId, :linkType, :actorId)`, {
      ...input,
      id: input.id ?? crypto.randomUUID(),
      linkType: input.relationType === "manufacturing_basis" ? "primary_manufacturing" : "reference"
    });
    if (input.relationType === "manufacturing_basis") {
      await reconcileSldasmAssemblyEvidenceForDrawing(client, { companyId: input.companyId, drawingNumberId: input.drawingNumberId, actorId: input.actorId });
    }
  }

  async removePair(input: { companyId: string; drawingNumberId: string; partNumberId: string }) {
    if (this.client.transaction) return this.client.transaction((tx) => this.removePairInClient(tx, input));
    return this.removePairInClient(this.client, input);
  }

  async removePairInClient(client: RelationAuthorityClient, input: { companyId: string; drawingNumberId: string; partNumberId: string }) {
    await assertUnreleasedRelationWrite(client, { companyId: input.companyId, partId: input.partNumberId });
    const scope = await client.queryOne<{ root_id: string }>(`SELECT drawing.part_root_id AS root_id
      FROM drawing_numbers drawing JOIN part_numbers part ON part.part_root_id = drawing.part_root_id
      WHERE drawing.company_id = :companyId AND part.company_id = :companyId
        AND drawing.id = :drawingNumberId AND part.id = :partNumberId`, input);
    if (!scope) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖號與料號不屬於同一圖料根號", 422);
    await client.queryOne(`SELECT id FROM part_roots WHERE id = :rootId AND company_id = :companyId${client.kind === "postgres" ? " FOR UPDATE" : ""}`, { companyId: input.companyId, rootId: scope.root_id });
    await client.execute(`DELETE FROM drawing_part_links WHERE drawing_number_id = :drawingNumberId AND part_number_id = :partNumberId`, input);
  }

  /**
   * Administrative replacement used by the retired relation-work importer and
   * other lifecycle code.  It deliberately stays behind the same authority as
   * the inline matrix PATCH so no legacy flow can write drawing_part_links
   * directly.
   */
  async replaceRootLinksInClient(client: RelationAuthorityClient, input: {
    companyId: string;
    rootId: string;
    links: FormalRelationLinkInput[];
    actorId: string | null;
  }) {
    await assertUnreleasedRelationWrite(client, input);
    await client.queryOne<{ id: string }>(`SELECT id FROM part_roots WHERE id = :rootId AND company_id = :companyId${client.kind === "postgres" ? " FOR UPDATE" : ""}`, input);
    const seen = new Set<string>();
    for (const link of input.links) {
      const key = `${link.drawingNumberId}:${link.partNumberId}`;
      if (seen.has(key)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "關聯格不可重複", 422);
      seen.add(key);
    }
    await this.validateRootLinks(client, input.companyId, input.rootId, input.links);
    await client.execute(`DELETE FROM drawing_part_links WHERE drawing_number_id IN (SELECT id FROM drawing_numbers WHERE company_id = :companyId AND part_root_id = :rootId)`, input);
    for (const link of input.links) {
      await this.upsertPairInClient(client, {
        companyId: input.companyId,
        drawingNumberId: link.drawingNumberId,
        partNumberId: link.partNumberId,
        relationType: link.relationType,
        actorId: input.actorId
      });
    }
  }

  async removeRootLinksInClient(client: RelationAuthorityClient, input: { companyId: string; rootId: string }) {
    await assertUnreleasedRelationWrite(client, input);
    await client.queryOne<{ id: string }>(`SELECT id FROM part_roots WHERE id = :rootId AND company_id = :companyId${client.kind === "postgres" ? " FOR UPDATE" : ""}`, input);
    await client.execute(`DELETE FROM drawing_part_links WHERE drawing_number_id IN (SELECT id FROM drawing_numbers WHERE company_id = :companyId AND part_root_id = :rootId)`, input);
  }

  async applyMatrix(input: {
    selection?: DrawingWorkPartSelection;
    canEditNonOwned?: boolean;
    companyId: string;
    rootId: string;
    actorId: string;
    changes: RelationMatrixChange[];
    ifMatch: string | null | undefined;
    idempotencyKey: string;
  }) {
    const changes = validateChanges(input.changes);
    const expectedEtag = normalizeIfMatch(input.ifMatch);
    if (!expectedEtag) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "缺少有效的關聯矩陣版本", 400);
    if (changes.length > 2500) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "單次最多修改 2500 個關聯格", 413);
    const selection = validateSelection(input.selection);
    const request = { rootId: input.rootId, changes, ifMatch: expectedEtag, ...(selection && { selection }) };
    const replay = await replayCanonicalTerminalReceipt<{
      rootId: string;
      changedCount: number;
      matrixEtag: string;
      matrix: CanonicalRelationMatrixProjection;
    }>(this.client as AsyncDatabaseClient, {
      companyId: input.companyId,
      actorId: input.actorId,
      command: "pdm.relation_matrix.update.v1",
      idempotencyKey: input.idempotencyKey,
      request,
      correlationId: crypto.randomUUID()
    });
    if (replay) return replay;

    const preflight = await this.getMatrix({ companyId: input.companyId, rootId: input.rootId });
    if (preflight.matrixEtag !== expectedEtag) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "關聯矩陣已被其他人修改，請重新整理", 409);
    const preflightDrawingIds = new Set(preflight.drawings.map((item) => item.id));
    const preflightPartIds = new Set(preflight.parts.map((item) => item.id));
    if (changes.some((change) => !preflightDrawingIds.has(change.drawingNumberId) || !preflightPartIds.has(change.partNumberId))) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "關聯格不屬於目前圖料根號", 422);
    }
    const currentByPair = new Map(preflight.cells.map((cell) => [`${cell.drawingNumberId}:${cell.partNumberId}`, cell.relationType]));
    if (!selection && changes.every((change) => (currentByPair.get(`${change.drawingNumberId}:${change.partNumberId}`) ?? null) === change.relationType)) {
      return { rootId: input.rootId, changedCount: 0, matrixEtag: preflight.matrixEtag, matrix: preflight };
    }
    return runCanonicalIdempotentCommand(this.client as AsyncDatabaseClient, {
      companyId: input.companyId,
      actorId: input.actorId,
      command: "pdm.relation_matrix.update.v1",
      idempotencyKey: input.idempotencyKey,
      request,
      effectKey: `pdm.relation_matrix.update.v1:${input.rootId}:${expectedEtag}`,
      correlationId: crypto.randomUUID()
    }, (tx) => this.applyMatrixForWork(tx, input, changes, expectedEtag, selection));
  }

  async applyMatrixPrincipal(input: {
    drawingProof?: WorkbenchEditProof | null;
    partEditors?: Record<string, PartWorkEdit>;
    sourcePartWorkId?: string;
    selection?: DrawingWorkPartSelection;
    companyId: string;
    rootId: string;
    changes: RelationMatrixChange[];
    ifMatch: string | null | undefined;
    idempotencyKey: string;
  }, verified: VerifiedPrincipalRequest) {
    if (input.companyId !== verified.profile.companyId) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖料根號不屬於目前公司", 403);
    }
    const changes = validateChanges(input.changes);
    const expectedEtag = normalizeIfMatch(input.ifMatch);
    if (!expectedEtag) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "缺少有效的關聯矩陣版本", 400);
    if (changes.length > 2500) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "單次最多修改 2500 個關聯格", 413);
    const selection = validateSelection(input.selection);
    if (selection !== undefined) {
      const [decision] = await evaluatePrincipalWorkspacePermissionsInSnapshot(this.client as AsyncDatabaseClient, verified,
        [{ permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "drawing" }]);
      if (!decision?.allowed) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "沒有圖面編輯權限", 403);
    }
    return runPrincipalDev087Command(this.client as AsyncDatabaseClient, verified, {
      command: "pdm.relation_matrix.update.v2",
      idempotencyKey: input.idempotencyKey,
      request: { rootId: input.rootId, changes, ifMatch: expectedEtag, ...(selection ? { selection } : {}),
        ...(input.sourcePartWorkId && { sourcePartWorkId: input.sourcePartWorkId }) },
      effectKey: `pdm.relation_matrix.update.v2:${input.rootId}:${expectedEtag}`,
      correlationId: crypto.randomUUID()
    }, async tx => {
      const [partView, partUpdate] = input.sourcePartWorkId ? await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, verified, [
        { permissionKind: "action", permissionCode: "numbering.workspace.view", resourceGroup: "part" },
        { permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "part" }
      ]) : [];
      const actor = { companyId: input.companyId, rootId: input.rootId, actorId: verified.profile.pdmUserId,
        ...(partView?.allowed && allowsPartWorkHandoff(partUpdate) && { sharedWorkId: input.sourcePartWorkId }) };
      return this.applyMatrixForWork(tx, { ...actor, canEditNonOwned: true }, changes, expectedEtag, selection, verified, input.drawingProof, input.partEditors);
    });
  }

  private async applyMatrixForWork(tx: AsyncDatabaseClient,
    actor: { companyId: string; actorId: string; rootId: string; canEditNonOwned?: boolean; sharedWorkId?: string },
    changes: RelationMatrixChange[], expectedEtag: string, selection?: DrawingWorkPartSelection, verified?: VerifiedPrincipalRequest,
    drawingProof?: WorkbenchEditProof | null, partEditors?: Record<string, PartWorkEdit>) {
      if (!selection) return this.applyMatrixLocked(tx, actor, changes, expectedEtag, verified, partEditors);
      const works = new DrawingRevisionWorkAsyncRepository(tx);
      const work = await works.readWork(tx, actor.companyId, selection.workId, true);
      const drawing = work && await tx.queryOne<{ id: string }>(`SELECT d.id FROM drawings d JOIN drawing_numbers n
        ON n.id=d.formal_drawing_number_id AND n.company_id=d.company_id
        WHERE d.id=:drawingId AND n.id=:drawingNumberId AND n.part_root_id=:rootId AND d.company_id=:companyId`,
        { ...actor, drawingId: work.drawing_id, drawingNumberId: selection.drawingNumberId });
      if (!work || !drawing) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "找不到此圖面工作", 404);
      if (!actor.canEditNonOwned && work.owner_user_id !== actor.actorId) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "沒有此圖面工作的編輯權限", 403);
      }
      if (verified) await new WorkbenchEditLease(tx).assert({ kind: "drawing", companyId: actor.companyId, workId: work.id }, verified, drawingProof);
      const result = await this.applyMatrixLocked(tx, actor, changes, expectedEtag, verified, partEditors);
      if (selection.partId !== null && !result.matrix.cells.some(cell =>
        cell.drawingNumberId === selection.drawingNumberId && cell.partNumberId === selection.partId)) {
        throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "選取的料號未關聯至目前圖面", 422);
      }
      const payload = typeof work.proposed_payload === "string" ? JSON.parse(work.proposed_payload) : work.proposed_payload;
      await works.update(tx, { companyId: actor.companyId, workId: work.id, expectedRowVersion: selection.rowVersion,
        payload: { ...payload, recognitionPartSelection: { partId: selection.partId } } });
      return result;
  }

  private async applyMatrixLocked(tx: AsyncDatabaseClient,
    input: { companyId: string; rootId: string; actorId: string; sharedWorkId?: string },
    changes: RelationMatrixChange[], expectedEtag: string, verified?: VerifiedPrincipalRequest, partEditors?: Record<string, PartWorkEdit>) {
      // PostgreSQL takes a row lock; SQLite's BEGIN IMMEDIATE gives the same
      // root-first serialization guarantee for the single local connection.
      const root = await tx.queryOne<{ id: string; root_code: string }>(`SELECT id, root_code FROM part_roots WHERE company_id = :companyId AND id = :rootId${tx.kind === "postgres" ? " FOR UPDATE" : ""}`, { companyId: input.companyId, rootId: input.rootId });
      if (!root) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "圖料根號不存在", 404);
      const formal = await this.readMatrix(tx, input);
      const current = verified ? await this.overlayWorkRelations(tx, input, formal) : formal;
      if (current.matrixEtag !== expectedEtag) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "關聯矩陣已被其他人修改，請重新整理", 409);
      const drawingIds = new Set(current.drawings.map((item) => item.id));
      const partIds = new Set(current.parts.map((item) => item.id));
      for (const change of changes) {
        if (!drawingIds.has(change.drawingNumberId) || !partIds.has(change.partNumberId)) {
          throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "關聯格不屬於目前圖料根號", 422);
        }
      }
      const currentByPair = new Map(current.cells.map((cell) =>
        [`${cell.drawingNumberId}:${cell.partNumberId}`, cell.relationType]));
      if (changes.every((change) =>
        (currentByPair.get(`${change.drawingNumberId}:${change.partNumberId}`) ?? null) === change.relationType)) {
        return { rootId: input.rootId, changedCount: 0,
          matrixEtag: current.matrixEtag, matrix: current };
      }
      assertFinalPrimaryUniqueness(current.cells, changes);
      const changedCount = changes.length;
      if (verified && changes.length) {
        const changedParts = [...new Set(changes.map(change => change.partNumberId))];
        const affected = await tx.query<{ id: string; part_number: string }>(
          `SELECT id, part_number FROM part_numbers WHERE company_id = :companyId AND part_root_id = :rootId
             AND id IN (SELECT jsonb_array_elements_text(CAST(:partIds AS jsonb))) ORDER BY id FOR UPDATE`,
          { ...input, partIds: JSON.stringify(changedParts) });
        if (affected.length !== changedParts.length) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號已變更，請重新整理關聯矩陣。", 409);
        const staged = new Set<string>();
        const service = new PartChangeWorkService(tx);
        for (const part of affected) {
          const editor = partEditors && Object.hasOwn(partEditors, part.id) ? partEditors[part.id] : null;
          const work = await service.preparePartWorkForEdit(verified, part.part_number, undefined, editor);
          if (!work) continue;
          const selected = changes.filter(change => change.partNumberId === part.id);
          const baseline = await readPartRelationLinks(tx, input.companyId, part.id);
          const links = new Map<string, PartRelationLink>(current.cells.filter(cell => cell.partNumberId === part.id)
            .map(cell => [cell.drawingNumberId, { drawingNumberId: cell.drawingNumberId, relationType: cell.relationType }]));
          if (selected.some(change => change.relationType === "manufacturing_basis")) {
            for (const [id, link] of links) if (link.relationType === "manufacturing_basis") links.set(id, { ...link, relationType: "reference" });
          }
          for (const change of selected) {
            if (change.relationType) links.set(change.drawingNumberId, { drawingNumberId: change.drawingNumberId, relationType: change.relationType });
            else links.delete(change.drawingNumberId);
          }
          await new PartChangeWorkAsyncRepository(tx).stageRelationChange(tx, { ...work,
            sharedWorkId: input.sharedWorkId, change: { baseline, proposed: [...links.values()] } });
          staged.add(part.id);
        }
        changes = changes.filter(change => !staged.has(change.partNumberId));
      }
      const changesJson = JSON.stringify(changes);
      if (tx.kind === "postgres") {
        await tx.execute(`UPDATE drawing_part_links SET link_type = 'reference'
          WHERE link_type = 'primary_manufacturing'
            AND part_number_id IN (SELECT "partNumberId" FROM jsonb_to_recordset(CAST(:changesJson AS jsonb)) AS change("drawingNumberId" text, "partNumberId" text, "relationType" text) WHERE "relationType" = 'manufacturing_basis')
            AND drawing_number_id NOT IN (SELECT "drawingNumberId" FROM jsonb_to_recordset(CAST(:changesJson AS jsonb)) AS change("drawingNumberId" text, "partNumberId" text, "relationType" text) WHERE "relationType" = 'manufacturing_basis')`, { changesJson });
        await tx.execute(`DELETE FROM drawing_part_links link USING jsonb_to_recordset(CAST(:changesJson AS jsonb)) AS change("drawingNumberId" text, "partNumberId" text, "relationType" text)
          WHERE link.drawing_number_id = change."drawingNumberId" AND link.part_number_id = change."partNumberId"`, { changesJson });
        await tx.execute(`INSERT INTO drawing_part_links (id, drawing_number_id, part_number_id, link_type, created_by)
          SELECT md5(random()::text || clock_timestamp()::text || "drawingNumberId" || "partNumberId"), "drawingNumberId", "partNumberId",
                 CASE "relationType" WHEN 'manufacturing_basis' THEN 'primary_manufacturing' ELSE 'reference' END,
                 :actorId
            FROM jsonb_to_recordset(CAST(:changesJson AS jsonb)) AS change("drawingNumberId" text, "partNumberId" text, "relationType" text)
           WHERE "relationType" IS NOT NULL`, { changesJson, actorId: input.actorId });
      } else {
        await tx.execute(`UPDATE drawing_part_links SET link_type = 'reference'
          WHERE link_type = 'primary_manufacturing'
            AND part_number_id IN (SELECT json_extract(value, '$.partNumberId') FROM json_each(:changesJson) WHERE json_extract(value, '$.relationType') = 'manufacturing_basis')
            AND drawing_number_id NOT IN (SELECT json_extract(value, '$.drawingNumberId') FROM json_each(:changesJson) WHERE json_extract(value, '$.relationType') = 'manufacturing_basis')`, { changesJson });
        await tx.execute(`DELETE FROM drawing_part_links
          WHERE (drawing_number_id || ':' || part_number_id) IN (SELECT json_extract(value, '$.drawingNumberId') || ':' || json_extract(value, '$.partNumberId') FROM json_each(:changesJson))`, { changesJson });
        await tx.execute(`INSERT INTO drawing_part_links (id, drawing_number_id, part_number_id, link_type, created_by)
          SELECT lower(hex(randomblob(16))), json_extract(value, '$.drawingNumberId'), json_extract(value, '$.partNumberId'),
                 CASE json_extract(value, '$.relationType') WHEN 'manufacturing_basis' THEN 'primary_manufacturing' ELSE 'reference' END, :actorId
            FROM json_each(:changesJson) WHERE json_extract(value, '$.relationType') IS NOT NULL`, { changesJson, actorId: input.actorId });
      }
      for (const change of changes.filter((item) => item.relationType === "manufacturing_basis")) {
        await reconcileSldasmAssemblyEvidenceForDrawing(tx, { companyId: input.companyId, drawingNumberId: change.drawingNumberId, actorId: input.actorId });
      }
      const nextFormal = await this.readMatrix(tx, input);
      const next = verified ? await this.overlayWorkRelations(tx, input, nextFormal) : nextFormal;
      return { rootId: input.rootId, changedCount, matrixEtag: next.matrixEtag, matrix: next };
  }

  private async readMatrix(client: RelationAuthorityClient, input: { companyId: string; rootId: string }): Promise<CanonicalRelationMatrixProjection> {
    const root = await client.queryOne<{ id: string; root_code: string }>(`SELECT id, root_code FROM part_roots WHERE company_id = :companyId AND id = :rootId`, input);
    if (!root) throw new CanonicalWorkbenchError("WORKBENCH_RELATION_SCOPE_INVALID", "圖料關聯資料不完整，請聯絡系統管理員", 409);
    const axes = await client.query<AxisRow>(`SELECT 'drawing' AS kind, drawing_number.id, drawing_number.drawing_number AS number, drawing_number.part_root_id AS root_id,
        (SELECT state.id
           FROM canonical_workbench_states state
           JOIN drawings drawing ON drawing.id = state.canonical_entity_id AND drawing.company_id = state.company_id
          WHERE state.company_id = :companyId AND state.entity_type = 'drawing' AND drawing.formal_drawing_number_id = drawing_number.id
          ORDER BY CASE WHEN state.data_layer = 'drawing_production' THEN 0 ELSE 1 END,
                   CASE state.handling WHEN 'owner' THEN 0 WHEN 'review_owner' THEN 1 WHEN 'system' THEN 2 WHEN 'system_admin' THEN 3 WHEN 'blocked' THEN 4 ELSE 5 END,
                   state.updated_at, state.id
          LIMIT 1) AS navigation_row_id
      FROM drawing_numbers drawing_number
      WHERE drawing_number.company_id = :companyId AND drawing_number.part_root_id = :rootId
        AND EXISTS (
          SELECT 1
            FROM canonical_workbench_states state
            JOIN drawings drawing
              ON drawing.id = state.canonical_entity_id
             AND drawing.company_id = state.company_id
           WHERE state.company_id = :companyId
             AND state.entity_type = 'drawing'
             AND drawing.formal_drawing_number_id = drawing_number.id
        )
      UNION ALL SELECT 'part' AS kind, part_number.id, part_number.part_number AS number, part_number.part_root_id AS root_id,
        (SELECT state.id
           FROM canonical_workbench_states state
          WHERE state.company_id = :companyId AND state.entity_type = 'part' AND state.canonical_entity_id = part_number.id
          ORDER BY CASE state.handling WHEN 'owner' THEN 0 WHEN 'review_owner' THEN 1 WHEN 'system' THEN 2 WHEN 'system_admin' THEN 3 WHEN 'blocked' THEN 4 ELSE 5 END,
                   state.updated_at, state.id
          LIMIT 1) AS navigation_row_id
      FROM part_numbers part_number
      WHERE part_number.company_id = :companyId AND part_number.part_root_id = :rootId
        AND EXISTS (
          SELECT 1
            FROM canonical_workbench_states state
           WHERE state.company_id = :companyId
             AND state.entity_type = 'part'
             AND state.canonical_entity_id = part_number.id
        )
      ORDER BY kind, number, id`, input);
    const drawings = axes.filter((row) => row.kind === "drawing").map((row) => ({
      id: row.id,
      number: row.number,
      detailHref: row.navigation_row_id ? `/numbering/drawings?detail=${encodeURIComponent(canonicalRowKey(row.navigation_row_id))}` : null
    }));
    const parts = axes.filter((row) => row.kind === "part").map((row) => ({
      id: row.id,
      number: row.number,
      detailHref: row.navigation_row_id ? `/parts?detail=${encodeURIComponent(canonicalRowKey(row.navigation_row_id))}` : null
    }));
    const links = await client.query<LinkRow>(`SELECT link.drawing_number_id, link.part_number_id, link.link_type
      FROM drawing_part_links link
      JOIN drawing_numbers drawing
        ON drawing.id = link.drawing_number_id
       AND drawing.company_id = :companyId
       AND drawing.part_root_id = :rootId
       AND EXISTS (
         SELECT 1
           FROM canonical_workbench_states state
           JOIN drawings canonical_drawing
             ON canonical_drawing.id = state.canonical_entity_id
            AND canonical_drawing.company_id = state.company_id
          WHERE state.company_id = :companyId
            AND state.entity_type = 'drawing'
            AND canonical_drawing.formal_drawing_number_id = drawing.id
       )
      JOIN part_numbers part
        ON part.id = link.part_number_id
       AND part.company_id = :companyId
       AND part.part_root_id = :rootId
       AND EXISTS (
         SELECT 1
           FROM canonical_workbench_states state
          WHERE state.company_id = :companyId
            AND state.entity_type = 'part'
            AND state.canonical_entity_id = part.id
       )
      ORDER BY link.drawing_number_id, link.part_number_id, link.link_type`, input);
    const drawingNumbers = new Map(drawings.map((item) => [item.id, item.number]));
    const partNumbers = new Map(parts.map((item) => [item.id, item.number]));
    const seen = new Set<string>();
    const cells = links.map((link) => {
      const drawingNumber = drawingNumbers.get(link.drawing_number_id);
      const partNumber = partNumbers.get(link.part_number_id);
      const pair = `${link.drawing_number_id}:${link.part_number_id}`;
      if (!drawingNumber || !partNumber || seen.has(pair)) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "關聯矩陣資料重複或已失效", 409);
      seen.add(pair);
      return { drawingNumberId: link.drawing_number_id, partNumberId: link.part_number_id, drawingNumber, partNumber, relationType: link.link_type === "primary_manufacturing" ? "manufacturing_basis" as const : "reference" as const };
    });
    const projection = { rootId: root.id, rootCode: root.root_code, drawings, parts, cells };
    return { ...projection, matrixEtag: etagFor(projection) };
  }

  private async validateRootLinks(client: RelationAuthorityClient, companyId: string, rootId: string, links: FormalRelationLinkInput[]) {
    if (!links.length) return;
    const drawingIds = [...new Set(links.map((link) => link.drawingNumberId))];
    const partIds = [...new Set(links.map((link) => link.partNumberId))];
    const params = {
      companyId,
      rootId,
      ...Object.fromEntries(drawingIds.map((id, index) => [`drawing${index}`, id])),
      ...Object.fromEntries(partIds.map((id, index) => [`part${index}`, id]))
    };
    const drawings = await client.query<{ id: string }>(`SELECT id FROM drawing_numbers WHERE company_id = :companyId AND part_root_id = :rootId AND id IN (${drawingIds.map((_, index) => `:drawing${index}`).join(",")})`, params);
    const parts = await client.query<{ id: string }>(`SELECT id FROM part_numbers WHERE company_id = :companyId AND part_root_id = :rootId AND id IN (${partIds.map((_, index) => `:part${index}`).join(",")})`, params);
    if (drawings.length !== drawingIds.length || parts.length !== partIds.length) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "關聯目標已改變，請重新載入", 409);
    const primaryParts = links.filter((link) => link.relationType === "manufacturing_basis").map((link) => link.partNumberId);
    if (new Set(primaryParts).size !== primaryParts.length) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "此料號已有主要製造圖", 422);
  }
}

function validateSelection(selection?: DrawingWorkPartSelection) {
  if (selection !== undefined && (!selection || typeof selection.workId !== "string" || !selection.workId ||
      !Number.isSafeInteger(selection.rowVersion) || selection.rowVersion < 1 ||
      typeof selection.drawingNumberId !== "string" || !selection.drawingNumberId ||
      (selection.partId !== null && (typeof selection.partId !== "string" || !selection.partId)))) {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "料號選取格式無效", 422);
  }
  return selection;
}

function validateChanges(value: RelationMatrixChange[]) {
  if (!Array.isArray(value)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "關聯矩陣格式無效", 400);
  const seen = new Set<string>();
  return value.map((change) => {
    if (!change || typeof change.drawingNumberId !== "string" || typeof change.partNumberId !== "string" || !["manufacturing_basis", "reference", null].includes(change.relationType)) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "關聯矩陣格式無效", 400);
    }
    const drawingNumberId = change.drawingNumberId.trim();
    const partNumberId = change.partNumberId.trim();
    if (!drawingNumberId || !partNumberId) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "關聯格識別不可為空", 400);
    const key = `${drawingNumberId}:${partNumberId}`;
    if (seen.has(key)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "同一關聯格不可重複提交", 422);
    seen.add(key);
    return { drawingNumberId, partNumberId, relationType: change.relationType };
  });
}

function assertFinalPrimaryUniqueness(current: CanonicalRelationMatrixCell[], changes: RelationMatrixChange[]) {
  const finalByPair = new Map(current.map((cell) => [`${cell.drawingNumberId}:${cell.partNumberId}`, cell.relationType]));
  for (const change of changes) {
    const key = `${change.drawingNumberId}:${change.partNumberId}`;
    if (change.relationType === null) finalByPair.delete(key);
    else finalByPair.set(key, change.relationType);
  }
  const manufacturingByPart = new Set<string>();
  for (const [key, relationType] of finalByPair) {
    if (relationType !== "manufacturing_basis") continue;
    const partNumberId = key.slice(key.indexOf(":") + 1);
    if (manufacturingByPart.has(partNumberId)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "此料號已有主要製造圖", 409);
    manufacturingByPart.add(partNumberId);
  }
}
