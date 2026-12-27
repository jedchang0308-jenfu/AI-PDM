import type { Metadata, Viewport } from "next";
import { PdmServiceNotice } from "@/components/pdm-service-notice";
import { SidebarNav } from "@/components/sidebar-nav";
import { PdmPermissionProvider } from "@/components/pdm-permission-provider";
import "./styles/tokens.css";
import "./globals.css";
import "@jenfu/ui/style.css";
import "./styles/responsive.css";

export const metadata: Metadata = {
  title: "AI PDM",
  description: "SolidWorks AI 圖面資料管理系統",
  icons: { icon: "/icon.svg" }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>
        <PdmServiceNotice />
        <PdmPermissionProvider combineSession localReadWait={process.env.NODE_ENV === "development" &&
          process.env.PDM_LOCAL_PRINCIPAL_SANDBOX === "1" && !process.env.K_SERVICE && !process.env.K_REVISION}><div className="app-shell">
          <SidebarNav />
          <main className="main">{children}</main>
        </div></PdmPermissionProvider>
      </body>
    </html>
  );
}
