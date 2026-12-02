import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("@/components/drawing-recognition-pdf-ocr", () => ({ useDrawingRecognitionBrowserOcr: () => ({}), SharedNativePdfOcrStatus: () => null }));
import { DrawingRecognitionWorkspacePanel } from "./drawing-recognition-workspace-panel";
import { DRAWING_RECOGNITION_REVIEW_PROJECTION_SCHEMA, type DrawingRecognitionReviewProjection } from "@/lib/drawing-recognition-review-projection";

function snapshot(evidenceOnly: boolean) {
  const candidate = { id: "material", category: "part_attribute", fieldKey: "material", fieldLabel: "材質", proposedValue: "TBD",
    normalizedValue: "TBD", proposedOwnerType: "part_number", proposedOwnerId: null, reviewState: "proposed", observations: [] };
  return { schemaVersion: DRAWING_RECOGNITION_REVIEW_PROJECTION_SCHEMA, projectionHash: "a".repeat(64),
    session: { id: "source", status: "review_ready", rowVersion: 1, ...(evidenceOnly ? { evidenceOnly: true } : {}) }, sources: [], candidateDecisions: [candidate],
    fields: [{ id: "field", category: "part_attribute", fieldKey: "material", fieldLabel: "材質", proposedValue: "TBD", reviewState: "proposed",
      blockingReason: "part_owner_required", ownerResolution: "unresolved", memberCandidateIds: ["material"], primaryCandidateId: "material",
      observations: [], scopes: [], distinctValues: ["TBD"] }]
  } as unknown as DrawingRecognitionReviewProjection;
}
it("shows literal source text without a missing-Part alarm in an unlinked RD review snapshot", () => {
  const html = renderToStaticMarkup(<DrawingRecognitionWorkspacePanel drawingNumber="A0007-M01" sourceContextType="drawing_revision" sourceContextId="revision" sourceAssetIds={[]} snapshotProjection={snapshot(true)} disabled />);
  expect(html).toContain('value="TBD"'); expect(html).toMatch(/readonly=/i);
  expect(html).not.toContain("需指定料號"); expect(html).not.toContain("儲存並帶入料號工作");
});
it("retains the ownership signal for an ordinary Part-write snapshot", () => {
  const html = renderToStaticMarkup(<DrawingRecognitionWorkspacePanel drawingNumber="A0007-M01" sourceContextType="drawing_revision" sourceContextId="revision" sourceAssetIds={[]} snapshotProjection={snapshot(false)} disabled />);
  expect(html).toContain("需指定料號");
});
