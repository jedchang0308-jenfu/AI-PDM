import { describe, expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
vi.mock("@/lib/principal-recognition-capability", () => ({
  requireRecognitionJobAuthority: vi.fn(async () => true),
  requireRecognitionImpactCapabilities: vi.fn(async () => undefined)
}));
import { DrawingRecognitionAsyncRepository } from "@/lib/repositories/drawing-recognition-async-repository";

function workerDatabase(initiatorPrincipalId: string | null) {
  const session = {
    id: "session-one", company_id: "company-one", drawing_id: null,
    drawing_revision_id: null, source_set_fingerprint: "fingerprint-one",
    attempt_count: 0, initiator_principal_id: initiatorPrincipalId
  };
  const client = {
    kind: "postgres",
    transaction: vi.fn(async (run) => run(client)),
    queryOne: vi.fn(async () => session),
    query: vi.fn(async () => []),
    execute: vi.fn(async () => undefined)
  } as unknown as AsyncDatabaseClient;
  return client;
}

describe("recognition worker Principal provenance", () => {
  it("returns a Principal-owned session without deriving identity from the PDM profile", async () => {
    const client = workerDatabase("principal-one");
    const claimed = await new DrawingRecognitionAsyncRepository(client).claimJob({
      workerId: "worker-one", companyId: "company-one", ownerPrincipalId: "principal-one",
      maxAttempts: 2, allowNativeSources: true
    });
    expect(claimed).toMatchObject({
      sessionId: "session-one", companyId: "company-one",
      initiatorPrincipalId: "principal-one", attemptCount: 1
    });
  });

  it("does not let a Principal-owned device claim historical ownerless work", async () => {
    const client = workerDatabase(null);
    await expect(new DrawingRecognitionAsyncRepository(client).claimJob({
      workerId: "worker-one", companyId: "company-one", ownerPrincipalId: "principal-one",
      maxAttempts: 2, allowNativeSources: true
    })).resolves.toBeNull();
    expect(client.execute).not.toHaveBeenCalled();
  });

  it("does not let user A's device claim user B's recognition work", async () => {
    const client = workerDatabase("principal-two");
    await expect(new DrawingRecognitionAsyncRepository(client).claimJob({
      workerId: "worker-one", companyId: "company-one", ownerPrincipalId: "principal-one",
      maxAttempts: 2, allowNativeSources: true
    })).resolves.toBeNull();
    expect(client.execute).not.toHaveBeenCalled();
  });

  it("scopes an application-side baseline claim to the exact session and company", async () => {
    const client = workerDatabase("principal-one");
    await new DrawingRecognitionAsyncRepository(client).claimJob({
      workerId: "browser-baseline-one",
      companyId: "company-one",
      maxAttempts: 2,
      allowNativeSources: false,
      targetSessionId: "session-one",
      targetCompanyId: "company-one"
    });
    const [statement, parameters] = vi.mocked(client.queryOne).mock.calls[0] ?? [];
    expect(statement).toContain("status = 'queued'");
    expect(statement).toContain("company_id = :companyId");
    expect(statement).toContain("id = :targetSessionId");
    expect(parameters).toMatchObject({ companyId: "company-one", targetSessionId: "session-one", targetCompanyId: "company-one" });
  });

  it("excludes company-dispatched native-capable sessions from browser baseline claims", async () => {
    const client = workerDatabase("principal-one");
    vi.mocked(client.queryOne).mockResolvedValueOnce(null as never);
    await expect(new DrawingRecognitionAsyncRepository(client).claimJob({
      workerId: "browser-baseline-one",
      companyId: "company-one",
      maxAttempts: 2,
      allowNativeSources: false,
      targetSessionId: "session-one",
      targetCompanyId: "company-one"
    })).resolves.toBeNull();
    const [statement, parameters] = vi.mocked(client.queryOne).mock.calls[0] ?? [];
    expect(statement).toContain("NOT job.company_dispatch OR NOT EXISTS");
    expect(statement).toContain("adapter_plan_json::jsonb @> :nativeAdapterPlan::jsonb");
    expect(parameters).toMatchObject({ nativeAdapterPlan: expect.stringContaining("native-metadata-bridge.v1") });
    expect(parameters).toMatchObject({ pdfAdapterPlan: expect.stringContaining("browser-pdf-ocr.v1") });
    expect(client.execute).not.toHaveBeenCalled();
  });

  it.each([
    [{ targetSessionId: "session-one" }, "session without company"],
    [{ targetCompanyId: "company-one" }, "company without session"]
  ])("rejects a partial exact baseline target: %s (%s)", async (target, _description) => {
    const client = workerDatabase("principal-one");
    await expect(new DrawingRecognitionAsyncRepository(client).claimJob({
      workerId: "browser-baseline-one",
      companyId: "company-one",
      maxAttempts: 2,
      allowNativeSources: false,
      ...target
    })).rejects.toMatchObject({ code: "RECOGNITION_JOB_TARGET_INVALID", status: 400 });
    expect(client.queryOne).not.toHaveBeenCalled();
  });

  it("rejects a new PostgreSQL session without a verified Principal before any write", async () => {
    const client = workerDatabase(null);
    await expect(new DrawingRecognitionAsyncRepository(client).createSession({
      companyId: "company-one", actorId: "profile-one",
      sourceContextType: "drawing_number", sourceContextId: "drawing-one"
    })).rejects.toMatchObject({ code: "RECOGNITION_PRINCIPAL_REQUIRED", status: 403 });
    expect(client.transaction).not.toHaveBeenCalled();
  });

  it("rejects Principal-less review and formalization audit writes", async () => {
    const client = workerDatabase(null);
    const repository = new DrawingRecognitionAsyncRepository(client);
    await expect(repository.saveDecisions({ sessionId: "session-one",
      companyId: "company-one", actorId: "profile-one", expectedRowVersion: 1,
      decisions: [] })).rejects.toMatchObject({ code: "RECOGNITION_PRINCIPAL_REQUIRED" });
    await expect(repository.applyFormalization({ sessionId: "session-one",
      companyId: "company-one", actorId: "profile-one", expectedRowVersion: 1,
      idempotencyKey: "event-one" })).rejects.toMatchObject({
        code: "RECOGNITION_PRINCIPAL_REQUIRED"
      });
    expect(client.transaction).not.toHaveBeenCalled();
  });

  it("authorizes a session owner by Principal and refuses the matching historical profile alone", async () => {
    const client = workerDatabase("principal-one");
    const repository = new DrawingRecognitionAsyncRepository(client);
    await expect(repository.assertSessionScope({ sessionId: "session-one",
      companyId: "company-one", actorId: "profile-one", principalId: "principal-two",
      privileged: false })).rejects.toMatchObject({ code: "RECOGNITION_SESSION_FORBIDDEN" });
    await expect(repository.assertSessionScope({ sessionId: "session-one",
      companyId: "company-one", actorId: "profile-two", principalId: "principal-one",
      privileged: false })).resolves.toMatchObject({ id: "session-one" });
    await expect(repository.assertSessionScope({ sessionId: "session-one",
      companyId: "company-one", actorId: "profile-one", privileged: true }))
      .rejects.toMatchObject({ code: "RECOGNITION_PRINCIPAL_REQUIRED" });
  });

  it("lets the verified drawing owner read historical unknown-initiator sessions", async () => {
    const client = workerDatabase(null);
    vi.mocked(client.queryOne).mockResolvedValueOnce({
      id: "historical", company_id: "company-one", created_by: "other-profile",
      initiator_principal_id: null, drawing_owner_id: "profile-one",
      drawing_owner_principal_id: "principal-one"
    } as never);
    await expect(new DrawingRecognitionAsyncRepository(client).assertSessionScope({
      sessionId: "historical", companyId: "company-one", actorId: "other-profile",
      principalId: "principal-one", privileged: false
    })).resolves.toMatchObject({ id: "historical" });
    expect(vi.mocked(client.queryOne).mock.calls[0]?.[0]).toContain("owner_account.principal_id");
  });
});
