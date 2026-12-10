import crypto from "node:crypto";
import type { PlatformAssuranceLevel, PlatformSessionKeyRing } from "@/lib/platform-session-v2";

export const JENFU_PRINCIPAL_SESSION_MAX_AGE_SECONDS = 16 * 60 * 60;
export const JENFU_PRINCIPAL_SESSION_CONTRACT_VERSION = "jenfu.ai-pdm-session.v2" as const;
export const LOCAL_PERSISTENT_SESSION_CONTRACT_VERSION = "jenfu.ai-pdm-session.v3" as const;
export const LOCAL_SESSION_POLICY_VERSION = "jenfu.local-session-policy.v1" as const;

type PrincipalSessionClaimsBase = {
  appId: "ai-pdm";
  tokenIssuer: string;
  tokenAudience: string;
  sessionId: string;
  principalId: string;
  employeeId: string;
  identityIssuer: string;
  identitySubject: string;
  epochKind: "principal";
  authEpoch: number;
  accountLifecycleVersion: number;
  profileVersion: number;
  companyId: string;
  issuedAt: number;
  authenticatedAt: number;
  assuranceLevel: PlatformAssuranceLevel;
  secondFactor: "totp" | null;
  assurancePolicyHash: string;
};

export type BoundedJenfuPrincipalSessionClaims = PrincipalSessionClaimsBase & {
  version: 2;
  contractVersion: typeof JENFU_PRINCIPAL_SESSION_CONTRACT_VERSION;
  expiresAt: number;
};

export type LocalPersistentJenfuPrincipalSessionClaims = PrincipalSessionClaimsBase & {
  version: 3;
  contractVersion: typeof LOCAL_PERSISTENT_SESSION_CONTRACT_VERSION;
  expiresAt: null;
  persistence: "local-unbounded";
  policyVersion: typeof LOCAL_SESSION_POLICY_VERSION;
  localMode: "standalone" | "integrated";
  localOrigin: string;
  authorizationValidUntil: number | null;
};

export type JenfuPrincipalSessionClaims = BoundedJenfuPrincipalSessionClaims | LocalPersistentJenfuPrincipalSessionClaims;

type IssueBase = Omit<PrincipalSessionClaimsBase, "appId" | "tokenIssuer" | "tokenAudience" | "epochKind" | "issuedAt" | "sessionId"> & {
  sessionId?: string;
};

export type IssueJenfuPrincipalSessionInput = IssueBase & {
  maxAgeSeconds?: number;
  localPersistence?: { mode: "standalone" | "integrated"; origin: string; authorizationValidUntil?: number | null };
};

type PrincipalSessionHeader = {
  algorithm: "HS256";
  type: "JENFU-AI-PDM-PRINCIPAL";
  version: 2 | 3;
  keyId: string;
};

const HEADER_KEYS = ["algorithm", "type", "version", "keyId"];
const BASE_CLAIM_KEYS = [
  "appId", "tokenIssuer", "tokenAudience", "sessionId", "principalId", "employeeId", "identityIssuer", "identitySubject", "epochKind", "authEpoch",
  "accountLifecycleVersion", "profileVersion", "companyId", "issuedAt", "authenticatedAt", "assuranceLevel", "secondFactor", "assurancePolicyHash"
];
const V2_CLAIM_KEYS = ["version", "contractVersion", ...BASE_CLAIM_KEYS, "expiresAt"];
const V3_CLAIM_KEYS = ["version", "contractVersion", ...BASE_CLAIM_KEYS, "expiresAt", "persistence", "policyVersion", "localMode", "localOrigin", "authorizationValidUntil"];

function exactObject(value: unknown, keys: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function requiredText(value: unknown, maxLength = 255) {
  return typeof value === "string" && value.length >= 1 && value.length <= maxLength && value.trim() === value && /\S/u.test(value);
}

function encode(value: unknown) { return Buffer.from(JSON.stringify(value), "utf8").toString("base64url"); }
function decode(value: string): unknown {
  try { return JSON.parse(Buffer.from(value, "base64url").toString("utf8")); }
  catch { throw new Error("JENFU_PRINCIPAL_SESSION_MALFORMED"); }
}
function sign(value: string, key: string) { return crypto.createHmac("sha256", key).update(value).digest("base64url"); }
function equal(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function currentKey(ring: PlatformSessionKeyRing) {
  if (!requiredText(ring.issuer) || !requiredText(ring.audience) || !requiredText(ring.currentKeyId)) {
    throw new Error("JENFU_PRINCIPAL_SESSION_KEY_INVALID");
  }
  const key = ring.keys[ring.currentKeyId];
  if (!key || Buffer.byteLength(key, "utf8") < 32) throw new Error("JENFU_PRINCIPAL_SESSION_KEY_INVALID");
  return key;
}

function assertBaseClaims(value: PrincipalSessionClaimsBase) {
  for (const claim of [value.tokenIssuer, value.tokenAudience, value.principalId, value.employeeId,
    value.identityIssuer, value.identitySubject, value.companyId]) {
    if (!requiredText(claim)) throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  }
  if (!requiredText(value.sessionId, 512) || value.sessionId.length < 16 ||
    !/^[0-9a-f]{64}$/u.test(value.assurancePolicyHash)) throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  for (const claim of [value.authEpoch, value.accountLifecycleVersion, value.profileVersion,
    value.issuedAt, value.authenticatedAt]) {
    if (!Number.isSafeInteger(claim)) throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  }
  if (value.authEpoch < 0 || value.accountLifecycleVersion < 1 || value.profileVersion < 1 ||
    value.issuedAt < 1 || value.authenticatedAt < 1 || value.authenticatedAt > value.issuedAt + 60 ||
    !["aal1", "aal2"].includes(value.assuranceLevel) ||
    (value.secondFactor !== null && value.secondFactor !== "totp") ||
    ((value.assuranceLevel === "aal2") !== (value.secondFactor !== null))) {
    throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  }
}

function assertClaims(value: unknown): asserts value is JenfuPrincipalSessionClaims {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  const claims = value as JenfuPrincipalSessionClaims;
  const persistent = claims.version === 3;
  if (!exactObject(value, persistent ? V3_CLAIM_KEYS : V2_CLAIM_KEYS) || claims.appId !== "ai-pdm" || claims.epochKind !== "principal") {
    throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  }
  if (persistent) {
    if (claims.contractVersion !== LOCAL_PERSISTENT_SESSION_CONTRACT_VERSION || claims.expiresAt !== null ||
      claims.persistence !== "local-unbounded" || claims.policyVersion !== LOCAL_SESSION_POLICY_VERSION ||
      !["standalone", "integrated"].includes(claims.localMode) || !requiredText(claims.localOrigin, 512) ||
      (claims.authorizationValidUntil !== null && (!Number.isSafeInteger(claims.authorizationValidUntil) ||
        claims.authorizationValidUntil <= claims.issuedAt))) {
      throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
    }
    let origin: URL;
    try { origin = new URL(claims.localOrigin); } catch { throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID"); }
    if (origin.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) || origin.origin !== claims.localOrigin) {
      throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
    }
  } else if (claims.version !== 2 || claims.contractVersion !== JENFU_PRINCIPAL_SESSION_CONTRACT_VERSION ||
    !Number.isSafeInteger(claims.expiresAt) || claims.expiresAt <= claims.issuedAt ||
    claims.expiresAt - claims.issuedAt > JENFU_PRINCIPAL_SESSION_MAX_AGE_SECONDS) {
    throw new Error("JENFU_PRINCIPAL_SESSION_CLAIMS_INVALID");
  }
  assertBaseClaims(claims);
}

export function issueJenfuPrincipalSession(
  input: IssueJenfuPrincipalSessionInput,
  ring: PlatformSessionKeyRing,
  nowSeconds = Math.floor(Date.now() / 1000)
) {
  const key = currentKey(ring);
  if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 1) throw new Error("JENFU_PRINCIPAL_SESSION_TIME_INVALID");
  const sessionId = input.sessionId ?? crypto.randomUUID();
  const base: PrincipalSessionClaimsBase = {
    appId: "ai-pdm", tokenIssuer: ring.issuer, tokenAudience: ring.audience, sessionId,
    principalId: input.principalId, employeeId: input.employeeId, identityIssuer: input.identityIssuer,
    identitySubject: input.identitySubject, epochKind: "principal", authEpoch: input.authEpoch,
    accountLifecycleVersion: input.accountLifecycleVersion, profileVersion: input.profileVersion,
    companyId: input.companyId, issuedAt: nowSeconds, authenticatedAt: input.authenticatedAt,
    assuranceLevel: input.assuranceLevel, secondFactor: input.secondFactor, assurancePolicyHash: input.assurancePolicyHash
  };
  let claims: JenfuPrincipalSessionClaims;
  let version: 2 | 3;
  if (input.localPersistence) {
    if (input.maxAgeSeconds !== undefined || ring.audience !== "ai-pdm" ||
      ring.issuer !== `ai-pdm-local-host:${input.localPersistence.mode}:${input.localPersistence.origin}`) {
      throw new Error("JENFU_PRINCIPAL_SESSION_POLICY_CONFLICT");
    }
    claims = { ...base, version: 3, contractVersion: LOCAL_PERSISTENT_SESSION_CONTRACT_VERSION, expiresAt: null,
      persistence: "local-unbounded", policyVersion: LOCAL_SESSION_POLICY_VERSION,
      localMode: input.localPersistence.mode, localOrigin: input.localPersistence.origin,
      authorizationValidUntil: input.localPersistence.authorizationValidUntil ?? null };
    version = 3;
  } else {
    const maxAgeSeconds = input.maxAgeSeconds ?? JENFU_PRINCIPAL_SESSION_MAX_AGE_SECONDS;
    if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1 || maxAgeSeconds > JENFU_PRINCIPAL_SESSION_MAX_AGE_SECONDS) {
      throw new Error("JENFU_PRINCIPAL_SESSION_TIME_INVALID");
    }
    claims = { ...base, version: 2, contractVersion: JENFU_PRINCIPAL_SESSION_CONTRACT_VERSION,
      expiresAt: nowSeconds + maxAgeSeconds };
    version = 2;
  }
  assertClaims(claims);
  const header: PrincipalSessionHeader = {
    algorithm: "HS256", type: "JENFU-AI-PDM-PRINCIPAL", version, keyId: ring.currentKeyId
  };
  const message = `${encode(header)}.${encode(claims)}`;
  return `${message}.${sign(message, key)}`;
}

export function verifyJenfuPrincipalSession(
  token: string,
  ring: PlatformSessionKeyRing,
  policy: { nowSeconds?: number; clockSkewSeconds?: number } = {}
): JenfuPrincipalSessionClaims {
  currentKey(ring);
  const [encodedHeader, encodedClaims, receivedMac, extra] = token.split(".");
  if (!encodedHeader || !encodedClaims || !receivedMac || extra) throw new Error("JENFU_PRINCIPAL_SESSION_MALFORMED");
  const header = decode(encodedHeader);
  if (!exactObject(header, HEADER_KEYS)) throw new Error("JENFU_PRINCIPAL_SESSION_HEADER_INVALID");
  const parsedHeader = header as PrincipalSessionHeader;
  if (parsedHeader.algorithm !== "HS256" || parsedHeader.type !== "JENFU-AI-PDM-PRINCIPAL" ||
    ![2, 3].includes(parsedHeader.version) || !requiredText(parsedHeader.keyId)) throw new Error("JENFU_PRINCIPAL_SESSION_HEADER_INVALID");
  const key = ring.keys[parsedHeader.keyId];
  if (!key || Buffer.byteLength(key, "utf8") < 32) throw new Error("JENFU_PRINCIPAL_SESSION_KEY_INVALID");
  const message = `${encodedHeader}.${encodedClaims}`;
  if (!equal(sign(message, key), receivedMac)) throw new Error("JENFU_PRINCIPAL_SESSION_SIGNATURE_INVALID");
  const value = decode(encodedClaims);
  assertClaims(value);
  const claims = value as JenfuPrincipalSessionClaims;
  if (parsedHeader.version !== claims.version || claims.tokenIssuer !== ring.issuer || claims.tokenAudience !== ring.audience) {
    throw new Error("JENFU_PRINCIPAL_SESSION_ISSUER_AUDIENCE_INVALID");
  }
  const now = policy.nowSeconds ?? Math.floor(Date.now() / 1000);
  const skew = policy.clockSkewSeconds ?? 60;
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(skew) || skew < 0 || skew > 300 ||
    claims.issuedAt > now + skew || claims.authenticatedAt > now + skew ||
    (claims.version === 2 && claims.expiresAt <= now)) {
    throw new Error("JENFU_PRINCIPAL_SESSION_TIME_INVALID");
  }
  return claims;
}
