/** UI mechanics only. Domain services retain resource and lifecycle authority. */
export type WorkbenchEditKind = "drawing" | "part" | "bom";
export type WorkbenchEditProof = { token: string; generation: number };
export type WorkbenchEditStatus = {
  editor: { id: string; name: string } | null;
  expiresAt: string | null;
  generation: number;
  owned: boolean;
};
export const WORKBENCH_EDIT_HEARTBEAT_MS = 20_000;
export const WORKBENCH_EDIT_LEASE_SECONDS = 90;

export function workbenchEditHeaders(proof: WorkbenchEditProof | null): Record<string, string> {
  return proof ? { "x-pdm-edit-token": proof.token, "x-pdm-edit-generation": String(proof.generation) } : {};
}

export function workbenchEditProof(request: Pick<Request, "headers">): WorkbenchEditProof | null {
  const token = request.headers.get("x-pdm-edit-token") ?? "";
  const generation = Number(request.headers.get("x-pdm-edit-generation"));
  if (!/^[a-zA-Z0-9_-]{32,128}$/u.test(token) || !Number.isSafeInteger(generation) || generation < 1) return null;
  return { token, generation };
}

export type PartWorkEdit = { workId: string; proof: WorkbenchEditProof | null };

export function partAttachmentEdit(request: Request): PartWorkEdit | null {
  if (!["x-pdm-work-id", "x-pdm-edit-token", "x-pdm-edit-generation"].some(key => request.headers.has(key))) return null;
  return { workId: request.headers.get("x-pdm-work-id") ?? "", proof: workbenchEditProof(request) };
}
