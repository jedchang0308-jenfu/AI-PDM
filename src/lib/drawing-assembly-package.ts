import { assemblyJson, readAssemblyPackage, readAssemblyAnalysis, type AssemblyPackageRow, type AssemblyAnalysisRow } from "@/lib/drawing-assembly-records";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { getAsyncDatabaseClient, type AsyncDatabaseClient } from "@/lib/db-async-provider";
import { withVerifiedJenfuPrincipalRequest, type VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { principalRequestInput } from "@/lib/jenfu-principal-http";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { authorizeDynamicResourceCapabilityInSnapshot, isDynamicRolePolicyInSnapshot } from "@/lib/principal-resource-capability";
import { LOCAL_HOST_ISSUER, localHostMode } from "@/lib/local-host";
import { drawingWorkReadPermissions } from "@/lib/drawing-work-read-permissions";
import { DrawingRevisionWorkAsyncRepository, type DrawingWorkRow } from "@/lib/repositories/drawing-revision-work-async-repository";
import { principalJobInitiatorFromVerifiedRequest, parsePrincipalJobInitiator, requireCurrentPrincipalJobAuthority, requirePrincipalJobPermissions } from "@/lib/principal-job-authority";
import { createAssemblyStorageService, type AssemblyUploadSession, type AssemblyStoredObject } from "@/lib/assembly-storage";
import { validateAssemblyArchive, extractAssemblyArchiveEntry, AssemblyArchiveError, type AssemblyArchiveManifest } from "@/lib/assembly-archive";
import { createFileStorageService, buildStorageKey, createFileStorageServiceForPointer, storagePointerFromRecord, assertStoredFileIntegrity } from "@/lib/file-storage";
import { getStorageUploadPolicy } from "@/lib/storage-upload-policy";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { runPrincipalDev087Command } from "@/lib/pdm-principal-dev087-command";
import { assemblyBomProjection, normalizeAssemblyQuantity, type AssemblyAnalysisResult, type AssemblyBomRow } from "@/lib/drawing-assembly-bom";
import { deriveAssemblySelectionFromCache } from "@/lib/drawing-assembly-cache";
import { readCompanyParserWorkStatus } from "@/lib/windows-service-company-dispatch";
import { captureAssemblyBomSource, type BomComparison } from "@/lib/assembly-bom-comparison";
import { assemblyReferenceTarget, appendAssemblyReference, type ReferenceManifest, type AssemblyReferenceImport } from "@/lib/assembly-reference";
import { assemblyReferenceCandidates, referenceCandidateSummary, type ReferenceCandidateSource } from "@/lib/drawing-assembly-reference";
import { assemblyPreviewDescriptors, assemblyModelPreviewResponse } from "@/lib/assembly-model-previews";
import { bomNeedsAttention } from "@/lib/assembly-bom-tree";

export { assemblyJson, readAssemblyPackage, readAssemblyAnalysis, type AssemblyPackageRow, type AssemblyAnalysisRow };

export const ASSEMBLY_PACKAGE_LIMITS = { chunkBytes: 8 * 1024 * 1024, maxArchiveBytes: 256 * 1024 * 1024 };

export async function readAssemblyMotherCandidates(client: AsyncDatabaseClient, work: Pick<DrawingWorkRow, "company_id" | "drawing_id">) {
  return client.query<{partId:string;partNumber:string;partName:string}>(`SELECT DISTINCT p.id AS "partId",p.part_number AS "partNumber",p.part_name AS "partName"
    FROM drawings d JOIN drawing_part_links link ON link.drawing_number_id=d.formal_drawing_number_id
      AND link.link_type='primary_manufacturing'
    JOIN part_numbers p ON p.id=link.part_number_id AND p.company_id=d.company_id
    WHERE d.id=:drawingId AND d.company_id=:companyId
      AND p.record_status NOT IN ('Obsolete','Merged','Cancelled')
    ORDER BY p.part_number`, {drawingId:work.drawing_id,companyId:work.company_id});
}
const digest = (value: unknown) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
type ReferencePlan = {
  pkg: AssemblyPackageRow; draftVersion: number; source: ReferenceCandidateSource;
  target: ReturnType<typeof assemblyReferenceTarget>;
};
export function assemblyError(message: string, status = 409): never {
  throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", message, ([400,403,404,409,410,413,422,500,503].includes(status)?status:503) as 409);
}
export async function queueAssemblyAnalysis(client: AsyncDatabaseClient, pkg: AssemblyPackageRow) {
  await client.execute(`INSERT INTO drawing_assembly_analysis(id,company_id,package_id,selection_version,initiator_principal_id,status)
    VALUES(:id,:companyId,:packageId,:selectionVersion,:principalId,'queued') ON CONFLICT(company_id,package_id,selection_version) DO NOTHING`,
  { id: crypto.randomUUID(), companyId: pkg.company_id, packageId: pkg.id, selectionVersion: Number(pkg.selection_version), principalId: pkg.initiator_principal_id });
}
export async function requireAssemblyPackageJobAuthority(client: AsyncDatabaseClient, pkg: AssemblyPackageRow) {
  const initiator = parsePrincipalJobInitiator(pkg.initiator_authority_json);
  if (!initiator || initiator.principalId !== pkg.initiator_principal_id || initiator.companyId !== pkg.company_id || initiator.pdmUserId !== pkg.created_by) assemblyError("組立包發起者資料無效", 403);
  // Standalone legacy catalogs only publish workspace and shared model operations.
  if (initiator.identityIssuer === LOCAL_HOST_ISSUER && localHostMode() === "standalone" &&
      !await isDynamicRolePolicyInSnapshot(client)) {
    await requirePrincipalJobPermissions(client, initiator, [
      {permissionKind:"page",permissionCode:"numbering.drawings.view",resourceGroup:"drawing"},
      {permissionKind:"action",permissionCode:"numbering.workspace.view",resourceGroup:"drawing"},
      {permissionKind:"action",permissionCode:"numbering.workspace.update",resourceGroup:"drawing"},
      {permissionKind:"action",permissionCode:"pdm.shared_model.view",resourceGroup:"model"},
    ], {workspaceCode:initiator.companyId});
  } else await requireCurrentPrincipalJobAuthority(client, initiator,
    { linkedEntityType: "drawing_revision", documentCategory: "cad_3d", action: "view_and_download" },
    { additionalPermissions: [{permissionKind:"action",permissionCode:"numbering.workspace.update",resourceGroup:"drawing"}] });
  const work = await new DrawingRevisionWorkAsyncRepository(client).readWork(client, pkg.company_id, pkg.work_id);
  if (!work || work.handling !== "owner" || work.revision_id !== pkg.revision_id || !pkg.active_at || pkg.superseded_at || pkg.status !== "accepted") assemblyError("組立包來源已失效");
  await new DrawingRevisionWorkAsyncRepository(client).assertWorkMutationBasis(client, work);
  return initiator;
}
async function authorize(client: AsyncDatabaseClient, verified: VerifiedPrincipalRequest, workId: string, write: boolean, bytes = false) {
  if (write) {
    const [decision] = await evaluatePrincipalWorkspacePermissionsInSnapshot(client, verified,
      [{ permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "drawing" }]);
    if (!decision?.allowed) assemblyError("無權限執行此操作", 403);
  } else {
    await drawingWorkReadPermissions(client, verified);
  }
  const repository = new DrawingRevisionWorkAsyncRepository(client);
  const work = await repository.readWork(client, verified.profile.companyId, workId, write);
  if (!work) assemblyError("圖面工作不存在", 404);
  if (write) {
    if (work.handling !== "owner") assemblyError("此工作目前無法修改");
    await repository.assertWorkMutationBasis(client, work);
  }
  if (bytes) await requireAssemblyBytesCapabilities(client, verified);
  return work;
}
export async function requireAssemblyBytesCapabilities(client: AsyncDatabaseClient, verified: VerifiedPrincipalRequest) {
  for (const action of ["view", "download"] as const) {
    const failure = await authorizeDynamicResourceCapabilityInSnapshot(client, verified, ["drawing", "model"], action);
    if (failure) assemblyError("沒有原生組立包的查看及下載權限", failure.status);
  }
}
export async function assemblyPackageSummary(client: AsyncDatabaseClient, pkg: AssemblyPackageRow, canReadParts=true) {
  const analysis = await readAssemblyAnalysis(client, pkg);
  const manifest = assemblyJson<AssemblyArchiveManifest | null>(pkg.manifest_json, null);
  const result = assemblyJson<AssemblyAnalysisResult | null>(analysis?.result_json, null);
  const overrides = assemblyJson<Record<string, Record<string, Partial<AssemblyBomRow>>>>(analysis?.overrides_json, {});
  const comparison=assemblyJson<BomComparison|null>(analysis?.comparison_json,null);
  const assemblyKeys = new Set(manifest?.assemblyEntryKeys);
  const entriesByKey = new Map(manifest?.entries.map(entry => [entry.entryKey, entry.relativePath]));
  const personalWorker = analysis?.status === "queued" && !analysis.company_dispatch
    ? await client.queryOne<{ online: boolean }>(`SELECT EXISTS (
        SELECT 1 FROM windows_service_devices WHERE company_id=:companyId AND owner_principal_id=:principalId
          AND status='active' AND NOT is_company_parser AND instance_id IS NOT NULL
          AND last_seen_at>CURRENT_TIMESTAMP-INTERVAL '30 seconds') AS online`,
      { companyId: pkg.company_id, principalId: pkg.initiator_principal_id }) : null;
  return { packageId: pkg.id, fileName: pkg.file_name, byteSize: Number(pkg.byte_size), nextOffset: Number(pkg.next_offset),
    queueNotice: personalWorker && !personalWorker.online ? "解析機尚未連線到此環境，工作仍在排隊。請到 Windows 解析服務確認連線。" : null,
    parserStatus: pkg.status === "accepted" && !pkg.superseded_at && analysis?.company_dispatch && ["queued", "running"].includes(analysis.status)
      ? await readCompanyParserWorkStatus(client, { companyId: pkg.company_id, reference: analysis.id, capability: "solidworks_document_manager" }) : null,
    status: pkg.status === "accepted" ? analysis?.status ?? "queued" : pkg.status,
    archiveSha256: pkg.archive_sha256, selectionVersion: Number(pkg.selection_version), mainEntryKey: pkg.main_entry_key,
    deliveryConfigurations: assemblyJson<string[]>(pkg.configurations_json, []), primaryConflict: Number(pkg.primary_conflict) === 1,conflictingPrimaryBindingId:pkg.primary_conflict_binding_id,
    primaryBindingId: pkg.primary_binding_id, diagnostic: pkg.diagnostic,
    result: result ? { ...result, previews: undefined, configurations: result.configurations.map(config => {
      const rows = assemblyBomProjection(result,overrides,config.name,comparison,true)!.rows;
      const exceptionCount = rows.filter(bomNeedsAttention).length +
        (Array.isArray(config.bom.issues) ? config.bom.issues.length : 0);
      const issues = config.references.issues.map(issue => ({ ...issue, parentPath: entriesByKey.get(issue.parentKey) }));
      return { ...config, references: { ...config.references, issues }, bom: { rowCount: rows.length, exceptionCount:canReadParts?exceptionCount:null } };
    }) } : null,
    mainCandidates: manifest?.entries.filter(entry => assemblyKeys.has(entry.entryKey)).map(entry => ({ entryKey: entry.entryKey, relativePath: entry.relativePath })) ?? [],
    downloadAvailable: pkg.status === "accepted", active: Boolean(pkg.active_at && !pkg.superseded_at), ...ASSEMBLY_PACKAGE_LIMITS };
}

/** Every storage call is outside the principal/metadata transaction. Commit paths recheck admission and work state. */
export class DrawingAssemblyPackageService {
  constructor(private readonly client = getAsyncDatabaseClient()) {}
  async list(token: string, request: Request) {
    const input = await principalRequestInput(token, request);
    return withVerifiedJenfuPrincipalRequest({ ...input, database: this.client }, async (tx, verified) => {
      await drawingWorkReadPermissions(tx, verified);
      const canReadParts = !await authorizeDynamicResourceCapabilityInSnapshot(tx,verified,["part"],"view");
      const query = (new URL(request.url).searchParams.get("query") ?? "").trim().slice(0, 150);
      const cursor = new URL(request.url).searchParams.get("cursor") ?? "";
      const rows = await tx.query<AssemblyPackageRow & { code: string; name: string; revision: string; handling: string }>(
        `SELECT p.*, d.drawing_number AS code, COALESCE(root.core_name,'') AS name,
           r.revision, state.handling
         FROM drawing_assembly_packages p
         JOIN drawing_revision_works w ON w.id=p.work_id AND w.company_id=p.company_id
         JOIN drawings d ON d.id=w.drawing_id AND d.company_id=p.company_id
         JOIN drawing_revisions r ON r.id=p.revision_id AND r.company_id=p.company_id
         JOIN canonical_workbench_states state ON state.work_id=w.id AND state.company_id=p.company_id
         LEFT JOIN part_roots root ON root.id=d.part_root_id AND root.company_id=p.company_id
         WHERE p.company_id=:companyId AND p.active_at IS NOT NULL AND p.superseded_at IS NULL
           AND p.id>:cursor AND (LOWER(d.drawing_number) LIKE :query OR LOWER(COALESCE(root.core_name,'')) LIKE :query
             OR (:partSearch=1 AND EXISTS(SELECT 1 FROM drawing_part_links link
               JOIN part_numbers part ON part.id=link.part_number_id AND part.company_id=p.company_id
               WHERE link.drawing_number_id=d.formal_drawing_number_id AND LOWER(part.part_number) LIKE :query))
             OR (:partSearch=1 AND EXISTS(SELECT 1 FROM drawing_assembly_analysis analysis
               CROSS JOIN LATERAL jsonb_each(analysis.overrides_json::jsonb) config
               JOIN part_numbers part ON part.id=config.value->'$mother'->>'partId' AND part.company_id=p.company_id
               WHERE analysis.package_id=p.id AND analysis.company_id=p.company_id AND analysis.selection_version=p.selection_version
                 AND LOWER(part.part_number) LIKE :query)))
         ORDER BY p.id LIMIT 41`,
        { companyId: verified.profile.companyId, cursor, query: "%" + query.toLocaleLowerCase() + "%", partSearch: canReadParts?1:0 });
      const data = [];
      for (const pkg of rows.slice(0, 40)) {
        const analysis = await readAssemblyAnalysis(tx, pkg);
        const result = assemblyJson<AssemblyAnalysisResult | null>(analysis?.result_json, null);
        const configs = assemblyJson<string[]>(pkg.configurations_json, []);
        const overrides = assemblyJson<Record<string,Record<string,Partial<AssemblyBomRow>>>>(analysis?.overrides_json, {});
        for (const configuration of configs.length ? configs : [""]) {
          const bom = assemblyBomProjection(result, overrides, configuration,assemblyJson<BomComparison|null>(analysis?.comparison_json,null),true);
          data.push({ packageId: pkg.id, workId: pkg.work_id, selectionVersion: Number(pkg.selection_version),
            code: pkg.code, name: pkg.name, revision: pkg.revision, configuration,
            parentPartNumber:canReadParts ? bom?.parentPart?.partNumber ?? null : null,
            rowCount: bom?.rows.length ?? null,
            exceptionCount: bom && canReadParts ? bom.rows.filter(bomNeedsAttention).length + (Array.isArray(bom.issues)?bom.issues.length:0) : null,
            status: analysis?.status ?? "queued", editable: pkg.handling === "owner" });
        }
      }
      return { data, nextCursor: rows.length > 40 ? rows[39].id : null };
    }, { readOnly: true, isolationLevel: "repeatable_read" });
  }
  private scope<T>(token: string, request: Request, workId: string, write: boolean,
    execute: (tx: AsyncDatabaseClient, verified: VerifiedPrincipalRequest, work: DrawingWorkRow) => Promise<T>, bytes = false) {
    return principalRequestInput(token, request).then(input => withVerifiedJenfuPrincipalRequest({ ...input, database: this.client },
      async (tx, verified) => execute(tx, verified, await authorize(tx, verified, workId, write, bytes)),
      { readOnly: !write, isolationLevel: write ? "serializable" : "repeatable_read" }));
  }
  private owned(tx: AsyncDatabaseClient, work: DrawingWorkRow, id: string) {
    return readAssemblyPackage(tx, work.company_id, id).then(pkg => {
      if (!pkg || pkg.work_id !== work.id || pkg.revision_id !== work.revision_id) assemblyError("組立包不存在", 404);
      return pkg;
    });
  }
  async get(token: string, request: Request, workId: string, id?: string) {
    return this.scope(token, request, workId, false, async (tx, verified, work) => {
      const pkg = id ? await this.owned(tx, work, id) : await tx.queryOne<AssemblyPackageRow>(`SELECT * FROM drawing_assembly_packages WHERE company_id=:companyId AND work_id=:workId AND (status='uploading' OR (active_at IS NOT NULL AND superseded_at IS NULL)) ORDER BY CASE WHEN status='uploading' THEN 0 ELSE 1 END,created_at DESC LIMIT 1`, { companyId: work.company_id, workId });
      const previous = !id && pkg?.status === "uploading" ? await tx.queryOne<AssemblyPackageRow>(`SELECT * FROM drawing_assembly_packages WHERE company_id=:companyId AND work_id=:workId AND active_at IS NOT NULL AND superseded_at IS NULL`, {companyId:work.company_id,workId}) : null;
      const canReadParts=!(pkg||previous) || !await authorizeDynamicResourceCapabilityInSnapshot(tx,verified,["part"],"view");
      return { data: pkg ? {...await assemblyPackageSummary(tx,pkg,canReadParts),editable:work.handling==="owner" && Boolean(pkg.active_at && !pkg.superseded_at)} : null,
        previousActive: previous ? await assemblyPackageSummary(tx,previous,canReadParts) : null, limits: ASSEMBLY_PACKAGE_LIMITS };
    });
  }
  private async referenceBasis(tx: AsyncDatabaseClient, work: DrawingWorkRow, id: string, input: Record<string, unknown>) {
    const pkg = await this.owned(tx, work, id);
    if (pkg.status !== "accepted" || !pkg.active_at || pkg.superseded_at || Number(input.selectionVersion) !== Number(pkg.selection_version)) assemblyError("組立包來源已更新，請重新讀取");
    const analysis = await readAssemblyAnalysis(tx, pkg);
    if (!analysis || !["blocked", "complete"].includes(analysis.status)) assemblyError("請等候圖檔結構解析完成");
    if (input.draftVersion !== undefined && Number(input.draftVersion) !== Number(analysis.draft_version)) assemblyError("草稿已更新，請重新核對");
    const manifest = assemblyJson<ReferenceManifest>(pkg.manifest_json, null!);
    const target = assemblyReferenceTarget(manifest, assemblyJson<AssemblyAnalysisResult | null>(analysis.result_json, null), pkg.main_entry_key,
      String(input.configuration ?? ""), String(input.rowKey ?? ""));
    return { pkg, analysis, target };
  }
  async referenceCandidates(token: string, request: Request, workId: string, id: string, input: Record<string, unknown>) {
    return this.scope(token, request, workId, false, async (tx, verified, work) => {
      const { target } = await this.referenceBasis(tx, work, id, input);
      const query = typeof input.query === "string" ? input.query.trim().slice(0, 150) : target.relativePath.split("/").at(-1)!;
      const extension = target.relativePath.slice(target.relativePath.lastIndexOf("."));
      const candidates = await assemblyReferenceCandidates(tx, verified, { query, extension, cursor: typeof input.cursor === "string" ? input.cursor : undefined });
      const last = candidates[39];
      return { data: candidates.slice(0, 40).map(referenceCandidateSummary),
        nextCursor: candidates.length > 40 ? JSON.stringify([last.drawingNumber, last.revision, last.bindingId]) : null,
        relativePath: target.relativePath, requestedConfiguration: target.requestedConfiguration };
    }, true);
  }
  async adoptReference(token: string, request: Request, workId: string, id: string, input: Record<string, unknown>, key: string) {
    if (!key || key.length > 160 || typeof input.bindingId !== "string" || typeof input.assetId !== "string" ||
      typeof input.contentHash !== "string" || !/^[a-f0-9]{64}$/u.test(input.contentHash) || !Number.isSafeInteger(input.draftVersion)) assemblyError("請選擇確切來源版本並提供操作識別", 422);
    // Persist the exact proposal once. Replays cannot substitute a newer draft
    // file or change the reference while using the same operation identity.
    const plan: ReferencePlan = await this.scope(token, request, workId, true, (tx, verified, work) => runPrincipalDev087Command(tx, verified, {
      command: "drawing.assembly.reference.prepare", idempotencyKey: key, request: { workId, id, ...input },
      effectKey: `assembly-package:${id}:reference`, correlationId: crypto.randomUUID()
    }, async () => {
      const { pkg, analysis, target } = await this.referenceBasis(tx, work, id, input);
      const [source] = await assemblyReferenceCandidates(tx, verified, { query: "", extension: target.relativePath.slice(target.relativePath.lastIndexOf(".")), bindingId: String(input.bindingId), assetId: String(input.assetId) });
      if (!source || source.contentHash !== input.contentHash) assemblyError("來源檔案已變更或無法讀取，請重新選擇");
      return { pkg, draftVersion: Number(analysis.draft_version), target, source };
    }), true);
    const operationKey = "reference:" + digest({ id, key });
    const completed = await this.scope(token, request, workId, false, async (tx, verified, work) => {
      const prior = await tx.queryOne<AssemblyPackageRow>(`SELECT * FROM drawing_assembly_packages WHERE company_id=:companyId AND work_id=:workId
        AND initiator_principal_id=:principalId AND idempotency_key=:key AND status='accepted'`,
        { companyId: work.company_id, workId, principalId: verified.session.principalId, key: operationKey });
      if (prior) {
        const proof = assemblyJson<ReferenceManifest>(prior.manifest_json, null!)?.referenceImports?.find(value =>
          value.sourcePackageId === id && value.rowKey === plan.target.rowKey && value.configuration === plan.target.configuration &&
          value.assetId === plan.source.assetId && value.contentHash === plan.source.contentHash);
        if (!proof) assemblyError("此操作識別已有不同的組立包，請重新核對");
      }
      return prior?.id;
    }, true);
    if (completed) return this.get(token, request, workId, completed);
    // Re-admit the source before any bytes are read, including prepared retries.
    await this.scope(token, request, workId, true, (tx, verified) => this.requireReferenceSource(tx, verified, plan), true);
    const storage = createAssemblyStorageService();
    const archive = await storage.openObject(assemblyJson<AssemblyStoredObject>(plan.pkg.storage_object_json, null!));
    const chunks: Buffer[] = []; let received = 0;
    for await (const chunk of archive.stream()) {
      received += chunk.length; if (received > ASSEMBLY_PACKAGE_LIMITS.maxArchiveBytes) assemblyError("原組立包超過限制", 413);
      chunks.push(Buffer.from(chunk));
    }
    const pointer = storagePointerFromRecord(plan.source);
    const bytes = await createFileStorageServiceForPointer(pointer).readObject(pointer.key);
    assertStoredFileIntegrity(bytes, plan.source);
    const composed = appendAssemblyReference(Buffer.concat(chunks, received), assemblyJson<ReferenceManifest>(plan.pkg.manifest_json, null!), plan.target.relativePath, bytes);
    // The normal durable upload/session machinery owns storage, continuation,
    // limits and acceptance. No second package storage authority is introduced.
    const upload = await this.start(token, request, workId, { fileName: plan.pkg.file_name, byteSize: composed.length, activePackageId: id }, operationKey);
    const next = upload.data!;
    if (next.status !== "uploading") {
      const accepted = await this.scope(token, request, workId, false, (tx, _verified, work) => this.owned(tx, work, next.packageId));
      const imports = assemblyJson<ReferenceManifest>(accepted.manifest_json, null!)?.referenceImports;
      if (accepted.status !== "accepted" || !imports?.some(value => value.sourcePackageId === id && value.rowKey === plan.target.rowKey && value.assetId === plan.source.assetId && value.contentHash === plan.source.contentHash)) assemblyError("補入操作未完成，請重新讀取");
      return this.get(token, request, workId, next.packageId);
    }
    let offset = next.nextOffset;
    while (offset < composed.length) {
      const end = Math.min(composed.length, offset + ASSEMBLY_PACKAGE_LIMITS.chunkBytes);
      const status = await this.content(token, request, workId, next.packageId, `bytes ${offset}-${end - 1}/${composed.length}`, composed.subarray(offset, end));
      offset = status.nextOffset;
    }
    return this.finalize(token, request, workId, next.packageId, plan);
  }
  private async requireReferenceSource(tx: AsyncDatabaseClient, verified: VerifiedPrincipalRequest, plan: ReferencePlan) {
    const [source] = await assemblyReferenceCandidates(tx, verified, { query: "", extension: plan.target.relativePath.slice(plan.target.relativePath.lastIndexOf(".")), bindingId: plan.source.bindingId, assetId: plan.source.assetId });
    if (!source || digest(referenceCandidateSummary(source)) !== digest(referenceCandidateSummary(plan.source))) assemblyError("來源檔案已變更或無法讀取，請重新選擇");
  }
  async start(token: string, request: Request, workId: string, input: { fileName?: unknown; byteSize?: unknown; activePackageId?: unknown }, key: string) {
    const fileName = typeof input.fileName === "string" ? input.fileName.trim() : "";
    const size = Number(input.byteSize);
    if (!key || key.length > 200 || !fileName.toLowerCase().endsWith(".zip") || fileName.length > 255 || /[\\/\u0000-\u001f]/u.test(fileName) || !Number.isSafeInteger(size) || size < 22) assemblyError("請選擇有效 ZIP 並提供上傳識別", 422);
    if (size > ASSEMBLY_PACKAGE_LIMITS.maxArchiveBytes) assemblyError("ZIP 超過 256 MiB 上限", 413);
    const requestHash = digest({ fileName, byteSize: size, activePackageId: input.activePackageId ?? null });
    const pkg = await this.scope(token, request, workId, true, async (tx, verified, work) => {
      const same = await tx.queryOne<AssemblyPackageRow>(`SELECT * FROM drawing_assembly_packages WHERE company_id=:companyId AND work_id=:workId AND initiator_principal_id=:principalId AND idempotency_key=:key`, { companyId: work.company_id, workId, principalId: verified.session.principalId, key });
      if (same) { if (same.request_hash !== requestHash) assemblyError("同一上傳識別的宣告不同"); return same; }
      const active = await tx.queryOne<{id:string}>(`SELECT id FROM drawing_assembly_packages WHERE company_id=:companyId AND work_id=:workId AND active_at IS NOT NULL AND superseded_at IS NULL`, { companyId: work.company_id, workId });
      if ((active?.id ?? null) !== (input.activePackageId ?? null)) assemblyError("組立包來源已更新，請重新讀取");
      const pending = await tx.queryOne(`SELECT id FROM drawing_assembly_packages WHERE company_id=:companyId AND work_id=:workId AND status='uploading'`, { companyId: work.company_id, workId });
      if (pending) assemblyError("已有組立包正在上傳，請續傳或取消");
      const id = crypto.randomUUID();
      await tx.execute(`INSERT INTO drawing_assembly_packages(id,company_id,work_id,active_work_id,revision_id,active_revision_id,initiator_principal_id,initiator_authority_json,created_by,idempotency_key,request_hash,file_name,byte_size,status) VALUES(:id,:companyId,:workId,:workId,:revisionId,:revisionId,:principalId,:authority,:userId,:key,:hash,:name,:size,'uploading')`,
        { id, companyId: work.company_id, workId, revisionId: work.revision_id, principalId: verified.session.principalId, authority: JSON.stringify(principalJobInitiatorFromVerifiedRequest(verified)), userId: verified.profile.pdmUserId, key, hash: requestHash, name: fileName, size });
      return (await readAssemblyPackage(tx, work.company_id, id))!;
    });
    if (pkg.status === "uploading" && !pkg.storage_session_json) await this.ensureSession(token, request, workId, pkg);
    return this.get(token, request, workId, pkg.id);
  }
  private async ensureSession(token: string, request: Request, workId: string, pkg: AssemblyPackageRow, lease?: string) {
    if (pkg.storage_session_json) return assemblyJson<AssemblyUploadSession>(pkg.storage_session_json, null!);
    const ownedLease = lease ?? (await this.reserve(token,request,workId,pkg.id)).lease;
    if (!ownedLease) assemblyError("此上傳已結束");
    const session = await createAssemblyStorageService().startUpload({ key: buildStorageKey(["drawing-assembly-packages", pkg.company_id, pkg.work_id, pkg.id, "source.zip"]), byteSize: Number(pkg.byte_size) });
    return this.scope(token, request, workId, true, async (tx, _verified, work) => {
      const current = await this.owned(tx, work, pkg.id);
      if (current.status !== "uploading" || current.upload_lease_token !== ownedLease) assemblyError("上傳已結束或租約變更");
      if (current.storage_session_json) return assemblyJson<AssemblyUploadSession>(current.storage_session_json, null!);
      await tx.execute(`UPDATE drawing_assembly_packages SET storage_session_json=:session,upload_lease_token=:lease,upload_lease_expires_at=:expires,updated_at=CURRENT_TIMESTAMP WHERE id=:id`, { id: pkg.id, session: JSON.stringify(session), lease:lease ?? null, expires:lease ? new Date(Date.now()+240_000).toISOString() : null });
      return session;
    });
  }
  private async reserve(token: string, request: Request, workId: string, id: string) {
    return this.scope(token, request, workId, true, async (tx, verified, work) => {
      const pkg = await this.owned(tx, work, id);
      if (pkg.initiator_principal_id !== verified.session.principalId) assemblyError("只有發起者可續傳", 403);
      if (pkg.status !== "uploading") return { pkg, lease: null };
      if (pkg.upload_lease_token && Date.parse(String(pkg.upload_lease_expires_at)) > Date.now()) assemblyError("上傳分段處理中，請稍候讀回進度");
      const lease = crypto.randomUUID();
      await tx.execute(`UPDATE drawing_assembly_packages SET upload_lease_token=:lease,upload_lease_expires_at=:expires WHERE id=:id`, { id, lease, expires: new Date(Date.now() + 240_000).toISOString() });
      return { pkg, lease };
    });
  }
  async content(token: string, request: Request, workId: string, id: string, range: string | null, bytes: Buffer) {
    const match = /^bytes (\d+)-(\d+)\/(\d+)$/u.exec(range ?? "");
    if (!match || match.slice(1).some(value=>!Number.isSafeInteger(Number(value))) || bytes.length < 1 || bytes.length > ASSEMBLY_PACKAGE_LIMITS.chunkBytes || Number(match[2]) - Number(match[1]) + 1 !== bytes.length || Number(match[2])>=Number(match[3]) || (Number(match[2])+1<Number(match[3]) && bytes.length!==ASSEMBLY_PACKAGE_LIMITS.chunkBytes)) assemblyError("分段範圍無效", 422);
    const { pkg, lease } = await this.reserve(token, request, workId, id);
    if (!lease || Number(match[3]) !== Number(pkg.byte_size)) assemblyError("上傳來源或大小已改變");
    const storage = createAssemblyStorageService();
    const session = await this.ensureSession(token, request, workId, pkg, lease);
    try {
      let status = await storage.getUploadStatus(session);
      if (status.nextOffset === Number(match[1])) status = await storage.putChunk(session, Number(match[1]), bytes);
      await this.scope(token, request, workId, true, async (tx, _verified, work) => {
        const current = await this.owned(tx, work, id);
        if (current.upload_lease_token !== lease || Date.parse(String(current.upload_lease_expires_at))<=Date.now() || current.status !== "uploading") assemblyError("上傳租約已變更");
        await tx.execute(`UPDATE drawing_assembly_packages SET next_offset=:offset,storage_object_json=:object,upload_lease_token=NULL,upload_lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=:id`, { id, offset: status.nextOffset, object: status.object ? JSON.stringify(status.object) : null });
      });
      return { packageId: id, nextOffset: status.nextOffset, ...ASSEMBLY_PACKAGE_LIMITS };
    } catch (error) { await this.releaseLease(id, lease); throw error; }
  }
  private async releaseLease(id: string, lease: string) {
    await this.client.execute(`UPDATE drawing_assembly_packages SET upload_lease_token=NULL,upload_lease_expires_at=NULL WHERE id=:id AND upload_lease_token=:lease`, { id, lease });
  }
  async finalize(token: string, request: Request, workId: string, id: string, reference?: ReferencePlan) {
    const { pkg, lease } = await this.reserve(token, request, workId, id);
    if (pkg.status === "accepted") return this.get(token, request, workId, id);
    if (!lease) assemblyError("上傳已取消");
    try {
      const session = await this.ensureSession(token, request, workId, pkg, lease);
      const storage = createAssemblyStorageService();
      const status = await storage.getUploadStatus(session);
      if (!status.object || status.nextOffset !== Number(pkg.byte_size)) assemblyError("組立包尚未傳完");
      const manifest: ReferenceManifest = await validateAssemblyArchive(await storage.openObject(status.object));
      await this.scope(token, request, workId, true, async (tx, verified, work) => {
        const current = await this.owned(tx, work, id);
        if (current.status !== "uploading" || current.upload_lease_token !== lease || Date.parse(String(current.upload_lease_expires_at))<=Date.now()) assemblyError("上傳租約已變更");
        const previousPackage = await tx.queryOne<AssemblyPackageRow>(`SELECT * FROM drawing_assembly_packages
          WHERE company_id=:companyId AND work_id=:workId AND active_at IS NOT NULL AND superseded_at IS NULL`,
          { companyId: work.company_id, workId });
        const previousAnalysis = previousPackage ? await readAssemblyAnalysis(tx, previousPackage) : null;
        if (reference) {
          if (previousPackage?.id !== reference.pkg.id || Number(previousPackage.selection_version) !== Number(reference.pkg.selection_version) ||
            Number(previousAnalysis?.draft_version) !== reference.draftVersion) assemblyError("來源或人工草稿已更新，補入尚未套用，請重新核對");
          await this.requireReferenceSource(tx, verified, reference);
          const entry = manifest.entries.find(value => value.relativePath === reference.target.relativePath);
          if (!entry || entry.sha256 !== reference.source.contentHash) assemblyError("補入檔案內容不一致");
          const source = referenceCandidateSummary(reference.source);
          const proof: AssemblyReferenceImport = { ...source, entryKey: entry.entryKey, relativePath: entry.relativePath,
            sourcePackageId: previousPackage.id, reference: reference.target.reference, configuration: reference.target.configuration, rowKey: reference.target.rowKey };
          manifest.referenceImports = [...assemblyJson<ReferenceManifest>(previousPackage.manifest_json, null!).referenceImports ?? [], proof];
        }
        await tx.execute(`UPDATE drawing_assembly_packages SET superseded_at=CURRENT_TIMESTAMP WHERE company_id=:companyId AND work_id=:workId AND active_at IS NOT NULL AND superseded_at IS NULL`, { companyId: work.company_id, workId });
        const mainEntryKey = reference ? reference.pkg.main_entry_key : manifest.assemblyEntryKeys.length === 1 ? manifest.assemblyEntryKeys[0] : null;
        await tx.execute(`UPDATE drawing_assembly_packages SET status='accepted',storage_object_json=:object,manifest_json=:manifest,archive_sha256=:hash,main_entry_key=:main,configurations_json=:configs,next_offset=:size,active_at=CURRENT_TIMESTAMP,upload_lease_token=NULL,upload_lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=:id`, { id, object: JSON.stringify(status.object), manifest: JSON.stringify(manifest), hash: manifest.sha256, main: mainEntryKey, configs: reference ? reference.pkg.configurations_json : '[]', size: Number(pkg.byte_size) });
        await queueAssemblyAnalysis(tx, (await readAssemblyPackage(tx, work.company_id, id))!);
        if (previousPackage) await captureAssemblyBomSource(tx, (await readAssemblyPackage(tx, work.company_id, id))!, previousAnalysis, previousPackage.id);
      });
      return this.get(token, request, workId, id);
    } catch (error) {
      if(error instanceof AssemblyArchiveError) await this.scope(token,request,workId,true,async(tx,_verified,work)=>{
        const current=await this.owned(tx,work,id);
        if(current.status==='uploading' && current.upload_lease_token===lease)await tx.execute(`UPDATE drawing_assembly_packages SET status='rejected',diagnostic=:diagnostic,upload_lease_token=NULL,upload_lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=:id`,{id,diagnostic:error.code});
      }).catch(()=>{});
      await this.releaseLease(id, lease); throw error;
    }
  }
  async cancel(token: string, request: Request, workId: string, id: string) {
    return this.scope(token, request, workId, true, async (tx, verified, work) => {
      const pkg = await this.owned(tx, work, id);
      if (pkg.initiator_principal_id !== verified.session.principalId) assemblyError("只有發起者可取消", 403);
      if (pkg.status !== "uploading" || (pkg.upload_lease_token && Date.parse(String(pkg.upload_lease_expires_at)) > Date.now())) assemblyError("此上傳目前不能取消");
      await tx.execute(`UPDATE drawing_assembly_packages SET status='cancelled',updated_at=CURRENT_TIMESTAMP WHERE id=:id`, { id });
      return { packageId: id, status: "cancelled" };
    });
  }
  async download(token: string, request: Request, workId: string, id: string) {
    const pkg = await this.scope(token, request, workId, false, (tx, _verified, work) => this.owned(tx, work, id), true);
    return assemblyDownloadResponse(pkg);
  }
  async preview(token: string, request: Request, workId: string, id: string) {
    const params = new URL(request.url).searchParams;
    const preview = await this.scope(token, request, workId, false, async (tx, _verified, work) => {
      const pkg = await this.owned(tx, work, id);
      const analysis = await readAssemblyAnalysis(tx, pkg);
      const result = assemblyJson<AssemblyAnalysisResult | null>(analysis?.result_json, null);
      return result?.previews?.find(item => item.entryKey === params.get("previewEntryKey") &&
        item.configuration === params.get("modelConfiguration") && item.sourceSha256 === params.get("previewHash"));
    }, true);
    return assemblyModelPreviewResponse(preview);
  }
  async select(token:string,request:Request,workId:string,id:string,input:Record<string,unknown>,key:string) {
    if (!key || key.length>200) assemblyError("缺少操作識別",422);
    const selected = await this.scope(token,request,workId,true,(tx,verified,work)=>runPrincipalDev087Command(tx,verified,{
      command:"drawing.assembly.select",idempotencyKey:key,request:{workId,id,...input},effectKey:`assembly-package:${id}:selection`,correlationId:crypto.randomUUID()
    },async()=>{
      const pkg=await this.owned(tx,work,id);
      if (pkg.status!=="accepted" || !pkg.active_at || pkg.superseded_at || Number(input.selectionVersion)!==Number(pkg.selection_version)) assemblyError("組立包選擇已更新，請重新讀取");
      if (input.acceptPrimaryReplacement===true && (!pkg.primary_conflict_binding_id || input.conflictingPrimaryBindingId!==pkg.primary_conflict_binding_id)) assemblyError("3D 主檔已改變，請重新核對");
      const manifest=assemblyJson<AssemblyArchiveManifest>(pkg.manifest_json,null!);
      const main=input.mainEntryKey===undefined ? pkg.main_entry_key : input.mainEntryKey;
      if (main!==null && (typeof main!=="string" || !manifest.assemblyEntryKeys.includes(main))) assemblyError("主組立不在此包內",422);
      const previousAnalysis=await readAssemblyAnalysis(tx,pkg);
      const currentResult=assemblyJson<AssemblyAnalysisResult|null>(previousAnalysis?.result_json,null);
      const configurations=input.deliveryConfigurations===undefined ? assemblyJson<string[]>(pkg.configurations_json,[]) : input.deliveryConfigurations;
      const known=new Set([...(currentResult?.configurations.map(value=>value.name)??[]),...(currentResult?.configurationNames??[])]);
      if (!Array.isArray(configurations) || configurations.length>64 || configurations.some(value=>typeof value!=="string" || !known.has(value)) || new Set(configurations).size!==configurations.length) assemblyError("請選擇已辨識的交付組態",422);
      const retry=input.retryAnalysis===true;
      const needsStructure=currentResult?.configurations.some(config=>!config.structure);
      const needsPreviews=currentResult && currentResult.previews===undefined;
      if (retry && previousAnalysis?.status!=="blocked" && !needsStructure && !needsPreviews) assemblyError("目前工作無需重新派送，請重新整理");
      const changed=retry || main!==pkg.main_entry_key || JSON.stringify(configurations)!==pkg.configurations_json;
      if (changed) {
        await tx.execute(`UPDATE drawing_assembly_packages SET main_entry_key=:main,configurations_json=:configs,selection_version=selection_version+1,primary_binding_id=NULL,primary_asset_id=NULL,primary_conflict=0,primary_conflict_binding_id=NULL,diagnostic=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=:id`,{id,main,configs:JSON.stringify(configurations)});
        const next=(await readAssemblyPackage(tx,work.company_id,id))!;
        await queueAssemblyAnalysis(tx,next);
        await captureAssemblyBomSource(tx,next,previousAnalysis,pkg.id);
        // Preserve same-source manual values even when upgrading the reader.
        await deriveAssemblySelectionFromCache(tx,next,previousAnalysis,retry);
      }
      return {selectionVersion:Number(pkg.selection_version)+(changed?1:0),mainEntryKey:main,acceptPrimaryReplacement:input.acceptPrimaryReplacement===true,observedBindingId:pkg.primary_conflict_binding_id};
    }));
    if (selected.mainEntryKey) await bindAssemblyPackageMain({client:this.client,companyId:(await this.scope(token,request,workId,false,async(_tx,_v,w)=>w.company_id)),packageId:id,selectionVersion:selected.selectionVersion,mainEntryKey:String(selected.mainEntryKey),confirmPrimaryReplacement:selected.acceptPrimaryReplacement,observedBindingId:selected.observedBindingId});
    return this.get(token,request,workId,id);
  }
  async bom(token:string,request:Request,workId:string,id:string,configuration:string,input?:Record<string,unknown>) {
    return this.scope(token,request,workId,Boolean(input),async(tx,verified,work)=>{
      const pkg=await this.owned(tx,work,id);
      const analysis=await readAssemblyAnalysis(tx,pkg);
      if (!analysis) assemblyError("BOM 草稿尚未產生");
      const result=assemblyJson<AssemblyAnalysisResult|null>(analysis.result_json,null);
      const overrides=assemblyJson<Record<string,Record<string,Partial<AssemblyBomRow>>>>(analysis.overrides_json,{});
      const comparison=assemblyJson<BomComparison|null>(analysis.comparison_json,null);
      const bom=assemblyBomProjection(result,overrides,configuration,comparison,true);
      if (!bom) assemblyError("指定組態的草稿尚未產生",404);
      if (input) {
        if (!pkg.active_at || pkg.superseded_at || work.handling!=="owner" ||
          Number(input.selectionVersion)!==Number(pkg.selection_version) ||
          Number(input.draftVersion)!==Number(analysis.draft_version)) assemblyError("BOM 草稿已更新，請重新讀取");
        if (typeof input.rowKey!=="string" || (input.rowKey!=="$mother" && !bom.rows.some(row=>row.rowKey===input.rowKey))) assemblyError("草稿列不存在",404);
        if (input.rowKey==="$mother" && (Object.keys(input).some(key=>!["rowKey","configuration","selectionVersion","draftVersion","partId","action"].includes(key)) || !("partId" in input))) assemblyError("母件只接受料號指定",422);
        if (input.action==="adopt_mother_suggestion") {
          if (input.rowKey!=="$mother") assemblyError("建議採用只適用母件",422);
          const denied=await authorizeDynamicResourceCapabilityInSnapshot(tx,verified,["part"],"view");
          if (denied) assemblyError("沒有料號查看權限",denied.status);
          const candidates=await readAssemblyMotherCandidates(tx,work);
          if (candidates.length!==1 || candidates[0].partId!==input.partId) assemblyError("母件建議已更新，請重新讀取");
        } else if (input.rowKey==="$mother" && input.action!==undefined) assemblyError("母件操作無效",422);
        const patch:Partial<AssemblyBomRow>={};
        if("includedInBom" in input){
          if(typeof input.includedInBom!=="boolean")assemblyError("請選擇是否納入用料 BOM",422);
          patch.includedInBom=input.includedInBom;
        }
        if (input.action==="restore_previous_quantity") {
          const change=comparison?.changes[configuration]?.[input.rowKey];
          const row=bom.rows.find(row=>row.rowKey===input.rowKey)!;
          if (!change || change.previousQuantity===null || change.previousUnit!==row.unit) assemblyError("前次用量無法套用，請核對用量與單位",422);
          patch.quantity=normalizeAssemblyQuantity(change.previousQuantity);
          patch.unit=change.previousUnit;
        }
        if ("quantity" in input) {try {patch.quantity=normalizeAssemblyQuantity(input.quantity);} catch {assemblyError("用量需為正十進位字串或未知值",422);}}
        if ("unit" in input) {if(input.unit!==null && (typeof input.unit!=="string" || !input.unit.trim() || input.unit.length>40)) assemblyError("單位無效",422);patch.unit=typeof input.unit==='string'?input.unit.trim():null;}
        if ("disposition" in input) {if(typeof input.disposition!=="string" || !["matched","excluded","needs_record","needs_number","needs_purpose","needs_mapping","quantity_unknown","conflict","material"].includes(input.disposition)) assemblyError("用途分類無效",422);patch.disposition=input.disposition;
          if(!("includedInBom" in input)){
            if(input.disposition==="excluded")patch.includedInBom=false;
            else if(["material","needs_number"].includes(input.disposition))patch.includedInBom=true;
          }
          const row=bom.rows.find(row=>row.rowKey===input.rowKey)!;
          if(input.disposition==="material" && !row.partId && !row.cadPartNumber && !row.drawingNumber)patch.disposition="needs_number";
        }
        if ("partId" in input) {
          patch.partId=null;
          if(input.partId!==null) {
            const denied=await authorizeDynamicResourceCapabilityInSnapshot(tx,verified,["part"],"view");if(denied) assemblyError("沒有料號查看權限",denied.status);
            if(typeof input.partId!=="string") assemblyError("料號無效",422);
            const part=await tx.queryOne<{id:string;part_number:string;record_status:string}>(`SELECT id,part_number,record_status FROM part_numbers WHERE company_id=:companyId AND id=:id AND record_status NOT IN ('Obsolete','Merged','Cancelled')`,{companyId:work.company_id,id:input.partId});
            if(!part) assemblyError("料號不存在",404);patch.partId=part.id;patch.partNumber=part.part_number;patch.partRecordStatus=part.record_status;if(!("disposition" in input))patch.disposition="matched";
          } else {patch.partNumber=null;patch.partRecordStatus=null;if(!('disposition' in input)){const row=bom.rows.find(row=>row.rowKey===input.rowKey);patch.disposition=row?.cadPartNumber||row?.drawingNumber?'needs_record':'needs_purpose';}}
        }
        if('quantity' in patch && !('disposition' in input)) {
          const row=bom.rows.find(row=>row.rowKey===input.rowKey)!;
          if(patch.quantity===null && row.disposition!=='excluded')patch.disposition='quantity_unknown';
          else if(row.disposition==='quantity_unknown')patch.disposition=(patch.partId??row.partId)?'matched':row.cadPartNumber||row.drawingNumber?'needs_record':'needs_purpose';
        }
        if(patch.disposition==='matched' && !(Object.hasOwn(patch,'partId')?patch.partId:bom.rows.find(row=>row.rowKey===input.rowKey)?.partId))assemblyError("請先關聯有效料號",422);
        if(!Object.keys(patch).length) assemblyError("沒有可保存的草稿欄位",422);
        if(!Object.hasOwn(overrides,configuration)) Object.defineProperty(overrides,configuration,{value:Object.create(null),enumerable:true,writable:true,configurable:true});
        overrides[configuration][input.rowKey]={...(Object.hasOwn(overrides[configuration],input.rowKey)?overrides[configuration][input.rowKey]:{}),...patch};
        const difference=comparison?.changes[configuration]?.[input.rowKey];
        if (difference && ("quantity" in patch || "unit" in patch)) difference.resolved=true;
        const updated=await tx.queryOne<{draft_version:number}>(`UPDATE drawing_assembly_analysis SET overrides_json=:overrides,comparison_json=:comparison,draft_version=draft_version+1,updated_at=CURRENT_TIMESTAMP WHERE id=:id AND draft_version=:version RETURNING draft_version`,{id:analysis.id,version:Number(analysis.draft_version),overrides:JSON.stringify(overrides),comparison:comparison?JSON.stringify(comparison):null});
        if (!updated) assemblyError("BOM 草稿已更新，請重新讀取");
      }
      const projected=assemblyBomProjection(result,overrides,configuration,comparison,true)!;
      const denial=await authorizeDynamicResourceCapabilityInSnapshot(tx,verified,["part"],"view");
      const motherCandidates=denial?[]:await readAssemblyMotherCandidates(tx,work);
      if(denial) {
        projected.parentPart=null;
        projected.rows=projected.rows.map(({partId:_partId,partNumber:_partNumber,partRecordStatus:_partRecordStatus,suggestedPartId:_suggestedId,suggestedPartNumber:_suggestedNumber,...row})=>({...row,disposition:row.disposition==="excluded"?"excluded":"needs_mapping"}));
      }
      else {
        // The work view uses current status; frozen review BOMs retain their
        // captured evidence. Refresh old analysis too, without re-parsing CAD.
        const ids=[...new Set([...projected.rows.map(row=>row.partId),projected.parentPart?.partId].filter((id):id is string=>Boolean(id)))];
        const statuses=new Map<string,string>();
        const partNames=new Map<string,string>();
        for(let start=0;start<ids.length;start+=500) {
          const batch=ids.slice(start,start+500),parameters=Object.fromEntries(batch.map((value,index)=>[`p${index}`,value]));
          const rows=await tx.query<{id:string;record_status:string;part_name:string}>(`SELECT id,record_status,part_name FROM part_numbers WHERE company_id=:companyId AND id IN (${batch.map((_,index)=>`:p${index}`).join(",")})`,{companyId:work.company_id,...parameters});
          for(const row of rows) {
            statuses.set(row.id,row.record_status);
            partNames.set(row.id,row.part_name);
          }
        }
        projected.rows=projected.rows.map(row=>({...row,partRecordStatus:row.partId?statuses.get(row.partId)??null:null}));
        if (projected.parentPart?.partId) {
          projected.parentPart={...projected.parentPart,partRecordStatus:statuses.get(projected.parentPart.partId)??null,partName:partNames.get(projected.parentPart.partId)??""};
        }
      }
      return {data:{packageId:id,selectionVersion:Number(pkg.selection_version),configuration,
        previews:assemblyPreviewDescriptors(result),previewCaptureAvailable:result?.previews!==undefined,
        partAccess:!denial,
        motherCandidates,
        referenceImports:assemblyJson<ReferenceManifest>(pkg.manifest_json,null!)?.referenceImports??[],
        structure:result?.configurations.find(config=>config.name===configuration)?.structure??null,
        references:result?.configurations.find(config=>config.name===configuration)?.references??null,
        draftVersion:Number(analysis.draft_version)+(input?1:0),...projected}};
    });
  }
}

export async function assemblyDownloadResponse(pkg: Pick<AssemblyPackageRow,"status"|"storage_object_json"|"file_name"|"byte_size"|"archive_sha256">) {
  if (pkg.status !== "accepted" || !pkg.storage_object_json) assemblyError("組立包尚未安全收件", 409);
  const source = await createAssemblyStorageService().openObject(assemblyJson<AssemblyStoredObject>(pkg.storage_object_json, null!));
  return new Response(Readable.toWeb(Readable.from(source.stream())) as ReadableStream<Uint8Array>, { headers: { "content-type": "application/zip", "content-length": String(pkg.byte_size), "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(pkg.file_name)}`, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "etag": `"${pkg.archive_sha256}"` } });
}

/** Call after a validated worker result commits. No object I/O runs under a DB lock. */
export async function bindAssemblyPackageMain(input:{client:AsyncDatabaseClient;companyId:string;packageId:string;selectionVersion:number;mainEntryKey:string;confirmPrimaryReplacement?:boolean;observedBindingId?:string|null;
  requireCurrentLease?:(tx:AsyncDatabaseClient)=>Promise<void>}) {
  const {client,companyId,packageId}=input;
  const pkg=await readAssemblyPackage(client,companyId,packageId);
  if(!pkg || Number(pkg.selection_version)!==input.selectionVersion || pkg.main_entry_key!==input.mainEntryKey) assemblyError("組立包來源已改變");
  await client.transaction(tx=>requireAssemblyPackageJobAuthority(tx,pkg),{isolationLevel:"repeatable_read"});
  const manifest=assemblyJson<AssemblyArchiveManifest>(pkg.manifest_json,null!);
  const entry=manifest?.entries.find(value=>value.entryKey===input.mainEntryKey);
  if(!entry || !/\.sldasm$/iu.test(entry.relativePath)) assemblyError("主組立來源無效",422);
  const current=await client.queryOne<{id:string;source_file_asset_id:string;content_hash:string}>(`SELECT file.id,file.source_file_asset_id,asset.content_hash FROM drawing_revision_work_files binding JOIN drawing_revision_files file ON file.id=binding.file_binding_id JOIN file_assets asset ON asset.id=file.source_file_asset_id WHERE binding.work_id=:workId AND file.company_id=:companyId AND file.role='cad_3d' AND file.is_primary=1 AND file.removed_at IS NULL AND asset.deleted_at IS NULL`,{workId:pkg.work_id,companyId});
  if(current && current.id===pkg.primary_binding_id && current.source_file_asset_id===pkg.primary_asset_id && current.content_hash===entry.sha256) return {bound:true,conflict:false};
  if(current && current.content_hash!==entry.sha256 && !input.confirmPrimaryReplacement) {
    await client.transaction(async tx=>{
      const work=await new DrawingRevisionWorkAsyncRepository(tx).readWork(tx,companyId,pkg.work_id,true);
      const locked=await readAssemblyPackage(tx,companyId,packageId,{lock:true});
      if(!work || work.handling!=="owner" || !locked?.active_at || locked.superseded_at || Number(locked.selection_version)!==input.selectionVersion) assemblyError("組立包來源已改變");
      await input.requireCurrentLease?.(tx);
      await tx.execute(`UPDATE drawing_assembly_packages SET primary_conflict=1,primary_conflict_binding_id=:bindingId,updated_at=CURRENT_TIMESTAMP WHERE id=:id`,{id:packageId,bindingId:current.id});
    },{isolationLevel:"serializable"});
    return {bound:false,conflict:true};
  }
  if(current && current.content_hash!==entry.sha256 && input.confirmPrimaryReplacement &&
    (pkg.primary_conflict_binding_id!==current.id || input.observedBindingId!==undefined && input.observedBindingId!==current.id)) assemblyError("3D 主檔已改變，請重新讀取並確認切換");
  const maxBytes=getStorageUploadPolicy().maxUploadFileMb*1024*1024;
  if(entry.byteSize>maxBytes) assemblyError("包內主組立超過受控主檔上限",413);
  const storage=createAssemblyStorageService();
  const bytes=await extractAssemblyArchiveEntry(await storage.openObject(assemblyJson<AssemblyStoredObject>(pkg.storage_object_json,null!)),manifest,input.mainEntryKey,maxBytes);
  const work=await new DrawingRevisionWorkAsyncRepository(client).readWork(client,companyId,pkg.work_id);
  if(!work) assemblyError("圖面工作不存在",404);
  const {issueCanonicalWorkbenchContract}=await import("@/lib/pdm-workbench-authority-control");
  const {uploadDrawingRevisionWorkFile}=await import("@/lib/drawing-revision-work-file");
  await uploadDrawingRevisionWorkFile({client,workId:pkg.work_id,file:new File([new Uint8Array(bytes)],entry.relativePath.split("/").at(-1)!,{type:"application/octet-stream"}),
    actor:{id:pkg.created_by,principalId:pkg.initiator_principal_id,companyId,canEditNonOwned:true,permissions:{update:true}},
    context:{idempotencyKey:`assembly-primary:${packageId}:${input.selectionVersion}:${entry.sha256}`,contractToken:await issueCanonicalWorkbenchContract(client,{companyId,actorId:pkg.created_by}),expectedRowVersion:Number(work.row_version)},
    packageBinding:{packageId,selectionVersion:input.selectionVersion,mainEntryKey:input.mainEntryKey,confirmPrimaryReplacement:input.confirmPrimaryReplacement===true,expectedPrimaryBindingId:pkg.primary_conflict_binding_id},
    packageInitiator:parsePrincipalJobInitiator(pkg.initiator_authority_json)??undefined,
    validatePackageAuthority:async tx=>{const active=await readAssemblyPackage(tx,companyId,packageId);if(!active) assemblyError("組立包不存在",404);await requireAssemblyPackageJobAuthority(tx,active);await input.requireCurrentLease?.(tx);}
  });
  return {bound:true,conflict:false};
}
