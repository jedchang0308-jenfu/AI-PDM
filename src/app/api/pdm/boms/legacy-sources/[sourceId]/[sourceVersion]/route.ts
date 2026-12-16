import { withBomRoute } from "@/lib/independent-bom/route";
import { IndependentBomLegacyService, parseLegacySelection } from "@/lib/independent-bom/legacy";
export const runtime = "nodejs";
export function GET(request: Request, { params }: { params: Promise<{ sourceId: string; sourceVersion: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/legacy-sources/[sourceId]/[sourceVersion]/route.ts", "GET", "numbering.workspace.view", async service => {
    const { sourceId, sourceVersion } = await params;
    return new IndependentBomLegacyService(service).preview(parseLegacySelection({ sourceId, sourceVersion: Number(sourceVersion), configuration: new URL(request.url).searchParams.get("configuration") }));
  });
}
