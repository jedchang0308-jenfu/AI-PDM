import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import { aiFailure, aiJson, AiAppError, boundedBody, envelope, text, uuid } from "@/lib/ai-app-contract";
import { authenticateAiWorkload, exchangeAiHandoff } from "@/lib/ai-app-workload";
import { establishAiSession, revokeAiConnection, withAiSession } from "@/lib/ai-app-session";
import { describeAiApp, invokeAiSession, readbackAiOperation } from "@/lib/ai-app-service";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import { JenfuEntitlementRepositoryError } from "@/lib/repositories/jenfu-entitlement-repository";
import { findAiOperation } from "@/lib/ai-upload-transport";
import { JenfuPrincipalAdmissionError } from "@/lib/jenfu-principal-admission-repository";
import { JenfuPrincipalAccountError } from "@/lib/jenfu-principal-account-repository";

export async function handleAiApp(request: Request, action: "sessions" | "describe" | "invoke" | "invoke-checked" | "readback" | "revoke") {
  let operationId: string | undefined;
  let stage = "request";
  try {
    if (process.env.PDM_AI_ENABLED !== "1") throw new AiAppError("not_onboarded", 503);
    const payload = request.method === "GET" ? undefined : await boundedBody(request);
    envelope(request, payload?.value);
    await authenticateAiWorkload(request, payload?.rawBody ?? "");
    stage = "native_database";
    const db = getAsyncDatabaseClient();
    if (db.kind !== "postgres") throw new AiAppError("source_unavailable", 503);
    const body = payload?.value ?? {};
    if (action === "sessions") {
      stage = "handoff_exchange";
      const proof = await exchangeAiHandoff(text(body.handoffCode, 4096));
      stage = "native_session_issuance";
      return aiJson(await establishAiSession(db, proof));
    }
    if (action === "revoke") return aiJson(await revokeAiConnection(db, text(body.connectionId), Number(body.connectionGeneration)));
    const suppliedToken = request.headers.get("x-jenfu-ai-session");
    if (!suppliedToken) throw new AiAppError("unauthenticated", 401);
    const token = text(suppliedToken, 512);
    const operation = action === "invoke" ? findAiOperation(text(body.operation, 512)) : null;
    const checked = action === "invoke-checked";
    if ((checked || operation?.kind === "command") && typeof body.operationId === "string" && uuid.test(body.operationId)) operationId = body.operationId;
    stage = "native_operation";
    if (checked || action === "invoke") return aiJson(await invokeAiSession(db,token,body,checked));
    return aiJson(await withAiSession(db, token, async (snapshot, session, _principal, verified) => {
      if (action === "describe") return describeAiApp(snapshot, verified);
      if (action === "readback") return readbackAiOperation(snapshot, session, verified, body);
      throw new AiAppError("invalid_request");
    }));
  } catch (error) {
    if (process.env.PDM_AI_LOCAL_DIAGNOSTICS === "1" && process.env.PORTAL_AI_ENVIRONMENT === "local" &&
      process.env.NODE_ENV === "development" && !process.env.K_SERVICE && !process.env.K_REVISION) {
      const candidate = error && typeof error === "object" && "code" in error ? error.code
        : error instanceof Error ? error.message : "unknown";
      const code = typeof candidate === "string" && /^[A-Za-z0-9_]{1,96}$/u.test(candidate) ? candidate : "unclassified";
      console.error(JSON.stringify({ diagnostic: "dev134_ai_boundary", action, stage, code }));
    }
    if (operationId && (!(error instanceof AiAppError) && !(error instanceof JenfuPrincipalRequestError) && !(error instanceof JenfuEntitlementRepositoryError)
      || error instanceof AiAppError && error.status >= 500)) return aiFailure(new AiAppError("operation_unknown", 409), request, operationId);
    if (error instanceof JenfuPrincipalAdmissionError) return aiFailure(new AiAppError(
      error.code === "principal_directory_unavailable" ? "source_unavailable" : error.code === "auth_contract_mismatch" ? "contract_mismatch" : "identity_unmapped",
      error.code === "principal_directory_unavailable" ? 503 : error.code === "auth_contract_mismatch" ? 409 : 403), request);
    if (error instanceof JenfuPrincipalAccountError) return aiFailure(new AiAppError(
      error.code === "principal_account_unavailable" ? "source_unavailable" : error.code === "principal_account_inactive" ? "unauthenticated"
        : error.code === "principal_account_unauthorized" ? "forbidden" : "identity_unmapped",
      error.code === "principal_account_unavailable" ? 503 : error.code === "principal_account_inactive" ? 401 : 403), request);
    if (action === "sessions" && error instanceof Error && ["HANDOFF_INVALID", "HANDOFF_FACTOR_INVALID", "HANDOFF_EXPIRED", "STALE_HANDOFF"].includes(error.message)) {
      return aiFailure(new AiAppError(error.message === "HANDOFF_EXPIRED" ? "session_expired" : error.message === "STALE_HANDOFF" ? "connection_revoked" : "reauthentication_required", 401), request);
    }
    if (error instanceof JenfuPrincipalRequestError) return aiFailure(new AiAppError(
      error.code === "principal_dependency_unavailable" ? "source_unavailable" : "unauthenticated",
      error.code === "principal_dependency_unavailable" ? 503 : 401), request);
    if (error instanceof JenfuEntitlementRepositoryError) return aiFailure(new AiAppError(
      error.code.includes("unavailable") ? "source_unavailable" : "forbidden", error.code.includes("unavailable") ? 503 : 403), request);
    return aiFailure(error, request);
  }
}
