import { describe, expect, it } from "vitest";
import {
  JENFU_ROUTE_PERMISSION_MAP,
  resolveJenfuRouteAuthorization,
  resolveJenfuRoutePolicy,
  resolveJenfuRoutePolicyFromRequest,
  validateJenfuRoutePermissionMap
} from "@/lib/jenfu-route-permission-map";
import type { JenfuRouteDiscriminator } from "@/lib/jenfu-route-permission-map";

describe("DEV-121 route authorization manifest", () => {
  it("retires the auxiliary context policies and preserves the exact denominator", () => {
    expect(JENFU_ROUTE_PERMISSION_MAP.denominator).toEqual({ uniqueFiles: 188, uniqueMethods: 219, policyEntries: 229 });
    const path = "src/app/api/numbering/openswx-metadata/drawing_revision/own-context/route.ts";
    expect(resolveJenfuRoutePolicy(path, "GET", { expectedPermissionCode: "numbering.recognition.review" })).toBeNull();
    expect(resolveJenfuRoutePolicy(path, "POST", { expectedPermissionCode: "numbering.recognition.run" })).toBeNull();
    expect(resolveJenfuRoutePolicy(path.replace("/route.ts", "/cancel/route.ts"), "POST", { expectedPermissionCode: "numbering.recognition.run" })).toBeNull();
  });
  it('binds existing export creation to the Principal workspace writer', () => {
    expect(resolveJenfuRoutePolicyFromRequest(new Request('https://pdm.test/api/numbering/export-jobs', { method: 'POST' }),
      'numbering.export.create')).toMatchObject({ scopeResolver: 'workspace', authorizationMode: 'permission' });
    expect(resolveJenfuRoutePolicyFromRequest(new Request('https://pdm.test/api/numbering/export-jobs'),
      'numbering.export.create')).toBeNull();
  });
  it("checks the declared denominator against actual entries and routes", () => {
    expect(validateJenfuRoutePermissionMap()).toEqual(JENFU_ROUTE_PERMISSION_MAP.denominator);
  });

  it("includes the company parser device registration route policy", () => {
    expect(resolveJenfuRoutePolicy("src/app/api/settings/windows-service/devices/route.ts", "POST", {}))
      .toMatchObject({
        authorizationMode: "authenticated_domain",
        permissionCode: null,
        scopeResolver: "workspace"
      });
  });

  it("fails closed on stale denominator or duplicate policy keys", () => {
    expect(() => validateJenfuRoutePermissionMap({
      ...JENFU_ROUTE_PERMISSION_MAP,
      denominator: { ...JENFU_ROUTE_PERMISSION_MAP.denominator, uniqueFiles: 57 }
    })).toThrowError("ROUTE_PERMISSION_MAP_DENOMINATOR_DRIFT");

    const duplicatedEntries = [...JENFU_ROUTE_PERMISSION_MAP.entries, JENFU_ROUTE_PERMISSION_MAP.entries[0]];
    expect(() => validateJenfuRoutePermissionMap({
      ...JENFU_ROUTE_PERMISSION_MAP,
      denominator: { ...JENFU_ROUTE_PERMISSION_MAP.denominator, policyEntries: duplicatedEntries.length },
      entries: duplicatedEntries
    })).toThrowError("ROUTE_PERMISSION_MAP_DUPLICATE_POLICY");
  });

  it("requires an exact discriminator for contextual route policies", () => {
    const path = "src/app/api/approvals/requests/request-1/decisions/route.ts";
    expect(resolveJenfuRouteAuthorization(path, "POST")).toBeNull();
    expect(resolveJenfuRouteAuthorization(path, "POST", "approval_decision:transfer_package")).toMatchObject({
      authorizationMode: "permission",
      permissionCode: "approval.request.decide",
      scopeResolver: "workspace"
    });
    expect(resolveJenfuRouteAuthorization(path, "POST", "unknown-context" as unknown as JenfuRouteDiscriminator)).toBeNull();
  });

  it("keeps the existing account list policy while selecting the new candidate view exactly", () => {
    const path = "src/app/api/admin/accounts/route.ts";
    expect(resolveJenfuRouteAuthorization(path, "GET")).toMatchObject({
      discriminator: null, permissionCode: "accounts.lifecycle.manage"
    });
    expect(resolveJenfuRouteAuthorization(path, "GET", "view:principal-candidate")).toMatchObject({
      discriminator: "view:principal-candidate", permissionCode: "accounts.invitation.manage"
    });
    expect(resolveJenfuRouteAuthorization(path, "GET", "approval_apply:registered")).toBeNull();
  });

  it("rejects an unreviewed null fallback added to another contextual route", () => {
    const entries = JENFU_ROUTE_PERMISSION_MAP.entries.map((entry) =>
      entry.path === "src/app/api/approvals/requests/[requestId]/decisions/route.ts" &&
      entry.discriminator === "approval_decision:registered"
        ? { ...entry, discriminator: null }
        : entry);
    expect(() => validateJenfuRoutePermissionMap({ ...JENFU_ROUTE_PERMISSION_MAP, entries }))
      .toThrow("ROUTE_PERMISSION_MAP_MIXED_POLICY_UNREVIEWED");
  });

  it("treats route-supplied permission codes as assertions against the manifest", () => {
    const path = "src/app/api/approvals/requests/request-1/apply/route.ts";
    expect(resolveJenfuRoutePolicy(path, "POST", {
      discriminator: "approval_apply:registered",
      expectedPermissionCode: "approval.request.apply"
    })).toMatchObject({ permissionCode: "approval.request.apply" });
    expect(resolveJenfuRoutePolicy(path, "POST", {
      discriminator: "approval_apply:registered",
      expectedPermissionCode: "settings.admin_matrix"
    })).toBeNull();
    expect(resolveJenfuRoutePolicy("src/app/api/unknown/route.ts", "POST", {
      expectedPermissionCode: "settings.admin_matrix"
    })).toBeNull();
  });

  it("selects the static BOM operation before checking its permission", () => {
    for (const name of ["assembly-entry", "legacy-sources"]) {
      const path = "src/app/api/pdm/boms/" + name + "/route.ts";
      const request = new Request("https://pdm.test/api/pdm/boms/" + name);
      expect(resolveJenfuRouteAuthorization(path, "GET")?.path).toBe(path);
      expect(resolveJenfuRoutePolicyFromRequest(request, "numbering.workspace.view")?.path).toBe(path);
      expect(resolveJenfuRoutePolicyFromRequest(request, "numbering.workspace.update")).toBeNull();
    }
    expect(resolveJenfuRouteAuthorization("src/app/api/pdm/boms/B-1/route.ts", "GET")?.path)
      .toBe("src/app/api/pdm/boms/[bomId]/route.ts");
    expect(resolveJenfuRouteAuthorization("src/app/api/pdm/boms/B-1/works/W-1/submit/route.ts", "POST")?.path)
      .toBe("src/app/api/pdm/boms/[bomId]/works/[workId]/submit/route.ts");
  });
  it("binds a Principal command to the actual method, URL and reviewed capability", () => {
    const request = new Request("https://ai-pdm.test/api/numbering/records", { method: "POST" });
    expect(resolveJenfuRoutePolicyFromRequest(request, "numbering.create")).toMatchObject({
      path: "src/app/api/numbering/records/route.ts", scopeResolver: "workspace"
    });
    expect(resolveJenfuRoutePolicyFromRequest(request, "numbering.link_variant")).toBeNull();
    expect(resolveJenfuRoutePolicyFromRequest(new Request(request.url), "numbering.create")).toBeNull();
    const obsolete = new Request("https://ai-pdm.test/api/numbering/records/R-1/obsolete", { method: "POST" });
    expect(resolveJenfuRoutePolicyFromRequest(obsolete, "numbering.draft.obsolete")).toMatchObject({
      path: "src/app/api/numbering/records/[rootCode]/obsolete/route.ts", scopeResolver: "workspace"
    });
  });
  it("binds drawing preview POST to the Principal attachment command permission", () => {
    const request = new Request("https://ai-pdm.test/api/numbering/drawings/D-1/attachments/asset-1/previews",
      { method: "POST" });
    expect(resolveJenfuRoutePolicyFromRequest(request, "numbering.attachments.manage")).toMatchObject({
      path: "src/app/api/numbering/drawings/[drawingNumber]/attachments/[attachmentId]/previews/route.ts",
      permissionCode: "numbering.attachments.manage", scopeResolver: "workspace"
    });
    expect(resolveJenfuRoutePolicyFromRequest(request, "numbering.attachments.manage", "search:part")).toBeNull();
  });
  it("requires the exact transfer-review discriminator for its Principal command", () => {
    const request = new Request("https://ai-pdm.test/api/approvals/requests/APR-TRF-1/decisions",
      { method: "POST" });
    expect(resolveJenfuRoutePolicyFromRequest(request, "approval.request.decide")).toBeNull();
    expect(resolveJenfuRoutePolicyFromRequest(request, "approval.request.decide",
      "approval_decision:transfer_package")).toMatchObject({
      discriminator: "approval_decision:transfer_package", scopeResolver: "workspace"
    });
    expect(resolveJenfuRoutePolicyFromRequest(request, "approval.request.decide",
      "approval_decision:registered")).toMatchObject({ scopeResolver: "company" });
  });
  it("binds duplicate-check audit to its exact Principal POST policy", () => {
    const request = new Request("https://ai-pdm.test/api/numbering/duplicate-check",
      { method: "POST" });
    expect(resolveJenfuRoutePolicyFromRequest(request, "numbering.duplicate_check")).toMatchObject({
      path: "src/app/api/numbering/duplicate-check/route.ts",
      permissionCode: "numbering.duplicate_check", scopeResolver: "workspace"
    });
    expect(resolveJenfuRoutePolicyFromRequest(request, "numbering.create")).toBeNull();
    expect(resolveJenfuRoutePolicyFromRequest(new Request(request.url),
      "numbering.duplicate_check")).toBeNull();
  });

  it("keeps dashboard part and submission search policies disjoint", () => {
    const path = "src/app/api/search/route.ts";
    expect(resolveJenfuRouteAuthorization(path, "GET")).toBeNull();
    expect(resolveJenfuRoutePolicy(path, "GET", {
      discriminator: "search:part", expectedPermissionCode: "numbering.search"
    })).toMatchObject({ scopeResolver: "principal company" });
    expect(resolveJenfuRoutePolicy(path, "GET", {
      discriminator: "search:submission", expectedPermissionCode: "submission.view"
    })).toMatchObject({ scopeResolver: "submission company" });
    expect(resolveJenfuRoutePolicy(path, "GET", {
      discriminator: "search:part", expectedPermissionCode: "submission.view"
    })).toBeNull();
  });

});
