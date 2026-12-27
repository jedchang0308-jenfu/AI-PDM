import { findAiOperation, aiUploadOperations, aiUploadInputSchemas, isAiUploadOperation, invokeAiUpload } from "@/lib/ai-upload-transport";
import { aiWorkbenchSourceStamp } from "@/lib/ai-workbench-transport";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { AI_APP_KEY, AI_APP_VERSION, AiAppError, digest, object, text, uuid } from "@/lib/ai-app-contract";
import { aiNativeCatalog, dispatchNative, findNativeOperation, nativeOperationVisible, type NativeOperation } from "@/lib/ai-native-dispatch";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { withAiSession, withAiReadSession, type AiSession } from "@/lib/ai-app-session";
import type { PrincipalRequestInput, VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { aiOrigin } from "@/lib/ai-app-workload";

const preparedQuery=new AsyncLocalStorage<{operation:string;inputHash:string;data:unknown;queriedAt:string;sourceStamp?:string;nativePage?:boolean}>();
/** Release the native RO connection before acquiring the final metadata fence.
 * Every returned query is authenticated again after the native read, so a
 * revoke during that read prevents both cursor persistence and disclosure. */
export async function invokeAiSession(database:AsyncDatabaseClient,token:string,body:Record<string,unknown>,checked=false) {
  const name=text(body.operation,512),input=object(body.input);
  const expected=checked?{version:text(body.expectedDescriptorVersion,128),kind:text(body.expectedKind,16)}:undefined;
  if(expected&&!["query","attachment","command"].includes(expected.kind))throw new AiAppError("invalid_request");
  const op=expected?availableOperations.find(row=>row.name===name):findAiOperation(name);
  if(!op) return withAiSession(database,token,async()=>{throw new AiAppError("descriptor_changed",409);});
  const checkDescriptor=()=>{
    if(expected&&(expected.version!==descriptorVersion||expected.kind!==op.kind))
      throw new AiAppError("descriptor_changed",409);
  };
  const isolation=op.path.startsWith("/api/settings/access/")?"read_committed":"serializable";
  const prepared=op.kind==="attachment" || (op.kind==="query" && /\/workbench(?:\/|$)/u.test(op.path))
    ? await withAiReadSession(database,token,async(snapshot,session,principal,verified)=>{
      if(!await nativeOperationVisible(snapshot,verified,op))throw new AiAppError("forbidden",403);
      checkDescriptor();
      if(op.kind==="attachment") {
        if(body.operationId!==undefined)throw new AiAppError("invalid_request");
        // Never hold the delivery lock while fetching bytes. Revalidate the
        // cursor and connection in the short transaction before disclosure.
        let chunk=input;
        if(input.cursor!==undefined) {
          pageSize(input);
          const {match,row}=await loadPage(snapshot,session,op,input);
          if(!row.data.attachment)throw new AiAppError("cursor_stale",409);
          chunk=chunkInput(row.data.attachment,match[2]);
        }
        const data=await dispatchNative(snapshot,principal,verified,op,chunk,text(body.requestId));
        return {authorizationVersion:session.authorization_version,operation:op.name,inputHash:queryHash(op,chunk),
          nativePage:false,sourceStamp:undefined,data,queriedAt:new Date().toISOString()};
      }
      const nativePage=op.path.endsWith("/workbench"),sourceStamp=nativePage?await aiWorkbenchSourceStamp(snapshot):undefined;
      let nativeCursor: string|undefined;
      if(nativePage && input.cursor!==undefined) {
        const match=/^([a-f0-9-]{36}):n$/u.exec(text(input.cursor,120));
        if(!match || !uuid.test(match[1]))throw new AiAppError("cursor_stale",409);
        const row=await snapshot.queryOne<{data:{nativeContinuation?:{cursor:string;stamp:string}}}>(`SELECT data FROM ai_pdm_core.ai_app_query_pages
          WHERE id=:id AND token_hash=:token AND principal_id=:principal AND intent_hash=:hash AND expires_at>clock_timestamp()`,
          {id:match[1],token:session.token_hash,principal:session.principal_id,hash:queryHash(op,input)});
        if(!row?.data.nativeContinuation || row.data.nativeContinuation.stamp!==sourceStamp)throw new AiAppError("cursor_stale",409);
        nativeCursor=row.data.nativeContinuation.cursor;
      }
      const query=object(input.query??{}),nativeLimit=query.limit===undefined?100:Number(query.limit);
      if(nativePage && (!Number.isInteger(nativeLimit)||nativeLimit<1||nativeLimit>100))throw new AiAppError("invalid_request");
      const nativeInput=nativePage?{...input,query:{...query,limit:Math.min(pageSize(input),nativeLimit),...(nativeCursor?{cursor:nativeCursor}:{})}}:input;
      const data=await readNativePages(snapshot,principal,verified,op,nativeInput,text(body.requestId));
      if(nativePage) {
        const page=object(object(data).data);
        if(!Array.isArray(page.groups)||page.nextCursor && (typeof page.nextCursor!=="string"||page.nextCursor===nativeCursor))throw new AiAppError("source_unavailable",503);
      }
      return {authorizationVersion:session.authorization_version,operation:op.name,inputHash:queryHash(op,input),nativePage,sourceStamp,
        data,queriedAt:new Date().toISOString()};
    },op.kind):null;
  return withAiSession(database,token,async(snapshot,session,principal,verified)=>{
    if(prepared && prepared.authorizationVersion!==session.authorization_version)throw new AiAppError("forbidden",403);
    if(expected || op.kind==="attachment") {
      // Recheck even a prepared read before exposing its data or saving a cursor.
      if(!await nativeOperationVisible(snapshot,verified,op))throw new AiAppError("forbidden",403);
      checkDescriptor();
      if(op.kind!=="command"&&body.operationId!==undefined)throw new AiAppError("invalid_request");
    }
    if(prepared?.sourceStamp && await aiWorkbenchSourceStamp(snapshot)!==prepared.sourceStamp)throw new AiAppError("cursor_stale",409);
    const run=()=>invokeAiApp(snapshot,session,principal,verified,body);
    return prepared?preparedQuery.run(prepared,run):run();
  },isolation);
}

const schema = { type: "object", additionalProperties: false, properties: {
  path: { type: "object", additionalProperties: { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] } },
  query: { type: "object", additionalProperties: { oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }, { type: "array", items: { type: "string" } }] } },
  body: { type: "object" }, form: { type: "object", additionalProperties: { type: "string" } },
  files: { type: "array", items: { oneOf:[{ type: "object", required: ["field", "filename", "mimeType", "content"], properties: {
    field: { type: "string" }, filename: { type: "string" }, mimeType: { type: "string" }, content: { type: "string", contentEncoding: "base64" }
  } },{type:"object",additionalProperties:false,required:["uploadId"],properties:{uploadId:{type:"string",format:"uuid",description:"Staged complete file; finalize uses the original business operationId and native command"}}}] } }, content: { type: "string", contentEncoding: "base64" }, headers: { type: "object", additionalProperties: { type: "string" } },
  action: { enum: ["preview", "download"] }, cursor: { type: "string" }, pageSize: { type: "integer", minimum: 1, maximum: 200 },
  byteOffset: { type: "integer", minimum: 0 }, byteLength: { type: "integer", minimum: 1, maximum: 1048576 },
  attachmentSha256: { type: "string", pattern: "^[a-f0-9]{64}$" }
} };
const title: Record<string, string> = { file_transport:"大型檔案暫存傳輸；原生命令最後提交", parts: "料件、精確料號與關聯", numbering: "圖號、領號、草稿與歷史", pdm: "圖料版次、研發工作、審核與 CAD 原檔",
  approvals: "核准與審核", submissions: "送審、附件與版本", settings: "原生設定與權限管理", admin: "原生帳號與管理",
  transfer_packages: "技轉包、項目及發布歷史", public: "受本人權限保護的分享資料", search: "原生業務搜尋" };
export function nativeOperationInputSchema(op: NativeOperation) {
  const entry = aiNativeCatalog.operations.find(item => item.name === op.name);
  const contract = object(entry && "inputContract" in entry ? entry.inputContract : {});
  const properties = object(contract.properties ?? {});
  const parameters = [...op.path.matchAll(/\[(\.\.\.)?([^\]]+)\]/gu)];
  return { ...schema, ...contract, properties: { ...schema.properties, ...properties,
    path: { type: "object", additionalProperties: false,
      properties: Object.fromEntries(parameters.map(match => [match[2], match[1]
        ? { type: "array", minItems: 1, items: { type: "string", minLength: 1 } } : { type: "string", minLength: 1 }])),
      required: parameters.map(match => match[2]) }
  }, "x-native-path": op.path, "x-native-query-fields": op.queryFields, "x-native-headers": op.headers };
}
const availableOperations: NativeOperation[] = [...aiNativeCatalog.operations.filter(entry => entry.status === "available"),...aiUploadOperations];
// Bump the dispatch revision for behaviour changes without schema changes.
// The catalog alone omits multipart transport and generated common fields.
const descriptorVersion = "ai-pdm.checked.v2." + digest({
  catalog: aiNativeCatalog, transport: aiUploadOperations, uploadSchemas: aiUploadInputSchemas, schema, title,
});
export async function describeAiApp(db: AsyncDatabaseClient, verified: VerifiedPrincipalRequest) {
  const visible: NativeOperation[] = [];
  for (const op of availableOperations) {
    if (await nativeOperationVisible(db, verified, op)) visible.push(op);
  }
  const resources = [...new Set(visible.map(op => op.resourceType))].map(resourceType => ({ resourceType,
    title: title[resourceType] ?? resourceType, description: "沿原生 Principal、公司、資源、欄位及狀態判權；原生結果保留草稿、歷史、關聯與版次欄位。",
    fields: [{ name: "native", schema: { type: "object" }, description: "原生 DTO，保留精確圖號／料號、穩定 ID、版次、狀態與更新時間；欄位依原生授權投影。" }],
    relations: visible.filter(op => op.resourceType === resourceType && /parts|history|revision|matrix|attachment|file|assembly|target/u.test(op.path))
      .map(op => ({ name: op.name, operation: op.name, nativePath: op.path })) }));
  return { contractVersion: AI_APP_VERSION, appKey: AI_APP_KEY, descriptorVersion, checkedInvoke: true, resources,
    operations: visible.map(op => ({ name: op.name, kind: op.kind, resourceType: op.resourceType,
      description: isAiUploadOperation(op.name)?"暫存不等於業務提交：每個 transport command 使用獨立 operationId；businessOperationId 綁定原生 finalize 的原 operationId。完成後用 files:[{uploadId}] 呼叫原 native command，原權限、CAS、檔案限制及 readback 適用。":`${title[op.resourceType] ?? op.resourceType}: ${op.method} ${op.path}。原生驗證、版本 CAS 與狀態條件適用。`,
      inputSchema: aiUploadInputSchemas[op.name] ?? nativeOperationInputSchema(op),
      outputSchema: { type: "object", description: "AI invoke envelope 的 data 保留原生 DTO（可能另含原生 data/meta）；附件 data 為 MIME/base64/filename/etag 及 byteOffset/totalBytes/sha256。只投影安全原生 ETag，不轉送 Cookie 或認證 headers。",
        properties: { data: { type: ["object", "array", "string", "number", "boolean", "null"] },
          completeness: { type: "object", properties: { state: { enum: ["complete", "page", "partial"] }, nextCursor: { type: "string" } } } } } })),
    coverage: { data: [...resources.map(resource => ({ name: resource.resourceType, status: "available" })),
      ...(visible.some(op=>op.kind==="attachment")?[{ name: "large_original_attachments", status: "available", reason: "native preview/download authorization on each 1 MiB chunk; same whole-object SHA256" }]:[]),
      ...(visible.some(op=>op.path.endsWith("/workbench"))?[{ name: "large_native_workbench_snapshot", status: "available", reason: "native cursor continuation without aggregate page/byte ceiling; server-only MVCC source stamp rejects drift" }]:[]),
      ...(visible.some(op=>op.name==="transport.files.begin")?[{ name: "large_single_form_upload", status: "available", reason: "transport.files.begin/append stages 1 MiB chunks against the original business operationId; original native multipart finalize enforces all permissions, CAS, type and size limits" }]:[])],
      // Keep the full inventory server-side. Even coverage must not name a hidden operation.
      operations: visible.map(op => ({ name: op.name, status: "available" })) },
    denominator: aiNativeCatalog.denominator };
}
type Source = { appKey: string; resourceType: string; id: string; url: string; version?: string; updatedAt?: string };
function sources(data: unknown, op: NativeOperation, input: Record<string, unknown>): Source[] {
  const found = new Map<string, Source>();
  const parameters = object(input.path ?? {});
  const nativeUrl = new URL(op.path.replace(/\[(?:\.\.\.)?([^\]]+)\]/gu, (_match, key: string) => {
    const value = parameters[key];
    return (Array.isArray(value) ? value : [value]).map(item => encodeURIComponent(String(item))).join("/");
  }), aiOrigin("PDM_AI_ORIGIN"));
  for (const [key, value] of Object.entries(object(input.query ?? {}))) {
    for (const entry of Array.isArray(value) ? value : [value]) nativeUrl.searchParams.append(key, String(entry));
  }
  function scan(value: unknown, depth: number) {
    if (depth > 6 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) { for (const item of value) scan(item, depth + 1); return; }
    const item = value as Record<string, unknown>;
    const id = item.id ?? item.uploadId ?? item.rowKey ?? item.drawingNumber ?? item.drawing_number ?? item.partNumber ?? item.part_number;
    if (typeof id === "string") {
      const version = item.version ?? item.rowVersion ?? item.revision ?? item.revisionLabel ?? item.revision_label;
      const updatedAt = item.updatedAt ?? item.updated_at;
      found.set(id, { appKey: AI_APP_KEY, resourceType: op.resourceType, id,
        url: nativeUrl.href,
        ...(version !== undefined ? { version: String(version) } : {}), ...(typeof updatedAt === "string" ? { updatedAt } : {}) });
    }
    for (const [key, item] of Object.entries(value)) if (!/token|secret|credential|contractToken/iu.test(key)) scan(item, depth + 1);
  }
  scan(data, 0);
  if (!found.size) for (const value of Object.values(parameters)) if (typeof value === "string") {
    const sha256 = data && typeof data === "object" && "sha256" in data ? String(data.sha256) : undefined;
    found.set(value, { appKey: AI_APP_KEY, resourceType: op.resourceType, id: value, url: nativeUrl.href, ...(sha256 ? { version: sha256 } : {}) });
  }
  return [...found.values()];
}
type Result = { contractVersion: string; appKey: string; requestId: string; operationId?: string; data: unknown;
  provenance: { queriedAt: string; sourceVersion?: string; sources: Source[] };
  completeness: { state: "complete" | "page" | "partial"; nextCursor?: string; reason?: string } };
function nativeCompleteness(data: unknown): Result["completeness"] {
  if (data && typeof data === "object") {
    const value = data as Record<string, unknown>;
    const nested = value.data && typeof value.data === "object" ? value.data as Record<string, unknown> : value;
    if (nested.nextCursor) return { state: "partial", reason: "native_more_pages; use input.query.cursor from native data.nextCursor" };
    if (nested.hasMore === true) return { state: "partial", reason: "native_more_pages" };
    const pagination = nested.pagination;
    if (pagination && typeof pagination === "object" && "hasMore" in pagination && pagination.hasMore === true) {
      return { state: "partial", reason: "native_more_pages; use input.query.offset from native pagination.nextOffset" };
    }
  }
  return { state: "complete" };
}
function replayAuthority(verified:VerifiedPrincipalRequest) {
  const p=verified.permissions;
  const candidate=(row:readonly[number,boolean,string,string])=>[p?.scopes[row[0]],row[1],row[2]];
  return {companyId:verified.profile.companyId,profileId:verified.profile.pdmUserId,rights:digest({
    ...(p?.platformGrantId && p.applicationAdministrator?.[3] === p.platformGrantId
      ? {platformGrantId:p.platformGrantId} : {}),
    administrator:p?.applicationAdministrator?candidate(p.applicationAdministrator):null,manageRolePolicy:!!p?.canManageRolePolicy,
    permissions:Object.fromEntries(Object.entries(p?.permissions??{}).map(([key,rows])=>[key,rows.map(candidate)]))})};
}
export async function invokeAiApp(db: AsyncDatabaseClient, session: AiSession, principal: PrincipalRequestInput,
  verified: VerifiedPrincipalRequest, body: Record<string, unknown>) {
  const name = text(body.operation, 512), op = findAiOperation(name), input = object(body.input);
  const requestId = text(body.requestId), command = op.kind === "command";
  const operationId = command ? text(body.operationId) : undefined;
  if (command && !uuid.test(operationId!)) throw new AiAppError("invalid_request");
  const intentHash = digest({ operation: name, input });
  if (command) {
    await db.queryOne(`SELECT pg_advisory_xact_lock(hashtext(:principalId),hashtext(:operationId))`,
      { principalId: session.principal_id, operationId });
    // Serializes concurrent duplicates across connections and processes. The
    // receipt lives in the same pinned transaction as every native DB effect.
    await db.execute(`INSERT INTO ai_pdm_core.ai_app_operations
      (principal_id,operation_id,intent_hash,operation,authorization_version,state)
      VALUES(:principalId,:operationId,:intentHash,:operation,:authorizationVersion,'pending') ON CONFLICT DO NOTHING`,
    { principalId: session.principal_id, operationId, intentHash, operation: name, authorizationVersion: session.authorization_version });
    const prior = await db.queryOne<{ intent_hash: string; result: unknown; authorization_version: string }>(`
      SELECT intent_hash,result,authorization_version FROM ai_pdm_core.ai_app_operations
      WHERE principal_id=:principalId AND operation_id=:operationId FOR UPDATE`, { principalId: session.principal_id, operationId });
    if (!prior || prior.intent_hash !== intentHash) throw new AiAppError("operation_conflict", 409);
    if (prior.result) {
      const stored=object(prior.result),result=(stored.publicResult??stored) as Result,authority=stored.authorizationContext;
      if(!await nativeOperationVisible(db,verified,op))throw new AiAppError("forbidden",403);
      if(authority) {
        const current=replayAuthority(verified),previous=object(authority);
        if(previous.companyId!==current.companyId||previous.profileId!==current.profileId)throw new AiAppError("forbidden",403);
        if(previous.rights!==current.rights)throw new AiAppError("operation_unknown",409);
      } else if(prior.authorization_version!==session.authorization_version)throw new AiAppError("operation_unknown",409);
      await authorizeResultReplay(db, session, principal, verified, op, input, requestId, result.data);
      return { ...result, requestId };
    }
  }
  if (input.cursor !== undefined && !preparedQuery.getStore()?.nativePage) {
    if (command) throw new AiAppError("invalid_request");
    return readPage(db, session, principal, verified, op, input, requestId);
  }
  const data = isAiUploadOperation(name)?await invokeAiUpload(db,session,verified,name,input,operationId)
    :await readNativePages(db, principal, verified, op, input, requestId, operationId);
  let result: Result = { contractVersion: AI_APP_VERSION, appKey: AI_APP_KEY, requestId,
    ...(operationId ? { operationId } : {}), data,
    provenance: { queriedAt: preparedQuery.getStore()?.queriedAt ?? new Date().toISOString(), sourceVersion: session.authorization_version, sources: sources(data, op, input) },
    completeness: nativeCompleteness(data) };
  if (!command) result = await pageResult(db, session, op, input, result);
  if (command) await db.execute(`UPDATE ai_pdm_core.ai_app_operations SET state='committed',result=:result
    WHERE principal_id=:principalId AND operation_id=:operationId`,
  { principalId: session.principal_id, operationId, result: JSON.stringify({publicResult:result,authorizationContext:replayAuthority(verified)}) });
  return result;
}
async function authorizeResultReplay(db: AsyncDatabaseClient, session: AiSession, principal: PrincipalRequestInput,
  verified: VerifiedPrincipalRequest, op: NativeOperation, input: Record<string, unknown>, requestId: string, result: unknown) {
  if(isAiUploadOperation(op.name))return;
  // A newly created work has its own native read, rather than a GET on the
  // creation collection. Resolve only its persisted effect ID, never a caller
  // supplied replacement, and verify the parent binding through that read.
  if (op.path === "/api/pdm/parts/[partId]/change-works") {
    const workId = object(object(result).data).workId;
    const current = object(await dispatchNative(db, principal, verified,
      findNativeOperation("native.pdm.part_change_works.by_work_id.get"), { path: { workId } }, requestId));
    if (object(current.data).entityId !== object(input.path).partId) throw new AiAppError("operation_unknown", 409);
    return;
  }
  const paths = op.path.split("/");
  let read: NativeOperation | undefined;
  while (paths.length > 2 && !read) {
    const path = paths.join("/");
    read = aiNativeCatalog.operations.find(entry => entry.path === path && entry.method === "GET" && entry.status === "available"
      && (Object.keys(object(input.path ?? {})).length === 0 || path.includes("[")));
    paths.pop();
  }
  if (read) {
    const keys = [...read.path.matchAll(/\[(?:\.\.\.)?([^\]]+)\]/gu)].map(match => match[1]);
    const parameters = object(input.path ?? {});
    await dispatchNative(db, principal, verified, read, { path: Object.fromEntries(keys.map(key => [key, parameters[key]])), query: input.query ?? {} }, requestId);
  } else if (Object.keys(object(input.path ?? {})).length) {
    // Do not replay a write to re-authorize it. Commands without a native
    // resource read return their minimal receipt through operations/readback.
    throw new AiAppError("operation_unknown", 409);
  }
  if (!session.principal_id) throw new AiAppError("unauthenticated", 401);
}
function pageSize(input: Record<string, unknown>) {
  const size = input.pageSize ?? 50;
  if (!Number.isInteger(size) || Number(size) < 1 || Number(size) > 200) throw new AiAppError("invalid_request");
  return Number(size);
}
function pageArray(data: unknown): { items: unknown[]; key: string | null } | null {
  if (Array.isArray(data)) return { items: data, key: null };
  if (!data || typeof data !== "object") return null;
  const entries = Object.entries(data).filter(([key, value]) => Array.isArray(value) && !/Options$/u.test(key));
  if (entries.length === 1) return { items: entries[0][1] as unknown[], key: entries[0][0] };
  const nested = (data as Record<string, unknown>).data;
  const child = nested && typeof nested === "object" ? pageArray(nested) : null;
  return child ? { items: child.items, key: child.key === null ? "data" : `data.${child.key}` } : null;
}
function sliceResult(result: Result, key: string | null, items: unknown[], offset: number, size: number) {
  const rows = items.slice(offset, offset + size);
  const identifiers = new Set<string>();
  const scan = (value: unknown) => {
    if (Array.isArray(value)) { for (const item of value) scan(item); }
    else if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) {
      if (["id", "rowKey", "drawingNumber", "drawing_number", "partNumber", "part_number"].includes(key) && typeof item === "string") identifiers.add(item);
      scan(item);
    }
  };
  scan(rows);
  const provenance = { ...result.provenance, sources: result.provenance.sources.filter(source => identifiers.has(source.id)) };
  if (key === null) return { ...result, data: rows, provenance };
  const data = structuredClone(object(result.data)), keys = key.split(".");
  let parent = data;
  for (const part of keys.slice(0, -1)) parent = object(parent[part]);
  parent[keys.at(-1)!] = rows;
  return { ...result, data, provenance };
}
function queryHash(op: NativeOperation, input: Record<string, unknown>) {
  const rest = { ...input }; delete rest.cursor;
  return digest({ operation: op.name, input: rest });
}
async function pageResult(db: AsyncDatabaseClient, session: AiSession, op: NativeOperation, input: Record<string, unknown>, result: Result) {
  const prepared=preparedQuery.getStore();
  if(prepared?.nativePage) {
    const next=object(object(result.data).data).nextCursor;
    if(!next)return {...result,completeness:{state:"complete" as const}};
    if(typeof next!=="string")throw new AiAppError("source_unavailable",503);
    const id=randomUUID();
    await db.execute(`INSERT INTO ai_pdm_core.ai_app_query_pages(id,token_hash,principal_id,intent_hash,data,expires_at)
      VALUES(:id,:token,:principal,:hash,:data,LEAST(:expiry::timestamptz,clock_timestamp()+interval '5 minutes'))`,
      {id,token:session.token_hash,principal:session.principal_id,hash:queryHash(op,input),data:JSON.stringify({nativeContinuation:{cursor:next,stamp:prepared.sourceStamp}}),expiry:session.expires_at});
    return {...result,completeness:{state:"page" as const,nextCursor:`${id}:n`}};
  }

  if (op.kind === "attachment" && result.data && typeof result.data === "object" && "nextOffset" in result.data) {
    const nextOffset = Number(result.data.nextOffset), id = randomUUID();
    const sha256 = "sha256" in result.data ? result.data.sha256 : undefined;
    await db.execute(`INSERT INTO ai_pdm_core.ai_app_query_pages(id,token_hash,principal_id,intent_hash,data,expires_at)
      VALUES(:id,:tokenHash,:principalId,:intentHash,:data,LEAST(:sessionExpiry::timestamptz,clock_timestamp()+interval '5 minutes'))`,
    { id, tokenHash: session.token_hash, principalId: session.principal_id, intentHash: queryHash(op, input),
      data: JSON.stringify({ attachment: { input, sha256, length: input.byteLength ?? 1048576 } }), sessionExpiry: session.expires_at });
    return { ...result, completeness: { state: "page" as const, nextCursor: `${id}:${nextOffset}` } };
  }
  const size = pageSize(input), array = pageArray(result.data);
  if (!array || array.items.length <= size) return result;
  const id = randomUUID();
  await db.execute(`INSERT INTO ai_pdm_core.ai_app_query_pages(id,token_hash,principal_id,intent_hash,data,expires_at)
    VALUES(:id,:tokenHash,:principalId,:intentHash,:data,LEAST(:sessionExpiry::timestamptz,clock_timestamp()+interval '5 minutes'))`,
  { id, tokenHash: session.token_hash, principalId: session.principal_id, intentHash: queryHash(op, input),
    data: JSON.stringify({ result, key: array.key }), sessionExpiry: session.expires_at });
  return { ...sliceResult(result, array.key, array.items, 0, size), completeness: { state: "page" as const, nextCursor: `${id}:${size}` } };
}
async function loadPage(db: AsyncDatabaseClient, session: AiSession, op: NativeOperation, input: Record<string, unknown>) {
  const match = /^([a-f0-9-]{36}):(\d+)$/u.exec(text(input.cursor, 120));
  if (!match || !uuid.test(match[1]) || Number(match[2]) < 1) throw new AiAppError("cursor_stale", 409);
  const row = await db.queryOne<{ data: { result: Result; key: string | null; attachment?: { input: Record<string, unknown>; sha256: string; length: number } } }>(`SELECT data FROM ai_pdm_core.ai_app_query_pages
    WHERE id=:id AND token_hash=:tokenHash AND principal_id=:principalId AND intent_hash=:intentHash AND expires_at>clock_timestamp()`,
  { id: match[1], tokenHash: session.token_hash, principalId: session.principal_id, intentHash: queryHash(op, input) });
  if (!row) throw new AiAppError("cursor_stale", 409);
  return {match,row};
}
function chunkInput(saved:{input:Record<string,unknown>;length:number;sha256:string},offset:string) {
  return {...saved.input,byteOffset:Number(offset),byteLength:saved.length,attachmentSha256:saved.sha256};
}
async function readPage(db: AsyncDatabaseClient, session: AiSession, principal: PrincipalRequestInput,
  verified: VerifiedPrincipalRequest, op: NativeOperation, input: Record<string, unknown>, requestId: string) {
  const size=pageSize(input),{match,row}=await loadPage(db,session,op,input);
  if (row.data.attachment) {
    const saved = row.data.attachment;
    const nextData = await readNativePages(db, principal, verified, op, chunkInput(saved,match[2]), requestId);
    const data = object(nextData);
    return { contractVersion: AI_APP_VERSION, appKey: AI_APP_KEY, requestId, data,
      provenance: { queriedAt: preparedQuery.getStore()?.queriedAt ?? new Date().toISOString(), sourceVersion: session.authorization_version, sources: sources(data, op, saved.input) },
      completeness: data.nextOffset !== undefined ? { state: "page", nextCursor: `${match[1]}:${String(data.nextOffset)}` } : { state: "complete" } };
  }
  // A cursor is not retained resource authority. Re-run the same native read
  // and compare the visibility/content snapshot before releasing another page.
  const original = { ...input }; delete original.cursor;
  const current = await readNativePages(db, principal, verified, op, original, requestId);
  if (digest(stableQueryData(current)) !== digest(stableQueryData(row.data.result.data))) throw new AiAppError("cursor_stale", 409);
  const { result, key } = row.data, items = pageArray(result.data)?.items, offset = Number(match[2]);
  if (!items || offset >= items.length || offset % size !== 0) throw new AiAppError("cursor_stale", 409);
  const next = offset + size;
  return { ...sliceResult(result, key, items, offset, size), requestId,
    completeness: next < items.length ? { state: "page", nextCursor: `${match[1]}:${next}` } : result.completeness };
}
function stableQueryData(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableQueryData);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !["correlationId", "contractToken", "generatedAt", "generated_at", "queriedAt"].includes(key))
    .map(([key, item]) => [key, stableQueryData(item)]));
  return value;
}
async function readNativePages(db: AsyncDatabaseClient, principal: PrincipalRequestInput, verified: VerifiedPrincipalRequest,
  op: NativeOperation, input: Record<string, unknown>, requestId: string, operationId?: string): Promise<unknown> {
  const prepared=preparedQuery.getStore();
  if(prepared?.operation===op.name && prepared.inputHash===queryHash(op,input)) return prepared.data;
  if(prepared && op.kind==="attachment")throw new AiAppError("cursor_stale",409);
  return dispatchNative(db,principal,verified,op,input,requestId,operationId);
}
export async function readbackAiOperation(db: AsyncDatabaseClient, session: AiSession, verified: VerifiedPrincipalRequest, body: Record<string, unknown>) {
  const operationId = text(body.operationId);
  if (!uuid.test(operationId)) throw new AiAppError("invalid_request");
  const row = await db.queryOne<{ state: string; operation: string; authorization_version: string }>(`
    SELECT state,operation,authorization_version FROM ai_pdm_core.ai_app_operations
    WHERE principal_id=:principalId AND operation_id=:operationId`, { principalId: session.principal_id, operationId });
  if (row && !await nativeOperationVisible(db, verified, findAiOperation(row.operation))) throw new AiAppError("forbidden", 403);
  const pending = !row && await db.queryOne<{ available: boolean }>(`
    SELECT pg_try_advisory_xact_lock(hashtext(:principalId),hashtext(:operationId)) AS available`,
  { principalId: session.principal_id, operationId });
  // Never replay native commands, and never return stale business payload from
  // this status-only readback. Use native queries to obtain current resources.
  return { contractVersion: AI_APP_VERSION, appKey: AI_APP_KEY, operationId, state: row?.state ?? (pending && !pending.available ? "pending" : "not_found") };
}
