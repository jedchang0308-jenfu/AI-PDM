import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JenfuPrincipalAccountError, JenfuPrincipalAccountRepository } from "@/lib/jenfu-principal-account-repository";

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), exchange: vi.fn(), establish: vi.fn() }));
vi.mock("@/lib/db-async-provider", () => ({ getAsyncDatabaseClient: () => ({ kind: "postgres" }) }));
vi.mock("@/lib/ai-app-workload", () => ({ authenticateAiWorkload: mocks.authenticate, exchangeAiHandoff: mocks.exchange }));
vi.mock("@/lib/ai-app-session", () => ({ establishAiSession: mocks.establish, revokeAiConnection: vi.fn(), withAiSession: vi.fn() }));
vi.mock("@/lib/ai-app-service", () => ({ describeAiApp: vi.fn(), invokeAiSession: vi.fn(), readbackAiOperation: vi.fn() }));
vi.mock("@/lib/ai-upload-transport", () => ({ findAiOperation: vi.fn() }));

import { handleAiApp } from "@/lib/ai-app-http";

describe("AI session admission failure classification", () => {
  const requestId = "33333333-3333-4333-8333-333333333333";
  const input = {
    identityIssuer: "issuer-test", identitySubject: "subject-test", principalId: "principal-test",
    employeeId: "employee-test", accountType: "human_personal" as const, mappingVersion: 1,
    publishedAt: "2026-12-07T00:00:00.000Z", verifiedEmail: "test@example.test"
  };
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("PDM_AI_ENABLED", "1");
    vi.stubEnv("PDM_AI_LOCAL_DIAGNOSTICS", "0");
    mocks.exchange.mockResolvedValue({ fixture: "verified-handoff-boundary" });
  });
  afterEach(() => vi.unstubAllEnvs());

  async function responseFor(failure: Error) {
    const queryOne = vi.fn(async () => { throw failure; });
    mocks.establish.mockImplementationOnce(() => new JenfuPrincipalAccountRepository({ kind: "postgres", queryOne } as never)
      .ensureFirstLogin(input, true, "test-session-hash"));
    const response = await handleAiApp(new Request("http://localhost:12025/api/ai/v1/sessions", {
      method: "POST", headers: { "content-type": "application/json", "x-request-id": requestId },
      body: JSON.stringify({ contractVersion: "jenfu.ai-app.v1", requestId, handoffCode: "one-time-test" })
    }), "sessions");
    expect(queryOne).toHaveBeenCalledTimes(1);
    expect(mocks.establish).toHaveBeenCalledTimes(1);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    return { response, body: await response.json() };
  }

  it("maps the repository's exact zero-grant native denial to nonretryable forbidden, with no session", async () => {
    const { response, body } = await responseFor(Object.assign(new Error("AIPDM_FIRST_LOGIN_UNAUTHORIZED"), { code: "42501" }));
    expect(response.status).toBe(403);
    expect(body).toEqual({ contractVersion: "jenfu.ai-app.v1", error: {
      code: "forbidden", message: "forbidden", requestId, retryable: false
    } });
  });

  it.each([
    Object.assign(new Error("permission denied for private contract"), { code: "42501" }),
    Object.assign(new Error("AIPDM_FIRST_LOGIN_UNAUTHORIZED"), { code: "08006" })
  ])("keeps contract ACL and database outages retryable source_unavailable", async failure => {
    const { response, body } = await responseFor(failure);
    expect(response.status).toBe(503);
    expect(body.error).toEqual({ code: "source_unavailable", message: "source_unavailable", requestId, retryable: true });
  });

  it.each([
    ["principal_account_inactive", 401, "unauthenticated"],
    ["principal_account_missing", 403, "identity_unmapped"],
    ["principal_account_conflict", 403, "identity_unmapped"]
  ] as const)("preserves existing %s classification", async (code, status, publicCode) => {
    mocks.establish.mockRejectedValueOnce(new JenfuPrincipalAccountError(code));
    const response = await handleAiApp(new Request("http://localhost:12025/api/ai/v1/sessions", {
      method: "POST", headers: { "content-type": "application/json", "x-request-id": requestId },
      body: JSON.stringify({ contractVersion: "jenfu.ai-app.v1", requestId, handoffCode: "one-time-test" })
    }), "sessions");
    expect(response.status).toBe(status);
    expect((await response.json()).error.code).toBe(publicCode);
  });
});
