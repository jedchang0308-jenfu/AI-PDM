import crypto from "node:crypto";
import { workbenchEditProof } from "@/lib/workbench-edit-contract";
import { NextResponse } from "next/server";
import { JenfuEntitlementRepositoryError } from "@/lib/repositories/jenfu-entitlement-repository";
import { getAuthMode, getJenfuPlatformAuthMode } from "@/lib/auth-config";
import { principalRequestFailure, principalSessionTokenFromRequest } from "@/lib/jenfu-principal-http";
import { canonicalErrorEnvelope } from "@/lib/pdm-canonical-workbench-contract";
import { requestedNumberingCompanyCodeFromRequest, resolveNumberingCompanyContextAsync } from "@/lib/numbering-company-context";
import { canUserUseNumberingActionAsync, requireNumberingActionAsync, requireNumberingPageAsync } from "@/lib/numbering-permission-guard";
import { hasPdmNonOwnerEditScope } from "@/lib/pdm-edit-scope-policy";

function rejectLegacyRouteActorInPlatformMode(request: Request): Response | null {
  if (getAuthMode() !== "firebase_bff" || getJenfuPlatformAuthMode() !== "on") return null;
  const hasPrincipalSession = Boolean(principalSessionTokenFromRequest(request));
  return Response.json({ code: hasPrincipalSession
    ? "principal_route_not_migrated" : "auth_session_invalid" },
  { status: hasPrincipalSession ? 503 : 401, headers: { "cache-control": "no-store" } });
}

export async function resolveDev087RouteActor(request: Request, page: "numbering.drawings.view" | "numbering.search" | "numbering.approvals") {
  const rejected = rejectLegacyRouteActorInPlatformMode(request);
  if (rejected) return { response: rejected, actor: null };
  const auth = page === "numbering.approvals"
    ? await requireNumberingActionAsync(request, "approval.inbox.view")
    : await requireNumberingPageAsync(request, page);
  if (auth.response) return { response: auth.response, actor: null };
  const company = await resolveNumberingCompanyContextAsync(auth.user.id, requestedNumberingCompanyCodeFromRequest(request));
  if (company.response) return { response: company.response, actor: null };
  const decidePermission = page === "numbering.approvals" ? "approval.request.decide" : "numbering.candidate.review.decide";
  const [create, update, submit, cancel, decide, obsoleteDraft, obsoletePart, obsoleteDrawingFormal, draftUpdate, manageAttachments] = await Promise.all([
    canUserUseNumberingActionAsync(auth.user, "numbering.workspace.create"),
    canUserUseNumberingActionAsync(auth.user, "numbering.workspace.update"),
    canUserUseNumberingActionAsync(auth.user, "numbering.candidate.review.submit"),
    canUserUseNumberingActionAsync(auth.user, "numbering.workspace.cancel"),
    canUserUseNumberingActionAsync(auth.user, decidePermission),
    canUserUseNumberingActionAsync(auth.user, "numbering.draft.obsolete"),
    canUserUseNumberingActionAsync(auth.user, "obsolete_part_number", { actionCode: "obsolete_part_number" }),
    canUserUseNumberingActionAsync(auth.user, "obsolete_ma_drawing", { actionCode: "obsolete_ma_drawing" }),
    canUserUseNumberingActionAsync(auth.user, "numbering.draft.update"),
    canUserUseNumberingActionAsync(auth.user, "numbering.attachments.manage")
  ]);
  return {
    response: null,
    actor: {
      id: auth.user.id,
      companyId: company.company.companyId,
      canEditNonOwned: hasPdmNonOwnerEditScope({ role: auth.user.role }),
      permissions: {
        create: create.allowed && (page !== "numbering.drawings.view" || draftUpdate.allowed),
        update: update.allowed && (page !== "numbering.drawings.view" || draftUpdate.allowed),
        submit: submit.allowed,
        cancel: cancel.allowed,
        decide: decide.allowed,
        obsolete: obsoleteDraft.allowed,
        obsoleteFormalPart: obsoletePart.allowed,
        obsoleteFormalDrawing: obsoleteDrawingFormal.allowed,
        manageAttachments: manageAttachments.allowed
      }
    }
  };
}

/** DEV-090 page-neutral matrix read/edit guard. A matrix is shown from both
 * Drawing and Part drawers, so neither workbench page may become the hidden
 * authority for access. */
export async function resolveRelationMatrixActor(request: Request) {
  const rejected = rejectLegacyRouteActorInPlatformMode(request);
  if (rejected) return { response: rejected, actor: null };
  let auth = await requireNumberingPageAsync(request, "numbering.drawings.view");
  if (auth.response?.status === 403) auth = await requireNumberingPageAsync(request, "numbering.search");
  if (auth.response) return { response: auth.response, actor: null };
  const company = await resolveNumberingCompanyContextAsync(auth.user.id, requestedNumberingCompanyCodeFromRequest(request));
  if (company.response) return { response: company.response, actor: null };
  const update = await canUserUseNumberingActionAsync(auth.user, "numbering.workspace.update");
  return {
    response: null,
    actor: {
      id: auth.user.id,
      companyId: company.company.companyId,
      canEditNonOwned: hasPdmNonOwnerEditScope({ role: auth.user.role }),
      canEditMatrix: update.allowed
    }
  };
}

export function canonicalActorFromRoute(actor: NonNullable<Awaited<ReturnType<typeof resolveDev087RouteActor>>["actor"]>) {
  return {
    id: actor.id,
    companyId: actor.companyId,
    canEditNonOwned: actor.canEditNonOwned,
    permissions: {
      createWork: actor.permissions.create,
      updateWork: actor.permissions.update,
      submitWork: actor.permissions.submit,
      cancelWork: actor.permissions.cancel,
      decideReview: actor.permissions.decide,
      obsoleteDrawing: actor.permissions.obsolete,
      obsoleteFormalPart: actor.permissions.obsoleteFormalPart,
      obsoleteFormalDrawing: actor.permissions.obsoleteFormalDrawing,
      manageAttachments: actor.permissions.manageAttachments
    }
  };
}

export function dev087CommandContext(request: Request) {
  const raw = request.headers.get("if-match")?.replace(/^W\//u, "").replace(/^"|"$/gu, "").trim() ?? "";
  const expectedRowVersion = Number.parseInt(raw, 10);
  if (!Number.isFinite(expectedRowVersion) || expectedRowVersion < 1) throw new Error("DEV087_IF_MATCH_REQUIRED");
  return {
    idempotencyKey: request.headers.get("idempotency-key")?.trim() ?? "",
    proof: workbenchEditProof(request),
    contractToken: request.headers.get("x-pdm-workbench-contract")?.trim() ?? "",
    expectedRowVersion,
    correlationId: request.headers.get("x-correlation-id")?.trim() || undefined
  };
}

export async function dev087Json(request: Request) {
  try { return await request.json() as Record<string, unknown>; }
  catch { return {}; }
}

function diagnosticErrorToken(error: unknown) {
  const candidate = error && typeof error === "object" && "code" in error
    ? String(error.code)
    : error instanceof Error ? error.message : "UNCLASSIFIED";
  return /^[A-Z][A-Z0-9_.:-]{0,127}$/u.test(candidate) ? candidate : "UNCLASSIFIED";
}

export function dev087RouteError(error: unknown, diagnostic?: { route: string; stage: string }) {
  if (error instanceof JenfuEntitlementRepositoryError) return principalRequestFailure(error);
  if (error instanceof Error && error.message === "DEV087_IF_MATCH_REQUIRED") {
    return NextResponse.json({ error: { code: "WORKBENCH_BAD_REQUEST", message: "缺少有效的 If-Match", correlationId: crypto.randomUUID() } }, { status: 400 });
  }
  const resolved = canonicalErrorEnvelope(error);
  if (diagnostic && resolved.status >= 500) {
    console.error(JSON.stringify({
      event: "pdm_canonical_route_failure",
      route: diagnostic.route,
      stage: diagnostic.stage,
      correlationId: resolved.body.error.correlationId,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorToken: diagnosticErrorToken(error)
    }));
  }
  return NextResponse.json(resolved.body, { status: resolved.status, headers: { "cache-control": "private, no-store" } });
}

export function dev087Success<T>(data: T, correlationId = crypto.randomUUID()) {
  return NextResponse.json({ data, meta: { correlationId } }, { headers: { "cache-control": "private, no-store" } });
}
