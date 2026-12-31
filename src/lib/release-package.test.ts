import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256, type PutObjectInput } from "@/lib/file-storage";
import { createReleasePackage } from "@/lib/release-package";
import { createReleasePackageAsync } from "@/lib/release-package-async";
import type { SubmissionDetail } from "@/lib/types";
import { createZip } from "@/lib/zip";

const storage = vi.hoisted(() => ({
  put: vi.fn(({ key }: PutObjectInput) => ({ key, provider: "local_repository", localPath: key })),
  read: vi.fn(),
  record: vi.fn(),
  audit: vi.fn()
}));
vi.mock("@/lib/file-storage", async (load) => ({
  ...await load<typeof import("@/lib/file-storage")>(),
  createReleasePackageStorageService: () => ({ putObject: storage.put }),
  createFileStorageServiceForPointer: () => ({ readObject: storage.read })
}));
vi.mock("@/lib/db", () => ({ upsertReleasePackageRecord: storage.record, createAuditLog: storage.audit }));
vi.mock("@/lib/release-records-async", () => ({ upsertReleasePackageRecordAsync: storage.record }));
vi.mock("@/lib/audit-async", () => ({ createAuditLogAsync: storage.audit }));

const bytes = Buffer.from([0, 1, 255]);
const submission = {
  id: "sample", created_at: "2026-10-15T10:00:00Z", drawing_number: "圖/01", revision: "2.1", part_number: "P01",
  approvals: [{ reviewer_id: "R", decision: "approve" }],
  references: [{ referenced_filename: "p.SLDPRT", referenced_revision: "1", quantity: 2 }],
  files: [{ id: "F", file_role: "pdf", original_filename: " A..B?.pdf ", storage_key: "input/A.pdf", sha256: sha256(bytes), file_size: bytes.length }]
} as unknown as SubmissionDetail;

describe.each([createReleasePackage, createReleasePackageAsync])("%s", (create) => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: new Date("2026-10-20T10:00:00Z") });
    storage.read.mockResolvedValue(bytes);
    storage.record.mockReturnValue({ id: "zip" });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("writes matching v1 manifest, ZIP paths, revision, file bytes and audit", async () => {
    const result = await create(submission, "actor", { released: true });
    const manifest = JSON.parse(storage.record.mock.calls[0][0].manifestJson);
    const path = "files/pdf/A_B_.pdf";
    expect(manifest).toMatchObject({
      schema: "ai-pdm-release-package.v1", generated_by: "actor", generated_at: "2026-10-20T10:00:00.000Z",
      submission: { drawing_number: "圖/01", revision: "2.1", part_number: "P01", status: "Released" },
      approvals: submission.approvals, references: submission.references, release: { released: true },
      files: [{ ...submission.files[0], package_path: path, storage_provider: "local_repository", storage_bucket: null }]
    });
    const expected = createZip([
      { path: "manifest.json", data: Buffer.from(JSON.stringify(manifest, null, 2)) }, { path, data: bytes }
    ]);
    const key = "2026/10/sample/圖_01_rev-2.1_release-package.zip";
    expect(storage.put).toHaveBeenCalledWith({ key, bytes: expected.bytes });
    expect(result).toMatchObject({ id: "zip", localPath: key, sha256: expected.sha256, fileSize: expected.bytes.length });
    expect(storage.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "ReleasePackageCreated", actorId: "actor" }));
  });

  it("stops before writing when the source bytes no longer match", async () => {
    storage.read.mockResolvedValueOnce(Buffer.from("changed"));
    await expect(create(submission, "actor", {})).rejects.toThrow("RELEASE_PACKAGE_HASH_MISMATCH");
    expect(storage.put).not.toHaveBeenCalled();
    expect(storage.record).not.toHaveBeenCalled();
    expect(storage.audit).not.toHaveBeenCalled();
  });
});
