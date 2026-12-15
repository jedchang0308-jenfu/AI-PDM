import { withBomRoute, bomCommandContext } from "@/lib/independent-bom/route";
export const runtime = "nodejs";
export function POST(request: Request, { params }: { params: Promise<{ bomId: string; revisionId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/revisions/[revisionId]/revise/route.ts", "POST", "numbering.workspace.update", async service => {
    const { bomId, revisionId } = await params;
    return service.revise(bomId, revisionId, bomCommandContext(request, false));
  });
}
