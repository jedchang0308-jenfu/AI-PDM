import { withBomRoute, bomCommandContext, bomJson } from "@/lib/independent-bom/route";
import { IndependentBomReviewService } from "@/lib/independent-bom/review";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function POST(request: Request, { params }: { params: Promise<{ bomId: string; reviewId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/reviews/[reviewId]/decision/route.ts", "POST", "approval.request.decide", async service => {
    const { bomId, reviewId } = await params, body = await bomJson(request);
    if (body.operation !== "approve" && body.operation !== "return" || body.reason !== undefined && typeof body.reason !== "string" ||
      !Number.isSafeInteger(body.attempt) || Number(body.attempt) < 1) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請選擇有效的審核動作與意見", 400);
    }
    return new IndependentBomReviewService(service).decide(bomId, reviewId, body.operation, body.reason as string ?? "", { ...bomCommandContext(request), expectedAttempt: Number(body.attempt) });
  });
}
