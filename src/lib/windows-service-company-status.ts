export type CompanyParserWorkStatus = {
  state: "offline" | "capability_unavailable" | "paused";
  lastSeenAt: string | null;
  checkedAt: string;
  reference: string;
};

export const companyParserMessages = {
  offline: "公司共用電腦已離線，恢復連線後會自動處理。",
  capability_unavailable: "公司共用電腦已連線，目前無法處理這項工作。請聯絡管理員檢查圖檔處理器。",
  paused: "公司已暫停共用處理。請聯絡管理員確認此工作的處理方式。"
} satisfies Record<CompanyParserWorkStatus["state"], string>;

export function isCompanyParserWorkStatus(value: unknown): value is CompanyParserWorkStatus {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<CompanyParserWorkStatus>;
  return typeof item.state === "string" && Object.hasOwn(companyParserMessages, item.state)
    && typeof item.reference === "string" && typeof item.checkedAt === "string"
    && (item.lastSeenAt === null || typeof item.lastSeenAt === "string");
}

export function nativePreviewFailureGuidance(code: string | null | undefined, drawing: boolean) {
  if (code === "document_manager_preview_not_available") return {
    title: "原檔沒有可用的預覽圖",
    action: drawing ? "請重新儲存並上傳本版原檔，或上傳本版 PDF 查看完整圖面。" : "請重新儲存並上傳含預覽圖的本版原檔。"
  };
  if (code === "document_manager_open_failed") return {
    title: "處理電腦無法開啟本版原檔", action: "請用 SolidWorks 確認檔案可開啟，再上傳本版原檔。"
  };
  return null;
}
