import { describe, expect, it } from "vitest";
import { AI_PDM_ADMINISTRATIVE_DEFINITION_VERSION, AI_PDM_ADMINISTRATIVE_DEFINITION_SHA256 } from "@/lib/administrative-capability-definition";
import {
  JenfuEntitlementRepository,
  type JenfuEntitlementRoleCatalog
} from "@/lib/repositories/jenfu-entitlement-repository";
import { buildDefaultRolePolicyCandidate, rolePolicyMappedDenyActions, buildLegacyRolePolicyDraft, applyRolePolicyDraftChanges, rolePolicyDiff, type RolePolicyRole } from "@/lib/role-policy-editor";
import {projectRolePolicyPermissions} from '@/lib/role-policy-permission-mapping';
import staticV7 from '../../../config/access-control/jenfu-role-catalog.v7.json' with {type:'json'};
import staticV8 from '../../../config/access-control/jenfu-role-catalog.v8.json' with {type:'json'};
import registry from '../../../config/access-control/role-policy-editor-registry.v3.json' with {type:'json'};

const actor = {
  identityIssuer: "https://securetoken.google.com/jenfu-test",
  identitySubject: "uid-001",
  principalId: "principal-001",
  employeeId: "employee-001",
  localPrincipalId: "local-user-001",
  companyId: "company-jenfu"
};

const authorityRow = {
  contract_version: "jenfu.platform-entitlement.v1",
  application_id: "ai-pdm",
  authority_source: "orgmaster_authority" as const,
  authority_version: 2,
  employee_id: null,
  updated_at: "2026-01-01T00:00:00.000Z",
  operation_id: null
};

const assignment = {
  contract_version: "jenfu.orgmaster.ai-pdm-principal-grants.v6",
  assignment_version_id: "assignment-version-1",
  assignment_version: 1,
  assignment_id: "assignment-1",
  grant_kind: "direct" as const,
  delegation_id: null,
  application_id: "ai-pdm",
  principal_id: actor.principalId,
  employee_id: actor.employeeId,
  subject_kind: "employee" as const,
  target_principal_id: null,
  stable_role_id: "role-rd",
  role_code: "rd",
  catalog_version: "stale-provenance-is-allowed",
  scope_kind: "workspace" as const,
  scope_key: "current",
  valid_from: "2026-01-01T00:00:00.000Z",
  valid_until: null,
  published_at: "2026-01-01T00:00:00.000Z"
};

const activeAccount = {
  contract_version: "organization.active-principal.v1",
  principal_issuer: actor.identityIssuer,
  principal_subject: actor.identitySubject,
  principal_id: actor.principalId,
  employee_id: actor.employeeId,
  employee_status: "active"
};

type FakeClientOptions = {
  authorityRows?: unknown[];
  activeAccountRows?: unknown[];
  assignmentRows?: unknown[];
  failAuthority?: boolean;
  failAssignments?: boolean;
  requireApplicationIdParam?: boolean;
};

function fakeClient(options: FakeClientOptions = {}) {
  return {
    kind: "postgres" as const,
    async query<T>(sql: string, params?: unknown): Promise<T[]> {
      if (sql.includes("v_ai_pdm_entitlement_authority_v1")) {
        if (options.failAuthority) throw new Error("authority database unavailable");
        return (options.authorityRows ?? [authorityRow]) as T[];
      }
      if (options.failAssignments) throw new Error("assignment database unavailable");
      if (sql.includes("read_ai_pdm_active_principal_accounts_v1")) {
        return (options.activeAccountRows ?? [activeAccount]) as T[];
      }
      if (options.requireApplicationIdParam) {
        const named = params && typeof params === "object" && !Array.isArray(params)
          ? params as Record<string, unknown>
          : {};
        if (named.applicationId !== "ai-pdm") throw new Error("POSTGRES_NAMED_PARAMETER_MISSING: applicationId");
      }
      return (options.assignmentRows ?? [assignment]) as T[];
    },
    async queryOne<T>(): Promise<T | null> { return null; },
    async execute(): Promise<void> {},
    async transaction<T>(fn: (client: any) => Promise<T> | T): Promise<T> { return fn(this); },
    async close(): Promise<void> {}
  };
}

function repository(options: FakeClientOptions = {}, activeCatalog?: JenfuEntitlementRoleCatalog) {
  return new JenfuEntitlementRepository(fakeClient(options), activeCatalog);
}

it('static-v8 leaves all 774 legacy-role × known permission decisions unchanged and grants nobody the new administrator role',async()=>{
  let compared=0
  for(const role of staticV7.roles) {
    const row={...assignment,stable_role_id:role.stableRoleId,role_code:role.roleCode,subject_kind:role.subjectKind,
      target_principal_id:role.subjectKind==='principal'?actor.principalId:null,
      scope_kind:role.allowedScopeKinds[0],scope_key:role.allowedScopeKinds[0]==='workspace'?'current':role.allowedScopeKinds[0]==='project'?'project-001':null}
    const options={assignmentRows:[row]}
    const input=[...registry.legacyBindings,...registry.businessActions].map(p=>({actor,rolePriority:[role.roleCode],
      permissionKind:p.kind as 'page'|'action',permissionCode:p.code,workspaceCode:actor.companyId,projectCode:'project-001'}))
    const before=await repository(options,staticV7 as unknown as JenfuEntitlementRoleCatalog).evaluatePermissions(input)
    const after=await repository(options,staticV8 as unknown as JenfuEntitlementRoleCatalog).evaluatePermissions(input)
    expect(after.map(r=>r.decisionCode)).toEqual(before.map(r=>r.decisionCode))
    expect(after.flatMap(r=>r.assignments).every(a=>a.stableRoleId!=='role-application-system-admin')).toBe(true)
    compared+=input.length
  }
  expect(compared).toBe(774)
})

it('first-conversion alias preview agrees with actual grant/scoped runtime evaluation for both gained and lost operations',async()=>{
  const beforeRoles=staticV8.roles.map(role=>({...role,metadata:role.metadata??null,roleStatus:'active'})) as RolePolicyRole[]
  const candidate=applyRolePolicyDraftChanges({candidate:buildLegacyRolePolicyDraft({roles:beforeRoles,candidateCatalogVersion:'ai-pdm.role-policy.10000000-0000-4000-8000-000000000077'}),
    roleChanges:[],changes:[{roleRef:{stableRoleId:'role-procurement'},groupId:'transfer',actionId:'view',enabled:true},
      {roleRef:{stableRoleId:'role-procurement'},groupId:'transfer',actionId:'download',enabled:true}]}).candidate
  const effective=candidate.roleProfiles.map(profile=>{
    const identity=candidate.roles.find(role=>role.stableRoleId===profile.stableRoleId)!,permission=candidate.roles.find(role=>role.stableRoleId===profile.permissionRoleId)!
    return {...identity,...projectRolePolicyPermissions(identity,permission,candidate.roles,candidate.roleProfiles)}
  })
  const options={assignmentRows:[{...assignment,stable_role_id:'role-production-planning',role_code:'production_planning'}]}
  const inputs=[{kind:'action' as const,code:'integration.procurement.view'},{kind:'page' as const,code:'numbering.tasks'},{kind:'action' as const,code:'pdm.transfer.download'}]
    .map(permission=>({actor,rolePriority:['production_planning'],permissionKind:permission.kind,permissionCode:permission.code,workspaceCode:actor.companyId}))
  const original=await repository(options,staticV8 as unknown as JenfuEntitlementRoleCatalog).evaluatePermissions(inputs)
  const next=await repository(options,{catalogVersion:candidate.candidateCatalogVersion,roles:effective} as unknown as JenfuEntitlementRoleCatalog).evaluatePermissions(inputs)
  const changes=rolePolicyDiff({roles:beforeRoles,format:'legacy-static-v1'},candidate).semanticChanges
  for(const [index,input] of inputs.entries()) {
    const change=changes.find(row=>row.stableRoleId==='role-production-planning'&&row.permissionCode===input.permissionCode&&row.contexts.includes(null))!
    const decision=(code:string)=>code==='allowed'?'allowed':code==='permission_explicit_deny'?'explicit_deny':'not_granted'
    expect(change.before).toBe(decision(original[index].decisionCode));expect(change.after).toBe(decision(next[index].decisionCode))
  }
})

type DynamicPermission = { kind: "action"; code: string; allowed: boolean };
function dynamicRole(stableRoleId: string, roleCode: string, permissions: DynamicPermission[], roleStatus: "active" | "inactive" = "active") {
  return {
    stableRoleId, roleCode, displayName: roleCode, assignable: true,
    risk: "normal" as const, subjectKind: "employee" as const, recommendationAllowed: true,
    delegationAllowed: true, allowedScopeKinds: ["workspace"] as ("global" | "workspace" | "project")[],
    assignmentTier: "app_admin" as const,
    permissions, roleDefinitionHash: `synthetic-${roleCode}`, roleStatus
  };
}
function dynamicCatalog(roles: ReturnType<typeof dynamicRole>[]): JenfuEntitlementRoleCatalog {
  return { catalogVersion: "ai-pdm.role-policy.synthetic", roles };
}
function submissionViewInput(rolePriority: string[]) {
  return { actor, rolePriority, permissionKind: "action" as const,
    permissionCode: "submission.view", workspaceCode: "company-jenfu" };
}

describe("DEV-005 EntitlementRepository", () => {
  it("attributes mixed job and administrator reads to the verified full grant", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const full = {
      ...assignment, assignment_id: id, source_assignment_id: id, source_grant_id: id,
      subject_kind: "principal", target_principal_id: actor.principalId,
      stable_role_id: "role-application-system-admin", role_code: "application_system_admin",
      scope_kind: "global", scope_key: null, catalog_version: AI_PDM_ADMINISTRATIVE_DEFINITION_VERSION,
      admin_catalog_sha256: AI_PDM_ADMINISTRATIVE_DEFINITION_SHA256,
      role_definition_hash: AI_PDM_ADMINISTRATIVE_DEFINITION_SHA256,
    };
    for (const rows of [[assignment, full], [full, assignment]]) {
      const result = await repository({ assignmentRows: rows }).evaluatePermission(submissionViewInput(["rd"]));
      expect(result.assignment?.assignmentId).toBe(id);
    }
  });
  it("rejects a historical v3 grant on the sole v4 authorization path", async () => {
    await expect(repository({ assignmentRows: [{ ...assignment,
      contract_version: "jenfu.orgmaster.ai-pdm-principal-grants.v3" }] })
      .listEffectiveAssignments(actor)).rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
  });

  it("does not fall back to a roster view when the required typed V5 reader is unavailable", async () => {
    const client = fakeClient();
    const read = client.query.bind(client);
    const observed: string[] = [];
    client.query = async <T>(sql: string, params?: unknown): Promise<T[]> => {
      observed.push(sql);
      if (sql.includes("read_ai_pdm_principal_effective_grants_v6")) throw Object.assign(new Error("typed reader unavailable"), { code: "42883" });
      return read<T>(sql, params);
    };
    await expect(new JenfuEntitlementRepository(client).listEffectiveAssignments(actor))
      .rejects.toMatchObject({ code: "entitlement_authority_unavailable" });
    expect(observed.some((sql) => sql.includes("read_ai_pdm_principal_effective_grants_v6"))).toBe(true);
    expect(observed.some((sql) => sql.includes("v_ai_pdm_principal_effective_grants_v3"))).toBe(false);
    expect(observed.some((sql) => sql.includes("FROM orgmaster_contract.v_ai_pdm_principal_effective_grants"))).toBe(false);
  });

  it("rereads effective grants after revocation on the same repository instance", async () => {
    const options = { assignmentRows: [assignment] };
    const source = new JenfuEntitlementRepository(fakeClient(options));
    expect(await source.listEffectiveAssignments(actor)).toHaveLength(1);
    options.assignmentRows = [];
    expect(await source.listEffectiveAssignments(actor)).toEqual([]);
  });

  it("allows an explicit active workspace permission even when catalogVersion is provenance-only", async () => {
    const result = await repository().evaluatePermission({
      rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"],
      actor,
      permissionKind: "page",
      permissionCode: "numbering.request",
      workspaceCode: "company-jenfu"
    });
    expect(result.decisionCode).toBe("allowed");
    if (result.decisionCode === "allowed") expect(result.assignment.assignmentId).toBe("assignment-1");
  });

  it("returns independent decisions for each permission in one evaluation batch", async () => {
    const results = await repository().evaluatePermissions([
      { rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"], actor, permissionKind: "page", permissionCode: "numbering.request", workspaceCode: "company-jenfu" },
      { rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"], actor, permissionKind: "page", permissionCode: "unknown.permission", workspaceCode: "company-jenfu" }
    ]);
    expect(results.map((result) => result.decisionCode)).toEqual(["allowed", "permission_not_granted"]);
  });

  it("allows an external specialist only for the assigned project", async () => {
    const projectAssignment = {
      ...assignment,
      stable_role_id: "role-external-specialist",
      role_code: "external_specialist",
      scope_kind: "project" as const,
      scope_key: "PROJECT-001",
      valid_until: "2099-01-01T00:00:00.000Z"
    };
    const scopedRepository = repository({ assignmentRows: [projectAssignment] });
    await expect(scopedRepository.evaluatePermission({
      rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"],
      actor,
      permissionKind: "page",
      permissionCode: "numbering.search",
      workspaceCode: "company-jenfu",
      projectCode: "PROJECT-001"
    })).resolves.toMatchObject({ decisionCode: "allowed" });
    await expect(scopedRepository.evaluatePermission({
      rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"],
      actor,
      permissionKind: "page",
      permissionCode: "numbering.search",
      workspaceCode: "company-jenfu",
      projectCode: "PROJECT-002"
    })).rejects.toMatchObject({ code: "entitlement_scope_mismatch" });
    await expect(scopedRepository.evaluatePermission({
      rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"],
      actor,
      permissionKind: "page",
      permissionCode: "numbering.search",
      workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "entitlement_scope_mismatch" });
  });

  it("does not consult the old per-employee authority selector for a published Principal grant", async () => {
    await expect(repository({
      authorityRows: [{ ...authorityRow, authority_source: "legacy_authority" }],
      failAuthority: true
    }).evaluatePermission({ actor, rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"], permissionKind: "page", permissionCode: "numbering.request", workspaceCode: "company-jenfu" }))
      .resolves.toMatchObject({ decisionCode: "allowed" });
  });

  it("binds the default application id when reading effective assignments", async () => {
    await expect(repository({ requireApplicationIdParam: true }).listEffectiveAssignments(actor))
      .resolves.toHaveLength(1);
  });

  it("fails closed when the assignment projection is unavailable", async () => {
    await expect(repository({ failAssignments: true }).evaluatePermission({
      rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"],
      actor,
      permissionKind: "page",
      permissionCode: "numbering.request",
      workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "entitlement_authority_unavailable" });
  });

  it("rejects workspace scope mismatch", async () => {
    await expect(repository().evaluatePermission({
      rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"],
      actor,
      permissionKind: "page",
      permissionCode: "numbering.request",
      workspaceCode: "company-other"
    })).rejects.toMatchObject({ code: "entitlement_scope_mismatch" });
    await expect(repository({ assignmentRows: [{ ...assignment, scope_key: "unrecognized" }] }).evaluatePermission({
      actor, rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"],
      permissionKind: "page", permissionCode: "numbering.request", workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "entitlement_scope_mismatch" });
  });

  it("rejects inactive roles, catalog mismatches, expired assignments, and missing permissions", async () => {
    await expect(repository({ assignmentRows: [{ ...assignment, stable_role_id: "role-retired" }] }).evaluatePermission({
      actor, rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"], permissionKind: "page", permissionCode: "numbering.request", workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "entitlement_role_inactive" });
    await expect(repository({ assignmentRows: [{ ...assignment, role_code: "qa" }] }).evaluatePermission({
      actor, rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"], permissionKind: "page", permissionCode: "numbering.request", workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
    await expect(repository({ assignmentRows: [{ ...assignment, valid_until: "2026-02-01T00:00:00.000Z" }] }).evaluatePermission({
      actor, rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"], permissionKind: "page", permissionCode: "numbering.request", workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
    await expect(repository().evaluatePermission({
      rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"],
      actor, permissionKind: "page", permissionCode: "unknown.permission", workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "permission_not_granted" });
  });

  it("preserves explicit deny semantics in an injected catalog", async () => {
    const denyCatalog: JenfuEntitlementRoleCatalog = {
      roles: [{
        stableRoleId: "role-rd",
        roleCode: "rd",
        displayName: "研發",
        assignable: true,
        risk: "normal",
        subjectKind: "employee",
        recommendationAllowed: true,
        delegationAllowed: true,
        allowedScopeKinds: ["workspace"],
        assignmentTier: "app_admin",
        permissions: [{ code: "numbering.request", kind: "page", allowed: false }],
        roleDefinitionHash: "test-only-explicit-deny"
      }]
    };
    await expect(repository({}, denyCatalog).evaluatePermission({
      actor, rolePriority: ["system_admin", "pdm_admin", "rd_manager", "qa", "rd", "external_specialist"], permissionKind: "page", permissionCode: "numbering.request", workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "permission_explicit_deny" });
  });

  it("uses the multi-role allow union regardless of configured role order", async () => {
    const qaAssignment = { ...assignment, assignment_id: "assignment-qa", stable_role_id: "role-qa", role_code: "qa" };
    const twoRoleCatalog: JenfuEntitlementRoleCatalog = {
      roles: [
        {
          stableRoleId: "role-rd", roleCode: "rd", displayName: "研發", assignable: true,
          risk: "normal", subjectKind: "employee", recommendationAllowed: true,
          delegationAllowed: true, allowedScopeKinds: ["workspace"], assignmentTier: "app_admin",
          permissions: [{ code: "numbering.search", kind: "page", allowed: true }], roleDefinitionHash: "rd-test"
        },
        {
          stableRoleId: "role-qa", roleCode: "qa", displayName: "品保", assignable: true,
          risk: "normal", subjectKind: "employee", recommendationAllowed: true,
          delegationAllowed: true, allowedScopeKinds: ["workspace"], assignmentTier: "app_admin",
          permissions: [{ code: "numbering.search", kind: "page", allowed: false }], roleDefinitionHash: "qa-test"
        }
      ]
    };
    await expect(repository({ assignmentRows: [assignment, qaAssignment] }, twoRoleCatalog).evaluatePermission({
      actor, rolePriority: ["qa", "rd"], permissionKind: "page", permissionCode: "numbering.search", workspaceCode: "company-jenfu"
    })).resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "rd" } });
    await expect(repository({ assignmentRows: [assignment, qaAssignment] }, twoRoleCatalog).evaluatePermission({
      actor, rolePriority: ["rd", "qa"], permissionKind: "page", permissionCode: "numbering.search", workspaceCode: "company-jenfu"
    })).resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "rd" } });
  });

  it("does not let a higher-priority mapped deny override another role's complete allow", async () => {
    const higher = dynamicRole("role-rd", "rd", [
      { kind: "action", code: "pdm.drawing.view", allowed: false }
    ]);
    const lower = dynamicRole("role-qa", "qa", [
      { kind: "action", code: "pdm.drawing.view", allowed: true },
      { kind: "action", code: "pdm.part.view", allowed: true },
      { kind: "action", code: "pdm.transfer.view", allowed: true }
    ]);
    const qaAssignment = { ...assignment, assignment_id: "assignment-qa", stable_role_id: "role-qa", role_code: "qa" };
    await expect(repository({ assignmentRows: [assignment, qaAssignment] }, dynamicCatalog([higher, lower])
      ).evaluatePermission(submissionViewInput(["rd", "qa"])))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "qa" } });
  });

  it("does not let a lower-priority deny override a higher-priority full allow", async () => {
    const higher = dynamicRole("role-rd", "rd", [
      { kind: "action", code: "pdm.drawing.view", allowed: true },
      { kind: "action", code: "pdm.part.view", allowed: true },
      { kind: "action", code: "pdm.transfer.view", allowed: true }
    ]);
    const lower = dynamicRole("role-qa", "qa", [
      { kind: "action", code: "pdm.drawing.view", allowed: false }
    ]);
    const qaAssignment = { ...assignment, assignment_id: "assignment-qa", stable_role_id: "role-qa", role_code: "qa" };
    await expect(repository({ assignmentRows: [assignment, qaAssignment] }, dynamicCatalog([higher, lower])
      ).evaluatePermission(submissionViewInput(["rd", "qa"])))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "rd" } });
  });

  it("skips a higher-priority partial role when all present requirements allow and the rest are absent", async () => {
    const higher = dynamicRole("role-rd", "rd", [
      { kind: "action", code: "pdm.drawing.view", allowed: true }
    ]);
    const lower = dynamicRole("role-qa", "qa", [
      { kind: "action", code: "pdm.drawing.view", allowed: true },
      { kind: "action", code: "pdm.part.view", allowed: true },
      { kind: "action", code: "pdm.transfer.view", allowed: true }
    ]);
    const qaAssignment = { ...assignment, assignment_id: "assignment-qa", stable_role_id: "role-qa", role_code: "qa" };
    await expect(repository({ assignmentRows: [assignment, qaAssignment] }, dynamicCatalog([higher, lower])
      ).evaluatePermission(submissionViewInput(["rd", "qa"])))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "qa" } });
  });

  it("skips an inactive higher-priority mapped deny before selecting an active role", async () => {
    const inactive = dynamicRole("role-rd", "rd", [
      { kind: "action", code: "pdm.drawing.view", allowed: false }
    ], "inactive");
    const active = dynamicRole("role-qa", "qa", [
      { kind: "action", code: "pdm.drawing.view", allowed: true },
      { kind: "action", code: "pdm.part.view", allowed: true },
      { kind: "action", code: "pdm.transfer.view", allowed: true }
    ]);
    const qaAssignment = { ...assignment, assignment_id: "assignment-qa", stable_role_id: "role-qa", role_code: "qa" };
    await expect(repository({ assignmentRows: [assignment, qaAssignment] }, dynamicCatalog([inactive, active])
      ).evaluatePermission(submissionViewInput(["rd", "qa"])))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "qa" } });
  });

  it("keeps production planning and procurement assignments isolated across scope and identity", async () => {
    const sourceCandidate = structuredClone(buildDefaultRolePolicyCandidate(
      "ai-pdm.role-policy.synthetic-qa05-0000-4000-8000-000000000001"));
    const planning = sourceCandidate.roles.find(role => role.stableRoleId === "role-production-planning")!;
    planning.permissions = planning.permissions
      .filter(permission => permission.code !== "pdm.drawing.view")
      .map(permission => permission.kind === "page" && permission.code === "numbering.drawings.view"
        ? { ...permission, allowed: false } : permission);
    if (!planning.permissions.some(permission => permission.kind === "page" && permission.code === "numbering.drawings.view")) {
      planning.permissions.push({ kind: "page", code: "numbering.drawings.view", allowed: false });
    }
    const beforeDerivedProjection = structuredClone(sourceCandidate);
    const derivedDenyActions = rolePolicyMappedDenyActions(
      sourceCandidate.roles, sourceCandidate.roleProfiles, "role-procurement");
    expect(derivedDenyActions).toContain("pdm.drawing.view");
    expect(planning.permissions.some(permission => permission.code === "pdm.drawing.view")).toBe(false);
    expect(sourceCandidate).toEqual(beforeDerivedProjection);

    const procurement = sourceCandidate.roles.find(role => role.stableRoleId === "role-procurement")!;
    const requiredViewPermissions = ["pdm.drawing.view", "pdm.part.view", "pdm.transfer.view"]
      .map(code => ({ kind: "action" as const, code, allowed: true }));
    const effectiveCatalog = {
      catalogVersion: "ai-pdm.role-policy.synthetic-qa05-0000-4000-8000-000000000001",
      roles: [
        {
          ...planning,
          allowedScopeKinds: ["workspace" as const],
          permissions: [
            ...planning.permissions,
            ...derivedDenyActions.map(code => ({ kind: "action" as const, code, allowed: false }))
          ]
        },
        { ...procurement, allowedScopeKinds: ["global" as const], permissions: requiredViewPermissions }
      ]
    } as unknown as JenfuEntitlementRoleCatalog;
    const planningAssignment = {
      ...assignment, assignment_id: "assignment-production-planning",
      stable_role_id: "role-production-planning", role_code: "production_planning",
      scope_kind: "workspace" as const, scope_key: "company-jenfu"
    };
    const procurementAssignment = {
      ...assignment, assignment_id: "assignment-procurement",
      stable_role_id: "role-procurement", role_code: "procurement",
      scope_kind: "global" as const, scope_key: null
    };
    const source = repository({ assignmentRows: [planningAssignment, procurementAssignment] }, effectiveCatalog);
    const planningFirst = submissionViewInput(["production_planning", "procurement"]);
    await expect(source.evaluatePermission(planningFirst))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "procurement" } });
    await expect(source.evaluatePermission({ ...planningFirst, rolePriority: ["procurement", "production_planning"] }))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "procurement" } });

    await expect(repository({ assignmentRows: [planningAssignment] }, effectiveCatalog).evaluatePermission({
      ...planningFirst, workspaceCode: "company-other", rolePriority: ["production_planning"]
    })).rejects.toMatchObject({ code: "entitlement_scope_mismatch" });
    await expect(repository({ assignmentRows: [planningAssignment, {
      ...procurementAssignment, principal_id: "principal-other", employee_id: "employee-other"
    }] }, effectiveCatalog).evaluatePermission(planningFirst))
      .rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
  });

  it("treats only an unbound drawing as company-shared for a project-scoped role", async () => {
    const projectRole = {
      ...dynamicRole("role-rd", "rd", [
        { kind: "action" as const, code: "pdm.drawing.view", allowed: true },
        { kind: "action" as const, code: "pdm.part.view", allowed: true }
      ]),
      allowedScopeKinds: ["project" as const]
    };
    const projectAssignment = {
      ...assignment, scope_kind: "project" as const, scope_key: "PROJECT-001"
    };
    const source = repository({ assignmentRows: [projectAssignment] }, dynamicCatalog([projectRole]));
    const input = (resourceGroup: "drawing" | "part", projectCode: string | null,
      workspaceCode = actor.companyId) => ({
      actor, rolePriority: ["rd"], permissionKind: "action" as const,
      permissionCode: "numbering.workspace.view", resourceGroup, workspaceCode, projectCode
    });
    await expect(source.evaluatePermission(input("drawing", null)))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "rd" } });
    await expect(source.evaluatePermission(input("drawing", "PROJECT-001")))
      .resolves.toMatchObject({ decisionCode: "allowed" });
    await expect(source.evaluatePermission(input("drawing", "PROJECT-002")))
      .rejects.toMatchObject({ code: "entitlement_scope_mismatch" });
    await expect(source.evaluatePermission(input("drawing", null, "company-other")))
      .rejects.toMatchObject({ code: "entitlement_scope_mismatch" });
    await expect(source.evaluatePermission(input("part", null)))
      .rejects.toMatchObject({ code: "entitlement_scope_mismatch" });
  });

  it("fails closed if an active assignment role is absent from the priority contract", async () => {
    await expect(repository().evaluatePermission({
      actor, rolePriority: ["system_admin", "pdm_admin", "rd_manager"],
      permissionKind: "page", permissionCode: "numbering.request", workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
  });

  it("maps a dynamic legacy route decision to the required business actions", async () => {
    const dynamicCatalog: JenfuEntitlementRoleCatalog = {
      catalogVersion: "ai-pdm.role-policy.10000000-0000-4000-8000-000000000011",
      roles: [{
        stableRoleId: "role-rd", roleCode: "rd", displayName: "RD", assignable: true,
        risk: "normal", subjectKind: "employee", recommendationAllowed: true,
        delegationAllowed: true, allowedScopeKinds: ["workspace"], assignmentTier: "app_admin",
        permissions: ["pdm.drawing.view", "pdm.part.view", "pdm.transfer.view"].map(code =>
          ({ kind: "action" as const, code, allowed: true })), roleDefinitionHash: "dynamic-rd"
      }]
    };
    await expect(repository({}, dynamicCatalog).evaluatePermission({
      actor, rolePriority: [], permissionKind: "action", permissionCode: "submission.view",
      workspaceCode: "company-jenfu"
    })).resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "rd" } });
    const missingTransfer = { ...dynamicCatalog, roles: [{ ...dynamicCatalog.roles[0],
      permissions: dynamicCatalog.roles[0].permissions.slice(0, 2) }] };
    await expect(repository({}, missingTransfer).evaluatePermission({
      actor, rolePriority: [], permissionKind: "action", permissionCode: "submission.view",
      workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "permission_not_granted" });
  });

  it("narrows a generic legacy action only to the server-resolved target, retaining model guards", async () => {
    const custom = {
      stableRoleId: "role-custom-10000000-0000-4000-8000-000000000099",
      roleCode: "custom_10000000000040008000000000000099", displayName: "Drawing reviewer",
      assignable: true, risk: "normal" as const, subjectKind: "employee" as const,
      recommendationAllowed: true, delegationAllowed: true, allowedScopeKinds: ["workspace" as const],
      assignmentTier: "app_admin" as const, roleDefinitionHash: "custom-test",
      permissions: [{ kind: "action" as const, code: "pdm.drawing.review", allowed: true },
        { kind: "action" as const, code: "pdm.drawing.publish", allowed: true }]
    };
    const source = repository({ assignmentRows: [{ ...assignment, stable_role_id: custom.stableRoleId,
      role_code: custom.roleCode }] }, {
      catalogVersion: "ai-pdm.role-policy.10000000-0000-4000-8000-000000000099", roles: [custom]
    });
    const input = { actor, rolePriority: [], permissionKind: "action" as const,
      permissionCode: "approval.request.decide", workspaceCode: "company-jenfu" };
    await expect(source.evaluatePermission({ ...input, resourceGroup: "drawing" }))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: custom.roleCode } });
    await expect(source.evaluatePermission({ ...input, resourceGroup: "part" }))
      .rejects.toMatchObject({ code: "permission_not_granted" });
    await expect(source.evaluatePermission(input)).rejects.toMatchObject({ code: "permission_not_granted" });
    await expect(source.evaluatePermission({ ...input, permissionCode: "numbering.publish", resourceGroup: "drawing" }))
      .rejects.toMatchObject({ code: "permission_not_granted" });
    custom.permissions.push({ kind: "action", code: "pdm.model.publish", allowed: true });
    await expect(source.evaluatePermission({ ...input, permissionCode: "numbering.publish", resourceGroup: "drawing" }))
      .resolves.toMatchObject({ decisionCode: "allowed" });
    custom.permissions.pop();
    await expect(source.evaluatePermission({ ...input, permissionCode: "numbering.publish", resourceGroups: ["drawing"] }))
      .rejects.toMatchObject({ code: "permission_not_granted" });
    custom.permissions.push({ kind: "action", code: "pdm.model.publish", allowed: true });
    await expect(source.evaluatePermission({ ...input, permissionCode: "numbering.publish", resourceGroups: ["drawing"] }))
      .resolves.toMatchObject({ decisionCode: "allowed" });
  });

  it("uses an exact server-resolved parent group for generic attachment permissions", async () => {
    const custom = {
      stableRoleId: "role-custom-10000000-0000-4000-8000-000000000098",
      roleCode: "custom_10000000000040008000000000000098", displayName: "Part editor",
      assignable: true, risk: "normal" as const, subjectKind: "employee" as const,
      recommendationAllowed: true, delegationAllowed: true, allowedScopeKinds: ["workspace" as const],
      assignmentTier: "app_admin" as const, roleDefinitionHash: "custom-attachment-test",
      permissions: [{ kind: "action" as const, code: "pdm.part.edit", allowed: true }]
    };
    const source = repository({ assignmentRows: [{ ...assignment, stable_role_id: custom.stableRoleId,
      role_code: custom.roleCode }] }, {
      catalogVersion: "ai-pdm.role-policy.10000000-0000-4000-8000-000000000098", roles: [custom]
    });
    const input = { actor, rolePriority: [], permissionKind: "action" as const,
      permissionCode: "numbering.attachments.manage", workspaceCode: "company-jenfu" };
    await expect(source.evaluatePermission({ ...input, resourceGroups: ["part"] }))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: custom.roleCode } });
    // Model-category enforcement is a separate direct pdm.model.edit check in
    // the attachment command's same-snapshot target adapter.
    await expect(source.evaluatePermission({ ...input, resourceGroups: ["part", "model"] }))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: custom.roleCode } });
    await expect(source.evaluatePermission({ ...input, resourceGroups: ["drawing"] }))
      .rejects.toMatchObject({ code: "permission_not_granted" });
    await expect(source.evaluatePermission({ ...input, resourceGroups: [] }))
      .rejects.toMatchObject({ code: "permission_not_granted" });
  });

  it("skips an inactive high-priority grant without poisoning an active role", async () => {
    const role = {
      stableRoleId: "role-rd", roleCode: "rd", displayName: "RD", assignable: true,
      risk: "normal" as const, subjectKind: "employee" as const, recommendationAllowed: true,
      delegationAllowed: true, allowedScopeKinds: ["workspace" as const], assignmentTier: "app_admin" as const,
      roleDefinitionHash: "rd", permissions: [{ kind: "action" as const, code: "pdm.drawing.view", allowed: true }]
    };
    const inactive = { ...role, stableRoleId: "role-qa", roleCode: "qa", roleStatus: "inactive" as const,
      permissions: [{ kind: "action" as const, code: "pdm.drawing.view", allowed: false }] };
    const activeCatalog = { catalogVersion: "ai-pdm.role-policy.10000000-0000-4000-8000-000000000012",
      roles: [role, inactive] };
    const input = { actor, rolePriority: ["qa", "rd"], permissionKind: "action" as const,
      permissionCode: "pdm.drawing.view", workspaceCode: "company-jenfu" };
    const qaGrant = { ...assignment, assignment_id: "qa-assignment", stable_role_id: "role-qa", role_code: "qa" };
    await expect(repository({ assignmentRows: [qaGrant, assignment] }, activeCatalog).evaluatePermission(input))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "rd" } });
    await expect(repository({ assignmentRows: [qaGrant] }, activeCatalog).evaluatePermission(input))
      .rejects.toMatchObject({ code: "permission_not_granted" });
    await expect(repository({ assignmentRows: [{ ...qaGrant, subject_kind: "principal" }] }, activeCatalog)
      .evaluatePermission(input)).rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
  });

  it("rejects duplicate rows and the 32-row safety bound", async () => {
    await expect(repository({ assignmentRows: [assignment, { ...assignment, assignment_id: "assignment-duplicate" }] }).listEffectiveAssignments(actor))
      .rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
    const tooManyRows = Array.from({ length: 33 }, (_, index) => ({
      ...assignment,
      assignment_id: `assignment-${index}`,
      stable_role_id: `role-${index}`
    }));
    await expect(repository({ assignmentRows: tooManyRows }).listEffectiveAssignments(actor))
      .rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
  });

  it("reads one principal grant set for either verified provider alias", async () => {
    const other = { ...activeAccount, principal_issuer: "https://accounts.google.com", principal_subject: "google-001" };
    const source = repository({ activeAccountRows: [activeAccount, other], assignmentRows: [assignment] });
    const first = await source.listEffectiveAssignments(actor);
    const second = await source.listEffectiveAssignments({
      ...actor, identityIssuer: other.principal_issuer, identitySubject: other.principal_subject
    });
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0].assignmentId).toBe(second[0].assignmentId);
  });

  it("rejects conflicting typed aliases, wrong grant subjects, and duplicate principal grants", async () => {
    const other = { ...activeAccount, principal_issuer: "https://accounts.google.com", principal_subject: "google-001" };
    const base = { activeAccountRows: [activeAccount, other] };
    await expect(repository({ ...base, activeAccountRows: [activeAccount,
      { ...other, employee_id: "different-employee" }] }).listEffectiveAssignments(actor))
      .rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
    await expect(repository({ ...base, assignmentRows: [{ ...assignment,
      principal_id: "different-principal" }] }).listEffectiveAssignments(actor))
      .rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
    await expect(repository({ ...base, assignmentRows: [assignment,
      { ...assignment, assignment_id: "duplicate" }] }).listEffectiveAssignments(actor))
      .rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
    await expect(repository({ ...base, assignmentRows: [{ ...assignment,
      contract_version: "jenfu.platform-entitlement.v1" }] }).listEffectiveAssignments(actor))
      .rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
  });

  it("rejects mixed published assignment versions and an unverified login alias", async () => {
    await expect(repository({ assignmentRows: [assignment, { ...assignment, assignment_id: "assignment-2", assignment_version: 2 }] }).evaluatePermission({
      actor, rolePriority: ["rd"], permissionKind: "page", permissionCode: "numbering.request",
      workspaceCode: "company-jenfu"
    })).rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
    await expect(repository().listEffectiveAssignments({
      ...actor, identitySubject: "not-published"
    })).rejects.toMatchObject({ code: "entitlement_contract_mismatch" });
  });
  it("allows transfer metadata with view-only dynamic permission while byte download still requires download", async () => {
    const viewOnlyCatalog: JenfuEntitlementRoleCatalog = {
      catalogVersion: "ai-pdm.role-policy.10000000-0000-4000-8000-000000000013",
      roles: [{
        stableRoleId: "role-rd", roleCode: "rd", displayName: "RD", assignable: true,
        risk: "normal", subjectKind: "employee", recommendationAllowed: true,
        delegationAllowed: true, allowedScopeKinds: ["workspace"], assignmentTier: "app_admin",
        permissions: [{ kind: "action", code: "pdm.transfer.view", allowed: true }],
        roleDefinitionHash: "dynamic-transfer-view-only"
      }]
    }
    const source = repository({}, viewOnlyCatalog)
    const input = { actor, rolePriority: [], permissionKind: "action" as const, workspaceCode: "company-jenfu" }
    await expect(source.evaluatePermission({ ...input, permissionCode: "transfer.package.view" }))
      .resolves.toMatchObject({ decisionCode: "allowed", assignment: { roleCode: "rd" } })
    await expect(source.evaluatePermission({ ...input, permissionCode: "pdm.transfer.download" }))
      .rejects.toMatchObject({ code: "permission_not_granted" })
  });
});
