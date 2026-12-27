import { describe, expect, it } from "vitest";
import { numberingUserScopeWithVerifiedActor, resolveNumberingPermissionResourceScope } from "./numbering-permission-guard";
import { NUMBERING_NAV_PERMISSION_BY_PATH, NUMBERING_ACTION_PERMISSION_CODES, permitsNumberingNavigation } from "./numbering-permission-codes";

// numbering-permission-guard
describe("DEV-005 numbering resource scope", () => {
  it("defaults workspace scope to the authenticated company", () => {
    const scope = resolveNumberingPermissionResourceScope(
      new Request("http://localhost/api/numbering/search"),
      {},
      "JENFU"
    );
    expect(scope).toEqual({ workspaceCode: "JENFU", projectCode: null });
  });

  it.each(["projectCode", "project", "projectId"])("does not trust caller-supplied project scope from %s", (key) => {
    const scope = resolveNumberingPermissionResourceScope(
      new Request(`http://localhost/api/numbering/search?${key}=PROJECT-001`),
      {},
      "JENFU"
    );
    expect(scope).toEqual({ workspaceCode: "JENFU", projectCode: null });
  });

  it("keeps explicit null and explicit project scope", () => {
    const scope = resolveNumberingPermissionResourceScope(
      new Request("http://localhost/api/numbering/search?projectCode=IGNORED"),
      { workspaceCode: null, projectCode: "PROJECT-002" },
      "JENFU"
    );
    expect(scope).toEqual({ workspaceCode: null, projectCode: "PROJECT-002" });
  });

  it("keeps verified authorization context available to later checks without serializing identity claims", () => {
    const actor = {
      identityIssuer: "https://securetoken.google.com/jenfu-test",
      identitySubject: "uid-001",
      principalId: "principal-001",
      employeeId: "employee-001",
      localPrincipalId: "local-user-001",
      companyId: "company-jenfu"
    };
    const user = numberingUserScopeWithVerifiedActor({ id: "local-user-001", role: "Engineer", company_id: "company-jenfu" }, actor);
    expect(user.authorizationActor).toEqual(actor);
    expect(Object.keys(user)).not.toContain("authorizationActor");
    expect(JSON.stringify(user)).not.toContain("principal-001");
  });
});

// numbering-navigation-permissions
describe('navigation uses the same typed capability as its API', () => {
  it('uses settings action even when a same-named page is denied', () => {
    expect(permitsNumberingNavigation({ pages: { 'settings.admin_matrix': false },
      actions: { 'settings.admin_matrix': true } }, NUMBERING_NAV_PERMISSION_BY_PATH['/settings'])).toBe(true)
  })
  it('requires drawing page and never borrows a same-named action', () => {
    const requirement = NUMBERING_NAV_PERMISSION_BY_PATH['/numbering/drawings']
    expect(requirement).toEqual({ kind: 'page', code: 'numbering.drawings.view' })
    expect(permitsNumberingNavigation({ pages: {}, actions: { 'numbering.drawings.view': true } }, requirement)).toBe(false)
  })
  it('shares actual approval inbox action between nav, permission response and badge', () => {
    expect(NUMBERING_NAV_PERMISSION_BY_PATH['/approvals']).toEqual({ kind: 'action', code: 'approval.inbox.view' })
    expect(NUMBERING_ACTION_PERMISSION_CODES).toContain('approval.inbox.view')
    expect(permitsNumberingNavigation({ pages: { 'numbering.approvals': false },
      actions: { 'approval.inbox.view': true } }, NUMBERING_NAV_PERMISSION_BY_PATH['/approvals'])).toBe(true)
  })
})
