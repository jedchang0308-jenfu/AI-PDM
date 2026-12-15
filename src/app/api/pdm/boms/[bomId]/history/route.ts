import { withBomRoute } from "@/lib/independent-bom/route";
export const runtime = "nodejs";
export function GET(request: Request, { params }: { params: Promise<{ bomId: string }> }) {
  return withBomRoute(request, "src/app/api/pdm/boms/[bomId]/history/route.ts", "GET", "numbering.workspace.view", async service => {
    return service.history((await params).bomId);
  });
}
