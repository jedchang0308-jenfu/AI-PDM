import { parseCustomFields, projectCustomField } from "./drawing-recognition-custom-fields";
import { describe, it, expect, vi } from "vitest";
import { recognitionEnd, settleBatch, assertBatchLive } from "./drawing-recognition-batch";
import { engineeringSourceFingerprint, layoutComparison } from "./drawing-recognition-engineering-source";
import type { AsyncDatabaseClient } from "./db-async-provider";
import { drawingRecognitionClientStatus } from "./number-state-flow-feature";

describe("DEV-137 manual recognition", () => {
  it("keeps blank and explicit custom notes apart without accepting client-chosen ownership", () => {
    expect(parseCustomFields([{label:"",value:""},{label:"材質",value:"無",ownerId:"other"}]))
      .toEqual([{label:"自訂欄位",value:""},{label:"材質",value:"無"}]);
    expect(() => parseCustomFields([{label:"x",value:"x".repeat(2001)}])).toThrow();
  });
  it("preserves saved note identity and multiline content without promoting OCR candidates", () => {
    const row = { category: "unclassified", field_key: "manual-note-1", group_key: "manual-note-1",
      field_label: "測試備註", proposed_value: "待定\n  第二行" };
    expect(projectCustomField(row)).toEqual({ fieldKey: "manual-note-1", fieldLabel: "測試備註", proposedValue: "待定\n  第二行" });
    expect(projectCustomField({ ...row, group_key: "pdf" })).toBeNull();
    expect(projectCustomField({ ...row, category: "part_attribute" })).toBeNull();
    expect(projectCustomField({ ...row, proposed_value: "" })?.proposedValue).toBe("");
  });
  it("is available without a dedicated flag", () => {
    expect(drawingRecognitionClientStatus({}).enabled).toBe(true);
    expect(drawingRecognitionClientStatus({ PDM_DRAWING_RECOGNITION_V1: "0" }).enabled).toBe(true);
  });
  it("settles by first event even on a later read and never revives a replaced key", () => {
    expect(recognitionEnd(9, 10, 11, true)).toBeNull();
    expect(recognitionEnd(12, 10, 11, true)).toBe("timeout");
    expect(recognitionEnd(12, 11, 10, true)).toBe("cancelled");
    expect(recognitionEnd(9, 10, 11, false)).toBe("cancelled");
  });
  it("only allows an explicit stop of a legacy extraction on the editor's own revision", async () => {
    const execute = vi.fn();
    const tx = { kind:"postgres", queryOne:vi.fn().mockResolvedValue(null), execute } as unknown as AsyncDatabaseClient;
    await settleBatch(tx,"c","w");
    await settleBatch(tx,"c","w","old");
    expect(execute).not.toHaveBeenCalled();
    await settleBatch(tx,"c","w","old","rev");
    const [sql, params] = execute.mock.calls[0];
    expect(params).toEqual({companyId:"c", stopId:"old", editorRevisionId:"rev"});
    expect(sql).toContain("company_id=:companyId AND id=:stopId");
    expect(sql).toContain("source_context_id=:editorRevisionId AND batch_deadline IS NULL");
    expect(sql).toContain("status IN ('queued','extracting')");
    expect(sql).toContain("session_purpose <> 'amendment'");
  });
  it("keeps completion immutable and stops only the current batch", async () => {
    const batch = { id: "active", company_id:"c", batch_work_id:"w", batch_generation: 1, batch_deadline:new Date(100) };
    const tx = { kind:"postgres", queryOne:vi.fn().mockResolvedValueOnce(batch).mockResolvedValueOnce(batch)
      .mockResolvedValueOnce({ generation:1, expires_at:new Date(110), current_time_ms:50 }).mockResolvedValueOnce(null),
      execute:vi.fn() } as unknown as AsyncDatabaseClient;
    await settleBatch(tx, "c", "w", "previous");
    expect(tx.execute).not.toHaveBeenCalled();
    await settleBatch(tx, "c", "w", "active");
    await settleBatch(tx, "c", "w", "active");
    expect(tx.execute).toHaveBeenCalledTimes(1);
    await expect(assertBatchLive(tx, {...batch, batch_end:"completed"})).rejects.toThrow("辨識工作已結束");
  });
  it("offers an engineering decision only for unambiguous, same-use replacements", () => {
    const original = { sourceRole:"pdf", contentHash:"old", fileAssetId:"old", fileName:"a.pdf", storageGeneration:"1" };
    const changed = {...original, fileAssetId:"new", contentHash:"new", storageGeneration:"2"};
    const review = layoutComparison([original],[changed]);
    expect(review?.changes).toEqual([{role:"pdf",previousFile:"a.pdf",currentFile:"a.pdf"}]);
    expect(layoutComparison([original],[{...changed,storageGeneration:"3"}])?.fingerprint).not.toBe(review?.fingerprint);
    expect(layoutComparison([original],[{...changed,sourceRole:"cad_3d"}])).toBeNull();
    expect(layoutComparison([original,original],[changed,changed])).toBeNull();
    expect(layoutComparison([original],[original,changed])).toBeNull();
    expect(layoutComparison([original],[{...changed,contentHash:"old"}])).toBeNull();
  });
  it("ignores supporting PDF, order, storage and asset identity but binds purpose and bytes", () => {
    const pdf = { source_role:"pdf", content_hash:"drawing", file_asset_id:"first" };
    const cad = { source_role:"cad_3d", content_hash:"cad" };
    const expected = engineeringSourceFingerprint([pdf, cad]);
    const rebound = {...pdf, file_asset_id:"second", storage_generation:"2"};
    expect(engineeringSourceFingerprint([cad, rebound, {source_role:"other", content_hash:"report"}])).toBe(expected);
    expect(engineeringSourceFingerprint([cad, {...pdf, content_hash:"changed"}])).not.toBe(expected);
    expect(engineeringSourceFingerprint([cad, {...pdf, source_role:"other"}])).not.toBe(expected);
  });
});
