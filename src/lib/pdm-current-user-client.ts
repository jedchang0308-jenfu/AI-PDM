"use client";

import { reportPdmOutage } from "./pdm-service-status";
import { invalidatePdmPermissions, subscribePdmPermissionInvalidation, subscribePdmMutationInvalidation } from "./pdm-permission-client";

// One browser app session owns this response. Never persist identity to storage.
let current: Promise<Response> | null = null;
let identityGeneration = 0;
let pending: AbortController | null = null;
let marker: string | null = null;
let channel: BroadcastChannel | null = null;
let verifiedGeneration = -1;
// A projection-only or older /me reply cannot establish continuity of a login.
export function capturePdmLogin() {
  const login = marker;
  return () => login !== null && login === marker && verifiedGeneration === identityGeneration;
}
export function clearCurrentPdmUser() { identityGeneration++; pending?.abort(); pending = null; current = null; marker = null; }
/** Only compare opaque login markers. Never import permissions from a sibling tab. */
export function watchPdmLogin() {
  if (typeof window.BroadcastChannel !== "function") return;
  const bus = new window.BroadcastChannel("ai-pdm.login.v1");
  channel = bus;
  bus.onmessage = ({ data }) => {
    if (channel !== bus || (!current && !marker) || data === marker) return;
    if (data?.type === "signed-out" && typeof data.marker === "string" && /^[a-f0-9]{64}$/u.test(data.marker)) {
      if (!marker) invalidatePdmPermissions("peer-check");
      else if (marker === data.marker) {
        marker = null; // Do not echo a received revocation.
        invalidatePdmPermissions("unauthenticated");
      }
    } else if (data === "logout" || typeof data === "string" && /^[a-f0-9]{64}$/u.test(data)) {
      // Delayed login hints and legacy logout signals are not proof of a switch.
      invalidatePdmPermissions("peer-check");
    }
  };
  return () => { if (channel === bus) channel = null; bus.close(); };
}
subscribePdmPermissionInvalidation(reason => {
  if (marker && (reason === "logout" || reason === "unauthenticated"))
    channel?.postMessage({ type: "signed-out", marker });
  // A resource 403 refreshes capabilities, not the authenticated identity.
  if (reason !== "forbidden" && reason !== "verify" && reason !== "peer-check") clearCurrentPdmUser();
});

export async function fetchCurrentPdmUser(): Promise<Response> {
  if (!current) {
    pending = new AbortController();
    const request = fetch("/api/auth/me", { signal: pending.signal, cache: "no-store", credentials: "same-origin", headers: { "x-pdm-shell": "1" } });
    current = request;
    void request.then(response => {
      if (!response.ok && current === request) current = null;
    }, () => { if (current === request) current = null; });
  }
  const generation = identityGeneration;
  const response = await current;
  if (generation !== identityGeneration) throw new Error("PDM_IDENTITY_CHANGED");
  return response.clone();
}

export function refreshPdmIdentity() {
  identityGeneration++;
  pending?.abort();
  pending = null;
  current = null;
}

// Only a local, verified shell can renew browser storage. A restored page,
// focus, polling or a synthetic DOM event does not count as user activity.
let renewedMarker: string | null = null;
function renewOnLocalInteraction(loginMarker: string, signal: AbortSignal) {
  if (typeof window === "undefined" || renewedMarker === loginMarker) return;
  const visit = (event: Event) => {
    if (!event.isTrusted || document.hidden || signal.aborted || marker !== loginMarker || renewedMarker === loginMarker) return;
    window.removeEventListener("pointerdown", visit);
    window.removeEventListener("keydown", visit);
    renewedMarker = loginMarker;
    void fetch("/api/auth/me", { signal, cache: "no-store", credentials: "same-origin", redirect: "error",
      headers: { "x-pdm-local-visit": loginMarker } }).catch(() => { /* No automatic replay. */ });
  };
  window.addEventListener("pointerdown", visit, { signal });
  window.addEventListener("keydown", visit, { signal });
}

/** A capability endpoint alone cannot confirm that the login has ended. */
export async function refreshPdmCapabilities(input: RequestInfo | URL, init?: RequestInit) {
  const generation = identityGeneration;
  const response = await fetch(input, init);
  if (response.status !== 401 || init?.signal?.aborted || generation !== identityGeneration) return response;
  refreshPdmIdentity();
  return fetchPdmShellPermissions(input, init);
}

export async function fetchPdmShellPermissions(input: RequestInfo | URL, init?: RequestInit) {
  const generation = identityGeneration;
  const cancel = () => { if (generation === identityGeneration) refreshPdmIdentity(); };
  init?.signal?.addEventListener("abort", cancel, { once: true });
  let body;
  try {
    const response = await fetchCurrentPdmUser();
    if (!response.ok) {
      if (response.status === 503) await reportPdmOutage(response, init?.signal);
      if (response.status === 401) {
        const code = (await response.clone().json().catch(() => null))?.code;
        if (init?.signal?.aborted || generation !== identityGeneration) throw new Error("PDM_IDENTITY_CHANGED");
        if (code !== "auth_session_invalid") return new Response(null, { status: 503 });
        invalidatePdmPermissions("unauthenticated");
      }
      return response;
    }
    body = await response.json().catch(() => null);
    // An HTTP 200 proxy page must not pin a bad identity across retries.
    if (!body || (!body.shell && !body.user) || (body.shell && !/^[a-f0-9]{64}$/u.test(body.shell.loginMarker))) {
      cancel();
      return new Response(null, { status: 503 });
    }
  } finally {
    init?.signal?.removeEventListener("abort", cancel);
  }
  if (init?.signal?.aborted || generation !== identityGeneration) throw new Error("PDM_IDENTITY_CHANGED");
  // Older servers and non-snapshot sessions use the existing endpoint.
  if (!body.shell) return fetch(input, init);
  if (marker !== body.shell.loginMarker) {
    if (marker) {
      invalidatePdmPermissions("account-changed");
      throw new Error("PDM_IDENTITY_CHANGED");
    }
    marker = body.shell.loginMarker;
    channel?.postMessage(marker);
  }
  if (body.session?.persistence === "local-unbounded" && marker && marker === body.shell.loginMarker && pending) {
    renewOnLocalInteraction(marker, pending.signal);
  }
  verifiedGeneration = generation;
  return Response.json(body.shell.permissions ?? null);
}


let countGeneration = 0;
let pendingCount: { response: Promise<Response>; expiresAt: number } | null = null;
export function clearPendingPdmApprovalCount() { countGeneration++; pendingCount = null; }
/** Refresh persisted shell UI only after an approval-changing command succeeds. */
export function notifyPdmApprovalInboxChanged() {
  clearPendingPdmApprovalCount();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("approval-inbox-changed"));
}
subscribePdmPermissionInvalidation(clearPendingPdmApprovalCount);
subscribePdmMutationInvalidation(clearPendingPdmApprovalCount);

export async function fetchPendingPdmApprovalCount(): Promise<Response> {
  if (!pendingCount || pendingCount.expiresAt <= Date.now()) {
    const request = fetch("/api/approvals/inbox?view=count&status=pending&limit=1", { cache: "no-store" });
    pendingCount = { response: request, expiresAt: Date.now() + 30_000 };
    void request.then(response => {
      if (!response.ok && pendingCount?.response === request) pendingCount = null;
    }, () => { if (pendingCount?.response === request) pendingCount = null; });
  }
  const generation = countGeneration;
  const response = await pendingCount.response;
  if (generation !== countGeneration) throw new Error("PDM_COUNT_CHANGED");
  return response.clone();
}
