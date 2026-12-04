import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import {
  digestPdmRevocation, parsePdmRevocationCommand, pdmRevocationReceiptVersion, pdmRevocationVersion,
  type PdmRevocationPayload
} from "@/lib/pdm-session-revocation-contract";
import { applyPdmSessionRevocation, handlePdmSessionRevocation } from "@/lib/pdm-session-revocation";
import { middleware } from "@/middleware";
import { POST as reviewerBootstrap } from "@/app/api/internal/pdm-session-revocation/v1/reviewer-bootstrap/route";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), database: vi.fn() }));
vi.mock("google-auth-library", () => ({ OAuth2Client: class { verifyIdToken = mocks.verify; } }));
vi.mock("@/lib/db-async-provider", () => ({ getAsyncDatabaseClient: mocks.database }));

const payload = {
  contractVersion: pdmRevocationVersion, targetApp: "ai-pdm", sourceApp: "orgmaster",
  eventId: randomUUID(), operationId: randomUUID(), principalIds: ["principal-1"],
  phase: "published", baselineVersion: "3", publicationVersion: "4", revokedBefore: null, sourceEpoch: null
} satisfies PdmRevocationPayload;
const command = { ...payload, digest: digestPdmRevocation(payload) };
const receipt = {
  contractVersion: pdmRevocationReceiptVersion, eventId: command.eventId, operationId: command.operationId,
  phase: command.phase, digest: command.digest, receiptId: randomUUID(), appliedAt: "2026-11-14T00:00:00.000Z"
};

it("accepts the exact local relay before reading its typed command and preserves receipt readback", async () => {
  const directory = mkdtempSync(join(tmpdir(), "pdm-local-relay-"));
  try {
    const token = "r".repeat(43), file = join(directory, "relay.json");
    writeFileSync(file, JSON.stringify({ contractVersion: "jenfu.local-host-relay.v1", bindings: [{
      sourceApp: "platform", sourceOrigin: "http://localhost:12000", targetApp: "ai-pdm",
      targetOrigin: "http://localhost:12020", path: "/api/internal/pdm-session-revocation/v1/readback",
      tokenHash: createHash("sha256").update(token).digest("hex")
    }] }));
    for (const [key, value] of Object.entries({
      NODE_ENV: "development", PDM_LOCAL_HOST_MODE: "integrated", JENFU_LOCAL_HOST_MODE: "integrated",
      JENFU_LOCAL_HOST_RELAY_FILE: file, PDM_PUBLIC_BASE_URL: "http://localhost:12020",
      PDM_DB_PROVIDER: "postgres", PDM_POSTGRES_URL: "postgresql://runtime:local@127.0.0.1:55432/jenfu_local_relay",
      PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED: "1", PDM_SESSION_REVOCATION_ENABLED: "1"
    })) vi.stubEnv(key, value);
    const { database, queryOne } = fixture();
    mocks.database.mockReturnValue(database);
    queryOne.mockResolvedValue({ receipt });
    const send = (bearer: string, path = "/readback", host = "localhost:12020") =>
      handlePdmSessionRevocation(new Request("http://localhost:12020/api/internal/pdm-session-revocation/v1" + path,
        { method: "POST", headers: { host, authorization: "Bearer " + bearer,
          "x-jenfu-local-relay": "jenfu.local-host-relay.v1", "content-type": "application/json" },
          body: JSON.stringify(command) }), true);
    expect((await send(token)).status).toBe(200);
    expect(mocks.verify).not.toHaveBeenCalled();
    queryOne.mockClear();
    expect((await send("x".repeat(43))).status).toBe(401);
    expect((await send(token, "")).status).toBe(401);
    expect((await send(token, "/readback", "external.example")).status).toBe(401);
    expect(queryOne).not.toHaveBeenCalled();
    vi.stubEnv("K_SERVICE", "ai-pdm-prod");
    expect((await send(token)).status).toBe(503);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

function fixture() {
  const queryOne = vi.fn<(sql: string) => Promise<unknown>>();
  const client = { kind: "postgres", queryOne, execute: vi.fn() };
  const transaction = vi.fn(async (run: (snapshot: unknown) => Promise<unknown>) => run(client));
  return { queryOne, transaction, database: { ...client, transaction } as unknown as AsyncDatabaseClient };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("PDM Platform revocation", () => {
  const global = {
    ...payload, sourceApp: "platform", baselineVersion: null, publicationVersion: null,
    phase: "global_prepare", sourceEpoch: 7, revokedBefore: null
  } as const;
  const wire = (input: PdmRevocationPayload) => parsePdmRevocationCommand({ ...input, digest: digestPdmRevocation(input) });

  it("passes the production write allowlist before denying an unauthenticated reviewer bootstrap", async () => {
    vi.stubEnv("PDM_PRODUCTION_SLICE_MODE", "official-numbering-draft");
    vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED", "1");
    vi.stubEnv("PDM_SESSION_REVIEWER_AUTHORITY_ENABLED", "1");
    vi.stubEnv("PDM_SESSION_REVOCATION_AUDIENCE", "https://pdm.example.test");
    vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_SUBJECT", "12345");
    vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_EMAIL", "platform@example.iam.gserviceaccount.com");
    const request = new NextRequest("https://pdm.example.test/api/internal/pdm-session-revocation/v1/reviewer-bootstrap",
      { method: "POST" });
    expect(middleware(request).headers.get("x-middleware-next")).toBe("1");
    expect((await reviewerBootstrap(request)).status).toBe(401);
    expect(mocks.database).not.toHaveBeenCalled();
    expect(middleware(new NextRequest(new URL(`${request.url}/extra`), { method: "POST" })).status).toBe(403);
  });

  it("prepares locally without waiting for the central epoch change", async () => {
    const { database, queryOne } = fixture();
    const prepare = wire(global);
    const preparedReceipt = { ...receipt, phase: prepare.phase, digest: prepare.digest };
    queryOne.mockResolvedValueOnce({ receipt: null }).mockResolvedValueOnce({ receipt: preparedReceipt });
    await expect(applyPdmSessionRevocation(database, prepare, false)).resolves.toEqual(preparedReceipt);
    expect(queryOne).toHaveBeenCalledTimes(2);
    expect(queryOne.mock.calls[1][0]).toContain("ai_pdm_core.apply_principal_session_revocation_v1");
  });

  it.each(["global_logout", "global_cancelled"] as const)(
    "keeps the barrier on unreadable %s and returns the durable receipt after source recovery",
    async phase => {
      const { database, queryOne } = fixture();
      const cutoff = "2026-11-14T00:00:00.000Z";
      const terminal = phase === "global_logout"
        ? wire({ ...global, phase, sourceEpoch: 8, revokedBefore: cutoff })
        : wire({ ...global, phase });
      const terminalReceipt = { ...receipt, phase, digest: terminal.digest };
      queryOne.mockResolvedValueOnce({ receipt: null })
        .mockResolvedValueOnce({ principal_id: "principal-1", auth_epoch: 7, revoked_before: null });
      await expect(applyPdmSessionRevocation(database, terminal, false))
        .rejects.toMatchObject({ status: 409, code: "pdm_revocation_source_not_readable" });
      expect(queryOne).toHaveBeenCalledTimes(2);
      expect(queryOne.mock.calls[1][0]).toContain("platform_contract.read_principal_auth_state_v3");
      queryOne.mockReset().mockResolvedValueOnce({ receipt: null })
        .mockResolvedValueOnce({ principal_id: "principal-1", auth_epoch: 8, revoked_before: cutoff })
        .mockResolvedValueOnce({ receipt: terminalReceipt });
      await expect(applyPdmSessionRevocation(database, terminal, false)).resolves.toEqual(terminalReceipt);
      queryOne.mockReset().mockResolvedValueOnce({ receipt: terminalReceipt });
      await expect(applyPdmSessionRevocation(database, terminal, true)).resolves.toEqual(terminalReceipt);
      expect(queryOne).toHaveBeenCalledOnce();
    }
  );

  it("requires publication readback before attempting to release the barrier", async () => {
    const { database, queryOne } = fixture();
    queryOne.mockResolvedValueOnce({ receipt: null }).mockResolvedValueOnce(null);
    await expect(applyPdmSessionRevocation(database, command, false))
      .rejects.toMatchObject({ status: 409, code: "pdm_revocation_source_not_readable" });
    expect(queryOne).toHaveBeenCalledTimes(2);
    expect(queryOne.mock.calls[1][0]).toContain("orgmaster_contract.read_ai_pdm_session_publication_v1");
    queryOne.mockReset().mockResolvedValueOnce({ receipt: null })
      .mockResolvedValueOnce({ publication_version: "4" }).mockResolvedValueOnce({ receipt });
    await expect(applyPdmSessionRevocation(database, command, false)).resolves.toEqual(receipt);
    expect(queryOne.mock.calls[2][0]).toContain("ai_pdm_core.apply_principal_session_revocation_v1");
  });

  it("reads matching durable receipts without contacting the producer", async () => {
    const { database, queryOne, transaction } = fixture();
    queryOne.mockResolvedValue({ receipt });
    await expect(applyPdmSessionRevocation(database, command, true)).resolves.toEqual(receipt);
    expect(queryOne).toHaveBeenCalledOnce();
    expect(transaction.mock.calls[0]?.[0]).toBeTypeOf("function");
  });

  it("rejects an OIDC workload with the wrong subject before database access", async () => {
    vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED", "1");
    vi.stubEnv("PDM_SESSION_REVOCATION_AUDIENCE", "https://pdm.example.test");
    vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_SUBJECT", "12345");
    vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_EMAIL", "platform@example.iam.gserviceaccount.com");
    mocks.verify.mockResolvedValue({ getPayload: () => ({
      iss: "https://accounts.google.com", aud: "https://pdm.example.test", sub: "67890",
      email: "platform@example.iam.gserviceaccount.com", email_verified: true
    }) });
    const response = await handlePdmSessionRevocation(new Request("https://pdm.example.test", {
      method: "POST", headers: { authorization: "Bearer synthetic.token", "content-type": "application/json" },
      body: JSON.stringify(command)
    }), false);
    expect(response.status).toBe(403);
    expect(mocks.database).not.toHaveBeenCalled();
  });
});
