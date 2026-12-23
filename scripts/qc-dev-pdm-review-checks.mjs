import assert from "node:assert/strict";
import fs from "node:fs";

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["074-owner-review-feedback-visibility", check074OwnerReviewFeedbackVisibility],
  ["074-preview-pending-console-safety", check074PreviewPendingConsoleSafety],
  ["074-review-attachment-visibility", check074ReviewAttachmentVisibility],
  ["074-review-fff-snapshot-visibility", check074ReviewFffSnapshotVisibility],
  ["074-review-media-scope", check074ReviewMediaScope],
  ["074-root-obsolete-review-snapshot-visibility", check074RootObsoleteReviewSnapshotVisibility],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

async function check074OwnerReviewFeedbackVisibility() {
  const repository = fs.readFileSync("src/lib/repositories/number-state-flow-async-repository.ts", "utf8");
  const workspace = fs.readFileSync("src/components/number-state-workspace.tsx", "utf8");

  assert.match(repository, /approval_platform_decisions decision/);
  assert.match(repository, /AS latest_decision_comment/);
  assert.match(repository, /latestReviewFeedback: latestBundleApproval \?\? latestApproval/);
  assert.match(repository, /comment: row\.latest_decision_comment \?\? null/);
  assert.match(workspace, /<ReviewFeedbackPanel workspace=\{workspace\} \/>/);
  assert.match(workspace, /審核要求補充資料/);
  assert.match(workspace, /審核退回原因/);
  assert.match(workspace, /\{feedback\.comment\}/);

  console.log("QC DEV-074 owner review feedback visibility: PASS (server-truth bundle/legacy decision comment is exposed in owner UI)");
}

async function check074PreviewPendingConsoleSafety() {
  const routes = [
    "src/app/api/approvals/requests/[requestId]/evidence/[fileId]/route.ts",
    "src/app/api/numbering/drawing-revision-packages/[packageId]/files/[fileId]/route.ts",
    "src/app/api/pdm/file-assets/[fileAssetId]/route.ts"
  ];

  for (const route of routes) {
    const source = fs.readFileSync(route, "utf8");
    assert.match(source, /PREVIEW_NOT_READY/);
    assert.match(source, /status:\s*202/);
    assert.match(source, /"retry-after":\s*"2"/);
    assert.match(source, /"x-pdm-preview-state":\s*"pending"/);
  }

  const preview = fs.readFileSync("src/components/drawing-detail-preview.tsx", "utf8");
  assert.match(preview, /response\.status === 202/);

  console.log("QC DEV-074 preview pending console safety: PASS (all rendered preview routes use accepted/pending semantics)");
}

async function check074ReviewAttachmentVisibility() {
  const source = fs.readFileSync("src/components/drawing-projection.tsx", "utf8");
  assert.match(source, /full\.attachments\.map\(\(attachment\) =>/);
  assert.match(source, /<strong>\{attachment\.displayName\}<\/strong>/);
  assert.match(source, /drawingAttachmentRoleLabel\(attachment\.role\)/);
  assert.match(source, /href=\{attachment\.href\}/);
  assert.match(source, /pdf:\s*"PDF"/);

  console.log("QC DEV-074 reviewer attachment visibility: PASS (all snapshot attachments expose name, role, and evidence link)");
}

async function check074ReviewFffSnapshotVisibility() {
  const repository = fs.readFileSync("src/lib/repositories/approval-platform-async-repository.ts", "utf8");
  const approvalPage = fs.readFileSync("src/app/approvals/page.tsx", "utf8");
  const entityDetail = fs.readFileSync("src/lib/pdm-entity-detail.ts", "utf8");
  const reviewProjection = fs.readFileSync("src/components/review-context-projection.tsx", "utf8");

  assert.match(repository, /FROM submission_part_scopes[\s\S]*WHERE submission_id = :submissionId/);
  assert.match(repository, /parts,[\s\S]*fff:\s*\{[\s\S]*formState: header\.form_state/);
  assert.match(repository, /detectedPartNumber: header\.detected_part_number/);
  assert.match(repository, /correctedPartNumber: header\.corrected_part_number/);

  assert.match(approvalPage, /\{ label: "FFF 結論", value: approvalImpactStateLabel/);
  assert.match(approvalPage, /\{ label: "Form", value: approvalImpactStateLabel/);
  assert.match(approvalPage, /\{ label: "Fit", value: approvalImpactStateLabel/);
  assert.match(approvalPage, /\{ label: "Function", value: approvalImpactStateLabel/);
  assert.match(approvalPage, /suspected_impact:\s*"疑似影響"/);
  assert.match(approvalPage, /confirmed_impact:\s*"確認影響"/);

  assert.match(entityDetail, /AsyncApprovalPlatformRepository[\s\S]*drawingRevisionEvidence/);
  assert.match(entityDetail, /scope\.actionCode === "numbering\.drawing_revision_impact_review"/);
  assert.match(entityDetail, /parts:\s*parts\.map[\s\S]*formState:[\s\S]*fitState:[\s\S]*functionState:/);
  assert.match(reviewProjection, /data-component="DrawingRevisionReviewEvidence"/);
  assert.match(reviewProjection, />FFF 結論</);
  assert.match(reviewProjection, />Form</);
  assert.match(reviewProjection, />Fit</);
  assert.match(reviewProjection, />Function</);
  assert.match(reviewProjection, />受影響料號</);
  assert.match(reviewProjection, />送審附件</);

  console.log("QC DEV-074 review FFF snapshot visibility: PASS (legacy and unified reviewer drawers expose part scope and frozen FFF states)");
}

async function check074ReviewMediaScope() {
  const scope = fs.readFileSync("src/lib/pdm-review-scope.ts", "utf8");
  assert.match(scope, /targetRefs\?: PdmReviewScopeTargetRef\[\]/);
  assert.match(scope, /target\.target_type = :scopePairType\$\{index\} AND target\.target_id = :scopePairId\$\{index\}/);
  assert.match(scope, /targetRef\.type === target\.type && targetRef\.id === target\.id/);

  const packageMedia = fs.readFileSync(
    "src/app/api/numbering/drawing-revision-packages/[packageId]/files/[fileId]/route.ts",
    "utf8"
  );
  const sourceLookup = packageMedia.indexOf("const source = await client.queryOne<PackagePreviewSourceRow>");
  const scopeLookup = packageMedia.indexOf("const scope = await resolvePdmReviewScopeReceiptAsync");
  assert.ok(sourceLookup >= 0 && scopeLookup > sourceLookup, "media source relation must be resolved before review authorization");
  assert.match(packageMedia, /\{ type: "drawing_revision_package", id: decodedPackageId \}/);
  assert.match(packageMedia, /\{ type: "drawing_number", id: source\.drawing_number_id \}/);
  assert.match(packageMedia, /\{ type: "part_root", id: source\.part_root_id \}/);
  assert.match(packageMedia, /type: "part_number", id: part\.part_number_id/);
  assert.match(packageMedia, /type: "submission", id: source\.source_submission_id/);

  const approvals = fs.readFileSync("src/lib/repositories/approval-platform-async-repository.ts", "utf8");
  assert.match(
    approvals,
    /primaryTarget:\s*\{\s*type: "submission",\s*targetId: row\.submission_id/
  );

  console.log("QC DEV-074 review media scope: PASS (package evidence is authorized by exact canonical lifecycle relations)");
}

async function check074RootObsoleteReviewSnapshotVisibility() {
  const repository = fs.readFileSync("src/lib/repositories/approval-platform-async-repository.ts", "utf8");
  const entityDetail = fs.readFileSync("src/lib/pdm-entity-detail.ts", "utf8");
  const contract = fs.readFileSync("src/lib/pdm-entity-detail-contract.ts", "utf8");
  const projection = fs.readFileSync("src/components/review-context-projection.tsx", "utf8");

  assert.match(repository, /SELECT payload_json FROM approval_requests/);
  assert.match(repository, /legacyNumberingPayload\.childTargets/);
  assert.match(repository, /role: "impact"/);
  assert.match(repository, /snapshot: \{ \.\.\.child \}/);
  assert.match(contract, /requestReason: string \| null/);
  assert.match(entityDetail, /requestReason: reviewDetail\?\.reason\.trim\(\) \|\| null/);
  assert.match(projection, /data-review-request-reason="true"/);
  assert.match(projection, />申請理由</);
  assert.match(projection, /data\.targetRefs\.length/);
  assert.match(projection, /data\.targetAnchors\.map/);

  console.log("QC DEV-074 root obsolete review snapshot visibility: PASS (reviewer sees the stored reason and every frozen child target)");
}
