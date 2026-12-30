import { randomUUID } from "node:crypto";
import { workbenchEditHeaders } from "@/lib/workbench-edit-contract";
import { WorkbenchEditLease } from "@/lib/workbench-edit-lease";
import { resolveAiStagedFiles, finishAiStagedFiles, type AiStagedFile } from "@/lib/ai-upload-store";
import { NextRequest } from "next/server";
import { aiNativeLoaders } from "@/lib/ai-native-loaders.generated";
import catalog from "../../config/ai-app/native-catalog.v1.json" with { type: "json" };
import { AiAppError, object, text, AI_CONTENT_LIMIT } from "@/lib/ai-app-contract";
import { bindAiNativeRequest, withAiNativeDatabase } from "@/lib/ai-native-context";
import type { PrincipalRequestInput, VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { aiOrigin } from "@/lib/ai-app-workload";
import { isProductionSliceAllowedApiMutation, isProductionSliceEnforced, isWriteMethod } from "@/lib/production-slice";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { NUMBERING_PAGE_PERMISSION_CODES } from "@/lib/numbering-permission-codes";
import { createHash } from "node:crypto";

export { catalog as aiNativeCatalog };
// Generated source evidence is server-side discovery metadata, not required
// input for transport controls which share the native operation shape.
export type NativeOperation = Omit<(typeof catalog.operations)[number], "nativeSupport" | "inputContract">;
type NativeHandler = (request: NextRequest, context: { params: Promise<Record<string, string | string[]>> }) => Promise<Response>;
export function findNativeOperation(name: string): NativeOperation {
  const entry = catalog.operations.find(operation => operation.name === name);
  if (!entry || entry.status !== "available") throw new AiAppError("not_onboarded", 503);
  return entry;
}
export async function nativeOperationVisible(db: AsyncDatabaseClient, verified: VerifiedPrincipalRequest, op: NativeOperation) {
  if (verified.permissions?.applicationAdministrator?.[1]) return true;
  // GET parts/[partNumber]/attachments has two entry gates. Part work
  // permissions only refine pending changes after a list has been authorized.
  if (op.name === "native.parts.by_part_number.attachments.get") {
    const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(db, verified, [
      { permissionKind: "page", permissionCode: "numbering.search" },
      { permissionKind: "action", permissionCode: "numbering.attachments.manage" },
    ]);
    return decisions.some(decision => decision.allowed);
  }
  const policies = op.policies.filter(policy => policy.authorizationMode !== "retired");
  // Discriminator branches are alternatives. Resource-bound/authenticated
  // branches cannot be decided before an input resource is supplied; expose
  // their schema and let the original handler authorize that exact context.
  if (policies.some(policy => policy.authorizationMode === "existing_path"
    || policy.authorizationMode === "authenticated_domain")) return true;
  const codes = [...new Set([...policies.flatMap(policy => policy.permissionCode ? [policy.permissionCode] : []),
    ...(policies.length ? [] : op.projectionPermissions)])];
  if (!codes.length) return true;
  const scoped = verified.permissions && codes.some(code => Object.entries(verified.permissions!.permissions).some(([key, candidates]) =>
    (key === `page:${code}` || key === `action:${code}` || key.startsWith(`page:${code}:`) || key.startsWith(`action:${code}:`)) &&
    candidates.some(([, allowed]) => allowed)));
  if (scoped) return true;
  const decisions = await evaluatePrincipalWorkspacePermissionsInSnapshot(db, verified, codes.map(permissionCode => ({
    permissionKind: (NUMBERING_PAGE_PERMISSION_CODES as readonly string[]).includes(permissionCode) ? "page" : "action", permissionCode
  })));
  return decisions.some(decision => decision.allowed);
}
function segment(raw: unknown) {
  const value = text(raw, 1024);
  // URL path parameters never select a second route or an upstream origin.
  if ([".", ".."].includes(value) || /[/\\?#]|%[0-9a-f]{2}/iu.test(value)) throw new AiAppError("invalid_request");
  return value;
}
export function nativeRequestShape(op: NativeOperation, raw: unknown, principalId: string, requestId: string, operationId?: string, stagedFiles: ReadonlyMap<string,AiStagedFile> = new Map()) {
  const input = object(raw);
  const keys = ["path", "query", "body", "form", "files", "content", "headers", "action", "cursor", "pageSize", "byteOffset", "byteLength", "attachmentSha256"];
  if (Object.keys(input).some(key => !keys.includes(key))) throw new AiAppError("invalid_request");
  const path = input.path === undefined ? {} : object(input.path), params: Record<string, string | string[]> = {};
  const expected: string[] = [];
  const pathname = op.path.split("/").map(part => {
    const match = /^\[(\.\.\.)?([^\]]+)\]$/u.exec(part);
    if (!match) return part;
    expected.push(match[2]);
    if (match[1]) {
      const values = path[match[2]];
      if (!Array.isArray(values) || !values.length || values.length > 30) throw new AiAppError("invalid_request");
      params[match[2]] = values.map(segment);
      return (params[match[2]] as string[]).map(encodeURIComponent).join("/");
    }
    const value = segment(path[match[2]]);
    params[match[2]] = value;
    return encodeURIComponent(value);
  }).join("/");
  if (Object.keys(path).some(key => !expected.includes(key))) throw new AiAppError("invalid_request");
  const url = new URL(pathname, aiOrigin("PDM_AI_ORIGIN"));
  // In-process route calls do not run Next middleware. Enforce its exact
  // native path and method decision before constructing the command body.
  if (isProductionSliceEnforced() && isWriteMethod(op.method)
    && !isProductionSliceAllowedApiMutation(op.method, url.pathname)) throw new AiAppError("forbidden", 403);
  if (input.query !== undefined) for (const [key, rawValue] of Object.entries(object(input.query))) {
    if (!/^[A-Za-z][A-Za-z0-9_.-]{0,100}$/u.test(key)) throw new AiAppError("invalid_request");
    const values = Array.isArray(rawValue) ? rawValue : [rawValue];
    for (const value of values) {
      if (!["string", "number", "boolean"].includes(typeof value)) throw new AiAppError("invalid_request");
      url.searchParams.append(key, String(value));
    }
  }
  if (op.kind === "attachment") {
    if (!["preview", "download"].includes(String(input.action))) throw new AiAppError("invalid_request");
    if (input.action === "preview") {
      if (op.path === "/api/pdm/file-assets/[fileAssetId]") {
        url.searchParams.set("preview", "1");
      } else if (!op.path.endsWith("/previews")) {
        // No implicit original-file fallback when a preview was requested.
        throw new AiAppError("not_onboarded", 503);
      }
    } else if (op.path === "/api/pdm/file-assets/[fileAssetId]") {
      url.searchParams.delete("preview"); url.searchParams.delete("previewDerivative");
    }
    attachmentChunk(input);
  }
  const headers = new Headers({ origin: url.origin, host: url.host, "x-request-id": requestId,
    "x-correlation-id": requestId, "x-pdm-policy-principal": principalId });
  if (operationId) headers.set("idempotency-key", `ai:${principalId}:${operationId}`);
  if (input.headers !== undefined) for (const [key, value] of Object.entries(object(input.headers))) {
    if (![...op.headers, "content-type", "content-range", "range", "if-match"].includes(key.toLowerCase())) throw new AiAppError("invalid_request");
    headers.set(key, text(value, 2048));
  }
  if (op.kind === "attachment" && headers.has("range")) throw new AiAppError("invalid_request");
  let body: BodyInit | undefined;
  const forms = [input.body, input.form, input.content].filter(value => value !== undefined);
  if (forms.length > 1 || op.method === "GET" && forms.length) throw new AiAppError("invalid_request");
  if (input.form !== undefined || input.files !== undefined) {
    if (input.body !== undefined || input.content !== undefined) throw new AiAppError("invalid_request");
    const form = new FormData();
    for (const [key, value] of Object.entries(object(input.form ?? {}))) form.append(key, text(value, 100_000));
    if (input.files !== undefined) {
      if (!Array.isArray(input.files)) throw new AiAppError("invalid_request");
      for (const rawFile of input.files) {
        const file=object(rawFile),staged=file.uploadId===undefined?undefined:stagedFiles.get(text(file.uploadId));
        if(file.uploadId!==undefined && !staged)throw new AiAppError("invalid_request");
        const bytes=staged?.bytes??new Uint8Array(decodeContent(file.content));
        form.append(staged?.field??text(file.field,100),new Blob([new Uint8Array(bytes)],{type:staged?.mimeType??text(file.mimeType,255)}),staged?.filename??text(file.filename,255));
      }
    }
    if (op.name === "native.pdm.drawing_revision_works.by_work_id.files.post") {
      const allowed: readonly string[] = op.formFields;
      for (const key of form.keys()) if (!allowed.includes(key)) throw new AiAppError("invalid_request");
    }
    body = form;
  } else if (input.content !== undefined) {
    body = new Uint8Array(decodeContent(input.content));
    if (!headers.has("content-type")) headers.set("content-type", "application/octet-stream");
  } else if (input.body !== undefined) {
    body = JSON.stringify(object(input.body)); headers.set("content-type", "application/json");
  }
  return { request: new NextRequest(url, { method: op.method, headers, body }), params };
}
function decodeContent(value: unknown) {
  const encoded = text(value, Math.ceil(AI_CONTENT_LIMIT / 3) * 4);
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(encoded)) throw new AiAppError("invalid_request");
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length > AI_CONTENT_LIMIT) throw new AiAppError("limit_exceeded", 413);
  return bytes;
}
export type AttachmentChunk = { offset: number; length: number; expectedSha256?: string };
export function attachmentChunk(input: Record<string, unknown>): AttachmentChunk {
  const offset = input.byteOffset ?? 0, length = input.byteLength ?? 1024 * 1024;
  if (!Number.isSafeInteger(offset) || Number(offset) < 0 || !Number.isSafeInteger(length) || Number(length) < 1 || Number(length) > 1024 * 1024) {
    throw new AiAppError("invalid_request");
  }
  if (input.attachmentSha256 !== undefined && (typeof input.attachmentSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(input.attachmentSha256))) throw new AiAppError("invalid_request");
  return { offset: Number(offset), length: Number(length), expectedSha256: input.attachmentSha256 as string | undefined };
}
export async function boundedNativeResponse(response: Response, chunk?: AttachmentChunk, pagedJson = false) {
  if (!response.ok) {
    const data = await response.text().catch(() => "");
    if (/AUTH_RECENT_REQUIRED|reauthentication_required/u.test(data)) throw new AiAppError("reauthentication_required", 401);
    const status = response.status;
    throw new AiAppError(status === 401 ? "unauthenticated" : status === 403 ? "forbidden" : status === 404 ? "not_found"
      : status === 409 ? "operation_conflict" : status === 413 ? "limit_exceeded" : status === 400 || status === 422 ? "invalid_request" : "source_unavailable",
    [400, 401, 403, 404, 409, 413, 429].includes(status) ? status : status === 422 ? 400 : 503);
  }
  const mimeType = response.headers.get("content-type") ?? "application/octet-stream";
  const binaryChunk = chunk && !/application\/json/iu.test(mimeType) ? chunk : undefined;
  const reader = response.body?.getReader(), chunks: Uint8Array[] = [];
  const hash = binaryChunk ? createHash("sha256") : null;
  let length = 0;
  if (reader) try {
    for (;;) {
      const chunk = await reader.read(); if (chunk.done) break;
      const start = length;
      length += chunk.value.length;
      if (binaryChunk) {
        hash!.update(chunk.value);
        const from = Math.max(0, binaryChunk.offset - start), to = Math.min(chunk.value.length, binaryChunk.offset + binaryChunk.length - start);
        if (to > from) chunks.push(chunk.value.slice(from, to));
      } else {
        if (length > AI_CONTENT_LIMIT && !(pagedJson && /application\/json/iu.test(mimeType))) { await reader.cancel(); throw new AiAppError("limit_exceeded", 413); }
        chunks.push(chunk.value);
      }
    }
  } finally { reader.releaseLock(); }
  const bytes = Buffer.concat(chunks);
  if (/application\/json/iu.test(mimeType)) {
    try { return JSON.parse(bytes.toString("utf8")) as unknown; } catch { throw new AiAppError("source_unavailable", 503); }
  }
  const sha256 = hash?.digest("hex");
  const rawEtag = response.headers.get("etag");
  const etag = rawEtag && /^(?:W\/)?"[^"\u0000-\u0020\u007f]{1,240}"$/u.test(rawEtag) ? rawEtag : undefined;
  if (binaryChunk && (binaryChunk.offset > length || binaryChunk.expectedSha256 && binaryChunk.expectedSha256 !== sha256)) throw new AiAppError("cursor_stale", 409);
  return { mimeType, encoding: "base64", content: bytes.toString("base64"),
    filename: response.headers.get("content-disposition")?.match(/filename="([^"]+)"/u)?.[1], ...(etag ? { etag } : {}),
    ...(binaryChunk ? { byteOffset: binaryChunk.offset, byteLength: bytes.length, totalBytes: length, sha256,
      truncated: binaryChunk.offset + bytes.length < length,
      ...(binaryChunk.offset + bytes.length < length ? { nextOffset: binaryChunk.offset + bytes.length } : {}) } : {}) };
}
export async function dispatchNative(db: AsyncDatabaseClient, input: PrincipalRequestInput, verified: VerifiedPrincipalRequest,
  op: NativeOperation, raw: unknown, requestId: string, operationId?: string) {
  const stagedFiles=await resolveAiStagedFiles(db,verified.session.principalId,op.name,object(raw),operationId);
  const { request, params } = nativeRequestShape(op, raw, verified.session.principalId, requestId, operationId,stagedFiles);
  bindAiNativeRequest(request, { ...input, database: db });
  const loader = aiNativeLoaders[op.file as keyof typeof aiNativeLoaders];
  if (!loader) throw new AiAppError("not_onboarded", 503);
  return withAiNativeDatabase(db, async () => {
    const handlers = await loader() as unknown as Record<string, NativeHandler>;
    // Bind a single edit to this authenticated native transaction. Never expose
    // lease material to the tool, its arguments or the operation receipt.
    const partEdit = op.name === "native.pdm.part_change_works.by_work_id.patch" ||
      op.name === "native.pdm.part_change_works.by_work_id.cancel.post";
    let release: (() => Promise<unknown>) | undefined;
    if (partEdit) {
      const workId = text(params.workId);
      const path = "/api/pdm/edit-sessions/part/" + encodeURIComponent(workId);
      if (isProductionSliceEnforced() && !isProductionSliceAllowedApiMutation("POST", path))
        throw new AiAppError("forbidden",403);
      const token = randomUUID();
      const origin = new URL(request.url).origin;
      const acquire = new NextRequest(new URL(path, origin), {method:"POST",
        headers:{origin,"x-pdm-edit-token":token,"x-request-id":requestId}});
      bindAiNativeRequest(acquire,{...input,database:db});
      const route = await import("@/app/api/pdm/edit-sessions/[kind]/[workId]/route");
      const body = object(await boundedNativeResponse(await route.POST(acquire,
        {params:Promise.resolve({kind:"part",workId})})));
      const lease = object(body.data);
      if (lease.owned !== true || !Number.isSafeInteger(lease.generation) || Number(lease.generation)<1)
        throw new AiAppError("operation_conflict",409);
      const proof = {token,generation:Number(lease.generation)};
      for (const [key,value] of Object.entries(workbenchEditHeaders(proof))) request.headers.set(key,value);
      release = () => new WorkbenchEditLease(db).release({companyId:verified.profile.companyId,kind:"part",workId},verified,proof);
    }
    const result=await boundedNativeResponse(await handlers[op.method](request, { params: Promise.resolve(params) }),
      op.kind === "attachment" ? attachmentChunk(object(raw)) : undefined, op.kind === "query");
    if(release)await release();
    if(stagedFiles.size)await finishAiStagedFiles(db,verified.session.principalId,stagedFiles.keys());
    return result;
  });
}
