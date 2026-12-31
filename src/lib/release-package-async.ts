import { createAuditLogAsync } from "@/lib/audit-async";
import {
  createFileStorageServiceForPointer,
  createReleasePackageStorageService,
  sha256,
  storagePointerFromRecord,
  storagePointerFromStoredObject
} from "@/lib/file-storage";
import { upsertReleasePackageRecordAsync } from "@/lib/release-records-async";
import type { SubmissionDetail } from "@/lib/types";
import { createZip } from "@/lib/zip";
import {
  buildReleasePackageManifest,
  releasePackageEntryPath,
  releasePackageFilename,
  releasePackageStorageKey,
  type ReleasePackageResult
} from "@/lib/release-package-format";

export async function createReleasePackageAsync(
  submission: SubmissionDetail,
  createdBy: string,
  releaseResult: Record<string, unknown>
): Promise<ReleasePackageResult> {
  const packageStorage = createReleasePackageStorageService();
  const packageFilename = releasePackageFilename(submission);
  const manifest = buildReleasePackageManifest(submission, createdBy, releaseResult);
  const entries: { path: string; data: Buffer }[] = [
    {
      path: "manifest.json",
      data: Buffer.from(JSON.stringify(manifest, null, 2), "utf8")
    }
  ];

  for (const file of submission.files) {
    let storagePointer;
    try {
      storagePointer = storagePointerFromRecord(file);
    } catch {
      throw new Error(`RELEASE_PACKAGE_STORAGE_POINTER_INVALID: ${file.original_filename}`);
    }

    const bytes = await createFileStorageServiceForPointer(storagePointer).readObject(storagePointer.key);
    const actualHash = sha256(bytes);
    if (actualHash !== file.sha256) {
      throw new Error(`RELEASE_PACKAGE_HASH_MISMATCH: ${file.original_filename}`);
    }

    entries.push({
      path: releasePackageEntryPath(file),
      data: bytes
    });
  }

  const zip = createZip(entries);
  const storedPackage = await packageStorage.putObject({
    key: releasePackageStorageKey(submission, packageFilename),
    bytes: zip.bytes
  });
  const packagePointer = storagePointerFromStoredObject(storedPackage);

  const record = await upsertReleasePackageRecordAsync({
    submissionId: submission.id,
    packageFilename,
    localPath: storedPackage.localPath,
    storageProvider: packagePointer.provider,
    storageBucket: packagePointer.bucket,
    storageKey: packagePointer.key,
    sha256: zip.sha256,
    fileSize: zip.bytes.byteLength,
    manifestJson: JSON.stringify(manifest),
    createdBy
  });

  if (!record) {
    throw new Error("RELEASE_PACKAGE_RECORD_FAILED");
  }

  await createAuditLogAsync({
    submissionId: submission.id,
    actorId: createdBy,
    action: "ReleasePackageCreated",
    detail: {
      packageFilename,
      sha256: zip.sha256,
      fileSize: zip.bytes.byteLength,
      fileCount: submission.files.length
    }
  });

  return {
    id: record.id,
    packageFilename,
    localPath: storedPackage.localPath,
    sha256: zip.sha256,
    fileSize: zip.bytes.byteLength
  };
}
