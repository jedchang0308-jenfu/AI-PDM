import { handleAssemblyPackageRoute } from "@/lib/drawing-assembly-route";

export const runtime = "nodejs";
export function GET(request: Request) {
  return handleAssemblyPackageRoute(request, "src/app/api/pdm/assembly-boms/route.ts",
    (service, token) => service.list(token, request));
}
