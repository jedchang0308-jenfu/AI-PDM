import { describe, expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "./db-async-provider";
import type { VerifiedPrincipalRequest } from "./jenfu-principal-request-guard";
import { assemblyReferenceCandidates, referenceCandidateSummary, type ReferenceCandidateSource } from "./drawing-assembly-reference";

const decision = vi.hoisted(() => ({ evaluate: vi.fn(), authorize: vi.fn() }));
vi.mock("./jenfu-principal-permission-service", () => ({ evaluatePrincipalWorkspacePermissionsInSnapshot: decision.evaluate }));
vi.mock("./principal-resource-capability", () => ({ authorizeDynamicResourceCapabilityInSnapshot: decision.authorize }));

describe("assembly candidate source permissions", () => {
  it.each([".pdf",".slddrw",".sl%prt",".xAt"])("rejects non-model or wildcard suffix %s", async extension => {
    const query = vi.fn();
    await expect(assemblyReferenceCandidates({query} as unknown as AsyncDatabaseClient,
      {} as VerifiedPrincipalRequest, {query:"", extension})).rejects.toMatchObject({status:422});
    expect(query).not.toHaveBeenCalled();
  });
  it.each([
    [true, false, true, true, 1, 0],
    [false, true, true, true, 0, 1],
    [true, true, false, true, 0, 0],
    [true, true, true, false, 0, 0],
    [true, true, true, true, 1, 1]
  ] as const)("search=%s shared=%s partView=%s partDownload=%s", async (search,shared,view,download,partRead,modelRead) => {
    decision.evaluate.mockResolvedValue([true, true, search, shared].map(allowed => ({allowed})));
    decision.authorize.mockImplementation((_tx, _verified, groups: string[], action: string) =>
      groups.includes("part") && !(action === "view" ? view : download) ? new Response(null, {status:403}) : null);
    const query = vi.fn().mockResolvedValue([]);
    await assemblyReferenceCandidates({ query } as unknown as AsyncDatabaseClient,
      {profile:{companyId:"company"}} as VerifiedPrincipalRequest,
      { query:"", extension:".SLDPRT", bindingId:"model:m", assetId:"a" });
    expect(query).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      companyId:"company", partRead, modelRead, bindingId:"model:m", assetId:"a"
    }));
  });
  it("keeps drawing proofs stable and never exposes storage details", () => {
    const row = {bindingId:"b",assetId:"a",storage_key:"private",byteSize:"5"} as unknown as ReferenceCandidateSource;
    expect(referenceCandidateSummary(row)).not.toHaveProperty("sourceKind");
    const summary = referenceCandidateSummary({...row, sourceKind:"shared_model"});
    expect(summary).toMatchObject({sourceKind:"shared_model",byteSize:5});
    expect(summary).not.toHaveProperty("storage_key");
  });
});
