import { expect, it } from "vitest";
import { assertReviewPackageRecognitionReady } from "./pdm-review-package";
import { DRAWING_RECOGNITION_REVIEW_PROJECTION_SCHEMA } from "./drawing-recognition-review-projection";
import type { ReviewPackageEnvelope } from "./pdm-review-package-contract";

function review({ linked = false, revision = "0.1", category = "part_attribute", reviewed = false, status = "review_ready", marker = true } = {}) {
  return { matrix: { cells: linked ? [{ drawingNumber: "A0007-M01", relationType: "manufacturing_basis" }] : [] },
    targets: [{ scope: "submitted", workspace: { kind: "drawing", identity: { code: "A0007-M01", revision }, recognition: {
      schemaVersion: DRAWING_RECOGNITION_REVIEW_PROJECTION_SCHEMA, projectionHash: "a".repeat(64),
      session: { status, ...(marker ? { evidenceOnly: true } : {}) }, sources: [],
      candidateDecisions: [{ category, reviewState: reviewed ? "accepted" : "proposed" }],
      fields: [{ blockingReason: "part_owner_required" }]
    } } }] } as unknown as ReviewPackageEnvelope;
}
it("lets unlinked RD freeze Part-domain source evidence without creating or approving a Part", () => {
  expect(() => assertReviewPackageRecognitionReady(review())).not.toThrow();
});
it.each([
  { linked: true }, { revision: "1" }, { category: "drawing_revision", reviewed: true }, { status: "extracting" }, { marker: false }
])("does not use source-only recognition to bypass a write or formal release: %j", options => {
  expect(() => assertReviewPackageRecognitionReady(review(options))).toThrow();
});
it("does not let source-only mode bypass an invalid handoff fingerprint", () => {
  const value = review();
  value.targets[0].workspace.recognition!.handoff = { schemaVersion: 2, destination: "part_work", relationScopeFingerprint: "", eligiblePartCount: 0 };
  expect(() => assertReviewPackageRecognitionReady(value)).toThrow();
});
