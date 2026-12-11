import { createHash } from "node:crypto";
import { getAsyncDatabaseClient, type AsyncDatabaseClient } from "@/lib/db-async-provider";
import { authenticatePdmSessionEvent, pdmSessionRevocationConfigured } from "@/lib/pdm-session-revocation";
import { initializeReviewerAuthority, lockReviewerProjection, updateReviewerAuthority } from "@/lib/pdm-reviewer-authority";
import { PdmRevocationError, pdmRevocationBodyLimit, readPdmRevocationJson } from "@/lib/pdm-session-revocation-contract";
import { parsePdmPublicationCommand, parsePdmPublicationReceipt, type PdmPublicationCommand } from "@/lib/pdm-session-publication-contract";

/** Ordinary publication never calls the v1 revoker or changes session records. */
export async function applyPdmSessionPublication(database: AsyncDatabaseClient,
  command: PdmPublicationCommand, readback: boolean) {
  if (database.kind !== "postgres") throw new PdmRevocationError(503, "pdm_publication_unavailable");
  return database.transaction(async snapshot => {
    await snapshot.execute("SET LOCAL statement_timeout = '10s'");
    await snapshot.execute("SET LOCAL lock_timeout = '5s'");
    const projection = !readback && process.env.PDM_SESSION_REVIEWER_AUTHORITY_ENABLED === "1";
    if (projection) await lockReviewerProjection(snapshot);
    const prior = await snapshot.queryOne<{ receipt: unknown }>(`
      SELECT ai_pdm_core.read_principal_session_publication_v2(:eventId,:operationId,:phase,:digest) AS receipt
    `, command);
    if (prior?.receipt != null || readback) return prior?.receipt == null ? null
      : parsePdmPublicationReceipt(prior.receipt, command);
    if (command.phase === "published") {
      const source = await snapshot.queryOne<{ publication_version: string }>(`
        SELECT publication_version FROM orgmaster_contract.read_ai_pdm_session_publication_v1(:operationId,:publicationVersion)
      `, command);
      if (source?.publication_version !== command.publicationVersion) {
        throw new PdmRevocationError(409, "pdm_publication_source_not_readable");
      }
    }
    const operationHash = createHash("sha256").update(JSON.stringify([
      command.sourceApp, command.baselineVersion, command.publicationVersion, command.principalIds
    ])).digest("hex");
    const result = await snapshot.queryOne<{ receipt: unknown }>(`
      SELECT ai_pdm_core.apply_principal_session_publication_v2(
        :eventId,:operationId,:phase,:digest,:operationHash,:principalIds,:baselineVersion,:publicationVersion
      ) AS receipt
    `, { ...command, operationHash });
    if (projection) {
      if (command.phase === "prepare") {
        const changed = await snapshot.query<{ principal_id: string }>(`INSERT INTO ai_pdm_core.reviewer_authority(principal_id,source_version,pending_operation_id)
          SELECT id,CAST(:baselineVersion AS bigint),CAST(:operationId AS uuid)
          FROM unnest(CAST(:principalIds AS text[])) AS entry(id)
          ON CONFLICT(principal_id) DO UPDATE SET pending_operation_id=EXCLUDED.pending_operation_id
          WHERE ai_pdm_core.reviewer_authority.pending_operation_id IS NULL
          RETURNING principal_id`, command);
        if (changed.length !== command.principalIds.length) {
          throw new PdmRevocationError(409, "pdm_publication_conflict");
        }
      } else await updateReviewerAuthority(snapshot, command);
    }
    return parsePdmPublicationReceipt(result?.receipt, command);
  }, { isolationLevel: "read_committed", readOnly: readback });
}
export async function handlePdmSessionPublication(request: Request, readback: boolean) {
  const headers = { "cache-control": "no-store" };
  if (!pdmSessionRevocationConfigured()) {
    return Response.json({ code: "pdm_publication_disabled" }, { status: 503, headers });
  }
  try {
    await authenticatePdmSessionEvent(request);
    const command = parsePdmPublicationCommand(await readPdmRevocationJson(request, pdmRevocationBodyLimit));
    const database = getAsyncDatabaseClient();
    if (!readback && command.phase === "prepare" && process.env.PDM_SESSION_REVIEWER_AUTHORITY_ENABLED === "1") {
      await initializeReviewerAuthority(database);
    }
    const receipt = await applyPdmSessionPublication(database, command, readback);
    return receipt ? Response.json(receipt, { headers })
      : Response.json({ code: "pdm_publication_event_not_found" }, { status: 404, headers });
  } catch (error) {
    if (error instanceof PdmRevocationError) return Response.json({ code: error.code }, { status: error.status, headers });
    if (error && typeof error === "object" && "code" in error && error.code === "23505") {
      return Response.json({ code: "pdm_publication_conflict" }, { status: 409, headers });
    }
    return Response.json({ code: "pdm_publication_unavailable" }, { status: 503, headers });
  }
}
