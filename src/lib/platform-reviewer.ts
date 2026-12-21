import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";

/** Only the platform appointment matched by the login snapshot overrides assignment. */
export function platformReviewer(verified?: VerifiedPrincipalRequest) {
  const grant = verified?.permissions?.applicationAdministrator;
  return verified && grant?.[1] && grant[2] === "application_system_admin" && grant[3] &&
    grant[3] === verified.permissions?.platformGrantId
    ? { principalId: verified.session.principalId, profileId: verified.profile.pdmUserId } : undefined;
}
