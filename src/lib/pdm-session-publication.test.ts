import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import { middleware } from "@/middleware";
import { digestPdmPublication, parsePdmPublicationCommand, parsePdmPublicationReceipt,
  pdmPublicationVersion, pdmPublicationReceiptVersion, type PdmPublicationPayload } from "@/lib/pdm-session-publication-contract";
import { applyPdmSessionPublication, handlePdmSessionPublication } from "@/lib/pdm-session-publication";
import { parsePdmRevocationCommand } from "@/lib/pdm-session-revocation-contract";
const mocks = vi.hoisted(() => ({ verify: vi.fn(), database: vi.fn() }));
vi.mock("google-auth-library", () => ({ OAuth2Client: class { verifyIdToken = mocks.verify; } }));
vi.mock("@/lib/db-async-provider", () => ({ getAsyncDatabaseClient: mocks.database }));
const payload: PdmPublicationPayload = { contractVersion: pdmPublicationVersion,
  targetApp: "ai-pdm", sourceApp: "orgmaster", eventId: randomUUID(), operationId: randomUUID(),
  principalIds: ["principal-1"], phase: "published", baselineVersion: "3", publicationVersion: "4",
  revokedBefore: null, sourceEpoch: null };
const command = { ...payload, digest: digestPdmPublication(payload) };
const receipt = { contractVersion: pdmPublicationReceiptVersion, eventId: command.eventId,
  operationId: command.operationId, phase: command.phase, digest: command.digest,
  receiptId: randomUUID(), appliedAt: "2026-12-11T00:00:00.000Z", sessionsPreserved: true };
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
it("strictly distinguishes publication commands and receipts from actual revocation", () => {
  expect(parsePdmPublicationCommand(command)).toEqual(command);
  expect(() => parsePdmRevocationCommand(command)).toThrow();
  expect(() => parsePdmPublicationCommand({ ...command, contractVersion: "jenfu.pdm-session-revocation.v1" })).toThrow();
  expect(() => parsePdmPublicationCommand({ ...command, sourceApp: "platform", phase: "global_logout" })).toThrow();
  expect(() => parsePdmPublicationCommand({ ...command, digest: "a".repeat(64) })).toThrow();
  expect(() => parsePdmPublicationCommand({ ...command, unexpected: true })).toThrow();
  expect(() => parsePdmPublicationReceipt({ ...receipt, sessionsPreserved: false }, command)).toThrow();
  expect(() => parsePdmPublicationReceipt({ ...receipt, contractVersion: "ai-pdm.session-revocation-receipt.v1" }, command)).toThrow();
});
it("writes only a publication after owner readback, then reuses the exact durable receipt", async () => {
  const queryOne = vi.fn().mockResolvedValueOnce({ receipt: null })
    .mockResolvedValueOnce({ publication_version: "4" }).mockResolvedValueOnce({ receipt });
  const client = { kind: "postgres", execute: vi.fn(), queryOne };
  const database = { ...client, transaction: vi.fn(async (run: (snapshot: typeof client) => Promise<unknown>) => run(client)) } as unknown as AsyncDatabaseClient;
  expect(await applyPdmSessionPublication(database, command, false)).toEqual(receipt);
  expect(queryOne.mock.calls[1][0]).toContain("orgmaster_contract.read_ai_pdm_session_publication_v1");
  expect(queryOne.mock.calls[2][0]).toContain("apply_principal_session_publication_v2");
  expect(JSON.stringify(queryOne.mock.calls)).not.toContain("apply_principal_session_revocation_v1");
  queryOne.mockReset().mockResolvedValueOnce({ receipt });
  expect(await applyPdmSessionPublication(database, command, false)).toEqual(receipt);
  expect(queryOne).toHaveBeenCalledTimes(1);
});
it("does not acknowledge a publication whose owner source is unreadable", async () => {
  const queryOne = vi.fn().mockResolvedValue({ receipt: null });
  const client = { kind: "postgres", execute: vi.fn(), queryOne };
  const database = { ...client, transaction: async (run: (snapshot: typeof client) => Promise<unknown>) => run(client) } as unknown as AsyncDatabaseClient;
  await expect(applyPdmSessionPublication(database, command, false)).rejects.toMatchObject({ code: "pdm_publication_source_not_readable" });
  expect(queryOne).toHaveBeenCalledTimes(2);
});
it("allows only the mounted v2 production route before authenticating its caller", async () => {
  vi.stubEnv("PDM_PRODUCTION_SLICE_MODE", "official-numbering-draft");
  vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED", "1");
  vi.stubEnv("PDM_SESSION_REVOCATION_AUDIENCE", "https://pdm.example.test");
  vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_SUBJECT", "12345");
  vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_EMAIL", "platform@example.iam.gserviceaccount.com");
  const request = new NextRequest("https://pdm.example.test/api/internal/pdm-session-publication/v2", { method: "POST" });
  expect(middleware(request).headers.get("x-middleware-next")).toBe("1");
  expect((await handlePdmSessionPublication(request, false)).status).toBe(401);
  expect(mocks.database).not.toHaveBeenCalled();
  expect(middleware(new NextRequest(request.url + "/extra", { method: "POST" })).status).toBe(403);
});

it("keeps cancellation on the native exact-operation fence without a publication source claim", async () => {
  const cancelPayload = { ...payload, phase: "cancelled" as const };
  const cancel = { ...cancelPayload, digest: digestPdmPublication(cancelPayload) };
  const cancelReceipt = { ...receipt, phase: cancel.phase, digest: cancel.digest };
  const queryOne = vi.fn().mockResolvedValueOnce({ receipt: null }).mockResolvedValueOnce({ receipt: cancelReceipt });
  const client = { kind: "postgres", execute: vi.fn(), queryOne };
  const database = { ...client, transaction: async (run: (snapshot: typeof client) => Promise<unknown>) => run(client) } as unknown as AsyncDatabaseClient;
  expect(await applyPdmSessionPublication(database, cancel, false)).toEqual(cancelReceipt);
  expect(queryOne).toHaveBeenCalledTimes(2);
  expect(queryOne.mock.calls[1][0]).toContain("apply_principal_session_publication_v2");
  expect(JSON.stringify(queryOne.mock.calls)).not.toContain("orgmaster_contract");
});
it("never acknowledges a mismatched native issuance fence as published", async () => {
  vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED", "1");
  vi.stubEnv("PDM_SESSION_REVOCATION_AUDIENCE", "https://pdm.example.test");
  vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_SUBJECT", "12345");
  vi.stubEnv("PDM_SESSION_REVOCATION_PLATFORM_EMAIL", "platform@example.iam.gserviceaccount.com");
  mocks.verify.mockResolvedValue({ getPayload: () => ({ iss: "https://accounts.google.com", aud: "https://pdm.example.test",
    sub: "12345", email: "platform@example.iam.gserviceaccount.com", email_verified: true }) });
  const queryOne = vi.fn().mockResolvedValueOnce({ receipt: null }).mockResolvedValueOnce({ publication_version: "4" })
    .mockRejectedValueOnce(Object.assign(new Error("AIPDM_SESSION_PUBLICATION_CONFLICT"), { code: "23505" }));
  const client = { kind: "postgres", execute: vi.fn(), queryOne };
  mocks.database.mockReturnValue({ ...client, transaction: async (run: (snapshot: typeof client) => Promise<unknown>) => run(client) });
  const response = await handlePdmSessionPublication(new Request("https://pdm.example.test/api/internal/pdm-session-publication/v2", {
    method: "POST", headers: { authorization: "Bearer workload-token", "content-type": "application/json" }, body: JSON.stringify(command)
  }), false);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ code: "pdm_publication_conflict" });
  expect(queryOne).toHaveBeenCalledTimes(3);
});
