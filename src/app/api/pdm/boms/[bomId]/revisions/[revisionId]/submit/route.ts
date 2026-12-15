import { withBomRoute, bomCommandContext } from "@/lib/independent-bom/route";
import { IndependentBomReviewService } from "@/lib/independent-bom/review";
export const runtime = "nodejs";
export function POST(request: Request, { params }: { params: Promise<{ bomId: string; revisionId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/revisions/[revisionId]/submit/route.ts", "POST", "numbering.candidate.review.submit", async service => {
    const { bomId, revisionId } = await params;
    return new IndependentBomReviewService(service).submitRevision(bomId, revisionId, bomCommandContext(request, false));
  });
}
