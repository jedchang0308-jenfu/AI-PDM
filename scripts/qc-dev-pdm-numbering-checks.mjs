import fs from "node:fs";
import path from "node:path";

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["052-number-lifecycle-ui", check052NumberLifecycleUi],
  ["053-phase1h-http", check053Phase1hHttp],
  ["053-phase1h-ui", check053Phase1hUi],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

const root = process.cwd();
await scenario();

async function check052NumberLifecycleUi() {
  const results = [];
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const has = (source, fragments) => fragments.every((fragment) => source.includes(fragment));
  function record(id, passed, detail = "") { results.push({ id, passed: Boolean(passed), detail }); }

  const workspace = read("src/components/number-state-workspace.tsx");
  const editor = read("src/components/numbering-candidate-revision-editor.tsx");
  const drawingsPage = read("src/app/numbering/drawings/page.tsx");
  const drawingWorkbench = read("src/components/drawing-workbench.tsx");
  const approvalsPage = read("src/app/approvals/page.tsx");
  const candidateFileRoute = read("src/app/api/numbering/draft-workspaces/[id]/candidate-revisions/[revisionId]/files/route.ts");
  const stateRepository = read("src/lib/repositories/number-state-flow-async-repository.ts");
  const entityDetail = read("src/lib/pdm-entity-detail.ts");
  const eslintConfig = read("eslint.config.mjs");
  const css = read("src/app/globals.css");

  record(
    "DEV052-UI-001 legacy reserved route resolves into the unified drawing workbench",
    drawingsPage.includes('if (workbenchEnabled) return <DrawingWorkbench />;') &&
      drawingsPage.includes('params.get("tab") === "reserved"') &&
      !fs.existsSync(path.join(root, "src/app/numbering/v2")),
    "/numbering/drawings is the single visible owner surface"
  );
  record(
    "DEV052-UI-002 V2 title and purpose sentence are flag-gated",
    has(workspace, ['feature?.lifecycleV2?.enabled === true', '"圖號／首版準備"', '"完成首版準備並送審，核准後由系統發布。"']),
    "V1 fallback remains in the same component"
  );
  record(
    "DEV052-UI-003 default V2 drawing list filters to active work",
    has(workspace, ['if (lifecycleV2Enabled && module === "drawings") setLifecycle("active")', 'workspace.lifecycleV2']),
    "published results leave the default in-progress list"
  );
  record(
    "DEV052-UI-004 candidate editor reuses FileDropzone and never redirects to formal revision workbench",
    has(editor, ["FileDropzone", "candidate-revisions", "publicationEvidenceId"]) &&
      workspace.includes("編號仍在申請流程，發布前不能使用") &&
      !editor.includes("/numbering/revisions"),
    "candidate aggregate is edited in the existing drawer"
  );
  record(
    "DEV052-UI-005 V2 normal lifecycle exposes one primary-action contract and no manual publish CTA",
    has(workspace, ["workspaceHeaderPrimaryAction", 'data-primary-action="submit-bundle-review"', 'data-primary-action="view-review"', 'data-primary-action="view-formal-drawing"']) &&
      workspace.includes("lifecycleV2Enabled ?") && workspace.includes("formalActionsUnopened"),
    "manual 正式發布 remains only inside V1 branch"
  );
  record(
    "DEV052-UI-006 legacy adoption branches collapse before visible status and pending rendering",
    has(workspace, ["projectNumberLifecycleUserView", "lifecycleAdoptionHidden", "shouldRenderLifecycleV2Pending", '"目前階段"']) &&
      !workspace.includes('"首版準備 / 整包狀態"'),
    "legacy/reconciliation facts remain internal while the user sees one first-revision preparation station"
  );
  record(
    "DEV052-UI-007 visible states distinguish ReviewApproved from Released",
    has(editor, ["ReviewApproved", "實體 package 仍為 Pending", "研發版已核准"]) &&
      has(workspace, ["official_controlled"]) && drawingWorkbench.includes("圖料號已正式建立"),
    "effective design approval is not manufacturing release"
  );
  record(
    "DEV052-UI-008 keyboard, focus and responsive drawer/editor structure remain present",
    has(workspace, ["useOverlayLifecycle", "aria-modal=\"true\"", 'const entityLabel = presentation?.entityLabel ?? "圖號"', "closeLabel={`關閉${entityLabel}明細`}"]) &&
      has(css, ["@media (max-width: 720px)", ".candidate-revision-fields", "focus-visible", ".candidate-revision-upload"]),
    "focus trap + close label + mobile single-column editor"
  );
  record(
    "DEV052-UI-009 production-slice unopened reason is visible instead of a silent disabled control",
    has(workspace, ["UnopenedAction", "data-production-slice-unopened", "unopenedMessage"]),
    "release gate remains visible and fail-closed"
  );
  record(
    "DEV052-UI-010 V2 submit and withdraw send the workspace-version field required by their routes",
    has(workspace, [
      'action === "submit" || action === "withdraw"',
      "{ expectedWorkspaceRowVersion: selected.rowVersion }",
      "{ expectedRowVersion: selected.rowVersion }",
      "onClick={onWithdraw}",
      "送審者可撤回後補正"
    ]),
    "bundle routes receive expectedWorkspaceRowVersion and the in-review UI exposes owner withdrawal"
  );
  record(
    "DEV052-UI-011 bundle approval keeps technical snapshot data in a collapsed audit layer",
    has(approvalsPage, [
      "ApprovalImpactSummary",
      "data-approval-bundle-summary",
      "data-approval-audit-details",
      "查看稽核明細",
      "draft_owner_confirmed_candidate_bundle_review",
      "申請者已確認圖料號、關係、版次與檔案證據完整",
      'detail.actionCode === "numbering.candidate_bundle_review"',
      "重試正式化"
    ]) && has(css, [".approval-impact-summary", ".approval-audit-details"]),
    "raw snapshot/status/storage fields are default-collapsed and the main review surface is human-readable"
  );
  record(
    "DEV052-UI-012 global lint ignores every Next.js generated dist directory",
    eslintConfig.includes('".next*/**"'),
    "custom .next-* QC outputs do not enter eslint source checks"
  );
  record(
    "DEV052-UI-013 complete-first-drawing blocks same-tick duplicate UI commands",
    has(editor, ["createInFlightRef", "if (createInFlightRef.current) return", "createInFlightRef.current = true", "createInFlightRef.current = false"]),
    "a synchronous ref closes the gap before React renders the disabled state"
  );
  record(
    "DEV052-UI-014 legacy pending review is retained internally without a user-visible adoption route",
    has(workspace, [
      "projectNumberLifecycleUserView(workspace.lifecycleV2)",
      "!lifecycleAdoptionHidden(workspace) && workspace.capabilities.canWithdrawReview",
      "!lifecycleAdoptionHidden(workspace) && workspace.latestApproval?.status"
    ]),
    "legacy review and retry controls are hidden from the normal drawing surface"
  );
  record(
    "DEV052-UI-015 bundle pending review grants owner withdrawal capability",
    has(stateRepository, ["latestBundleApproval", 'latestBundleApproval?.status === "pending"', 'latestApproval?.status === "pending"']),
    "the read model recognizes both simplified bundle reviews and retained legacy reviews"
  );
  record(
    "DEV052-UI-016 candidate upload failure tells the user what happened and what to do next",
    has(candidateFileRoute, ["首版主要檔案尚未加入", "請保留原檔並重新上傳", "請聯絡系統管理員"]) &&
      !candidateFileRoute.includes("Candidate revision file upload failed."),
    "the visible fallback is actionable and does not expose a raw English server failure"
  );
  record(
    "DEV052-UI-017 unified entity detail uses the same hidden-adoption user projection",
    has(entityDetail, [
      "projectNumberLifecycleUserView(candidate.lifecycleV2)",
      "isNumberLifecycleAdoptionHiddenFromUser(candidate.lifecycleV2)",
      "const candidateRequestId = adoptionHidden",
      "applyFailed: !adoptionHidden"
    ]),
    "the current DEV-067 drawer cannot re-expose legacy review or recovery branches"
  );

  const failed = results.filter((result) => !result.passed);
  console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
  if (failed.length > 0) process.exit(1);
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

  record("DEV053-H-HTTP-001 enforced submission uses only the native lifecycle command",
    has(submit, [
      "isDrawingRevisionLifecycleEnforced()",
      "submitDrawingRevisionLifecycle({",
      'request.headers.get("idempotency-key")',
      "submissionId: null",
      "lifecycle: true"
    ]) && submit.indexOf("submitDrawingRevisionLifecycle({") < submit.indexOf("createDrawingSourceSubmission({"));

  record("DEV053-H-HTTP-002 native decision exposes all three human decisions",
    has(decision, [
      'detail.actionCode === "numbering.drawing_revision_lifecycle_review"',
      'decision === "needs_info"',
      'decision === "approved" ? "approved" : decision === "needs_info" ? "needs_info" : "returned_for_correction"',
      'requireRoleAsync(request, ["R&D Manager", "Admin"])',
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
  record("DEV053-H-HTTP-007 terminal cleanup deletes transient approval graph but retains durable package data",
    has(terminalCleanup, [
      "cleanupTerminalWorkflow",
      "DELETE FROM approval_platform_decisions",
      "DELETE FROM approval_platform_events",
      "DELETE FROM approval_platform_requests",
      "DELETE FROM drawing_revision_lifecycle_reviewers",
      "DELETE FROM drawing_revision_lifecycle_workflows"
    ]) && !/DELETE FROM drawing_revision_package_(files|part_scopes)/u.test(terminalCleanup));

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
      "requireRoleAsync(request, [\"R&D Manager\", \"Admin\"])",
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

async function check053Phase1hUi() {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const results = [];
  const record = (id, passed, detail = "") => results.push({ id, passed: Boolean(passed), detail });
  const has = (source, fragments) => fragments.every((fragment) => source.includes(fragment));

  const revisions = read("src/app/numbering/revisions/page.tsx");
  const approvals = read("src/app/approvals/page.tsx");
  const workbench = read("src/components/drawing-workbench.tsx");
  const workbenchService = read("src/lib/drawing-workbench.ts");
  const workbenchRepository = read("src/lib/repositories/drawing-workbench-async-repository.ts");
  const numberingRepository = read("src/lib/repositories/numbering-async-repository.ts");

  record("DEV053-H-UI-001 native submit keeps the user on the shared revision page",
    has(revisions, [
      "data-drawing-lifecycle-next",
      "等待審核；不需要另外到送審明細頁。",
      'lifecycleNext.primaryAction === "view_progress"',
      "查看進度"
    ]) && has(revisions, ["createdSubmissionId && !lifecycleNext", "/submissions/"]));

  record("DEV053-H-UI-002 native next-state card exposes one primary action and an optional withdraw secondary",
    has(revisions, [
      '<a className="primary-button" href={lifecycleNext.canonicalHref}>',
      'secondaryActions.includes("withdraw_before_decision")',
      "撤回送審",
      "withdrawLifecycleReview"
    ]) && has(revisions, ["const canCreateRevisionSubmission", "!lifecycleNext"]));

  record("DEV053-H-UI-003 lifecycle review is reduced to approve or return, with optional reason",
    has(approvals, [
      'detail.actionCode === "numbering.drawing_revision_lifecycle_review"',
      "退回說明（選填）",
      "退回修改",
      "核准",
      "allowedDecisionsForDetail(detail)"
    ]) && !approvals.includes("此流程必須填寫退回理由"));

  record("DEV053-H-UI-004 lifecycle review hides trace and audit controls",
    has(approvals, [
      'detail.actionCode !== "numbering.drawing_revision_lifecycle_review" ? <details className="approval-trace-details">',
      "data-approval-audit-details"
    ]));

  record("DEV053-H-UI-005 completed deep links carry drawing fallback and return to latest drawing",
    has(approvals, [
      'const drawing = readInitialTextParam("drawing")',
      "?drawing=${encodeURIComponent(drawing)}",
      "response.status === 410",
      "window.location.assign(body.canonicalHref)"
    ]));

  record("DEV053-H-UI-006 drawing workbench uses the five agreed lifecycle labels",
    ["準備中", "送審中", "退回修改", "研發受控", "正式發布"].every((label) => workbenchService.includes(label)) &&
    has(workbenchRepository, ["lifecycle_state", "active_correction_reason", "drawing_revision_lifecycle_reviewers"]));

  record("DEV053-H-UI-007 exact reviewer receives review CTA; others see progress",
    has(workbenchService, [
      "const exactReviewer = Boolean",
      'label: exactReviewer ? "前往審核" : "查看進度"',
      "href: exactReviewer ? drawing.pendingApproval?.workbenchHref ?? detailHref : detailHref",
      "drawing.lifecycle.reviewerIds.includes(actor.id)"
    ]));

  record("DEV053-H-UI-008 withdrawal remains a compact drawer-header secondary action",
    has(workbenchService, [
      'kind: "withdraw_review"',
      'label: "撤回送審"',
      "drawing.lifecycle.submittedBy === actor.id || actor.canEditNonOwned",
      "drawing.lifecycle.decisionCount === 0"
    ]) && has(workbench, [
      "DrawingLifecycleSecondaryAction",
      "DrawingWorkspaceDrawer",
      "secondaryActions=",
      "Idempotency-Key"
    ]));

  record("DEV053-H-UI-009 my tasks are projected and cannot be manually completed",
    has(numberingRepository, [
      "const lifecycleTasks =",
      "drawing_revision_lifecycle_reviewers",
      "reviewer.reviewer_id = :actorId",
      'taskType: "drawing_revision_lifecycle_review"'
    ]) && !fs.existsSync(path.join(root, "src/app/numbering/tasks/page.tsx")));

  record("DEV053-H-UI-010 correction reason is visible on the shared workbench",
    has(revisions, [
      "submissionContext?.lifecycle?.state === \"correction_required\"",
      "data-drawing-correction-reason",
      "審核者說明：",
      "請修正後重新送審"
    ]));

  record("DEV053-H-UI-011 cleanup retry is a separate, non-decision action",
    has(approvals, [
      "cleanupPending",
      "/cleanup",
      "重試流程整理",
      "不會重新審核或建立第二筆送審"
    ]));

  record("DEV053-H-UI-012 approval deep-link first render is hydration-stable",
    has(approvals, [
      "const [statusFilter, setStatusFilter] = useState<StatusFilter>(\"active\")",
      "const [filtersReady, setFiltersReady] = useState(false)",
      "setFiltersReady(true)",
      "if (!filtersReady) return"
    ]));

  const failed = results.filter((result) => !result.passed);
  console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
  if (failed.length > 0) process.exit(1);
}
