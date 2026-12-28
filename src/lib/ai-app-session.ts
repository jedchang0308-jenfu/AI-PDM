import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { getGoogleWorkspaceMfaTrustPolicy, getJenfuIdentityConfig } from "@/lib/auth-config";
import { issueSessionForPrincipalHandoff } from "@/lib/jenfu-principal-handoff-session-service";
import { parseJenfuPrincipalHandoff } from "@/lib/jenfu-principal-handoff";
import { hashJenfuPrincipalSessionId } from "@/lib/jenfu-principal-session-registry";
import { getPlatformSessionKeyRing } from "@/lib/platform-session-key-ring";
import { verifyJenfuPrincipalSession } from "@/lib/jenfu-principal-session";
import { aiOrigin } from "@/lib/ai-app-workload";
import { withVerifiedJenfuPrincipalRequest, type PrincipalRequestInput, type VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { principalPermissionSnapshotsEnabled } from "@/lib/principal-session-permission-snapshot";
import { AiAppError, AI_APP_VERSION, AI_APP_KEY, object, text } from "@/lib/ai-app-contract";

export function hashAiToken(token: string) { return createHash("sha256").update(`ai-app-v1:${token}`).digest("hex"); }
export function aiEnvironment() { return text(process.env.PDM_AI_ENVIRONMENT, 64); }
function expectedAiIssuer(verifiedIssuer: string) {
  if (aiEnvironment() === "local" && process.env.PORTAL_AI_ENVIRONMENT === "local") {
    // The shared signed local transport may represent the explicitly isolated
    // producer fixture's typed Principal. Native admission still verifies the
    // exact issuer/subject/Principal/Employee in the versioned source contract.
    // No local fixture issuer is accepted by a deployed runtime.
    aiOrigin("PDM_AI_ORIGIN");
    return text(verifiedIssuer, 2048);
  }
  return getJenfuIdentityConfig().identityIssuer;
}
export function nativeAiSessionInput(token: string, database: AsyncDatabaseClient): PrincipalRequestInput {
  const keyRing = getPlatformSessionKeyRing();
  const claims = verifyJenfuPrincipalSession(token, keyRing);
  return { token, database, keyRing,
    identityIssuer: expectedAiIssuer(claims.identityIssuer), trustPolicy: getGoogleWorkspaceMfaTrustPolicy() };
}
export async function lockAiConnection(db: AsyncDatabaseClient, connectionId: string, generation: number, exclusive = false) {
  if (!Number.isSafeInteger(generation) || generation < 1) throw new AiAppError("invalid_request");
  text(connectionId);
  await db.execute(`INSERT INTO ai_pdm_core.ai_app_connections(connection_id,generation,receipt_id)
    VALUES(:connectionId,:generation,:receiptId) ON CONFLICT DO NOTHING`, { connectionId, generation, receiptId: randomUUID() });
  const row = await db.queryOne<{ revoked_at: string | null; receipt_id: string }>(`
    SELECT revoked_at,receipt_id FROM ai_pdm_core.ai_app_connections
    WHERE connection_id=:connectionId AND generation=:generation FOR ${exclusive ? "UPDATE" : "SHARE"}`,
  { connectionId, generation });
  if (!row) throw new AiAppError("source_unavailable", 503);
  if (!exclusive && row.revoked_at) throw new AiAppError("connection_revoked", 401);
  return row;
}
export async function establishAiSession(database: AsyncDatabaseClient, raw: unknown) {
  if (!principalPermissionSnapshotsEnabled() || database.kind !== "postgres") throw new AiAppError("source_unavailable", 503);
  const proof = object(raw), principal = object(proof.principal), auth = object(proof.authentication);
  const loginSource = proof.loginSource;
  if (loginSource !== "portal" && loginSource !== "projed") throw new AiAppError("contract_mismatch", 409);
  const context = object(auth.context);
  if (proof.contractVersion !== AI_APP_VERSION || proof.appKey !== AI_APP_KEY || proof.environment !== aiEnvironment()) {
    throw new AiAppError("contract_mismatch", 409);
  }
  const now = new Date();
  const expiry = Date.parse(text(proof.expiresAt));
  if (!Number.isFinite(expiry) || expiry <= now.getTime()) throw new AiAppError("session_expired", 401);
  // Adapt verified facts; parse the normal handoff instead of synthesizing
  // provider, email, factor or assurance from a tool label.
  const handoff = parseJenfuPrincipalHandoff({ contractVersion: "jenfu.sso-handoff.v2",
    issuer: "ai-platform-verified", audience: "ai-pdm", identity: principal,
    authentication: { authenticatedAt: auth.authenticatedAt, assuranceLevel: auth.assuranceLevel,
      email: context.email, emailVerified: context.emailVerified, signInProvider: context.signInProvider,
      secondFactor: context.secondFactor },
    authState: { authEpoch: proof.authEpoch, revokedBefore: null },
    sourceSessionExpiresAt: new Date(expiry).toISOString(), issuedAt: now.toISOString(),
    expiresAt: new Date(Math.min(expiry, now.getTime() + 60_000)).toISOString()
  }, "ai-platform-verified");
  const connectionId = text(proof.connectionId), generation = Number(proof.connectionGeneration);
  return database.transaction(async db => {
    await lockAiConnection(db, connectionId, generation);
    const native = await issueSessionForPrincipalHandoff({ handoff, database: db, verifiedAiLoginSource: loginSource,
      expectedIdentityIssuer: expectedAiIssuer(handoff.identity.identityIssuer),
      keyRing: getPlatformSessionKeyRing(), trustPolicy: getGoogleWorkspaceMfaTrustPolicy() });
    const nativeHash = hashJenfuPrincipalSessionId(native.claims.sessionId);
    const row = await db.queryOne<{ permission_snapshot: { sourceVersion: string; catalogVersion: string } }>(`
      SELECT permission_snapshot FROM ai_pdm_core.principal_session_records
      WHERE principal_id=:principalId AND session_id_hash=:nativeHash`, { principalId: native.claims.principalId, nativeHash });
    if (!row?.permission_snapshot?.sourceVersion) throw new AiAppError("source_unavailable", 503);
    const authorizationVersion = `${row.permission_snapshot.sourceVersion}:${row.permission_snapshot.catalogVersion}`;
    const token = randomBytes(32).toString("base64url");
    if (native.claims.expiresAt === null) throw new AiAppError("source_unavailable", 503);
    const expiresAt = new Date(Math.min(expiry, native.claims.expiresAt * 1000)).toISOString();
    await db.execute(`INSERT INTO ai_pdm_core.ai_app_sessions
      (token_hash,connection_id,generation,environment,principal_id,native_session_hash,native_token,expires_at,authorization_version)
      VALUES(:tokenHash,:connectionId,:generation,:environment,:principalId,:nativeHash,:nativeToken,:expiresAt,:authorizationVersion)`,
    { tokenHash: hashAiToken(token), connectionId, generation, environment: aiEnvironment(),
      principalId: native.claims.principalId, nativeHash, nativeToken: native.token, expiresAt, authorizationVersion });
    return { contractVersion: AI_APP_VERSION, appKey: AI_APP_KEY, sessionToken: token, expiresAt, authorizationVersion };
  }, { isolationLevel: "serializable" });
}
export type AiSession = { principal_id: string; native_token: string; authorization_version: string;
  connection_id: string; generation: number; token_hash: string; environment: string; expires_at: string };
export async function withAiSession<T>(database: AsyncDatabaseClient, token: string,
  run: (db: AsyncDatabaseClient, session: AiSession, input: PrincipalRequestInput, verified: VerifiedPrincipalRequest) => Promise<T>,
  isolationLevel: "read_committed" | "repeatable_read" | "serializable" = "serializable") {
  if (!principalPermissionSnapshotsEnabled() || !/^[A-Za-z0-9_-]{43}$/u.test(token)) throw new AiAppError("unauthenticated", 401);
  return database.transaction(async db => {
    const session = await db.queryOne<AiSession>(`SELECT * FROM ai_pdm_core.ai_app_sessions WHERE token_hash=:tokenHash`,
      { tokenHash: hashAiToken(token) });
    if (!session || session.environment !== aiEnvironment()) throw new AiAppError("unauthenticated", 401);
    if (Date.parse(session.expires_at) <= Date.now()) throw new AiAppError("session_expired", 401);
    await lockAiConnection(db, session.connection_id, Number(session.generation));
    const input = nativeAiSessionInput(session.native_token, db);
    return withVerifiedJenfuPrincipalRequest(input, (snapshot, verified) => run(snapshot, session, input, verified),
      { readOnly: false, isolationLevel });
  }, { isolationLevel, retrySerialization: false });
}
/** No delivery lock while loading bytes. Native downloads may append a storage
 * audit in the pinned transaction. Ordinary queries stay database read-only. */
export async function withAiReadSession<T>(database: AsyncDatabaseClient, token: string,
  run: (db: AsyncDatabaseClient, session: AiSession, input: PrincipalRequestInput, verified: VerifiedPrincipalRequest) => Promise<T>,
  kind: "query" | "attachment" = "query") {
  if (!principalPermissionSnapshotsEnabled() || !/^[A-Za-z0-9_-]{43}$/u.test(token)) throw new AiAppError("unauthenticated",401);
  return database.transaction(async db=>{
    const session=await db.queryOne<AiSession>("SELECT * FROM ai_pdm_core.ai_app_sessions WHERE token_hash=:hash",{hash:hashAiToken(token)});
    if(!session || session.environment!==aiEnvironment()) throw new AiAppError("unauthenticated",401);
    if(Date.parse(session.expires_at)<=Date.now()) throw new AiAppError("session_expired",401);
    const connection=await db.queryOne<{revoked_at:string|null}>("SELECT revoked_at FROM ai_pdm_core.ai_app_connections WHERE connection_id=:id AND generation=:generation",{id:session.connection_id,generation:session.generation});
    if(!connection || connection.revoked_at)throw new AiAppError("connection_revoked",401);
    const input=nativeAiSessionInput(session.native_token,db);
    return withVerifiedJenfuPrincipalRequest(input,(snapshot,verified)=>run(snapshot,session,input,verified),{readOnly:true,isolationLevel:"repeatable_read"});
  },{readOnly:kind==="query",isolationLevel:"repeatable_read",retrySerialization:false});
}
export async function revokeAiConnection(database: AsyncDatabaseClient, connectionId: string, generation: number) {
  return database.transaction(async db => {
    const row = await lockAiConnection(db, connectionId, generation, true);
    await db.execute(`UPDATE ai_pdm_core.ai_app_connections SET revoked_at=COALESCE(revoked_at,clock_timestamp())
      WHERE connection_id=:connectionId AND generation=:generation`, { connectionId, generation });
    await db.execute(`UPDATE ai_pdm_core.principal_session_records native
      SET revoked_at=COALESCE(native.revoked_at,clock_timestamp()),revoke_reason='ai_connection_revoked'
      FROM ai_pdm_core.ai_app_sessions delegated WHERE delegated.connection_id=:connectionId
      AND delegated.generation=:generation AND native.principal_id=delegated.principal_id
      AND native.session_id_hash=delegated.native_session_hash`, { connectionId, generation });
    return { contractVersion: AI_APP_VERSION, appKey: AI_APP_KEY, connectionId, connectionGeneration: generation,
      state: "revoked", receiptId: row.receipt_id };
  }, { isolationLevel: "read_committed" });
}
