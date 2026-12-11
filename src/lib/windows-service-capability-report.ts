import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { AsyncSettingsSecretRepository } from "@/lib/repositories/settings-secret-async-repository";

export type WindowsCapabilityReport = { status: "ready" | "blocked"; version: number | null;
  fingerprint: string | null; issueCode: string | null };

export function isWindowsCapabilityReport(value: unknown): value is WindowsCapabilityReport {
  if (!value || typeof value !== "object") return false;
  const report = value as Partial<WindowsCapabilityReport>;
  return (report.status === "ready" || report.status === "blocked") &&
    (report.version === null || (Number.isSafeInteger(report.version) && Number(report.version) > 0)) &&
    (report.fingerprint === null || (typeof report.fingerprint === "string" && /^[a-f0-9]{64}$/i.test(report.fingerprint))) &&
    (report.issueCode === null || (typeof report.issueCode === "string" && /^[a-z0-9_]{1,120}$/.test(report.issueCode)));
}

export async function recordWindowsCapabilities(client: AsyncDatabaseClient, workerId: string,
  report: WindowsCapabilityReport, now: string) {
  const repository = new AsyncSettingsSecretRepository(client);
  const capabilities = {
    solidworks_2d_preview_png: "solidworks-2d-preview",
    solidworks_3d_preview_png: "solidworks-3d-preview",
    solidworks_document_manager: "drawing-recognition"
  };
  for (const [capabilityCode, workerKind] of Object.entries(capabilities)) {
    await repository.upsertWorkerCapabilityHeartbeat({ workerId, workerKind, capabilityCode,
      status: report.status, readerVersion: "solidworks-document-manager.v1",
      appliedSecretKind: report.status === "ready" ? "solidworks_document_manager" : null,
      appliedSecretVersion: report.version, appliedSecretFingerprint: report.fingerprint, issueCode: report.issueCode,
      lastAppliedAt: report.status === "ready" ? now : null, lastSeenAt: now, updatedAt: now });
  }
}
