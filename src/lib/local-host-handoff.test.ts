import { describe, it, expect } from "vitest";
import { parseLocalHostHandoff } from "./local-host-handoff";

const now = Date.parse("2026-12-03T01:00:02.000Z");
const proof = {
  contractVersion: "jenfu.local-host-handoff.v1", issuer: "http://localhost:1000/api/sso", audience: "ai-pdm",
  source: "central-test", identity: { identityIssuer: "urn:jenfu:local-principal-sandbox",
    identitySubject: "test-1", principalId: "central-1", employeeId: "employee-1" },
  mappingRevision: "1", authState: { authEpoch: 1, revokedBefore: null },
  authenticatedAt: "2026-12-03T01:00:00.000Z", issuedAt: "2026-12-03T01:00:02.000Z",
  expiresAt: "2026-12-03T01:01:02.000Z", sourceSessionExpiresAt: "2026-12-03T05:00:00.000Z",
  authorization: { applicationId: "ai-pdm", assignmentVersion: 3 }
};
describe("DEV-021 central test exchange", () => {
  it("preserves verified identities and pins the permission publication", () => {
    const parsed = parseLocalHostHandoff(proof, proof.issuer, now);
    expect(parsed.handoff.identity).toEqual(proof.identity);
    expect(parsed.assignmentVersion).toBe(3);
    expect(parsed.handoff.authentication.assuranceLevel).toBe("aal1");
  });
  it("accepts only the exact v2 local policy while keeping the code short and source expiry null", () => {
    const v2 = { ...proof, contractVersion: "jenfu.local-host-handoff.v2", sourceSessionExpiresAt: null,
      sessionPolicy: { policyVersion: "jenfu.local-session-policy.v1", persistence: "local-unbounded" } };
    const parsed = parseLocalHostHandoff(v2, proof.issuer, now);
    expect(parsed.persistence).toBe("local-unbounded");
    expect(parsed.handoff.sourceSessionExpiresAt).toBeNull();
    expect(parsed.handoff.expiresAt).toBe(proof.expiresAt);
    for (const invalid of [
      { ...v2, sourceSessionExpiresAt: proof.sourceSessionExpiresAt },
      { ...v2, sessionPolicy: { ...v2.sessionPolicy, persistence: "bounded" } },
      { ...v2, sessionPolicy: { ...v2.sessionPolicy, extra: true } },
      { ...v2, expiresAt: "2026-12-03T01:01:03.000Z" },
      { ...v2, sessionPolicy: undefined },
    ]) expect(() => parseLocalHostHandoff(invalid, proof.issuer, now)).toThrow();
  });
  it("accepts the exact local Google proof and preserves its verified factor", () => {
    const google = { ...proof, contractVersion: "jenfu.local-google-handoff.v1", source: "google",
      identity: { ...proof.identity, identityIssuer: "https://identity.jenfu.invalid" },
      sourceSessionExpiresAt: null,
      sessionPolicy: { policyVersion: "jenfu.local-session-policy.v1", persistence: "local-unbounded" },
      googleProof: { email: "person@jenfu.invalid", emailVerified: true, signInProvider: "google.com",
        secondFactor: "totp" as const } };
    const parsed = parseLocalHostHandoff(google, proof.issuer, now);
    expect(parsed.source).toBe("google");
    expect(parsed.persistence).toBe("local-unbounded");
    expect(parsed.handoff.authentication).toMatchObject({ email: "person@jenfu.invalid",
      emailVerified: true, signInProvider: "google.com", secondFactor: "totp", assuranceLevel: "aal2" });
    const aal1 = { ...google, googleProof: { ...google.googleProof, secondFactor: null } };
    expect(parseLocalHostHandoff(aal1, proof.issuer, now).handoff.authentication.assuranceLevel).toBe("aal1");
    for (const invalid of [
      { ...google, googleProof: { ...google.googleProof, emailVerified: false } },
      { ...google, googleProof: { ...google.googleProof, signInProvider: "password" } },
      { ...google, googleProof: { ...google.googleProof, secondFactor: "sms" } },
      { ...google, googleProof: { ...google.googleProof, extra: true } },
      { ...google, sourceSessionExpiresAt: proof.sourceSessionExpiresAt },
      { ...google, expiresAt: "2026-12-03T01:01:03.000Z" },
      { ...google, roles: ["system_admin"] },
    ]) expect(() => parseLocalHostHandoff(invalid, proof.issuer, now)).toThrow();
  });
  it.each([
    { audience: "orgmaster" }, { source: "google" }, { mappingRevision: 1 }, { mappingRevision: "0" },
    { issuer: "http://localhost:1001/api/sso" }, { authorization: null },
    { authorization: { applicationId: "ai-pdm", assignmentVersion: 0 } },
    { roles: ["system_admin"] }, { expiresAt: "2026-12-03T01:01:03.000Z" },
    { identity: { ...proof.identity, identityIssuer: "https://formal.example" } },
    { expiresAt: "2026-12-03T01:00:01.000Z" }
  ])("rejects malformed or wrong-source handoffs %j", change => {
    expect(() => parseLocalHostHandoff({ ...proof, ...change }, proof.issuer, now)).toThrow();
  });
});
