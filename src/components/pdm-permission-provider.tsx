"use client";

import { createContext, Fragment, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { registerPdmRecovery } from "@/lib/pdm-service-status";
import { watchPdmReturn } from "@/lib/pdm-page-lifecycle";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { usePdmLoginHref } from "./use-pdm-login-href";
import { capturePdmLogin, refreshPdmCapabilities, refreshPdmIdentity, clearCurrentPdmUser, clearPendingPdmApprovalCount, fetchPdmShellPermissions, watchPdmLogin } from "@/lib/pdm-current-user-client";
import { isPdmPermissionProjection, createPdmPermissionStore, invalidatePdmPermissions, subscribePdmPermissionInvalidation, subscribePdmMutationInvalidation, type PdmPermissionInvalidationReason } from "@/lib/pdm-permission-client";
import { createPdmWorkbenchCache } from "@/lib/pdm-workbench-cache";
import { createPdmPreviewImageCache, createPdmPreviewImageDenials } from "@/lib/pdm-preview-image-cache";
import { PdmPreviewImageCacheContext } from "./pdm-preview-image-cache-context";
import { createPdmProtectedPdfCache } from "@/lib/pdm-protected-pdf-cache";
import { pdmPermissionFetch } from "@/lib/pdm-permission-client";
import type { NumberingPagePermissionCode, NumberingActionPermissionCode } from "@/lib/numbering-permission-codes";

const Context = createContext<ReturnType<typeof usePermissionValue> | null>(null);
const anonymous = { kind: "unauthenticated" } as const;
const initial = { kind: "loading" } as const;

function usePermissionValue(store: ReturnType<typeof createPdmPermissionStore>, publicPage: boolean, workbenchCache: ReturnType<typeof createPdmWorkbenchCache>, previewImageCache: ReturnType<typeof createPdmPreviewImageCache>, deniedHrefs: ReturnType<typeof createPdmPreviewImageDenials>) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, () => initial);
  const state = publicPage ? anonymous : snapshot;
  return useMemo(() => ({
    state,
    workbenchCache,
    allowsPage: (code: NumberingPagePermissionCode) => state.kind === "ready" && state.projection.pages[code] === true,
    allowsAction: (code: NumberingActionPermissionCode) => state.kind === "ready" && state.projection.actions[code] === true,
    invalidate: (reason: PdmPermissionInvalidationReason) => invalidatePdmPermissions(reason),
    retry: () => { refreshPdmIdentity(); workbenchCache.clear(); deniedHrefs.clear(); previewImageCache.clear(); void store.retry(); },
    cancel: () => store.cancel()
  }), [state, store, workbenchCache, previewImageCache, deniedHrefs]);
}

export function PdmPermissionProvider({ children, localReadWait = false, combineSession = false }: {
  children: ReactNode; localReadWait?: boolean; combineSession?: boolean
}) {
  const pathname = usePathname() ?? "/";
  const loginHref = usePdmLoginHref(pathname);
  const publicPage = pathname === "/login" || /^\/(?:invite|account-recovery|account-invitation|public)(?:\/|$)/u.test(pathname);
  const [accountGeneration, setAccountGeneration] = useState(0);
  const store = useMemo(() => createPdmPermissionStore(combineSession ? refreshPdmCapabilities : undefined, localReadWait ? 180000 : 10000,
    localReadWait ? 10000 : undefined, combineSession ? fetchPdmShellPermissions : undefined), [localReadWait, combineSession]);
  useEffect(() => { if (combineSession) return watchPdmLogin(); }, [combineSession]);
  const workbenchCache = useMemo(() => createPdmWorkbenchCache(), []);
  const previewImageCache = useMemo(() => createPdmPreviewImageCache(), []);
  const pdfCache = useMemo(() => createPdmProtectedPdfCache(pdmPermissionFetch), []);
  const deniedHrefs = useMemo(() => createPdmPreviewImageDenials(), []);
  const active = useRef<ReturnType<typeof createPdmPermissionStore> | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<(() => void) | null>(null);
  useEffect(() => {
    active.current = store;
    if (publicPage) { clearCurrentPdmUser(); clearPendingPdmApprovalCount(); workbenchCache.clear(); deniedHrefs.clear(); previewImageCache.clear(); pdfCache.clear(); store.invalidate("logout"); }
    else if (store.getSnapshot().kind === "unauthenticated") store.invalidate("account-changed");
    else void store.ensure();
    const stopRecovery = combineSession && !publicPage ? registerPdmRecovery(async (signal, readOnly) => {
      if (store.getSnapshot().kind === "unauthenticated") return false;
      if (readOnly && store.getSnapshot().kind === "ready") return true;
      refreshPdmIdentity();
      await store.retry();
      const account = store.getSnapshot();
      if (signal.aborted || account.kind !== "ready") return false;
      if (readOnly) return true;
      const result = await fetch("/api/numbering/permissions", {
        signal, cache: "no-store", redirect: "error", credentials: "same-origin"
      });
      if (result.status !== 200 || result.headers.get("content-type")?.split(";")[0] !== "application/json") return false;
      const projection = await result.json();
      return store.getSnapshot() === account && isPdmPermissionProjection(projection) &&
        Object.entries(account.projection.pages).every(([key, allowed]) =>
          projection.pages[key as NumberingPagePermissionCode] === allowed) &&
        Object.entries(account.projection.actions).every(([key, allowed]) =>
          projection.actions[key as NumberingActionPermissionCode] === allowed);
    }) : undefined;
    const cancelFocus = () => { restoreFocus.current = null; };
    if (combineSession && !publicPage) {
      document.addEventListener("focusin", cancelFocus, true);
      document.addEventListener("pointerdown", cancelFocus, true);
      document.addEventListener("keydown", cancelFocus, true);
    }
    const stopResume = combineSession && !publicPage ? watchPdmReturn(
      () => {
        const field = document.activeElement;
        const before = store.getSnapshot();
        if (before.kind === "ready" && shell.current?.contains(field) &&
          (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) {
          const href = location.href;
          const sameLogin = capturePdmLogin();
          const selection = field instanceof HTMLSelectElement || field.selectionStart === null ? null :
            [field.selectionStart, field.selectionEnd, field.selectionDirection] as const;
          restoreFocus.current = () => {
            const after = store.getSnapshot();
            if (after.kind !== "ready" || document.hidden || location.href !== href || !sameLogin() ||
              document.activeElement !== document.body || !field.isConnected || !shell.current?.contains(field) ||
              field.matches(":disabled") || field.closest("[hidden],[inert]")) return;
            for (const group of ["pages","actions"] as const) {
              const grants: Record<string,boolean> = after.projection[group];
              if (Object.entries(before.projection[group]).some(([key,allowed]) => allowed && !grants[key])) return;
            }
            field.focus({preventScroll:true});
            if (selection && !(field instanceof HTMLSelectElement) && field.selectionStart !== null)
              field.setSelectionRange(selection[0], selection[1], selection[2] ?? undefined);
          };
        }
        store.suspend();
        refreshPdmIdentity();
      },
      () => {
        if (store.getSnapshot().kind === "unauthenticated") return;
        // Keep the draft mounted. The shell compares login markers before
        // publishing permissions and remounts only for an account change.
        workbenchCache.clear();
        deniedHrefs.clear();
        previewImageCache.clear();
        pdfCache.clear();
        clearPendingPdmApprovalCount();
        void store.retry();
      },
    ) : undefined;
    const unsubscribe = subscribePdmPermissionInvalidation(reason => {
      if (reason !== "verify" && reason !== "peer-check") cancelFocus();
      if (reason === "verify" && (store.getSnapshot().kind === "loading" || publicPage)) return;
      if (reason === "peer-check" && publicPage) return;
      if (reason === "verify" || reason === "peer-check") refreshPdmIdentity();
      workbenchCache.clear();
      if (reason !== "forbidden") deniedHrefs.clear();
      previewImageCache.clear();
      pdfCache.clear();
      if (reason === "account-changed") setAccountGeneration(value => value + 1);
      store.invalidate(reason);
    });
    // PDF reuse always reauthorizes its binding/hash. Unrelated writes such as
    // OCR-result submission must not force a second download of the same bytes.
    const unsubscribeMutation = subscribePdmMutationInvalidation(() => { workbenchCache.clear(false); deniedHrefs.clear(); previewImageCache.clear(); });
    return () => {
      if (active.current === store) active.current = null;
      stopRecovery?.();
      stopResume?.();
      cancelFocus();
      document.removeEventListener("focusin", cancelFocus, true);
      document.removeEventListener("pointerdown", cancelFocus, true);
      document.removeEventListener("keydown", cancelFocus, true);
      unsubscribe();
      unsubscribeMutation();
      // React StrictMode remounts effects synchronously. Preserve its one in-flight request.
      queueMicrotask(() => { if (active.current !== store) { workbenchCache.clear(); deniedHrefs.clear(); previewImageCache.clear(); pdfCache.clear(); store.dispose(); } });
    };
  }, [combineSession, publicPage, store, workbenchCache, previewImageCache, pdfCache, deniedHrefs]);
  const value = usePermissionValue(store, publicPage, workbenchCache, previewImageCache, deniedHrefs);
  useLayoutEffect(() => {
    if (value.state.kind === "loading") return;
    const restore = restoreFocus.current;
    restoreFocus.current = null;
    if (!publicPage && value.state.kind === "ready") restore?.();
  }, [value.state, publicPage, pathname]);
  const previewValue = useMemo(() => ({ cache: previewImageCache, pdfCache, deniedHrefs, enabled: value.state.kind === "ready" }), [previewImageCache, pdfCache, deniedHrefs, value.state.kind]);
  return <Context.Provider value={value}>
    <PdmPreviewImageCacheContext.Provider value={previewValue}>
    {!publicPage && value.state.kind === "loading" && value.state.slow ? <div role="status" className="canonical-note">
      載入較久，仍在處理。<button type="button" className="secondary-button" onClick={value.cancel}>取消載入</button>
    </div> : null}
    {!publicPage && value.state.kind === "unauthenticated" ? <div role="alert" className="inline-error">登入已失效，請重新登入。<Link href={loginHref}>返回登入</Link></div> : null}
    {!publicPage && value.state.kind === "unavailable" ? <div role="alert" className="inline-error">
      {value.state.code === "permission_cancelled" ? "已取消載入。" : localReadWait && value.state.code === "permission_timeout"
        ? "載入逾時，請重新載入。" : "目前無法確認操作權限，請稍後重試。"}
      <button type="button" onClick={value.retry}>{localReadWait ? "重新載入" : "重試權限"}</button>
    </div> : null}
    {/* Start protected reads only after the account and its projection agree.
        A resource denial or a temporary outage must not unmount an open draft. */}
    {publicPage || !combineSession || store.hasVerifiedSession()
      ? <Fragment key={accountGeneration}>
          {!publicPage && combineSession && value.state.kind !== "ready" && <div role="status">正在確認登入狀態，請保留此頁面。未儲存內容僅保留在此頁，請勿關閉。</div>}
          <div ref={shell} hidden={!publicPage && combineSession && value.state.kind !== "ready"} style={publicPage || !combineSession || value.state.kind === "ready" ? {display:"contents"} : undefined}>{children}</div>
        </Fragment>
      : value.state.kind === "loading" && !value.state.slow ? <div role="status">正在確認登入與權限…</div> : null}
    </PdmPreviewImageCacheContext.Provider>
  </Context.Provider>;
}

export function usePdmPermissions() {
  const context = useContext(Context);
  if (!context) throw new Error("usePdmPermissions requires PdmPermissionProvider");
  return context;
}
