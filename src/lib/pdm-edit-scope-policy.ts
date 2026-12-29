import { createHash } from "node:crypto";

export type PdmEditScopeActor = {
  role?: string | null;
  roles?: readonly string[] | null;
};

const PDM_NON_OWNER_EDIT_ROLES = new Set([
  "Engineer",
  "engineer",
  "rd",
  "R&D Manager",
  "Admin",
  "rd_manager",
  "pdm_admin",
  "system_admin",
  "application_system_admin"
]);

export function hasPdmNonOwnerEditScope(actor: PdmEditScopeActor) {
  const roles = [actor.role, ...(actor.roles ?? [])]
    .map((role) => String(role ?? "").trim())
    .filter(Boolean);
  return roles.some((role) => PDM_NON_OWNER_EDIT_ROLES.has(role));
}

/** The role must come from the decision for this operation on this resource. */
export function allowsPartWorkHandoff(decision?: {
  allowed: boolean; roleCode?: string | null; principalId?: string; permissionCode?: string;
}) {
  if (!decision?.allowed) return false;
  if (hasPdmNonOwnerEditScope({ role: decision.roleCode })) return true;
  const env = process.env;
  if (env.K_SERVICE !== "ai-pdm-stg" || env.PDM_DEPLOYMENT_ENV !== "staging" ||
      env.GOOGLE_CLOUD_PROJECT !== "jenfu-platform-nonprod" || env.PDM_CLOUD_SQL_DATABASE !== "jenfu_stg" ||
      decision.permissionCode !== "numbering.workspace.update" || !decision.principalId ||
      !decision.roleCode || !/^custom_[0-9a-f]{32}$/.test(decision.roleCode)) return false;
  // Pin each staging grant to both the authenticated principal and the immutable role.
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  const binding = hash(JSON.stringify([decision.principalId, decision.roleCode]));
  const grants = env.PDM_STG_PART_HANDOFF_BINDINGS?.split(",");
  if (!grants) {
    console.info(JSON.stringify({ event: "stg_part_handoff_unconfigured",
      actorHash: hash(decision.principalId), roleHash: hash(decision.roleCode), binding }));
    return false;
  }
  return grants.includes(binding);
}

export function canEditPdmOwnedResource(input: {
  actorId: string;
  ownerId: string | null | undefined;
  canEditNonOwned: boolean;
}) {
  return !input.ownerId || input.ownerId === input.actorId || input.canEditNonOwned;
}

export function canEditPdmOwnedResourceInCompany(input: {
  actorId: string;
  actorCompanyId: string;
  ownerId: string | null | undefined;
  resourceCompanyId: string;
  actor: PdmEditScopeActor;
}) {
  return input.actorCompanyId === input.resourceCompanyId && canEditPdmOwnedResource({
    actorId: input.actorId,
    ownerId: input.ownerId,
    canEditNonOwned: hasPdmNonOwnerEditScope(input.actor)
  });
}
