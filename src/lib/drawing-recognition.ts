import { saveRecognitionCustomFields } from "@/lib/drawing-recognition-custom-fields";
import { recognitionAmendmentCandidateId } from "@/lib/drawing-recognition-hash";
import { requireRecognitionSessionEditor } from "@/lib/drawing-recognition-batch";
import crypto from "node:crypto";
import { getAsyncDatabaseClient, type AsyncDatabaseClient } from "@/lib/db-async-provider";
import {
  DrawingRecognitionError,
  requireSafeRecognitionId,
  type DrawingRecognitionAdapterCompletion,
  type DrawingRecognitionClientAdapterCompletion,
  type DrawingRecognitionDecisionInput,
  type DrawingRecognitionSourceContextType
} from "@/lib/drawing-recognition-contract";
import { sha256Canonical } from "@/lib/drawing-recognition-hash";
import type { RecognitionLeaseBasis } from "@/lib/recognition-worker-lease";
import { isDrawingRecognitionV1Enabled } from "@/lib/number-state-flow-feature";
import { createPdmCommand, type PdmCommandMetadata } from "@/lib/platform-command";
import { executePdmCommandWithOutbox } from "@/lib/platform-command-service";
import { DrawingRecognitionAsyncRepository } from "@/lib/repositories/drawing-recognition-async-repository";
import { createFileStorageServiceForPointer, sha256, storagePointerFromRecord } from "@/lib/file-storage";
import { hasPdmNonOwnerEditScope } from "@/lib/pdm-edit-scope-policy";
import { requireRecognitionPostReleaseGrantInSnapshot } from "@/lib/drawing-recognition-formalization-authorization";
import { requireRecognitionImpactCapabilities } from '@/lib/principal-recognition-capability';
import type { VerifiedPrincipalRequest } from '@/lib/jenfu-principal-request-guard';
import { auditStorageAccess } from '@/lib/storage-access-audit';
import {
  SOLIDWORKS_NATIVE_ADAPTER_CODE,
  buildFilenameAdapterResult,
  buildUnsupportedAdapterResult
} from "@/lib/drawing-recognition-adapters";

type ImpactTokenPayload = {
  sessionId: string;
  companyId: string;
  sessionRowVersion: number;
  impactFingerprint: string;
  expiresAt: number;
};

function impactSecret() {
  const configured = process.env.PDM_AUTH_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new DrawingRecognitionError("RECOGNITION_IMPACT_SECRET_MISSING", "正式環境缺少寫入確認簽章密鑰。", 503);
  }
  return "dev-only-change-before-production";
}

function impactSignature(encoded: string) {
  return crypto.createHmac("sha256", impactSecret()).update(encoded).digest("base64url");
}

export function issueRecognitionImpactToken(payload: Omit<ImpactTokenPayload, "expiresAt">) {
  const encoded = Buffer.from(JSON.stringify({ ...payload, expiresAt: Date.now() + 10 * 60 * 1_000 }), "utf8").toString("base64url");
  return `${encoded}.${impactSignature(encoded)}`;
}

export function verifyRecognitionImpactToken(token: string, expected: { sessionId: string; companyId: string }) {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) throw new DrawingRecognitionError("RECOGNITION_IMPACT_TOKEN_INVALID", "寫入確認已失效，請重新計算。", 409);
  const expectedSignature = impactSignature(encoded);
  if (signature.length !== expectedSignature.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
    throw new DrawingRecognitionError("RECOGNITION_IMPACT_TOKEN_INVALID", "寫入確認已失效，請重新計算。", 409);
  }
  let payload: ImpactTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ImpactTokenPayload;
  } catch {
    throw new DrawingRecognitionError("RECOGNITION_IMPACT_TOKEN_INVALID", "寫入確認已失效，請重新計算。", 409);
  }
  if (payload.sessionId !== expected.sessionId || payload.companyId !== expected.companyId || !Number.isInteger(payload.sessionRowVersion) || payload.expiresAt < Date.now()) {
    throw new DrawingRecognitionError("RECOGNITION_IMPACT_TOKEN_STALE", "寫入確認已逾時，請重新計算。", 409);
  }
  return payload;
}

export function recognitionRolesArePrivileged(roles: string[]) {
  return hasPdmNonOwnerEditScope({ roles });
}

/** Principal entrypoints already admit the exact action and workspace. Ownership
 * is audit data, while legacy SQLite callers retain their existing contract. */
function recognitionCompanyScope(client: AsyncDatabaseClient | undefined, principalId: string | undefined, roles: string[]) {
  return (client ?? getAsyncDatabaseClient()).kind === "postgres"
    ? Boolean(principalId) : recognitionRolesArePrivileged(roles);
}

function recognitionCommandCanReviewNonOwned(
  transaction: AsyncDatabaseClient,
  allowed: boolean | undefined,
  fixtureRoles: string[]
) {
  return transaction.kind === "postgres" ? allowed === true : recognitionRolesArePrivileged(fixtureRoles);
}

export async function createDrawingRecognitionSession(input: {
  batch?: {workId: string; generation: number};
  companyId: string;
  actorId: string;
  initiatorPrincipalId?: string;
  verifiedInitiator?: VerifiedPrincipalRequest;
  sourceContextType: DrawingRecognitionSourceContextType;
  sourceContextId: string;
  sourceAssetIds?: string[];
  drawingId?: string | null;
  drawingRevisionId?: string | null;
  supersedesSessionId?: string | null;
  client?: AsyncDatabaseClient;
}) {
  if (!isDrawingRecognitionV1Enabled()) throw new DrawingRecognitionError("RECOGNITION_FEATURE_DISABLED", "圖面辨識功能尚未啟用。", 404);
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  return repository.createSession({
    batch: input.batch,
    companyId: input.companyId,
    actorId: input.actorId,
    initiatorPrincipalId: input.initiatorPrincipalId,
    verifiedInitiator: input.verifiedInitiator,
    sourceContextType: input.sourceContextType,
    sourceContextId: requireSafeRecognitionId(input.sourceContextId, "RECOGNITION_CONTEXT_ID_INVALID"),
    sourceAssetIds: input.sourceAssetIds?.map((id) => requireSafeRecognitionId(id, "RECOGNITION_SOURCE_ID_INVALID")),
    drawingId: input.drawingId ?? null,
    drawingRevisionId: input.drawingRevisionId ?? null,
    supersedesSessionId: input.supersedesSessionId ?? null
  });
}

export async function prepareDrawingRecognitionBrowserBaseline(input: {
  sessionId: string;
  companyId: string;
  client?: AsyncDatabaseClient;
}) {
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  const sessionId = requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID");
  const companyId = requireSafeRecognitionId(input.companyId, "RECOGNITION_COMPANY_ID_INVALID");
  const current = await repository.getProjection(sessionId, companyId);
  if (current.sharedNativeWorkPending) return current;
  if (current.status !== "queued" || current.pendingClientAdapters.length === 0) return current;

  const workerId = `browser-baseline-${crypto.randomUUID()}`;
  const job = await repository.claimJob({
    workerId,
    companyId,
    maxAttempts: 2,
    allowNativeSources: false,
    targetSessionId: sessionId,
    targetCompanyId: companyId
  });
  if (!job) return repository.getProjection(sessionId, companyId);

  // Personal mixed-source baseline behavior remains unchanged. Company-dispatched
  // mixed work is excluded before claim and its PDF adapter result is appended
  // without taking over the native worker's lease.
  const results = job.sources.flatMap((source) => [
    buildFilenameAdapterResult(source),
    ...(source.adapterPlan.includes(SOLIDWORKS_NATIVE_ADAPTER_CODE)
      ? [buildUnsupportedAdapterResult(source.id, SOLIDWORKS_NATIVE_ADAPTER_CODE, "native_metadata_not_configured")]
      : [])
  ]);
  return repository.completeJob({
    sessionId: job.sessionId,
    workerId,
    leaseBasis: { companyId: job.companyId, sourceSetFingerprint: job.sourceSetFingerprint,
      attemptCount: job.attemptCount, lockedAt: job.lockedAt },
    results
  });
}

export async function getDrawingRecognitionProjection(input: {
  sessionId: string;
  companyId: string;
  actorId: string;
  principalId?: string;
  roles: string[];
  client?: AsyncDatabaseClient;
}) {
  if (!isDrawingRecognitionV1Enabled()) throw new DrawingRecognitionError("RECOGNITION_FEATURE_DISABLED", "圖面辨識功能尚未啟用。", 404);
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  await repository.assertSessionScope({
    sessionId: requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID"),
    companyId: input.companyId,
    actorId: input.actorId,
    principalId: input.principalId,
    privileged: recognitionCompanyScope(input.client, input.principalId, input.roles)
  });
  return repository.getProjection(input.sessionId, input.companyId);
}

export async function readDrawingRecognitionPdfSource(input: {
  sessionId: string;
  sourceId: string;
  companyId: string;
  actorId: string;
  principalId?: string;
  roles: string[];
  client?: AsyncDatabaseClient;
  reauthorize?: (source: { expectedHash: string; sourceId: string; canonicalSourceIdentity: string }) => Promise<void>;
  ifNoneMatch?: string | null;
}) {
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  const sourceId = requireSafeRecognitionId(input.sourceId, "RECOGNITION_SOURCE_ID_INVALID");
  await repository.assertSessionScope({
    sessionId: requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID"),
    companyId: input.companyId,
    actorId: input.actorId,
    principalId: input.principalId,
    privileged: recognitionCompanyScope(input.client, input.principalId, input.roles)
  });
  const source = await repository.getSourceForActor({ sessionId: input.sessionId, sourceId, companyId: input.companyId });
  const maxBytes = Math.max(1_024, Math.min(Number(process.env.PDM_DRAWING_RECOGNITION_BROWSER_PDF_MAX_BYTES ?? 67_108_864), 134_217_728));
  if (!Number.isFinite(source.expectedBytes) || source.expectedBytes < 5 || source.expectedBytes > maxBytes) {
    throw new DrawingRecognitionError("RECOGNITION_PDF_SIZE_LIMIT", "PDF 超過瀏覽器辨識允許大小。", 413);
  }
  const pointer = storagePointerFromRecord(source.storage);
  const storage = createFileStorageServiceForPointer(pointer);
  const metadata = await storage.getObjectMetadata(pointer.key);
  if (!metadata || metadata.bytes !== source.expectedBytes || metadata.bytes > maxBytes) {
    throw new DrawingRecognitionError("RECOGNITION_SOURCE_METADATA_MISMATCH", "辨識來源檔案狀態已改變，請重新辨識。", 409, true);
  }
  await input.reauthorize?.(source);
  if (input.reauthorize && input.ifNoneMatch === `"${source.expectedHash.toLowerCase()}"`) {
    return { fileName: source.fileName, mimeType: "application/pdf", bytes: Buffer.alloc(0), contentHash: source.expectedHash, notModified: true };
  }
  const bytes = await storage.readObject(pointer.key);
  await input.reauthorize?.(source);
  const pdfMagic = Buffer.from(bytes.subarray(0, 5)).toString("ascii");
  if (bytes.byteLength !== source.expectedBytes || sha256(bytes) !== source.expectedHash.toLowerCase() || pdfMagic !== "%PDF-") {
    throw new DrawingRecognitionError("RECOGNITION_PDF_SOURCE_INVALID", "PDF 來源格式或內容指紋不一致，請重新上傳。", 409, true);
  }
  if (input.principalId && input.reauthorize) {
    const access = await storage.createDownloadUrl({ key: pointer.key, filename: source.fileName,
      forceDownload: false, purpose: 'download' });
    await auditStorageAccess({ principalId: input.principalId, historicalProfileId: input.actorId,
      companyId: input.companyId, accessKind: 'canonical_file', fileId: source.fileAssetId,
      filename: source.fileName, bytes: bytes.byteLength, disposition: 'inline',
      provider: access.provider, storageKey: pointer.key, bucket: pointer.bucket, access,
      route: '/api/numbering/recognition-sessions/[sessionId]/sources/[sourceId]/content',
      resourceContext: { context: 'browser_recognition_original', contextId: input.sessionId,
        bindingId: input.sourceId, derivativeId: null } });
  }
  return { fileName: source.fileName, mimeType: "application/pdf", bytes, contentHash: source.expectedHash };
}

export async function appendDrawingRecognitionClientAdapterResult(input: {
  sessionId: string;
  companyId: string;
  actorId: string;
  principalId?: string;
  roles: string[];
  result: DrawingRecognitionClientAdapterCompletion;
  client?: AsyncDatabaseClient;
}) {
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  await repository.assertSessionScope({
    sessionId: requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID"),
    companyId: input.companyId,
    actorId: input.actorId,
    principalId: input.principalId,
    privileged: recognitionCompanyScope(input.client, input.principalId, input.roles)
  });
  return repository.appendClientAdapterResult({
    sessionId: input.sessionId,
    companyId: input.companyId,
    actorId: input.actorId,
    expectedRowVersion: input.result.expectedRowVersion,
    result: input.result
  });
}

export async function getLatestDrawingRecognitionForDrawing(input: {
  drawingNumber: string;
  companyId: string;
  actorId: string;
  principalId?: string;
  roles: string[];
  client?: AsyncDatabaseClient;
}) {
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  const latest = await repository.latestForDrawingNumber(input.drawingNumber, input.companyId);
  if (!latest) return null;
  await repository.assertSessionScope({ sessionId: latest.id, companyId: input.companyId,
    actorId: input.actorId, principalId: input.principalId,
    privileged: recognitionCompanyScope(input.client, input.principalId, input.roles) });
  return latest;
}

export async function getLatestDrawingRecognitionForPart(input: {
  partId: string;
  companyId: string;
  actorId: string;
  principalId?: string;
  roles: string[];
  client?: AsyncDatabaseClient;
}) {
  if (!isDrawingRecognitionV1Enabled()) throw new DrawingRecognitionError("RECOGNITION_FEATURE_DISABLED", "圖面辨識功能尚未啟用。", 404);
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  const latest = await repository.latestForPart(input.companyId, input.partId);
  if (!latest) return null;
  await repository.assertSessionScope({
    sessionId: latest.id,
    companyId: input.companyId,
    actorId: input.actorId,
    principalId: input.principalId,
    privileged: recognitionCompanyScope(input.client, input.principalId, input.roles)
  });
  return repository.getProjection(latest.id, input.companyId);
}

export async function saveDrawingRecognitionDecisions(input: {
  sessionId: string;
  companyId: string;
  actorId: string;
  principalId?: string;
  roles: string[];
  expectedRowVersion: number;
  decisions: DrawingRecognitionDecisionInput[];
  client?: AsyncDatabaseClient;
}) {
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  await repository.assertSessionScope({ sessionId: input.sessionId, companyId: input.companyId,
    actorId: input.actorId, principalId: input.principalId,
    privileged: recognitionCompanyScope(input.client, input.principalId, input.roles) });
  return repository.saveDecisions({ ...input, actorPrincipalId: input.principalId });
}

export async function createDrawingRecognitionAmendment(input: {
  sessionId: string;
  companyId: string;
  actorId: string;
  roles: string[];
  expectedRowVersion?: number;
  destination?: "part_work";
  metadata: PdmCommandMetadata;
  client?: AsyncDatabaseClient;
}) {
  const client = input.client ?? getAsyncDatabaseClient();
  const repository = new DrawingRecognitionAsyncRepository(client);
  const session = await repository.assertSessionScope({
    sessionId: requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID"),
    companyId: input.companyId,
    actorId: input.actorId,
    principalId: input.metadata.actor.principalId,
    privileged: recognitionCompanyScope(input.client, input.metadata.actor.principalId, input.roles)
  });
  if (session.status !== "formalized") throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_NOT_ALLOWED", "只有已寫入 PDM 的辨識結果可以建立編輯版本。", 409);
  const expectedRowVersion = input.expectedRowVersion ?? session.row_version;
  const command = createPdmCommand({
    commandName: "drawing_recognition.amendment.create.v1",
    idempotencyKey: input.metadata.idempotencyKey,
    actor: input.metadata.actor,
    payload: { sessionId: input.sessionId, expectedRowVersion, ...(input.destination ? {destination:input.destination} : {}) }
  });
  const execution = await executePdmCommandWithOutbox({
    client,
    command,
    idempotencyPayload: command.payload,
    principalRequest: input.metadata.principalRequest,
    principalAuthorization: input.metadata.principalAuthorization,
    inVerifiedSnapshot: input.metadata.inVerifiedSnapshot,
    execute: async (transaction, primaryDecision, verified) => {
      if (verified) await requireRecognitionSessionEditor(transaction, verified, input.sessionId, input.metadata.principalAuthorization?.request);
      const transactionalRepository = new DrawingRecognitionAsyncRepository(transaction);
      const current = await transactionalRepository.assertSessionScope({
        sessionId: requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID"),
        companyId: input.companyId,
        actorId: input.actorId,
        principalId: verified?.session.principalId,
        privileged: recognitionCommandCanReviewNonOwned(transaction, primaryDecision?.allowed, input.roles)
      });
      if (current.status !== "formalized") throw new DrawingRecognitionError("RECOGNITION_AMENDMENT_NOT_ALLOWED", "只有已寫入 PDM 的辨識結果可以建立編輯版本。", 409);
      if (Number(current.row_version) !== expectedRowVersion) throw new DrawingRecognitionError("RECOGNITION_SESSION_STALE", "辨識內容已被更新，請重新載入。", 409);
      if (input.destination === "part_work") await transactionalRepository.assertPartWorkAmendmentLifecycle(current);
      else await transactionalRepository.assertRecognitionWriteLifecycle(current);
      const projection = await transactionalRepository.getProjection(current.id, input.companyId);
      const successor = await transactionalRepository.createSession({
        companyId: input.companyId,
        actorId: input.actorId,
        initiatorPrincipalId: verified?.session.principalId,
        verifiedInitiator: verified ?? undefined,
        sourceContextType: projection.sourceContextType,
        sourceContextId: projection.sourceContextId,
        sourceAssetIds: projection.sourceContextType === "drawing_revision" ? undefined : projection.sources.map((source) => source.fileAssetId),
        drawingId: projection.drawingId,
        drawingRevisionId: projection.drawingRevisionId,
        supersedesSessionId: current.id,
        sessionPurpose: "amendment",
        ...(input.destination === "part_work" ? {partWorkOnly:true} : {}),
        evidenceOriginSessionId: current.evidence_origin_session_id ?? current.id
      });
      return { session: successor, parentSessionId: current.id,
        candidateIds: Object.fromEntries(projection.candidates.map(candidate =>
          [candidate.id, recognitionAmendmentCandidateId(input.companyId, successor.id, candidate.id)])) };
    },
    event: (result) => ({
      aggregateType: "drawing_recognition_session",
      aggregateId: result.session.id,
      eventType: "drawing_recognition.amendment_created.v1",
      payload: result
    }),
    serializable: true
  });
  return { ...execution.result, reusedFromCommandReceipt: execution.reusedFromCommandReceipt };
}

export async function commitDrawingRecognition(input: {
  customFields?: unknown;
  sessionId: string;
  companyId: string;
  actorId: string;
  roles: string[];
  expectedRowVersion: number;
  decisions: DrawingRecognitionDecisionInput[];
  metadata: PdmCommandMetadata;
  client?: AsyncDatabaseClient;
}) {
  const client = input.client ?? getAsyncDatabaseClient();
  const repository = new DrawingRecognitionAsyncRepository(client);
  await repository.assertSessionScope({
    sessionId: requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID"),
    companyId: input.companyId,
    actorId: input.actorId,
    principalId: input.metadata.actor.principalId,
    privileged: recognitionCompanyScope(input.client, input.metadata.actor.principalId, input.roles)
  });
  const command = createPdmCommand({
    commandName: "drawing_recognition.commit.v1",
    idempotencyKey: input.metadata.idempotencyKey,
    actor: input.metadata.actor,
    payload: {
      sessionId: input.sessionId,
      expectedRowVersion: input.expectedRowVersion,
      decisions: input.decisions,
      draftHash: sha256Canonical(input.customFields === undefined ? input.decisions : [input.decisions,input.customFields]),
      decisionCount: input.decisions.length,
      reason: null
    }
  });
  const execution = await executePdmCommandWithOutbox({
    client,
    command,
    idempotencyPayload: command.payload,
    principalRequest: input.metadata.principalRequest,
    principalAuthorization: input.metadata.principalAuthorization,
    execute: async (transaction, primaryDecision, verified) => {
      if (verified) await requireRecognitionSessionEditor(transaction, verified, input.sessionId, input.metadata.principalAuthorization?.request);
      const transactionalRepository = new DrawingRecognitionAsyncRepository(transaction);
      await transactionalRepository.assertSessionScope({
        sessionId: input.sessionId, companyId: input.companyId, actorId: input.actorId,
        principalId: verified?.session.principalId,
        privileged: recognitionCommandCanReviewNonOwned(transaction, primaryDecision?.allowed, input.roles)
      });
      await saveRecognitionCustomFields(transaction, input.companyId, input.sessionId, input.customFields);
      return transactionalRepository.commit({
        sessionId: input.sessionId,
        companyId: input.companyId,
        actorId: input.actorId,
        actorPrincipalId: verified?.session.principalId,
        expectedRowVersion: input.expectedRowVersion,
        decisions: input.decisions,
        idempotencyKey: input.metadata.idempotencyKey,
        requirePostReleaseReason: null,
        verified: verified ?? undefined
      });
    },
    event: (result) => ({
      aggregateType: "drawing_recognition_session",
      aggregateId: input.sessionId,
      eventType: "drawing_recognition.committed.v1",
      payload: result
    }),
    serializable: true
  });
  return { ...execution.result, reusedFromCommandReceipt: execution.reusedFromCommandReceipt };
}

export async function cancelDrawingRecognitionAmendment(input: {
  sessionId: string;
  companyId: string;
  actorId: string;
  roles: string[];
  expectedRowVersion: number;
  metadata: PdmCommandMetadata;
  client?: AsyncDatabaseClient;
}) {
  const client = input.client ?? getAsyncDatabaseClient();
  const repository = new DrawingRecognitionAsyncRepository(client);
  await repository.assertSessionScope({
    sessionId: requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID"),
    companyId: input.companyId,
    actorId: input.actorId,
    principalId: input.metadata.actor.principalId,
    privileged: recognitionCompanyScope(input.client, input.metadata.actor.principalId, input.roles)
  });
  const command = createPdmCommand({
    commandName: "drawing_recognition.amendment.cancel.v1",
    idempotencyKey: input.metadata.idempotencyKey,
    actor: input.metadata.actor,
    payload: { sessionId: input.sessionId, expectedRowVersion: input.expectedRowVersion }
  });
  const execution = await executePdmCommandWithOutbox({
    client,
    command,
    idempotencyPayload: command.payload,
    principalRequest: input.metadata.principalRequest,
    principalAuthorization: input.metadata.principalAuthorization,
    execute: async (transaction, primaryDecision, verified) => {
      if (verified) await requireRecognitionSessionEditor(transaction, verified, input.sessionId, input.metadata.principalAuthorization?.request);
      const transactionalRepository = new DrawingRecognitionAsyncRepository(transaction);
      await transactionalRepository.assertSessionScope({
        sessionId: input.sessionId, companyId: input.companyId, actorId: input.actorId,
        principalId: verified?.session.principalId,
        privileged: recognitionCommandCanReviewNonOwned(transaction, primaryDecision?.allowed, input.roles)
      });
      return transactionalRepository.cancelAmendment({ sessionId: input.sessionId,
        companyId: input.companyId, actorId: input.actorId,
        expectedRowVersion: input.expectedRowVersion });
    },
    event: (result) => result.alreadyCancelled ? [] : [{
      aggregateType: "drawing_recognition_session",
      aggregateId: input.sessionId,
      eventType: "drawing_recognition.amendment_cancelled.v1",
      payload: result
    }],
    serializable: true
  });
  return { ...execution.result, reusedFromCommandReceipt: execution.reusedFromCommandReceipt };
}

export async function getDrawingRecognitionObservation(input: {
  sessionId: string;
  observationId: string;
  companyId: string;
  actorId: string;
  principalId?: string;
  roles: string[];
  client?: AsyncDatabaseClient;
}) {
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  await repository.assertSessionScope({ sessionId: input.sessionId, companyId: input.companyId,
    actorId: input.actorId, principalId: input.principalId,
    privileged: recognitionCompanyScope(input.client, input.principalId, input.roles) });
  return repository.getObservationEvidence(input);
}

export async function rerunDrawingRecognition(input: {
  sessionId: string;
  companyId: string;
  actorId: string;
  initiatorPrincipalId?: string;
  verifiedInitiator?: VerifiedPrincipalRequest;
  roles: string[];
  client?: AsyncDatabaseClient;
}) {
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  await repository.assertSessionScope({ sessionId: input.sessionId, companyId: input.companyId,
    actorId: input.actorId, principalId: input.initiatorPrincipalId,
    privileged: recognitionCompanyScope(input.client, input.initiatorPrincipalId, input.roles) });
  const previous = await repository.getProjection(input.sessionId, input.companyId);
  if (previous.sourceContextType === "drawing_revision") throw new DrawingRecognitionError("RECOGNITION_EDITOR_REQUIRED", "請從圖面工作區重新開始辨識。", 409);
  if (["queued", "extracting"].includes(previous.status)) {
    // A session created before the browser baseline release can remain queued
    // while its only unfinished work is the principal-bound PDF adapter. Reuse
    // that exact session so the route can complete it without a global claim or
    // a duplicate successor. CAD-only and actively extracting sessions keep the
    // existing not-ready boundary.
    if (previous.status === "queued" && previous.pendingClientAdapters.length > 0) return previous;
    throw new DrawingRecognitionError("RECOGNITION_RERUN_NOT_READY", "目前辨識仍在執行，不需要重跑。", 409);
  }
  return repository.createSession({
    companyId: input.companyId,
    actorId: input.actorId,
    initiatorPrincipalId: input.initiatorPrincipalId,
    verifiedInitiator: input.verifiedInitiator,
    sourceContextType: previous.sourceContextType,
    sourceContextId: previous.sourceContextId,
    sourceAssetIds: previous.sources.map((source) => source.fileAssetId),
    drawingId: previous.drawingId,
    drawingRevisionId: previous.drawingRevisionId,
    supersedesSessionId: previous.id,
    sessionPurpose: "rerun"
  });
}

export async function calculateDrawingRecognitionImpact(input: {
  sessionId: string;
  companyId: string;
  actorId: string;
  principalId?: string;
  roles: string[];
  expectedRowVersion: number;
  client?: AsyncDatabaseClient;
}) {
  const repository = new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient());
  await repository.assertSessionScope({ sessionId: input.sessionId, companyId: input.companyId,
    actorId: input.actorId, principalId: input.principalId,
    privileged: recognitionCompanyScope(input.client, input.principalId, input.roles) });
  const impact = await repository.calculateImpact(input);
  return {
    ...impact,
    impactToken: issueRecognitionImpactToken({
      sessionId: impact.sessionId,
      companyId: input.companyId,
      sessionRowVersion: impact.sessionRowVersion,
      impactFingerprint: impact.impactFingerprint
    })
  };
}

export async function formalizeDrawingRecognition(input: {
  sessionId: string;
  companyId: string;
  actorId: string;
  roles: string[];
  impactToken: string;
  reason?: string | null;
  metadata: PdmCommandMetadata;
  client?: AsyncDatabaseClient;
}) {
  const client = input.client ?? getAsyncDatabaseClient();
  const repository = new DrawingRecognitionAsyncRepository(client);
  await repository.assertSessionScope({ sessionId: input.sessionId, companyId: input.companyId,
    actorId: input.actorId, principalId: input.metadata.actor.principalId,
    privileged: recognitionCompanyScope(input.client, input.metadata.actor.principalId, input.roles) });
  const token = verifyRecognitionImpactToken(input.impactToken, { sessionId: input.sessionId, companyId: input.companyId });
  const command = createPdmCommand({
    commandName: "drawing_recognition.formalize.v1",
    idempotencyKey: input.metadata.idempotencyKey,
    actor: input.metadata.actor,
    payload: {
      sessionId: input.sessionId,
      sessionRowVersion: token.sessionRowVersion,
      impactFingerprint: token.impactFingerprint,
      reason: input.reason?.trim() || null
    }
  });
  const execution = await executePdmCommandWithOutbox({
    client,
    command,
    idempotencyPayload: command.payload,
    principalRequest: input.metadata.principalRequest,
    principalAuthorization: input.metadata.principalAuthorization,
    execute: async (transaction, primaryDecision, verified) => {
      if (verified) await requireRecognitionSessionEditor(transaction, verified, input.sessionId, input.metadata.principalAuthorization?.request);
      const transactionalRepository = new DrawingRecognitionAsyncRepository(transaction);
      if (verified) {
        await transactionalRepository.assertSessionScope({
          sessionId: input.sessionId, companyId: input.companyId, actorId: input.actorId,
          principalId: verified.session.principalId,
          privileged: primaryDecision?.allowed === true
        });
        const currentImpact = await transactionalRepository.calculateImpact({
          sessionId: input.sessionId, companyId: input.companyId,
          expectedRowVersion: token.sessionRowVersion, lockTargets: true
        });
        if (currentImpact.impactFingerprint !== token.impactFingerprint) {
          throw new DrawingRecognitionError("RECOGNITION_IMPACT_STALE",
            "正式資料已改變，請返回核對並重新計算寫入內容。", 409);
        }
        await requireRecognitionImpactCapabilities(transaction, verified, currentImpact.changes);
        await requireRecognitionPostReleaseGrantInSnapshot(transaction, verified,
          currentImpact.requiresPostReleaseChange);
      }
      return transactionalRepository.applyFormalization({
        sessionId: input.sessionId,
        companyId: input.companyId,
        actorId: input.actorId,
        actorPrincipalId: verified?.session.principalId,
        expectedRowVersion: token.sessionRowVersion,
        idempotencyKey: input.metadata.idempotencyKey,
        expectedImpactFingerprint: token.impactFingerprint,
        requirePostReleaseReason: input.reason
      });
    },
    event: (result) => ({
      aggregateType: "drawing_recognition_session",
      aggregateId: input.sessionId,
      eventType: "drawing_recognition.formalized.v1",
      payload: result
    })
  });
  return { ...execution.result, reusedFromCommandReceipt: execution.reusedFromCommandReceipt };
}

export async function claimDrawingRecognitionJob(input: import("@/lib/windows-service-company-dispatch").CompanyParserJobScope & {
  workerId: string; companyId: string; maxAttempts?: number; allowNativeSources?: boolean; client?: AsyncDatabaseClient }) {
  return new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient()).claimJob({
    workerId: requireSafeRecognitionId(input.workerId, "RECOGNITION_WORKER_ID_INVALID"),
    companyId: requireSafeRecognitionId(input.companyId, "RECOGNITION_COMPANY_ID_INVALID"),
    ownerPrincipalId: input.ownerPrincipalId,
    companyParser: input.companyParser,
    maxAttempts: Math.max(1, Math.min(input.maxAttempts ?? 2, 5)),
    allowNativeSources: input.allowNativeSources !== false
  });
}

export async function heartbeatDrawingRecognitionJob(input: import("@/lib/windows-service-company-dispatch").CompanyParserJobScope & {
  sessionId: string; workerId: string; leaseBasis: RecognitionLeaseBasis; client?: AsyncDatabaseClient }) {
  return new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient()).heartbeatJob(input);
}

export async function completeDrawingRecognitionJob(input: import("@/lib/windows-service-company-dispatch").CompanyParserJobScope & {
  sessionId: string;
  workerId: string;
  leaseBasis: RecognitionLeaseBasis;
  results: DrawingRecognitionAdapterCompletion[];
  client?: AsyncDatabaseClient;
}) {
  return new DrawingRecognitionAsyncRepository(input.client ?? getAsyncDatabaseClient()).completeJob(input);
}

export async function readClaimedDrawingRecognitionSource(input: import("@/lib/windows-service-company-dispatch").CompanyParserJobScope & {
  sessionId: string;
  sourceId: string;
  workerId: string;
  leaseBasis: RecognitionLeaseBasis;
  client?: AsyncDatabaseClient;
}) {
  const client = input.client ?? getAsyncDatabaseClient();
  const readSource = () => client.transaction(snapshot => new DrawingRecognitionAsyncRepository(snapshot).getClaimedSourceForWorker({
    sessionId: requireSafeRecognitionId(input.sessionId, "RECOGNITION_SESSION_ID_INVALID"),
    sourceId: requireSafeRecognitionId(input.sourceId, "RECOGNITION_SOURCE_ID_INVALID"),
    workerId: requireSafeRecognitionId(input.workerId, "RECOGNITION_WORKER_ID_INVALID"),
    ownerPrincipalId: input.ownerPrincipalId,
    companyParser: input.companyParser,
    leaseBasis: input.leaseBasis
  }), { readOnly: true, isolationLevel: 'repeatable_read' });
  const source = await readSource();
  const maxBytes = Math.max(1_024, Math.min(Number(process.env.PDM_DRAWING_RECOGNITION_SOURCE_MAX_BYTES ?? 268_435_456), 268_435_456));
  if (!Number.isFinite(source.expectedBytes) || source.expectedBytes < 0 || source.expectedBytes > maxBytes) {
    throw new DrawingRecognitionError("RECOGNITION_SOURCE_SIZE_LIMIT", "辨識來源檔超過允許大小。", 413, false);
  }
  const pointer = storagePointerFromRecord(source.storage);
  const storage = createFileStorageServiceForPointer(pointer);
  const metadata = await storage.getObjectMetadata(pointer.key);
  if (!metadata || metadata.bytes !== source.expectedBytes || metadata.bytes > maxBytes) {
    throw new DrawingRecognitionError("RECOGNITION_SOURCE_METADATA_MISMATCH", "辨識來源檔案狀態已改變，請重新辨識。", 409, true);
  }
  const bytes = await storage.readObject(pointer.key);
  if (bytes.byteLength !== source.expectedBytes || sha256(bytes) !== source.expectedHash.toLowerCase()) {
    throw new DrawingRecognitionError("RECOGNITION_SOURCE_HASH_MISMATCH", "辨識來源內容指紋不一致，請重新辨識。", 409, true);
  }
  const fresh = await readSource();
  if (fresh.expectedHash !== source.expectedHash || fresh.sourceId !== source.sourceId ||
      fresh.companyId !== source.companyId || fresh.canonicalSourceIdentity !== source.canonicalSourceIdentity ||
      JSON.stringify(fresh.storage) !== JSON.stringify(source.storage)) {
    throw new DrawingRecognitionError('RECOGNITION_SOURCE_STALE', '辨識來源或授權已改變，請重新辨識。', 409);
  }
  return { fileName: source.fileName, mimeType: source.mimeType || "application/octet-stream", bytes, contentHash: source.expectedHash };
}
