import { NUMBERING_ACTION_PERMISSION_CODES, NUMBERING_PAGE_PERMISSION_CODES } from "@/lib/numbering-permission-codes";
import { SHARED_REVIEW_ENTRY_PERMISSIONS, sharedReviewEntryAccess } from "@/lib/approval-workbench-contract";
import { JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-error";

export function workspaceProjectionPermissions(sharedReview: boolean) {
  return [
    ...NUMBERING_PAGE_PERMISSION_CODES.map(permissionCode => ({ permissionKind: "page" as const, permissionCode })),
    ...NUMBERING_ACTION_PERMISSION_CODES.map(permissionCode => ({ permissionKind: "action" as const, permissionCode })),
    ...(sharedReview ? SHARED_REVIEW_ENTRY_PERMISSIONS : [])
  ];
}

export function workspacePermissionProjection(results: readonly { allowed: boolean }[], sharedReview: boolean) {
  const offset = NUMBERING_PAGE_PERMISSION_CODES.length;
  const end = offset + NUMBERING_ACTION_PERMISSION_CODES.length;
  if (results.length !== end + (sharedReview ? SHARED_REVIEW_ENTRY_PERMISSIONS.length : 0)) {
    throw new JenfuPrincipalRequestError("principal_dependency_unavailable");
  }
  const pages = Object.fromEntries(NUMBERING_PAGE_PERMISSION_CODES.map((code, index) => [code, results[index]?.allowed === true]));
  const actions = Object.fromEntries(NUMBERING_ACTION_PERMISSION_CODES.map((code, index) => [code, results[offset + index]?.allowed === true]));
  const access = sharedReviewEntryAccess(results.slice(end));
  actions["approval.inbox.view"] ||= access.drawing || access.part || access.transfer;
  return { contractVersion: "ai-pdm.frontend-permission-projection.v1", applicationId: "ai-pdm",
    generatedAt: new Date().toISOString(), pages, actions };
}
