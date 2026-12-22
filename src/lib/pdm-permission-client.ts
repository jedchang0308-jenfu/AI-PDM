import { reportPdmOutage, writesPaused } from "./pdm-service-status";
import {
  NUMBERING_ACTION_PERMISSION_CODES, NUMBERING_PAGE_PERMISSION_CODES,
  type PdmPermissionProjectionV1
} from "./numbering-permission-codes";

let generation = 0;
export type PdmPermissionInvalidationReason = "peer-check" | "verify" | "logout" | "account-changed" | "unauthenticated" | "forbidden" | "permissions-changed";
const listeners = new Set<(reason: PdmPermissionInvalidationReason) => void>();
const mutationListeners = new Set<() => void>();
export function subscribePdmMutationInvalidation(listener: () => void) {
  mutationListeners.add(listener);
  return () => { mutationListeners.delete(listener); };
}
export function invalidatePdmPermissions(reason: PdmPermissionInvalidationReason) {
  if (["logout", "account-changed", "unauthenticated"].includes(reason)) generation++;
  listeners.forEach(listener => listener(reason));
}
export function subscribePdmPermissionInvalidation(listener: (reason: PdmPermissionInvalidationReason) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Notify the shell without replaying the original request or consuming its body. */
export async function pdmPermissionFetch(input: RequestInfo | URL, init?: RequestInit,
  options: { businessMutation?: boolean } = {}) {
  const started = generation;
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const url = typeof input === "string" ? input : "";
  // Exact same-origin preview endpoint only. Real commands still invalidate twice.
  const inspection = method === "POST" && /^\/api\/pdm\/drawing-revision-works\/[\w-]+\/submit\?batch=check-many$/.test(url);
  const writes = method !== "GET" && method !== "HEAD" && !inspection && url !== "/api/numbering/receipt";
  // Skipping cache invalidation for a lease or upload chunk does not make it a read.
  const mutating = options.businessMutation !== false && writes;
  if (writes && writesPaused() && !url.startsWith("/api/auth/"))
    return Response.json({ code: "SERVICE_MAINTENANCE", notSent: true }, { status: 503 });
  // Invalidate before a write, including failures with an unknown server outcome.
  if (mutating) mutationListeners.forEach(listener => listener());
  try {
    const response = await fetch(input, init);
    if (generation !== started) throw new Error("PDM_IDENTITY_CHANGED");
    const outage = response.status === 503 ? await reportPdmOutage(response, init?.signal) : undefined;
    if (generation !== started) throw new Error("PDM_IDENTITY_CHANGED");
    if (response.status === 401 || outage === "identity") invalidatePdmPermissions("verify");
    else if (response.status === 403) invalidatePdmPermissions("forbidden");
    return response;
  } catch (error) {
    if (started !== generation) throw new Error("PDM_IDENTITY_CHANGED");
    throw error;
  } finally {
    // Do not evict the next account’s reads for a previous account’s write.
    if (mutating && started === generation) mutationListeners.forEach(listener => listener());
  }
}

export type PdmPermissionState =
  | { kind: "loading"; slow?: boolean }
  | { kind: "ready"; projection: PdmPermissionProjectionV1 }
  | { kind: "unauthenticated" }
  | { kind: "unavailable"; code: string; retryable: boolean };

export function isPdmPermissionProjection(value: unknown): value is PdmPermissionProjectionV1 {
  if (!value || typeof value !== "object") return false;
  const body = value as Partial<PdmPermissionProjectionV1>;
  return body.contractVersion === "ai-pdm.frontend-permission-projection.v1"
    && body.applicationId === "ai-pdm" && typeof body.generatedAt === "string"
    && Number.isFinite(Date.parse(body.generatedAt))
    && Boolean(body.pages && NUMBERING_PAGE_PERMISSION_CODES.every(code => typeof body.pages?.[code] === "boolean"))
    && Boolean(body.actions && NUMBERING_ACTION_PERMISSION_CODES.every(code => typeof body.actions?.[code] === "boolean"));
}

/** Instance-owned memory. No browser storage and no cache shared between users/Apps. */
export function createPdmPermissionStore(fetcher: typeof fetch = (...args) => fetch(...args), timeoutMs = 10000, slowAfterMs?: number,
  shellFetcher: typeof fetch = fetcher) {
  let state: PdmPermissionState = { kind: "loading" };
  let verified = false;
  let generation = 0;
  let controller: AbortController | null = null;
  let flight: Promise<void> | null = null;
  let flightReason: PdmPermissionInvalidationReason | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let requestTimer: ReturnType<typeof setTimeout> | null = null;
  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  let deadlineAt: number | null = null;
  const retryDelays = [1000, 3000];
  const subscribers = new Set<() => void>();
  function publish(next: PdmPermissionState) {
    if (next.kind === "ready") verified = true;
    if (next.kind === "unauthenticated") verified = false;
    state = next;
    subscribers.forEach(listener => listener());
  }
  function clear() {
    generation++; controller?.abort(); controller = null; flight = null; flightReason = undefined;
    if (retryTimer !== null) clearTimeout(retryTimer);
    if (requestTimer !== null) clearTimeout(requestTimer);
    if (slowTimer !== null) clearTimeout(slowTimer);
    retryTimer = null;
    requestTimer = slowTimer = null;
    deadlineAt = null;
  }
  function load(reason?: PdmPermissionInvalidationReason, attempt = 0): Promise<void> {
    if (flight) return flight;
    if (retryTimer !== null) return Promise.resolve();
    flightReason = reason;
    const version = generation;
    const request = new AbortController();
    controller = request;
    if (slowAfterMs !== undefined && deadlineAt === null) deadlineAt = Date.now() + timeoutMs;
    const remainingMs = deadlineAt === null ? timeoutMs : Math.max(0, deadlineAt - Date.now());
    function fail(code: string, retryable: boolean) {
      // Only this read is retried. Never reuse a stale grant or replay a command.
      if (retryable && attempt < retryDelays.length && !(slowAfterMs !== undefined && code === "permission_timeout")) {
        const retryGeneration = generation;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (retryGeneration === generation) void load(reason, attempt + 1);
        }, Math.min(retryDelays[attempt], deadlineAt === null ? Infinity : Math.max(0, deadlineAt - Date.now())));
      }
      publish({ kind: "unavailable", code, retryable });
    }
    if (remainingMs <= 0) {
      clear(); fail("permission_timeout", true); return Promise.resolve();
    }
    publish({ kind: "loading" });
    const slow = slowAfterMs === undefined ? null : setTimeout(() => {
      if (version === generation && state.kind === "loading") publish({ kind: "loading", slow: true });
    }, Math.max(0, slowAfterMs - (timeoutMs - remainingMs)));
    slowTimer = slow;
    const timeout = setTimeout(() => {
      if (version !== generation) return;
      clear();
      fail("permission_timeout", true);
    }, remainingMs);
    requestTimer = timeout;
    flight = (async () => {
      try {
        const read = reason === "forbidden" ? fetcher : shellFetcher;
        const response = await read("/api/numbering/permissions", {
          credentials: "same-origin", cache: "no-store", signal: request.signal
        });
        if (version !== generation) return;
        if (response.status === 401) { publish({ kind: "unauthenticated" }); return; }
        if (!response.ok) {
          fail("permission_dependency_unavailable", response.status === 408 || response.status === 429 || response.status >= 500);
          return;
        }
        let body: unknown;
        try { body = await response.json(); }
        catch {
          if (version === generation) fail("permission_contract_mismatch", false);
          return;
        }
        if (version !== generation) return;
        publish(isPdmPermissionProjection(body)
          ? { kind: "ready", projection: body }
          : { kind: "unavailable", code: "permission_contract_mismatch", retryable: false });
      } catch {
        if (version === generation) fail("permission_dependency_unavailable", true);
      } finally {
        clearTimeout(timeout);
        if (slow !== null) clearTimeout(slow);
        if (requestTimer === timeout) requestTimer = null;
        if (slowTimer === slow) slowTimer = null;
        if (version === generation) { flight = null; controller = null; if (retryTimer === null) flightReason = undefined; }
      }
    })();
    return flight;
  }
  return {
    getSnapshot: () => state,
    hasVerifiedSession: () => verified,
    subscribe(listener: () => void) { subscribers.add(listener); return () => { subscribers.delete(listener); }; },
    ensure() { return state.kind === "loading" ? load() : Promise.resolve(); },
    suspend() { clear(); },
    retry() { clear(); return load(); },
    cancel() { clear(); publish({ kind: "unavailable", code: "permission_cancelled", retryable: true }); },
    invalidate(reason: PdmPermissionInvalidationReason) {
      if (state.kind === "unauthenticated" && reason !== "account-changed") return;
      if (reason === "account-changed") verified = false;
      if (reason === "logout" || reason === "unauthenticated") { clear(); publish({ kind: "unauthenticated" }); return; }
      // Replace any request started before denial; only coalesce the denial refresh itself.
      if (reason === "forbidden" && (flight || retryTimer !== null) && (flightReason === "forbidden" || flightReason === "verify" || flightReason === "peer-check")) return;
      if (reason === "verify" && flight && flightReason === "verify") return;
      clear(); void load(reason);
    },
    dispose() { clear(); publish({ kind: "unauthenticated" }); }
  };
}
