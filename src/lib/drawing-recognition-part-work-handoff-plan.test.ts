import { afterEach, expect, it, vi } from "vitest";
import { DrawingRecognitionAsyncRepository } from "@/lib/repositories/drawing-recognition-async-repository";
import { deriveRecognitionPlan } from "./drawing-recognition-part-work-handoff";
import type { AsyncDatabaseClient } from "./db-async-provider";
afterEach(() => vi.restoreAllMocks());
const client = {} as AsyncDatabaseClient;
const input = { client, sessionId: "session", companyId: "company", eligibleParts: [], draft: { commonValues: [], overrides: [] } };
function candidates(fieldKey: string, entries: Array<[string, string]>, rawText?: string) {
  const rows = entries.map(([reviewState, proposedValue], index) => ({
    id: "candidate-" + index, category: "part_attribute", fieldKey, reviewState, proposedValue,
    normalizedValue: proposedValue, applicabilityScope: rawText ? "per_part" : "overall", observations: rawText ? [{ rawText }] : []
  }));
  vi.spyOn(DrawingRecognitionAsyncRepository.prototype, "getProjection").mockResolvedValue(
    { candidates: rows } as unknown as Awaited<ReturnType<DrawingRecognitionAsyncRepository["getProjection"]>>);
}
it.each(["material", "color", "surface_finish", "variant_note"])(
  "excludes ignored and deferred %s evidence before deriving the shared write plan", async field => {
    candidates(field, [["ignored", "discarded"], ["deferred", "later"], ["accepted", "selected"]]);
    const plan = await deriveRecognitionPlan(input);
    expect([...plan.common.values()]).toEqual([expect.objectContaining({ value: "selected", intent: "value" })]);
    expect(plan.blockers).toEqual([]);
  });
it.each(["TBD", "無"])("keeps accepted literal %s distinct from a human ignore or defer action", async value => {
  candidates("material", [["accepted", value]]);
  expect((await deriveRecognitionPlan(input)).common.get("material")).toMatchObject({ value, intent: "value" });
});
const eligibleParts = [{ id: "p1", partNumber: "A0001-P01", partName: "part", partRootId: "root" }] as unknown as Parameters<typeof deriveRecognitionPlan>[0]["eligibleParts"];
it.each([["SUS304", "SUS316"], ["SUS316", "SUS304"]])(
  "keeps both per-part values %s and %s until a human choice", async (first, second) => {
    candidates("material", [["accepted", first], ["accepted", second]], "A0001-P01");
    const plan = await deriveRecognitionPlan({ ...input, eligibleParts });
    expect(plan.overrides.has("p1:material")).toBe(false);
    expect(plan.sourceConflicts[0].options.map(option => option.value)).toEqual(["SUS304", "SUS316"]);
    expect(plan.blockers).toHaveLength(1);
    const chosen = await deriveRecognitionPlan({ ...input, eligibleParts, draft: { commonValues: [],
      overrides: [{ partId: "p1", fieldKey: "material", intent: "value", value: "SUS316" }] } });
    expect(chosen.blockers).toEqual([]);
    expect(chosen.overrides.get("p1:material")).toMatchObject({ value: "SUS316" });
  });
it("merges agreeing evidence while retaining each original candidate link", async () => {
  candidates("material", [["accepted", "SUS304"], ["accepted", "SUS304"]], "A0001-P01");
  const plan = await deriveRecognitionPlan({ ...input, eligibleParts });
  expect(plan.sourceConflicts).toEqual([]);
  expect(plan.overrides.get("p1:material")?.sourceCandidateIds).toEqual(["candidate-0", "candidate-1"]);
});
it("requires a Part owner for unanchored per-part evidence instead of expanding it to all Parts", async () => {
  candidates("material", [["proposed", "SUS304"]], "展開 SUS304");
  const plan = await deriveRecognitionPlan({ ...input, eligibleParts });
  expect(plan.common.size).toBe(0);
  expect(plan.overrides.size).toBe(0);
  expect(plan.ownerConflicts).toEqual([{ candidateId: "candidate-0", fieldKey: "material", value: "SUS304" }]);
});
it("resolves a per-transfer owner without changing the source candidate decision", async () => {
  candidates("material", [["proposed","SUS304"]], "展開 SUS304");
  const plan = await deriveRecognitionPlan({...input,eligibleParts,draft:{commonValues:[],overrides:[],ownerAssignments:[{candidateId:"candidate-0",partId:"p1"}]}});
  expect(plan.blockers).toEqual([]);
  expect(plan.overrides.get("p1:material")).toMatchObject({value:"SUS304",sourceCandidateId:"candidate-0"});
  expect(DrawingRecognitionAsyncRepository.prototype.getProjection).toHaveBeenCalledTimes(1);
});
it.each([{candidateId:"candidate-0",partId:"not-manufacturing"},{candidateId:"missing-source",partId:"p1"}])(
  "rejects an owner assignment outside the verified source and manufacturing sets: %j", async assignment => {
    candidates("material", [["proposed","SUS304"]], "展開 SUS304");
    await expect(deriveRecognitionPlan({...input,eligibleParts,draft:{commonValues:[],overrides:[],ownerAssignments:[assignment]}}))
      .rejects.toMatchObject({code:"RECOGNITION_HANDOFF_PART_INVALID"});
  });
it("accepts a human-reviewed eligible owner even when raw configuration text contains no Part code", async () => {
  vi.spyOn(DrawingRecognitionAsyncRepository.prototype, "getProjection").mockResolvedValue({ candidates: [{
    id: "mapped", category: "part_attribute", fieldKey: "material", proposedValue: "不鏽鋼SUS304",
    reviewState: "corrected", applicabilityScope: "per_part", proposedOwnerType: "part_number", proposedOwnerId: "p1",
    observations: [{ rawText: "不鏽鋼SUS304", configurationName: "展開" }, { rawText: "不鏽鋼SUS304", configurationName: "彎折" }]
  }] } as unknown as Awaited<ReturnType<DrawingRecognitionAsyncRepository["getProjection"]>>);
  const plan = await deriveRecognitionPlan({ ...input, eligibleParts });
  expect(plan.blockers).toEqual([]);
  expect(plan.overrides.get("p1:material")?.value).toBe("不鏽鋼SUS304");
});
