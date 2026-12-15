import crypto from "node:crypto";
import { canonicalJsonStringify } from "./canonical-json.ts";

/** Server-only canonical hash helper; keep Node crypto out of client-safe recognition contracts. */
export function sha256Canonical(value: unknown) {
  return crypto.createHash("sha256").update(canonicalJsonStringify(value)).digest("hex");
}

/** Successor identity is bounded even when an older amendment ID contains its ancestry. */
export function recognitionAmendmentCandidateId(companyId: string, sessionId: string, parentCandidateId: string) {
  return `recognition-candidate-amendment-${sha256Canonical({ companyId, sessionId, parentCandidateId })}`;
}
