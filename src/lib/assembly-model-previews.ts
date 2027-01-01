import type { AssemblyAnalysisResult } from "./assembly-analysis-result";
import type { AssemblyArchiveManifest } from "./assembly-archive";

export type AssemblyModelPreview = { entryKey: string; configuration: string; sourceSha256: string; png: string };
export type AssemblyModelPreviewDescriptor = Omit<AssemblyModelPreview, "png">;
const signature = Buffer.from("89504e470d0a1a0a", "hex");

export function selectAssemblyPreviews(result: Pick<AssemblyAnalysisResult,"mainEntryKey"|"configurations">, previews: AssemblyModelPreview[]) {
  if (!previews.length) return [];
  const allowed = new Set(result.configurations.flatMap(config => [JSON.stringify([result.mainEntryKey,config.name]),
    ...(config.structure?.rows ?? []).filter(row=>row.entryKey && !row.virtual && !row.suppressed).map(row=>JSON.stringify([row.entryKey,row.configuration]))]));
  const seen = new Set<string>();
  let bytes=0;
  return previews.filter(item=>{
    const key=JSON.stringify([item.entryKey,item.configuration]);
    const size=Buffer.byteLength(item.png,"base64");
    if(!allowed.has(key) || seen.has(key) || seen.size>=256 || bytes+size>2097152)return false;
    bytes+=size;
    seen.add(key);return true;
  });
}

/** Optional saved CAD images. They never affect reference completeness or BOM quantities. */
export function validateAssemblyModelPreviews(result: AssemblyAnalysisResult, manifest: AssemblyArchiveManifest) {
  if (result.previews === undefined) return;
  const invalid = () => { throw Object.assign(new Error("ASSEMBLY_PREVIEW_INVALID"), { status: 422 }); };
  if (!Array.isArray(result.previews) || result.previews.length > 256) invalid();
  const entries = new Map(manifest.entries.map(entry => [entry.entryKey, entry]));
  const allowed = new Set<string>();
  for (const config of result.configurations) {
    allowed.add(JSON.stringify([result.mainEntryKey, config.name]));
    for (const row of config.structure?.rows ?? []) if (row.entryKey && !row.virtual && !row.suppressed)
      allowed.add(JSON.stringify([row.entryKey, row.configuration]));
  }
  const seen = new Set<string>();
  let total = 0;
  for (const preview of result.previews!) {
    if (!preview || typeof preview !== "object") invalid();
    const entry = entries.get(preview.entryKey);
    const key = JSON.stringify([preview.entryKey, preview.configuration]);
    if (!entry || entry.sha256 !== preview.sourceSha256 || !allowed.has(key) || seen.has(key) ||
        typeof preview.png !== "string" || preview.png.length > 349528 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(preview.png)) invalid();
    seen.add(key);
    const bytes = Buffer.from(preview.png, "base64");
    total += bytes.length;
    if (bytes.length < 33 || bytes.length > 262144 || total > 2097152 ||
        !bytes.subarray(0, 8).equals(signature) || bytes.toString("ascii", 12, 16) !== "IHDR" ||
        !bytes.readUInt32BE(16) || !bytes.readUInt32BE(20) || bytes.readUInt32BE(16) > 2048 || bytes.readUInt32BE(20) > 2048) invalid();
  }
}

export function assemblyPreviewDescriptors(result: Pick<AssemblyAnalysisResult,"previews"> | null | undefined): AssemblyModelPreviewDescriptor[] {
  return (result?.previews ?? []).map(({ entryKey, configuration, sourceSha256 }) => ({ entryKey, configuration, sourceSha256 }));
}

/** Decode and re-encode outside the authorization transaction; never serve native bytes as arbitrary content. */
export async function assemblyModelPreviewResponse(preview: AssemblyModelPreview | undefined) {
  if (!preview) return new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });
  const sharp = (await import("sharp")).default;
  const png = await sharp(Buffer.from(preview.png, "base64"), { limitInputPixels: 2048 * 2048 })
    .resize(512, 512, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "content-length": String(png.length),
    "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
