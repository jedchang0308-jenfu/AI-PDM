import { normalizeAssemblyQuantity } from "@/lib/bom-quantity";
import { effectiveBomLines } from "./contract";
import type { BomCadCandidate, BomCadDecision, BomCadSource, BomLine, BomPayload, BomCadMaterialField } from "@/lib/independent-bom/contract";

type MaterialField = BomCadMaterialField;
const materialFields: MaterialField[] = ["parentKey", "partId", "quantity", "unit", "included"];
const quantity = (value: string | null) => value === null ? null : normalizeAssemblyQuantity(value);
export function cadMaterialFingerprint(candidate: BomCadCandidate | null): string {
  return candidate ? JSON.stringify([candidate.parentKey, candidate.partId, quantity(candidate.quantity), candidate.unit, candidate.included]) : "null";
}
export function cadSourceIdentity(source: BomCadSource) {
  const { candidates: _candidates, ...identity } = source;
  return identity;
}

/** Preview automatic reference decisions without changing the opening CAD
 * snapshot or adding any rows. Only an ordinary save can persist them. */
export function fillPendingReferenceLines(payload: BomPayload, current: BomCadSource) {
  const source = payload.source;
  const autoFilledLineIds: string[] = [];
  if (!source || payload.noChildrenConfirmed ||
      source.packageId !== current.packageId || source.revisionId !== current.revisionId ||
      source.analysisId !== current.analysisId || source.selectionVersion !== current.selectionVersion ||
      source.mainEntryKey !== current.mainEntryKey || source.configuration !== current.configuration ||
      source.archiveSha256 !== current.archiveSha256 ||
      !payload.lines.some(line => line.origin === "cad" && line.sourceKey && !line.partId) ||
      (source.legacy ? source.draftVersion !== current.draftVersion : source.analysisDigest !== current.analysisDigest)) {
    return { payload, autoFilledLineIds };
  }
  const before = new Map(source.candidates.map(row => [row.key, row]));
  const latest = new Map(current.candidates.map(row => [row.key, row]));
  const decisions = [...payload.sourceDecisions];
  const resolved = new Set([...decisions, ...(source.reviewRequired ?? [])].map(item => item.key));
  const active = new Set(effectiveBomLines(payload.lines));
  const byId = new Map(payload.lines.map(line => [line.id, line]));
  const lines = payload.lines.map(line => {
    if (line.origin !== "cad" || !line.sourceKey || line.partId || !active.has(line) || resolved.has(line.sourceKey)) return line;
    const old = before.get(line.sourceKey), row = latest.get(line.sourceKey);
    if (!old || old.partId || old.included === false || row?.matchBasis !== "confirmed_reference" ||
        !row.partId || row.included !== true || row.parentKey !== old.parentKey ||
        (line.parentId ? byId.get(line.parentId)?.sourceKey : null) !== row.parentKey) return line;
    autoFilledLineIds.push(line.id);
    decisions.push({ key: row.key, decision: "adopt", candidate: row,
      fingerprint: cadMaterialFingerprint(row), source: cadSourceIdentity(current) });
    return { ...line, partId: row.partId, number: row.number, name: row.name, partStatus: row.partStatus, included: true };
  });
  return { payload: autoFilledLineIds.length ? { ...payload, lines, sourceDecisions: decisions } : payload, autoFilledLineIds };
}
export type BomCadDifference = {
  key: string; before: BomCadCandidate | null; after: BomCadCandidate | null;
  line: BomLine | null; fields: MaterialField[]; reason?: string;
};
function indexedCandidates(source: BomCadSource) {
  const rows = new Map(source.candidates.map(row => [row.key, row]));
  if (rows.size !== source.candidates.length || rows.size > 10000) throw new Error("BOM_CAD_SOURCE_INVALID");
  for (const row of rows.values()) {
    const seen = new Set<string>([row.key]); let parent = row.parentKey;
    while (parent !== null) {
      if (!rows.has(parent) || seen.has(parent) || seen.size > 256) throw new Error("BOM_CAD_SOURCE_INVALID");
      seen.add(parent); parent = rows.get(parent)!.parentKey;
    }
  }
  return rows;
}

/** Metadata/name/status changes do not constitute a change in model materials.
 * Compare against the last reviewed value, not always the original import. */
export function compareBomCad(payload: BomPayload, latest: BomCadSource): BomCadDifference[] {
  if (!payload.source) return [];
  if (latest.configuration !== payload.source.configuration) throw new Error("BOM_CAD_CONFIGURATION_MISMATCH");
  const original = indexedCandidates(payload.source), next = indexedCandidates(latest);
  const decisions = new Map(payload.sourceDecisions.map(decision => [decision.key, decision]));
  const required = new Map((payload.source.reviewRequired ?? []).map(row => [row.key, row]));
  const lines = new Map(payload.lines.filter(line => line.sourceKey).map(line => [line.sourceKey!, line]));
  return [...new Set([...original.keys(), ...decisions.keys(), ...next.keys()])].flatMap(key => {
    const decision = decisions.get(key);
    const pending = decision ? undefined : required.get(key);
    const before = decision && Object.hasOwn(decision, "candidate") ? decision.candidate : pending ? pending.before : original.get(key) ?? null;
    const after = next.get(key) ?? null;
    if (!pending && cadMaterialFingerprint(before) === cadMaterialFingerprint(after)) return [];
    return [{ key, before, after, line: lines.get(key) ?? null,
      reason: pending?.reason,
      fields: materialFields.filter(field => pending?.fields.includes(field) || (field === "quantity" ? quantity(before?.quantity ?? null) : before?.[field]) !==
        (field === "quantity" ? quantity(after?.quantity ?? null) : after?.[field])) }];
  });
}

export type BomCadImportChoice = { key: string; selected: boolean; duplicateLineId: string | null };
/** Same part under another direct parent is a separate use. A same-parent manual
 * use is suggested as an anchor, never silently counted a second time. */
export function planBomCadImport(payload: BomPayload, source: BomCadSource): BomCadImportChoice[] {
  const candidates = indexedCandidates(source), anchors = new Map<string, string | null>(), choices: BomCadImportChoice[] = [];
  const visit = (row: BomCadCandidate): string | null => {
    if (anchors.has(row.key)) return anchors.get(row.key)!;
    const parentId = row.parentKey ? visit(candidates.get(row.parentKey)!) : null;
    const duplicate = row.partId ? payload.lines.find(line => line.origin === "manual" && line.partId === row.partId && line.parentId === parentId) : undefined;
    const anchor = duplicate?.id ?? `cad:${row.key}`;
    anchors.set(row.key, anchor); choices.push({ key: row.key, selected: !duplicate, duplicateLineId: duplicate?.id ?? null });
    return anchor;
  };
  for (const row of candidates.values()) visit(row);
  return choices;
}
function candidateLine(row: BomCadCandidate, id: string, parentId: string | null): BomLine {
  const { key, parentKey: _parentKey, ...values } = row;
  return { ...values, quantity: quantity(values.quantity), id, parentId, origin: "cad", sourceKey: key };
}
export function importBomCad(payload: BomPayload, source: BomCadSource, selectedKeys: readonly string[], idForKey: (key: string) => string): BomPayload {
  if (payload.source) throw new Error("BOM_CAD_ALREADY_IMPORTED");
  const candidates = indexedCandidates(source), selected = new Set(selectedKeys);
  if (selected.size !== selectedKeys.length || [...selected].some(key => !candidates.has(key))) throw new Error("BOM_CAD_SELECTION_INVALID");
  const anchors = new Map<string, string | null>(), added: BomLine[] = [];
  const visit = (key: string): string | null => {
    if (anchors.has(key)) return anchors.get(key)!;
    const row = candidates.get(key)!, parentId = row.parentKey ? visit(row.parentKey) : null;
    // The parent may be intentionally omitted. Retain a distinct unresolved ID
    // so children cannot accidentally become root uses.
    const include = selected.has(key);
    const duplicate = !include && row.partId && (!row.parentKey || parentId)
      ? payload.lines.find(line => line.origin === "manual" && line.partId === row.partId && line.parentId === parentId) : undefined;
    const id = include ? idForKey(key) : duplicate?.id ?? null;
    anchors.set(key, id);
    if (include) added.push(candidateLine(row, id!, row.parentKey && !parentId ? `missing-cad:${row.parentKey}` : parentId));
    return id;
  };
  for (const key of candidates.keys()) visit(key);
  const lines = [...payload.lines, ...added];
  if (new Set(lines.map(row => row.id)).size !== lines.length) throw new Error("BOM_LINE_ID_DUPLICATE");
  return { ...payload, source: structuredClone(source), sourceDecisions: [], lines,
    noChildrenConfirmed: added.some(row => row.included !== false) ? false : payload.noChildrenConfirmed };
}

export type BomCadResolution = { key: string; decision: "adopt" | "keep" };
export function resolveBomCad(payload: BomPayload, latest: BomCadSource, resolutions: readonly BomCadResolution[], idForKey: (key: string) => string): BomPayload {
  const differences = new Map(compareBomCad(payload, latest).map(diff => [diff.key, diff]));
  if (!payload.source || new Set(resolutions.map(row => row.key)).size !== resolutions.length ||
    resolutions.some(row => !differences.has(row.key) || !["adopt", "keep"].includes(row.decision))) throw new Error("BOM_CAD_SELECTION_INVALID");
  let lines = payload.lines.map(row => ({ ...row }));
  const decisions = new Map(payload.sourceDecisions.map(decision => [decision.key, decision]));
  const ids = new Map(lines.filter(row => row.sourceKey).map(row => [row.sourceKey!, row.id]));
  for (const { key, decision } of resolutions) if (decision === "adopt" && differences.get(key)!.after && !ids.has(key)) ids.set(key, idForKey(key));
  const candidates = new Map(latest.candidates.map(row => [row.key, row]));
  const parentAnchor = (key: string): string | null => {
    if (ids.has(key)) return ids.get(key)!;
    const candidate = candidates.get(key); if (!candidate) return null;
    const parentId = candidate.parentKey ? parentAnchor(candidate.parentKey) : null;
    if (candidate.parentKey && !parentId) return null;
    return lines.find(row => row.origin === "manual" && row.partId && row.partId === candidate.partId && row.parentId === parentId)?.id ?? null;
  };
  for (const resolution of resolutions) {
    const diff = differences.get(resolution.key)!, current = lines.find(row => row.sourceKey === resolution.key);
    const record: BomCadDecision = { ...resolution, fingerprint: cadMaterialFingerprint(diff.after),
      candidate: structuredClone(diff.after), source: cadSourceIdentity(latest) };
    const inheritedPrevious = payload.source?.reviewRequired?.find(row => row.key === resolution.key)?.previousManual;
    if (inheritedPrevious) record.previousManual = inheritedPrevious;
    if (resolution.decision === "adopt") {
      if (!diff.after) lines = lines.filter(row => row.sourceKey !== resolution.key);
      else {
        const next = diff.after, parentId = next.parentKey ? parentAnchor(next.parentKey) ?? `missing-cad:${next.parentKey}` : null;
        if (!current) lines.push(candidateLine(next, ids.get(next.key)!, parentId));
        else {
          if ((diff.fields.includes("quantity") || diff.fields.includes("unit")) &&
            (quantity(current.quantity) !== quantity(next.quantity) || current.unit !== next.unit)) record.previousManual = { quantity: current.quantity, unit: current.unit };
          // Change only the fields that changed in CAD. In particular a file's
          // new part mapping must not reset an engineer's unchanged manual qty.
          const patch: Partial<BomLine> = {};
          if (diff.fields.includes("partId")) Object.assign(patch, { partId: next.partId, number: next.number, name: next.name, partStatus: next.partStatus });
          if (diff.fields.includes("quantity")) patch.quantity = quantity(next.quantity);
          if (diff.fields.includes("unit")) patch.unit = next.unit;
          if (diff.fields.includes("parentKey")) patch.parentId = parentId;
          if (diff.fields.includes("included") && current.included !== false) patch.included = next.included;
          for (const row of lines) if (row.id === current.id) Object.assign(row, patch);
        }
      }
    }
    decisions.set(resolution.key, record);
  }
  if (new Set(lines.map(row => row.id)).size !== lines.length) throw new Error("BOM_LINE_ID_DUPLICATE");
  return { ...payload, lines, sourceDecisions: [...decisions.values()],
    noChildrenConfirmed: JSON.stringify(lines) === JSON.stringify(payload.lines) ? payload.noChildrenConfirmed : false };
}

export function restoreBomCadManualQuantity(payload: BomPayload, sourceKey: string): BomPayload {
  const previous = payload.sourceDecisions.find(row => row.key === sourceKey)?.previousManual;
  if (!previous || !payload.lines.some(row => row.sourceKey === sourceKey)) throw new Error("BOM_CAD_NO_PREVIOUS_QUANTITY");
  return { ...payload, lines: payload.lines.map(row => row.sourceKey === sourceKey ? { ...row, ...previous } : row) };
}
