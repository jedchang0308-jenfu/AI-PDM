import { describe, expect, it } from "vitest";
import { AiAppError, AI_APP_VERSION, boundedBody, canonical, digest, envelope } from "@/lib/ai-app-contract";

describe("DEV-134 wire boundaries", () => {
  it("binds intent hashes to values while ignoring object order", () => {
    expect(canonical({ z: [2, 1], a: { b: true } })).toBe('{"a":{"b":true},"z":[2,1]}');
    expect(digest({ a: 1, b: 2 })).toBe(digest({ b: 2, a: 1 }));
    expect(digest({ a: 2 })).not.toBe(digest({ a: 1 }));
  });
  it("retains the exact signed bytes and rejects invalid JSON/version/request IDs", async () => {
    const requestId = "12345678-1234-4234-8234-123456789abc";
    const raw = ` { "contractVersion": "${AI_APP_VERSION}", "requestId": "${requestId}" } `;
    const request = new Request("http://localhost:12025/api/ai/v1/invoke", {
      method: "POST", headers: { "content-type": "application/json", "x-request-id": requestId }, body: raw
    });
    const result = await boundedBody(request);
    expect(result.rawBody).toBe(raw);
    expect(envelope(request, result.value)).toBe(requestId);
    expect(() => envelope(request, { ...result.value, requestId: "other" })).toThrow(AiAppError);
    expect(() => envelope(request, { ...result.value, contractVersion: "v0" })).toThrow("contract_mismatch");
    await expect(boundedBody(new Request(request.url, { method: "POST", headers: { "content-type": "application/json" }, body: "[]" }))).rejects.toThrow("invalid_request");
  });
});
