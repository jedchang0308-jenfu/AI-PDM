import { createHash } from "node:crypto";

export const AI_APP_VERSION = "jenfu.ai-app.v1";
export const AI_APP_KEY = "ai_pdm";
export const AI_BODY_LIMIT = 12 * 1024 * 1024;
export const AI_CONTENT_LIMIT = 8 * 1024 * 1024;
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
export class AiAppError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AiAppError("invalid_request");
  return value as Record<string, unknown>;
}
export function text(value: unknown, max = 255): string {
  if (typeof value !== "string" || !value || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new AiAppError("invalid_request");
  }
  return value;
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return "{" + Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",") + "}";
  return JSON.stringify(value);
}
export function digest(value: unknown) { return createHash("sha256").update(canonical(value)).digest("hex"); }
export async function boundedBody(request: Request) {
  if (!/^application\/json(?:;|$)/iu.test(request.headers.get("content-type") ?? "")) throw new AiAppError("invalid_request");
  const reader = request.body?.getReader();
  if (!reader) throw new AiAppError("invalid_request");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.length;
      if (length > AI_BODY_LIMIT) { await reader.cancel(); throw new AiAppError("limit_exceeded", 413); }
      chunks.push(chunk.value);
    }
  } finally { reader.releaseLock(); }
  try {
    const rawBody = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
    return { value: object(JSON.parse(rawBody)), rawBody };
  }
  catch (error) { if (error instanceof AiAppError) throw error; throw new AiAppError("invalid_request"); }
}
export function envelope(request: Request, body?: Record<string, unknown>) {
  const requestId = request.headers.get("x-request-id");
  if (!requestId || !uuid.test(requestId) || body && body.requestId !== requestId) throw new AiAppError("invalid_request");
  if (body && body.contractVersion !== AI_APP_VERSION) throw new AiAppError("contract_mismatch", 409);
  return requestId;
}
export function aiJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "cache-control": "no-store" } });
}
export function aiFailure(error: unknown, request: Request, operationId?: string) {
  const failure = error instanceof AiAppError ? error : new AiAppError("source_unavailable", 503);
  return aiJson({ contractVersion: AI_APP_VERSION, error: {
    code: failure.code, message: failure.code, requestId: request.headers.get("x-request-id") ?? "",
    retryable: failure.status === 503, ...(operationId ? { operationId } : {})
  } }, failure.status);
}
