export function getFileExtension(filename: string) {
  const normalized = filename.trim().toLowerCase();
  const index = normalized.lastIndexOf(".");
  return index > 0 && index < normalized.length - 1 ? normalized.slice(index + 1) : "";
}

export function replaceInvalidFilenameCharacters(filename: string) {
  return filename.replace(/[<>:"/\\|?*\u0000-\u001F]/gu, "_");
}

export function sanitizeUploadFilename(filename: string) {
  return replaceInvalidFilenameCharacters(filename).trim() || "uploaded-file";
}
