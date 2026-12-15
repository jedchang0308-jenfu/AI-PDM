import { withBomRoute, bomCommandContext, bomJson } from "@/lib/independent-bom/route";
import { IndependentBomLegacyService, parseLegacySelection } from "@/lib/independent-bom/legacy";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function POST(request: Request, { params }: { params: Promise<{ sourceId: string; sourceVersion: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/legacy-sources/[sourceId]/[sourceVersion]/adopt/route.ts", "POST", "numbering.workspace.create", async service => {
    const { sourceId, sourceVersion } = await params, body = await bomJson(request);
    if (typeof body.motherPartId !== "string" || !body.motherPartId || body.motherPartId.length > 200 || typeof body.sourceToken !== "string" || !/^[a-f0-9]{64}$/u.test(body.sourceToken)) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請選擇有效母件並重新核對原草稿", 400);
    }
    return new IndependentBomLegacyService(service).adopt(parseLegacySelection({ sourceId, sourceVersion: Number(sourceVersion), configuration: body.configuration }),
      body.motherPartId, body.sourceToken, bomCommandContext(request, false));
  });
}
