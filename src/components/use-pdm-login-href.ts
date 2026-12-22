"use client";
import { isPdmReturnPath } from "@/lib/pdm-login-return";
import { useSyncExternalStore } from "react";

export function pdmLoginHref(pathname: string, search = "", hash = "") {
  const returnTo = pathname + search + hash;
  if (!isPdmReturnPath(returnTo)) return "/login";
  return `/login?returnTo=${encodeURIComponent(returnTo)}`;
}

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener("hashchange", listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener("hashchange", listener);
  };
}

export function usePdmLoginHref(pathname: string) {
  const fallback = pdmLoginHref(pathname);
  // Same-page filters can change via replaceState without changing the pathname.
  return useSyncExternalStore(subscribe, () => window.location.pathname === pathname
    ? pdmLoginHref(pathname, window.location.search, window.location.hash) : fallback, () => fallback);
}
