import { createHash, randomUUID } from "node:crypto";
import { AiAppError, digest, object, text, uuid } from "@/lib/ai-app-contract";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { AiSession } from "@/lib/ai-app-session";

const CHUNK_BYTES=1024*1024;
type Chunk={id:string;offset:number;length:number;sha256:string};
export type AiUploadManifest={kind:"uploadManifest";operation:string;businessOperationId:string;inputHash:string;
  field:string;filename:string;mimeType:string;totalBytes:number;sha256:string;received:number;chunks:Chunk[];finalized?:boolean};
export function uploadTargetHash(input:Record<string,unknown>) {
  const {files:_files,headers:_headers,...target}=input;
  return digest(target);
}
async function insert(db:AsyncDatabaseClient,session:AiSession,id:string,hash:string,data:unknown,expiresAt= session.expires_at) {
  await db.execute(`INSERT INTO ai_pdm_core.ai_app_query_pages(id,token_hash,principal_id,intent_hash,data,expires_at)
    VALUES(:id,:token,:principal,:hash,:data,:expiresAt)`,
    {id,token:session.token_hash,principal:session.principal_id,hash,data:JSON.stringify(data),expiresAt});
}
export async function readAiUpload(db:AsyncDatabaseClient,principalId:string,id:string,lock=false) {
  if(!uuid.test(id))throw new AiAppError("invalid_request");
  const row=await db.queryOne<{data:AiUploadManifest;expires_at:string}>(`SELECT data,expires_at FROM ai_pdm_core.ai_app_query_pages
    WHERE id=:id AND principal_id=:principal AND expires_at>clock_timestamp()${lock?" FOR UPDATE":""}`,{id,principal:principalId});
  if(row?.data.kind!=="uploadManifest")throw new AiAppError("not_found",404);
  return row;
}
export async function beginAiUpload(db:AsyncDatabaseClient,session:AiSession,input:Record<string,unknown>,maxBytes?:number) {
  const totalBytes=input.totalBytes,sha256=text(input.sha256,64),businessOperationId=text(input.businessOperationId);
  if(typeof totalBytes!=="number"||!Number.isSafeInteger(totalBytes)||totalBytes<1||!uuid.test(businessOperationId)||!/^[a-f0-9]{64}$/u.test(sha256))throw new AiAppError("invalid_request");
  if(maxBytes!==undefined && totalBytes>maxBytes)throw new AiAppError("limit_exceeded",413);
  // Discard only expired, explicitly typed transport cache, in bounded batches.
  // Business records and ordinary query snapshots are never cleanup targets.
  await db.execute(`WITH expired AS (SELECT id FROM ai_pdm_core.ai_app_query_pages
    WHERE expires_at<=clock_timestamp() AND data->>'kind' IN ('uploadManifest','uploadChunk')
    ORDER BY expires_at LIMIT 128 FOR UPDATE SKIP LOCKED)
    UPDATE ai_pdm_core.ai_app_query_pages page SET data='{}'::jsonb FROM expired WHERE page.id=expired.id`);
  const id=randomUUID(),manifest:AiUploadManifest={kind:"uploadManifest",operation:text(input.operation,512),businessOperationId,
    inputHash:uploadTargetHash(object(input.nativeInput??{})),field:text(input.field,100),filename:text(input.filename,255),mimeType:text(input.mimeType,255),
    totalBytes,sha256,received:0,chunks:[]};
  await insert(db,session,id,digest({upload:id}),manifest);
  return {uploadId:id,chunkBytes:CHUNK_BYTES,receivedBytes:0,totalBytes,sha256,businessOperationId,state:"staging",nativeOperationPending:true,integrityVerified:false};
}
export async function appendAiUpload(db:AsyncDatabaseClient,session:AiSession,input:Record<string,unknown>) {
  const id=text(input.uploadId),row=await readAiUpload(db,session.principal_id,id,true),manifest=row.data,offset=input.offset;
  if(manifest.finalized)throw new AiAppError("operation_conflict",409);
  const encoded=text(input.content,Math.ceil(CHUNK_BYTES/3)*4+4),bytes=Buffer.from(encoded,"base64");
  if(typeof offset!=="number"||!Number.isSafeInteger(offset)||offset<0||bytes.length<1||bytes.length>CHUNK_BYTES||bytes.toString("base64")!==encoded)throw new AiAppError("invalid_request");
  const sha256=createHash("sha256").update(bytes).digest("hex"),prior=manifest.chunks.find(chunk=>chunk.offset===offset);
  if(prior) {
    if(prior.length!==bytes.length||prior.sha256!==sha256)throw new AiAppError("operation_conflict",409);
  } else {
    if(offset!==manifest.received||offset+bytes.length>manifest.totalBytes)throw new AiAppError("operation_conflict",409);
    const chunkId=randomUUID();
    await insert(db,session,chunkId,digest({upload:id,offset}),{kind:"uploadChunk",uploadId:id,content:encoded},row.expires_at);
    manifest.chunks.push({id:chunkId,offset,length:bytes.length,sha256});manifest.received+=bytes.length;
    await db.execute("UPDATE ai_pdm_core.ai_app_query_pages SET data=:data WHERE id=:id AND principal_id=:principal",{data:JSON.stringify(manifest),id,principal:session.principal_id});
  }
  return {uploadId:id,businessOperationId:manifest.businessOperationId,receivedBytes:manifest.received,totalBytes:manifest.totalBytes,
    state:manifest.received===manifest.totalBytes?"staged":"staging",nativeOperationPending:true,integrityVerified:false};
}
export type AiStagedFile={field:string;filename:string;mimeType:string;bytes:Uint8Array};
export async function resolveAiStagedFiles(db:AsyncDatabaseClient,principalId:string,operation:string,input:Record<string,unknown>,operationId?:string) {
  const files=input.files;if(!Array.isArray(files))return new Map<string,AiStagedFile>();
  const result=new Map<string,AiStagedFile>();
  for(const raw of files) {
    const file=object(raw);if(file.uploadId===undefined)continue;
    if(Object.keys(file).some(key=>key!=="uploadId")||!operationId)throw new AiAppError("invalid_request");
    const id=text(file.uploadId),{data:manifest}=await readAiUpload(db,principalId,id,true);
    if(manifest.operation!==operation||manifest.businessOperationId!==operationId||manifest.inputHash!==uploadTargetHash(input))throw new AiAppError("operation_conflict",409);
    if(manifest.finalized||manifest.received!==manifest.totalBytes)throw new AiAppError("operation_conflict",409);
    const chunks:Buffer[]=[];let received=0;
    for(const chunk of manifest.chunks) {
      const stored=await db.queryOne<{data:{kind:string;uploadId:string;content:string}}>(`SELECT data FROM ai_pdm_core.ai_app_query_pages
        WHERE id=:id AND principal_id=:principal AND expires_at>clock_timestamp()`,{id:chunk.id,principal:principalId});
      if(stored?.data.kind!=="uploadChunk"||stored.data.uploadId!==id||chunk.offset!==received)throw new AiAppError("source_unavailable",503);
      const bytes=Buffer.from(stored.data.content,"base64");
      if(bytes.length!==chunk.length||createHash("sha256").update(bytes).digest("hex")!==chunk.sha256)throw new AiAppError("source_unavailable",503);
      chunks.push(bytes);received+=bytes.length;
    }
    const bytes=Buffer.concat(chunks);
    if(bytes.length!==manifest.totalBytes||createHash("sha256").update(bytes).digest("hex")!==manifest.sha256)throw new AiAppError("operation_conflict",409);
    result.set(id,{field:manifest.field,filename:manifest.filename,mimeType:manifest.mimeType,bytes:new Uint8Array(bytes)});
  }
  return result;
}
/** Called only after the original native command succeeds, in its receipt tx. */
export async function finishAiStagedFiles(db:AsyncDatabaseClient,principalId:string,ids:Iterable<string>) {
  for(const id of ids) {
    const {data:manifest}=await readAiUpload(db,principalId,id,true);
    for(const chunk of manifest.chunks)await db.execute("UPDATE ai_pdm_core.ai_app_query_pages SET data='{}'::jsonb WHERE id=:id AND principal_id=:principal",{id:chunk.id,principal:principalId});
    manifest.chunks=[];manifest.finalized=true;
    await db.execute("UPDATE ai_pdm_core.ai_app_query_pages SET data=:data WHERE id=:id AND principal_id=:principal",{id,principal:principalId,data:JSON.stringify(manifest)});
  }
}
