import { withBomRoute, bomCommandContext, bomJson } from "@/lib/independent-bom/route";
import { IndependentBomReviewService } from "@/lib/independent-bom/review";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function POST(request: Request, { params }: { params: Promise<{ bomId: string; reviewId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/reviews/[reviewId]/withdraw/route.ts", "POST", "numbering.candidate.review.submit", async service => {
    const { bomId, reviewId } = await params, body = await bomJson(request);
    if (body.reason !== undefined && typeof body.reason !== "string" || !Number.isSafeInteger(body.attempt) || Number(body.attempt) < 1) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "撤回原因或送審次序格式無效", 400);
    return new IndependentBomReviewService(service).withdraw(bomId, reviewId, body.reason as string ?? "", { ...bomCommandContext(request), expectedAttempt: Number(body.attempt) });
  });
}
