import { sha256Canonical } from "@/lib/drawing-recognition-hash";
import { isEngineeringSourceRole } from "@/lib/drawing-recognition-contract";

export type EngineeringSource = { source_role: string; content_hash: string | null };
/** Only the revision's bound engineering uses participate. A PDF attached as
 * supporting evidence ('other') is never promoted to an engineering drawing. */
export function engineeringSource(source: EngineeringSource) {
  return isEngineeringSourceRole(source.source_role);
}

export function engineeringSourceFingerprint(sources: EngineeringSource[]) {
  return sha256Canonical(sources.filter(engineeringSource)
    .map(source => [source.source_role, source.content_hash])
    .sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b), "en")));
}

export type LayoutFile = {
  fileAssetId: string; contentHash: string | null; storageGeneration: string | null;
  sourceRole: string; fileName: string;
};
export function layoutComparison(previous: LayoutFile[], current: LayoutFile[]) {
  if (!previous.length || previous.length !== current.length ||
    [...previous,...current].some(file => !file.contentHash || !file.sourceRole)) return null;
  const remaining = [...current];
  const changed = previous.filter(file => {
    const match = remaining.findIndex(candidate => candidate.sourceRole === file.sourceRole && candidate.contentHash === file.contentHash);
    if (match < 0) return true;
    remaining.splice(match, 1);
    return false;
  });
  // Do not guess which drawing was replaced when several files with the same
  // purpose have changed. Require a fresh batch for that ambiguous case.
  if (!changed.length || new Set(changed.map(file => file.sourceRole)).size !== changed.length ||
    changed.some(file => remaining.filter(candidate => candidate.sourceRole === file.sourceRole).length !== 1)) return null;
  const pairs = changed.map(file => ({ before: file, after: remaining.find(candidate => candidate.sourceRole === file.sourceRole)! }));
  return { fingerprint:sha256Canonical({ previous,current }), changes:pairs.map(({before,after}) =>
    ({ role:before.sourceRole, previousFile:before.fileName, currentFile:after.fileName })) };
}
