import { sha256Canonical } from "@/lib/drawing-recognition-hash";

export type EngineeringSource = { source_role: string; content_hash: string | null };
/** Only the revision's bound engineering uses participate. A PDF attached as
 * supporting evidence ('other') is never promoted to an engineering drawing. */
export function engineeringSource(source: EngineeringSource) {
  return ["pdf", "cad_3d", "drawing_2d", "dwg_dxf", "intermediate"].includes(source.source_role);
}

export function engineeringSourceFingerprint(sources: EngineeringSource[]) {
  return sha256Canonical(sources.filter(engineeringSource)
    .map(source => [source.source_role, source.content_hash])
    .sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b), "en")));
}
