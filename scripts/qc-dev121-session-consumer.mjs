/** Import from a dedicated one-process, one-database DEV-015 integration test.
 * The caller owns the synthetic cluster. No bearer material leaves this closure. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import path from "node:path";
import pg from "pg";
import { getAsyncDatabaseClient, closeAsyncDatabaseClient } from "@/lib/db-async-provider";
import { getGoogleWorkspaceMfaTrustPolicy } from "@/lib/auth-config";
import { getPlatformSessionKeyRing } from "@/lib/platform-session-key-ring";
import { JenfuAuthEpochRepository } from "@/lib/jenfu-auth-epoch-repository";
import { issueSessionForPrincipalHandoff } from "@/lib/jenfu-principal-handoff-session-service";
import { hashJenfuPrincipalSessionId, JenfuPrincipalSessionRegistry } from "@/lib/jenfu-principal-session-registry";
import { withVerifiedJenfuPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import {
  principalJobInitiatorFromVerifiedRequest,
  requirePrincipalJobPermissions,
} from "@/lib/principal-job-authority";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { GET as me } from "@/app/api/auth/me/route";
import { GET as permissions } from "@/app/api/numbering/permissions/route";
import { POST as revoke } from "@/app/api/account/sessions/[sessionId]/revoke/route";

export async function openPdmConsumer({ port, database, pgdir, identity, user = "dev122_runtime" }) {
  assert.ok(!process.env.K_SERVICE && !process.env.K_REVISION && !process.env.FUNCTION_TARGET);
  assert.ok(path.isAbsolute(pgdir) && Number.isInteger(port) && port > 1024 && port <= 65535 && port !== 5432);
  assert.match(database, /^[A-Za-z0-9_-]+$/u);
  assert.match(user, /^[A-Za-z0-9_-]+$/u);
  assert.equal(identity.identityIssuer, "https://securetoken.google.com/isolated-native-project");
  const probe = new pg.Client({ host: "127.0.0.1", port, database, user: "postgres" });
  try {
    await probe.connect();
    const target = (await probe.query("show data_directory")).rows[0];
    assert.equal(path.resolve(target.data_directory), path.resolve(pgdir));
  } finally {
    await probe.end();
  }
  const origin = "http://127.0.0.1";
  const sessions = new WeakMap();
  Object.assign(process.env, {
    PDM_PUBLIC_BASE_URL: origin,
    PDM_AUTH_MODE: "firebase_bff",
    PDM_JENFU_PLATFORM_AUTH_MODE: "on",
    PDM_JENFU_ENTITLEMENT_MODE: "enforce",
    PDM_SESSION_REVOCATION_ENABLED: "1",
    PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED: "1",
    PDM_DB_PROVIDER: "postgres",
    DEV010_N2_DATABASE_BOUNDARY: "required",
    PDM_POSTGRES_URL: "postgresql://" + user + "@127.0.0.1:" + port + "/" + database,
    PDM_SESSION_ISSUER: "urn:pdm:dev121-isolated",
    PDM_SESSION_AUDIENCE: "ai-pdm",
    PDM_SESSION_CURRENT_KEY_ID: "isolated",
    PDM_SESSION_CURRENT_SECRET: randomBytes(32).toString("hex"),
    JENFU_FIREBASE_PROJECT_ID: "isolated-native-project",
    PDM_FIREBASE_PROJECT_ID: "isolated-native-project",
    JENFU_IDENTITY_ISSUER: identity.identityIssuer,
    JENFU_IDENTITY_AUDIENCE: "isolated-native-project",
  });
  const db = getAsyncDatabaseClient();
  const keyRing = getPlatformSessionKeyRing();
  const trustPolicy = getGoogleWorkspaceMfaTrustPolicy();
  const registry = new JenfuPrincipalSessionRegistry(db);
  const verify = (token, fn) =>
    withVerifiedJenfuPrincipalRequest(
      {
        token,
        keyRing,
        trustPolicy,
        identityIssuer: identity.identityIssuer,
        database: db,
      },
      fn,
      { readOnly: true },
    );
  async function login(handoff) {
    const authState =
      handoff?.authState ??
      (await new JenfuAuthEpochRepository(db).readCanonicalPrincipalState(identity.principalId));
    const now = Date.now();
    const { token, claims } = await issueSessionForPrincipalHandoff({
      database: db,
      keyRing,
      expectedIdentityIssuer: identity.identityIssuer,
      trustPolicy,
      handoff: handoff ?? {
        identity,
        authState,
        authentication: {
          authenticatedAt: new Date(now).toISOString(),
          email: "fixture@example.invalid",
          signInProvider: "google.com",
          emailVerified: true,
          assuranceLevel: "aal1",
          secondFactor: null,
        },
        expiresAt: new Date(now + 60000).toISOString(),
        sourceSessionExpiresAt: new Date(now + 3600000).toISOString(),
      },
    });
    const initiator = await verify(token, async (_tx, verified) =>
      principalJobInitiatorFromVerifiedRequest(verified),
    );
    const handle = {
      async revokeOther(otherLogin) {
        const sessionId = sessions.get(otherLogin);
        assert.ok(sessionId, "Expected a login from this disposable consumer");
        const request = new Request(origin + "/api/account/sessions/" + sessionId + "/revoke", {
          method: "POST",
          headers: { origin, cookie: "__session=" + token, "content-type": "application/json" },
          body: JSON.stringify({ reason: "DEV-121 isolated session termination" }),
        });
        return (await revoke(request, { params: Promise.resolve({ sessionId }) })).status;
      },
      async snapshot() {
        const snapshot = (await registry.readPermissions(claims, false))?.permissions;
        return snapshot
          ? {
              sourceVersion: snapshot.sourceVersion,
              assignmentVersion: snapshot.assignmentVersion,
              catalogVersion: snapshot.catalogVersion,
            }
          : null;
      },
      async api() {
        const headers = { cookie: "__session=" + token, "x-pdm-shell": "1" };
        const account = await me(new Request("http://127.0.0.1/api/auth/me", { headers }));
        const projection = await permissions(
          new Request("http://127.0.0.1/api/numbering/permissions", { headers }),
        );
        const body = await projection.json();
        const shell = (await account.json()).shell;
        if (account.ok && projection.ok) {
          assert.deepEqual(shell.permissions.pages, body.pages);
          assert.deepEqual(shell.permissions.actions, body.actions);
        }
        return { me: account.status, permissions: projection.status, actions: body.actions, pages: body.pages };
      },
      evaluate: (operations) =>
        verify(token, async (tx, verified) =>
          (await evaluatePrincipalWorkspacePermissionsInSnapshot(tx, verified, operations)).map((d) => d.allowed),
        ),
      async job(operations, resource = {}) {
        assert.ok(operations.length);
        try {
          await db.transaction((tx) => requirePrincipalJobPermissions(tx, initiator, operations, resource));
          return 200;
        } catch (error) {
          if (error.status === 403 || error.status === 503) return error.status;
          throw error;
        }
      },
      logout: () => registry.revoke(claims, "logout"),
    };
    sessions.set(handle, hashJenfuPrincipalSessionId(claims.sessionId));
    return handle;
  }
  return { login, close: closeAsyncDatabaseClient };
}
