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
