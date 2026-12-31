import { replaceInvalidFilenameCharacters } from "@/lib/file-name";
import { buildStorageKey } from "@/lib/file-storage";
import type { SubmissionDetail, SubmissionFile } from "@/lib/types";

export type ReleasePackageResult = {
  id: string;
  packageFilename: string;
  localPath: string;
  sha256: string;
  fileSize: number;
};

export function buildReleasePackageManifest(submission: SubmissionDetail, createdBy: string, releaseResult: Record<string, unknown>) {
  return {
    schema: "ai-pdm-release-package.v1",
    generated_at: new Date().toISOString(),
    generated_by: createdBy,
    submission: {
      id: submission.id,
      status: "Released",
      drawing_number: submission.drawing_number,
      revision: submission.revision,
      part_number: submission.part_number,
      part_name: submission.part_name,
      material: submission.material,
      surface_finish: submission.surface_finish,
      document_type: submission.document_type,
      change_description: submission.change_description,
      submitted_by: submission.submitted_by,
      submitted_by_name: submission.submitted_by_name,
      approval_required: submission.approval_required
    },
    approvals: submission.approvals.map((approval) => ({
      reviewer_id: approval.reviewer_id,
      reviewer_name: approval.reviewer_name,
      decision: approval.decision,
      comment: approval.comment,
      decided_at: approval.decided_at
    })),
    files: submission.files.map(fileManifest),
    references: submission.references.map((reference) => ({
      source_filename: reference.source_filename,
      source_file_role: reference.source_file_role,
      referenced_filename: reference.referenced_filename,
      referenced_part_number: reference.referenced_part_number,
      referenced_drawing_number: reference.referenced_drawing_number,
      referenced_revision: reference.referenced_revision,
      reference_type: reference.reference_type,
      quantity: reference.quantity,
      extraction_method: reference.extraction_method,
      confidence: reference.confidence
    })),
    release: releaseResult
  };
}

function fileManifest(file: SubmissionFile) {
  return {
    id: file.id,
    file_role: file.file_role,
    original_filename: file.original_filename,
    package_path: releasePackageEntryPath(file),
    sha256: file.sha256,
    file_size: file.file_size,
    storage_provider: file.storage_provider ?? "local_repository",
    storage_bucket: file.storage_bucket ?? null,
    storage_key: file.storage_key ?? null,
    gdrive_file_id: file.gdrive_file_id,
    gdrive_status: file.gdrive_status
  };
}

export function releasePackageStorageKey(submission: SubmissionDetail, packageFilename: string) {
  const created = new Date(submission.created_at);
  const yyyy = String(created.getFullYear());
  const mm = String(created.getMonth() + 1).padStart(2, "0");
  return buildStorageKey([yyyy, mm, submission.id, packageFilename]);
}

function sanitizeFilename(filename: string) {
  return replaceInvalidFilenameCharacters(filename).trim() || "release-package.zip";
}

export function releasePackageFilename(submission: SubmissionDetail) {
  return sanitizeFilename(`${submission.drawing_number}_rev-${submission.revision}_release-package.zip`);
}

export function releasePackageEntryPath(file: SubmissionFile) {
  const name = sanitizeFilename(file.original_filename).replace(/\.\./g, "_");
  return `files/${file.file_role}/${name}`;
}
