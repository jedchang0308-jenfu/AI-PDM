import { trackClearedFields } from "@/lib/drawing-recognition-work-conflict";
import crypto from "node:crypto";
import type { ReviewPackageLifecycleBasis } from "@/lib/pdm-review-package-contract";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { dev087RequestHash } from "@/lib/pdm-canonical-command";
import { applyPartAttachmentRemovals, applyPartAttachmentRestorations, assertPartPreviewVersion, readProposedPartAttachment, readRemovablePartAttachment, readRestorablePartAttachment, splitPartWorkPayload, validatePartAttachmentAdditions, withPartAttachmentChanges, type PartAttachmentChanges, type PartPreviewChange } from "@/lib/part-work-attachment-changes";
import { PdmPartPreviewAsyncRepository } from "@/lib/repositories/pdm-part-preview-async-repository";
import { applyPartRelationChange, validatePartRelationBasis, type PartRelationChange } from "@/lib/part-work-relation-changes";

export type PartChangePayload = {
  partName: string;
  itemKind: "purchased" | "manufactured";
  customSpecification: string | null;
  isUniversal: boolean;
  materialCode: string | null;
  materialLabel: string | null;
  colorCode: string | null;
  colorLabel: string | null;
  surfaceTreatment: string | null;
  variantNote: string | null;
};

type PartRow = {
  id: string; company_id: string; part_name: string; item_kind: PartChangePayload["itemKind"];
  custom_specification: string | null; is_universal: number | boolean;
  updated_at: string | Date; record_status: string;
  material_code: string | null; material_label: string | null; color_code: string | null; color_label: string | null; surface_treatment: string | null; variant_note: string | null;
};
type WorkRow = { id: string; company_id: string; part_id: string; owner_user_id: string; proposed_payload: string | PartChangePayload; base_hash: string; base_formal_row_version: number | null; lifecycle_intent: "edit" | "first_release"; row_version: number };

export type PartWorkBatchMutation =
  | { kind: "create"; companyId: string; partId: string; ownerUserId: string; expectedFormalRowVersion: number; initialPayload: PartChangePayload }
  | { kind: "update"; companyId: string; workId: string; expectedRowVersion: number; payload: PartChangePayload };

export function validatePartChangePayload(value: unknown): PartChangePayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "料號資料格式無效", 400);
  const candidate = value as Record<string, unknown>;
  if ("attachments" in candidate || "attachmentIds" in candidate) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "附件獨立維護，不屬於本次資料修改", 422);
  const allowed = new Set(["partName", "itemKind", "customSpecification", "isUniversal", "materialCode", "materialLabel", "colorCode", "colorLabel", "surfaceTreatment", "variantNote"]);
  if (Object.keys(candidate).some((key) => !allowed.has(key))) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "料號資料包含不支援的欄位", 422);
  const itemKinds = new Set(["purchased", "manufactured"]);
  if (typeof candidate.partName !== "string" || !candidate.partName.trim() || !itemKinds.has(String(candidate.itemKind)) || typeof candidate.isUniversal !== "boolean") {
    throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "料號資料未通過欄位驗證", 422);
  }
  const nullable = (entry: unknown) => entry === null || entry === undefined ? null : typeof entry === "string" ? entry.trim() || null : null;
  return {
    partName: candidate.partName.trim(), itemKind: candidate.itemKind as PartChangePayload["itemKind"],
    customSpecification: nullable(candidate.customSpecification), isUniversal: candidate.isUniversal,
    materialCode: nullable(candidate.materialCode), materialLabel: nullable(candidate.materialLabel),
    colorCode: nullable(candidate.colorCode), colorLabel: nullable(candidate.colorLabel),
    surfaceTreatment: nullable(candidate.surfaceTreatment), variantNote: nullable(candidate.variantNote)
  };
}

/**
 * Normalizes the two controlled identity pairs without making the browser
 * carry hidden code fields while a user edits a label.  The formal payload is
 * the comparison baseline: an unchanged label keeps its code; a changed or
 * cleared label drops the old code.
 */
export function normalizePartChangePayload(value: unknown, formalBaseline?: PartChangePayload | null): PartChangePayload {
  const payload = validatePartChangePayload(value);
  const baseline = formalBaseline ? validatePartChangePayload(formalBaseline) : null;
  const normalizePair = (code: string | null, label: string | null, baseCode: string | null, baseLabel: string | null) => {
    if (!label) return { code: null, label: null };
    if (baseline && label === baseLabel) return { code: baseCode, label };
    return { code: null, label };
  };
  const material = normalizePair(payload.materialCode, payload.materialLabel, baseline?.materialCode ?? null, baseline?.materialLabel ?? null);
  const color = normalizePair(payload.colorCode, payload.colorLabel, baseline?.colorCode ?? null, baseline?.colorLabel ?? null);
  return { ...payload, materialCode: material.code, materialLabel: material.label, colorCode: color.code, colorLabel: color.label };
}

export function rowPayload(row: PartRow): PartChangePayload {
  return {
    partName: row.part_name, itemKind: row.item_kind, customSpecification: row.custom_specification,
    isUniversal: Boolean(row.is_universal),
    materialCode: row.material_code, materialLabel: row.material_label, colorCode: row.color_code,
    colorLabel: row.color_label, surfaceTreatment: row.surface_treatment, variantNote: row.variant_note
  };
}

// DEV-087 hashed the original master before variant attributes existed. Migration
// 052 removed the retired key from proposals only. Never replay it into a payload.
function matchesMigratedMaster(part: PartRow, hash: string) {
  const { partName, itemKind, customSpecification, isUniversal, ...attributes } = rowPayload(part);
  if (Object.values(attributes).some(value => value !== null)) return false;
  const original = { partName, itemKind, customSpecification, isUniversal };
  return hash === dev087RequestHash(original)
    || hash === dev087RequestHash({ ...original, bomUsagePolicy: "undecided" });
}

export class PartChangeWorkAsyncRepository {
  constructor(private readonly client: AsyncDatabaseClient) {}

  /**
   * Lock the complete Part/work scope before the handoff starts writing.
   * The caller must pass the server-derived exact Part ids; this method never
   * expands the target set from client input or part-number text.
   */
  async lockBatch(tx: AsyncDatabaseClient, input: { companyId: string; partIds: string[]; workIds?: string[] }) {
    const partIds = [...new Set(input.partIds.filter((id) => typeof id === "string" && id.trim()))].sort();
    const workIds = [...new Set((input.workIds ?? []).filter((id) => typeof id === "string" && id.trim()))].sort();
    if (partIds.length > 0) {
      const partParams: Record<string, unknown> = { companyId: input.companyId };
      const predicates = partIds.map((id, index) => {
        const key = `partId${index}`;
        partParams[key] = id;
        return `:${key}`;
      }).join(", ");
      const rows = await tx.query<{ id: string }>(
        `SELECT id FROM part_numbers WHERE company_id = :companyId AND id IN (${predicates}) ORDER BY id${tx.kind === "postgres" ? " FOR UPDATE" : ""}`,
        partParams
      );
      if (rows.length !== partIds.length) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號關聯範圍已變更，請重新載入。", 409);
    }
    if (workIds.length > 0) {
      const workParams: Record<string, unknown> = { companyId: input.companyId };
      const predicates = workIds.map((id, index) => {
        const key = `workId${index}`;
        workParams[key] = id;
        return `:${key}`;
      }).join(", ");
      const rows = await tx.query<{ id: string }>(
        `SELECT id FROM part_change_works WHERE company_id = :companyId AND id IN (${predicates}) ORDER BY id${tx.kind === "postgres" ? " FOR UPDATE" : ""}`,
        workParams
      );
      if (rows.length !== workIds.length) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號工作範圍已變更，請重新載入。", 409);
    }
    return { partIds, workIds };
  }

  /** Apply already-locked mutations through the same canonical create/update primitives. */
  async applyLockedBatch(tx: AsyncDatabaseClient, mutations: PartWorkBatchMutation[]) {
    const ordered = [...mutations].sort((left, right) => {
      const leftKey = left.kind === "create" ? left.partId : left.workId;
      const rightKey = right.kind === "create" ? right.partId : right.workId;
      return leftKey.localeCompare(rightKey);
    });
    const results: Array<{ kind: PartWorkBatchMutation["kind"]; partId: string; workId: string; rowVersion: number; payload: PartChangePayload }> = [];
    for (const mutation of ordered) {
      if (mutation.kind === "create") {
        const result = await this.create(tx, mutation);
        results.push({ kind: mutation.kind, partId: mutation.partId, workId: result.workId, rowVersion: result.rowVersion, payload: result.payload });
      } else {
        const work = await this.readWork(tx, mutation.companyId, mutation.workId, false);
        if (!work) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號工作已變更，請重新載入。", 409);
        const result = await this.update(tx, mutation);
        results.push({ kind: mutation.kind, partId: work.part_id, workId: result.workId, rowVersion: result.rowVersion, payload: result.payload });
      }
    }
    return results;
  }

  async readPart(client: AsyncDatabaseClient, companyId: string, partId: string, lock = false) {
    return client.queryOne<PartRow>(
      `SELECT part.id, part.company_id, part.part_name, part.item_kind, part.custom_specification, part.is_universal, part.updated_at, part.record_status,
              attributes.material_code, attributes.material_label, attributes.color_code, attributes.color_label, attributes.surface_treatment, attributes.variant_note
       FROM part_numbers part
       LEFT JOIN part_variant_attributes attributes ON attributes.part_number_id = part.id
       WHERE part.id = :partId AND part.company_id = :companyId${lock && client.kind === "postgres" ? " FOR UPDATE OF part" : ""}`,
      { companyId, partId }
    );
  }

  async readWork(client: AsyncDatabaseClient, companyId: string, workId: string, lock = false) {
    return client.queryOne<WorkRow>(
      `SELECT id, company_id, part_id, owner_user_id, proposed_payload, base_hash, base_formal_row_version,
              ${client.kind === "postgres" ? "lifecycle_intent" : "'edit' AS lifecycle_intent"}, row_version
       FROM part_change_works WHERE id = :workId AND company_id = :companyId${lock && client.kind === "postgres" ? " FOR UPDATE" : ""}`,
      { companyId, workId }
    );
  }

  async create(tx: AsyncDatabaseClient, input: { companyId: string; partId: string; ownerUserId: string; expectedFormalRowVersion: number; initialPayload?: PartChangePayload }) {
    const part = await this.readPart(tx, input.companyId, input.partId, true);
    if (!part) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "料號不存在", 404);
    const formal = await tx.queryOne<{ row_version: number }>(
      `SELECT row_version FROM canonical_workbench_states WHERE company_id = :companyId AND entity_type = 'part' AND canonical_entity_id = :partId AND data_layer = 'part_formal'${tx.kind === "postgres" ? " FOR UPDATE" : ""}`,
      input
    );
    if (!formal || Number(formal.row_version) !== input.expectedFormalRowVersion) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "重新讀取目前資料", 409);
    if (await tx.queryOne(`SELECT id FROM part_change_works WHERE company_id = :companyId AND part_id = :partId`, input)) {
      throw new CanonicalWorkbenchError("WORKBENCH_ACTIVE_WORK_EXISTS", "開啟既有工作資料", 409);
    }
    const formalPayload = rowPayload(part);
    const payload = input.initialPayload ? normalizePartChangePayload(input.initialPayload, formalPayload) : formalPayload;
    const workId = crypto.randomUUID();
    await tx.execute(
      `INSERT INTO part_change_works (id, company_id, part_id, owner_user_id, proposed_payload, base_formal_row_version, base_hash, row_version)
       VALUES (:id, :companyId, :partId, :ownerUserId, :payload, :baseVersion, :baseHash, 1)`,
      { id: workId, companyId: input.companyId, partId: input.partId, ownerUserId: input.ownerUserId, payload: JSON.stringify(payload), baseVersion: input.expectedFormalRowVersion, baseHash: dev087RequestHash(formalPayload) }
    );
    const stateId = crypto.randomUUID();
    await tx.execute(
      `INSERT INTO canonical_workbench_states (id, company_id, entity_type, canonical_entity_id, data_layer, work_id, handling, row_version)
       VALUES (:id, :companyId, 'part', :partId, 'part_work', :workId, 'owner', 1)`,
      { id: stateId, companyId: input.companyId, partId: input.partId, workId }
    );
    return { workId, rowId: stateId, rowVersion: 1, payload };
  }

  async stageAttachmentChange(tx: AsyncDatabaseClient, input: { companyId: string; workId: string; actorId: string; canEditNonOwned?: boolean; attachmentId: string; reason: string; kind: "delete" | "restore" | "add" }) {
    const work = await this.readWork(tx, input.companyId, input.workId, true);
    if (!work || (work.owner_user_id !== input.actorId && !input.canEditNonOwned)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "只有工作負責人可以修改附件", 403);
    const part = await this.readPart(tx, input.companyId, work.part_id, true);
    if (!part || !["Active", "Released"].includes(part.record_status)) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號狀態已變更", 409);
    const { fields, removals, restorations, additions, previewChange, relationChange } = splitPartWorkPayload(work.proposed_payload);
    const next = { previewChange, relationChange, additions: additions.filter(entry => entry.id !== input.attachmentId), removals: removals.filter(entry => entry.id !== input.attachmentId),
      restorations: restorations.filter(entry => entry.id !== input.attachmentId) };
    if (input.kind === "add") {
      next.additions.push(await readProposedPartAttachment(tx, input.companyId, work.part_id, work.id, input.attachmentId));
    } else if (input.kind === "delete") {
      const file = await readRemovablePartAttachment(tx, input.companyId, work.part_id, input.attachmentId);
      next.removals.push({ ...file, reason: input.reason });
    } else {
      const file = await readRestorablePartAttachment(tx, input.companyId, work.part_id, input.attachmentId, work.id);
      next.restorations.push({ ...file, reason: input.reason });
    }
    const result = await this.update(tx, { companyId: input.companyId, workId: work.id,
      expectedRowVersion: Number(work.row_version), payload: validatePartChangePayload(fields) }, next);
    return { staged: true as const, workId: work.id, rowVersion: result.rowVersion };
  }

  async stagePreviewChange(tx: AsyncDatabaseClient, input: {companyId: string; actorId: string; canEditNonOwned?: boolean; workId: string; expectedWorkVersion: number | null; change: PartPreviewChange}) {
    const work = await this.readWork(tx, input.companyId, input.workId, true);
    if (!work || (work.owner_user_id !== input.actorId && !input.canEditNonOwned)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "只有工作負責人可以修改預覽圖", 403);
    const current = splitPartWorkPayload(work.proposed_payload);
    if ((current.previewChange || input.expectedWorkVersion !== null) && Number(work.row_version) !== input.expectedWorkVersion) {
      throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "待核准預覽已變更，請重新載入", 409);
    }
    await assertPartPreviewVersion(tx, input.companyId, work.part_id, input.change.baseVersion);
    const previous = current.previewChange?.fileAssetId;
    const additions = current.additions.filter(file => file.id !== previous);
    if (input.change.fileAssetId) {
      additions.push(await readProposedPartAttachment(tx, input.companyId, work.part_id, work.id, input.change.fileAssetId, input.change.fileAssetId));
    }
    if (previous && previous !== input.change.fileAssetId) {
      await tx.execute(`UPDATE file_assets SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = :previous AND linked_entity_type = 'part_change_work' AND linked_entity_id = :workId AND deleted_at IS NULL`, { previous, workId: work.id });
    }
    const result = await this.update(tx, { companyId: input.companyId, workId: work.id, expectedRowVersion: Number(work.row_version),
      payload: validatePartChangePayload(current.fields) }, { ...current, additions, previewChange: input.change });
    return { workId: work.id, rowVersion: result.rowVersion };
  }

  async stageRelationChange(tx: AsyncDatabaseClient, input: { companyId: string; actorId: string; workId: string; canEditNonOwned?: boolean; sharedWorkId?: string; change: PartRelationChange }) {
    const work = await this.readWork(tx, input.companyId, input.workId, true);
    if (!work || (work.owner_user_id !== input.actorId && !input.canEditNonOwned)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "沒有修改料號關聯的權限", 403);
    const current = splitPartWorkPayload(work.proposed_payload);
    if (current.relationChange && work.owner_user_id !== input.actorId && work.id !== input.sharedWorkId) {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "此料號已有待發行的關聯修改，請從該料號的編輯頁核對。", 409);
    }
    const change = { ...input.change, baseline: current.relationChange?.baseline ?? input.change.baseline };
    await validatePartRelationBasis(tx, input.companyId, work.part_id, change);
    return this.update(tx, { companyId: input.companyId, workId: work.id, expectedRowVersion: Number(work.row_version),
      payload: validatePartChangePayload(current.fields) }, { ...current, relationChange: change });
  }

  async update(tx: AsyncDatabaseClient, input: { companyId: string; workId: string; expectedRowVersion: number; payload: PartChangePayload; lifecycleIntent?: "edit" | "first_release" }, changes?: PartAttachmentChanges) {
    const work = await this.readWork(tx, input.companyId, input.workId, true);
    if (!work || Number(work.row_version) !== input.expectedRowVersion) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "重新讀取目前資料", 409);
    const part = await this.readPart(tx, input.companyId, work.part_id, true);
    if (!part) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "料號資料已不存在，請重新載入", 409);
    const payload = normalizePartChangePayload(input.payload, rowPayload(part));
    const previous = splitPartWorkPayload(work.proposed_payload);
    const clearedFields = trackClearedFields(previous.fields, payload, previous.clearedFields);
    const lifecycleIntent = input.lifecycleIntent ?? work.lifecycle_intent ?? "edit";
    if (lifecycleIntent === "first_release" && (tx.kind !== "postgres" || part.record_status !== "Draft")) {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "只有未發行料號可申請首次發行", 409);
    }
    const state = await tx.queryOne<{ handling: string }>(
      `SELECT handling FROM canonical_workbench_states WHERE company_id = :companyId AND work_id = :workId${tx.kind === "postgres" ? " FOR UPDATE" : ""}`,
      input
    );
    if (state?.handling !== "owner") throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "目前資料不可編輯", 409);
    await tx.execute(
      `UPDATE part_change_works SET proposed_payload = :payload, ${tx.kind === "postgres" ? "lifecycle_intent = :lifecycleIntent," : ""} row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = :workId AND company_id = :companyId AND row_version = :expectedRowVersion`,
      { ...input, lifecycleIntent, payload: JSON.stringify(withPartAttachmentChanges(payload, { ...(changes ?? previous), clearedFields })) }
    );
    await tx.execute(
      `UPDATE canonical_workbench_states SET row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE company_id = :companyId AND work_id = :workId`, input
    );
    return { workId: input.workId, rowVersion: input.expectedRowVersion + 1, payload, lifecycleIntent };
  }

  async cancel(tx: AsyncDatabaseClient, input: { companyId: string; workId: string; expectedRowVersion: number }) {
    const work = await this.readWork(tx, input.companyId, input.workId, true);
    if (!work || Number(work.row_version) !== input.expectedRowVersion) throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "重新讀取目前資料", 409);
    const state = await tx.queryOne<{ handling: string }>(`SELECT handling FROM canonical_workbench_states WHERE company_id = :companyId AND work_id = :workId${tx.kind === "postgres" ? " FOR UPDATE" : ""}`, input);
    if (state?.handling !== "owner") throw new CanonicalWorkbenchError("WORKBENCH_ROW_VERSION_CONFLICT", "目前資料不可取消", 409);
    if (tx.kind === "postgres" && splitPartWorkPayload(work.proposed_payload).additions.length) {
      await tx.execute(`UPDATE file_assets SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE linked_entity_type = 'part_change_work' AND linked_entity_id = :workId AND deleted_at IS NULL`, input);
    }
    await tx.execute(`DELETE FROM canonical_workbench_states WHERE company_id = :companyId AND work_id = :workId`, input);
    await tx.execute(`DELETE FROM part_change_works WHERE company_id = :companyId AND id = :workId`, input);
    return { cancelled: true };
  }

  /** Freeze the actual formal/master source; a navigation anchor alone is never a release. */
  async readLifecycleBasis(tx: AsyncDatabaseClient, companyId: string, work: WorkRow,
    phase: "inspect" | "submit" | "verify" = "verify"): Promise<ReviewPackageLifecycleBasis> {
    const lock = phase !== "inspect";
    const part = await this.readPart(tx, companyId, work.part_id, lock);
    const formal = await tx.queryOne<{ row_version: number }>(
      `SELECT row_version FROM canonical_workbench_states WHERE company_id = :companyId
       AND entity_type = 'part' AND canonical_entity_id = :partId AND data_layer = 'part_formal'${lock && tx.kind === "postgres" ? " FOR UPDATE" : ""}`,
      { companyId, partId: work.part_id });
    const drift = () => new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "正式資料已改變，請重新核對後送審", 409);
    if (!part || work.company_id !== companyId) throw drift();
    const intent = work.lifecycle_intent ?? "edit";
    if (!["edit", "first_release"].includes(intent)
      || intent === "first_release" && part.record_status !== "Draft") {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "目前料號狀態不可發行或修改", 409);
    }
    const hash = dev087RequestHash(rowPayload(part));
    if (!formal) {
      if (phase === "verify" || tx.kind !== "postgres" || work.base_formal_row_version !== null
        || part.record_status !== "Draft" || !matchesMigratedMaster(part, work.base_hash)) throw drift();
      // Only bind a navigation anchor inside the review transaction. Inspection
      // predicts the same starting version without publishing or writing anything.
      if (phase === "submit") {
        if (tx.transactionScope !== "postgres") throw drift();
        const anchor = await tx.queryOne(`INSERT INTO canonical_workbench_states
          (id, company_id, entity_type, canonical_entity_id, data_layer, handling, row_version)
          VALUES (:id, :companyId, 'part', :partId, 'part_formal', 'none', 1)
          ON CONFLICT DO NOTHING RETURNING id`, { id: crypto.randomUUID(), companyId, partId: work.part_id });
        if (!anchor) throw drift();
        const bound = await tx.queryOne(`UPDATE part_change_works SET base_formal_row_version=1, base_hash=:hash
          WHERE company_id=:companyId AND id=:id AND part_id=:partId AND row_version=:version
          AND base_formal_row_version IS NULL AND base_hash=:previous RETURNING id`,
          { hash, companyId, id: work.id, partId: work.part_id, version: work.row_version, previous: work.base_hash });
        if (!bound) throw drift();
      }
    } else if (Number(formal.row_version) !== Number(work.base_formal_row_version) || hash !== work.base_hash) throw drift();
    return { intent, masterId: work.part_id, masterStatus: part.record_status,
      masterHash: dev087RequestHash({ partId: work.part_id, recordStatus: part.record_status, payload: rowPayload(part) }),
      formalRowVersion: formal ? Number(formal.row_version) : 1 };
  }

  async formalize(tx: AsyncDatabaseClient, input: { companyId: string; work: WorkRow; reviewCycleId: string;
    expectedWorkRowVersion?: number;
    lifecycle?: ReviewPackageLifecycleBasis;
    approval?: { requestId: string; packageHash: string; reviewerPrincipalId: string; reviewerProfileId: string } }) {
    if (input.lifecycle && input.expectedWorkRowVersion === undefined) {
      throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "審核包缺少工作版本，請退回修改後重新送審", 409);
    }
    if (input.expectedWorkRowVersion !== undefined && Number(input.work.row_version) !== input.expectedWorkRowVersion) {
      throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "工作版本已改變，請退回修改後重新送審", 409);
    }
    const part = await this.readPart(tx, input.companyId, input.work.part_id, true);
    if (!part) throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "資料已改變，請退回修改後重新送審", 409);
    if (!input.lifecycle && input.work.lifecycle_intent === "first_release") {
      throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "發行意圖未納入審核快照", 409);
    }
    if (input.lifecycle) {
      const current = await this.readLifecycleBasis(tx, input.companyId, input.work);
      if (dev087RequestHash(current) !== dev087RequestHash(input.lifecycle)) {
        throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "正式資料或發行基準已改變，請退回修改", 409);
      }
      if (input.lifecycle.intent === "first_release" && (!input.approval || tx.kind !== "postgres")) {
        throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "發行核准證據不完整", 409);
      }
    }
    const before = rowPayload(part);
    const { fields, clearedFields, removals, restorations, additions, previewChange, relationChange } = splitPartWorkPayload(input.work.proposed_payload);
    const after = validatePartChangePayload(fields);
    if (removals.length || restorations.length || additions.length || previewChange) {
      if (!input.approval || input.lifecycle?.intent !== "edit" || tx.kind !== "postgres") {
        throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "缺少附件變更的核准紀錄", 409);
      }
      await applyPartAttachmentRemovals(tx, input.companyId, input.work.part_id, input.work.owner_user_id, removals);
      await applyPartAttachmentRestorations(tx, input.companyId, input.work.part_id, input.work.id, restorations);
      await validatePartAttachmentAdditions(tx, input.companyId, input.work.part_id, input.work.id, additions, previewChange);
      for (const file of additions) {
        await tx.execute(`UPDATE file_assets SET linked_entity_type = 'part_number', linked_entity_id = :partId, updated_at = CURRENT_TIMESTAMP
          WHERE id = :id AND linked_entity_type = 'part_change_work' AND linked_entity_id = :workId AND deleted_at IS NULL`,
          { id: file.id, workId: input.work.id, partId: input.work.part_id });
      }
      if (previewChange) {
        const settings = new PdmPartPreviewAsyncRepository(tx);
        const part = { companyId: input.companyId, partId: input.work.part_id, actorId: input.work.owner_user_id };
        if (previewChange.fileAssetId) await settings.setCustom({ ...part, fileAssetId: previewChange.fileAssetId });
        else await settings.resetAuto(part);
      }
    }
    if (relationChange) {
      if (!input.approval || input.lifecycle?.intent !== "edit" || tx.kind !== "postgres") {
        throw new CanonicalWorkbenchError("WORKBENCH_REVIEW_PACKAGE_INVALID", "缺少關聯變更的核准紀錄", 409);
      }
      await applyPartRelationChange(tx, input.companyId, input.work.part_id, input.work.owner_user_id, relationChange);
    }
    const approvedPayload = withPartAttachmentChanges(after, { clearedFields, removals, restorations, additions, previewChange, relationChange });
    const snapshotId = crypto.randomUUID();
    const approvalContext = input.lifecycle ? { version: 1, reviewCycleId: input.reviewCycleId,
      ...input.approval, lifecycle: input.lifecycle,
      formalRowVersionAfter: Number(input.lifecycle.formalRowVersion) + 1,
      recordStatusAfter: input.lifecycle.intent === "first_release" ? "Released" : part.record_status } : null;
    const contentHash = dev087RequestHash({ reviewCycleId: input.reviewCycleId, before, after: approvedPayload,
      ...(approvalContext ? { approvalContext } : {}) });
    await tx.execute(
      `INSERT INTO part_approved_change_snapshots (id, company_id, part_id, before_payload, after_payload, content_hash, formalized_at${tx.kind === "postgres" ? ", approval_context" : ""})
       VALUES (:id, :companyId, :partId, :beforePayload, :afterPayload, :contentHash, CURRENT_TIMESTAMP${tx.kind === "postgres" ? ", :approvalContext" : ""})`,
      { id: snapshotId, companyId: input.companyId, partId: input.work.part_id, beforePayload: JSON.stringify(before), afterPayload: JSON.stringify(approvedPayload), contentHash, approvalContext: approvalContext ? JSON.stringify(approvalContext) : null }
    );
    await tx.execute(
      `UPDATE part_numbers SET part_name = :partName, item_kind = :itemKind, custom_specification = :customSpecification,
         is_universal = :isUniversal, ${input.lifecycle?.intent === "first_release" ? "record_status = 'Released'," : ""} updated_at = CURRENT_TIMESTAMP
       WHERE id = :partId AND company_id = :companyId`,
      { companyId: input.companyId, partId: input.work.part_id, ...after, isUniversal: after.isUniversal ? 1 : 0 }
    );
    await tx.execute(
      `INSERT INTO part_variant_attributes (id, part_number_id, material_code, material_label, color_code, color_label, surface_treatment, variant_note, updated_by)
       VALUES (:id, :partId, :materialCode, :materialLabel, :colorCode, :colorLabel, :surfaceTreatment, :variantNote, :updatedBy)
       ON CONFLICT (part_number_id) DO UPDATE SET material_code = excluded.material_code, material_label = excluded.material_label,
         color_code = excluded.color_code, color_label = excluded.color_label, surface_treatment = excluded.surface_treatment,
         variant_note = excluded.variant_note, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`,
      { id: crypto.randomUUID(), partId: input.work.part_id, updatedBy: input.work.owner_user_id, ...after }
    );
    // Initial migrated Parts can legitimately start with part_work only. The
    // approval transaction must create the formal navigation anchor before it
    // removes the work anchor, or the Part remains in relations but disappears
    // from the canonical list/detail projection.
    await tx.execute(
      `INSERT INTO canonical_workbench_states
         (id, company_id, entity_type, canonical_entity_id, data_layer, handling, row_version)
       VALUES (:id, :companyId, 'part', :partId, 'part_formal', 'none', 1)
       ON CONFLICT DO NOTHING`,
      { id: crypto.randomUUID(), companyId: input.companyId, partId: input.work.part_id }
    );
    const formalState = await tx.queryOne<{ id: string }>(
      `SELECT id FROM canonical_workbench_states
       WHERE company_id = :companyId AND entity_type = 'part'
         AND canonical_entity_id = :partId AND data_layer = 'part_formal'`,
      { companyId: input.companyId, partId: input.work.part_id }
    );
    if (!formalState) {
      throw new CanonicalWorkbenchError("WORKBENCH_AUTHORITY_MISMATCH", "核准後資料狀態未完成，請稍後再試", 503);
    }
    await tx.execute(`DELETE FROM canonical_workbench_states WHERE company_id = :companyId AND work_id = :workId`, { companyId: input.companyId, workId: input.work.id });
    if (input.expectedWorkRowVersion !== undefined) {
      const removed = await tx.query<{ id: string }>(`DELETE FROM part_change_works
        WHERE company_id = :companyId AND id = :workId AND row_version = :expectedWorkRowVersion RETURNING id`,
      { companyId: input.companyId, workId: input.work.id, expectedWorkRowVersion: input.expectedWorkRowVersion });
      if (removed.length !== 1 || removed[0].id !== input.work.id) {
        throw new CanonicalWorkbenchError("WORKBENCH_SNAPSHOT_DRIFT", "工作版本已改變，請退回修改後重新送審", 409);
      }
    } else {
      await tx.execute(`DELETE FROM part_change_works WHERE company_id = :companyId AND id = :workId`, { companyId: input.companyId, workId: input.work.id });
    }
    await tx.execute(
      `UPDATE canonical_workbench_states SET row_version = row_version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = :formalStateId AND company_id = :companyId`,
      { formalStateId: formalState.id, companyId: input.companyId }
    );
    const postcondition = await tx.queryOne<{ formal_count: number | string; work_count: number | string }>(
      `SELECT
         (SELECT COUNT(*) FROM canonical_workbench_states
           WHERE company_id = :companyId AND entity_type = 'part'
             AND canonical_entity_id = :partId AND data_layer = 'part_formal') AS formal_count,
         (SELECT COUNT(*) FROM canonical_workbench_states
           WHERE company_id = :companyId AND entity_type = 'part'
             AND canonical_entity_id = :partId AND data_layer = 'part_work') AS work_count`,
      { companyId: input.companyId, partId: input.work.part_id }
    );
    if (Number(postcondition?.formal_count ?? 0) !== 1 || Number(postcondition?.work_count ?? 0) !== 0) {
      throw new CanonicalWorkbenchError("WORKBENCH_AUTHORITY_MISMATCH", "核准後資料狀態未完成，請稍後再試", 503);
    }
    return { snapshotId, partId: input.work.part_id };
  }
}
