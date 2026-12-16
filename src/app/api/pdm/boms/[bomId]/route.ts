import { bomRevisionDownload } from "@/lib/independent-bom/revision-download";
import { withBomRoute } from "@/lib/independent-bom/route";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
export const runtime = "nodejs";
export function GET(request: Request, { params }: { params: Promise<{ bomId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/route.ts", "GET", "numbering.workspace.view", async service => {
    const { bomId } = await params, query = new URL(request.url).searchParams, kind = query.get("kind"), id = query.get("id");
    if (query.has("download")) {
      if (kind !== "revision" || !id || query.get("download") !== "csv") throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "下載時請指定已保存的 BOM 版次", 400);
      return bomRevisionDownload(await service.read(bomId, {kind, id}));
    }
    if (!kind && !id) return service.read(bomId);
    if (!id || !["work", "revision", "review"].includes(kind ?? "")) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "請指定要查看的 BOM 版次", 400);
    return service.read(bomId, { kind: kind as "work" | "revision" | "review", id });
  });
}
