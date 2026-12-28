import { describe, expect, it } from "vitest";
import { parseReviewPackageSnapshot, type ReviewPackageEnvelope, type ReviewPackageTarget } from "@/lib/pdm-review-package-contract";
import { reviewDecisionBasisHash, reviewPackageHash, reviewPackageWorkspaceEvidenceHash, sealFormalDrawingReview,
  verifyReviewPackageIntegrity, type FormalReleasePartInput } from "@/lib/pdm-review-package";

function target(kind: "drawing" | "part", id: string): ReviewPackageTarget {
  const primary = kind === "drawing";
  const workspace = { kind, entityId: id, revisionId: primary ? "revision-1" : null,
    identity: { code: id, name: id, revision: primary ? "1" : null, purposeCode: null, purposeDescription: null },
    payload: { name: id }, baselinePayload: { name: id }, files: [], attachments: [], recognition: null };
  return { targetKey: `${kind}:${id}`, axisId: `axis-${id}`, scope: primary ? "submitted" : "context_only",
    markers: { submitted: primary, change: null, risk: null }, workspace, evidenceHash: reviewPackageWorkspaceEvidenceHash(workspace) };
}

function fixture() {
  const ids = ["draft-a", "draft-b", "draft-c", "released", "reference"];
  const drawing = target("drawing", "drawing-one");
  const targets = [drawing, ...ids.map(id => target("part", id))];
  const matrix = { rootId: "root", rootCode: "A0054",
    drawings: [{ axisId: drawing.axisId, targetKey: "drawing:drawing-one" as const, code: "drawing-one", revision: "1" }],
    parts: ids.map(id => ({ axisId: `axis-${id}`, targetKey: `part:${id}` as const, code: id, revision: null })),
    cells: ids.map(id => ({ drawingNumberId: drawing.axisId, drawingNumber: "drawing-one", partNumberId: `axis-${id}`, partNumber: id,
      relationType: id === "reference" ? "reference" as const : "manufacturing_basis" as const })) };
  const lifecycle = { intent: "production_release" as const, masterId: "drawing-master", masterStatus: "Draft",
    masterHash: "a".repeat(64), formalRowVersion: null };
  const decision = { version: 2 as const, kind: "drawing_revision_work" as const, workRowVersion: 4,
    payload: drawing.workspace.payload, revisionId: drawing.workspace.revisionId, claimId: "claim", lifecycle };
  const body = { schemaVersion: "pdm-review-package-v2" as const, submittedAt: "2026-12-02T00:00:00.000Z",
    requestKind: "drawing_revision" as const, primaryTargetKey: drawing.targetKey,
    decisionBasis: { ...decision, hash: reviewDecisionBasisHash(decision) }, root: { id: "root", code: "A0054" },
    matrix: { ...matrix, evidenceHash: reviewPackageHash(matrix) }, targets };
  const envelope: ReviewPackageEnvelope = { ...body, packageHash: reviewPackageHash(body) };
  const draft = (id: string) => ({ partId: id, masterStatus: "Draft" as const, workId: `work-${id}`, workRowVersion: 3,
    lifecycle: { intent: "first_release" as const, masterId: id, masterStatus: "Draft", formalRowVersion: 2, masterHash: "b".repeat(64) },
    payload: { name: `edited-${id}` } });
  const parts: FormalReleasePartInput[] = [...ids.slice(0, 3).map(draft), { partId: "released", masterStatus: "Released" }];
  return { envelope, parts, draft };
}

describe("formal drawing release scope", () => {
  it("freezes all three current Draft works and retains the released and reference part as context", () => {
    const { envelope, parts } = fixture();
    const sealed = sealFormalDrawingReview(envelope, parts);
    expect(verifyReviewPackageIntegrity(sealed, sealed.packageHash)).toEqual(sealed);
    expect(sealed.targets.filter(t => t.scope === "submitted").map(t => t.workspace.entityId)).toEqual(["drawing-one", "draft-a", "draft-b", "draft-c"]);
    expect(sealed.targets[2].workspace.payload).toEqual({ name: "edited-draft-b" });
    expect(sealed.targets[2].workspace.baselinePayload).toEqual({ name: "draft-b" });
    expect(sealed.manufacturing.members.map(m => m.firstRelease?.workId ?? null)).toEqual(["work-draft-a", "work-draft-b", "work-draft-c", null]);
    expect(sealFormalDrawingReview(envelope, parts.reverse()).packageHash).toBe(sealed.packageHash);
    expect(parseReviewPackageSnapshot(envelope).kind).toBe("v2");
    expect(envelope.targets.filter(t => t.scope === "submitted")).toHaveLength(1);
  });

  it("rejects omitted or repeated manufacturing members, reference substitutions and a shared work identity", () => {
    const { envelope, parts, draft } = fixture();
    for (const invalid of [parts.slice(0, 3), [parts[0], ...parts.slice(0, 3)], [draft("reference"), ...parts.slice(1)],
      [{ ...draft("draft-a"), workId: "work-draft-b" }, ...parts.slice(1)]]) {
      expect(() => sealFormalDrawingReview(envelope, invalid)).toThrow();
    }
  });

  it("rejects an inflated submitted set and a changed Part work version even with a recomputed outer hash", () => {
    const { envelope, parts } = fixture();
    const sealed = sealFormalDrawingReview(envelope, parts);
    const reference = structuredClone(sealed);
    reference.targets.at(-1)!.scope = "submitted";
    reference.targets.at(-1)!.markers.submitted = true;
    expect(parseReviewPackageSnapshot(reference).kind).toBe("invalid");
    sealed.manufacturing.members[1].firstRelease!.workRowVersion++;
    const { packageHash: _old, ...body } = sealed;
    sealed.packageHash = reviewPackageHash(body);
    expect(() => verifyReviewPackageIntegrity(sealed, sealed.packageHash)).toThrow("首次發布基準驗證失敗");
  });
});

it("seals A0054 usage separately from manufacturing links and rejects tampered quantities", () => {
  const {envelope,parts,draft} = fixture();
  const childIds = ["A0030-P01","A0033-P01"];
  const bom = {bomId:"bom", workId:"bom-work", version:1, hash:"c".repeat(64), motherId:"draft-a",
    number:"A0054-P01",configuration:"預設",childIds,
    lines:childIds.map((partId,i)=>({partId,number:partId,quantity:String(i+1),unit:"EA"}))};
  const joint = sealFormalDrawingReview(envelope,[...parts,...childIds.map(draft)],bom,childIds.map(id=>target("part",id).workspace));
  expect(joint.matrix.cells).toEqual(envelope.matrix.cells);
  expect(joint.targets.filter(t=>childIds.includes(t.workspace.entityId) && t.scope==="submitted")).toHaveLength(2);
  expect(verifyReviewPackageIntegrity(joint,joint.packageHash).packageHash).toBe(joint.packageHash);
  joint.manufacturing.bom!.lines[1].quantity="1";
  expect(()=>verifyReviewPackageIntegrity(joint,joint.packageHash)).toThrow();
});

it("A14/A20 seals only explicitly selected released changes and rejects changed lifecycle or partial evidence",()=>{
  const {envelope,parts,draft}=fixture();
  const released=draft("released");
  const edit={...released,masterStatus:"Released" as const,lifecycle:{...released.lifecycle,intent:"edit" as const,masterStatus:"Released"}};
  const sealed=sealFormalDrawingReview(envelope,[...parts.slice(0,3),edit]);
  const changed=sealed.targets.find(row=>row.workspace.entityId==="released")!;
  expect(changed.scope).toBe("submitted");
  expect(changed.markers.change).toEqual({kind:"field",paths:["name"]});
  expect(changed.workspace.baselinePayload).toEqual({name:"released"});
  expect(()=>sealFormalDrawingReview(envelope,[...parts.slice(0,3),{...edit,lifecycle:released.lifecycle}])).toThrow();
  changed.workspace.payload.name="修改後";
  expect(()=>verifyReviewPackageIntegrity(sealed,sealed.packageHash)).toThrow();
});
