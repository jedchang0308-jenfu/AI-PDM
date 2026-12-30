import { createHash } from "node:crypto";
import type { PrincipalWorkspaceDecision } from "@/lib/jenfu-principal-permission-service";

// The impact digest binds company, entity type, ID, code, status and all dependencies.
// Neither a submit permission nor an existing handoff grant authorizes obsolescence.
function allowsStagingObsolete(
  review: boolean,
  decision: PrincipalWorkspaceDecision | null,
  impact: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now()
) {
  if (env.K_SERVICE !== "ai-pdm-stg" || env.PDM_DEPLOYMENT_ENV !== "staging" ||
    env.GOOGLE_CLOUD_PROJECT !== "jenfu-platform-nonprod" || env.PDM_CLOUD_SQL_DATABASE !== "jenfu_stg" ||
    !decision?.allowed || decision.platformSuperAdmin || !decision.assignmentId || !decision.principalId ||
    decision.permissionCode !== (review ? "approval.request.decide" : "numbering.candidate.review.submit") ||
    !decision.roleCode || !/^custom_[a-f0-9]{32}$/.test(decision.roleCode) ||
    !impact || !/^[a-f0-9]{64}$/.test(impact)) return false;
  const grant = env.PDM_STG_PART_OBSOLETE_REQUEST?.split(":");
  if (!grant || grant.length !== 6) return false;
  const [start, end, version, fingerprint, bindings, reviewer] = grant;
  if (![start, end].every(value => /^\d{13}$/.test(value)) ||
    now < Number(start) || now >= Number(end) || Number(end) - Number(start) > 1800000 ||
    version !== String(decision.publishedAssignmentVersion) || fingerprint !== impact ||
    !/^[a-f0-9]{64}$/.test(reviewer)) return false;
  const identities = bindings.split(".");
  if (identities.length > 2 || identities.some(id => !/^[a-f0-9]{64}$/.test(id))) return false;
  const actor = createHash("sha256").update(JSON.stringify([decision.principalId,decision.roleCode])).digest("hex");
  const isReviewer = createHash("sha256").update(decision.principalId).digest("hex") === reviewer;
  if (review) return isReviewer && !identities.includes(actor);
  return !isReviewer && identities.includes(actor) && env.PDM_STG_PART_HANDOFF_BINDINGS?.split(",").includes(actor) === true;
}

export const allowsStagingPartObsoleteRequest = allowsStagingObsolete.bind(null, false);
export const allowsStagingPartObsoleteDecision = allowsStagingObsolete.bind(null, true);
