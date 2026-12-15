import { verifyLocalAiRequest } from "../../contracts/ai-app/v1/local-workload.mjs";
import { createHash } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { verifyRelay } from "../../contracts/local-host-handoff/v1/relay.mjs";
import { localHostMode } from "@/lib/local-host";
import { getAsyncDatabaseClient, type AsyncDatabaseClient } from "@/lib/db-async-provider";
import { JenfuAuthEpochRepository } from "@/lib/jenfu-auth-epoch-repository";
import { initializeReviewerAuthority, lockReviewerProjection, updateReviewerAuthority } from "@/lib/pdm-reviewer-authority";
import {
  parsePdmRevocationCommand, parsePdmRevocationReceipt, PdmRevocationError,
  pdmRevocationBodyLimit, readPdmRevocationJson, readPdmRevocationText, type PdmRevocationCommand
} from "@/lib/pdm-session-revocation-contract";

const oidc = new OAuth2Client();

export function pdmSessionRevocationConfigured() {
  return process.env.PDM_SESSION_REVOCATION_ENABLED === "1";
}

export async function handlePdmReviewerBootstrap(request: Request) {
  const headers = { "cache-control": "no-store" };
  if (!pdmSessionRevocationConfigured() || process.env.PDM_SESSION_REVIEWER_AUTHORITY_ENABLED !== "1") {
    return Response.json({ code: "pdm_reviewer_bootstrap_disabled" }, { status: 503, headers });
  }
  try {
    await authenticatePdmSessionEvent(request);
    await initializeReviewerAuthority(getAsyncDatabaseClient(), true);
    return Response.json({ status: "ready" }, { headers });
  } catch (error) {
    if (error instanceof PdmRevocationError) {
      return Response.json({ code: error.code }, { status: error.status, headers });
    }
    return Response.json({ code: "pdm_reviewer_bootstrap_unavailable" }, { status: 503, headers });
  }
}

export async function authenticatePdmSessionEvent(request: Request) {
  if (localHostMode() === "integrated") {
    try {
      verifyRelay(request, { sourceApp: "platform", targetApp: "ai-pdm",
        targetOrigin: process.env.PDM_PUBLIC_BASE_URL! });
      return;
    } catch { throw new PdmRevocationError(401, "pdm_revocation_caller_invalid"); }
  }
  return authenticatePdmPlatformWorkload(request);
}

export async function authenticatePdmPlatformWorkload(request: Request) {
  if (process.env.PORTAL_AI_ENVIRONMENT === "local") {
    const origin = process.env.PDM_AI_ORIGIN, url = new URL(request.url), canonical = URL.parse(origin ?? "");
    if (process.env.NODE_ENV !== "development" || process.env.K_SERVICE || process.env.K_REVISION || process.env.FUNCTION_TARGET
      || !canonical || canonical.origin !== origin || canonical.protocol !== "http:"
      || !["localhost", "127.0.0.1", "[::1]"].includes(canonical.hostname)
      || url.origin !== origin || url.search || request.method !== "POST"
      || !["/api/internal/pdm-session-revocation/v1", "/api/internal/pdm-session-revocation/v1/readback"].includes(url.pathname)) {
      throw new PdmRevocationError(503, "pdm_revocation_config_invalid");
    }
    const body = await readPdmRevocationText(request.clone(), pdmRevocationBodyLimit);
    try {
      const publicKey = JSON.parse(process.env.JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON ?? "{}").platform;
      const authorization = request.headers.get("authorization") ?? "";
      if (typeof publicKey !== "string" || publicKey.length > 8192 || !authorization.startsWith("JenfuLocal ")) throw Error("invalid");
      verifyLocalAiRequest({ proof: authorization.slice(11), publicKey, subject: "platform", audience: origin,
        method: request.method, url: request.url, body });
      return;
    } catch { throw new PdmRevocationError(401, "pdm_revocation_caller_invalid"); }
  }

  const audience = process.env.PDM_SESSION_REVOCATION_AUDIENCE;
  const expectedSubject = process.env.PDM_SESSION_REVOCATION_PLATFORM_SUBJECT;
  const expectedEmail = process.env.PDM_SESSION_REVOCATION_PLATFORM_EMAIL;
  if (!audience || !expectedSubject || !/^\d+$/u.test(expectedSubject) ||
      !expectedEmail || !/^[a-z0-9._-]+@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/u.test(expectedEmail) ||
      URL.parse(audience)?.origin !== audience || !audience.startsWith("https://")) {
    throw new PdmRevocationError(503, "pdm_revocation_config_invalid");
  }
  const authorization = request.headers.get("authorization");
  if (!authorization || authorization.length > 16_384 || !/^Bearer [\w.-]+$/u.test(authorization)) {
    throw new PdmRevocationError(401, "pdm_revocation_caller_invalid");
  }
  const payload = await oidc.verifyIdToken({ idToken: authorization.slice(7), audience })
    .then(ticket => ticket.getPayload())
    .catch(() => { throw new PdmRevocationError(401, "pdm_revocation_caller_invalid"); });
  if (!payload || !["accounts.google.com", "https://accounts.google.com"].includes(payload.iss) ||
      payload.aud !== audience || payload.sub !== expectedSubject ||
      payload.email !== expectedEmail || payload.email_verified !== true) {
    throw new PdmRevocationError(403, "pdm_revocation_caller_denied");
  }
}


async function readReceipt(database: AsyncDatabaseClient, command: PdmRevocationCommand) {
  const row = await database.queryOne<{ receipt: unknown }>(`
    SELECT ai_pdm_core.read_principal_session_revocation_v1(
      :eventId,:operationId,:phase,:digest
    ) AS receipt
  `, command);
  return row?.receipt == null ? null : parsePdmRevocationReceipt(row.receipt, command);
}

async function verifySource(database: AsyncDatabaseClient, command: PdmRevocationCommand) {
  if (command.phase === "global_prepare") return;
  if (command.phase === "global_logout" || command.phase === "global_cancelled") {
    const current = await new JenfuAuthEpochRepository(database).readCanonicalPrincipalState(command.principalIds[0]);
    // Platform cancels only when the frozen epoch has drifted. Never clear a
    // barrier while our readback still observes that operation's baseline.
    const sourceReadable = command.phase === "global_cancelled"
      ? current.authEpoch > command.sourceEpoch
      : command.revokedBefore !== null && current.authEpoch >= command.sourceEpoch && current.revokedBefore !== null &&
        Date.parse(current.revokedBefore) >= Date.parse(command.revokedBefore);
    if (!sourceReadable) {
      throw new PdmRevocationError(409, "pdm_revocation_source_not_readable");
    }
    return;
  }
  // Only the authenticated relay may report the owner's terminal cancellation.
  // The database still requires the exact pending operation and scope.
  if (command.phase !== "published") return;

  const row = await database.queryOne<{ publication_version: string }>(`
    SELECT publication_version
    FROM orgmaster_contract.read_ai_pdm_session_publication_v1(:operationId,:publicationVersion)
  `, command);
  if (row?.publication_version !== command.publicationVersion) {
    throw new PdmRevocationError(409, "pdm_revocation_source_not_readable");
  }
}

export async function applyPdmSessionRevocation(database: AsyncDatabaseClient,
  command: PdmRevocationCommand, readback: boolean) {
  if (database.kind !== "postgres") throw new PdmRevocationError(503, "pdm_revocation_unavailable");
  return database.transaction(async snapshot => {
    await snapshot.execute("SET LOCAL statement_timeout = '10s'");
    await snapshot.execute("SET LOCAL lock_timeout = '5s'");
    const writesProjection = !readback && command.sourceApp === "orgmaster" &&
      process.env.PDM_SESSION_REVIEWER_AUTHORITY_ENABLED === "1";
    if (writesProjection) await lockReviewerProjection(snapshot);
    const prior = await readReceipt(snapshot, command);
    if (prior || readback) return prior;
    // DEV-057's publication sequence is a monotonic PostgreSQL bigint.
    if (command.sourceApp === "orgmaster" && ![command.baselineVersion, command.publicationVersion]
      .every(version => /^(?:0|[1-9]\d{0,18})$/u.test(version) && BigInt(version) <= 9223372036854775807n)) {
      throw new PdmRevocationError(400, "pdm_revocation_source_version_invalid");
    }
    await verifySource(snapshot, command);
    const operationHash = createHash("sha256").update(JSON.stringify([
      command.sourceApp, command.baselineVersion, command.publicationVersion, command.principalIds
    ])).digest("hex");
    const row = await snapshot.queryOne<{ receipt: unknown }>(`
      SELECT ai_pdm_core.apply_principal_session_revocation_v1(
        :eventId,:operationId,:phase,:digest,:operationHash,:principalIds,:sourceEpoch,:revokedBefore,
        :baselineVersion,:publicationVersion
      ) AS receipt
    `, { ...command, operationHash });
    if (writesProjection) {
      await updateReviewerAuthority(snapshot, command);
    }
    return parsePdmRevocationReceipt(row?.receipt, command);
  }, { isolationLevel: "read_committed", readOnly: readback });
}

export async function handlePdmSessionRevocation(request: Request, readback: boolean) {
  const headers = { "cache-control": "no-store" };
  if (!pdmSessionRevocationConfigured()) {
    return Response.json({ code: "pdm_revocation_disabled" }, { status: 503, headers });
  }
  try {
    await authenticatePdmSessionEvent(request);
    const command = parsePdmRevocationCommand(await readPdmRevocationJson(request, pdmRevocationBodyLimit));
    const database = getAsyncDatabaseClient();
    if (!readback && command.sourceApp === "orgmaster" && command.phase === "prepare" &&
        process.env.PDM_SESSION_REVIEWER_AUTHORITY_ENABLED === "1") {
      await initializeReviewerAuthority(database);
    }
    const receipt = await applyPdmSessionRevocation(database, command, readback);
    if (!receipt) return Response.json({ code: "pdm_revocation_event_not_found" }, { status: 404, headers });
    return Response.json(receipt, { headers });
  } catch (error) {
    if (error instanceof PdmRevocationError) {
      return Response.json({ code: error.code }, { status: error.status, headers });
    }
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return Response.json({ code: "pdm_revocation_conflict" }, { status: 409, headers });
    }
    return Response.json({ code: "pdm_revocation_unavailable" }, { status: 503, headers });
  }
}
