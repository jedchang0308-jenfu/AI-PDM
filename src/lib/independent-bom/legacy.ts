import type { AssemblyArchiveManifest } from "@/lib/assembly-archive";
import { applyReferenceMaterials } from "@/lib/assembly-reference-material";
import { isSupportedAssemblyParserVersion } from "@/lib/assembly-parser-version";
import { assemblyJson, type AssemblyPackageRow } from "@/lib/drawing-assembly-records";
import { assemblyBomProjection, type AssemblyAnalysisResult, type AssemblyBomRow } from "@/lib/drawing-assembly-bom";
import type { BomComparison } from "@/lib/assembly-bom-comparison";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { IndependentBomService, bomHash, type BomCommandContext } from "@/lib/independent-bom/service";
import { IndependentBomCadService, bomCadCandidates } from "@/lib/independent-bom/cad-source";
import { importBomCad } from "@/lib/independent-bom/cad";
import { bomVersionLabel, parseBomLineEdits, type BomCadSource, type BomPayload } from "@/lib/independent-bom/contract";
import { decodePdmWorkbenchCursor, encodePdmWorkbenchCursor, pdmWorkbenchFilterHash } from "@/lib/pdm-workbench-cursor";

type LegacyRow = { company_id: string; source_id: string; source_version: number; source_work_id: string;
  source_package_id: string; raw_source: Record<string, unknown> | string };
export type LegacySelection = { sourceId: string; sourceVersion: number; configuration: string };
const rawProjection = `jsonb_build_object('result',analysis.result_json,'overrides',analysis.overrides_json,
  'comparison',analysis.comparison_json,'configurations',package.configurations_json,
  'selectionVersion',analysis.selection_version,'revisionId',package.revision_id,'status',analysis.status)`;
function fail(message: string, status: 400 | 403 | 404 | 409 | 422 = 422): never { throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", message, status); }
export function parseLegacySelection(input: Record<string, unknown>): LegacySelection {
  if (typeof input.sourceId !== "string" || !input.sourceId || input.sourceId.length > 200 || !Number.isSafeInteger(input.sourceVersion) || Number(input.sourceVersion) < 1 ||
    typeof input.configuration !== "string" || !input.configuration || input.configuration.length > 1024) fail("請選擇要承接的原草稿及模型組態", 400);
  return { sourceId: input.sourceId, sourceVersion: Number(input.sourceVersion), configuration: input.configuration };
}
export type BomLegacyPreview = Awaited<ReturnType<IndependentBomLegacyService["preview"]>>;
export type BomLegacyPage = Awaited<ReturnType<IndependentBomLegacyService["list"]>>;

/** Immutable capture + explicit adoption. Listing/preview never creates BOMs or
 * captures data. Ambiguous/unknown mothers stay visible as pending sources. */
export class IndependentBomLegacyService {
  constructor(readonly bom: IndependentBomService) {}
  async list(query = "", after = "", packageId?: string) {
    await new IndependentBomCadService(this.bom).requireRead();
    const filterHash = pdmWorkbenchFilterHash({ namespace: "bom-v1", filters: { purpose: "legacy-sources", query: query.trim().toLocaleLowerCase(), packageId: packageId ?? null },
      companyId: this.bom.companyId, actorId: this.bom.userId });
    let afterId = "", afterVersion = 0;
    try { if (after) { const cursor = decodePdmWorkbenchCursor(after, filterHash, process.env, 2); afterId = cursor.groupKey!; afterVersion = Number(cursor.sortValue); } }
    catch { fail("原草稿清單位置已失效，請重新查詢", 409); }
    const rows = await this.bom.tx.query<LegacyRow & { file_name: string; drawing_number: string; revision: string; created_at: string }>(`WITH sources AS (
      SELECT company_id,source_id,source_version,source_work_id,source_package_id,raw_source,created_at FROM ai_pdm_core.pdm_bom_legacy_sources
      WHERE company_id=:companyId
      UNION ALL SELECT analysis.company_id,analysis.id,analysis.draft_version,package.work_id,package.id,${rawProjection},analysis.created_at
      FROM ai_pdm_core.drawing_assembly_analysis analysis JOIN ai_pdm_core.drawing_assembly_packages package ON package.id=analysis.package_id AND package.company_id=analysis.company_id
      WHERE analysis.company_id=:companyId AND NOT EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_legacy_sources captured
        WHERE captured.company_id=analysis.company_id AND captured.source_id=analysis.id AND captured.source_version=analysis.draft_version)
        AND (analysis.overrides_json::jsonb <> '{}'::jsonb OR analysis.comparison_json IS NOT NULL)
    ) SELECT sources.*,package.file_name,drawing.drawing_number,revision.revision
      FROM sources JOIN ai_pdm_core.drawing_assembly_packages package ON package.company_id=sources.company_id AND package.id=sources.source_package_id
      JOIN ai_pdm_core.drawing_revisions revision ON revision.company_id=sources.company_id AND revision.id=sources.raw_source->>'revisionId'
      JOIN ai_pdm_core.drawings drawing ON drawing.company_id=revision.company_id AND drawing.id=revision.drawing_id
      WHERE (:packageId::text IS NULL OR sources.source_package_id=:packageId)
        AND (lower(package.file_name) LIKE :query OR lower(drawing.drawing_number) LIKE :query)
        AND (:afterId='' OR sources.source_id>:afterId OR (sources.source_id=:afterId AND sources.source_version<:afterVersion))
      ORDER BY sources.source_id,sources.source_version DESC LIMIT 41`,
    { companyId: this.bom.companyId, packageId: packageId ?? null, query: `%${query.trim().toLocaleLowerCase()}%`, afterId, afterVersion });
    const visible = rows.slice(0, 40), ids = [...new Set(visible.map(row => row.source_id))];
    const adoptions = ids.length ? await this.bom.tx.query<{ source_id: string; source_version: number; configuration: string; bom_id: string; work_id: string }>(
      `SELECT source_id,source_version,configuration,bom_id,work_id FROM ai_pdm_core.pdm_bom_legacy_adoptions WHERE company_id=:companyId AND source_id=ANY(:ids::text[])`,
      { companyId: this.bom.companyId, ids }) : [];
    const sources = visible.map(row => {
      const raw = assemblyJson<Record<string, unknown>>(row.raw_source, {}), result = assemblyJson<AssemblyAnalysisResult | null>(raw.result, null);
      const savedConfigurations = assemblyJson<unknown>(raw.configurations, []);
      const configurations = Array.isArray(savedConfigurations) && savedConfigurations.length ? savedConfigurations.filter((value): value is string => typeof value === "string") :
        Array.isArray(result?.configurations) ? result.configurations.map(config => config.name) : [];
      return { sourceId: row.source_id, sourceVersion: Number(row.source_version), packageId: row.source_package_id, workId: row.source_work_id,
        fileName: row.file_name, drawingNumber: row.drawing_number, revisionLabel: row.revision, status: String(raw.status ?? "unknown"),
        configurations: configurations.map(configuration => ({ name: configuration,
          adoption: adoptions.find(adoption => adoption.source_id === row.source_id && Number(adoption.source_version) === Number(row.source_version) && adoption.configuration === configuration) ?? null })) };
    });
    const last = visible.at(-1);
    return { sources, nextCursor: rows.length > 40 && last ? encodePdmWorkbenchCursor({ version: 2, filterHash,
      updatedAt: new Date(last.created_at).toISOString(), rowKey: `${last.source_id}:${last.source_version}`, sortValue: String(last.source_version), groupKey: last.source_id }) : null };
  }
  async source(selection: LegacySelection) {
    await new IndependentBomCadService(this.bom).requireRead();
    const params = { companyId: this.bom.companyId, sourceId: selection.sourceId, sourceVersion: selection.sourceVersion };
    const captured = await this.bom.tx.queryOne<LegacyRow>(`SELECT * FROM ai_pdm_core.pdm_bom_legacy_sources
      WHERE company_id=:companyId AND source_id=:sourceId AND source_version=:sourceVersion`, params);
    const row = captured ?? await this.bom.tx.queryOne<LegacyRow>(`SELECT analysis.company_id,analysis.id AS source_id,analysis.draft_version AS source_version,
      package.work_id AS source_work_id,package.id AS source_package_id,${rawProjection} AS raw_source
      FROM ai_pdm_core.drawing_assembly_analysis analysis JOIN ai_pdm_core.drawing_assembly_packages package
        ON package.id=analysis.package_id AND package.company_id=analysis.company_id
      WHERE analysis.company_id=:companyId AND analysis.id=:sourceId AND analysis.draft_version=:sourceVersion`, params);
    if (!row) fail("找不到原草稿；來源已更新時請重新選擇", 404);
    return { ...row, source_version: Number(row.source_version), raw_source: assemblyJson<Record<string, unknown>>(row.raw_source, {}), captured: Boolean(captured) };
  }
  async preview(selection: LegacySelection) {
    const row = await this.source(selection), raw = row.raw_source;
    const result = assemblyJson<AssemblyAnalysisResult | null>(raw.result, null);
    const overrides = assemblyJson<Record<string, Record<string, Partial<AssemblyBomRow>>>>(raw.overrides, {});
    const comparison = assemblyJson<BomComparison | null>(raw.comparison, null);
    if (!result || !Array.isArray(result.configurations) || !isSupportedAssemblyParserVersion(result.parserVersion)) fail("原草稿尚未完成可承接的解析；原始記錄仍保留", 409);
    const pkg = await this.bom.tx.queryOne<AssemblyPackageRow>(`SELECT * FROM ai_pdm_core.drawing_assembly_packages
      WHERE company_id=:companyId AND id=:packageId`, { companyId: this.bom.companyId, packageId: row.source_package_id });
    const manifest = assemblyJson<AssemblyArchiveManifest | null>(pkg?.manifest_json, null);
    if (!pkg || pkg.status !== "accepted" || !manifest || manifest.sha256 !== pkg.archive_sha256 || !result.mainEntryKey ||
      !manifest.entries.some(entry => entry.entryKey === result.mainEntryKey)) fail("原組立來源暫時無法核對；原始記錄仍保留", 409);
    const live = !row.captured && pkg.active_at && !pkg.superseded_at && Number(raw.selectionVersion) === Number(pkg.selection_version);
    const resolved = live ? await applyReferenceMaterials(this.bom.tx, pkg, result, selection.configuration) : result;
    const base = assemblyBomProjection(resolved, {}, selection.configuration, null, true);
    const edited = assemblyBomProjection(resolved, overrides, selection.configuration, comparison, true);
    if (!base || !edited) fail("原草稿沒有這個模型組態", 404);
    const revisionId = typeof raw.revisionId === "string" ? raw.revisionId : pkg.revision_id;
    const revision = await this.bom.tx.queryOne<{ drawing_id: string; revision: string }>(`SELECT drawing_id,revision FROM ai_pdm_core.drawing_revisions
      WHERE company_id=:companyId AND id=:revisionId`, { companyId: this.bom.companyId, revisionId });
    if (!revision) fail("找不到原草稿的圖號版次", 404);
    const source: BomCadSource = { packageId: pkg.id, analysisId: row.source_id, workId: row.source_work_id, drawingId: revision.drawing_id,
      revisionId, revisionLabel: revision.revision, configuration: selection.configuration, selectionVersion: Number(raw.selectionVersion), draftVersion: row.source_version,
      archiveSha256: pkg.archive_sha256!, analysisDigest: bomHash(result), mainEntryKey: result.mainEntryKey,
      candidates: bomCadCandidates(base.rows, manifest), legacy: { sourceId: row.source_id, sourceVersion: row.source_version, contentHash: bomHash(raw) } };
    const editedCandidates = bomCadCandidates(edited.rows, manifest), byRow = new Map(base.rows.map((value, index) => [value.rowKey, source.candidates[index]]));
    source.reviewRequired = Object.entries(comparison?.changes?.[selection.configuration] ?? {}).flatMap(([key, change]) => {
      const candidate = byRow.get(key);
      if (!candidate || change.resolved || change.reason === "manual_retained") return [];
      return [{ key: candidate.key, before: { ...candidate, quantity: change.previousCadQuantity }, fields: ["quantity", "unit"] as const,
        reason: "原草稿的來源用量仍待核對", previousManual: { quantity: change.previousQuantity, unit: change.previousUnit ?? candidate.unit } }];
    }).map(value => ({ ...value, fields: [...value.fields] }));
    const motherId = typeof edited.parentPart?.partId === "string" ? edited.parentPart.partId : null;
    const mother = motherId ? (await this.bom.parts([motherId])).get(motherId) ?? null : null;
    const adoption = await this.adoption(selection);
    return { selection, source, lines: editedCandidates, mother, captured: row.captured, adoption,
      sourceToken: bomHash({ selection, raw, archiveSha256: pkg.archive_sha256, source }) };
  }
  async adoption(selection: LegacySelection) {
    return this.bom.tx.queryOne<{ bom_id: string; work_id: string }>(`SELECT bom_id,work_id FROM ai_pdm_core.pdm_bom_legacy_adoptions
      WHERE company_id=:companyId AND source_id=:sourceId AND source_version=:sourceVersion AND configuration=:configuration`,
    { companyId: this.bom.companyId, ...selection });
  }
  async adopt(selection: LegacySelection, motherPartId: string, sourceToken: string, context: BomCommandContext) {
    await this.bom.require("numbering.workspace.create", "edit");
    return this.bom.command("legacy.adopt", { ...selection, motherPartId, sourceToken }, context, async () => {
      const previous = await this.adoption(selection);
      if (previous) { await this.bom.master(previous.bom_id); return { bomId: previous.bom_id, workId: previous.work_id, existing: true }; }
      const preview = await this.preview(selection);
      if (preview.sourceToken !== sourceToken) fail("原草稿已更新，請重新核對；目前 BOM 未被改寫", 409);
      const raw = await this.source(selection);
      await this.bom.tx.execute(`INSERT INTO ai_pdm_core.pdm_bom_legacy_sources(company_id,source_id,source_version,source_work_id,source_package_id,raw_source)
        VALUES(:companyId,:sourceId,:sourceVersion,:sourceWorkId,:sourcePackageId,:raw) ON CONFLICT DO NOTHING`,
      { companyId: this.bom.companyId, ...selection, sourceWorkId: raw.source_work_id, sourcePackageId: raw.source_package_id, raw: JSON.stringify(raw.raw_source) });
      const created = await this.bom.create(motherPartId, { idempotencyKey: bomHash(["legacy-create", context.idempotencyKey]), correlationId: context.correlationId });
      if ("existing" in created && created.existing || !("workId" in created) || !created.workId) fail("這個母件已有 BOM，請先開啟核對；原草稿仍保留在待承接來源", 409);
      const work = await this.bom.work(created.bomId, created.workId, true), mother = (await this.bom.parts([motherPartId])).get(motherPartId)!;
      let payload: BomPayload = importBomCad({ version: 1, mother, lines: [], source: null, sourceDecisions: [], noChildrenConfirmed: false },
        preview.source, preview.source.candidates.map(candidate => candidate.key), key => bomHash(["legacy-line", selection, key]));
      const edits = new Map(preview.lines.map(line => [line.key, line]));
      const legacyLines = payload.lines.map(line => {
        const edit = edits.get(line.sourceKey!)!;
        return { ...line, partId: edit.partId, number: edit.number, name: edit.name, partStatus: edit.partStatus,
          quantity: edit.quantity, unit: edit.unit, included: edit.included };
      });
      try { payload = { ...payload, lines: parseBomLineEdits(legacyLines) }; }
      catch { fail("原草稿的用量或階層需要人工核對；原始記錄仍保留"); }
      payload = await this.bom.hydrate(payload);
      const rowVersion = await this.bom.setWork(work, { payload });
      const inserted = await this.bom.tx.query(`INSERT INTO ai_pdm_core.pdm_bom_legacy_adoptions
        (company_id,source_id,source_version,configuration,bom_id,work_id,adopted_by)
        VALUES(:companyId,:sourceId,:sourceVersion,:configuration,:bomId,:workId,:actorId) ON CONFLICT DO NOTHING RETURNING work_id`,
      { companyId: this.bom.companyId, ...selection, bomId: created.bomId, workId: created.workId, actorId: this.bom.userId });
      if (!inserted.length) fail("原草稿已由其他人承接，請重新開啟來源確認", 409);
      await this.bom.event(created.bomId, "adopted_legacy", { workId: created.workId }, { ...selection, sourceToken, rowVersion });
      return { bomId: created.bomId, workId: created.workId, label: bomVersionLabel(Number(work.major), Number(work.minor)), rowVersion };
    });
  }
}
