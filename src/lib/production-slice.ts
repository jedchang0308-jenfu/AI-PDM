
import { isPrincipalTransferReviewRequestId } from "@/lib/transfer-review-request-id";

export const OFFICIAL_NUMBERING_DRAFT_SLICE = "official-numbering-draft";
export const PRODUCTION_SLICE_UNOPENED_CODE = "feature_not_open_in_production_slice";
export const PRODUCTION_SLICE_UNOPENED_MESSAGE = "此功能未納入本次編號建立 production slice。";
export const PRODUCTION_NUMBERING_LIFECYCLE_GATE_ENV = "PDM_PRODUCTION_NUMBERING_LIFECYCLE_GATE";
export const PRODUCTION_NUMBERING_LIFECYCLE_GATES = ["containment", "draft-obsolete", "formal-obsolete"] as const;
export type ProductionNumberingLifecycleGate = (typeof PRODUCTION_NUMBERING_LIFECYCLE_GATES)[number];
export type ProductionNumberingLifecycleCapability = {
  gate: ProductionNumberingLifecycleGate;
  configured: boolean;
  valid: boolean;
  draftObsoleteOpen: boolean;
  formalObsoleteOpen: boolean;
};

type EnvLike = Record<string, string | undefined>;

type ProductionSliceState = {
  configured: boolean;
  active: boolean;
  mode: string;
  localFullFunctionValidation: boolean;
};

const openPagePaths = [
  "/",
  "/login",
  "/parts",
  "/numbering/create",
  "/numbering/request",
  "/numbering/search",
  "/numbering/drawings",
  "/numbering/part-drafts",
  "/upload",
  "/handoff",
  "/settings/accounts",
  "/settings/account-invitations",
  "/account/security",
  "/account-recovery",
  "/account-recovery/request",
  "/production-slice-blocked"
];

const alwaysAllowedApiMutationMatchers: Array<{ method: string; pattern: RegExp }> = [
  { method: "POST", pattern: /^\/api\/internal\/pdm-session-publication\/v2(?:\/readback)?$/u },
  // Dedicated workload authentication and the feature switch live in the route.
  { method: "POST", pattern: /^\/api\/internal\/pdm-session-revocation\/v1(?:\/(?:readback|reviewer-bootstrap))?$/u },
  { method: "POST", pattern: /^\/api\/auth\/login$/ },
  { method: "POST", pattern: /^\/api\/auth\/logout$/ },
  { method: "POST", pattern: /^\/api\/auth\/employee-login-intents$/ },
  { method: "POST", pattern: /^\/api\/auth\/firebase\/session$/ },
  { method: "POST", pattern: /^\/api\/account-invitations\/accept$/ },
  { method: "POST", pattern: /^\/api\/account-recovery\/lookup$/ },
  { method: "POST", pattern: /^\/api\/account-recovery\/complete$/ },
  { method: "POST", pattern: /^\/api\/account-recovery\/handoff$/ },
  { method: "POST", pattern: /^\/api\/account\/sessions\/[^/]+\/revoke$/ }
];

const editSessionPath = /^\/api\/pdm\/edit-sessions\/(?:drawing|part|bom)\/[^/]+$/u;
const sliceAllowedApiMutationMatchers: Array<{ method: string; pattern: RegExp }> = [
  { method: "POST", pattern: /^\/api\/pdm\/boms$/u },
  { method: "PATCH", pattern: /^\/api\/pdm\/boms\/[^/]+\/works\/[^/]+$/u },
  { method: "POST", pattern: /^\/api\/pdm\/boms\/[^/]+\/works\/[^/]+\/cad$/u },
  // Only dispatch the V1 transport. Its handler authenticates the workload
  // and applies this same slice to the resolved native mutation.
  { method: "POST", pattern: /^\/api\/ai\/v1\/(?:sessions|invoke|invoke-checked|operations\/readback|connections\/revoke)$/u },
  // Dispatch only the mounted recognition commands. Principal grants, resource
  // ownership, revocation and same-snapshot write checks remain in their owners.
  { method: "POST", pattern: /^\/api\/numbering\/recognition-sessions$/u },
  { method: "POST", pattern: /^\/api\/numbering\/recognition-sessions\/[^/]+\/(?:reruns|client-adapter-results|amendments|cancel-amendment|write-impact|commit|formalize|handoff)$/u },
  { method: "PATCH", pattern: /^\/api\/numbering\/recognition-sessions\/[^/]+\/decisions$/u },
  // Dispatch only; the existing Principal and technical-executor guards remain authoritative.
  { method: "POST", pattern: /^\/api\/settings\/secrets\/solidworks_document_manager\/draft$/u },
  { method: "POST", pattern: /^\/api\/settings\/secrets\/[^/]+\/(?:test|activate|revoke)$/u },
  { method: "POST", pattern: /^\/api\/settings-secret-probe-jobs\/claim$/u },
  { method: "POST", pattern: /^\/api\/settings-secret-probe-jobs\/[^/]+\/(?:heartbeat|complete)$/u },
  { method: "POST", pattern: /^\/api\/recognition-workers\/heartbeat$/u },
  // DEV-125 dispatch only. Page/API owners retain current Principal/device
  // authorization, self-service ownership, tenant and lease fences.
  { method: "POST", pattern: /^\/api\/settings\/windows-service\/enrollments$/u },
  { method: "POST", pattern: /^\/api\/settings\/windows-service\/devices$/u },
  { method: "POST", pattern: /^\/api\/settings\/windows-service\/devices\/[^/]+\/revoke$/u },
  { method: "POST", pattern: /^\/api\/windows-service\/(?:enroll|start|heartbeat|report)$/u },
  { method: "POST", pattern: /^\/api\/preview-workers\/heartbeat$/u },
  { method: "POST", pattern: /^\/api\/preview-jobs\/claim$/u },
  { method: "POST", pattern: /^\/api\/preview-jobs\/[^/]+\/(?:heartbeat|complete)$/u },
  // DEV-123 role-policy writes still pass the verified Principal, manager,
  // Origin, revision, CAS and transactional publication guards in their owner.
  { method: "POST", pattern: /^\/api\/settings\/access\/role-policies\/drafts$/u },
  { method: "POST", pattern: /^\/api\/settings\/access\/role-policies\/drafts\/[^/]+\/save$/u },
  { method: "POST", pattern: /^\/api\/settings\/access\/role-policies\/applications$/u },
  // Technical executor dispatch only; workload purpose, holder and source
  // checks remain in the existing recognition owner.
  { method: "POST", pattern: /^\/api\/recognition-jobs\/claim$/u },
  { method: "POST", pattern: /^\/api\/recognition-jobs\/[^/]+\/(?:heartbeat|complete)$/u },
  // Canonical work commands remain protected by their Principal capability,
  // resource, ownership, review assignment and transactional owner boundaries.
  // Acquire, renew and release. The route checks the caller and target on every request.
  { method: "POST", pattern: editSessionPath },
  { method: "PATCH", pattern: editSessionPath },
  { method: "DELETE", pattern: editSessionPath },
  { method: "POST", pattern: /^\/api\/pdm\/parts\/[^\/]+\/change-works$/u },
  { method: "POST", pattern: /^\/api\/pdm\/drawings\/[^\/]+\/revision-works$/u },
  { method: "PATCH", pattern: /^\/api\/pdm\/(?:part-change-works|drawing-revision-works)\/[^\/]+$/u },
  { method: "POST", pattern: /^\/api\/pdm\/(?:part-change-works|drawing-revision-works)\/[^\/]+\/(?:submit|cancel)$/u },
  { method: "POST", pattern: /^\/api\/pdm\/review-requests\/[^\/]+\/decisions$/u },
  { method: "POST", pattern: /^\/api\/pdm\/drawing-revision-works\/[^\/]+\/files$/u },
  { method: "DELETE", pattern: /^\/api\/pdm\/drawing-revision-works\/[^\/]+\/files\/[^\/]+$/u },
  // Assembly uploads and configuration selection use the work's workspace permission.
  { method: "POST", pattern: /^\/api\/pdm\/drawing-revision-works\/[^/]+\/assembly-packages$/u },
  { method: "PUT", pattern: /^\/api\/pdm\/drawing-revision-works\/[^/]+\/assembly-packages\/[^/]+\/content$/u },
  { method: "POST", pattern: /^\/api\/pdm\/drawing-revision-works\/[^/]+\/assembly-packages\/[^/]+\/finalize$/u },
  { method: "DELETE", pattern: /^\/api\/pdm\/drawing-revision-works\/[^/]+\/assembly-packages\/[^/]+\/upload$/u },
  { method: "PATCH", pattern: /^\/api\/pdm\/drawing-revision-works\/[^/]+\/assembly-packages\/[^/]+$/u },
  { method: "PATCH", pattern: /^\/api\/pdm\/drawing-revision-works\/[^/]+\/assembly-packages\/[^/]+\/bom$/u },
  // The worker routes authenticate the device and validate the lease on job updates.
  { method: "POST", pattern: /^\/api\/assembly-analysis-jobs\/claim$/u },
  { method: "POST", pattern: /^\/api\/assembly-analysis-jobs\/[^/]+\/(?:heartbeat|complete)$/u },
  // Normal Part attachment management still requires the verified Principal,
  // published manage capability and company-scoped transactional owner.
  { method: "POST", pattern: /^\/api\/parts\/[^/]+\/attachments$/u },
  { method: "DELETE", pattern: /^\/api\/parts\/[^/]+\/attachments\/[^/]+$/u },
  { method: "POST", pattern: /^\/api\/parts\/[^/]+\/attachments\/[^/]+\/restore$/u },
  // These routes enforce a verified Principal and published capability inside
  // the owner command. The old slice gate must not make the workflow unreachable.
  { method: "POST", pattern: /^\/api\/transfer-packages$/ },
  { method: "PATCH", pattern: /^\/api\/transfer-packages\/[^/]+$/ },
  { method: "POST", pattern: /^\/api\/transfer-packages\/[^/]+\/(?:cancel|submit-review|withdraw-review|publish|items|draft-items)$/ },
  { method: "DELETE", pattern: /^\/api\/transfer-packages\/[^/]+\/(?:items|draft-items)\/[^/]+$/ },
  { method: "POST", pattern: /^\/api\/numbering\/duplicate-check$/ },
  { method: "POST", pattern: /^\/api\/numbering\/records$/ },
  { method: "PATCH", pattern: /^\/api\/numbering\/records\/[^/]+$/ },
  { method: "POST", pattern: /^\/api\/numbering\/roots\/[^/]+\/drawings$/ },
  { method: "POST", pattern: /^\/api\/numbering\/roots\/[^/]+\/parts$/ },
  { method: "POST", pattern: /^\/api\/numbering\/roots\/[^/]+\/drawing-part$/ },
  { method: "POST", pattern: /^\/api\/numbering\/part-number-drafts$/ },
  { method: "DELETE", pattern: /^\/api\/numbering\/records\/[^/]+\/draft$/u },
  { method: "PATCH", pattern: /^\/api\/numbering\/part-number-drafts\/[^/]+$/ },
  { method: "PATCH", pattern: /^\/api\/numbering\/tasks\/[^/]+$/ },
  { method: "POST", pattern: /^\/api\/numbering\/notifications\/[^/]+\/(?:read|handled)$/ },
  { method: "POST", pattern: /^\/api\/numbering\/part-number-drafts\/[^/]+\/void$/ },
  { method: "POST", pattern: /^\/api\/numbering\/part-number-drafts\/[^/]+\/recycle$/ },
  { method: "PATCH", pattern: /^\/api\/numbering\/admin\/matrix$/ },
  { method: "POST", pattern: /^\/api\/numbering\/admin\/matrix$/ },
  // Profile provisioning still requires the verified Principal, published capability,
  // exact producer tuple and owner transaction; this gate only permits route dispatch.
  { method: "POST", pattern: /^\/api\/admin\/accounts$/ },
  { method: "POST", pattern: /^\/api\/admin\/account-invitations$/ },
  { method: "PATCH", pattern: /^\/api\/admin\/account-invitations$/ },
  { method: "POST", pattern: /^\/api\/admin\/accounts\/[^/]+\/lifecycle$/ },
  { method: "POST", pattern: /^\/api\/admin\/accounts\/[^/]+\/sessions\/revoke$/ },
  { method: "POST", pattern: /^\/api\/admin\/accounts\/[^/]+\/identities\/[^/]+$/ },
  { method: "POST", pattern: /^\/api\/admin\/accounts\/[^/]+\/login-aliases$/ },
  { method: "POST", pattern: /^\/api\/admin\/accounts\/[^/]+\/login-aliases\/[^/]+$/ },
  { method: "POST", pattern: /^\/api\/admin\/accounts\/[^/]+\/password-reset$/ }
];

const numberingLifecycleApiMutationMatchers: Array<{ method: string; pattern: RegExp; gate: ProductionNumberingLifecycleGate }> = [
  { method: "POST", pattern: /^\/api\/numbering\/records\/[^/]+\/obsolete$/, gate: "draft-obsolete" },
  { method: "POST", pattern: /^\/api\/lifecycle\/obsolete-requests$/, gate: "formal-obsolete" },
  { method: "POST", pattern: /^\/api\/approvals\/requests\/[^/]+\/decisions$/, gate: "formal-obsolete" },
  { method: "POST", pattern: /^\/api\/approvals\/requests\/[^/]+\/apply$/, gate: "formal-obsolete" }
];

export function getProductionSliceState(env: EnvLike = process.env): ProductionSliceState {
  const localFullFunctionValidation =
    String(env.NODE_ENV ?? "").trim() === "development" &&
    String(env.PDM_LOCAL_FULL_FUNCTION_VALIDATION ?? "").trim().toLowerCase() === "true";
  const mode = localFullFunctionValidation ? "" : String(env.PDM_PRODUCTION_SLICE_MODE ?? "").trim();
  return {
    configured: mode.length > 0,
    active: mode === OFFICIAL_NUMBERING_DRAFT_SLICE,
    mode,
    localFullFunctionValidation
  };
}

export function isProductionSliceEnforced(env: EnvLike = process.env) {
  return getProductionSliceState(env).configured;
}

export function isProductionSliceActive(env: EnvLike = process.env) {
  return getProductionSliceState(env).active;
}

export function getProductionNumberingLifecycleGate(env: EnvLike = process.env): {
  gate: ProductionNumberingLifecycleGate;
  configured: boolean;
  valid: boolean;
} {
  const state = getProductionSliceState(env);
  if (!state.configured) return { gate: "formal-obsolete", configured: false, valid: true };
  const raw = String(env[PRODUCTION_NUMBERING_LIFECYCLE_GATE_ENV] ?? "").trim().toLowerCase();
  if (PRODUCTION_NUMBERING_LIFECYCLE_GATES.includes(raw as ProductionNumberingLifecycleGate)) {
    return { gate: raw as ProductionNumberingLifecycleGate, configured: true, valid: true };
  }
  return { gate: "containment", configured: true, valid: false };
}

export function productionNumberingLifecycleCapability(env: EnvLike = process.env): ProductionNumberingLifecycleCapability {
  const parsed = getProductionNumberingLifecycleGate(env);
  const draftObsoleteOpen = parsed.gate === "draft-obsolete" || parsed.gate === "formal-obsolete";
  const formalObsoleteOpen = parsed.gate === "formal-obsolete";
  return {
    ...parsed,
    draftObsoleteOpen,
    formalObsoleteOpen
  };
}

export function isProductionNumberingLifecycleGateOpen(requiredGate: ProductionNumberingLifecycleGate, env: EnvLike = process.env) {
  const capability = productionNumberingLifecycleCapability(env);
  if (!capability.configured) return true;
  if (requiredGate === "containment") return true;
  return requiredGate === "draft-obsolete" ? capability.draftObsoleteOpen : capability.formalObsoleteOpen;
}

export function isProductionNumberingLifecycleApprovalAction(actionCode: string) {
  return [
    "numbering.obsolete_part_root",
    "numbering.obsolete_part_number",
    "numbering.obsolete_ma_drawing",
    "obsolete_part_root",
    "obsolete_part_number",
    "obsolete_ma_drawing"
  ].includes(actionCode.trim());
}

export function isWriteMethod(method: string) {
  return ["POST", "PUT", "PATCH", "DELETE"].includes(method.toUpperCase());
}

export function normalizePathname(pathname: string) {
  const normalized = pathname.trim() || "/";
  return normalized.length > 1 ? normalized.replace(/\/+$/u, "") : normalized;
}

export function isProductionSliceAllowedApiMutation(method: string, pathname: string, env: EnvLike = process.env) {
  const normalizedMethod = method.toUpperCase();
  const normalizedPath = normalizePathname(pathname);
  if (alwaysAllowedApiMutationMatchers.some((item) => item.method === normalizedMethod && item.pattern.test(normalizedPath))) return true;
  if (!getProductionSliceState(env).active) return false;
  const transferDecision = normalizedMethod === "POST" &&
    /^\/api\/approvals\/requests\/[^/]+\/decisions$/u.test(normalizedPath)
    ? normalizedPath.split("/")[4] : null;
  if (transferDecision && isPrincipalTransferReviewRequestId(transferDecision)) return true;
  const lifecycleMatcher = numberingLifecycleApiMutationMatchers.find(
    (item) => item.method === normalizedMethod && item.pattern.test(normalizedPath)
  );
  if (lifecycleMatcher) return isProductionNumberingLifecycleGateOpen(lifecycleMatcher.gate, env);
  return sliceAllowedApiMutationMatchers.some((item) => item.method === normalizedMethod && item.pattern.test(normalizedPath));
}

export function isProductionSliceOpenPagePath(pathname: string, env: EnvLike = process.env) {
  const normalizedPath = normalizePathname(pathname);
  if (getProductionSliceState(env).active &&
    (normalizedPath === "/settings" || normalizedPath === "/settings/security" || normalizedPath === "/settings/workflow" ||
     normalizedPath === "/settings/windows-service" ||
     normalizedPath === "/numbering/assembly-boms" || normalizedPath === "/numbering/assembly-boms/workspace" ||
     normalizedPath === "/technical-transfer" || normalizedPath === "/approvals" ||
     /^\/parts\/[^/]+\/attachments$/u.test(normalizedPath) ||
     /^\/parts\/[^/]+\/workspace$/u.test(normalizedPath) ||
     /^\/numbering\/drawings\/[^/]+\/workspace$/u.test(normalizedPath) ||
     /^\/numbering\/recognition\/[^/]+$/u.test(normalizedPath) ||
     /^\/approvals\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(normalizedPath) ||
     /^\/transfer-packages\/(?:new|[^/]+)$/u.test(normalizedPath) ||
     (normalizedPath.startsWith("/approvals/") &&
       isPrincipalTransferReviewRequestId(normalizedPath.slice("/approvals/".length))))) return true;
  const approvalWorkbenchOpen = normalizedPath === "/approvals" && isProductionNumberingLifecycleGateOpen("formal-obsolete", env);
  return openPagePaths.includes(normalizedPath) || approvalWorkbenchOpen ||
    normalizedPath.startsWith("/login/") ||
    normalizedPath.startsWith("/invite/");
}

export function shouldBlockProductionSlicePagePath(pathname: string, env: EnvLike = process.env) {
  const normalizedPath = normalizePathname(pathname);
  if (normalizedPath.startsWith("/api/")) return false;
  if (normalizedPath.startsWith("/_next/")) return false;
  if (normalizedPath.includes(".")) return false;
  return !isProductionSliceOpenPagePath(normalizedPath, env);
}

export function productionSliceDeniedPayload(action: string, mode = getProductionSliceState().mode) {
  return {
    error: PRODUCTION_SLICE_UNOPENED_CODE,
    message: PRODUCTION_SLICE_UNOPENED_MESSAGE,
    action,
    mode: mode || "unset"
  };
}

export function productionSliceClientStatus(env: EnvLike = process.env) {
  const state = getProductionSliceState(env);
  const lifecycle = productionNumberingLifecycleCapability(env);
  return {
    configured: state.configured,
    active: state.active,
    mode: state.mode,
    localFullFunctionValidation: state.localFullFunctionValidation,
    expectedMode: OFFICIAL_NUMBERING_DRAFT_SLICE,
    unopenedCode: PRODUCTION_SLICE_UNOPENED_CODE,
    unopenedMessage: PRODUCTION_SLICE_UNOPENED_MESSAGE,
    numberingLifecycle: lifecycle,
    openPagePaths: [...openPagePaths, "/technical-transfer", "/approvals", "/settings", "/settings/security", "/settings/workflow",
      "/settings/windows-service", "/numbering/assembly-boms", "/numbering/assembly-boms/workspace"]
      .filter((path) => isProductionSliceOpenPagePath(path, env))
  };
}
