import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";

const mocks = vi.hoisted(() => ({
  priority: vi.fn(), entitlement: vi.fn(), projectedEntitlement: vi.fn(), catalog: vi.fn()
}));
vi.mock("@/lib/jenfu-principal-role-catalog", () => ({
  requirePublishedPrincipalCatalog: mocks.catalog
}));
vi.mock("@/lib/repositories/access-control-async-repository", () => ({
  AsyncAccessControlRepository: class {
    getEnforcedRolePriority = mocks.priority;
    requireRolePriorityCoverage(required: string[], priority: string[]) {
      if (required.some(role => !priority.includes(role))) throw new Error("ACCESS_CONTROL_ROLE_PRIORITY_INCOMPLETE");
      return priority;
    }
  }
}));
vi.mock("@/lib/repositories/jenfu-entitlement-repository", () => ({
  JenfuEntitlementRepository: class {
    evaluatePermissions = mocks.entitlement;
    evaluatePublishedAssignments = mocks.projectedEntitlement;
  },
  JenfuEntitlementRepositoryError: class extends Error {
    constructor(readonly code: string) { super(code); }
  }
}));

import { platformReviewer } from "@/lib/platform-reviewer";
import { selectPrincipalReviewerIdentityInSnapshot, selectPrincipalReviewerInSnapshot } from
  "@/lib/repositories/pdm-principal-reviewer-selector";
import { JenfuEntitlementRepositoryError } from
  "@/lib/repositories/jenfu-entitlement-repository";

const candidate = (principalId: string, profileId: string, subject = `${principalId}-subject`) => ({
  principal_id: principalId, pdm_user_id: profileId, employee_id: `${principalId}-employee`,
  identity_issuer: "issuer", identity_subject: subject
});
function client(rows: ReturnType<typeof candidate>[], isolation = "repeatable read") {
  return { kind: "postgres", transactionScope: "postgres",
    queryOne: vi.fn(async () => ({ isolation_level: isolation,
      decision_at: "2026-09-25T00:00:00.000Z" })),
    query: vi.fn(async () => rows)
  } as unknown as AsyncDatabaseClient;
}
const input = { companyId: "company-jenfu", ownerUserId: "owner-profile" };

describe("principal reviewer selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.catalog.mockResolvedValue({ roles: [] });
    mocks.priority.mockImplementation(async (required: string[]) => {
      const priority = ["rd_manager", "pdm_admin"];
      if (required.some(role => !priority.includes(role))) throw new Error("ACCESS_CONTROL_ROLE_PRIORITY_INCOMPLETE");
      return priority;
    });
    mocks.entitlement.mockImplementation(async ([request]) => [{
      decisionCode: "allowed", role: { roleCode:
        request.actor.principalId === "principal-manager" ? "rd_manager" : "pdm_admin" }
    }]);
  });
  it("accepts a qualified application administrator as reviewer in the static catalog", async () => {
    mocks.entitlement.mockResolvedValue([{ decisionCode: "allowed", role: { roleCode: "application_system_admin" } }]);
    await expect(selectPrincipalReviewerInSnapshot(client([candidate("app-administrator", "app-admin-profile")]), input))
      .resolves.toBe("app-admin-profile");
    await expect(selectPrincipalReviewerInSnapshot(client([candidate("app-administrator", input.ownerUserId)]), input))
      .rejects.toMatchObject({ status: 409 });
  });

  it("keeps the normal reviewer and supports an inherited owner when no other reviewer exists", async () => {
    const fallback = platformReviewer({ profile:{pdmUserId:input.ownerUserId,companyId:input.companyId},
      session:{principalId:"root"}, permissions:{platformGrantId:"root-grant",
        applicationAdministrator:[0,true,"application_system_admin","root-grant"]} } as
        import("@/lib/jenfu-principal-request-guard").VerifiedPrincipalRequest);
    expect(fallback).toEqual({principalId:"root",profileId:input.ownerUserId});
    await expect(selectPrincipalReviewerInSnapshot(client([]),{...input,fallback})).resolves.toBe(input.ownerUserId);
    mocks.entitlement.mockResolvedValue([{decisionCode:"allowed",role:{roleCode:"rd_manager"}}]);
    await expect(selectPrincipalReviewerInSnapshot(client([candidate("other","other-profile")]),
      {...input,fallback})).resolves.toBe("other-profile");
  });

  it("uses current principal account and typed producer candidates in the caller snapshot", async () => {
    const snapshot = client([
      candidate("principal-admin", "profile-admin"),
      candidate("principal-manager", "profile-manager")
    ]);
    await expect(selectPrincipalReviewerInSnapshot(snapshot, input))
      .resolves.toBe("profile-manager");
    expect(mocks.priority).toHaveBeenCalledWith([]);
    expect(mocks.catalog).toHaveBeenCalledWith(snapshot);
    expect(snapshot.query).toHaveBeenCalledWith(expect.stringContaining(
      "JOIN orgmaster_contract.v_active_principal_accounts_v1 typed"),
    { companyId: input.companyId });
    const sql = vi.mocked(snapshot.query).mock.calls[0][0];
    expect(sql).not.toContain("principal_identity_cutovers");
    expect(sql).toContain("account.account_status = 'active'");
    expect(sql).not.toContain("users.role");
  });

  it("returns the canonical reviewer subject with the historical profile FK", async () => {
    const snapshot = client([
      candidate("principal-owner", "owner-profile"),
      candidate("principal-manager", "profile-manager")
    ]);
    await expect(selectPrincipalReviewerIdentityInSnapshot(snapshot, input))
      .resolves.toEqual({ principalId: "principal-manager", profileId: "profile-manager" });
    expect(mocks.entitlement).toHaveBeenCalledTimes(2);
  });

  it("selects an offline projected reviewer and locks their row without upstream SQL", async () => {
    vi.stubEnv("PDM_SESSION_REVOCATION_ENABLED", "1");
    vi.stubEnv("PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED", "1");
    try {
      const snapshot = client([{
        ...candidate("principal-manager", "profile-manager"),
        projected_grants: [{
          employee_id: "principal-manager-employee", subject_kind: "employee", target_principal_id: null,
          stable_role_id: "role-rd-manager", role_code: "rd_manager", catalog_version: "catalog-1",
          scope_kind: "workspace", scope_key: "current", grant_kind: "direct",
          admin_catalog_sha256: null, role_definition_hash: null
        }]
      } as ReturnType<typeof candidate>]);
      mocks.projectedEntitlement.mockReturnValue([{ decisionCode: "allowed", role: { roleCode: "rd_manager" } }]);
      await expect(selectPrincipalReviewerIdentityInSnapshot(snapshot, input))
        .resolves.toEqual({ principalId: "principal-manager", profileId: "profile-manager" });
      expect(mocks.entitlement).not.toHaveBeenCalled();
      expect(snapshot.query).toHaveBeenCalledWith(expect.stringContaining("reviewer_authority_intervals"), { companyId: input.companyId });
      expect(snapshot.queryOne).toHaveBeenLastCalledWith(expect.stringContaining("FOR SHARE OF authority"),
        { principalId: "principal-manager" });
      expect(mocks.projectedEntitlement).toHaveBeenCalledExactlyOnceWith(expect.any(Array),
        [expect.objectContaining({ roleCode: "rd_manager", scopeKey: "current" })], expect.any(Date));
    } finally { vi.unstubAllEnvs(); }
  });

  it("does not nominate a candidate without published OrgMaster authority", async () => {
    mocks.entitlement.mockRejectedValue(new JenfuEntitlementRepositoryError("entitlement_authority_unknown"));
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-manager", "profile-manager")
    ]), input)).rejects.toMatchObject({ status: 409 });
  });

  it("does not choose a reviewer when the published v4 catalog is unavailable", async () => {
    mocks.catalog.mockRejectedValue(new Error("principal_dependency_unavailable"));
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-manager", "profile-manager")
    ]), input)).rejects.toThrow("principal_dependency_unavailable");
    expect(mocks.entitlement).not.toHaveBeenCalled();
  });

  it("prefers a different eligible reviewer when role priority is equal", async () => {
    mocks.entitlement.mockResolvedValue([{ decisionCode: "allowed",
      role: { roleCode: "rd_manager" } }]);
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-owner", "owner-profile"),
      candidate("principal-peer", "peer-profile")
    ]), input)).resolves.toBe("peer-profile");
  });

  it("never nominates the owner even when the owner has a higher-priority reviewer role", async () => {
    mocks.entitlement.mockImplementation(async ([request]) => [{
      decisionCode: "allowed", role: { roleCode:
        request.actor.principalId === "principal-owner" ? "rd_manager" : "pdm_admin" }
    }]);
    await expect(selectPrincipalReviewerIdentityInSnapshot(client([
      candidate("principal-owner", "owner-profile"),
      candidate("principal-peer", "peer-profile")
    ]), input)).resolves.toEqual({ principalId: "principal-peer", profileId: "peer-profile" });
  });

  it("does not nominate an explicitly denied candidate", async () => {
    mocks.entitlement.mockResolvedValue([{ decisionCode: "permission_explicit_deny" }]);
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-manager", "profile-manager")
    ]), input)).rejects.toMatchObject({ status: 409 });
  });

  it("skips a candidate without published authority while retaining a proved peer", async () => {
    mocks.entitlement.mockImplementation(async ([request]) => {
      if (request.actor.principalId === "principal-unknown") {
        throw new JenfuEntitlementRepositoryError("entitlement_authority_unknown");
      }
      return [{ decisionCode: "allowed", role: { roleCode: "rd_manager" } }];
    });
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-unknown", "profile-unknown"),
      candidate("principal-manager", "profile-manager")
    ]), input)).resolves.toBe("profile-manager");
  });

  it("evaluates reviewer eligibility once per principal across aliases", async () => {
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-one", "profile-one", "first"),
      candidate("principal-one", "profile-one", "second")
    ]), input)).resolves.toBe("profile-one");
    expect(mocks.entitlement).toHaveBeenCalledTimes(1);
  });

  it("propagates grant drift reported by the principal-keyed entitlement reader", async () => {
    mocks.entitlement.mockRejectedValue(new JenfuEntitlementRepositoryError("entitlement_contract_mismatch"));
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-one", "profile-one", "first"),
      candidate("principal-one", "profile-one", "second")
    ]), input)).rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
  });

  it("fails closed on an unproved snapshot or no eligible principal", async () => {
    const poolFacade = client([]) as AsyncDatabaseClient & { transactionScope?: "postgres" };
    delete poolFacade.transactionScope;
    await expect(selectPrincipalReviewerInSnapshot(poolFacade, input))
      .rejects.toThrow("PRINCIPAL_REVIEWER_SNAPSHOT_REQUIRED");
    await expect(selectPrincipalReviewerInSnapshot(client([], "read committed"), input))
      .rejects.toThrow("PRINCIPAL_REVIEWER_SNAPSHOT_REQUIRED");
    await expect(selectPrincipalReviewerInSnapshot(client([]), input))
      .rejects.toMatchObject({ status: 409 });
  });
});


describe("release reviewer published capability", () => {
  it("requires decide and publish from the same principal grant evaluation", async () => {
    mocks.priority.mockResolvedValue(["rd_manager", "pdm_admin"]);
    mocks.catalog.mockResolvedValue({ roles: [] });
    mocks.entitlement.mockImplementation(async (requests: Array<{ permissionCode: string }>) =>
      requests.map(request => ({
        decisionCode: request.permissionCode === "numbering.publish"
          ? "permission_not_granted" : "allowed",
        role: { roleCode: "rd_manager" }
      })));
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-manager", "manager-profile")
    ]), { ...input, requirePublish: true })).rejects.toMatchObject({ status: 409 });
    expect(mocks.entitlement).toHaveBeenLastCalledWith(expect.arrayContaining([
      expect.objectContaining({ permissionCode: "approval.request.decide" }),
      expect.objectContaining({ permissionCode: "numbering.publish" })]), expect.any(Date));
  });
});


describe("DEV-123 dynamic reviewer capability", () => {
  it("nominates a scoped custom drawing reviewer without requiring unrelated review actions or a fixed role name", async () => {
    mocks.priority.mockResolvedValue(["rd_manager", "pdm_admin"]);
    mocks.catalog.mockResolvedValue({
      catalogVersion: "ai-pdm.role-policy.10000000-0000-4000-8000-000000000030",
      roles: [{ roleCode: "custom_drawing_review" }]
    });
    mocks.entitlement.mockImplementation(async (requests: Array<{ permissionCode: string }>) =>
      requests.map(request => ({ decisionCode: request.permissionCode === "pdm.drawing.review" ? "allowed" : "permission_not_granted",
        role: { roleCode: "custom_drawing_review" } })));
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-reviewer", "profile-reviewer")
    ]), { ...input, resourceGroup: "drawing" })).resolves.toBe("profile-reviewer");
    expect(mocks.entitlement).toHaveBeenLastCalledWith([
      expect.objectContaining({ permissionCode: "pdm.drawing.review",
        rolePriority: ["rd_manager", "pdm_admin", "custom_drawing_review", "application_system_admin"] })
    ], expect.any(Date));
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-reviewer", "profile-reviewer")
    ]), { ...input, resourceGroup: "drawing", requirePublish: true })).rejects.toMatchObject({ status: 409 });
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-reviewer", "owner-profile")
    ]), { ...input, resourceGroup: "drawing" })).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    ["parent denial", "pdm.drawing.review"],
    ["model denial", "pdm.model.review"]
  ])("requires both drawing and model review when the submitted target has CAD (%s)", async (_label, deniedCode) => {
    mocks.catalog.mockResolvedValue({
      catalogVersion: "ai-pdm.role-policy.10000000-0000-4000-8000-000000000030",
      roles: [{ roleCode: "custom_drawing_review" }]
    });
    mocks.entitlement.mockImplementation(async (requests: Array<{ permissionCode: string }>) =>
      requests.map(request => ({ decisionCode: request.permissionCode === deniedCode
        ? "permission_not_granted" : "allowed", role: { roleCode: "custom_drawing_review" } })));
    await expect(selectPrincipalReviewerInSnapshot(client([
      candidate("principal-reviewer", "profile-reviewer")
    ]), { ...input, resourceGroup: "drawing", resourceGroups: ["drawing", "model"] }))
      .rejects.toMatchObject({ status: 409 });
    expect(mocks.entitlement).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ permissionCode: "pdm.drawing.review" }),
      expect.objectContaining({ permissionCode: "pdm.model.review" })
    ]), expect.any(Date));
  });
});
