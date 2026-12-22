import { pdmPermissionFetch } from "@/lib/pdm-permission-client";
import type { BomIssue } from "@/lib/independent-bom/contract";

export class BomHttpError extends Error {
  constructor(message: string, readonly status: number, readonly code: string, readonly issues: BomIssue[] = []) { super(message); }
}
export async function bomRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await pdmPermissionFetch(url, { cache: "no-store", ...init }).catch(error => {
    if (error?.name === "AbortError") throw error;
    if (error?.name === "TimeoutError") throw new BomHttpError("查詢逾時，請保留此頁並稍後重試。",408,"BOM_TIMEOUT");
    throw new BomHttpError("目前無法連線，請保留此頁並稍後重試。",503,"BOM_UNAVAILABLE");
  });
  const body = await response.json().catch(() => null) as { data?: T; code?: string; error?: string | { message?: string; code?: string; issues?: BomIssue[] } };
  if (!response.ok || body?.data === undefined) {
    const detail = typeof body?.error === "string" ? { code: body.error } : body?.error;
    const code = detail?.code || body?.code || "BOM_REQUEST_FAILED";
    const message = code === "feature_not_open_in_production_slice" ? "正式環境尚未開放這項 BOM 操作，請聯絡系統管理員。"
      : code === "SERVICE_MAINTENANCE" ? "系統更新中，請保留此頁面。"
      : response.status === 429 ? "請求過於頻繁，請稍後再試。"
      : response.status === 403 ? "沒有執行這項 BOM 操作的權限。"
      : response.status === 401 ? "正在確認登入狀態，請保留此頁面。" : "BOM 操作尚未完成，請重試";
    throw new BomHttpError(detail?.message || message, response.status, code, detail?.issues ?? []);
  }
  return body.data;
}
