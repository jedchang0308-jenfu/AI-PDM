import { createHash } from "node:crypto";
import { digestPdmRevocation, parsePdmRevocationCommand, pdmRevocationVersion,
  PdmRevocationError, type PdmRevocationPayload } from "@/lib/pdm-session-revocation-contract";

export const pdmPublicationVersion = "jenfu.pdm-session-publication.v2";
export const pdmPublicationReceiptVersion = "ai-pdm.session-publication-receipt.v2";
type LegacyPublication = Extract<PdmRevocationPayload, { sourceApp: "orgmaster" }>;
export type PdmPublicationPayload = Omit<LegacyPublication, "contractVersion"> & {
  contractVersion: typeof pdmPublicationVersion;
};
export type PdmPublicationCommand = PdmPublicationPayload & { digest: string };
export function digestPdmPublication(command: PdmPublicationPayload) {
  return createHash("sha256").update(JSON.stringify([command.contractVersion, command.sourceApp,
    command.targetApp, command.eventId, command.operationId, command.phase, command.baselineVersion,
    command.publicationVersion, command.principalIds, command.sourceEpoch, command.revokedBefore]), "utf8").digest("hex");
}
export function parsePdmPublicationCommand(value: unknown): PdmPublicationCommand {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      !("contractVersion" in value) || value.contractVersion !== pdmPublicationVersion ||
      !("sourceApp" in value) || value.sourceApp !== "orgmaster") {
    throw new PdmRevocationError(400, "pdm_publication_command_invalid");
  }
  const command = value as PdmPublicationCommand;
  // Reuse the exact closed field, scope and numeric validation. The v2 digest
  // is checked separately and cannot be substituted with a v1 digest.
  const legacy = { ...command, contractVersion: pdmRevocationVersion } as LegacyPublication;
  parsePdmRevocationCommand({ ...legacy, digest: digestPdmRevocation(legacy) });
  if (command.digest !== digestPdmPublication(command)) {
    throw new PdmRevocationError(400, "pdm_publication_command_invalid");
  }
  return command;
}
export type PdmPublicationReceipt = {
  contractVersion: typeof pdmPublicationReceiptVersion;
  eventId: string; operationId: string; phase: PdmPublicationCommand["phase"];
  digest: string; receiptId: string; appliedAt: string; sessionsPreserved: true;
};
export function parsePdmPublicationReceipt(value: unknown, command: PdmPublicationCommand): PdmPublicationReceipt {
  const receipt = value as PdmPublicationReceipt;
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) ||
      Object.keys(receipt).sort().join() !== "appliedAt,contractVersion,digest,eventId,operationId,phase,receiptId,sessionsPreserved" ||
      receipt.contractVersion !== pdmPublicationReceiptVersion || receipt.eventId !== command.eventId ||
      receipt.operationId !== command.operationId || receipt.phase !== command.phase || receipt.digest !== command.digest ||
      receipt.sessionsPreserved !== true || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(receipt.receiptId) ||
      typeof receipt.appliedAt !== "string" || !Number.isFinite(Date.parse(receipt.appliedAt)) ||
      new Date(receipt.appliedAt).toISOString() !== receipt.appliedAt) {
    throw new PdmRevocationError(503, "pdm_publication_receipt_invalid");
  }
  return receipt;
}
