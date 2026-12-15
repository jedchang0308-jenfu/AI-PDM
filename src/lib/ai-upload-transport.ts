import { AiAppError, object, text, uuid } from "@/lib/ai-app-contract";
import { beginAiUpload,appendAiUpload,readAiUpload } from "@/lib/ai-upload-store";
import { findNativeOperation,nativeOperationVisible,type NativeOperation } from "@/lib/ai-native-dispatch";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { AiSession } from "@/lib/ai-app-session";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { getMasterAttachmentUploadPolicy } from "@/lib/storage-upload-policy";

export const aiUploadOperations:NativeOperation[]=["transport.files.begin","transport.files.append","transport.files.status"].map(name=>({
  name,file:"",path:"/api/ai/v1/invoke",method:"POST",resourceType:"file_transport",kind:name==="transport.files.status"?"query":"command",status:"available",
  queryFields:[],headers:[],bodyFields:[],formFields:[],projectionPermissions:[],policies:[]
}));
export function findAiOperation(name:string) {return aiUploadOperations.find(op=>op.name===name)??findNativeOperation(name);}
export function isAiUploadOperation(name:string) {return aiUploadOperations.some(op=>op.name===name);}
export const aiUploadInputSchemas:Record<string,unknown>={
  "transport.files.status":{type:"object",additionalProperties:false,oneOf:[{required:["uploadId"]},{required:["stagingOperationId"]}],properties:{uploadId:{type:"string",format:"uuid"},stagingOperationId:{type:"string",format:"uuid",description:"Original begin command operationId, used after a lost begin response; check operations/readback first"}}},
  "transport.files.begin":{type:"object",additionalProperties:false,required:["businessOperationId","operation","nativeInput","field","filename","mimeType","totalBytes","sha256"],properties:{
    businessOperationId:{type:"string",format:"uuid",description:"Original native finalize operationId. This transport call has a separate operationId."},
    operation:{type:"string",description:"Exact original native multipart command"},nativeInput:{type:"object",description:"Original path/query/form, excluding files; CAS headers are verified by native finalize"},
    field:{type:"string"},filename:{type:"string"},mimeType:{type:"string"},totalBytes:{type:"integer",minimum:1},sha256:{type:"string",pattern:"^[a-f0-9]{64}$"}}},
  "transport.files.append":{type:"object",additionalProperties:false,required:["uploadId","offset","content"],properties:{uploadId:{type:"string",format:"uuid"},offset:{type:"integer",minimum:0},content:{type:"string",contentEncoding:"base64",description:"At most 1 MiB decoded; retry this chunk with its original transport operationId"}}}
};
export async function invokeAiUpload(db:AsyncDatabaseClient,session:AiSession,verified:VerifiedPrincipalRequest,name:string,input:Record<string,unknown>,operationId?:string) {
  if(name==="transport.files.status") {
    if(Object.keys(input).some(key=>!["uploadId","stagingOperationId"].includes(key))||Boolean(input.uploadId)===Boolean(input.stagingOperationId))throw new AiAppError("invalid_request");
    let id=input.uploadId;
    if(!id) {
      if(!uuid.test(text(input.stagingOperationId)))throw new AiAppError("invalid_request");
      const row=await db.queryOne<{id:string}>(`SELECT COALESCE(result->'publicResult'->'data'->>'uploadId',result->'data'->>'uploadId') AS id FROM ai_pdm_core.ai_app_operations
        WHERE principal_id=:principal AND operation_id=:operation AND operation='transport.files.begin' AND state='committed'`,
        {principal:session.principal_id,operation:text(input.stagingOperationId)});
      if(!row?.id)throw new AiAppError("not_found",404);id=row.id;
    }
    const {data:file,expires_at}=await readAiUpload(db,session.principal_id,text(id));
    if(!await nativeOperationVisible(db,verified,findNativeOperation(file.operation)))throw new AiAppError("forbidden",403);
    return {uploadId:id,businessOperationId:file.businessOperationId,receivedBytes:file.received,totalBytes:file.totalBytes,sha256:file.sha256,expiresAt:expires_at,
      filename:file.filename,field:file.field,mimeType:file.mimeType,chunkBytes:1024*1024,state:file.finalized?"finalized":file.received===file.totalBytes?"staged":"staging",nativeOperationPending:!file.finalized,integrityVerified:!!file.finalized};
  }
  const allowed=name==="transport.files.begin"?["businessOperationId","operation","nativeInput","field","filename","mimeType","totalBytes","sha256"]:["uploadId","offset","content"];
  if(Object.keys(input).some(key=>!allowed.includes(key)))throw new AiAppError("invalid_request");
  if(name==="transport.files.begin" && input.businessOperationId===operationId)throw new AiAppError("invalid_request");
  if(name==="transport.files.append" && (await readAiUpload(db,session.principal_id,text(input.uploadId))).data.businessOperationId===operationId)throw new AiAppError("invalid_request");
  const operation=name==="transport.files.begin"?text(input.operation,512):(await readAiUpload(db,session.principal_id,text(input.uploadId))).data.operation;
  const target=findNativeOperation(operation);
  if(target.kind!=="command"||!await nativeOperationVisible(db,verified,target))throw new AiAppError("forbidden",403);
  if(name==="transport.files.begin") {
    const nativeInput=object(input.nativeInput);
    if(Object.keys(nativeInput).some(key=>!["path","query","form","headers"].includes(key)))throw new AiAppError("invalid_request");
    const limit=/\/(?:parts|drawings)\/\[[^\]]+\]\/attachments$/u.test(target.path)?getMasterAttachmentUploadPolicy().maxUploadFileBytes:undefined;
    return beginAiUpload(db,session,input,limit);
  }
  return appendAiUpload(db,session,input);
}
