import { withBomRoute } from "@/lib/independent-bom/route";
import { IndependentBomReviewService } from "@/lib/independent-bom/review";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function GET(request: Request, { params }: { params: Promise<{ bomId: string; reviewId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/reviews/[reviewId]/route.ts", "GET", "numbering.workspace.view", async service => {
    const { bomId, reviewId } = await params, query = new URL(request.url).searchParams, raw = query.get("attempt");
    const attempt = raw === null ? undefined : Number(raw);
    if (attempt !== undefined && (!Number.isSafeInteger(attempt) || attempt < 1)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "送審次序無效", 400);
    return new IndependentBomReviewService(service).read(bomId, reviewId, attempt, query.get("compare") === "formal");
  });
}
