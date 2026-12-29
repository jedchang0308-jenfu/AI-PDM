import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { parseJsonValue } from "@/lib/drawing-recognition-contract";
import { DrawingRecognitionAsyncRepository } from "@/lib/repositories/drawing-recognition-async-repository";

const fieldNames = new Map([
  ["part_name", "partName"], ["drawing_name", "partName"], ["partName", "partName"],
  ["custom_specification", "customSpecification"], ["specification", "customSpecification"],
  ["material", "materialLabel"], ["color", "colorLabel"], ["variant_note", "variantNote"],
  ["surface_finish", "surfaceTreatment"], ["surface_treatment", "surfaceTreatment"]
]);

type ConfirmedValue = { fieldKey: string; value: string | null; intent?: string };
export function commonRevisionValues(values: ConfirmedValue[]) {
  const selected = new Map<string, Set<string>>();
  for (const entry of values) {
    const field = fieldNames.get(entry.fieldKey);
    if (!field || !entry.value?.trim() || (entry.intent && entry.intent !== "value")) continue;
    const choices = selected.get(field) ?? new Set<string>();
    choices.add(entry.value.trim());
    selected.set(field, choices);
  }
  return Object.fromEntries([...selected].filter(([, choices]) => choices.size === 1)
    .map(([field, choices]) => [field, [...choices][0]]));
}

/** A Part override and an unreviewed suggestion are never a shared default. */
export async function readRevisionCommonFields(tx: AsyncDatabaseClient, companyId: string,
  drawingId: string, revisionId: string): Promise<Record<string,string>> {
  const confirmed = await tx.queryOne<{id:string; source_set_fingerprint: string; result_json: string | {commonValues?: ConfirmedValue[]}}>(
    `SELECT s.id, s.source_set_fingerprint, e.result_json
       FROM drawing_recognition_sessions s
       JOIN drawing_recognition_formalization_events e ON e.session_id=s.id AND e.company_id=s.company_id
      WHERE s.company_id=:companyId AND s.drawing_id=:drawingId AND s.drawing_revision_id=:revisionId
        AND s.source_context_type='drawing_revision' AND s.source_context_id=:revisionId
        AND s.status='formalized' ORDER BY s.formalized_at DESC, s.id DESC LIMIT 1`,
    { companyId, drawingId, revisionId });
  if (!confirmed) return {};
  const basis = await new DrawingRecognitionAsyncRepository(tx).readCurrentSourceBasis({
    companyId, sourceContextType: "drawing_revision", sourceContextId: revisionId });
  if (!basis.sources.length || confirmed.source_set_fingerprint !== basis.sourceSetFingerprint) return {};
  const event = parseJsonValue<{ commonValues?: ConfirmedValue[] }>(confirmed.result_json, {});
  const values = await tx.query<{field_key:string; proposed_value:string|null}>(
    `SELECT field_key, proposed_value FROM drawing_recognition_candidates
      WHERE session_id=:sessionId AND company_id=:companyId AND applicability_scope='overall'
        AND review_state IN ('accepted','corrected','mapped')
        AND COALESCE(proposed_owner_type,'') <> 'part_number'`, { companyId, sessionId: confirmed.id });
  const manual = new Set((event.commonValues ?? []).map(entry => fieldNames.get(entry.fieldKey)));
  return commonRevisionValues([...(event.commonValues ?? []),
    ...values.filter(row => !manual.has(fieldNames.get(row.field_key)))
      .map(row => ({ fieldKey: row.field_key, value: row.proposed_value }))]);
}
