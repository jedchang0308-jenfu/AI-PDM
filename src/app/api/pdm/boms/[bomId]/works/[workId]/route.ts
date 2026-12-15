import { withBomRoute, bomCommandContext, bomJson } from "@/lib/independent-bom/route";
export const runtime = "nodejs";
export function PATCH(request: Request, { params }: { params: Promise<{ bomId: string; workId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/works/[workId]/route.ts", "PATCH", "numbering.workspace.update", async service => {
    const { bomId, workId } = await params;
    return service.save(bomId, workId, await bomJson(request), bomCommandContext(request));
  });
}
