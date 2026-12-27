#!/usr/bin/env node

import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const appRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const routeRoot = join(appRoot, "src", "app", "api");
const routeMap = JSON.parse(readFileSync(join(appRoot, "config", "access-control", "jenfu-route-permission-map.v2.json"), "utf8"));
// Evaluate the candidate Principal-only catalog; v1/v3 dispositions remain
// historical evidence and must not be mistaken for the new runtime decision.
const roleCatalog = JSON.parse(readFileSync(join(appRoot, "config", "access-control", "jenfu-role-catalog.v7.json"), "utf8"));
const routePolicyDispositions = JSON.parse(readFileSync(join(appRoot, "config", "access-control", "jenfu-route-policy-dispositions.v1.json"), "utf8"));
const methods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

function routeFiles(directory, found = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) routeFiles(full, found);
    else if (entry.isFile() && entry.name === "route.ts") found.push(full);
  }
  return found;
}

function exportedHandlers(sourceFile) {
  const handlers = [];
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body && statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
      if (methods.has(statement.name.text)) handlers.push({ method: statement.name.text, node: statement });
    }
    if (!ts.isVariableStatement(statement) || !statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !methods.has(declaration.name.text) || !declaration.initializer) continue;
      if (ts.isArrowFunction(declaration.initializer) || ts.isFunctionExpression(declaration.initializer)) handlers.push({ method: declaration.name.text, node: declaration });
    }
  }
  return handlers;
}

function functionGraph(sourceFile, rootName) {
  const functions = new Map();
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) functions.set(statement.name.text, statement);
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
      if (ts.isArrowFunction(declaration.initializer) || ts.isFunctionExpression(declaration.initializer)) functions.set(declaration.name.text, declaration);
    }
  }
  const root = functions.get(rootName);
  if (!root) return "";
  const visited = new Set();
  const fragments = [];
  function visit(name) {
    if (visited.has(name)) return;
    visited.add(name);
    const node = functions.get(name);
    if (!node) return;
    fragments.push(node.getText(sourceFile));
    function scan(part) {
      if (ts.isCallExpression(part) && ts.isIdentifier(part.expression) && functions.has(part.expression.text)) visit(part.expression.text);
      ts.forEachChild(part, scan);
    }
    scan(node);
  }
  visit(rootName);
  return fragments.join("\n");
}

const aiWorkloadRoutes = new Map([
  ["POST /api/ai/v1/sessions", "sessions"],
  ["GET /api/ai/v1/describe", "describe"],
  ["POST /api/ai/v1/invoke", "invoke"],
  ["POST /api/ai/v1/invoke-checked", "invoke-checked"],
  ["POST /api/ai/v1/operations/readback", "readback"],
  ["POST /api/ai/v1/connections/revoke", "revoke"],
]);

const identityProtocolRoutes = new Map([
  ["POST /api/account-invitations/accept", "acceptAccountInvitationAsync"],
  ["GET /api/account-invitations/lookup", "lookupAccountInvitationAsync"],
  ["POST /api/account-recovery/complete", "completeAccountRecoveryAsync"],
  ["POST /api/account-recovery/handoff", "requestProviderRecoveryHandoffByEmailAsync"],
  ["POST /api/account-recovery/lookup", "lookupAccountRecoveryAsync"],
  ["POST /api/auth/employee-login-intents", "issueEmployeeLoginIntentAsync"],
  ["POST /api/auth/firebase/session", "getPlatformSessionKeyRing"],
  ["GET /api/auth/google/callback", "completeGoogleOAuth"],
  ["GET /api/auth/google/start", "beginGoogleOAuth"],
  ["GET /api/auth/jenfu-sso/callback", "jenfuSsoCallback"],
  ["GET /api/auth/jenfu-sso/start", "jenfuSsoStart"],
  ["POST /api/auth/local-quick-login", "issueLocalPrincipalQuickLoginSession"],
  ["POST /api/auth/local-test-admin", "issueLocalTestAdminSession"],
  ["GET /api/auth/local-host", "localHostPeople"],
  ["POST /api/auth/local-host", "loginLocalHost"],
  ["GET /api/auth/local-sandbox/callback", "issueLocalSandboxPrincipalSession"],
  ["GET /api/auth/local-sandbox/start", "createLocalSandboxLoginState"],
  ["GET /api/auth/login", "ensureDemoUserAsync"],
  ["POST /api/auth/login", "verifyPassword"],
  ["POST /api/auth/logout", "verifyJenfuPrincipalSession"],
  ["GET /api/auth/mode", "getFirebaseWebConfig"],
  ["POST /api/auth/token", "generateToken"],
  ["POST /api/internal/pdm-session-publication/v2", "handlePdmSessionPublication"],
  ["POST /api/internal/pdm-session-publication/v2/readback", "handlePdmSessionPublication"],
  ["POST /api/internal/pdm-session-revocation/v1", "handlePdmSessionRevocation"],
  ["POST /api/internal/pdm-session-revocation/v1/readback", "handlePdmSessionRevocation"],
  ["POST /api/internal/pdm-session-revocation/v1/reviewer-bootstrap", "handlePdmReviewerBootstrap"]
]);
const principalSessionRoutes = new Map([
  ["GET /api/numbering/permissions", ["principalSessionTokenFromRequest", "evaluatePrincipalWorkspacePermissions"]],
  ["GET /api/auth/agent-status", ["principalSessionTokenFromRequest", "withVerifiedJenfuPrincipalRequest"]],
  ["GET /api/auth/me", ["principalSessionTokenFromRequest", "withVerifiedJenfuPrincipalRequest"]],
  ["GET /api/account/sessions", ["principalSessionTokenFromRequest", "withVerifiedJenfuPrincipalRequest"]],
  ["POST /api/account/sessions/[sessionId]/revoke",
    ["principalSessionTokenFromRequest", "withVerifiedJenfuPrincipalRequest", "isAllowedRequestOrigin"]]
]);
const principalCompanyReadRoutes = new Map([
  ["GET /api/numbering/drawings/[drawingNumber]/attachments", {
    helper: "withPrincipalNumberingCompanyRead", sharedBoundary: true,
    permissions: ["numbering.drawings.view", "numbering.attachments.manage"]
  }],
  ["GET /api/parts/[partNumber]/attachments", {
    helper: "withPrincipalNumberingCompanyRead", sharedBoundary: true,
    permissions: ["numbering.search", "numbering.attachments.manage"]
  }],
  ["GET /api/parts/[partNumber]/attachments/[attachmentId]/previews", {
    helper: "withPrincipalNumberingCompanyRead", sharedBoundary: true,
    permissions: ["numbering.search"]
  }],
  ["GET /api/parts", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.search"]
  }],
  ["GET /api/numbering/roots/[rootCode]/submission-readiness", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.search"]
  }],
  ["GET /api/numbering/export-jobs", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.reports"]
  }],
  ["GET /api/numbering/export-jobs/[jobId]", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.reports"]
  }],
  ["GET /api/numbering/monthly-audit-reports", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.reports"]
  }],
  ["GET /api/numbering/monthly-audit-reports/[reportId]", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.reports"]
  }],
  ["GET /api/numbering/search", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.search"]
  }],
  ["GET /api/numbering/drawings/resolve", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.drawings.view"]
  }],
  ["GET /api/numbering/drawings", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.drawings.view", "approval.request.decide"]
  }],
  ["GET /api/numbering/series-codes", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.search", "numbering.drawings.view", "numbering.create"]
  }],
  ["GET /api/numbering/roots/[rootCode]/append-policy", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.search"]
  }],
  ["GET /api/numbering/roots/[rootCode]", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.search", "numbering.draft.update",
      "numbering.link_variant", "approval.request.decide", "numbering.publish",
      "numbering.candidate.review.submit"]
  }],
  ["GET /api/numbering/records/preview", {
    helper: "withPrincipalNumberingCompanyRead",
    permissions: ["numbering.create"]
  }]
]);
export function validateReceiptDelegation(source) {
  containsAll(source, [
    'withBomRoute(original, "src/app/api/pdm/boms/[bomId]/works/[workId]/route.ts", "PATCH"',
    '"numbering.workspace.update"', 'lookupOnly: true',
    'headers.set("x-pdm-receipt-only", "1")',
    'await handler(original,', 'await create(original)', '[401,403,503].includes(result.status)',
    ...["records", "roots/[rootCode]/parts", "roots/[rootCode]/drawings", "roots/[rootCode]/drawing-part"]
      .map(path => `from "../${path}/route"`)
  ], "POST /api/numbering/receipt");
}

const publicStatusRoutes = new Map([
  ["GET /api/service-status", "ai_pdm_core.service_notice"],
  ["GET /api/health/ready", "verifyAsyncDatabaseReadiness"],
  ["GET /api/production-slice/status", "productionSliceClientStatus"],
  ["GET /api/numbering/state-flow/status", "numberStateFlowV1ClientStatus"]
]);
const windowsServiceRoutes = new Map([
  ["POST /api/assembly-analysis-jobs/claim", {category:"windows_service_device",markers:["assemblyJobRequest(request, \"claim\""]}],
  ["GET /api/assembly-analysis-jobs/[jobId]/content", {category:"windows_service_device",markers:["assemblyJobRequest(request, \"content\""]}],
  ["POST /api/assembly-analysis-jobs/[jobId]/heartbeat", {category:"windows_service_device",markers:["assemblyJobRequest(request, \"heartbeat\""]}],
  ["POST /api/assembly-analysis-jobs/[jobId]/complete", {category:"windows_service_device",markers:["assemblyJobRequest(request, \"complete\""]}],
  ["POST /api/windows-service/enroll", {
    category: "windows_service_enrollment",
    markers: ["WindowsServiceDeviceRepository", ".enroll({", "sourceKey", "WINDOWS_SERVICE_PROTOCOL_VERSION"]
  }],
  ["GET /api/windows-service/self", {
    category: "windows_service_device",
    markers: ["authenticateWindowsServiceDevice(request", "bootstrap: true"]
  }],
  ["POST /api/windows-service/start", {
    category: "windows_service_device",
    markers: ["authenticateWindowsServiceDevice(request", "bootstrap: true", ".start({"]
  }],
  ["POST /api/windows-service/heartbeat", {
    category: "windows_service_device",
    markers: ["windowsServiceReport(request, false)"]
  }],
  ["POST /api/windows-service/report", {
    category: "windows_service_device",
    markers: ["windowsServiceReport(request, true)"]
  }],
  ["GET /api/windows-service/jobs/[kind]/[jobId]", {
    category: "windows_service_device",
    markers: ["authenticateWindowsServiceDevice(request, { deviceOnly: true })", "worker_completion_json", "actor.companyId", "receipt.workerId !== actor.id"]
  }]
]);
const retiredRoutes = new Map([
  ["PUT /api/policy/management", "PDM_POLICY_FILE_EDITOR_RETIRED"],
  ["POST /api/numbering/drawing-revisions/submissions", "DRAWING_REVISION_LEGACY_WORKFLOW_RETIRED"],
  ["POST /api/numbering/drawing-revisions/fff-assessments", "DRAWING_REVISION_LEGACY_WORKFLOW_RETIRED"],
  ["POST /api/submissions", "GENERIC_SUBMISSION_RETIRED"],
  ["GET /api/submissions/revision-suggestion", "GENERIC_SUBMISSION_RETIRED"],
  ["POST /api/submissions/revision-suggestion", "GENERIC_SUBMISSION_RETIRED"],
  ["POST /api/settings/access/role-capabilities/commands/[commandId]/resolve-unknown", "ROLE_CAPABILITY_MUTATION_RETIRED"],
  ["POST /api/settings/access/role-capabilities/preview", "ROLE_CAPABILITY_MUTATION_RETIRED"],
  ["POST /api/settings/access/role-capabilities/publish", "ROLE_CAPABILITY_MUTATION_RETIRED"],
  ["GET /api/numbering/drawings/[drawingNumber]/submission-context", "DRAWING_SOURCE_SUBMISSION_RETIRED"],
  ["GET /api/numbering/drawings/[drawingNumber]/submission-readiness", "DRAWING_SOURCE_SUBMISSION_RETIRED"],
  ["GET /api/numbering/drawings/[drawingNumber]/submission-workbench", "DRAWING_SOURCE_SUBMISSION_RETIRED"],
  ["POST /api/numbering/drawings/[drawingNumber]/submissions", "DRAWING_SOURCE_SUBMISSION_RETIRED"],
  ["POST /api/numbering/drawings/[drawingNumber]/attachments", "DRAWING_REFERENCE_UPLOAD_RETIRED"],
  ["POST /api/numbering/reviews/[reviewId]/approve-confirmed-impact-release", "handleDrawingRevisionReviewAction"],
  ["POST /api/numbering/reviews/[reviewId]/confirm-original-part-reuse", "handleDrawingRevisionReviewAction"],
  ["POST /api/numbering/reviews/[reviewId]/return-for-replacement-part", "handleDrawingRevisionReviewAction"]
]);
const explicitPermissionCalls = new Map([
  ["GET /api/notifications", ["settings.storage_evidence.view"]],
  ["GET /api/numbering/admin/matrix", ["settings.admin_matrix"]],
  ["PATCH /api/numbering/admin/matrix", ["settings.admin_matrix"]],
  ["POST /api/numbering/admin/matrix", ["settings.admin_matrix"]],
  ["POST /api/numbering/approval-decisions", ["approval.request.decide"]],
  ["GET /api/numbering/drawings", ["approval.request.decide"]],
  ["POST /api/submissions/[id]/cancel", ["submission.view", "submission.review"]]
]);
const centralPermissionGuard = /\b(?:requirePdmRouteAuthorizationAsync|requireNumbering(?:Permission|Page|Action|CompanyPermission)Async|requireNumberingPlatformCommandAsync|withTransferReviewCommand|requireNumberState(?:Read|Command)AccessAsync|resolveDev087RouteActor|resolveRelationMatrixActor)\s*\(/u;
const sessionGuard = /\brequireAuthAsync\s*\(/u;
const workerCapabilityGuard = /\b(?:authenticateWorkerService)\s*\(/u;
function containsAll(source, needles, label) {
  for (const needle of needles) {
    if (!source.includes(needle)) throw new Error(`${label}: required boundary implementation missing ${needle}`);
  }
}

/** This identity issuer is deliberately local-only; it is not a permission bypass for API routes. */
export function validateLocalTestAdminIdentityBoundary(routeSource, helperSource) {
  const sourceFile = (name, source) => ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const route = functionGraph(sourceFile("local-test-admin/route.ts", routeSource), "POST");
  const helper = sourceFile("local-test-admin.ts", helperSource);
  containsAll(route, ["isLocalTestAdminAvailable(request)", "issueLocalTestAdminSession(request)", "status: 404"],
    "local test identity route");
  containsAll(functionGraph(helper, "isLocalTestAdminRequested"), [
    'environment.PDM_LOCAL_TEST_ADMIN !== "1"', 'environment.NODE_ENV !== "development"',
    "environment.K_SERVICE", "environment.K_REVISION", "environment.FUNCTION_TARGET",
    "environment.FUNCTION_NAME", "environment.FIREBASE_CONFIG", "isLocalPrincipalSandboxRequested(environment)",
  ], "local test development boundary");
  containsAll(functionGraph(helper, "isLocalTestAdminAvailable"), [
    "isLocalTestAdminRequested()", "isLoopbackHost(new URL(request.url).hostname)",
  ], "local test loopback boundary");
  containsAll(functionGraph(helper, "getLocalTestAdminRuntime"), [
    "getLocalSandboxPrincipalRuntime()", "assertLocalSandboxRequest(request, runtime.config",
    "listenAddress: runtime.listenAddress", "runtime.target.generation", "runtime.target.fixtureHash",
    "runtime.target.targetFingerprint", "inet_server_addr()", "shobj_description", "AS target_valid",
  ], "local test origin and isolated target boundary");
  containsAll(functionGraph(helper, "issueLocalTestAdminSession"), [
    'request.method !== "POST"', "getLocalTestAdminRuntime(request, { browserMutation: true })",
    "readLocalJsonBody(request)", "ensure_local_test_admin_v1", "issueJenfuPrincipalSession",
    "JenfuPrincipalSessionRegistry(snapshot).register(claims)",
  ], "local test native session issuance");
  if (/\bfetch\s*\(|\b(?:runtime|local)\.(?:client|ports)\s*(?:\.|\[)|\b(?:orgmaster|platform)_contract\./u.test(helperSource)) {
    throw new Error("local test identity issuer must not call SSO/HTTP or upstream authority");
  }
}

function validateRoutePolicyDispositions() {
  if (routePolicyDispositions.contractVersion !== "jenfu.platform-entitlement.v1" || routePolicyDispositions.applicationId !== "ai-pdm") {
    throw new Error("DEV-121 route-policy disposition contract mismatch");
  }
  const allowed = new Set(routePolicyDispositions.allowedDispositions);
  const seen = new Set();
  for (const entry of routePolicyDispositions.entries) {
    if (!entry || typeof entry.code !== "string" || !entry.code.trim() || seen.has(entry.code)) {
      throw new Error("DEV-121 route-policy disposition has a missing or duplicate code");
    }
    if (!allowed.has(entry.disposition)) throw new Error(`DEV-121 route-policy disposition is invalid: ${entry.code}`);
    if (!Array.isArray(entry.evidenceRequired) || entry.evidenceRequired.length === 0) {
      throw new Error(`DEV-121 route-policy disposition evidence is missing: ${entry.code}`);
    }
    seen.add(entry.code);
  }
  return new Map(routePolicyDispositions.entries.map((entry) => [entry.code, entry]));
}

function dispositionResolutionIssues(entry, catalogPermissionCodes) {
  if (entry.disposition === "pending_owner_decision") return [];
  const resolution = entry.resolution;
  const issues = [];
  if (!resolution || typeof resolution !== "object") return ["resolution_record_missing"];
  if (!Array.isArray(resolution.evidenceRefs) || resolution.evidenceRefs.length === 0 || resolution.evidenceRefs.some((ref) => typeof ref !== "string" || !ref.trim())) issues.push("evidence_refs_missing");
  if (typeof resolution.allowOrDenyCase !== "string" || !["allow", "deny"].includes(resolution.allowOrDenyCase)) issues.push("allow_or_deny_case_invalid");
  if (entry.disposition === "reuse_existing") {
    if (typeof resolution.canonicalPermissionCode !== "string" || !catalogPermissionCodes.has(resolution.canonicalPermissionCode)) issues.push("canonical_permission_code_invalid");
    if (resolution.allowOrDenyCase !== "allow") issues.push("reuse_existing_requires_allow");
  }
  if (entry.disposition === "add_catalog_grant") {
    if (resolution.catalogPermissionCode !== entry.code) issues.push("catalog_permission_code_mismatch");
    if (!catalogPermissionCodes.has(entry.code)) issues.push("catalog_permission_code_not_published");
    if (typeof resolution.targetCatalogVersion !== "string" || !resolution.targetCatalogVersion.trim()) issues.push("target_catalog_version_missing");
    if (resolution.allowOrDenyCase !== "allow") issues.push("add_catalog_grant_requires_allow");
  }
  if (entry.disposition === "deny_or_retire") {
    if (![403, 410].includes(resolution.expectedStatus)) issues.push("expected_status_must_be_403_or_410");
    if (!["deny", "retire"].includes(resolution.outcome)) issues.push("deny_or_retire_outcome_invalid");
    if (resolution.allowOrDenyCase !== "deny") issues.push("deny_or_retire_requires_deny");
  }
  return issues;
}

function permissionReferences(sourceFile) {
  const references = [];
  const lineAt = (node) => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
  const literalAt = (node, index, callName) => {
    const argument = node.arguments[index];
    if (argument && (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument))) {
      references.push({ code: argument.text, call: callName, line: lineAt(node) });
    }
  };
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (["requireNumberingPermissionAsync", "requireNumberingPageAsync", "requireNumberingActionAsync", "canUserUseNumberingActionAsync", "requireNumberStateReadAccessAsync", "requireNumberStateCommandAccessAsync"].includes(name)) literalAt(node, 1, name);
      if (name === "requireNumberingCompanyPermissionAsync") literalAt(node, 2, name);
      if (["requireNumberingPlatformCommandAsync", "withTransferReviewCommand"].includes(name) && node.arguments[1] && ts.isObjectLiteralExpression(node.arguments[1])) {
        let actionCode = "";
        let permissionCode = "";
        for (const property of node.arguments[1].properties) {
          if (!ts.isPropertyAssignment(property) || !(ts.isStringLiteral(property.initializer) || ts.isNoSubstitutionTemplateLiteral(property.initializer))) continue;
          if (property.name.getText(sourceFile) === "action") actionCode = property.initializer.text;
          if (property.name.getText(sourceFile) === "permissionCode") permissionCode = property.initializer.text;
        }
        if (name === "withTransferReviewCommand" && actionCode === "transfer.package.review.decide") permissionCode = "approval.request.decide";
        if (permissionCode || actionCode) references.push({ code: permissionCode || actionCode, call: name, line: lineAt(node) });
      }
      if (name === "checkNumberingPermissionAsync" && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])) {
        for (const property of node.arguments[0].properties) {
          if (ts.isPropertyAssignment(property) && property.name.getText(sourceFile) === "permissionCode" && (ts.isStringLiteral(property.initializer) || ts.isNoSubstitutionTemplateLiteral(property.initializer))) {
            references.push({ code: property.initializer.text, call: name, line: lineAt(node) });
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return references;
}

function main() {
  const dispositionByCode = validateRoutePolicyDispositions();
  const observedMethods = new Map();
  const sourceCache = new Map();
  const permissionCodeReferences = [];
  const categories = new Map();
  function assign(key, category) {
    if (categories.has(key)) throw new Error(`DEV-121 route classified more than once: ${key}`);
    categories.set(key, category);
  }
  for (const file of routeFiles(routeRoot)) {
    const relativeFile = relative(appRoot, file).split(sep).join("/");
    const routePath = `/api/${relative(routeRoot, file).split(sep).join("/").replace(/\/route\.ts$/u, "")}`;
    const text = readFileSync(file, "utf8");
    sourceCache.set(relativeFile, text);
    const sourceFile = ts.createSourceFile(relativeFile, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    permissionCodeReferences.push(...permissionReferences(sourceFile).map((reference) => ({ ...reference, source: relativeFile })));
    for (const handler of exportedHandlers(sourceFile)) {
      const key = `${handler.method} ${routePath}`;
      observedMethods.set(key, { relativeFile, sourceFile });
      const mapped = routeMap.entries.filter((entry) => entry.path === relativeFile && entry.method === handler.method);
      if (mapped.length > 0) {
        const graph = functionGraph(sourceFile, handler.method);
        if (relativeFile === "src/app/api/submissions/[id]/shares/route.ts") {
          if (handler.method === "GET" && (!graph.includes("withPrincipalSharePermission") ||
              !graph.includes("authorizePrincipalSubmissionShareInSnapshot") || !graph.includes("submission.share"))) {
            throw new Error(`${key}: Principal share management read boundary missing`);
          }
          if (handler.method === "POST" && (!graph.includes("executePrincipalReadonlyShareCommand") ||
              !graph.includes("pdm.submission_share.create"))) {
            throw new Error(`${key}: Principal share create command boundary missing`);
          }
        }
        if (relativeFile === "src/app/api/submissions/[id]/shares/[shareId]/route.ts" &&
            (!graph.includes("executePrincipalReadonlyShareCommand") ||
             !graph.includes("pdm.submission_share.revoke"))) {
          throw new Error(`${key}: Principal share revoke command boundary missing`);
        }
        if (relativeFile === "src/app/api/public/shares/[token]/route.ts" ||
            relativeFile === "src/app/api/public/shares/[token]/package/route.ts") {
          if (!graph.includes("withPrincipalSharePermission") ||
              !graph.includes("getAuthorizedPublicShareInSnapshot") || !graph.includes("submission.view")) {
            throw new Error(`${key}: public share route must require verified Principal and submission.view`);
          }
        }
        if (relativeFile === "src/app/api/public/shares/[token]/package/route.ts" &&
            !graph.includes("deliverPrincipalReleasePackage")) {
          throw new Error(`${key}: public share package must use Principal audited delivery`);
        }
        if (relativeFile === "src/app/api/public/shares/[token]/responses/route.ts" &&
            (!graph.includes("withPrincipalIdentityOnlyShareRoute") ||
             !graph.includes("supplier_reply_policy_unavailable") ||
             graph.includes("createSupplierPortalResponseAsync"))) {
          throw new Error(`${key}: unpublished supplier-reply policy must remain Principal-gated and mutation-free`);
        }
        if (relativeFile === "src/app/api/public/shares/[token]/responses/route.ts" &&
            mapped.every((entry) => entry.authorizationMode === "authenticated_domain")) {
          assign(key, "authenticated_domain");
          continue;
        }
        if (mapped.every((entry) => entry.authorizationMode === "retired" && entry.discriminator === null)) {
          const marker = retiredRoutes.get(key);
          if (!marker || !graph.includes(marker) || !/status:\s*410/u.test(graph) ||
            centralPermissionGuard.test(graph) || sessionGuard.test(graph)) {
            throw new Error(`${key}: retired manifest route still enters an authorization caller`);
          }
          assign(key, "retired_route");
        } else {
          assign(key, "permission_manifest");
        }
        continue;
      }
      const graph = functionGraph(sourceFile, handler.method);
      const windowsServiceRoute = windowsServiceRoutes.get(key);
      if (windowsServiceRoute) {
        containsAll(graph, windowsServiceRoute.markers, key);
        if (key === "POST /api/windows-service/report" || key === "POST /api/windows-service/heartbeat") {
          containsAll(readFileSync(join(appRoot, "src/lib/windows-service-report.ts"), "utf8"),
            ["authenticateWindowsServiceDevice(request", "if (\"response\" in authentication)", ".heartbeat({", "actor.deviceId", "actor.instanceId"], key);
        }
        if(relativeFile.startsWith("src/app/api/assembly-analysis-jobs/")) {
          containsAll(readFileSync(join(appRoot,"src/lib/assembly-job-http.ts"),"utf8"),["authenticateWindowsServiceDevice(request, { deviceOnly: true })","readAssemblyLease(request)","8 * 1024 * 1024"],key);
          containsAll(readFileSync(join(appRoot,"src/lib/assembly-analysis-jobs.ts"),"utf8"),["requireAssemblyPackageJobAuthority", "lease_owner_id", "lease_token", "selection_version", "archive_sha256"],key);
        }
        if (centralPermissionGuard.test(graph) || sessionGuard.test(graph) || workerCapabilityGuard.test(graph)) {
          throw new Error(`${key}: Windows service route crossed into a human-session or legacy-worker guard`);
        }
        assign(key, windowsServiceRoute.category);
        continue;
      }
      const principalSessionMarkers = principalSessionRoutes.get(key);
      if (principalSessionMarkers) {
        if (principalSessionMarkers.some((name) => !graph.includes(name + "(")) ||
            !/if\s*\(!principalToken\)\s*return\s+principalRequestFailure\s*\(/u.test(graph) ||
            centralPermissionGuard.test(graph) || sessionGuard.test(graph) ||
            /(?:verifyJenfuPlatformSessionV1|verifyPlatformSessionV2|getLegacySessionPayload)\s*\(/u.test(graph)) {
          throw new Error(key + ": Principal session boundary missing or old authorization restored");
        }
        assign(key, "authenticated_domain");
        continue;
      }
      const principalCompanyRead = principalCompanyReadRoutes.get(key);
      if (principalCompanyRead) {
        let boundaryGraph = graph;
        if (principalCompanyRead.sharedBoundary) {
          if (!text.includes('from "@/lib/principal-numbering-read"')) throw new Error(key + ": shared Principal reader import missing");
          const numberingReader = readFileSync(join(appRoot, "src/lib/principal-numbering-read.ts"), "utf8");
          const companyReader = readFileSync(join(appRoot, "src/lib/principal-company-read.ts"), "utf8");
          containsAll(numberingReader, ["withPrincipalCompanyRead(request", "requestedNumberingCompanyCodeFromRequest(request)"], key);
          containsAll(companyReader, ["withVerifiedJenfuPrincipalRequest", "resolvePrincipalCompanyContextInSnapshot",
            "evaluatePrincipalWorkspacePermissionsInSnapshot", "return read(snapshot", "principalRequestFailure"], key);
          boundaryGraph += numberingReader + companyReader;
        }
        if (!graph.includes(principalCompanyRead.helper + "(") ||
            !boundaryGraph.includes("principalSessionTokenFromRequest(request)") ||
            !graph.includes("auth_session_invalid") || !/status:\s*401/u.test(graph) ||
            !boundaryGraph.includes("principal_authorization_unavailable") ||
            !/status:\s*503/u.test(boundaryGraph) ||
            principalCompanyRead.permissions.some((permission) => !graph.includes(permission)) ||
            centralPermissionGuard.test(graph) || sessionGuard.test(graph)) {
          throw new Error(key + ": Principal company read boundary missing or old authorization restored");
        }
        assign(key, "principal_company_read");
        continue;
      }
      if (key === "POST /api/numbering/receipt") {
        validateReceiptDelegation(text);
        assign(key, "authenticated_domain");
        continue;
      }
      if (key === "GET /api/service-status") {
        containsAll(text, ['"no-store"', 'SELECT event_id, starts_at, updated_at, expires_at FROM ai_pdm_core.service_notice',
          'WHERE NOT cancelled AND expires_at > statement_timestamp()', 'status:503'], key);
      }
      if (centralPermissionGuard.test(graph)) {
        for (const permissionCode of explicitPermissionCalls.get(key) ?? []) {
          if (!graph.includes(permissionCode)) throw new Error(`${key}: canonical permission ${permissionCode} missing`);
        }
        assign(key, "central_permission_guard");
        continue;
      }
      if (sessionGuard.test(graph)) { assign(key, "authenticated_domain"); continue; }
      if (workerCapabilityGuard.test(graph)) { assign(key, "worker_capability"); continue; }
      const aiAction = aiWorkloadRoutes.get(key);
      if (aiAction) {
        containsAll(text, ['import { handleAiApp } from "@/lib/ai-app-http"', `return handleAiApp(request, "${aiAction}")`], key);
        containsAll(readFileSync(join(appRoot, "src/lib/ai-app-http.ts"), "utf8"), [
          "await authenticateAiWorkload(request,", "await exchangeAiHandoff(", "await establishAiSession(",
          "await revokeAiConnection(", "await invokeAiSession(", "await withAiSession(",
        ], key);
        assign(key, "authenticated_domain");
        continue;
      }
      const identityMarker = identityProtocolRoutes.get(key);
      if (identityMarker) {
        if (!graph.includes(identityMarker)) throw new Error(`${key}: identity protocol handler lost ${identityMarker}`);
        if (key === "POST /api/auth/local-test-admin") {
          validateLocalTestAdminIdentityBoundary(text, readFileSync(join(appRoot, "src/lib/local-test-admin.ts"), "utf8"));
        }
        if (key === "POST /api/auth/logout" &&
            /(?:verifyJenfuPlatformSessionV1|verifyPlatformSessionV2|getLegacySessionPayload|getSessionUserAsync)\s*\(/u.test(graph)) {
          throw new Error("POST /api/auth/logout: retired session authorization restored");
        }
        assign(key, "identity_protocol");
        continue;
      }
      const publicStatusMarker = publicStatusRoutes.get(key);
      if (publicStatusMarker) {
        if (!graph.includes(publicStatusMarker)) throw new Error(`${key}: public status handler lost ${publicStatusMarker}`);
        assign(key, "public_status");
        continue;
      }
      if (key.startsWith("GET /api/public/shares/") || key.startsWith("POST /api/public/shares/")) {
        throw new Error(`${key}: public share route is missing an explicit Principal route policy`);
      }
      const retiredMarker = retiredRoutes.get(key);
      if (retiredMarker) {
        if (!graph.includes(retiredMarker)) throw new Error(`${key}: retired route marker ${retiredMarker} missing`);
        assign(key, "retired_route");
      }
    }
  }

  for (const routeMapEntry of routeMap.entries) {
    const routePath = routeMapEntry.path.replace(/^src\/app\/api/u, "/api").replace(/\/route\.ts$/u, "");
    const key = `${routeMapEntry.method} ${routePath}`;
    if (!observedMethods.has(key)) throw new Error(`DEV-121 permission manifest points to a missing API handler: ${key}`);
  }
  for (const expected of [aiWorkloadRoutes, identityProtocolRoutes, principalSessionRoutes, principalCompanyReadRoutes, publicStatusRoutes, windowsServiceRoutes, retiredRoutes]) {
    for (const key of expected.keys()) if (!observedMethods.has(key)) throw new Error(`DEV-121 public/retired route allowlist is stale: ${key}`);
  }
  for (const key of explicitPermissionCalls.keys()) if (!observedMethods.has(key)) throw new Error(`DEV-121 permission route assertion is stale: ${key}`);
  const unclassified = [...observedMethods.keys()].filter((key) => !categories.has(key));
  if (unclassified.length) throw new Error(`DEV-121 API methods have no authorization class: ${unclassified.join(", ")}`);

  const directRoleGates = [];
  for (const [relativeFile, source] of sourceCache) {
    if (/(?:auth\.user|user|session)\.role\s*(?:===|!==|==|!=)/u.test(source)) directRoleGates.push(relativeFile);
  }
  if (directRoleGates.length) throw new Error(`Direct role checks remain in API routes: ${directRoleGates.join(", ")}`);

  const guardedSource = (path) => readFileSync(join(appRoot, ...path.split("/")), "utf8");
  containsAll(guardedSource("src/lib/numbering-permission-async.ts"), ["assertJenfuEnforcePrerequisites", "JenfuPrincipalAdmissionRepository", "JenfuEntitlementRepository", "readOnly: true"], "central authorization evaluator");
  containsAll(guardedSource("src/lib/numbering-permission-guard.ts"), ["checkNumberingPermissionAsync"], "numbering permission helpers");
  containsAll(guardedSource("src/lib/numbering-company-permission.ts"), ["requirePrincipalNumberingPermissionAsync", "authorizationActor.companyId"], "numbering company permission helper");
  containsAll(guardedSource("src/lib/number-state-flow-api.ts"), ["requireNumberingCompanyPermissionAsync", "requireNumberingPlatformCommandAsync"], "number-state helpers");
  containsAll(guardedSource("src/lib/platform-command-context.ts"), ["requirePrincipalNumberingPermissionAsync", "resolveJenfuRoutePolicyFromRequest"], "Platform command helper");
  for (const path of ["src/app/api/transfer-packages/[id]/route.ts",
    "src/app/api/transfer-packages/[id]/items/route.ts",
    "src/app/api/transfer-packages/[id]/items/[itemId]/route.ts",
    "src/app/api/transfer-packages/[id]/cancel/route.ts"]) {
    containsAll(guardedSource(path), ["requireNumberStateCommandAccessAsync", "access.metadata"], `Principal transfer route ${path}`);
  }
  containsAll(guardedSource("src/lib/repositories/transfer-package-async-repository.ts"),
    ["principalDecision", "principalCanManageTransferPackageInSnapshot"], "transfer package owner guard");
  containsAll(guardedSource("src/lib/transfer-package-principal-resource.ts"),
    ["principal_accounts", "decision.principalId !== input.actorPrincipalId"], "Principal transfer resource guard");
  containsAll(guardedSource("src/lib/pdm-dev087-route.ts"), ["requireNumberingPageAsync", "resolveDev087RouteActor"], "DEV-087 route helpers");
  containsAll(guardedSource("src/app/api/numbering/reviews/_review-action-handler.ts"), ["DRAWING_REVISION_LEGACY_WORKFLOW_RETIRED", "status: 410"], "retired review actions");
  containsAll(guardedSource("src/lib/platform-command-context.ts"), ["input.permissionCode ?? input.action", "scopes: [input.action]", "principalAuthorization"], "business action and permission separation");
  containsAll(guardedSource("src/lib/platform-command-service.ts"), [
    "resourceBinding?.kind === \"submission_share\"", "pdm.submission_share.create",
    "pdm.submission_share.revoke", "PLATFORM_PRINCIPAL_COMMAND_RESOURCE_BINDING_INVALID",
    "ai_pdm_core.readonly_shares", "submission.status !== \"Released\""
  ], "narrow Principal submission-share command scope");
  containsAll(guardedSource("src/lib/principal-readonly-share.ts"), [
    "withVerifiedJenfuPrincipalRequest", "submission.view", "submission.share",
    "share.status !== \"active\"", "submission.status !== \"Released\"",
    "submission.company_id !== resource.company_id"
  ], "Principal share read boundary");
  containsAll(guardedSource("src/lib/principal-readonly-share-command.ts"), [
    "permissionCode: \"submission.share\"", "scopeResolver !== \"submission company\"",
    "resourceBinding: { kind: \"submission_share\""
  ], "Principal share command authorization");
  const catalogPermissionCodes = new Set(roleCatalog.roles.flatMap((role) => role.permissions.map((permission) => permission.code)));
  for (const codes of explicitPermissionCalls.values()) {
    for (const code of codes) if (!catalogPermissionCodes.has(code)) throw new Error(`Canonical permission is missing from the application role catalog: ${code}`);
  }
  const unsupportedPermissionReferences = permissionCodeReferences.filter((reference) => !catalogPermissionCodes.has(reference.code));
  const unsupportedPermissionCodes = [...new Set(unsupportedPermissionReferences.map((reference) => reference.code))].sort().map((code) => ({
    code,
    disposition: dispositionByCode.get(code)?.disposition ?? "missing_disposition",
    evidenceRequired: dispositionByCode.get(code)?.evidenceRequired ?? [],
    resolutionIssues: dispositionByCode.has(code) ? dispositionResolutionIssues(dispositionByCode.get(code), catalogPermissionCodes) : ["disposition_record_missing"],
    referenceCount: unsupportedPermissionReferences.filter((reference) => reference.code === code).length,
    routeFiles: [...new Set(unsupportedPermissionReferences.filter((reference) => reference.code === code).map((reference) => reference.source))].sort(),
    references: unsupportedPermissionReferences
      .filter((reference) => reference.code === code)
      .map(({ source, call, line }) => ({ source, call, line }))
      .sort((left, right) => left.source.localeCompare(right.source) || left.line - right.line || left.call.localeCompare(right.call))
  }));
  const missingDispositions = unsupportedPermissionCodes.filter((entry) => entry.disposition === "missing_disposition").map((entry) => entry.code);
  const pendingDispositions = unsupportedPermissionCodes.filter((entry) => entry.disposition === "pending_owner_decision").map((entry) => entry.code);
  const unresolvedDispositions = unsupportedPermissionCodes.filter((entry) => entry.disposition !== "pending_owner_decision" && entry.resolutionIssues.length > 0).map((entry) => entry.code);

  const counts = Object.fromEntries([...new Set(categories.values())].sort().map((category) => [category, [...categories.values()].filter((value) => value === category).length]));
  const status = missingDispositions.length || pendingDispositions.length || unresolvedDispositions.length
    ? "BLOCKED_ROUTE_POLICY_DISPOSITION"
    : "PASS";
  process.stdout.write(`${JSON.stringify({ status, catalogVersion: roleCatalog.catalogVersion, apiRouteFiles: sourceCache.size, apiMethods: observedMethods.size, permissionManifestMethods: counts.permission_manifest ?? 0, authorizationClasses: counts, directRoleGateFiles: directRoleGates.length, explicitPermissionAssertions: explicitPermissionCalls.size, unsupportedPermissionCodeCount: unsupportedPermissionCodes.length, unsupportedPermissionCodes, missingDispositions, pendingDispositions, unresolvedDispositions, allMethodsClassified: true, productionWrites: false })}\n`);
  if (status !== "PASS") process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
