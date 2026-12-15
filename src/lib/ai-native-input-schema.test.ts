import { describe, expect, it } from "vitest";
import { nativeOperationInputSchema } from "@/lib/ai-app-service";
import { boundedNativeResponse, findNativeOperation, nativeRequestShape } from "@/lib/ai-native-dispatch";
import { parseDrawingRevisionCreateSelection } from "@/lib/drawing-revision-target-contract";
import { validatePartChangePayload } from "@/lib/repositories/part-change-work-async-repository";
import { dev087CommandContext } from "@/lib/pdm-dev087-route";
import { PDM_FILE_READ_CONTEXTS } from "@/lib/pdm-file-read-contract";

const schema = (name:string) => nativeOperationInputSchema(findNativeOperation(name)) as unknown as {
  required:string[];properties:Record<string,{required?:string[];oneOf?:{required:string[];properties:Record<string,unknown>}[];properties:Record<string,{type?:unknown;enum?:string[];description?:string}>}>;
  "x-native-read-context":string[];
};
describe("DEV134 discoverable native parser contracts",()=>{
  it("describes both exact native drawing create variants and parser rejection",()=>{
    const input=schema("native.pdm.drawings.by_drawing_id.revision_works.post");
    expect(input.required).toEqual(expect.arrayContaining(["path","body","headers"]));
    const branches=input.properties.body.oneOf!;
    expect(branches[0].required).toContain("candidateToken");
    expect(branches[1].required).toContain("requestedMinor");
    expect(parseDrawingRevisionCreateSelection({sourceRowKey:"cw_native",selectionMode:"recommended",candidateToken:"opaque-native-target"}).selectionMode).toBe("recommended");
    expect(parseDrawingRevisionCreateSelection({sourceRowKey:"cw_native",selectionMode:"manual_minor",requestedMinor:2}).selectionMode).toBe("manual_minor");
    expect(()=>parseDrawingRevisionCreateSelection({sourceRowKey:"cw_native",selectionMode:"recommended"})).toThrow();
    expect(()=>parseDrawingRevisionCreateSelection({sourceRowKey:"cw_native",selectionMode:"manual_minor",requestedMinor:2,candidateToken:"mixed"})).toThrow();
  });
  it("derives actual part payload types/required fields and preserves native enum rejection",()=>{
    const input=schema("native.pdm.part_change_works.by_work_id.patch");
    expect(input.properties.body.required).toEqual(expect.arrayContaining(["partName","itemKind","isUniversal"]));
    expect(input.properties.body.properties.itemKind.enum).toEqual(["purchased","manufactured"]);
    expect(input.properties.body.properties.isUniversal.type).toBe("boolean");
    expect(validatePartChangePayload({partName:"synthetic",itemKind:"manufactured",isUniversal:false})).toMatchObject({partName:"synthetic"});
    expect(()=>validatePartChangePayload({partName:"synthetic",itemKind:"outsourced",isUniversal:false})).toThrow();
    expect(()=>validatePartChangePayload({partName:"synthetic",itemKind:"manufactured",isUniversal:"false"})).toThrow();
    expect(input["x-native-read-context"].join(" ")).toContain("data.data.payload");
  });
  it("describes current native CAS locations and distinguishes a signed token from its version constant",()=>{
    const input=schema("native.pdm.parts.by_part_id.change_works.post");
    expect(input.required).toContain("path");
    expect(input.properties.headers.required).toEqual(["if-match","x-pdm-workbench-contract"]);
    expect(input.properties.headers.properties["x-pdm-workbench-contract"].description).toContain("data.meta.contractToken");
    const good=new Request("http://localhost",{headers:{"if-match":'W/"7"',"x-pdm-workbench-contract":"opaque-native-signed-token"}});
    expect(dev087CommandContext(good).expectedRowVersion).toBe(7);
    expect(()=>dev087CommandContext(new Request("http://localhost"))).toThrow("DEV087_IF_MATCH_REQUIRED");
    expect(input.properties.headers.properties["x-pdm-workbench-contract"].description).toContain("never send that version string");
  });
  it("makes native attachment context and page parameters discoverable",()=>{
    const file=schema("native.pdm.file_assets.by_file_asset_id.get");
    expect(file.required).toEqual(expect.arrayContaining(["path","action","query"]));
    expect(file.properties.query.required).toEqual(["context","contextId","bindingId"]);
    expect(file.properties.query.properties.context.enum).toEqual([...PDM_FILE_READ_CONTEXTS]);
    const list=schema("native.parts.workbench.get");
    expect(list.properties.query.properties.sortBy.enum).toEqual(["code","name"]);
    expect(list["x-native-read-context"].join(" ")).toContain("completeness.nextCursor");
  });
  it("projects only the safe native binary ETag, never response credentials",async()=>{
    const value=await boundedNativeResponse(new Response("native",{headers:{"content-type":"application/octet-stream",etag:'"native-hash"',"set-cookie":"private-cookie=never-forward",authorization:"never-forward"}}));
    expect(value).toMatchObject({etag:'"native-hash"',encoding:"base64"});
    expect(JSON.stringify(value)).not.toContain("never-forward");
    expect(JSON.stringify(value)).not.toContain("set-cookie");
    expect(()=>nativeRequestShape(findNativeOperation("native.pdm.parts.by_part_id.change_works.post"),{headers:{},body:{}},"p","12345678-1234-4234-8234-123456789abc")).toThrow("invalid_request");
  });
});
