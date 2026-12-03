import { parseJenfuPrincipalHandoff } from "@/lib/jenfu-principal-handoff";

/** DEV-021 central-test v1. Called only after the loopback broker exchange. */
export function parseLocalHostHandoff(value: unknown, issuer: string, now = Date.now()) {
  const proof = value as Record<string, unknown>;
  if (!proof || Object.keys(proof).sort().join() !== [
    "contractVersion","issuer","audience","source","identity","mappingRevision","authState",
    "authenticatedAt","issuedAt","expiresAt","sourceSessionExpiresAt","authorization"].sort().join() ||
    proof.contractVersion !== "jenfu.local-host-handoff.v1" || proof.issuer !== issuer ||
    proof.audience !== "ai-pdm" || proof.source !== "central-test" ||
    typeof proof.mappingRevision !== "string" || !/^[1-9][0-9]*$/.test(proof.mappingRevision) ||
    !Number.isSafeInteger(Number(proof.mappingRevision))) throw new Error("HANDOFF_INVALID");
  const identity = proof.identity as { identityIssuer: string; identitySubject: string };
  const authorization = proof.authorization as { applicationId: string; assignmentVersion: number };
  if (!identity || identity.identityIssuer !== "urn:jenfu:local-principal-sandbox" ||
    !authorization || Object.keys(authorization).sort().join() !== "applicationId,assignmentVersion" ||
    authorization.applicationId !== "ai-pdm" || !Number.isSafeInteger(authorization.assignmentVersion) ||
    authorization.assignmentVersion < 1 ||
    Date.parse(String(proof.expiresAt)) - Date.parse(String(proof.issuedAt)) > 60_000 ||
    Date.parse(String(proof.expiresAt)) > Date.parse(String(proof.sourceSessionExpiresAt))) throw new Error("HANDOFF_INVALID");
  const handoff = parseJenfuPrincipalHandoff({
    contractVersion: "jenfu.sso-handoff.v2", issuer, audience: "ai-pdm", identity,
    authentication: { authenticatedAt: proof.authenticatedAt, email: "central-test@local.invalid",
      emailVerified: true, signInProvider: "jenfu.local.synthetic", secondFactor: null, assuranceLevel: "aal1" },
    authState: proof.authState, sourceSessionExpiresAt: proof.sourceSessionExpiresAt,
    issuedAt: proof.issuedAt, expiresAt: proof.expiresAt
  }, issuer, now);
  return { handoff, assignmentVersion: authorization.assignmentVersion, mappingVersion: Number(proof.mappingRevision) };
}
