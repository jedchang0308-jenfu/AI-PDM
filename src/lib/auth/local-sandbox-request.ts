import type { LocalSandboxConfig } from "../../../contracts/local-principal-sandbox/v1/protocol.mjs";

/**
 * Next dev rewrites the internal Request URL host to localhost even when the
 * listener and browser use the pinned 127.0.0.1 origin. Canonicalize only that
 * loopback representation, on the same port, while requiring the original
 * Host to remain exactly pinned. External and forwarded hosts stay untouched
 * for the shared request guard to reject.
 */
export function canonicalLocalSandboxRequest(request: Request, config: LocalSandboxConfig): Request {
  const requested = new URL(request.url);
  const configured = new URL(config.origin);
  if (requested.origin === configured.origin) return request;
  const loopback = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
  if (requested.protocol !== "http:" || configured.protocol !== "http:"
    || requested.port !== configured.port
    || !loopback.has(requested.hostname) || !loopback.has(configured.hostname)
    || request.headers.get("host") !== configured.host) return request;
  const url = new URL(`${requested.pathname}${requested.search}`, configured.origin);
  // Domain routes may parse their body before admitting the Principal. That
  // admission needs only URL/method/headers; an already consumed body cannot
  // be cloned or replayed. An unread body remains independently readable.
  if (request.bodyUsed || request.body?.locked) {
    return new Request(url, { method: request.method, headers: request.headers, signal: request.signal });
  }
  return new Request(url, request.clone());
}
