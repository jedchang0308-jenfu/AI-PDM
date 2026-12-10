import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { issueJenfuPrincipalSession, verifyJenfuPrincipalSession } from "@/lib/jenfu-principal-session";

const now = 1_790_260_800;
const ring = { issuer: "ai-pdm-session-issuer", audience: "ai-pdm", currentKeyId: "current", keys: { current: "k".repeat(48) } };
const input = {
  principalId: "principal-one", employeeId: "employee-one", identityIssuer: "https://issuer.example.test",
  identitySubject: "provider-subject-one", authEpoch: 0, accountLifecycleVersion: 3,
  profileVersion: 2, companyId: "company-one", authenticatedAt: now - 300,
  assuranceLevel: "aal1" as const, secondFactor: null,
  assurancePolicyHash: "a".repeat(64), maxAgeSeconds: 60,
};

function signedMutation(token: string, mutate: (header: Record<string, unknown>, claims: Record<string, unknown>) => void) {
  const [encodedHeader, encodedClaims] = token.split(".");
  const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8")) as Record<string, unknown>;
  const claims = JSON.parse(Buffer.from(encodedClaims, "base64url").toString("utf8")) as Record<string, unknown>;
  mutate(header, claims);
  const message = `${Buffer.from(JSON.stringify(header)).toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
  return `${message}.${crypto.createHmac("sha256", ring.keys.current).update(message).digest("base64url")}`;
}

describe("AI-PDM principal session v2", () => {
  it("issues a principal-bound token without a PDM user security claim", () => {
    const token = issueJenfuPrincipalSession(input, ring, now);
    const claims = verifyJenfuPrincipalSession(token, ring, { nowSeconds: now });
    expect(claims).toMatchObject({ version: 2, principalId: "principal-one", epochKind: "principal", authEpoch: 0 });
    expect(claims).not.toHaveProperty("localPrincipalId");
    expect(claims).not.toHaveProperty("pdmUserId");
  });

  it("accepts a 16-hour session beyond hour eight and rejects it at expiry", () => {
    const token = issueJenfuPrincipalSession({ ...input, maxAgeSeconds: 16 * 60 * 60 }, ring, now);
    expect(verifyJenfuPrincipalSession(token, ring, { nowSeconds: now + 9 * 60 * 60 }).expiresAt).toBe(now + 16 * 60 * 60);
    expect(() => verifyJenfuPrincipalSession(token, ring, { nowSeconds: now + 16 * 60 * 60 })).toThrow("JENFU_PRINCIPAL_SESSION_TIME_INVALID");
    expect(() => issueJenfuPrincipalSession({ ...input, maxAgeSeconds: 16 * 60 * 60 + 1 }, ring, now)).toThrow();
  });

  it("rejects UID fields, wrong epoch kind and the old token type even with a valid MAC", () => {
    const token = issueJenfuPrincipalSession(input, ring, now);
    for (const mutate of [
      (_header: Record<string, unknown>, claims: Record<string, unknown>) => { claims.localPrincipalId = "pdm-user-one"; },
      (_header: Record<string, unknown>, claims: Record<string, unknown>) => { claims.epochKind = "provider_pair"; },
      (header: Record<string, unknown>) => { header.type = "JENFU-AI-PDM"; },
    ]) expect(() => verifyJenfuPrincipalSession(signedMutation(token, mutate), ring, { nowSeconds: now })).toThrow();
  });

  it("rejects a tampered token, stale token and unsafe lifecycle or profile versions", () => {
    const token = issueJenfuPrincipalSession(input, ring, now);
    const tampered = `${token.slice(0, -1)}${token.endsWith("x") ? "y" : "x"}`;
    expect(() => verifyJenfuPrincipalSession(tampered, ring, { nowSeconds: now })).toThrow();
    expect(() => verifyJenfuPrincipalSession(token, ring, { nowSeconds: now + 61 })).toThrow("JENFU_PRINCIPAL_SESSION_TIME_INVALID");
    expect(() => issueJenfuPrincipalSession({ ...input, profileVersion: 0 }, ring, now)).toThrow("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
    expect(() => issueJenfuPrincipalSession({ ...input, authEpoch: -1 }, ring, now)).toThrow("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
    expect(() => issueJenfuPrincipalSession({ ...input, assuranceLevel: "aal2", secondFactor: null }, ring, now))
      .toThrow("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
    expect(() => issueJenfuPrincipalSession({ ...input, assuranceLevel: "aal1", secondFactor: "totp" }, ring, now))
      .toThrow("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
    const unsupportedFactor = signedMutation(issueJenfuPrincipalSession(input, ring, now),
      (_header, claims) => {
        claims.assuranceLevel = "aal2";
        claims.secondFactor = "google_workspace_mfa";
      });
    expect(() => verifyJenfuPrincipalSession(unsupportedFactor, ring, { nowSeconds: now }))
      .toThrow("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  });
});

describe("AI-PDM local-unbounded session v3", () => {
  const localOrigin = "http://localhost:1021";
  const localRing = { ...ring, issuer: `ai-pdm-local-host:standalone:${localOrigin}` };

  it("has no server expiry and remains valid across long elapsed time while preserving a grant boundary", () => {
    const token = issueJenfuPrincipalSession({ ...input, maxAgeSeconds: undefined,
      localPersistence: { mode: "standalone", origin: localOrigin, authorizationValidUntil: now + 90 * 86400 } }, localRing, now);
    const claims = verifyJenfuPrincipalSession(token, localRing, { nowSeconds: now + 700 * 86400 });
    expect(claims).toMatchObject({ version: 3, contractVersion: "jenfu.ai-pdm-session.v3", expiresAt: null,
      persistence: "local-unbounded", policyVersion: "jenfu.local-session-policy.v1", localMode: "standalone",
      localOrigin, authorizationValidUntil: now + 90 * 86400 });
  });

  it("rejects local persistence without exact local issuer, origin or mode binding", () => {
    const policy = { mode: "standalone" as const, origin: localOrigin };
    expect(() => issueJenfuPrincipalSession({ ...input, maxAgeSeconds: undefined, localPersistence: policy }, ring, now))
      .toThrow("JENFU_PRINCIPAL_SESSION_POLICY_CONFLICT");
    expect(() => issueJenfuPrincipalSession({ ...input, maxAgeSeconds: undefined,
      localPersistence: { mode: "integrated", origin: localOrigin } }, localRing, now))
      .toThrow("JENFU_PRINCIPAL_SESSION_POLICY_CONFLICT");
    const token = issueJenfuPrincipalSession({ ...input, maxAgeSeconds: undefined, localPersistence: policy }, localRing, now);
    const malformed = signedMutation(token, (_header, claims) => { claims.localOrigin = "https://remote.example"; });
    expect(() => verifyJenfuPrincipalSession(malformed, localRing, { nowSeconds: now })).toThrow("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  });
});
