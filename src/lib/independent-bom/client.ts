import { pdmPermissionFetch } from "@/lib/pdm-permission-client";
import type { BomIssue } from "@/lib/independent-bom/contract";

export class BomHttpError extends Error {
  constructor(message: string, readonly status: number, readonly code: string, readonly issues: BomIssue[] = []) { super(message); }
}
export async function bomRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await pdmPermissionFetch(url, { cache: "no-store", ...init });
  const body = await response.json() as { data?: T; error?: { message?: string; code?: string; issues?: BomIssue[] } };
  if (!response.ok || body.data === undefined) throw new BomHttpError(body.error?.message || "BOM 操作尚未完成，請重試", response.status,
    body.error?.code || "BOM_REQUEST_FAILED", body.error?.issues ?? []);
  return body.data;
}
