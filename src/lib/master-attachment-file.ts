import { getFileExtension } from "@/lib/file-name";

const allowedAttachmentExtensions = new Set([
  "sldprt",
  "sldasm",
  "slddrw",
  "step",
  "stp",
  "iges",
  "igs",
  "igf",
  "x_t",
  "x_b",
  "sat",
  "stl",
  "jt",
  "dwg",
  "dxf",
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
  "txt",
  "html",
  "htm",
  "zip",
  "png",
  "jpg",
  "jpeg"
]);

export function validateAttachmentFile(filename: string, fileSize: number, maxFileBytes: number) {
  const ext = getFileExtension(filename);
  if (!allowedAttachmentExtensions.has(ext)) throw new Error("MASTER_ATTACHMENT_EXTENSION_NOT_ALLOWED");
  if (fileSize <= 0) throw new Error("MASTER_ATTACHMENT_FILE_EMPTY");
  if (fileSize > maxFileBytes) throw new Error("MASTER_ATTACHMENT_FILE_TOO_LARGE");
  return ext;
}

export function inferAttachmentMimeType(filename: string) {
  const ext = getFileExtension(filename);
  if (ext === "pdf") return "application/pdf";
  if (ext === "dwg") return "application/acad";
  if (ext === "dxf") return "image/vnd.dxf";
  if (ext === "csv") return "text/csv";
  if (ext === "txt") return "text/plain";
  if (ext === "html" || ext === "htm") return "text/html";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "zip") return "application/zip";
  return "application/octet-stream";
}
