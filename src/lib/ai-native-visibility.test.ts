import { describe, expect, it } from "vitest";
import { findNativeOperation, nativeOperationVisible } from "./ai-native-dispatch";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";

const database = {} as AsyncDatabaseClient;
function actor(admin = false) {
  return { profile: { companyId: "company-jenfu", pdmUserId: "profile" },
    session: { principalId: "principal" }, permissions: {
      scopes: [["workspace", "company-jenfu"]], permissions: {},
      ...(admin ? { applicationAdministrator: [0, true, "application_system_admin", "admin"] } : {})
    } } as unknown as VerifiedPrincipalRequest;
}
describe("native discriminator discovery", () => {
  it("exposes the mixed file reader without requiring the approval-only branch", async () => {
    expect(await nativeOperationVisible(database, actor(),
      findNativeOperation("native.pdm.file_assets.by_file_asset_id.get"))).toBe(true);
  });
  it("preserves authenticated resource branches and existing null-policy draft entries", async () => {
    const op = findNativeOperation("native.pdm.file_assets.by_file_asset_id.get");
    const authenticated = { ...op,
      policies: op.policies.filter(policy => policy.authorizationMode === "authenticated_domain") } as typeof op;
    expect(await nativeOperationVisible(database, actor(), authenticated)).toBe(true);
    for (const name of ["native.numbering.records.by_root_code.draft.get", "native.numbering.records.by_root_code.draft.delete"])
      expect(await nativeOperationVisible(database, actor(), findNativeOperation(name))).toBe(true);
  });
  it("keeps explicit-only permission denial and administrator visibility", async () => {
    const op = findNativeOperation("native.admin.accounts.get");
    expect(await nativeOperationVisible(database, actor(), op)).toBe(false);
    expect(await nativeOperationVisible(database, actor(true), op)).toBe(true);
  });
});
