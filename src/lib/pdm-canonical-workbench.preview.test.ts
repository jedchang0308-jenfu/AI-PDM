import { describe, expect, it, vi } from "vitest";
import { canonicalPreviewSlot, PdmCanonicalWorkbenchService } from "./pdm-canonical-workbench";
import Database from "better-sqlite3";
import { createAsyncDatabaseClient } from "./db-async-provider";
import type { CanonicalPreviewSourceRow } from "./pdm-canonical-preview";

const source: CanonicalPreviewSourceRow = {
  rowId: "row", revisionId: "revision", dataLayer: "drawing_rd", reviewRequestId: null,
  bindingId: "binding", assetId: "asset", role: "drawing_2d", displayName: "drawing.slddrw",
  fileName: "drawing.slddrw", fileExt: "slddrw", mimeType: "application/octet-stream",
  contentHash: "hash", isPrimary: true, sortOrder: 0
};
describe("canonical 2D preview projection", () => {
  it.each(["three-d", "two-d"] as const)("opens a protected %s shared job and displays actionable terminal guidance", kind => {
    const current = kind === "three-d" ? { ...source, role: "cad_3d", fileExt: "sldprt" } : source;
    const job = { sourceFileAssetId: source.assetId, sourceContentHash: source.contentHash, status: "queued",
      lastHeartbeatAt: new Date().toISOString(), companyDispatch: true };
    const pending = canonicalPreviewSlot(kind, kind, current, [], [job], "candidate_revision", null);
    expect(new URL(pending.mediaHref!, "http://localhost").searchParams.get("preview")).toBe("1");
    const failed = canonicalPreviewSlot(kind, kind, current, [], [{ ...job, status: "failed", errorCode: "document_manager_preview_not_available" }], "candidate_revision", null);
    expect(failed.stateTitle).toBe("原檔沒有可用的預覽圖");
    expect(failed.stateText.includes("PDF")).toBe(kind === "two-d");
  });
  it("uses the renewed heartbeat rather than the old lease start to judge live processing", async () => {
    const database = new Database(":memory:");
    try {
      database.exec("CREATE TABLE preview_jobs(company_id TEXT,source_file_asset_id TEXT,source_content_hash TEXT,status TEXT,error_code TEXT,locked_at TEXT,updated_at TEXT,created_at TEXT)");
      const now = new Date().toISOString();
      database.prepare("INSERT INTO preview_jobs VALUES('company','asset','hash','running',NULL,'2026-01-01T00:00:00Z',?,?)").run(now, now);
      const service = new PdmCanonicalWorkbenchService(createAsyncDatabaseClient({kind:"sqlite",database}));
      const jobs = await (service as unknown as { previewJobs(company: string, assets: string[]): Promise<Array<{sourceFileAssetId:string;sourceContentHash:string;status:string;lastHeartbeatAt:string}>> }).previewJobs("company", ["asset"]);
      expect(canonicalPreviewSlot("two-d", "2D", source, [], jobs, "candidate_revision", null).state).toBe("running");
    } finally { database.close(); }
  });
  it("keeps the detail preview readable in one snapshot query before migration 111", async () => {
    const query = vi.fn().mockResolvedValueOnce([{
      source_file_asset_id: "asset", source_content_hash: "hash", status: "queued",
      error_code: null, last_heartbeat_at: "2026-01-01T00:00:00Z", company_dispatch: false
    }]);
    const service = new PdmCanonicalWorkbenchService({ kind: "postgres", query } as never);
    const jobs = await (service as unknown as { previewJobs(company: string, assets: string[]): Promise<Array<{sourceFileAssetId:string;companyDispatch:boolean}>> }).previewJobs("company", ["asset"]);
    expect(jobs).toEqual([{ sourceFileAssetId: "asset", sourceContentHash: "hash", status: "queued", lastHeartbeatAt: "2026-01-01T00:00:00Z", errorCode: null, companyDispatch: false }]);
    expect(query).toHaveBeenCalledTimes(1);
    expect(String(query.mock.calls[0][0])).toContain("to_jsonb(job)");
    expect(String(query.mock.calls[0][0])).not.toContain("last_heartbeat_at, company_dispatch");
  });
  it("does not downgrade unrelated preview job query failures", async () => {
    const query = vi.fn().mockRejectedValue(new Error("connection terminated"));
    const service = new PdmCanonicalWorkbenchService({ kind: "postgres", query } as never);
    await expect((service as unknown as { previewJobs(company: string, assets: string[]): Promise<unknown> }).previewJobs("company", ["asset"])).rejects.toThrow("connection terminated");
    expect(query).toHaveBeenCalledTimes(1);
  });
  it.each(["three-d", "two-d"] as const)("shows unclaimed and interrupted work consistently for %s without claiming the service is offline", kind => {
    const current = { ...source, role: kind === "three-d" ? "cad_3d" : "drawing_2d", fileExt: kind === "three-d" ? "sldprt" : "slddrw" };
    for (const status of ["queued", "running"]) {
      const result = canonicalPreviewSlot(kind, kind, current, [], [{ sourceFileAssetId: source.assetId,
        sourceContentHash: source.contentHash, status, lastHeartbeatAt: "2026-01-01T00:00:00Z" }], "candidate_revision", null);
      expect(result.state).toBe("delayed");
      expect(result.stateTitle).toBe(status === "queued" ? "預覽工作尚未被接手" : "預覽處理已中斷");
      expect(result.stateText).not.toContain("稍後");
    }
  });
  it("selects a legacy PDF through the protected byte-validation endpoint", () => {
    const result = canonicalPreviewSlot("two-d", "2D", { ...source, fileExt: "pdf", mimeType: "application/octet-stream" }, [], [], "candidate_revision", null);
    expect(result.mediaMimeType).toBe("application/pdf");
    expect(result.mediaHref).toContain("preview=1");
  });
  it.each([
    ["cancelled", "預覽已取消"], ["skipped", "預覽已略過"], ["succeeded", "預覽結果無法讀取"]
  ])("preserves terminal %s without retry and keeps the exact original download", (status, title) => {
    const result = canonicalPreviewSlot("two-d", "2D 圖面", source, [], [
      { sourceFileAssetId: source.assetId, sourceContentHash: source.contentHash, status, lastHeartbeatAt: new Date().toISOString() }
    ], "candidate_revision", null);
    expect(result).toMatchObject({ state: "unavailable", stateTitle: title, mediaHref: null, retryCommandRef: null });
    expect(result.stateText).toContain("原檔");
    expect(result.downloadHref).toContain("asset");
    expect(result.downloadHref).toContain("binding");
  });
  it.each(["application/pdf; charset=binary", " Application/PDF "])("directly projects a valid source PDF %s", mimeType => {
    const result = canonicalPreviewSlot("two-d", "2D 圖面", { ...source, fileExt: "pdf", mimeType }, [], [], "candidate_revision", null);
    expect(result).toMatchObject({ state: "ready", mediaMimeType: "application/pdf", retryCommandRef: null });
    expect(result.mediaHref).toContain("preview=1");
  });
  it("does not treat a PDF-like prefix as PDF", () => {
    expect(canonicalPreviewSlot("two-d", "2D 圖面", { ...source, fileExt: "pdf", mimeType: "application/pdfx" }, [], [], "candidate_revision", null).state).not.toBe("ready");
  });
  it("projects only the historical worker-unavailable failure as an automatically recoverable queue", () => {
    const recoverable = canonicalPreviewSlot("three-d", "3D 模型", { ...source, role: "cad_3d", fileExt: "sldprt" }, [], [{
      sourceFileAssetId: source.assetId, sourceContentHash: source.contentHash, status: "failed",
      errorCode: "preview_worker_unavailable", lastHeartbeatAt: new Date().toISOString()
    }], "candidate_revision", null);
    expect(recoverable).toMatchObject({ state: "queued", stateTitle: "等待已連結的解析電腦" });
    expect(recoverable.mediaHref).toContain("preview=1");

    const deterministic = canonicalPreviewSlot("three-d", "3D 模型", { ...source, role: "cad_3d", fileExt: "sldprt" }, [], [{
      sourceFileAssetId: source.assetId, sourceContentHash: source.contentHash, status: "failed",
      errorCode: "document_manager_preview_failed", lastHeartbeatAt: new Date().toISOString()
    }], "candidate_revision", null);
    expect(deterministic).toMatchObject({ state: "failed", mediaHref: null });
  });
});

it("keeps superseded releases distinct from retired research revisions", async () => {
  const database = new Database(":memory:");
  try {
    database.exec(`
      CREATE TABLE drawing_rd_branches(company_id TEXT,drawing_id TEXT,latest_approved_revision_id TEXT);
      CREATE TABLE drawing_revisions(company_id TEXT,drawing_id TEXT,id TEXT,revision TEXT,lifecycle_state TEXT,
        released_at TEXT,controlled_at TEXT,updated_at TEXT);
      INSERT INTO drawing_revisions VALUES
        ('co','d','old','4','superseded','2026-01-01',NULL,NULL),
        ('co','d','rd','4.1','superseded',NULL,'2026-01-02',NULL),
        ('co','d','current','5','released','2026-01-03',NULL,NULL);
    `);
    const service = new PdmCanonicalWorkbenchService(createAsyncDatabaseClient({ kind: "sqlite", database }));
    const rows = await service["drawingHistory"]("co","d");
    expect(rows.map(row => [row.revision,row.layerLabel])).toEqual([["5","正式版"],["4.1","研發版"],["4","正式版"]]);
  } finally { database.close(); }
});
