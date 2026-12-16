"use client";

import { usePdmPermissions } from "@/components/pdm-permission-provider";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useSyncExternalStore } from "react";
import { safeCreateReturnTo, type CreateGoal } from "@/lib/canonical-numbering-create-contract";

type CreateSurface = "drawing" | "part" | "search";

function subscribeLocation(callback: () => void) {
  window.addEventListener("popstate", callback); window.addEventListener("hashchange", callback);
  return () => { window.removeEventListener("popstate", callback); window.removeEventListener("hashchange", callback); };
}
const currentLocation = () => `${window.location.pathname}${window.location.search}${window.location.hash}`;
const serverLocation = () => "";

function buildHref(surface: CreateSurface, goal: CreateGoal, rootCode?: string, returnTo?: string) {
  const params = new URLSearchParams({ from: surface, goal });
  if (rootCode?.trim()) params.set("root", rootCode.trim());
  if (safeCreateReturnTo(returnTo)) params.set("returnTo", returnTo!);
  return `/numbering/create?${params.toString()}`;
}

export function CanonicalNumberingCreateAction({
  surface,
  rootCode,
  returnTo,
  onBeforeNavigate,
  onNavigate,
  openInNewTab = false,
  className = "primary-button",
  goal = "guided",
}: {
  surface: CreateSurface;
  rootCode?: string | null;
  returnTo?: string;
  onBeforeNavigate?: () => boolean;
  onNavigate?: (href: string) => void;
  openInNewTab?: boolean;
  className?: string;
  goal?: CreateGoal;
}) {
  const { state, allowsAction, retry } = usePdmPermissions();
  const location = useSyncExternalStore(subscribeLocation, currentLocation, serverLocation);
  const label = goal === "guided" ? "建新料件及編號" : goal === "drawing" ? "同根號下新增圖號" : goal === "part" ? "同根號下新增料號" : "同根號下新增圖號及料號";
  if (state.kind === "loading") return <span className={className} aria-busy="true" aria-label="正在確認建立編號權限" data-canonical-numbering-create-loading="true"><Plus size={16} aria-hidden="true" />{label}</span>;
  if (state.kind === "unavailable") return <button type="button" className={className} onClick={retry}>重試權限</button>;
  if (state.kind === "unauthenticated") return null;
  if (!allowsAction("numbering.create")) return <span className="canonical-numbering-create-denied" role="status" data-canonical-numbering-create-denied="true">目前角色沒有建立編號權限</span>;
  const fallback = surface === "drawing" ? "/numbering/drawings" : surface === "part" ? "/parts" : "/numbering/search";
  const href = buildHref(surface, goal, rootCode ?? undefined, (returnTo ?? location) || fallback);
  return <Link
    className={className}
    href={href}
    target={openInNewTab ? "_blank" : undefined}
    rel={openInNewTab ? "noopener" : undefined}
    onClick={(event) => {
      if (onBeforeNavigate && !onBeforeNavigate()) event.preventDefault();
      if (onNavigate && !event.defaultPrevented && !openInNewTab && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        onNavigate(href);
      }
    }}
    data-canonical-numbering-create="true"
  >
    <Plus size={16} aria-hidden="true" />
    {label}{openInNewTab ? "（另開分頁）" : ""}
  </Link>;
}
