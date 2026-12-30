import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { allowsPartWorkHandoff, canEditPdmOwnedResourceInCompany, hasPdmNonOwnerEditScope } from "@/lib/pdm-edit-scope-policy";

describe("native application administrator edit scope", () => {
  it("accepts the native app-admin decision role for another owner's resource in the same company", () => {
    expect(canEditPdmOwnedResourceInCompany({ actorId: "verified-ceo-profile", actorCompanyId: "company-jenfu",
      ownerId: "another-profile", resourceCompanyId: "company-jenfu", actor: { roles: ["application_system_admin"] } })).toBe(true);
    expect(canEditPdmOwnedResourceInCompany({ actorId: "verified-ceo-profile", actorCompanyId: "company-jenfu",
      ownerId: "another-profile", resourceCompanyId: "company-other", actor: { roles: ["application_system_admin"] } })).toBe(false);
  });
  it("does not give the same scope to a CEO label, email or Platform administrator role", () => {
    for (const role of ["CEO", "ceo@example.test", "platform_super_admin"]) expect(hasPdmNonOwnerEditScope({ roles: [role] })).toBe(false);
  });
});

it("restricts staging part handoff to the approved principal and role pair", () => {
  const roleCode = "custom_" + "a".repeat(32);
  const decision = { allowed: true, roleCode, principalId: "test-01", permissionCode: "numbering.workspace.update" };
  const binding = createHash("sha256").update(JSON.stringify(["test-01", roleCode])).digest("hex");
  try {
    vi.stubEnv("K_SERVICE", "ai-pdm-stg");
    vi.stubEnv("PDM_DEPLOYMENT_ENV", "staging");
    vi.stubEnv("GOOGLE_CLOUD_PROJECT", "jenfu-platform-nonprod");
    vi.stubEnv("PDM_CLOUD_SQL_DATABASE", "jenfu_stg");
    vi.stubEnv("PDM_STG_PART_HANDOFF_BINDINGS", binding);
    expect(allowsPartWorkHandoff(decision)).toBe(true);
    expect(hasPdmNonOwnerEditScope({ role: roleCode })).toBe(false);
    for (const override of [{ allowed: false }, { principalId: "test-02" },
      { roleCode: "custom_" + "b".repeat(32) }, { permissionCode: "numbering.workspace.view" }])
      expect(allowsPartWorkHandoff({ ...decision, ...override })).toBe(false);
    vi.stubEnv("K_SERVICE", "ai-pdm-prod");
    expect(allowsPartWorkHandoff(decision)).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});
