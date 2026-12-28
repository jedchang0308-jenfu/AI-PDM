import { describe, it, expect, vi } from "vitest";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { engineeringSourceFingerprint, layoutComparison, type LayoutFile } from "./drawing-recognition-engineering-source";
import { DrawingRecognitionAsyncRepository } from "./repositories/drawing-recognition-async-repository";

const grant = vi.hoisted(() => vi.fn());
vi.mock("@/lib/principal-resource-capability", async original => ({
  ...await original<typeof import("@/lib/principal-resource-capability")>(),
  authorizeDynamicResourceCapabilityInSnapshot:grant
}));

const before = { fileAssetId:"a",sourceRole:"pdf",contentHash:"original",fileName:"first.pdf",storageGeneration:"1" };
const after = {...before,fileAssetId:"b",contentHash:"replacement",fileName:"second.pdf",storageGeneration:"2"};
const row = (file:LayoutFile) => ({file_asset_id:file.fileAssetId,source_role:file.sourceRole,content_hash:file.contentHash,
  file_name:file.fileName,storage_generation:file.storageGeneration});
const request = {
  verified:{ profile:{companyId:"company",pdmUserId:"rd"},session:{principalId:"principal"} } as VerifiedPrincipalRequest,
  revisionId:"revision",sessionId:"session",expectedRowVersion:4,
  expectedFingerprint:layoutComparison([before],[after])!.fingerprint
};

function setup() {
  grant.mockReset().mockResolvedValue(null);
  const tx = {
    kind:"postgres",queryOne:vi.fn().mockResolvedValueOnce({id:"session",company_id:"company",status:"formalized",
      source_context_id:"revision",drawing_revision_id:"revision",row_version:4,source_set_fingerprint:engineeringSourceFingerprint([row(before)])})
      .mockResolvedValueOnce({handling:"owner",lifecycle_state:"preparing"}).mockResolvedValueOnce(null),
    query:vi.fn().mockResolvedValueOnce([row(before)]).mockResolvedValueOnce([row(after)]),execute:vi.fn()
  };
  const repository = new DrawingRecognitionAsyncRepository(tx as unknown as AsyncDatabaseClient);
  vi.spyOn(repository,"getProjection").mockResolvedValue({id:"session"} as never);
  return {tx,repository};
}

describe("DEV-137 layout-only adoption after the editor lock",()=>{
  it("rejects a changed binding and withdrawn source permission before writing",async()=>{
    const stale = setup();
    await expect(stale.repository.adoptLayout({...request,expectedFingerprint:"old"})).rejects.toMatchObject({status:409});
    expect(stale.tx.execute).not.toHaveBeenCalled();
    const denied = setup();
    grant.mockResolvedValueOnce(null).mockResolvedValueOnce({status:403});
    await expect(denied.repository.adoptLayout(request)).rejects.toMatchObject({status:403});
    expect(denied.tx.execute).not.toHaveBeenCalled();
  });
  it("records the old and current file identities with the engineer without touching observations",async()=>{
    const {repository,tx} = setup();
    await repository.adoptLayout(request);
    expect(grant.mock.calls.map(call=>call[3])).toEqual(["view","download","edit"]);
    expect(tx.execute).toHaveBeenCalledTimes(1);
    const [sql,params] = tx.execute.mock.calls[0];
    expect(sql).toContain("batch_layout_history=batch_layout_history ||");
    expect(JSON.parse(params.history)).toEqual([expect.objectContaining({
      actorId:"rd",principalId:"principal",previous:[before],current:[after]
    })]);
  });
});
