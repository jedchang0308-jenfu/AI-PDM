import { describe, expect, it } from "vitest";
import { detectCandidateRevisionFileRole, evaluateDrawingRevisionFileReadiness } from "./pdm-file-ownership";

it.each(["application/pdf; charset=binary", " Application/PDF ; charset=binary "])("classifies an extensionless source using normalized PDF MIME %s", mimeType => {
  expect(detectCandidateRevisionFileRole({ fileName: "drawing", mimeType })).toEqual({ role: "pdf", source: "system" });
});
it("preserves native extension priority and rejects a PDF-like MIME prefix", () => {
  expect(detectCandidateRevisionFileRole({ fileName: "model.sldprt", mimeType: "application/pdf; charset=binary" })).toEqual({ role: "cad_3d", source: "extension" });
  expect(detectCandidateRevisionFileRole({ fileName: "drawing", mimeType: "application/pdfx" })).toEqual({ role: "other", source: "system" });
});

const file = (fileName: string, role: string, id = fileName) => ({ id, fileName, role, isPrimary: true, fileSize: 12, contentHash: "a".repeat(64) });

describe("DEV-130 drawing revision file readiness", () => {
  it("does not count an inspection report as a missing or duplicate engineering PDF", () => {
    const files = [file("A.SLDDRW", "drawing_2d"), file("A.SLDPRT", "cad_3d"), file("A.DWG", "dwg_dxf"),
      file("inspection.PDF", "other")];
    expect(evaluateDrawingRevisionFileReadiness(files, "formal").blockers.map(entry => entry.code)).toEqual(["FORMAL_PDF_REQUIRED"]);
    expect(evaluateDrawingRevisionFileReadiness([...files, file("A.PDF", "pdf")], "formal").ready).toBe(true);
  });
  it("allows research with only current SolidWorks 2D and 3D", () => {
    const result = evaluateDrawingRevisionFileReadiness([file("A.SLDDRW", "drawing_2d"), file("A.SLDPRT", "cad_3d")], "research");
    expect(result.ready).toBe(true);
    expect(result.blockers).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("requires exact PDF and DWG for formal and does not accept DXF", () => {
    const result = evaluateDrawingRevisionFileReadiness([file("A.SLDDRW", "drawing_2d"), file("A.SLDPRT", "cad_3d"), file("A.DXF", "dwg_dxf")], "formal");
    expect(result.blockers.map((entry) => entry.code)).toEqual(["FORMAL_PDF_REQUIRED", "FORMAL_DWG_REQUIRED"]);
  });

  it("blocks duplicates and unreadable PDF but keeps filename mismatch non-blocking", () => {
    const duplicate = evaluateDrawingRevisionFileReadiness([
      file("A.SLDDRW", "drawing_2d"), file("A.SLDPRT", "cad_3d"), file("A.PDF", "pdf", "pdf-1"), file("A-copy.PDF", "pdf", "pdf-2"), file("A.DWG", "dwg_dxf")
    ], "formal");
    expect(duplicate.blockers[0]?.code).toBe("FORMAL_PDF_DUPLICATE");

    const unreadable = evaluateDrawingRevisionFileReadiness([
      file("A.SLDDRW", "drawing_2d"), file("A.SLDPRT", "cad_3d"), { ...file("A.PDF", "pdf"), readable: false }, file("A.DWG", "dwg_dxf")
    ], "formal");
    expect(unreadable.blockers.map((entry) => entry.code)).toContain("FORMAL_PDF_REQUIRED");

    const mismatch = evaluateDrawingRevisionFileReadiness([
      file("A.SLDDRW", "drawing_2d"), file("A.SLDPRT", "cad_3d"), file("B.PDF", "pdf"), file("C.DWG", "dwg_dxf")
    ], "formal");
    expect(mismatch.ready).toBe(true);
    expect(mismatch.warnings).toEqual([expect.objectContaining({ code: "FORMAL_2D_FILENAME_MISMATCH" })]);
  });
});
