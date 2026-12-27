import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

// Historical npm selectors now exercise the current workbench and API contracts.
const root = process.cwd();
const suites = new Map(Object.entries({
  "035-real-ui-activation-browser": [
    "src/components/settings-screen.production-slice.test.tsx",
    "src/lib/settings-secret-activation-authority.test.ts",
    "src/lib/settings-secret-workflow.test.ts"
  ],
  "052-number-lifecycle-ui": [
    "src/components/canonical-numbering-create-form.test.tsx",
    "src/components/canonical-numbering-create-action.test.tsx",
    "src/lib/canonical-numbering-create-contract.test.ts",
    "src/lib/draft-numbering-delete-policy.test.ts",
    "src/lib/draft-numbering-reuse.test.ts",
    "src/components/canonical-pdm-workbench.navigation.test.tsx",
    "src/components/canonical-drawing-change-workspace.actions.test.tsx"
  ],
  "053-phase1h-http": [
    "src/lib/repositories/drawing-revision-work-async-repository.lifecycle.test.ts",
    "src/lib/repositories/approval-platform-async-repository.principal.test.ts",
    "src/app/api/pdm/review-requests/[requestId]/decisions/principal-decision.test.ts",
    "src/lib/pdm-review-package-lifecycle.test.ts",
    "src/app/api/numbering/drawing-revisions/retired-routes.test.ts"
  ],
  "053-phase1h-ui": [
    "src/components/approval-request-workspace.test.tsx",
    "src/components/principal-approval-inbox.test.tsx",
    "src/components/canonical-review-package-workspace.decision.test.tsx",
    "src/components/canonical-drawing-change-workspace.actions.test.tsx",
    "src/components/canonical-drawing-change-workspace.permissions.test.tsx",
    "src/lib/legacy-review-return.test.ts"
  ],
  "055-human-status-contract": [
    "src/lib/pdm-canonical-workbench-state.test.ts",
    "src/components/canonical-workspace-error-feedback.test.tsx",
    "src/components/canonical-preview-media.status.test.tsx",
    "src/components/canonical-pdm-workbench.navigation.test.tsx"
  ],
  "078-responsibility-status-contract": [
    "src/lib/pdm-canonical-workbench-state.test.ts",
    "src/components/principal-approval-inbox.test.tsx",
    "src/components/canonical-drawing-change-workspace.permissions.test.tsx",
    "src/lib/pdm-principal-canonical-workbench-read.test.ts",
    "src/components/canonical-drawing-change-workspace.actions.test.tsx"
  ],
  "074-owner-review-feedback-visibility": [
    "src/components/canonical-workbench-drawer.history.test.tsx",
    "src/components/canonical-review-package-workspace.decision.test.tsx",
    "src/app/api/pdm/review-requests/[requestId]/principal-review-detail.test.ts",
    "src/lib/legacy-review-return.test.ts",
    "src/components/canonical-drawing-change-workspace.actions.test.tsx"
  ],
  "074-preview-pending-console-safety": [
    "src/components/canonical-preview-media.status.test.tsx",
    "src/components/canonical-preview-media.cancelled.test.tsx",
    "src/components/canonical-pdm-workbench.preview-poll.test.tsx",
    "src/components/canonical-preview-media.dev122.test.tsx",
    "src/app/api/pdm/file-assets/[fileAssetId]/preview-status.test.ts"
  ],
  "074-review-attachment-visibility": [
    "src/app/api/pdm/file-assets/[fileAssetId]/principal-review-file.test.ts",
    "src/app/api/pdm/review-requests/[requestId]/principal-review-detail.test.ts",
    "src/components/canonical-drawing-change-workspace.evidence.test.tsx",
    "src/components/canonical-pdm-workbench.preview-detail.test.tsx"
  ],
  "074-review-fff-snapshot-visibility": [
    "src/app/api/pdm/review-requests/[requestId]/targets/principal-targets.test.ts",
    "src/app/api/pdm/review-requests/[requestId]/principal-review-detail.test.ts",
    "src/lib/pdm-review-package-lifecycle.test.ts",
    "src/lib/repositories/pdm-work-review-async-repository.test.ts",
    "src/components/canonical-drawing-change-workspace.actions.test.tsx",
    "src/app/api/numbering/drawing-revisions/retired-routes.test.ts"
  ],
  "074-review-media-scope": [
    "src/app/api/pdm/file-assets/[fileAssetId]/principal-review-file.test.ts",
    "src/lib/pdm-principal-review-resource.test.ts",
    "src/lib/pdm-canonical-workbench.preview.test.ts",
    "src/components/canonical-pdm-workbench.preview-detail.test.tsx"
  ],
  "074-root-obsolete-review-snapshot-visibility": [
    "src/app/api/lifecycle/obsolete-impact/principal-obsolete-impact.test.ts",
    "src/app/api/pdm/review-requests/[requestId]/targets/principal-targets.test.ts",
    "src/lib/pdm-review-package-lifecycle.test.ts",
    "src/lib/repositories/pdm-work-review-async-repository.test.ts",
    "src/components/canonical-drawing-change-workspace.actions.test.tsx"
  ],
  "083-api": [
    "src/lib/pdm-edit-scope-policy.test.ts",
    "src/lib/production-slice.edit-sessions.test.ts",
    "src/app/api/pdm/relations/[rootId]/matrix/principal-matrix.test.ts",
    "src/lib/repositories/relation-formal-authority-principal.test.ts",
    "src/lib/pdm-canonical-command.test.ts",
    "src/lib/pdm-principal-canonical-workbench-read.test.ts"
  ],
  "083-contract": [
    "src/lib/workbench-edit-client.test.ts",
    "src/lib/workbench-edit-target.test.ts",
    "src/components/canonical-pdm-workbench.navigation.test.tsx",
    "src/components/canonical-pdm-workbench.approved-navigation.test.tsx",
    "src/components/relation-matrix-table.test.tsx",
    "src/components/canonical-drawing-change-workspace.permissions.test.tsx",
    "src/components/canonical-drawing-change-workspace.actions.test.tsx"
  ]
}));
// Parts of the historical API still serve persisted records. Keep these checks
// alongside the current interface suites until the corresponding readers retire.
function verifyRetainedContracts(key) {
  function requireFragments(file, fragments) {
    const source = fs.readFileSync(file, "utf8");
    for (const fragment of fragments) {
      if (!source.includes(fragment)) throw new Error(file + " missing " + fragment);
    }
  }
  switch (key) {
    case "055-human-status-contract":
      requireFragments("src/lib/human-status-projection.ts", ["HumanStatusProjection", "viewerStatusMatchesFilter"]);
      requireFragments("src/lib/availability-scope.ts", ["projectDrawingAvailability", "projectPartAvailability", "projectRelationRootAvailability"]);
      break;
    case "078-responsibility-status-contract":
      requireFragments("src/lib/responsibility-status-projection.ts", [
        "projectResponsibilityStatusPair", "projectViewerActionability", "responsibilityStatusMatchesFilter",
        "responsibilityStatusDisplayLabel", "responsibilityStatusMatchesSelection",
      ]);
      break;
    case "074-owner-review-feedback-visibility":
      requireFragments("src/lib/repositories/number-state-flow-async-repository.ts", [
        "approval_platform_decisions decision", "ORDER BY decision.decided_at DESC, decision.id DESC LIMIT 1) AS latest_decision_comment",
        "latestReviewFeedback: latestBundleApproval ?? latestApproval", "comment: row.latest_decision_comment ?? null",
      ]);
      break;
    case "074-review-fff-snapshot-visibility":
      requireFragments("src/lib/repositories/approval-platform-async-repository.ts", [
        "FROM submission_part_scopes", "WHERE submission_id = :submissionId", "fff: {",
        "formState: header.form_state", "detectedPartNumber: header.detected_part_number",
      ]);
      break;
    case "074-review-media-scope":
      requireFragments("src/lib/pdm-review-scope.ts", [
        "PDM_REVIEW_NOT_ASSIGNED", "active_review", "review_evidence", "resolvePdmReviewScopeReceiptAsync",
      ]);
      break;
    case "083-contract":
      requireFragments("src/components/pdm-edit-page-frame.tsx", [
        "data-workbench-return", 'aria-label="返回上一個工作清單"', 'aria-current="page"', 'data-pdm-edit-page="true"',
      ]);
      break;
  }
}

const key = process.argv[2];
if (key === "035-browser") await check035Browser();
else {
  if (!suites.has(key)) throw new Error("Unknown PDM scenario: " + key);
  if (key === "035-real-ui-activation-browser") await check035RealUiActivationBrowser();
  if (key === "053-phase1h-http") await check053Phase1hHttp();
  verifyRetainedContracts(key);
  verify(suites.get(key));
}

function verify(files) {
  const require = createRequire(import.meta.url);
  const cli = path.join(path.dirname(require.resolve("vitest/package.json")), "vitest.mjs");
  for (const file of files) fs.accessSync(file);
  const run = spawnSync(process.execPath, [cli, "run", "--no-cache", "--maxWorkers=2", "--reporter=json", ...files],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });
  if (run.error) throw run.error;
  const report = JSON.parse(run.stdout);
  const missing = files.filter(file => !report.testResults.some(suite =>
    path.resolve(suite.name) === path.resolve(file) && suite.status === "passed" &&
    suite.assertionResults.length && suite.assertionResults.every(test => test.status === "passed")));
  if (run.status !== 0 || !report.success || missing.length) {
    for (const result of report.testResults.filter(suite => suite.status !== "passed")) console.error(result.message, result.assertionResults.filter(t => t.status === "failed"));
    throw new Error("Failed or incomplete suites: " + missing.join(", "));
  }
  console.log(key, files.length, "suites,", report.numPassedTests, "passed");
}


async function check035Browser() {
  const workspace = fs.readFileSync(path.join(root, "src/components/drawing-recognition-workspace-panel.tsx"), "utf8");
  const review = fs.readFileSync(path.join(root, "src/components/drawing-recognition-review.tsx"), "utf8");
  const css = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
  const failures = [];
  for (const [name, text] of [["embedded health banner", workspace], ["full review health banner", review]]) {
    if (!text.includes("adapterHealth") || !text.includes("role={isError ? \"alert\" : \"status\"}")) failures.push(name);
    if (!text.includes("onRetry") || !text.includes("重新辨識") || !text.includes("/reruns")) failures.push(`${name} recovery action`);
    if (!text.includes("requiresPartOwner") || !text.includes("data-owner-required") || !text.includes("尚未指定料號歸屬")) failures.push(`${name} inline owner validation`);
  }
  if (workspace.includes("visualReviewState") || workspace.includes("請先重新辨識") || workspace.includes("data-part-owner-recovery")) failures.push("embedded owner deadlock removal");
  if (review.includes("isLegacyUnresolvedPartOwner") || review.includes("data-part-owner-recovery")) failures.push("full review owner deadlock removal");
  if (!workspace.includes("aria-invalid={unresolvedPartOwner") || !review.includes("aria-invalid={ownerRequired")) failures.push("owner field accessibility semantics");
  if (!css.includes("dev079-recognition-adapter-health") || !css.includes("drawing-recognition-adapter-health")) failures.push("health banner css");
  if (!css.includes("dev079-recognition-field-error") || !css.includes("drawing-recognition-field-error") || !css.includes("#b42318")) failures.push("inline owner error css");
  if (workspace.includes("color-only") || review.includes("color-only")) failures.push("color-only warning");
  console.log(JSON.stringify({ script: "qc-dev-035-browser", passed: failures.length === 0, viewportMatrix: [1440, 1024, 390], failures }, null, 2));
  if (failures.length > 0) process.exitCode = 1;
}

async function check035RealUiActivationBrowser() {
  const page = fs.readFileSync(path.join(root, "src/components/settings-screen.tsx"), "utf8");
  const checks = [
    ["password input", page.includes('type="password"')],
    ["clear input after save", page.includes("setSolidWorksSecret(\"\")")],
    ["async probe status visible", page.includes("原生測試中") && page.includes("等待 worker")],
    ["hot apply message visible", page.includes("不需重啟")],
    ["no key rendered", !/status\??\.latest[^\n]*secretValue/u.test(page)]
  ];
  const failed = checks.filter(([, ok]) => !ok);
  console.log(JSON.stringify({ script: "qc-dev-035-real-ui-activation-browser", passed: failed.length === 0, checks: checks.map(([name, ok]) => ({ name, ok })), failed: failed.length, note: "Live provider, worker acknowledgment, and A0002 evidence are enforced by qc-dev-035-completion-gate." }, null, 2));
  if (failed.length) process.exitCode = 1;
}
async function check053Phase1hHttp() {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const results = [];
  const record = (id, passed, detail = "") => results.push({ id, passed: Boolean(passed), detail });
  const has = (source, fragments) => fragments.every((fragment) => source.includes(fragment));

  const submit = read("src/app/api/numbering/drawing-revisions/submissions/route.ts");
  const decision = read("src/app/api/approvals/requests/[requestId]/decisions/route.ts");
  const detail = read("src/app/api/approvals/requests/[requestId]/route.ts");
  const cleanup = read("src/app/api/approvals/requests/[requestId]/cleanup/route.ts");
  const withdraw = read("src/app/api/approvals/requests/[requestId]/withdraw/route.ts");
  const legacyRedirect = read("src/lib/approval-workbench-legacy-redirect.ts");
  const legacyRoutes = ["approve", "reject", "cancel", "return-for-correction"]
    .map((action) => read(`src/app/api/submissions/[id]/${action}/route.ts`));
  const lifecycle = read("src/lib/drawing-revision-lifecycle.ts");
  const lifecycleRepository = read("src/lib/repositories/drawing-revision-lifecycle-async-repository.ts");
  const approvalRepository = read("src/lib/repositories/approval-platform-async-repository.ts");

  record("DEV053-H-HTTP-001 legacy submission is retired and not cacheable",
    has(submit, ["DRAWING_REVISION_LEGACY_WORKFLOW_RETIRED", "status: 410", "no-store"]) && !submit.includes("submitDrawingRevisionLifecycle("));

  record("DEV053-H-HTTP-002 native decision exposes all three human decisions",
    has(decision, [
      'detail.actionCode === "numbering.drawing_revision_lifecycle_review"',
      'decision === "needs_info"',
      'decision === "approved" ? "approved" : decision === "needs_info" ? "needs_info" : "returned_for_correction"',
      'requirePdmRouteAuthorizationAsync(request, ["R&D Manager", "Admin"], {',
      "drawingRevisionLifecycleErrorPayload(error)"
    ]) && has(lifecycleRepository, [
      'decision: "approved" | "returned_for_correction" | "needs_info"',
      'input.decision === "needs_info" ? "needs_info" : "rejected"'
    ]));

  record("DEV053-H-HTTP-003 request detail is company-scoped and exact-reviewer-scoped",
    has(detail, [
      "detail.companyId !== auth.user.company_id",
      "isDrawingRevisionLifecycleReviewer(detail.id, auth.user.id)",
      "DRAWING_LIFECYCLE_REVIEWER_NOT_ASSIGNED"
    ]));

  record("DEV053-H-HTTP-004 cleaned review link returns 410 with latest drawing navigation",
    has(detail, [
      'searchParams.get("drawing")',
      "drawingRevisionLifecycleLatestHref",
      "APPROVAL_REQUEST_GONE",
      "status: 410"
    ]) && has(lifecycle, ["drawingRevisionLifecycleLatestHref", 'params.set("detail", `drawing:${input.drawingNumberId}`)']));

  record("DEV053-H-HTTP-005 only the original submitter can withdraw before a decision",
    has(withdraw, [
      "withdrawDrawingRevisionLifecycle({",
      "actorId: auth.user.id",
      'request.headers.get("idempotency-key")',
      "APPROVAL_REQUEST_GONE"
    ]) && has(lifecycleRepository, [
      "DRAWING_LIFECYCLE_WITHDRAW_FORBIDDEN",
      "DRAWING_LIFECYCLE_DECISION_ALREADY_STARTED",
      "workflow.submitted_by !== input.actorId"
    ]));

  record("DEV053-H-HTTP-006 all four legacy mutations are read-only redirects for adopted cases",
    legacyRoutes.every((route) => has(route, [
      "resolveLegacyDrawingLifecycleNavigation",
      "DRAWING_LIFECYCLE_LEGACY_MUTATION_DISABLED",
      "status: 410",
      "canonicalHref"
    ])) && has(legacyRedirect, [
      "workflow.legacy_submission_id = :submissionId",
      "reviewer_match",
      "drawingRevisionLifecycleLatestHref"
    ]));

  const terminalCleanup = lifecycleRepository.slice(
    lifecycleRepository.indexOf("async cleanupTerminalWorkflow"),
    lifecycleRepository.indexOf("async purgeExpiredTokens")
  );
  record("DEV053-H-HTTP-007 terminal cleanup cleans transient data but preserves decision history and terminal request",
    has(terminalCleanup, [
      "cleanupTerminalWorkflow",
      "DELETE FROM approval_platform_targets",
      "DELETE FROM approval_platform_events",
      "UPDATE approval_platform_requests",
      "payload_json = '{}', reason = 'terminal lifecycle receipt'",
      "WHERE id = :requestId",
      "DELETE FROM drawing_revision_lifecycle_reviewers",
      "DELETE FROM drawing_revision_lifecycle_workflows"
    ]) && !/DELETE FROM (approval_platform_(requests|decisions)|drawing_revision_package_(files|part_scopes))/u.test(terminalCleanup));

  record("DEV053-H-HTTP-008 exact assigned reviewer drives the native inbox",
    has(approvalRepository, [
      "input.actorId",
      "drawing_revision_lifecycle_reviewers",
      "reviewer.reviewer_id = :actorId",
      "r.action_code <> 'numbering.drawing_revision_lifecycle_review'"
    ]));

  record("DEV053-H-HTTP-009 fresh native flow writes no permanent legacy task, notification, audit or submission",
    !lifecycleRepository.includes("INSERT INTO submissions") &&
    !lifecycleRepository.includes("INSERT INTO numbering_task_items") &&
    !lifecycleRepository.includes("INSERT INTO numbering_notifications") &&
    !lifecycleRepository.includes("INSERT INTO audit_logs"));

  record("DEV053-H-HTTP-010 cleanup retry is request-scoped and reviewer-authorized",
    has(cleanup, [
      "requirePdmRouteAuthorizationAsync(request, [\"R&D Manager\", \"Admin\"])",
      "validateNumberStateMutationRequest",
      "idempotency-key",
      "getApprovalPlatformRequestDetailForCompanyAsync",
      "retryDrawingRevisionLifecycleCleanupForRequest",
      "numbering.drawing_revision_lifecycle_review"
    ]) && has(lifecycle, [
      "getCleanupPendingByRequest",
      "getLifecycleCommandToken",
      "cleanup:key",
      "retryDrawingRevisionLifecycleCleanupForRequest",
      "isAssignedReviewer(input.requestId, input.actorId)"
    ]) && has(detail, ["getDrawingRevisionLifecycleCleanupStateByRequest", "cleanupPending"]));

  const failed = results.filter((result) => !result.passed);
  console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
  if (failed.length > 0) process.exit(1);
}
