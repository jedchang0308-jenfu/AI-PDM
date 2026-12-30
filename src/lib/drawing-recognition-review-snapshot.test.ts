import { expect, it } from "vitest";
import { confirmedCommonFields } from "./drawing-recognition-review-snapshot";
import { projectDrawingRecognitionReviewFields } from "./drawing-recognition-review-projection";

const target = { partId: "p", partNumber: "P01", result: "already_current" };
const event = { schemaVersion: 2, destinationKind: "part_work", sessionId: "s", eligiblePartCount: 1,
  targets: [target], commonValues: [{ fieldKey: "material", intent: "clear", value: null }] };
const common = confirmedCommonFields(event, "s", "scope");

function project(scope: string, fields?: Set<string>, owner: string | null = null) {
  const candidate = { id: "c", category: "part_attribute", fieldKey: "material", fieldLabel: "材質",
    proposedValue: "SUS304", normalizedValue: "SUS304", proposedOwnerType: "part_number", proposedOwnerId: owner,
    applicabilityScope: scope, confidenceBand: "high", reviewState: "blocked", currentFormalValue: null, rowVersion: 1, observations: [] };
  return projectDrawingRecognitionReviewFields([{...candidate, primaryCandidateId: "c", memberCandidateIds: ["c"],
    distinctValues: ["SUS304"], conflictState: "none" }], [candidate], { partOwnerTargets: [], confirmedCommonFields: fields })[0];
}
it("retains original evidence without requiring an individual owner for a confirmed common field", () => {
  expect(project("overall", common)).toMatchObject({ ownerResolution: "not_required", blockingReason: null, proposedValue: "SUS304" });
  expect(project("overall", common, "unknown").blockingReason).toBe("part_owner_invalid");
  expect(project("individual", common).blockingReason).toBe("part_owner_required");
  expect(project("overall", new Set(["color"])).blockingReason).toBe("part_owner_required");
  expect(project("overall").blockingReason).toBe("part_owner_required");
});
it("requires complete, unique targets and a matching handoff", () => {
  for (const invalid of [{sessionId:"other"}, {targets:[]}, {targets:[target,target],eligiblePartCount:2},
    {targets:[{...target,result:"pending_create"}]}, {commonValues:[]}, {eligiblePartCount:2}]) {
    expect(confirmedCommonFields({...event,...invalid},"s","scope").size).toBe(0);
  }
  expect(confirmedCommonFields(event,"s","").size).toBe(0);
});

import { sealRecognitionProjection } from "./pdm-review-package";
import { engineeringSourceFingerprint } from "./drawing-recognition-engineering-source";
it("does not seal an obsolete PDF result after an engineering upload", () => {
  const projection = { session: { sourceSetFingerprint: engineeringSourceFingerprint([{source_role:"pdf", content_hash:"one"}]) } } as Parameters<typeof sealRecognitionProjection>[0];
  const files = [{role:"pdf",contentHash:"one"},{role:"other",contentHash:"report"}] as Parameters<typeof sealRecognitionProjection>[1];
  expect(sealRecognitionProjection(projection,files)).not.toBeNull();
  expect(sealRecognitionProjection(projection,[...files,{...files[0],role:"cad_3d",contentHash:"two"}])).toBeNull();
  expect(sealRecognitionProjection(projection,[])).toBeNull();
});
