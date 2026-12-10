import { handleAssemblyPackageRoute, readAssemblyJson } from "@/lib/drawing-assembly-route";
export const runtime = "nodejs";
export async function GET(request:Request,{params}:{params:Promise<{workId: string; id: string}>}) {
  const {workId,id}=await params;
  return handleAssemblyPackageRoute(request,"src/app/api/pdm/drawing-revision-works/[workId]/assembly-packages/[id]/route.ts",async(service,token)=>{
    const params = new URL(request.url).searchParams;
    return params.get("action") === "reference-candidates"
      ? service.referenceCandidates(token, request, workId, id, Object.fromEntries(params))
      : service.get(token,request,workId,id);
  },200);
}
export async function PATCH(request:Request,{params}:{params:Promise<{workId: string; id: string}>}) {
  const {workId,id}=await params;
  return handleAssemblyPackageRoute(request,"src/app/api/pdm/drawing-revision-works/[workId]/assembly-packages/[id]/route.ts",async(service,token)=>{
    const input = await readAssemblyJson(request), key = request.headers.get("Idempotency-Key") ?? "";
    return input.action === "adopt-reference" ? service.adoptReference(token, request, workId, id, input, key)
      : service.select(token,request,workId,id,input,key);
  },200);
}
