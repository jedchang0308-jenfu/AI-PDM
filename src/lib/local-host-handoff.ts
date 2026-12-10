import { parseJenfuPrincipalHandoff } from "@/lib/jenfu-principal-handoff";

const V1_KEYS = ["contractVersion","issuer","audience","source","identity","mappingRevision","authState",
  "authenticatedAt","issuedAt","expiresAt","sourceSessionExpiresAt","authorization"];
const V2_KEYS = [...V1_KEYS, "sessionPolicy"];
const GOOGLE_V1_KEYS = [...V1_KEYS, "sessionPolicy", "googleProof"];
const POLICY_KEYS = ["policyVersion", "persistence"];
const GOOGLE_PROOF_KEYS = ["email", "emailVerified", "signInProvider", "secondFactor"];

/** DEV-021 central-test v1/v2. Called only after the owner loopback broker exchange. */
export function parseLocalHostHandoff(value: unknown, issuer: string, now = Date.now()) {
  const proof = value as Record<string, unknown>;
  const google = proof?.contractVersion === "jenfu.local-google-handoff.v1";
  const persistent = google || proof?.contractVersion === "jenfu.local-host-handoff.v2";
  const keys = google ? GOOGLE_V1_KEYS : persistent ? V2_KEYS : V1_KEYS;
  const contractVersion = google ? "jenfu.local-google-handoff.v1" :
    persistent ? "jenfu.local-host-handoff.v2" : "jenfu.local-host-handoff.v1";
  if (!proof || Object.keys(proof).sort().join() !== keys.sort().join() ||
    proof.contractVersion !== contractVersion ||
    proof.issuer !== issuer || proof.audience !== "ai-pdm" || proof.source !== (google ? "google" : "central-test") ||
    typeof proof.mappingRevision !== "string" || !/^[1-9][0-9]*$/.test(proof.mappingRevision) ||
    !Number.isSafeInteger(Number(proof.mappingRevision)) || !Number.isSafeInteger(now)) throw new Error("HANDOFF_INVALID");
  const identity = proof.identity as { identityIssuer: string; identitySubject: string };
  const authorization = proof.authorization as { applicationId: string; assignmentVersion: number };
  if (!identity || typeof identity.identityIssuer !== "string" || !identity.identityIssuer.trim() ||
    (!google && identity.identityIssuer !== "urn:jenfu:local-principal-sandbox") ||
    !authorization || Object.keys(authorization).sort().join() !== "applicationId,assignmentVersion" ||
    authorization.applicationId !== "ai-pdm" || !Number.isSafeInteger(authorization.assignmentVersion) ||
    authorization.assignmentVersion < 1) throw new Error("HANDOFF_INVALID");
  if (persistent) {
    const policy = proof.sessionPolicy as { policyVersion: string; persistence: string };
    if (!policy || Object.keys(policy).sort().join() !== POLICY_KEYS.sort().join() ||
      policy.policyVersion !== "jenfu.local-session-policy.v1" || policy.persistence !== "local-unbounded" ||
      proof.sourceSessionExpiresAt !== null) throw new Error("HANDOFF_INVALID");
    if (google) {
      const googleProof = proof.googleProof as { email: string; emailVerified: boolean;
        signInProvider: string; secondFactor: "totp" | null };
      if (!googleProof || Object.keys(googleProof).sort().join() !== GOOGLE_PROOF_KEYS.sort().join() ||
        typeof googleProof.email !== "string" || googleProof.email.trim() !== googleProof.email ||
        !googleProof.email.includes("@") || googleProof.emailVerified !== true ||
        googleProof.signInProvider !== "google.com" ||
        (googleProof.secondFactor !== null && googleProof.secondFactor !== "totp")) {
        throw new Error("HANDOFF_INVALID");
      }
    }
  } else {
    if (typeof proof.sourceSessionExpiresAt !== "string" ||
      Date.parse(String(proof.expiresAt)) > Date.parse(proof.sourceSessionExpiresAt)) throw new Error("HANDOFF_INVALID");
  }
  const proofExpires = Date.parse(String(proof.expiresAt));
  const issuedAt = Date.parse(String(proof.issuedAt));
  if (!Number.isFinite(proofExpires) || !Number.isFinite(issuedAt) || proofExpires <= now ||
    proofExpires <= issuedAt || proofExpires > issuedAt + 60_000) throw new Error("HANDOFF_EXPIRED");
  const finiteParserSource = persistent ? String(proof.expiresAt) : String(proof.sourceSessionExpiresAt);
  const googleProof = google ? proof.googleProof as { email: string; emailVerified: true;
    signInProvider: "google.com"; secondFactor: "totp" | null } : null;
  const handoff = parseJenfuPrincipalHandoff({
    contractVersion: "jenfu.sso-handoff.v2", issuer, audience: "ai-pdm", identity,
    authentication: { authenticatedAt: proof.authenticatedAt,
      email: googleProof?.email ?? "central-test@local.invalid", emailVerified: true,
      signInProvider: googleProof?.signInProvider ?? "jenfu.local.synthetic",
      secondFactor: googleProof?.secondFactor ?? null,
      assuranceLevel: googleProof?.secondFactor === "totp" ? "aal2" : "aal1" },
    authState: proof.authState, sourceSessionExpiresAt: finiteParserSource,
    issuedAt: proof.issuedAt, expiresAt: proof.expiresAt
  }, issuer, now);
  return {
    handoff: persistent ? { ...handoff, sourceSessionExpiresAt: null } : handoff,
    persistence: persistent ? "local-unbounded" as const : "bounded" as const,
    source: google ? "google" as const : "central-test" as const,
    assignmentVersion: authorization.assignmentVersion,
    mappingVersion: Number(proof.mappingRevision)
  };
}
