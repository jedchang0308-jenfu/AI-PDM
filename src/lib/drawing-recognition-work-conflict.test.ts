import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import type { AsyncDatabaseClient } from "./db-async-provider";
import { handoffDecision, trackClearedFields } from "./drawing-recognition-work-conflict";
import { splitPartWorkPayload, withPartAttachmentChanges } from "./part-work-attachment-changes";
import { DrawingRecognitionPartWorkHandoffAsyncRepository } from "./repositories/drawing-recognition-part-work-handoff-async-repository";

it.each([
  [null, null, "black", false, "fill"],
  ["red", "red", "black", false, "preserve"],
  [null, "red", "black", false, "preserve"],
  ["red", null, "black", false, "preserve"],
  [null, null, "black", true, "preserve"],
  [null, "black", "black", false, "skip"],
  ["red", "red", null, false, "skip"],
  [null, null, "無", false, "fill"],
  [null, "無", "black", false, "preserve"]
] as const)("A33 formal=%s work=%s suggestion=%s cleared=%s -> %s", (formal, work, incoming, cleared, expected) => {
  expect(handoffDecision(formal, work, incoming, cleared)).toBe(expected);
});

it("A33 keeps a saved clear through owner changes, approval and subsequent unrelated approvals", async () => {
  const fields = { colorLabel: null, materialLabel: null, variantNote: null };
  const clearedFields = trackClearedFields({ colorLabel: "black" }, fields);
  const stored = JSON.stringify(withPartAttachmentChanges(fields, { removals: [], restorations: [], additions: [], clearedFields }));
  const reopened = splitPartWorkPayload(stored);
  expect(reopened.fields).toEqual(fields);
  expect(trackClearedFields(reopened.fields, { ...fields, partName: "edited" }, reopened.clearedFields)).toEqual({ color: true });
  expect(trackClearedFields(reopened.fields, { ...fields, colorLabel: "blue" }, reopened.clearedFields)).toBeUndefined();
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE part_approved_change_snapshots (part_id TEXT, company_id TEXT, before_payload TEXT, after_payload TEXT)");
    const insert = db.prepare("INSERT INTO part_approved_change_snapshots VALUES (?, ?, ?, ?)");
    insert.run("p", "company", "{}", stored);
    insert.run("p", "company", JSON.stringify({ materialCode: "M001" }), "{}");
    insert.run("p", "company", "{}", "{}");
    insert.run("p", "other", JSON.stringify({ variantNote: "private" }), "{}");
    const repo = new DrawingRecognitionPartWorkHandoffAsyncRepository({
      queryOne: async () => ({ drawing_id: "d" }),
      query: async (sql: string, params: Record<string, string>) => sql.includes("part_approved_change_snapshots")
        ? db.prepare(sql).all(params) : [{ id: "p", part_number: "P01", work_payload: null }]
    } as unknown as AsyncDatabaseClient);
    const result = await repo.readScope({ companyId: "company", sessionId: "session" });
    expect(result.parts?.[0].clearedFields).toEqual({ color: true, material: true });
  } finally {
    db.close();
  }
});

it("A33 distinguishes a released blank without history from a new draft", async () => {
  const repo = new DrawingRecognitionPartWorkHandoffAsyncRepository({
    queryOne: async () => ({ drawing_id: "d" }),
    query: async (sql: string) => sql.includes("part_approved_change_snapshots") ? [] : [
      { id: "a", part_number: "P01", record_status: "Released", work_payload: null },
      { id: "b", part_number: "P02", record_status: "Draft", work_payload: null }
    ]
  } as unknown as AsyncDatabaseClient);
  const result = await repo.readScope({ companyId: "company", sessionId: "session" });
  expect(result.parts?.map(row => row.unknownBlankHistory)).toEqual([true, false]);
});
