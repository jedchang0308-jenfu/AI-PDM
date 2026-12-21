import { assemblyJson, readAssemblyAnalysis, readAssemblyPackage } from "@/lib/drawing-assembly-records";
import { CanonicalWorkbenchError } from "@/lib/pdm-canonical-workbench-contract";
import { authorizeDynamicResourceCapabilityInSnapshot } from "@/lib/principal-resource-capability";
import { IndependentBomCadService, type BomCadSelection } from "@/lib/independent-bom/cad-source";
import { IndependentBomLegacyService, type LegacySelection } from "@/lib/independent-bom/legacy";
import { bomHash, IndependentBomService, type BomMasterRow } from "@/lib/independent-bom/service";
import { importBomCad } from "./cad";
import type { BomPayload } from "./contract";

/** Secondary assembly entry. Read/search never creates a BOM or a draft, and
 * the owning drawing work's editable state is deliberately not consulted. */
export class IndependentBomAssemblyEntry {
  constructor(readonly bom: IndependentBomService) {}
  async read(selection: BomCadSelection, additionalMotherId?: string, lock = false) {
    const cad = new IndependentBomCadService(this.bom);
    await cad.requireRead();
    const pkg = await readAssemblyPackage(this.bom.tx, this.bom.companyId, selection.packageId, { lock });
    if (!pkg || pkg.status !== "accepted") throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "找不到組立來源", 404);
    const revision = await this.bom.tx.queryOne<{ drawing_id: string; revision: string }>(`SELECT drawing_id,revision FROM ai_pdm_core.drawing_revisions
      WHERE company_id=:companyId AND id=:revisionId`, { companyId: this.bom.companyId, revisionId: pkg.revision_id });
    if (!revision) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "找不到來源圖版", 404);
    const analysis = await readAssemblyAnalysis(this.bom.tx, pkg);
    const result = assemblyJson<{ status?: string; configurations?: { name: string }[] } | null>(analysis?.result_json, null);
    const configurations = [...new Set([...assemblyJson<string[]>(pkg.configurations_json, []),
      ...(result?.configurations?.map(config => config.name) ?? [])])];
    const configuration = selection.configuration || configurations[0];
    if (!configuration || !configurations.includes(configuration)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "來源沒有這個模型組態", 404);
    selection = { packageId: pkg.id, configuration };
    const edits = assemblyJson<Record<string, Record<string, unknown>>>(analysis?.overrides_json, {})[selection.configuration] ?? {};
    const changes = assemblyJson<{ changes?: Record<string, Record<string, unknown>> }>(analysis?.comparison_json, {}).changes?.[selection.configuration] ?? {};
    const legacySelection: LegacySelection | null = analysis && (Object.keys(edits).length > 0 || Object.keys(changes).length > 0) ?
      { sourceId: analysis.id, sourceVersion: Number(analysis.draft_version), configuration: selection.configuration } : null;
    const adopted = legacySelection ? await new IndependentBomLegacyService(this.bom).adoption(legacySelection) : null;
    const explicitMother = edits.$mother && typeof edits.$mother === "object" ? (edits.$mother as { partId?: unknown }).partId : null;
    const linked = await this.bom.tx.query<{ id: string }>(`SELECT DISTINCT part.id FROM ai_pdm_core.drawing_revisions revision
      JOIN ai_pdm_core.drawings drawing ON drawing.company_id=revision.company_id AND drawing.id=revision.drawing_id
      JOIN ai_pdm_core.drawing_part_links link ON link.drawing_number_id=drawing.formal_drawing_number_id AND link.link_type='primary_manufacturing'
      JOIN ai_pdm_core.part_numbers part ON part.company_id=drawing.company_id AND part.id=link.part_number_id
      WHERE revision.company_id=:companyId AND revision.id=:revisionId AND part.record_status NOT IN ('Obsolete','Merged','Cancelled')`,
    { companyId: this.bom.companyId, revisionId: pkg.revision_id });
    const known = await this.bom.tx.query<{ id: string }>(`SELECT bom.mother_part_id AS id FROM ai_pdm_core.pdm_boms bom WHERE bom.company_id=:companyId AND
      (EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_works work WHERE work.company_id=bom.company_id AND work.bom_id=bom.id AND
        work.payload->'source'->>'drawingId'=:drawingId AND work.payload->'source'->>'configuration'=:configuration)
       OR EXISTS(SELECT 1 FROM ai_pdm_core.pdm_bom_revisions revision WHERE revision.company_id=bom.company_id AND revision.bom_id=bom.id AND
        revision.payload->'source'->>'drawingId'=:drawingId AND revision.payload->'source'->>'configuration'=:configuration))`,
    { companyId: this.bom.companyId, drawingId: revision.drawing_id, configuration: selection.configuration });
    const ids = [...new Set([...linked.map(row => row.id), ...known.map(row => row.id), ...(typeof explicitMother === "string" ? [explicitMother] : []), ...(additionalMotherId ? [additionalMotherId] : [])])];
    const parts = await this.bom.parts(ids);
    const eligible = [...parts.values()].filter(part => !["Obsolete", "Merged", "Cancelled"].includes(part.status));
    const eligibleIds = new Set(eligible.map(part => part.partId));
    if (additionalMotherId && !eligibleIds.has(additionalMotherId)) throw new CanonicalWorkbenchError("WORKBENCH_BAD_REQUEST", "找不到可選擇的母件料號", 404);
    const masters = ids.length ? await this.bom.tx.query<BomMasterRow>(`SELECT bom.id,bom.mother_part_id,part.part_number,part.part_name,part.record_status
      FROM ai_pdm_core.pdm_boms bom JOIN ai_pdm_core.part_numbers part ON part.company_id=bom.company_id AND part.id=bom.mother_part_id
      WHERE bom.company_id=:companyId AND bom.mother_part_id=ANY(:ids::text[])`, { companyId: this.bom.companyId, ids }) : [];
    const groups = await this.bom.groups(masters);
    const suggestedMotherId = typeof explicitMother === "string"
      ? eligibleIds.has(explicitMother) ? explicitMother : null
      : linked.length === 1 && eligibleIds.has(linked[0].id) ? linked[0].id : null;
    const motherBasis = suggestedMotherId ? explicitMother ? "manual" as const : "unique_manufacturing" as const : null;
    const rights = await this.bom.rights();
    if ((rights.create || rights.edit) && await authorizeDynamicResourceCapabilityInSnapshot(this.bom.tx, this.bom.actor, ["part"], "edit")) {
      rights.create = rights.edit = false;
    }
    const sourceReady = Boolean(pkg.active_at && !pkg.superseded_at && analysis && ["complete","needs_input"].includes(analysis.status) &&
      result && result.status !== "blocked" && result.configurations?.some(config => config.name === configuration) &&
      assemblyJson<string[]>(pkg.configurations_json, []).includes(configuration));
    const mother = parts.get(additionalMotherId || suggestedMotherId || "");
    const existing = groups.find(group => group.mother.partId === mother?.partId);
    const editing = existing?.rows.find(row => row.selector.kind === "work" && !row.readonly);
    const sameSource = editing ? await this.bom.tx.queryOne<{ id: string }>(`SELECT id FROM ai_pdm_core.pdm_bom_works
      WHERE company_id=:companyId AND id=:workId AND payload->'source'->>'packageId'=:packageId
        AND payload->'source'->>'configuration'=:configuration`,
    { companyId: this.bom.companyId, workId: editing.selector.id, packageId: pkg.id, configuration }) : null;
    let initial: { preview?: BomPayload; sourceToken?: string } = {};
    if (sourceReady && mother && !existing?.rows.length && (!legacySelection || adopted) && rights.create && rights.edit) {
      const source = await cad.project(selection, pkg, analysis, revision);
      const empty: BomPayload = { version: 1, mother, lines: [], source: null, sourceDecisions: [], noChildrenConfirmed: false };
      const preview = await this.bom.hydrate(importBomCad(empty, source, source.candidates.map(row => row.key), key => `cad:${key}`));
      initial = { preview, sourceToken: bomHash({ preview, suggestedMotherId, motherBasis, masterId: existing?.bomId ?? null }) };
    }
    return { selection, configurations, revisionLabel: revision.revision, drawingId: revision.drawing_id,
      mothers: eligible.sort((a, b) => a.number.localeCompare(b.number)).map(part =>
        ({ part, bom: groups.find(group => group.mother.partId === part.partId) ?? null })),
      suggestedMotherId, motherBasis, ...(sameSource ? { suggestedWorkId: sameSource.id } : {}),
      legacySelection: adopted ? null : legacySelection,
      sourceReady, rights, ...initial };
  }
}
export type BomAssemblyEntryView = Awaited<ReturnType<IndependentBomAssemblyEntry["read"]>>;
