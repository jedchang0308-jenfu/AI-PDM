import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { AssemblyArchiveManifest } from "@/lib/assembly-archive";
import { assemblyJson, readAssemblyAnalysis, readAssemblyPackage, type AssemblyPackageRow, type AssemblyAnalysisRow } from "@/lib/drawing-assembly-records";
import { normalizeAssemblyQuantity, type AssemblyAnalysisResult, type AssemblyBomRow } from "@/lib/drawing-assembly-bom";

type Source = { analysisId: string; packageId: string; draftVersion: number };
export type BomQuantityChange = {
  previousCadQuantity: string | null;
  previousQuantity: string | null;
  previousUnit: string | null;
  reason: "cad_changed" | "manual_retained" | "needs_review";
  resolved?: boolean;
};
export type BomComparison = {
  version: 1;
  source: Source | null;
  changes: Record<string, Record<string, BomQuantityChange>>;
};
type Overrides = Record<string, Record<string, Partial<AssemblyBomRow>>>;

function identity(row: AssemblyBomRow, config: string, paths: ReadonlyMap<string,string>, main: string | null) {
  if (row.virtual || !row.entryKey || !row.occurrenceKey?.includes("/") || !main) return null;
  const entry = paths.get(row.entryKey);
  const root = paths.get(main);
  if (!entry || !root) return null;
  // IDs along the original CAD instance chain preserve placement even when BOM
  // promotion changes the displayed parent. An aggregate is matched per parent.
  const occurrence = row.occurrenceKey.slice(row.occurrenceKey.indexOf("/"));
  const aggregated = Array.isArray(row.occurrences) && row.occurrences.length > 0;
  const placement = aggregated ? occurrence.slice(0, occurrence.lastIndexOf("/")) : occurrence;
  return JSON.stringify([root, config, placement, entry, row.configuration, aggregated]);
}

function placement(row: AssemblyBomRow) {
  return row.occurrenceKey?.includes("/") ? row.occurrenceKey.slice(row.occurrenceKey.indexOf("/")) : null;
}

function quantity(value: string | null) {
  try { return normalizeAssemblyQuantity(value); } catch { return null; }
}

export function compareAssemblyBomSources(input: {
  previous: AssemblyAnalysisResult; next: AssemblyAnalysisResult;
  previousManifest: AssemblyArchiveManifest; nextManifest: AssemblyArchiveManifest; overrides: Overrides;
}) {
  const overrides: Overrides = Object.create(null);
  const changes: BomComparison["changes"] = Object.create(null);
  const oldPaths = new Map(input.previousManifest.entries.map(entry=>[entry.entryKey,entry.windowsKey]));
  const nextPaths = new Map(input.nextManifest.entries.map(entry=>[entry.entryKey,entry.windowsKey]));
  for (const config of input.next.configurations) {
    const before = input.previous.configurations.find(value => value.name === config.name);
    if (!before) continue;
    const configEdits = Object.hasOwn(input.overrides,config.name) ? input.overrides[config.name] : {};
    const manualPaths = new Set<string>(),manualPlacements = new Set<string>(),manualVirtualConfigs = new Set<string>();
    const oldByIdentity = new Map<string, AssemblyBomRow[]>();
    const newCounts = new Map<string, number>();
    for (const row of before.bom.rows) {
      const key = identity(row, config.name, oldPaths, input.previous.mainEntryKey);
      if (key) oldByIdentity.set(key, [...oldByIdentity.get(key) ?? [], row]);
      const edit = Object.hasOwn(configEdits,row.rowKey) ? configEdits[row.rowKey] : null;
      if(edit && (Object.hasOwn(edit,"quantity") || Object.hasOwn(edit,"unit"))) {
        const path=row.entryKey && oldPaths.get(row.entryKey),position=placement(row);
        if(path) manualPaths.add(JSON.stringify([row.configuration,path]));
        if(position) manualPlacements.add(JSON.stringify([row.configuration,position]));
        if(row.virtual) manualVirtualConfigs.add(row.configuration);
      }
    }
    for (const row of config.bom.rows) {
      const key = identity(row, config.name, nextPaths, input.next.mainEntryKey);
      if (key) newCounts.set(key, (newCounts.get(key) ?? 0) + 1);
    }
    const edits: Record<string, Partial<AssemblyBomRow>> = Object.create(null);
    const oldMain = input.previousManifest.entries.find(entry => entry.entryKey === input.previous.mainEntryKey);
    const nextMain = input.nextManifest.entries.find(entry => entry.entryKey === input.next.mainEntryKey);
    // Supplementing a referenced file does not change the target mother. Carry
    // it only when the root model itself is the exact same immutable content.
    if (configEdits.$mother?.partId && oldMain?.sha256 && oldMain.sha256 === nextMain?.sha256 && oldMain.windowsKey === nextMain.windowsKey) {
      const { partId, partNumber, partRecordStatus } = configEdits.$mother;
      edits.$mother = { partId, partNumber, partRecordStatus };
    }
    const differences: Record<string, BomQuantityChange> = Object.create(null);
    for (const row of config.bom.rows) {
      const key = identity(row, config.name, nextPaths, input.next.mainEntryKey);
      const matches = key ? oldByIdentity.get(key) : null;
      if (!key || newCounts.get(key) !== 1 || matches?.length !== 1) {
        const path=row.entryKey && nextPaths.get(row.entryKey),position=placement(row);
        const needsMatchingReview = path && manualPaths.has(JSON.stringify([row.configuration,path])) ||
          position && manualPlacements.has(JSON.stringify([row.configuration,position])) ||
          row.virtual && manualVirtualConfigs.has(row.configuration);
        if (matches?.length || needsMatchingReview) differences[row.rowKey] = {
          previousCadQuantity:null,previousQuantity:null,previousUnit:null,reason:"needs_review"
        };
        continue;
      }
      const old = matches[0];
      const patch = Object.hasOwn(configEdits,old.rowKey) ? configEdits[old.rowKey] : null;
      if (!patch) continue;
      // A disjoint member set can mean the group was replaced wholesale.
      const oldMembers = old.occurrences as { occurrenceKey?: string }[] | undefined;
      const nextMembers = row.occurrences as { occurrenceKey?: string }[] | undefined;
      const oldMemberKeys=new Set(oldMembers?.map(member=>member.occurrenceKey).filter(Boolean));
      if (oldMembers?.length && !nextMembers?.some(member => member.occurrenceKey && oldMemberKeys.has(member.occurrenceKey))) {
        differences[row.rowKey] = { previousCadQuantity:null,previousQuantity:null,previousUnit:null,reason:"needs_review" };
        continue;
      }
      const carried: Partial<AssemblyBomRow> = {};
      if (Object.hasOwn(patch,"includedInBom")) carried.includedInBom=patch.includedInBom;
      if (old.cadPartNumber === row.cadPartNumber && old.drawingNumber === row.drawingNumber) {
        for (const field of ["partId", "partNumber", "partRecordStatus", "disposition"] as const) {
          if (Object.hasOwn(patch, field)) carried[field] = patch[field] as never;
        }
      }
      if (Object.hasOwn(patch, "quantity") || Object.hasOwn(patch, "unit")) {
        const oldQuantity = quantity(old.quantity);
        const newQuantity = quantity(row.quantity);
        const previousQuantity = quantity(patch.quantity === undefined ? old.quantity : patch.quantity);
        const previousUnit = patch.unit === undefined ? old.unit : patch.unit;
        const compatible = old.unit === row.unit && oldQuantity !== null && newQuantity !== null && previousUnit === row.unit;
        const reason = !compatible ? "needs_review" : oldQuantity === newQuantity ? "manual_retained" : "cad_changed";
        if (reason === "manual_retained") {
          if (Object.hasOwn(patch, "quantity")) carried.quantity = patch.quantity;
          if (Object.hasOwn(patch, "unit")) carried.unit = patch.unit;
        }
        if (reason !== "manual_retained" && carried.disposition === "quantity_unknown") delete carried.disposition;
        differences[row.rowKey] = { previousCadQuantity: oldQuantity, previousQuantity, previousUnit, reason };
      }
      if (Object.keys(carried).length) edits[row.rowKey] = carried;
    }
    overrides[config.name] = edits;
    changes[config.name] = differences;
  }
  return { overrides, changes };
}

export async function captureAssemblyBomSource(client: AsyncDatabaseClient, target: AssemblyPackageRow, previous: AssemblyAnalysisRow | null, previousPackageId: string) {
  const parsed=assemblyJson<AssemblyAnalysisResult|null>(previous?.result_json,null);
  const basis = previous && parsed?.mainEntryKey && parsed.configurations.length ? {
    analysisId: previous.id, packageId: previousPackageId, draftVersion: Number(previous.draft_version)
  } : assemblyJson<BomComparison | null>(previous?.comparison_json, null)?.source;
  const comparison: BomComparison = { version: 1, source: basis ?? null, changes: {} };
  await client.execute(`UPDATE drawing_assembly_analysis SET comparison_json=:comparison
    WHERE company_id=:companyId AND package_id=:packageId AND selection_version=:selectionVersion AND status='queued'`,
    { companyId: target.company_id, packageId: target.id, selectionVersion: Number(target.selection_version), comparison: JSON.stringify(comparison) });
}

export async function reconcileAssemblyBomSource(client: AsyncDatabaseClient, pkg: AssemblyPackageRow, next: AssemblyAnalysisResult) {
  const current = await readAssemblyAnalysis(client, pkg);
  const comparison = assemblyJson<BomComparison | null>(current?.comparison_json, null);
  if (!comparison?.source) return;
  const source = comparison.source;
  const oldPackage = await readAssemblyPackage(client, pkg.company_id, source.packageId);
  const old = await client.queryOne<AssemblyAnalysisRow>(`SELECT * FROM drawing_assembly_analysis
    WHERE id=:id AND company_id=:companyId AND package_id=:packageId AND draft_version=:draftVersion`,
    { id: source.analysisId, companyId: pkg.company_id, packageId: source.packageId, draftVersion: source.draftVersion });
  if (!old || !oldPackage || oldPackage.work_id !== pkg.work_id) return;
  const previous = assemblyJson<AssemblyAnalysisResult | null>(old.result_json, null);
  const previousManifest = assemblyJson<AssemblyArchiveManifest | null>(oldPackage.manifest_json, null);
  const nextManifest = assemblyJson<AssemblyArchiveManifest | null>(pkg.manifest_json, null);
  if (!previous || !previousManifest || !nextManifest) return;
  const result = compareAssemblyBomSources({ previous, next, previousManifest, nextManifest,
    overrides: assemblyJson<Overrides>(old.overrides_json, {}) });
  for (const config of Object.values(result.overrides)) {
    for (const patch of Object.values(config)) {
      if (!patch.partId) continue;
      const part = await client.queryOne<{ part_number: string; record_status: string }>(`SELECT part_number,record_status
        FROM part_numbers WHERE id=:id AND company_id=:companyId AND record_status NOT IN ('Obsolete','Merged','Cancelled')`,
        { id: patch.partId, companyId: pkg.company_id });
      if (part) { patch.partNumber = part.part_number; patch.partRecordStatus = part.record_status; }
      else { delete patch.partId; delete patch.partNumber; delete patch.partRecordStatus; delete patch.disposition; }
    }
  }
  const existing = assemblyJson<Overrides>(current?.overrides_json, {});
  for (const [name, edits] of Object.entries(existing)) {
    result.overrides[name] = { ...result.overrides[name], ...edits };
  }
  await client.execute(`UPDATE drawing_assembly_analysis SET overrides_json=:overrides,comparison_json=:comparison
    WHERE company_id=:companyId AND package_id=:packageId AND selection_version=:selectionVersion`,
    { companyId: pkg.company_id, packageId: pkg.id, selectionVersion: Number(pkg.selection_version),
      overrides: JSON.stringify(result.overrides), comparison: JSON.stringify({ ...comparison, changes: result.changes }) });
}
