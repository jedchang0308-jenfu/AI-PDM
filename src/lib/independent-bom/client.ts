import { pdmPermissionFetch } from "@/lib/pdm-permission-client";
import type { BomIssue } from "@/lib/independent-bom/contract";

export class BomHttpError extends Error {
  constructor(message: string, readonly status: number, readonly code: string, readonly issues: BomIssue[] = []) { super(message); }
}
export async function bomRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await pdmPermissionFetch(url, { cache: "no-store", ...init });
  const body = await response.json() as { data?: T; code?: string; error?: string | { message?: string; code?: string; issues?: BomIssue[] } };
  if (!response.ok || body.data === undefined) {
    const detail = typeof body.error === "string" ? { code: body.error } : body.error;
    const code = detail?.code || body.code || "BOM_REQUEST_FAILED";
    const message = code === "feature_not_open_in_production_slice" ? "正式環境尚未開放這項 BOM 操作，請聯絡系統管理員。"
      : response.status === 403 ? "沒有執行這項 BOM 操作的權限。"
      : response.status === 401 ? "正在確認登入狀態，請保留此頁面。" : "BOM 操作尚未完成，請重試";
    throw new BomHttpError(detail?.message || message, response.status, code, detail?.issues ?? []);
  }
  return body.data;
}
