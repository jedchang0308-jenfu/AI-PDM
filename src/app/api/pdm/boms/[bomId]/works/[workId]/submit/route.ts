import { withBomRoute, bomCommandContext, bomJson } from "@/lib/independent-bom/route";
import { IndependentBomReviewService } from "@/lib/independent-bom/review";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function POST(request: Request, { params }: { params: Promise<{ bomId: string; workId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/works/[workId]/submit/route.ts", "POST", "numbering.candidate.review.submit", async service => {
    const { bomId, workId } = await params, body = await bomJson(request);
    if (body.purpose !== "research" && body.purpose !== "formal") throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請選擇發行目的", 400);
    return new IndependentBomReviewService(service).submitWork(bomId, workId, body.purpose, bomCommandContext(request));
  });
}
