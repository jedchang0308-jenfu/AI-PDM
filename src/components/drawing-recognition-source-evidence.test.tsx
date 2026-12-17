import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("@/components/drawing-recognition-pdf-ocr", () => ({ useDrawingRecognitionBrowserOcr: () => ({}), SharedNativePdfOcrStatus: () => null }));
import { DrawingRecognitionWorkspacePanel } from "./drawing-recognition-workspace-panel";
import { DRAWING_RECOGNITION_REVIEW_PROJECTION_SCHEMA, projectDrawingRecognitionReviewFields, type DrawingRecognitionReviewProjection } from "@/lib/drawing-recognition-review-projection";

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
  expect(html).toContain("顏色");
  expect(html).toContain("表面處理");
  expect(html).toContain("版本備註");
  expect(html).not.toContain("需指定料號"); expect(html).not.toContain("儲存並帶入料號工作");
});
it("retains the ownership signal for an ordinary Part-write snapshot", () => {
  const html = renderToStaticMarkup(<DrawingRecognitionWorkspacePanel drawingNumber="A0007-M01" sourceContextType="drawing_revision" sourceContextId="revision" sourceAssetIds={[]} snapshotProjection={snapshot(false)} disabled />);
  expect(html).toContain("需指定料號");
});
it("renders the frozen handoff owner while keeping the source candidate unassigned", () => {
  const projection = snapshot(false);
  projection.session.status = "formalized";
  projection.handoff = { schemaVersion:2,destination:"part_work",relationScopeFingerprint:"frozen-relations",eligiblePartCount:1,
    workMutationCount:1,unchangedCount:0,eventId:"event",targets:[{partId:"part",partNumber:"A0007-P01",result:"updated"}],
    ownerAssignments:[{candidateId:"material",partId:"part",partNumber:"A0007-P01",recordStatus:"Draft"}] };
  projection.fields = projectDrawingRecognitionReviewFields([],projection.candidateDecisions.map(candidate=>({...candidate,
    proposedOwnerType:"part_number",proposedOwnerId:"part"})),{partOwnerTargets:[{id:"part",partNumber:"A0007-P01",recordStatus:"Draft",source:"context"}]});
  const html = renderToStaticMarkup(<DrawingRecognitionWorkspacePanel drawingNumber="A0007-M01" sourceContextType="drawing_revision" sourceContextId="revision" sourceAssetIds={[]} snapshotProjection={projection} disabled />);
  expect(html).toContain('value="TBD"');
  expect(html).not.toContain("需指定料號");
  expect(projection.candidateDecisions[0].proposedOwnerId).toBeNull();
});
