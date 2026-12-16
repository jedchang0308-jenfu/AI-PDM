import { withBomRoute, bomCommandContext, bomJson } from "@/lib/independent-bom/route";
import { IndependentBomCadService, parseBomCadSelection } from "@/lib/independent-bom/cad-source";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import type { BomCadResolution } from "@/lib/independent-bom/cad";
export const runtime = "nodejs";
const path = "src/app/api/pdm/boms/[bomId]/works/[workId]/cad/route.ts";
type Params = { params: Promise<{ bomId: string; workId: string }> };
export function GET(request: Request, { params }: Params) {
  return withBomRoute(request, path, "GET", "numbering.workspace.view", async service => {
    const { bomId, workId } = await params, query = new URL(request.url).searchParams;
    const selection = query.has("packageId") || query.has("configuration") ? parseBomCadSelection({ packageId: query.get("packageId"), configuration: query.get("configuration") }) : undefined;
    return new IndependentBomCadService(service).preview(bomId, workId, selection);
  });
}
export function POST(request: Request, { params }: Params) {
  return withBomRoute(request, path, "POST", "numbering.workspace.update", async service => {
    const { bomId, workId } = await params, body = await bomJson(request), cad = new IndependentBomCadService(service);
    const context = bomCommandContext(request);
    if (body.operation === "restore-quantity" && typeof body.sourceKey === "string" && body.sourceKey.length <= 200) return cad.restoreQuantity(bomId, workId, body.sourceKey, context);
    if (body.operation !== "apply" || typeof body.sourceToken !== "string" || !/^[a-f0-9]{64}$/u.test(body.sourceToken) ||
      body.selectedKeys !== undefined && (!Array.isArray(body.selectedKeys) || body.selectedKeys.length > 10000 || body.selectedKeys.some(key => typeof key !== "string" || key.length > 200)) ||
      body.resolutions !== undefined && (!Array.isArray(body.resolutions) || body.resolutions.length > 10000 || body.resolutions.some(row => !row || typeof row !== "object" ||
        typeof row.key !== "string" || row.key.length > 200 || !["adopt", "keep"].includes(row.decision)))) {
      throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請選擇有效的 CAD 用料處理方式", 400);
    }
    return cad.apply(bomId, workId, { source: body.source === undefined ? undefined : parseBomCadSelection(body.source), sourceToken: body.sourceToken,
      selectedKeys: body.selectedKeys as string[] | undefined, resolutions: body.resolutions as BomCadResolution[] | undefined }, context);
  });
}
