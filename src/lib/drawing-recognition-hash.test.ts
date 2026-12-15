import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { recognitionAmendmentCandidateId } from "./drawing-recognition-hash";
import { requireSafeRecognitionId } from "./drawing-recognition-contract";

describe("recognition amendment candidate identity", () => {
  it.each([`recognition-candidate-${randomUUID()}`, "a".repeat(81), "b".repeat(162)])(
    "keeps successive amendments readable by the native parser from %s", (source) => {
      let parent = source;
      const identities = new Set<string>();
      for (let generation = 0; generation < 20; generation++) {
        const session = `recognition-${randomUUID()}`;
        const successor = recognitionAmendmentCandidateId("company-one", session, parent);
        expect(requireSafeRecognitionId(successor, "INVALID")).toBe(successor);
        expect(successor.length).toBeLessThanOrEqual(200);
        expect(identities.has(successor)).toBe(false);
        expect(recognitionAmendmentCandidateId("company-one", session, parent)).toBe(successor);
        identities.add(successor);
        parent = successor;
      }
    }
  );

  it("preserves distinct candidate, successor and company identities", () => {
    const inputs = [
      ["company-a", "session-a", "candidate-a"],
      ["company-a", "session-a", "candidate-b"],
      ["company-a", "session-b", "candidate-a"],
      ["company-b", "session-a", "candidate-a"]
    ];
    expect(new Set(inputs.map(([company, session, parent]) =>
      recognitionAmendmentCandidateId(company, session, parent))).size).toBe(inputs.length);
  });
});
