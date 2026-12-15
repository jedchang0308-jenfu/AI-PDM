import { withBomRoute, bomCommandContext } from "@/lib/independent-bom/route";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function POST(request: Request, { params }: { params: Promise<{ bomId: string; workId: string; action: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/works/[workId]/[action]/route.ts", "POST", "numbering.workspace.update", async service => {
    const { bomId, workId, action } = await params;
    if (action !== "retain" && action !== "cancel") throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "找不到此 BOM 操作", 404);
    return service.retainOrCancel(bomId, workId, action, bomCommandContext(request));
  });
}
