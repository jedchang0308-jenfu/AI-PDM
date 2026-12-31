import { afterEach, describe, expect, it, vi } from "vitest";
import { boundedNativeResponse, findNativeOperation, nativeRequestShape } from "@/lib/ai-native-dispatch";
import { aiNativeRequestInput, bindAiNativeRequest, withAiNativeDatabase, aiNativeDatabase } from "@/lib/ai-native-context";
import type { PrincipalRequestInput } from "@/lib/jenfu-principal-request-guard";
import { createHash } from "node:crypto";
const requestId = "12345678-1234-4234-8234-123456789abc";
function setup() {
  vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("PORTAL_AI_ENVIRONMENT", "local");
  vi.stubEnv("PDM_AI_ORIGIN", "http://localhost:12025");
}
afterEach(() => vi.unstubAllEnvs());
describe("DEV-134 native invocation boundary", () => {
  it("keeps preview regeneration out of AI upload requests", () => {
    setup();
    const op = findNativeOperation("native.pdm.drawing_revision_works.by_work_id.files.post");
    const shape = (form: Record<string,string>) => nativeRequestShape(op, {path:{workId:requestId},form}, "p", requestId, requestId);
    expect(shape({description:"drawing"}).request.method).toBe("POST");
    expect(() => shape({action:"regenerate-model-preview"})).toThrow("invalid_request");
  });
  it("keeps the production lifecycle gate on the resolved native command", () => {
    setup();
    vi.stubEnv("PDM_PRODUCTION_SLICE_MODE", "official-numbering-draft");
    const op = findNativeOperation("native.numbering.records.by_root_code.obsolete.post");
    const shape = () => nativeRequestShape(op, { path: { rootCode: "A0001" } }, "p", requestId, requestId);
    vi.stubEnv("PDM_PRODUCTION_NUMBERING_LIFECYCLE_GATE", "containment");
    expect(shape).toThrow("forbidden");
    vi.stubEnv("PDM_PRODUCTION_NUMBERING_LIFECYCLE_GATE", "draft-obsolete");
    expect(shape().request.nextUrl.pathname).toBe("/api/numbering/records/A0001/obsolete");
  });
  it("mounts exact native paths and rejects route traversal or actor/header substitution", () => {
    setup();
    const op = findNativeOperation("native.pdm.drawing_revision_works.by_work_id.get");
    const result = nativeRequestShape(op, { path: { workId: "work-a" }, query: { tab: "history" } }, "principal-a", requestId);
    expect(result.request.url).toBe("http://localhost:12025/api/pdm/drawing-revision-works/work-a?tab=history");
    expect(result.request.headers.get("x-pdm-policy-principal")).toBe("principal-a");
    for (const workId of ["..", "a/b", "%2fadmin", "a?b", "a\\b"]) expect(() =>
      nativeRequestShape(op, { path: { workId } }, "principal-a", requestId)).toThrow("invalid_request");
    expect(() => nativeRequestShape(op, { path: { workId: "work-a" }, headers: { cookie: "forged" } }, "p", requestId)).toThrow();
    expect(() => nativeRequestShape(op, { path: { workId: "work-a" }, principalId: "other" }, "p", requestId)).toThrow();
  });
  it("forwards the native shared workbench CAS and contract headers",()=>{
    setup();
    const op=findNativeOperation("native.pdm.parts.by_part_id.change_works.post");
    const {request}=nativeRequestShape(op,{path:{partId:"part-a"},headers:{"if-match":"1","x-pdm-workbench-contract":"native-contract"},body:{}},"principal-a",requestId,requestId);
    expect(request.headers.get("if-match")).toBe("1");
    expect(request.headers.get("x-pdm-workbench-contract")).toBe("native-contract");
  });
  it("never downgrades preview to original bytes", () => {
    setup();
    const op = findNativeOperation("native.pdm.file_assets.by_file_asset_id.get");
    const preview = nativeRequestShape(op, { path: { fileAssetId: "file-a" }, action: "preview" }, "p", requestId);
    expect(new URL(preview.request.url).searchParams.get("preview")).toBe("1");
    const zip = findNativeOperation("native.pdm.review_requests.by_request_id.assembly_package.download.get");
    expect(() => nativeRequestShape(zip, { path: { requestId: "r" }, action: "preview" }, "p", requestId)).toThrow("not_onboarded");
  });
  it("uses the native CSV export as a download-only attachment without an inline file ceiling",()=>{
    setup();
    for(const name of ["native.handoff.export.get","native.technical_transfer.by_id.export.get"]){
      const op=findNativeOperation(name),input={...(op.path.includes("[id]")?{path:{id:"package-a"}}:{}),action:"download",byteLength:32};
      expect(nativeRequestShape(op,input,"p",requestId).request.method).toBe("GET");
      expect(()=>nativeRequestShape(op,{...input,action:"preview"},"p",requestId)).toThrow("not_onboarded");
    }
  });
  it("keeps native errors typed and original bytes bounded", async () => {
    await expect(boundedNativeResponse(Response.json({ code: "permission_not_granted", secret: "hidden" }, { status: 403 }))).rejects.toThrow("forbidden");
    await expect(boundedNativeResponse(Response.json({ code: "AUTH_RECENT_REQUIRED" }, { status: 401 }))).rejects.toThrow("reauthentication_required");
    expect(await boundedNativeResponse(new Response(new Uint8Array([0, 1, 2]), { headers: { "content-type": "application/step" } })))
      .toMatchObject({ mimeType: "application/step", encoding: "base64", content: "AAEC" });
  });
  it("serves a large native original in bounded, hash-bound chunks without a per-file AI ceiling", async () => {
    const original = new Uint8Array(9 * 1024 * 1024 + 31).fill(77);
    const sha256 = createHash("sha256").update(original).digest("hex");
    const first = await boundedNativeResponse(new Response(original, { headers: { "content-type": "application/step" } }),
      { offset: 0, length: 1024 * 1024 }) as { content: string; totalBytes: number; nextOffset: number; sha256: string };
    expect(Buffer.from(first.content, "base64")).toHaveLength(1024 * 1024);
    expect(first.totalBytes).toBe(original.length); expect(first.nextOffset).toBe(1024 * 1024); expect(first.sha256).toBe(sha256);
    const last = await boundedNativeResponse(new Response(original, { headers: { "content-type": "application/step" } }),
      { offset: 9 * 1024 * 1024, length: 1024 * 1024, expectedSha256: sha256 }) as { content: string; truncated: boolean };
    expect(Buffer.from(last.content, "base64")).toHaveLength(31); expect(last.truncated).toBe(false);
    await expect(boundedNativeResponse(new Response(original), { offset: 0, length: 1024, expectedSha256: "0".repeat(64) })).rejects.toThrow("cursor_stale");
  });
  it("binds only server-created request objects and isolates concurrent database scopes", async () => {
    const request = new Request("http://localhost/a"), forged = new Request("http://localhost/a", { headers: { "x-jenfu-ai-session": "forged" } });
    const principal = { token: "native-token" } as PrincipalRequestInput;
    bindAiNativeRequest(request, principal);
    expect(aiNativeRequestInput(request)).toBe(principal); expect(aiNativeRequestInput(forged)).toBeUndefined();
    const first = { kind: "postgres" } as PrincipalRequestInput["database"], second = { kind: "sqlite" } as PrincipalRequestInput["database"];
    await Promise.all([first, second].map(client => withAiNativeDatabase(client, async () => {
      await Promise.resolve(); expect(aiNativeDatabase()).toBe(client);
    })));
    expect(aiNativeDatabase()).toBeUndefined();
  });
});
