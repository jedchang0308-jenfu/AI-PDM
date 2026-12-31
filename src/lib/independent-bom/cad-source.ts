import { randomUUID } from "node:crypto";
import { applyReferenceMaterials } from "@/lib/assembly-reference-material";
import type { AssemblyArchiveManifest } from "@/lib/assembly-archive";
import { isSupportedAssemblyParserVersion } from "@/lib/assembly-parser-version";
import { assemblyBomProjection, type AssemblyAnalysisResult, type AssemblyBomRow } from "@/lib/drawing-assembly-bom";
import { assemblyJson, type AssemblyPackageRow, type AssemblyAnalysisRow } from "@/lib/drawing-assembly-records";
import { drawingWorkReadPermissions } from "@/lib/drawing-work-read-permissions";
import { authorizeDynamicResourceCapabilityInSnapshot } from "@/lib/principal-resource-capability";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { decodePdmWorkbenchCursor, encodePdmWorkbenchCursor, pdmWorkbenchFilterHash } from "@/lib/pdm-workbench-cursor";
import { IndependentBomService, bomHash, type BomCommandContext } from "@/lib/independent-bom/service";
import type { BomCadCandidate, BomCadSource, BomPayload } from "@/lib/independent-bom/contract";
import { compareBomCad, importBomCad, planBomCadImport, resolveBomCad, restoreBomCadManualQuantity, type BomCadResolution } from "@/lib/independent-bom/cad";

export type BomCadSelection = { packageId: string; configuration: string };
function fail(message: string, status: 403 | 404 | 409 | 422 = 422): never {
  throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", message, status);
}
export function parseBomCadSelection(value: unknown): BomCadSelection {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("請選擇 CAD 來源及模型組態");
  const row = value as Record<string, unknown>;
  if (typeof row.packageId !== "string" || !row.packageId || row.packageId.length > 200 ||
    typeof row.configuration !== "string" || !row.configuration || row.configuration.length > 1024) fail("請選擇 CAD 來源及模型組態");
  return { packageId: row.packageId, configuration: row.configuration };
}

/** Native projection already supplies per-direct-parent quantities. Stable keys
 * describe placement/file/configuration, deliberately excluding archive, quantity
 * and part mapping so a new archive can be reviewed against the old BOM. */
export function bomCadCandidates(rows: readonly AssemblyBomRow[], manifest: AssemblyArchiveManifest): BomCadCandidate[] {
  if (rows.length > 10000 || new Set(rows.map(row => row.rowKey)).size !== rows.length) fail("CAD 用料結構無法辨識，請重新分析組立結構");
  const all = new Map(rows.map(row => [row.rowKey, row])), keys = new Map<string, string>();
  const paths = new Map(manifest.entries.map(entry => [entry.entryKey, entry.windowsKey]));
  const local = (row: AssemblyBomRow) => [row.entryKey ? paths.get(row.entryKey) ?? row.entryKey : row.componentName ?? row.reference ?? row.occurrenceKey,
    row.configuration];
  const placement = (row: AssemblyBomRow) => String(row.occurrenceKey ?? row.occurrencePath ?? row.rowKey).replace(/^[^/]*\//u, "");
  const siblings = new Map<string, AssemblyBomRow[]>();
  for (const row of rows) {
    const group = JSON.stringify([all.has(row.parentKey ?? "") ? row.parentKey : null, local(row)]);
    const values = siblings.get(group) ?? []; values.push(row); siblings.set(group, values);
  }
  const keyFor = (row: AssemblyBomRow, seen = new Set<string>()): string => {
    if (keys.has(row.rowKey)) return keys.get(row.rowKey)!;
    if (seen.has(row.rowKey) || seen.size > 256) fail("CAD 用料結構存在循環");
    const parent = all.get(row.parentKey ?? ""), next = new Set(seen); next.add(row.rowKey);
    const parentKey = parent ? keyFor(parent, next) : null;
    const group = siblings.get(JSON.stringify([parent?.rowKey ?? null, local(row)]))!;
    const key = bomHash(["bom-cad-placement-v1", parentKey, local(row), group.length > 1 ? placement(row) : null]);
    keys.set(row.rowKey, key); return key;
  };
  const candidates = rows.map((row): BomCadCandidate => {
    const parent = all.get(row.parentKey ?? "");
    const evidence = row.sourceEvidence as Record<string, unknown> | undefined;
    const kind = evidence?.sourceKind;
    const confirmed = evidence?.matchBasis === "confirmed_reference" && row.partId && row.disposition === "matched";
    return { key: keyFor(row), parentKey: parent ? keyFor(parent) : null, partId: row.partId ?? null,
      ...(confirmed ? { matchBasis: "confirmed_reference",
        ...(kind === "drawing" || kind === "part_attachment" || kind === "shared_model" ? { sourceKind: kind } : {}) } : {}),
      number: row.partNumber ?? null, name: String(row.componentName ?? row.reference ?? (row.entryKey ? paths.get(row.entryKey) : "") ?? "未指定料號"),
      partStatus: row.partRecordStatus ?? null, quantity: row.quantity, unit: row.unit ?? "",
      included: typeof row.includedInBom === "boolean" ? row.includedInBom : row.includedInBom === null ? null : row.disposition === "excluded" ? false : true };
  });
  if (new Set(candidates.map(row => row.key)).size !== candidates.length) fail("CAD 用料位置無法唯一對應，請重新分析組立結構");
  return candidates;
}

/** Uses the BOM transaction and current actor permissions. A closed drawing work
 * remains a valid fixed source; it never grants BOM edit authority. */
export class IndependentBomCadService {
  constructor(readonly bom: IndependentBomService) {}
  async requireRead() {
    await this.bom.require("numbering.workspace.view");
    await drawingWorkReadPermissions(this.bom.tx, this.bom.actor);
    if (await authorizeDynamicResourceCapabilityInSnapshot(this.bom.tx, this.bom.actor, ["drawing", "model"], "view")) fail("沒有 CAD 圖檔的查閱權限", 403);
  }
  async list(query = "", after = "") {
    await this.requireRead();
    const filterHash = pdmWorkbenchFilterHash({ namespace: "bom-v1", filters: { purpose: "cad-sources", query: query.trim().toLocaleLowerCase() },
      companyId: this.bom.companyId, actorId: this.bom.userId });
    let afterId = "";
    try { if (after) afterId = decodePdmWorkbenchCursor(after, filterHash, process.env, 2).rowKey; }
    catch { fail("CAD 來源清單位置已失效，請重新查詢", 409); }
    const rows = await this.bom.tx.query<{ id: string; work_id: string; file_name: string; revision_id: string; revision: string;
      drawing_number: string; configurations_json: string; status: string; created_at: string | Date }>(`SELECT pkg.id,pkg.work_id,pkg.file_name,pkg.revision_id,
      pkg.configurations_json,pkg.created_at,revision.revision,drawing.drawing_number,COALESCE(analysis.status,'queued') AS status
      FROM ai_pdm_core.drawing_assembly_packages pkg
      JOIN ai_pdm_core.drawing_revisions revision ON revision.id=pkg.revision_id AND revision.company_id=pkg.company_id
      JOIN ai_pdm_core.drawings drawing ON drawing.id=revision.drawing_id AND drawing.company_id=pkg.company_id
      LEFT JOIN ai_pdm_core.drawing_assembly_analysis analysis ON analysis.company_id=pkg.company_id AND analysis.package_id=pkg.id AND analysis.selection_version=pkg.selection_version
      WHERE pkg.company_id=:companyId AND pkg.status='accepted' AND pkg.active_at IS NOT NULL AND pkg.superseded_at IS NULL
        AND pkg.id>:afterId AND (lower(drawing.drawing_number) LIKE :query OR lower(pkg.file_name) LIKE :query)
      ORDER BY pkg.id LIMIT 41`, { companyId: this.bom.companyId, afterId, query: `%${query.trim().toLocaleLowerCase()}%` });
    const last = rows.slice(0, 40).at(-1);
    return { sources: rows.slice(0, 40).map(row => ({ packageId: row.id, workId: row.work_id, drawingNumber: row.drawing_number,
      fileName: row.file_name, revisionId: row.revision_id, revisionLabel: row.revision, configurations: assemblyJson<string[]>(row.configurations_json, []), status: row.status })),
      nextCursor: rows.length > 40 && last ? encodePdmWorkbenchCursor({ version: 2, filterHash, updatedAt: new Date(last.created_at).toISOString(),
        sortValue: last.id, rowKey: last.id, groupKey: last.id }) : null };
  }
  async load(selection: BomCadSelection, lock = false): Promise<BomCadSource> {
    await this.requireRead();
    const pkg = await this.bom.tx.queryOne<AssemblyPackageRow>(`SELECT * FROM ai_pdm_core.drawing_assembly_packages
      WHERE company_id=:companyId AND id=:packageId${lock ? " FOR SHARE" : ""}`,
    { companyId: this.bom.companyId, packageId: selection.packageId });
    if (!pkg || pkg.status !== "accepted") fail("找不到可用的 CAD 來源", 404);
    const configs = assemblyJson<string[]>(pkg.configurations_json, []);
    if (!configs.includes(selection.configuration)) fail("這個 CAD 來源已沒有選定的模型組態，請重新選擇", 409);
    const analysis = await this.bom.tx.queryOne<AssemblyAnalysisRow>(`SELECT * FROM ai_pdm_core.drawing_assembly_analysis
      WHERE company_id=:companyId AND package_id=:packageId AND selection_version=:selectionVersion${lock ? " FOR SHARE" : ""}`,
    { companyId: this.bom.companyId, packageId: pkg.id, selectionVersion: Number(pkg.selection_version) });
    const revision = await this.bom.tx.queryOne<{ drawing_id: string; revision: string }>(`SELECT drawing_id,revision FROM ai_pdm_core.drawing_revisions
      WHERE company_id=:companyId AND id=:revisionId`, { companyId: this.bom.companyId, revisionId: pkg.revision_id });
    if (!revision) fail("找不到 CAD 來源的圖號版次", 404);
    return this.project(selection, pkg, analysis, revision);
  }
  /** Both callers have already authorized the same company-scoped CAD snapshot. */
  async project(selection: BomCadSelection, pkg: AssemblyPackageRow, analysis: AssemblyAnalysisRow | null | undefined,
    revision: { drawing_id: string; revision: string }): Promise<BomCadSource> {
    const result = assemblyJson<AssemblyAnalysisResult | null>(analysis?.result_json, null);
    if (!analysis || !["complete", "needs_input"].includes(analysis.status) || !result || result.status === "blocked" ||
      !isSupportedAssemblyParserVersion(result.parserVersion) || !analysis.result_digest || result.mainEntryKey !== pkg.main_entry_key) fail("CAD 來源尚未完成可用解析，請先處理來源狀態", 409);
    const resolved = pkg.active_at && !pkg.superseded_at
      ? await applyReferenceMaterials(this.bom.tx, pkg, result, selection.configuration) : result;
    const projected = assemblyBomProjection(resolved, {}, selection.configuration, null, true);
    const manifest = assemblyJson<AssemblyArchiveManifest | null>(pkg.manifest_json, null);
    if (!projected || !manifest || manifest.sha256 !== pkg.archive_sha256 || !pkg.main_entry_key) fail("CAD 來源內容不一致，請重新分析組立結構", 409);
    return { packageId: pkg.id, workId: pkg.work_id, analysisId: analysis.id, drawingId: revision.drawing_id,
      revisionId: pkg.revision_id, revisionLabel: revision.revision, configuration: selection.configuration,
      selectionVersion: Number(pkg.selection_version), draftVersion: Number(analysis.draft_version), archiveSha256: pkg.archive_sha256!,
      analysisDigest: analysis.result_digest, mainEntryKey: pkg.main_entry_key,
      candidates: bomCadCandidates(projected.rows, manifest) };
  }
  async latest(source: BomCadSource, lock = false) {
    await this.requireRead();
    const pkg = source.workId ? await this.bom.tx.queryOne<{ id: string }>(`SELECT id FROM ai_pdm_core.drawing_assembly_packages
      WHERE company_id=:companyId AND work_id=:workId AND active_at IS NOT NULL AND superseded_at IS NULL${lock ? " FOR SHARE" : ""}`,
    { companyId: this.bom.companyId, workId: source.workId }) : null;
    return this.load({ packageId: pkg?.id ?? source.packageId, configuration: source.configuration }, lock);
  }
  async preview(bomId: string, workId: string, selection?: BomCadSelection) {
    await this.bom.require("numbering.workspace.view"); await this.bom.master(bomId);
    const work = await this.bom.work(bomId, workId);
    const source = work.payload.source ? await this.latest(work.payload.source) : selection ? await this.load(selection) : null;
    if (!source) fail("請先選擇 CAD 來源");
    return { source, sourceToken: bomHash(source), rowVersion: Number(work.row_version),
      differences: work.payload.source ? compareBomCad(work.payload, source) : [],
      importChoices: work.payload.source ? [] : planBomCadImport(work.payload, source) };
  }
  async apply(bomId: string, workId: string, input: { source?: BomCadSelection; sourceToken: string; selectedKeys?: string[]; resolutions?: BomCadResolution[] }, context: BomCommandContext) {
    await this.bom.require("numbering.workspace.update", "edit");
    return this.bom.command("cad.apply", { bomId, workId, version: context.expectedRowVersion, ...input }, context, async () => {
      const work = await this.bom.editable(bomId, workId, context);
      const source = work.payload.source ? await this.latest(work.payload.source, true) : input.source ? await this.load(input.source, true) : null;
      if (!source || bomHash(source) !== input.sourceToken) fail("CAD 來源已變更，請重新核對差異；目前用料未被改寫", 409);
      if (work.payload.source && !input.resolutions?.length) fail("請先選擇至少一筆差異的處理方式");
      let payload: BomPayload;
      try {
        payload = work.payload.source ? resolveBomCad(work.payload, source, input.resolutions ?? [], () => randomUUID()) :
          importBomCad(work.payload, source, input.selectedKeys ?? [], () => randomUUID());
      } catch { fail("請重新選擇要採用或保留的 CAD 用料"); }
      payload = await this.bom.hydrate(payload);
      const rowVersion = await this.bom.setWork(work, { payload });
      await this.bom.event(bomId, "reconciled_cad", { workId }, { rowVersion, sourceToken: input.sourceToken,
        selectedKeys: input.selectedKeys, resolutions: input.resolutions });
      return { bomId, workId, rowVersion, payload };
    });
  }
  async restoreQuantity(bomId: string, workId: string, sourceKey: string, context: BomCommandContext) {
    await this.bom.require("numbering.workspace.update", "edit");
    return this.bom.command("cad.restore", { bomId, workId, sourceKey, version: context.expectedRowVersion }, context, async () => {
      const work = await this.bom.editable(bomId, workId, context);
      let payload: BomPayload;
      try { payload = restoreBomCadManualQuantity(work.payload, sourceKey); } catch { fail("這筆用料沒有可恢復的前次人工用量"); }
      const rowVersion = await this.bom.setWork(work, { payload });
      await this.bom.event(bomId, "restored_manual_quantity", { workId }, { sourceKey, rowVersion });
      return { bomId, workId, rowVersion, payload };
    });
  }
}
