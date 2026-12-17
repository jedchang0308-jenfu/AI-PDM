import { invalidatePdmPermissions, pdmPermissionFetch } from "./pdm-permission-client";

export type AssemblyUpload = {packageId:string;fileName:string;status:string;nextOffset:number;chunkBytes:number};
type Options = { stopRequested?:()=>boolean; onStart?:(id:string)=>void; onRetry?:()=>void; editHeaders?:Record<string,string>; signal?:AbortSignal; onProgress?:(bytes:number)=>void; fetcher?:typeof fetch; idempotencyKey?:string };
export class AssemblyHttpError extends Error {
  constructor(message:string, readonly status:number, readonly code?:string) { super(message); }
}
export async function assemblyRequest<T>(url:string, init:RequestInit = {}, fetcher:typeof fetch = pdmPermissionFetch):Promise<T> {
  const res = await fetcher(url,{cache:"no-store",...init});
  const body = await res.json().catch(()=>null);
  if (!res.ok) throw new AssemblyHttpError(body?.error?.message || (typeof body?.error === "string" ? body.error : "組立包處理失敗"),res.status,body?.error?.code);
  return body as T;
}
function recoverable(error: unknown) {
  return error instanceof TypeError || error instanceof AssemblyHttpError && ((error.status===409 && error.code==="UPLOAD_INTERRUPTED") || error.status===429 || error.status>=500);
}
const wait = (attempt:number) => new Promise(resolve=>setTimeout(resolve,Math.min(5000,250*2**attempt)));
export async function uploadAssemblyPackage(base:string,file:File,activePackageId:string|null,options:Options={}) {
  const {signal,onProgress,fetcher} = options;
  const editHeaders = { ...options.editHeaders };
  const request = <T>(url:string, init:RequestInit={})=>assemblyRequest<T>(url,{...init,signal},fetcher);
  // A chunk only advances the durable byte offset. Refresh permissions on a
  // denial, and let finalize invalidate the workspace after the ZIP is accepted.
  const transfer:typeof fetch = fetcher ?? (async(input,init)=>{
    const response=await fetch(input,init);
    if (response.status===401) invalidatePdmPermissions("unauthenticated");
    if (response.status===403) invalidatePdmPermissions("forbidden");
    return response;
  });
  const key = options.idempotencyKey ?? crypto.randomUUID();
  const start = {method:"POST",headers:{...editHeaders,"content-type":"application/json","idempotency-key":key},
    body:JSON.stringify({fileName:file.name,byteSize:file.size,activePackageId})};
  let session:AssemblyUpload;
  for (let attempt=0;;attempt++) {
    try { session=(await request<{data:AssemblyUpload}>(base,{...start,headers:{...start.headers,"x-pdm-upload-retry":String(attempt)}})).data;break; }
    catch (error) {
      if (signal?.aborted || attempt>=2 || !recoverable(error)) throw error;
      options.onRetry?.();
      await wait(attempt);
      // Only the idempotent POST can prove this is our operation, even for identical file names.
      await request(base);
      if (options.stopRequested?.()) throw new DOMException("已取消傳輸","AbortError");
    }
  }
  options.onStart?.(session.packageId);
  const url = base+"/"+encodeURIComponent(session.packageId);
  const get = async()=> (await request<{data:AssemblyUpload}>(url)).data;
  if (!Number.isSafeInteger(session.chunkBytes) || session.chunkBytes<=0 || !Number.isSafeInteger(session.nextOffset) || session.nextOffset<0 || session.nextOffset>file.size) throw new Error("組立包分段大小或位置無效");
  onProgress?.(session.nextOffset);
  let offset=session.nextOffset;
  let retries=0;
  const checkStop = () => {
    if (options.stopRequested?.()) throw new DOMException("已取消傳輸","AbortError");
  };
  while (offset<file.size) {
    checkStop();
    const end=Math.min(offset+session.chunkBytes,file.size);
    let next:number;
    try {
      const res=await assemblyRequest<{nextOffset:number}>(url+"/content",{method:"PUT",signal,
        headers:{...editHeaders,"x-pdm-upload-retry":String(retries),"content-range":`bytes ${offset}-${end-1}/${file.size}`,"content-type":"application/octet-stream"},body:file.slice(offset,end)},transfer);
      next=res.nextOffset;
    } catch (error) {
      if (signal?.aborted || retries>=3 || !recoverable(error)) throw error;
      options.onRetry?.();
      await wait(retries);
      const state=await get();
      if (state.status!=="uploading") throw error;
      next=state.nextOffset;
    }
    if (!Number.isSafeInteger(next) || next<offset || next>end) throw new Error("組立包續傳位置無效");
    retries=next===offset ? retries+1 : 0;
    if (retries>3) throw new Error("傳輸中斷，請重試");
    offset=next;
    onProgress?.(offset);
  }
  for (let attempt=0;;attempt++) {
    checkStop();
    try { await request(url+"/finalize",{method:"POST",headers:{...editHeaders,"x-pdm-upload-retry":String(attempt)}}); break; }
    catch (error) {
      if (signal?.aborted || !recoverable(error)) throw error;
      options.onRetry?.();
      const readback = await get();
      if (["complete","queued","running","needs_input","blocked"].includes(readback.status)) break;
      if (readback.status!=="uploading" || attempt>=3) throw error;
      await wait(attempt);
    }
  }
  return session.packageId;
}
