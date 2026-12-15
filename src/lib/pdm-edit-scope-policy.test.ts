import { describe, expect, it } from "vitest";
import { canEditPdmOwnedResourceInCompany, hasPdmNonOwnerEditScope } from "@/lib/pdm-edit-scope-policy";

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
