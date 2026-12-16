import { withBomRoute } from "@/lib/independent-bom/route";
import { IndependentBomAssemblyEntry } from "@/lib/independent-bom/assembly-entry";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function GET(request: Request) {
  return withBomRoute(request, "src/app/api/pdm/boms/assembly-entry/route.ts", "GET", "numbering.workspace.view", service => {
    const query = new URL(request.url).searchParams, mother = query.get("motherPartId") ?? undefined;
    if (mother && mother.length > 200) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "母件選擇無效", 400);
    const packageId = query.get("packageId"), configuration = query.get("configuration") ?? "";
    if (!packageId || packageId.length > 200 || configuration.length > 1024) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "組立來源或模型組態無效", 400);
    return new IndependentBomAssemblyEntry(service).read({ packageId, configuration }, mother);
  });
}
