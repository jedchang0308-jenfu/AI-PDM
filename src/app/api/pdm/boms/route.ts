import { withBomRoute, bomCommandContext, bomJson } from "@/lib/independent-bom/route";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { parseBomCadSelection } from "@/lib/independent-bom/cad-source";
export const runtime = "nodejs";
const path = "src/app/api/pdm/boms/route.ts";
export function GET(request: Request) {
  return withBomRoute(request, path, "GET", "numbering.workspace.view", service => {
    const query = new URL(request.url).searchParams;
    const cursor = query.get("cursor") ?? "", limit = Number(query.get("limit") ?? 40);
    if (cursor.length > 4096 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "查詢條件無效", 400);
    return service.list((query.get("query") ?? "").slice(0, 200), cursor, limit);
  });
}
export function POST(request: Request) {
  return withBomRoute(request, path, "POST", "numbering.workspace.create", async service => {
    const body = await bomJson(request);
    if (typeof body.motherPartId !== "string" || !body.motherPartId.trim() || body.motherPartId.length > 200) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請先選擇母件料號", 400);
    const initial = "lines" in body || "noChildrenConfirmed" in body || "sourceToken" in body ? body : undefined;
    return service.create(body.motherPartId.trim(), bomCommandContext(request, false), body.source === undefined ? undefined : parseBomCadSelection(body.source), initial);
  });
}
