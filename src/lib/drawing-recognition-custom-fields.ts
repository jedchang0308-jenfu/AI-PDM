import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { DrawingRecognitionError } from "@/lib/drawing-recognition-contract";

// Manual notes use a server-assigned key and verbatim text. OCR key and
// engineering-value normalization would change both when reopening a revision.
export function projectCustomField(row: {
  category: string; field_key: string | null; group_key: string; field_label: string; proposed_value: string | null;
}) {
  if (row.category !== "unclassified" || !row.field_key || row.group_key !== row.field_key ||
      !/^manual-note-\d+$/.test(row.field_key)) return null;
  return { fieldKey: row.field_key, fieldLabel: row.field_label, proposedValue: row.proposed_value ?? "" };
}

export function parseCustomFields(input: unknown) {
  const invalid = () => new DrawingRecognitionError("RECOGNITION_CUSTOM_INVALID", "自訂欄位名稱限 80 字，內容限 2000 字，最多 40 欄。", 400);
  if (!Array.isArray(input) || input.length > 40) throw invalid();
  return input.map(item => {
    if (typeof item?.label !== "string" || typeof item?.value !== "string"
      || item.label.length > 80 || item.value.length > 2000 || item.value.includes("\0") || item.label.includes("\0")) throw invalid();
    return { label: item.label.trim() || "自訂欄位", value: item.value };
  });
}

/** This is a revision-only review note. No Part field key, owner or
 * formalization target is accepted from the client. A successor may change
 * only its own inherited notes, never its predecessor or raw observations. */
export async function saveRecognitionCustomFields(tx: AsyncDatabaseClient, companyId: string, sessionId: string, input: unknown) {
  if (input === undefined) return;
  const fields = parseCustomFields(input);
  const target = await tx.queryOne<{ id: string }>(`SELECT id FROM drawing_recognition_sessions
    WHERE id=:sessionId AND company_id=:companyId AND source_context_type='drawing_revision'
      AND status IN ('review_ready','ready_to_formalize','extraction_partial')`, { companyId, sessionId });
  if (!target) throw new DrawingRecognitionError("RECOGNITION_CUSTOM_LOCKED", "本次辨識已鎖定。", 409);
  const current = await tx.query<{ id:string }>(`SELECT id FROM drawing_recognition_candidates
      WHERE session_id=:sessionId AND company_id=:companyId AND category='unclassified'
      AND field_key LIKE 'manual-note-%' ORDER BY sort_order,id`, { companyId, sessionId });
  for (let index = 0; index < Math.max(current.length, fields.length); index++) {
    const field = fields[index];
    const params = { sessionId, companyId, label: field?.label ?? "自訂欄位", value: field?.value ?? "",
      state: field ? "deferred" : "ignored", ordinal: 20000 + index, fieldKey: "manual-note-" + index };
    if (current[index]) {
      await tx.execute(`UPDATE drawing_recognition_candidates SET field_label=:label, proposed_value=:value,
        review_state=:state, row_version=row_version+1, updated_at=CURRENT_TIMESTAMP
        WHERE id=:id AND session_id=:sessionId AND company_id=:companyId`, {...params, id:current[index].id});
    } else {
      await tx.execute(`INSERT INTO drawing_recognition_candidates (id,session_id,company_id,category,field_key,
        field_label,proposed_value,review_state,group_key,sort_order)
        VALUES (:id,:sessionId,:companyId,'unclassified',:fieldKey,:label,:value,:state,:fieldKey,:ordinal)`,
        {...params,id:"recognition-note-"+crypto.randomUUID()});
    }
  }
}
