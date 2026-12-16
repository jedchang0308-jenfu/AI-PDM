import { withBomRoute } from "@/lib/independent-bom/route";
import { IndependentBomCadService } from "@/lib/independent-bom/cad-source";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function GET(request: Request) {
  return withBomRoute(request, "src/app/api/pdm/boms/cad-sources/route.ts", "GET", "numbering.workspace.view", service => {
    const query = new URL(request.url).searchParams;
    const cursor = query.get("cursor") ?? "";
    if (cursor.length > 4096) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "CAD 來源清單位置無效", 400);
    return new IndependentBomCadService(service).list((query.get("query") ?? "").slice(0, 200), cursor);
  });
}
