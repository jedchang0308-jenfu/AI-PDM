import { describe, expect, it, vi } from "vitest";
import { uploadAssemblyPackage } from "./assembly-package-upload-client";
import { createDrawingWorkFileUploader } from "./drawing-work-file-upload-client";

// assembly-package-upload-client
describe("one file selection uploads and finalizes a package",()=>{
  it("looks up a lost create reply by its original key without replay",async()=>{
    const calls:string[]=[];
    await uploadAssemblyPackage("/packages",new File(["abc"],"assembly.zip"),null,{
      idempotencyKey:"selection",
      fetcher:async(url,init)=>{
        const method=init?.method ?? "GET";
        calls.push(method+" "+url);
        if(url==="/packages" && method==="POST"){
          expect(new Headers(init?.headers).get("idempotency-key")).toBe("selection");
          if(calls.length===1) throw new TypeError("reply lost");
          return Response.json({data:{packageId:"original",nextOffset:3,chunkBytes:3}});
        }
        if(method==="GET"){
          expect(new Headers(init?.headers).get("x-pdm-upload-lookup")).toBe("selection");
          return Response.json({data:{matchedUpload:true,packageId:"original",status:"uploading",fileName:"assembly.zip",byteSize:3,nextOffset:3,chunkBytes:3}});
        }
        return Response.json({data:{}});
      }
    });
    expect(calls).toEqual(["POST /packages","GET /packages","POST /packages/original/finalize"]);
  });
  it("never repeats a business conflict or sends another chunk after cancellation",async()=>{
    const file=new File(["abcdef"],"assembly.zip");
    let calls=0;
    await expect(uploadAssemblyPackage("/packages",file,null,{fetcher:async()=>{
      calls++; return Response.json({error:{code:"UPLOAD_IN_PROGRESS"}},{status:409});
    }})).rejects.toMatchObject({code:"UPLOAD_IN_PROGRESS"});
    expect(calls).toBe(1);
    calls=0;
    await expect(uploadAssemblyPackage("/packages",file,null,{stopRequested:()=>calls===2,fetcher:async()=>{
      calls++;
      return calls===1 ? Response.json({data:{packageId:"id",nextOffset:0,chunkBytes:3}}) : Response.json({nextOffset:3});
    }})).rejects.toMatchObject({name:"AbortError"});
    expect(calls).toBe(2);
  });
  it("resumes at the confirmed offset after a lost chunk reply and reads back an accepted finalize",async()=>{
    const file=new File(["012345678"],"assembly.zip");
    const editHeaders = { "x-pdm-edit-token": "example-edit-token", "x-pdm-edit-generation": "3" };
    const bytes:number[]=[];
    const calls:string[]=[];
    let accepted=false,first=true;
    const fetcher:typeof fetch=async(input,init)=>{
      const url=String(input);
      const method=init?.method??"GET";
      calls.push(method+" "+url);
      if (method !== "GET") {
        const headers = new Headers(init?.headers);
        for (const [key, value] of Object.entries(editHeaders)) expect(headers.get(key)).toBe(value);
      }
      const summary=()=>Response.json({data:{packageId:"package-1",fileName:file.name,
        nextOffset:bytes.length,chunkBytes:4,status:accepted?"queued":"uploading"}});
      if (url==="/packages" && method==="POST") return summary();
      if (url==="/packages/package-1" && method==="GET") return summary();
      if (url.endsWith("/content")) {
        const blob=init!.body as Blob;
        expect(new Headers(init!.headers).get("content-range")).toBe(`bytes ${bytes.length}-${bytes.length+blob.size-1}/9`);
        bytes.push(...new Uint8Array(await blob.arrayBuffer()));
        if(first) {first=false;throw new TypeError("lost acknowledgement");}
        return Response.json({nextOffset:bytes.length});
      }
      if(url.endsWith("/finalize")){accepted=true;throw new TypeError("connection closed after accept");}
      throw new Error("unexpected call");
    };
    expect(await uploadAssemblyPackage("/packages",file,null,{fetcher,editHeaders})).toBe("package-1");
    expect(Buffer.from(bytes).toString()).toBe("012345678");
    expect(calls.filter(c=>c==="POST /packages")).toHaveLength(1);
    expect(calls.filter(c=>c.endsWith("/finalize"))).toHaveLength(1);
  });
  it("stops at the first chunk when another editor takes over",async()=>{
    const methods:string[]=[];
    const fetcher:typeof fetch=async(_url,init)=>{
      methods.push(init?.method ?? "GET");
      return methods.length===1 ? Response.json({data:{packageId:"one",nextOffset:0,chunkBytes:4,status:"uploading"}}) :
        Response.json({error:{code:"WORKBENCH_EDIT_LOCK_REQUIRED",message:"lock expired"}},{status:409});
    };
    await expect(uploadAssemblyPackage("/packages",new File(["part"],"a.zip"),null,{fetcher})).rejects.toMatchObject({status:409});
    expect(methods).toEqual(["POST","PUT"]);
  });
  it("stops immediately on revoked access",async()=>{
    let calls=0;
    const fetcher:typeof fetch=async()=>{calls++;return Response.json({error:{message:"權限不足"}},{status:403});};
    await expect(uploadAssemblyPackage("/packages",new File(["x"],"a.zip"),null,{fetcher})).rejects.toThrow("權限不足");
    expect(calls).toBe(1);
  });
});

// drawing-work-file-upload-client
const snapshot = (version: number) => Response.json({ data: { workId: "work", rowVersion: version, interaction: { canMutateContent: true } }, meta: { contractToken: "contract" } });
describe("single-file tasks inside a unified batch", () => {
  it("reuses the exact command/version after a lost reply even when readback advanced", async () => {
    let accepted = false; const requests: Headers[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      if (init?.method !== "POST") return snapshot(accepted ? 5 : 4);
      requests.push(new Headers(init.headers));
      if (!accepted) { accepted = true; throw new TypeError("lost reply"); }
      return Response.json({ data: { rowVersion: 5 } });
    };
    const upload = createDrawingWorkFileUploader("work", fetcher, () => ({ "x-pdm-edit-generation": "3", "x-pdm-edit-token": "f".repeat(32) })), file = new File(["cad"], "main.SLDDRW");
    await expect(upload(file, "task")).rejects.toThrow("lost reply"); await upload(file, "task");
    for (const headers of requests) {
      expect(headers.get("x-pdm-edit-generation")).toBe("3");
      expect(headers.get("x-pdm-edit-token")).toBe("f".repeat(32));
    }
    expect(requests.map(headers => headers.get("if-match"))).toEqual(['"4"', '"4"']);
    expect(requests[0].get("idempotency-key")).toBe(requests[1].get("idempotency-key"));
  });
  it("refreshes a definite row-version conflict using a new command", async () => {
    let version = 4; const keys: string[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      if (init?.method !== "POST") return snapshot(version);
      keys.push(new Headers(init.headers).get("idempotency-key")!);
      if (version === 4) { version = 5; return Response.json({ error: { code: "WORKBENCH_ROW_VERSION_CONFLICT" } }, { status: 409 }); }
      expect(new Headers(init.headers).get("if-match")).toBe('"5"'); return Response.json({ data: { rowVersion: 6 } });
    };
    await createDrawingWorkFileUploader("work", fetcher)(new File(["cad"], "drawing.SLDDRW"), "task"); expect(keys).toHaveLength(2); expect(keys[0]).not.toBe(keys[1]);
  });
  it("never writes after a denied read", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: "denied" }, { status: 403 }));
    await expect(createDrawingWorkFileUploader("work", fetcher)(new File(["cad"], "drawing.SLDDRW"), "task")).rejects.toThrow("denied"); expect(fetcher).toHaveBeenCalledOnce();
  });
});
