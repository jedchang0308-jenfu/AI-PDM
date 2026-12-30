import { NextResponse } from "next/server";
import { decideStagingObsolescence, stagingObsoleteDecisionId } from "@/lib/part-obsolete-decision";
import { requireAuthAsync, requirePdmRouteAuthorizationAsync } from "@/lib/auth-async";
import {
  decideApprovalPlatformRequestAsync,
  getApprovalPlatformRequestDetailForCompanyAsync
} from "@/lib/approval-platform";
import { approvalApiErrorResponse } from "@/lib/approval-api-error";
import { validateNumberStateMutationRequest } from "@/lib/number-state-flow-api";
import {
  requestedNumberingCompanyCodeFromRequest,
  resolveNumberingCompanyContextAsync
} from "@/lib/numbering-company-context";
import { withTransferReviewCommand } from "@/lib/platform-command-context";
import { AsyncApprovalPlatformRepository } from "@/lib/repositories/approval-platform-async-repository";
import { decideTransferPackageReview } from "@/lib/transfer-package-phase1d";
import { transferPhase1dErrorResponse } from "@/lib/transfer-package-phase1d-api";
import {
  decideDrawingRevisionLifecycle,
  drawingRevisionLifecycleErrorPayload
} from "@/lib/drawing-revision-lifecycle";
import { isProductionNumberingLifecycleApprovalAction, isProductionNumberingLifecycleGateOpen, isProductionSliceActive, isProductionSliceEnforced, productionSliceDeniedPayload } from "@/lib/production-slice";
import { projectApprovalDecisionFeedback } from "@/lib/approval-outcome-feedback";
import { isPrincipalTransferReviewRequestId } from "@/lib/transfer-review-request-id";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const { requestId } = await params;
  const decodedRequestId = safeDecode(requestId);
  const body = await request.json().catch(() => ({}));
  const decision = String(body.decision ?? "").trim();
  if (decision !== "approved" && decision !== "rejected" && decision !== "needs_info") {
    return NextResponse.json({ error: "decision must be approved, rejected, or needs_info" }, { status: 400 });
  }

  // New transfer reviews have a fixed owner-issued ID and a Principal binding
  // in the request payload. The command re-reads both in one transaction.
  if (isPrincipalTransferReviewRequestId(decodedRequestId)) {
    if (isProductionSliceEnforced() && !isProductionSliceActive()) {
      return NextResponse.json(productionSliceDeniedPayload("approvals.request.decisions"), { status: 403 });
    }
    const idempotencyKey = request.headers.get("idempotency-key") ?? request.headers.get("x-idempotency-key");
    const invalid = validateNumberStateMutationRequest({ request, idempotencyKey, requireIdempotency: true });
    if (invalid) return invalid;
    try {
      return await withTransferReviewCommand(request, { action: "transfer.package.review.decide", body },
        async (client, metadata) => {
          await decideTransferPackageReview({
            metadata,
            requestId: decodedRequestId,
            decision,
            comment: nullableText(body.comment ?? body.decisionReason ?? body.decision_reason)
          });
          const updated = await new AsyncApprovalPlatformRepository(client).getRequestDetail(
            decodedRequestId, metadata.actor.organizationId);
          return NextResponse.json({ request: updated });
        });
    } catch (error) {
      return transferPhase1dErrorResponse(error, "decision");
    }
  }

  const obsoleteId = stagingObsoleteDecisionId(decodedRequestId, body);
  if (obsoleteId) return decideStagingObsolescence(request, obsoleteId, body);
  const authenticated = await requireAuthAsync(request);
  if (authenticated.response) return authenticated.response;
  const company = await resolveNumberingCompanyContextAsync(
    authenticated.user.id,
    requestedNumberingCompanyCodeFromRequest(request, body as Record<string, unknown>)
  );
  if (company.response || !company.company) return company.response;
  const detail = await getApprovalPlatformRequestDetailForCompanyAsync(decodedRequestId, company.company.companyId);
  if (!detail) return NextResponse.json({ error: "APPROVAL_REQUEST_NOT_FOUND" }, { status: 404 });
  if (isProductionSliceEnforced()) {
    if (!isProductionNumberingLifecycleGateOpen("formal-obsolete") || !isProductionNumberingLifecycleApprovalAction(detail.actionCode)) {
      return NextResponse.json(productionSliceDeniedPayload("approvals.request.decisions"), { status: 403 });
    }
    const idempotencyKey = request.headers.get("idempotency-key") ?? request.headers.get("x-idempotency-key");
    const invalid = validateNumberStateMutationRequest({ request, idempotencyKey, requireIdempotency: true });
    if (invalid) return invalid;
  }

  if (detail.actionCode === "transfer.package_review") {
    return NextResponse.json({ code: "TRANSFER_REVIEW_BINDING_INVALID" }, { status: 409 });
  }

  if (detail.actionCode === "numbering.candidate_bundle_review") {
    return NextResponse.json({ error: "WORKBENCH_COMMAND_CONTRACT_RETIRED", message: "舊候選審核命令已退役。" }, { status: 410 });
  }

  if (detail.actionCode === "numbering.candidate_publication_review") {
    return NextResponse.json({ error: "WORKBENCH_COMMAND_CONTRACT_RETIRED", message: "舊候選發布審核命令已退役。" }, { status: 410 });
  }

  if (detail.actionCode === "numbering.drawing_revision_lifecycle_review") {
    const auth = await requirePdmRouteAuthorizationAsync(request, ["R&D Manager", "Admin"], {
      permissionCode: "approval.request.decide",
      discriminator: "approval_decision:drawing_lifecycle"
    });
    if (auth.response) return auth.response;
    const idempotencyKey = request.headers.get("idempotency-key") ?? request.headers.get("x-idempotency-key") ?? "";
    try {
      const lifecycle = await decideDrawingRevisionLifecycle({
        requestId: decodedRequestId,
        actorId: auth.user.id,
        actorRole: auth.user.role,
        decision: decision === "approved" ? "approved" : decision === "needs_info" ? "needs_info" : "returned_for_correction",
        reason: nullableText(body.comment ?? body.decisionReason ?? body.decision_reason),
        idempotencyKey
      });
      if (!lifecycle) {
        return NextResponse.json(
          { error: "APPROVAL_REQUEST_GONE", code: "APPROVAL_REQUEST_GONE", canonicalHref: `/numbering/drawings?view=all` },
          { status: 410 }
        );
      }
      return NextResponse.json(
        {
          request: {
            ...detail,
            status: decision,
            decisions: [],
            events: [],
            impactSnapshots: [],
            applyStatus: "applied",
            applyAttempts: 1,
            applyError: null
          },
          lifecycle
        },
        { status: lifecycle.cleanupPending ? 202 : 200 }
      );
    } catch (error) {
      const failure = drawingRevisionLifecycleErrorPayload(error);
      return NextResponse.json(failure.body, { status: failure.status });
    }
  }

  const auth = await requirePdmRouteAuthorizationAsync(request, ["R&D Manager", "Admin"], {
    permissionCode: "approval.request.decide",
    discriminator: "approval_decision:registered"
  });
  if (auth.response) return auth.response;

  try {
    const result = await decideApprovalPlatformRequestAsync({
      requestId: decodedRequestId,
      decision,
      comment: nullableText(body.comment ?? body.decisionReason ?? body.decision_reason),
      actor: auth.user,
      companyId: company.company.companyId
    });
    return NextResponse.json({ request: result, outcome: projectApprovalDecisionFeedback(result) });
  } catch (error) {
    return approvalApiErrorResponse(error, "decision", request);
  }
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function nullableText(value: unknown) {
  const text = String(value ?? "").trim();
  return text || null;
}
