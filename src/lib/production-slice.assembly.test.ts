import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { POST as createBom } from "@/app/api/pdm/boms/route";
import { POST as startUpload } from "@/app/api/pdm/drawing-revision-works/[workId]/assembly-packages/route";
import { POST as claimJob } from "@/app/api/assembly-analysis-jobs/claim/route";
import { PATCH as saveBom } from "@/app/api/pdm/drawing-revision-works/[workId]/assembly-packages/[id]/bom/route";

const collection = "/api/pdm/drawing-revision-works/test-work/assembly-packages";
const pkg = collection + "/test-package";
const jobs = "/api/assembly-analysis-jobs";

function throughGate(method: string, path: string, mode = "official-numbering-draft") {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("PDM_PRODUCTION_SLICE_MODE", mode);
  const request = new NextRequest("https://pdm.example" + path, { method });
  return { request, response: middleware(request) };
}

afterEach(() => vi.unstubAllEnvs());

describe("assembly upload and shared parser production routes", () => {
  it("routes a first BOM save to the authenticated handler", async () => {
    const { request, response } = throughGate("POST", "/api/pdm/boms");
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect((await createBom(request)).status).toBe(401);
  });
  it.each([
    ["POST", "/api/pdm/boms"], ["PATCH", "/api/pdm/boms/b/works/w"],
    ["POST", "/api/pdm/boms/b/works/w/cad"],
    ["POST", collection], ["PUT", pkg + "/content"], ["POST", pkg + "/finalize"],
    ["DELETE", pkg + "/upload"], ["PATCH", pkg], ["PATCH", pkg + "/bom"], ["POST", jobs + "/claim"],
    ["POST", jobs + "/test-job/heartbeat"], ["POST", jobs + "/test-job/complete"],
  ])("dispatches %s %s only in the configured official slice", (method, path) => {
    expect(throughGate(method, path).response.headers.get("x-middleware-next")).toBe("1");
    expect(throughGate(method, path, "unknown").response.status).toBe(403);
  });

  it.each([
    ["DELETE", collection], ["POST", pkg + "/content"], ["PUT", pkg + "/finalize"],
    ["DELETE", "/api/pdm/boms"], ["POST", "/api/pdm/boms/b/works/w"],
    ["PATCH", "/api/pdm/boms/b/works/w/unknown"], ["POST", "/api/pdm/boms/b/works/w/cad/extra"],
    ["POST", pkg + "/upload"], ["DELETE", pkg], ["POST", jobs + "/test-job/content"],
    ["POST", jobs + "/test-job/complete/extra"], ["PATCH", jobs + "/test-job/heartbeat"],
    ["PUT", pkg + "/bom"], ["PATCH", pkg + "/bom/extra"],
  ])("keeps unsupported %s %s closed", (method, path) => {
    expect(throughGate(method, path).response.headers.get("x-ai-pdm-production-slice")).toBe("blocked");
  });

  it("requires a user session for upload and a device identity for job claims", async () => {
    const upload = throughGate("POST", collection);
    const claim = throughGate("POST", jobs + "/claim");
    expect(upload.response.headers.get("x-middleware-next")).toBe("1");
    expect(claim.response.headers.get("x-middleware-next")).toBe("1");
    const deniedUpload = await startUpload(upload.request, { params: Promise.resolve({ workId: "test-work" }) });
    const deniedClaim = await claimJob(claim.request);
    expect(deniedUpload.status).toBe(401);
    expect(await deniedUpload.json()).toMatchObject({ code: "auth_session_invalid" });
    expect(deniedClaim.status).toBe(403);
    expect(await deniedClaim.json()).toMatchObject({ error: "WORKER_DEVICE_UNAUTHORIZED" });
    const deniedBom=await saveBom(throughGate("PATCH",pkg+"/bom").request,{params:Promise.resolve({workId:"test-work",id:"test-package"})});
    expect(deniedBom.status).toBe(401);
  });
  it.each(["/numbering/assembly-boms","/numbering/assembly-boms/workspace"])("opens the BOM page %s in the configured slice only",path=>{
    expect(throughGate("GET",path).response.headers.get("x-middleware-next")).toBe("1");
    expect(throughGate("GET",path,"unknown").response.headers.get("x-middleware-next")).not.toBe("1");
  });
});
