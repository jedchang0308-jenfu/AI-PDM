import { afterEach, expect, it, vi } from "vitest";
import { detectAiOcrCandidates } from "@/lib/ai-ocr-adapter";
import { extractCadReferences } from "@/lib/cad-extraction";
import { replaceInvalidFilenameCharacters, sanitizeUploadFilename } from "@/lib/file-name";
import { inferAttachmentMimeType, validateAttachmentFile } from "@/lib/master-attachment-file";
import { isMetadataSidecarFilename } from "@/lib/pdm-metadata";
import { extractNativeCadMetadata } from "@/lib/pdm-metadata-adapter";
import { inferRevisionPackageRole } from "@/lib/revision-package";
import { normalizeFileRole, validateUploadedFiles } from "@/lib/validation";

afterEach(() => vi.unstubAllEnvs());

it("keeps extractor names untrimmed and applies the upload fallback only to uploads", () => {
  const name = " 零件:/\\?\u0001📐.PDF ";
  expect(replaceInvalidFilenameCharacters(name)).toBe(" 零件_____📐.PDF ");
  expect(sanitizeUploadFilename(name)).toBe("零件_____📐.PDF");
  expect(sanitizeUploadFilename("   ")).toBe("uploaded-file");
  expect(replaceInvalidFilenameCharacters("   ")).toBe("   ");
});

it("checks attachment format before size and preserves MIME fallbacks", () => {
  expect(validateAttachmentFile(" a.01.STL ", 10, 10)).toBe("stl");
  expect(() => validateAttachmentFile(".pdf", 0, 10)).toThrow("MASTER_ATTACHMENT_EXTENSION_NOT_ALLOWED");
  expect(() => validateAttachmentFile("a.pdf", 0, 10)).toThrow("MASTER_ATTACHMENT_FILE_EMPTY");
  expect(() => validateAttachmentFile("a.pdf", 11, 10)).toThrow("MASTER_ATTACHMENT_FILE_TOO_LARGE");
  expect(inferAttachmentMimeType("A.DXF")).toBe("image/vnd.dxf");
  expect(inferAttachmentMimeType("A.SLDPRT")).toBe("application/octet-stream");
});

it.each([
  [" A.02.SLDPRT ", "sldprt", "cad_3d", true],
  ["圖面.SLDDRW", "slddrw", "drawing_2d", true],
  ["a.DxF", "dwg", "dwg_dxf", true],
  ["a..pDf", "pdf", "pdf", true],
  ["a.X_T", "other", "intermediate", true],
  ["a.STL", "other", "intermediate", false],
  [".pdf", "other", "other", false],
  ["a.pdf.", "other", "other", false],
  ["pdf", "other", "other", false]
] as const)("keeps upload and revision rules distinct for %s", (name, role, revisionRole, allowed) => {
  expect(normalizeFileRole(name)).toBe(role);
  expect(inferRevisionPackageRole(name)).toBe(revisionRole);
  expect(validateUploadedFiles([new File(["x"], name)], 1)).toEqual(allowed ? [] : ["不支援的檔案類型：" + name]);
});

it("uses the last extension for embedded CAD data, sidecars and OCR", async () => {
  vi.stubEnv("PDM_CAD_REFERENCE_EXTRACTOR_CMD", "");
  vi.stubEnv("PDM_METADATA_EXTRACTOR_CMD", "");
  const cad = new File(['AI_PDM_REFERENCES:[{"filename":"p.SLDPRT"}]\nAI_PDM_METADATA:{"revision":"2"}'], " A.02.SLDASM ");
  const pdf = new File(['AI_PDM_OCR:{"revision":"2"}'], "圖.02.PDF ");
  const files = [cad, pdf, new File([pdf], ".pdf")];
  expect((await extractCadReferences(files)).references).toMatchObject([{ sourceFileRole: "sldasm", referencedFilename: "p.SLDPRT" }]);
  expect(await extractNativeCadMetadata(files)).toMatchObject([{ metadata: { revision: "2" } }]);
  expect(isMetadataSidecarFilename("pdm.02.JSON ")).toBe(true);
  expect((await detectAiOcrCandidates(files)).candidates).toMatchObject([{ source: "圖.02.PDF", value: "2" }]);
});
