import { normalizeAssemblyQuantity } from "@/lib/bom-quantity";

export type BomPart = { partId: string; number: string; name: string; status: string };
export type BomLine = {
  id: string; parentId: string | null; partId: string | null; number: string | null; name: string;
  partStatus: string | null; quantity: string | null; unit: string;
  included: boolean | null; origin: "manual" | "cad"; sourceKey: string | null;
};
export type BomCadCandidate = Omit<BomLine, "id" | "parentId" | "origin" | "sourceKey"> & {
  key: string; parentKey: string | null; matchBasis?: "confirmed_reference";
  sourceKind?: "drawing" | "part_attachment" | "shared_model";
};
export type BomCadMaterialField = "parentKey" | "partId" | "quantity" | "unit" | "included";
export type BomCadSource = {
  packageId: string; analysisId: string; drawingId: string; revisionId: string; revisionLabel: string; workId?: string;
  configuration: string; selectionVersion: number; draftVersion: number;
  archiveSha256: string; analysisDigest: string; mainEntryKey: string; candidates: BomCadCandidate[];
  legacy?: { sourceId: string; sourceVersion: number; contentHash: string };
  reviewRequired?: { key: string; before: BomCadCandidate | null; fields: BomCadMaterialField[]; reason: string;
    previousManual?: { quantity: string | null; unit: string } }[];
};
export type BomCadDecision = {
  key: string; fingerprint: string; decision: "adopt" | "keep";
  /** Last explicitly reviewed CAD content, including absence. The opening source stays fixed. */
  candidate: BomCadCandidate | null;
  source: Omit<BomCadSource, "candidates">;
  previousManual?: { quantity: string | null; unit: string };
};
export type BomPayload = {
  version: 1; mother: BomPart; lines: BomLine[]; noChildrenConfirmed: boolean;
  source: BomCadSource | null; sourceDecisions: BomCadDecision[];
  /** Frozen only on submission; null means the current CAD could not be read.
   * Later CAD changes do not invalidate this submitted BOM. */
  cadAtSubmission?: BomCadSource | null;
  childBomVersions?: Record<string, { bomId: string; revisionId: string; label: string } | null>;
};
export type BomPurpose = "research" | "formal";
export type BomViewSelector = { kind: "work" | "revision" | "review"; id: string };
export type BomView = {
  autoFilledLineIds?: string[];
  bomId: string; selector: BomViewSelector; label: string; status: string; rowVersion: number | null;
  payload: BomPayload; readonly: boolean; openingRevisionId: string | null;
  workKind?: "draft" | "correction"; reviewId?: string; reviewAttempt?: number; purpose?: BomPurpose;
  review?: BomReviewDetails;
  currentPartLinks?: Record<string, string>;
  latestChildVersions?: Record<string, {bomId:string; revisionId:string; label:string}>;
  rights: { edit: boolean; create: boolean; submit: boolean; review: boolean; publish: boolean };
};
export type BomReviewDetails = {
  rowVersion: number; currentAttempt: number; editableWorkId: string | null; sourceRevisionId: string | null;
  attempts: { attempt: number; created_at: string; actor_name: string }[];
  opinions: { event_type: string; detail: unknown; created_at: string; actor_name: string }[];
  comparison: BomPayload | null; currentParts: BomPart[];
  formalComparison?: {label:string; selected:boolean};
  cadAfterSubmission: { available: boolean; changes: { key: string; lineId: string | null; before: BomCadCandidate | null; after: BomCadCandidate | null }[] };
};
export type BomIssue = { lineId: string | null; field: string; message: string };
export type BomListRow = { selector: BomViewSelector; label: string; status: string; readonly: boolean };
export type BomListGroup = { bomId: string; mother: BomPart; rows: BomListRow[]; reviews: BomListRow[] };

export function bomVersionLabel(major: number, minor: number) { return minor === 0 ? String(major) : `${major}.${minor}`; }
export function bomStatusLabel(status: string) {
  const labels: Record<string, string> = { editing: "草稿", reviewing: "審核中", returned: "已退回", withdrawn: "已撤回",
    research: "已發行研發版", formal: "已發行正式版", retained: "已保留", cancelled: "已取消", released: "已發行" };
  return labels[status] ?? status;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("BOM_PAYLOAD_INVALID");
  return value as Record<string, unknown>;
}
function text(value: unknown, max = 2000): string {
  if (typeof value !== "string" || value.length > max) throw new Error("BOM_PAYLOAD_INVALID");
  return value.trim();
}
function id(value: unknown): string {
  const result = text(value, 200);
  if (!result || /[\p{Cc}]/u.test(result)) throw new Error("BOM_PAYLOAD_INVALID");
  return result;
}
/** Only editable fields cross the browser boundary. Mother, mapped part labels,
 * CAD source and its decisions are always supplied by their owning server command. */
export function parseBomLineEdits(value: unknown): BomLine[] {
  if (!Array.isArray(value) || value.length > 10000) throw new Error("BOM_PAYLOAD_INVALID");
  const ids = new Set<string>();
  const result = value.map(entry => {
    const row = record(entry), lineId = id(row.id);
    if (ids.has(lineId)) throw new Error("BOM_LINE_ID_DUPLICATE");
    ids.add(lineId);
    if (![true, false, null].includes(row.included as boolean | null) || !["cad", "manual"].includes(String(row.origin))) throw new Error("BOM_PAYLOAD_INVALID");
    return { id: lineId, parentId: row.parentId == null ? null : id(row.parentId), partId: row.partId == null || row.partId === "" ? null : id(row.partId),
      number: null, name: text(row.name), partStatus: null,
      quantity: row.quantity == null || row.quantity === "" ? null : normalizeAssemblyQuantity(row.quantity), unit: text(row.unit, 80),
      included: row.included as boolean | null, origin: row.origin as "manual" | "cad", sourceKey: row.sourceKey == null ? null : id(row.sourceKey) };
  });
  const byId = new Map(result.map(row => [row.id, row]));
  for (const row of result) {
    const visited = new Set([row.id]); let parent = row.parentId;
    while (parent && byId.has(parent)) {
      if (visited.has(parent) || visited.size > 256) throw new Error("BOM_TREE_CYCLE");
      visited.add(parent); parent = byId.get(parent)!.parentId;
    }
  }
  return result;
}

/** Exclusion applies to its subtree. Orphaned manual rows remain visible and
 * editable, but must be reattached before they can enter a submitted BOM. */
export function effectiveBomLines(lines: readonly BomLine[]) {
  const byId = new Map(lines.map(row => [row.id, row]));
  return lines.filter(row => {
    if (row.included === false) return false;
    let parent = row.parentId, depth = 0;
    while (parent) {
      const node = byId.get(parent);
      if (!node) break;
      if (node.included === false || depth++ > 256) return false;
      parent = node.parentId;
    }
    return true;
  });
}

export function bomSubmissionIssues(payload: BomPayload, purpose: BomPurpose, joint: ReadonlySet<string> = new Set()): BomIssue[] {
  const issues: BomIssue[] = [], live = effectiveBomLines(payload.lines), all = new Map(payload.lines.map(row => [row.id, row]));
  const released = (status: string | null) => status === "Released" || status === "Active";
  if (payload.mother.status === "Obsolete") issues.push({ lineId: null, field: "mother", message: "母件料號已作廢" });
  if (purpose === "formal" && !released(payload.mother.status) && !(payload.mother.status === "Draft" && joint.has(payload.mother.partId))) issues.push({ lineId: null, field: "mother", message: "母件料號尚未發行" });
  for (const line of live) {
    if (line.included === null) issues.push({ lineId: line.id, field: "included", message: "請決定是否納入用料" });
    if (!line.partId) issues.push({ lineId: line.id, field: "partId", message: "待指定料號" });
    else if (line.partStatus === "Obsolete") issues.push({ lineId: line.id, field: "partId", message: "料號已失效，請重新指定" });
    else if (purpose === "formal" && !released(line.partStatus) && !(line.partStatus === "Draft" && joint.has(line.partId))) issues.push({ lineId: line.id, field: "partId", message: "料號尚未發行" });
    try { if (!normalizeAssemblyQuantity(line.quantity)) issues.push({ lineId: line.id, field: "quantity", message: "請填正用量" }); }
    catch { issues.push({ lineId: line.id, field: "quantity", message: "用量須為正十進位數" }); }
    if (!line.unit) issues.push({ lineId: line.id, field: "unit", message: "請填單位" });
    if (line.parentId && !all.has(line.parentId)) issues.push({ lineId: line.id, field: "parentId", message: "原父件已移除，請重新指定父件" });
    if (line.partId === payload.mother.partId) issues.push({ lineId: line.id, field: "partId", message: "母件不能作為自己的下階用料" });
    let parent = line.parentId;
    while (parent && all.has(parent)) {
      const node = all.get(parent)!;
      if (line.partId && node.partId === line.partId) { issues.push({ lineId: line.id, field: "partId", message: "同一路徑不可重複引用相同料號" }); break; }
      parent = node.parentId;
    }
  }
  if (purpose === "formal" && live.length === 0 && !payload.noChildrenConfirmed) issues.push({ lineId: null, field: "noChildrenConfirmed", message: "請確認本母件無下階用料" });
  if (purpose === "formal" && live.length > 0 && payload.noChildrenConfirmed) issues.push({ lineId: null, field: "noChildrenConfirmed", message: "已有納入用料，請取消無下階用料的確認" });
  return issues;
}

export type BomLineDifference = { id: string; before: BomLine | null; after: BomLine | null; parentId: string | null };
export function compareBomLines(before: readonly BomLine[], after: readonly BomLine[]): BomLineDifference[] {
  const left = new Map(before.map(row => [row.id, row])), right = new Map(after.map(row => [row.id, row]));
  const fields = ["parentId", "partId", "name", "quantity", "unit", "included"] as const;
  return [...new Set([...left.keys(), ...right.keys()])].flatMap(id => {
    const before = left.get(id) ?? null, after = right.get(id) ?? null;
    if (before && after && fields.every(key => (before[key] ?? null) === (after[key] ?? null))) return [];
    return [{ id, before, after, parentId: after?.parentId ?? before?.parentId ?? null }];
  });
}
