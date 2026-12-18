"use client";

import { isLinkedPortal, watchSignedOut } from '../lib/platformLogout'
import { agentManagementUrl, requestPlatformLogout } from '../lib/platformLogout'
import { fetchCurrentPdmUser, fetchPendingPdmApprovalCount } from "@/lib/pdm-current-user-client";

import Link from "next/link";
import { usePdmPermissions } from "@/components/pdm-permission-provider";
import { LoadingIndicator } from "@/components/loading-indicator";
import { pdmPermissionFetch as fetch, invalidatePdmPermissions } from "@/lib/pdm-permission-client";
import { usePathname, useRouter } from "next/navigation";
import { usePdmLoginHref } from "./use-pdm-login-href";
import { useEffect, useState } from "react";
import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  CircleCheckBig,
  Factory,
  FileText,
  FlaskConical,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  MonitorCog,
  PackageSearch,
  Search,
  Settings,
  UserCog,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { NUMBERING_NAV_PERMISSION_BY_PATH, permitsNumberingNavigation, type NumberingPermissionResponse } from "@/lib/numbering-permission-codes";
import { principalHeaderDisplayName } from "@/lib/principal-employee-display-name";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  navGlyph?: "圖" | "料";
  badge?: "approvalPending";
};

type NavSection = {
  label: string;
  items: NavItem[];
};

type ProductionSliceClientStatus = {
  configured: boolean;
  active: boolean;
  openPagePaths: string[];
  unopenedMessage: string;
};

type SidebarUser = {
  display_name: string;
  employee_name?: string | null;
  email?: string | null;
  default_company?: {
    companyCode?: string;
    companyKind?: string;
    displayName?: string;
  } | null;
};

type SidebarLogoutState = "idle" | "processing" | "failed";

const navSections: NavSection[] = [
  {
    label: "圖料管理",
    items: [
      { href: "/numbering/search", label: "編號搜尋", icon: Search },
      { href: "/parts", label: "料號工作台", icon: PackageSearch, navGlyph: "料" },
      { href: "/numbering/drawings", label: "圖號工作台", icon: FileText, navGlyph: "圖" },
      { href: "/numbering/assembly-boms", label: "BOM 工作台", icon: FileText },
    ]
  },
  {
    label: "變更 / 審核",
    items: [
      { href: "/approvals", label: "審核工作台", icon: CircleCheckBig, badge: "approvalPending" }
    ]
  },
  {
    label: "發行 / 交接",
    items: [
      { href: "/technical-transfer", label: "技術移轉", icon: Factory }
    ]
  },
  {
    label: "管理",
    items: [
      { href: "/policy", label: "管理辦法", icon: FileText },
      { href: "/account/security", label: "我的帳號安全", icon: KeyRound },
      { href: "/settings/accounts", label: "帳號與權限", icon: UserCog },
      { href: "/settings/windows-service", label: "Windows 解析服務", icon: MonitorCog },
      { href: "/settings", label: "系統設定", icon: Settings },
      { href: "/login", label: "登入", icon: LogIn }
    ]
  }
];

function canTrackSubmittedReviews(permissions: NumberingPermissionResponse | null) {
  return permissions?.pages["numbering.drawings.view"] === true ||
    permissions?.pages["numbering.search"] === true || permissions?.actions["transfer.package.view"] === true;
}

function isVisibleItem(
  item: NavItem,
  permissions: NumberingPermissionResponse | null,
  productionSlice: ProductionSliceClientStatus | null
) {
  if (productionSlice?.configured) return true;
  if (item.href === "/approvals" && canTrackSubmittedReviews(permissions)) return true;
  const requiredPermission = NUMBERING_NAV_PERMISSION_BY_PATH[item.href];
  return !requiredPermission || permitsNumberingNavigation(permissions, requiredPermission);
}

function isOpenInProductionSlice(item: NavItem, productionSlice: ProductionSliceClientStatus | null) {
  if (!productionSlice?.configured) return true;
  return productionSlice.openPagePaths.includes(item.href);
}

export function SidebarNav() {
  const pathname = usePathname() || "/";
  const loginHref = usePdmLoginHref(pathname);
  const router = useRouter();
  const publicAuthPage = pathname === "/login" || pathname.startsWith("/invite/") || pathname.startsWith("/account-recovery") || pathname.startsWith("/account-invitation/");
  const { state: permissionState } = usePdmPermissions();
  const permissions = permissionState.kind === "ready" ? permissionState.projection : null;
  const permissionPending = permissionState.kind === "loading" || permissionState.kind === "unavailable";
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [pendingApprovalCount, setPendingApprovalCount] = useState<number | null>(null);
  const [productionSlice, setProductionSlice] = useState<ProductionSliceClientStatus | null>(null);
  const [currentUser, setCurrentUser] = useState<SidebarUser | null>(null);
  useEffect(() => {
    if (isLinkedPortal() && !!currentUser) {
      return watchSignedOut('/api/auth/me')
    }
  }, [currentUser])
  const [logoutState, setLogoutState] = useState<SidebarLogoutState>("idle");

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (publicAuthPage) {
      setPendingApprovalCount(null);
      return;
    }
    let cancelled = false;
    // Skip the discarded mount when StrictMode replays shell effects.
    void Promise.resolve().then(() => cancelled ? null : fetch("/api/production-slice/status"))
      .then((response) => (response?.ok ? response.json() : null))
      .then((body: ProductionSliceClientStatus | null) => {
        if (!cancelled && body?.configured) setProductionSlice(body);
      })
      .catch(() => {
        if (!cancelled) setProductionSlice(null);
      });
    return () => {
      cancelled = true;
    };
  }, [publicAuthPage]);

  useEffect(() => {
    const canViewApprovals = permissions?.actions["approval.inbox.view"] === true;
    if (publicAuthPage || !canViewApprovals) {
      setPendingApprovalCount(null);
      return;
    }
    let cancelled = false;
    let countRequestSequence = 0;
    const loadPendingApprovalCount = () => {
      const requestSequence = ++countRequestSequence;
      fetchPendingPdmApprovalCount()
        .then((response) => (response.ok ? response.json() : null))
        .then((body: { summary?: { pending?: number } } | null) => {
          if (cancelled || requestSequence !== countRequestSequence) return;
          const pending = typeof body?.summary?.pending === "number" ? body.summary.pending : 0;
          setPendingApprovalCount(pending);
        })
        .catch(() => {
          if (!cancelled && requestSequence === countRequestSequence) setPendingApprovalCount(null);
        });
    };
    const refreshOnVisible = () => {
      if (document.visibilityState === "visible") loadPendingApprovalCount();
    };

    loadPendingApprovalCount();
    const refreshAfterChange = () => { loadPendingApprovalCount(); };
    window.addEventListener("approval-inbox-changed", refreshAfterChange);
    document.addEventListener("visibilitychange", refreshOnVisible);

    return () => {
      cancelled = true;
      window.removeEventListener("approval-inbox-changed", refreshAfterChange);
      document.removeEventListener("visibilitychange", refreshOnVisible);
    };
  }, [permissions, publicAuthPage]);


  useEffect(() => {
    if (publicAuthPage) {
      setCurrentUser(null);
      return;
    }
    let cancelled = false;
    fetchCurrentPdmUser()
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { user?: SidebarUser } | null) => {
        if (!cancelled) setCurrentUser(body?.user ?? null);
      })
      .catch(() => {
        if (!cancelled) setCurrentUser(null);
      });
    return () => {
      cancelled = true;
    };
  }, [publicAuthPage]);

  useEffect(() => {
    const saved = window.localStorage.getItem("ai-pdm-sidebar-collapsed");
    if (saved === "true") setCollapsed(true);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("sidebar-collapsed", collapsed);
    window.localStorage.setItem("ai-pdm-sidebar-collapsed", String(collapsed));
    return () => {
      document.body.classList.remove("sidebar-collapsed");
    };
  }, [collapsed]);

  const agentUrl = currentUser ? agentManagementUrl() : null

  async function logout() {
    if (requestPlatformLogout()) return;
    if (logoutState === "processing") return;
    setLogoutState("processing");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin"
      });
      if (!response.ok) {
        setLogoutState("failed");
        return;
      }
      invalidatePdmPermissions("logout");
      router.replace("/login?reason=local-logout");
      router.refresh();
    } catch {
      setLogoutState("failed");
    }
  }

  return (
    <aside className={collapsed ? "sidebar collapsed" : "sidebar"}>
      <div className="brand">
        <span className="brand-mark">
          <Boxes size={19} aria-hidden="true" />
        </span>
        <span className="brand-name">AI PDM</span>
        <button
          className="sidebar-toggle sidebar-toggle-desktop"
          type="button"
          aria-label={collapsed ? "展開左側導覽" : "收合左側導覽"}
          title={collapsed ? "展開左側導覽" : "收合左側導覽"}
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? <ChevronRight size={17} aria-hidden="true" /> : <ChevronLeft size={17} aria-hidden="true" />}
        </button>
        <button
          className="sidebar-toggle sidebar-toggle-mobile"
          type="button"
          aria-controls="primary-navigation"
          aria-expanded={mobileNavOpen}
          aria-label={mobileNavOpen ? "收合主導覽" : "展開主導覽"}
          title={mobileNavOpen ? "收合主導覽" : "展開主導覽"}
          onClick={() => setMobileNavOpen((value) => !value)}
        >
          {mobileNavOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        </button>
      </div>
      {currentUser?.default_company?.companyKind === "production_smoke" ? (
        <div
          className="smoke-tenant-indicator"
          role="status"
          aria-label="目前為 Production 驗證租戶"
          title="目前為 Production 驗證租戶；資料與正式公司隔離"
          data-testid="production-smoke-tenant-indicator"
        >
          <FlaskConical size={15} aria-hidden="true" />
          <span>驗證租戶</span>
        </div>
      ) : null}
      <nav id="primary-navigation" className={mobileNavOpen ? "nav mobile-open" : "nav"} aria-label="主導覽">
        {agentUrl && <div className="agent-entry">
          <a href={agentUrl} className="nav-agent" title="管理我的 AI 代理人" aria-label="管理我的 AI 代理人" target="_blank" rel="noopener noreferrer">
            <span className="nav-link-label">我的 AI 代理人</span>
          </a>
          <iframe src={new URL("/ai-connections/pet?app=ai_pdm", agentUrl).href}
            width="40" height="40" title="AI 代理人狀態" aria-hidden="true" tabIndex={-1}
            referrerPolicy="origin" sandbox="allow-scripts allow-same-origin" />
        </div>}
        {navSections.map((section) => {
          const visibleItems = section.items.filter((item) => permissionPending || isVisibleItem(item, permissions, productionSlice));
          if (visibleItems.length === 0) return null;

          return (
            <div className="nav-section" key={section.label}>
              {section.label ? <span className="nav-section-label">{section.label}</span> : null}
              <div className="nav-section-items">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  if (permissionPending && NUMBERING_NAV_PERMISSION_BY_PATH[item.href]) {
                    return <span className="nav-permission-placeholder" role="link" aria-disabled="true"
                      aria-busy={permissionState.kind === "loading" ? true : undefined}
                      title={permissionState.kind === "loading" ? "正在載入操作權限" : "暫時無法確認操作權限"}
                      data-permission-placeholder={item.href} key={item.href}>
                      {item.navGlyph ? <span className="nav-item-glyph" aria-hidden="true">{item.navGlyph}</span> : <Icon size={18} aria-hidden="true" />}
                      <span className="nav-link-label">{item.label}</span>
                    </span>;
                  }
                  const signedInEntry = item.href === "/login" && currentUser;
                  const EntryIcon = signedInEntry ? LogOut : Icon;
                  const label = signedInEntry ? principalHeaderDisplayName(currentUser) : item.label;
                  const active = hydrated && (pathname === item.href || pathname.startsWith(`${item.href}/`));
                  const badgeCount = item.badge === "approvalPending" ? pendingApprovalCount : null;
                  const hasBadge = typeof badgeCount === "number" && badgeCount > 0;
                  const unopened = !isOpenInProductionSlice(item, productionSlice);
                  const trackOnly = item.href === "/approvals" && canTrackSubmittedReviews(permissions) &&
                    permissions?.actions["approval.inbox.view"] !== true;
                  const targetHref = unopened ? `/production-slice-blocked?from=${encodeURIComponent(item.href)}`
                    : trackOnly ? "/approvals?view=submitted" : item.href === "/login" ? loginHref : item.href;
                  const itemTitle = unopened
                    ? `${label}，未開放：${productionSlice?.unopenedMessage ?? "此功能未納入本次開放。"}`
                    : signedInEntry
                      ? logoutState === "processing"
                        ? `${label}，登出中`
                        : logoutState === "failed"
                          ? `${label}，登出未完成，請再試`
                          : `${label}，登出 AI PDM`
                    : hasBadge
                      ? `${label}，${badgeCount} 件待審`
                      : label;
                  const className = [active ? "active" : "", unopened ? "nav-unopened" : ""].filter(Boolean).join(" ") || undefined;

                  return (
                    <Link
                      className={className}
                      href={targetHref}
                      prefetch={signedInEntry ? false : undefined}
                      onClick={signedInEntry ? (event) => {
                        event.preventDefault();
                        void logout();
                      } : undefined}
                      aria-busy={signedInEntry && logoutState === "processing" ? true : undefined}
                      aria-current={active ? "page" : undefined}
                      aria-disabled={unopened ? true : undefined}
                      aria-label={itemTitle}
                      title={itemTitle}
                      key={item.href}
                    >
                      {item.navGlyph ? <span className="nav-item-glyph" aria-hidden="true">{item.navGlyph}</span> : <EntryIcon size={18} aria-hidden="true" />}
                      <span className="nav-link-label">{label}</span>
                      {signedInEntry ? <span className="nav-account-status nav-account-status--logout">{logoutState === "processing" ? <LoadingIndicator>處理中</LoadingIndicator> : logoutState === "failed" ? "重試" : "登出"}</span> : null}
                      {unopened ? <span className="nav-unopened-badge">未開放</span> : null}
                      {hasBadge ? <span className="nav-badge">{badgeCount > 99 ? "99+" : badgeCount}</span> : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
        {logoutState === "failed" ? <p className="nav-logout-error" role="alert">登出未完成，工作階段仍有效，請再試。</p> : null}
      </nav>
    </aside>
  );
}
