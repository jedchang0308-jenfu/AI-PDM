import { withBomRoute } from "@/lib/independent-bom/route";
import { IndependentBomLegacyService } from "@/lib/independent-bom/legacy";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function GET(request: Request) {
  return withBomRoute(request, "src/app/api/pdm/boms/legacy-sources/route.ts", "GET", "numbering.workspace.view", service => {
    const query = new URL(request.url).searchParams, cursor = query.get("cursor") ?? "", packageId = query.get("packageId") ?? undefined;
    if (cursor.length > 4096 || packageId && packageId.length > 200) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "原草稿查詢條件無效", 400);
    return new IndependentBomLegacyService(service).list((query.get("query") ?? "").slice(0, 200), cursor, packageId);
  });
}
