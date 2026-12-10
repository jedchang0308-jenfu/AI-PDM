import { createHash } from "node:crypto";
import type { AssemblyArchiveManifest } from "./assembly-archive";
import { isSupportedAssemblyParserVersion } from "./assembly-parser-version";
import { validateAssemblyModelPreviews, type AssemblyModelPreview } from "./assembly-model-previews";

export type AssemblyResultRow = {
  occurrenceKey: string; parentKey: string; entryKey: string | null; configuration: string;
  cadPartNumber?: string | null; drawingNumber?: string | null; quantity: string | null;
  unit: string | null; disposition: string; [field: string]: unknown;
  componentName?:string;
};
export type AssemblyIssue = { code: string; parentKey: string; reference: string };
export type AssemblyStructure = {
  rows: AssemblyResultRow[];
  externalReferences: { parentKey: string; parentConfiguration?:string; entryKey: string | null; reference: string; configuration: string }[];
};
export type AssemblyAnalysisResult = {
  previews?: AssemblyModelPreview[];
  version: 1; parserVersion: string; status: "complete" | "needs_input" | "blocked";
  mainEntryKey: string | null; mainCandidates: string[]; configurationNames: string[]; diagnostic?: string;
  configurations: { name: string; structure?: AssemblyStructure; references: {status: "passed" | "blocked" | "unknown"; issues: AssemblyIssue[]};
    bom: {rows: AssemblyResultRow[]; issues?: AssemblyIssue[]} }[];
};
function invalid(): never { throw Object.assign(new Error("ASSEMBLY_RESULT_INVALID"), { status: 422 }); }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}
function label(input: unknown, limit = 1024): string {
  if (typeof input !== "string" || !input.trim() || input.length > limit || /[\u0000-\u001f]/u.test(input)) invalid();
  return input;
}
function list(input: unknown, limit: number): unknown[] {
  if (!Array.isArray(input) || input.length > limit) invalid();
  return input;
}
function uniqueLabels(input: unknown, limit: number) {
  const values = list(input, limit).map(v => label(v));
  if (new Set(values).size !== values.length) invalid();
  return values;
}
function validateRows(input: unknown, entries: ReadonlySet<string>, main: string | null) {
  const rows = list(input, 100_000).map(value => record(value));
  const parents = new Map<string, string>();
  for (const row of rows) {
    const occurrence = label(row.occurrenceKey, 4096);
    if (parents.has(occurrence) || occurrence === main) invalid();
    parents.set(occurrence, label(row.parentKey, 4096));
    label(row.configuration);label(row.disposition, 64);
    if (row.entryKey !== null && !entries.has(label(row.entryKey))) invalid();
    if (row.quantity !== null && !/^(?:0|[1-9][0-9]{0,23})(?:\.[0-9]{1,12})?$/u.test(label(row.quantity, 40))) invalid();
    if (typeof row.quantity === "string" && !/[1-9]/u.test(row.quantity)) invalid();
    if (row.unit !== null) label(row.unit, 80);
    for (const key of ["cadPartNumber", "drawingNumber"]) if (row[key] != null) label(row[key], 256);
    for (const key of ["componentName", "reference"]) {
      if (row[key] != null && /^(?:[a-z]:|[\\/])/iu.test(label(row[key]))) invalid();
    }
  }
  const checked = new Set<string>();
  for (const start of parents.keys()) {
    const branch = new Set<string>();
    let cursor = start;
    while (cursor !== main && !checked.has(cursor)) {
      const parent = parents.get(cursor);
      if (parent === undefined || branch.has(cursor) || branch.size >= 128) invalid();
      branch.add(cursor);cursor = parent;
    }
    for (const key of branch) checked.add(key);
  }
  return rows as AssemblyResultRow[];
}
export function validateAssemblyAnalysisResult(input: unknown, manifest: AssemblyArchiveManifest,
  selectedMain: string | null, selectedConfigurations: string[]): AssemblyAnalysisResult {
  const raw = record(input);
  if (raw.version !== 1 || !["complete", "needs_input", "blocked"].includes(String(raw.status))) invalid();
  if(!isSupportedAssemblyParserVersion(raw.parserVersion))invalid();
  const assemblies = new Set(manifest.assemblyEntryKeys);
  const entries = new Set(manifest.entries.filter(entry => !entry.directory).map(entry => entry.entryKey));
  const main = raw.mainEntryKey === null ? null : label(raw.mainEntryKey);
  const failedBeforeOpening = raw.status === "blocked" && main === null && typeof raw.diagnostic === "string";
  if (main && !assemblies.has(main) || selectedMain && selectedMain !== main && !failedBeforeOpening) invalid();
  for (const key of uniqueLabels(raw.mainCandidates, 10_000)) if (!assemblies.has(key)) invalid();
  const names = new Set(uniqueLabels(raw.configurationNames, 10_000));
  const results = list(raw.configurations, 10_000);
  const seen = new Set<string>();
  let allPassed = true;
  for (const value of results) {
    const config = record(value);
    const name = label(config.name);
    if (!main || !names.has(name) || seen.has(name)) invalid();
    seen.add(name);
    const refs = record(config.references);
    if (!["passed", "blocked", "unknown"].includes(String(refs.status))) invalid();
    const issues = list(refs.issues, 50_000);
    if (refs.status === "passed" && issues.length || refs.status !== "passed" && !issues.length) invalid();
    if (refs.status !== "passed") allPassed = false;
    for (const item of issues) {
      const issue = record(item);
      label(issue.code, 120);
      if (!entries.has(label(issue.parentKey))) invalid();
      if (/^(?:[a-z]:|[\\/])/iu.test(label(issue.reference))) invalid();
    }
    const bomRows = validateRows(record(config.bom).rows, entries, main);
    if (raw.parserVersion === "solidworks-document-manager.assembly.v3") {
      const structure = record(config.structure);
      const sourceRows = validateRows(structure.rows, entries, main);
      const sourceByKey = new Map(sourceRows.map(row => [row.occurrenceKey, row]));
      for (const row of bomRows) {
        const source = sourceByKey.get(row.occurrenceKey);
        if (!source || ["entryKey", "configuration", "quantity", "unit", "cadPartNumber", "drawingNumber"].some(key => row[key] !== source[key])) invalid();
      }
      const structureParents = new Set([main, ...entries, ...sourceByKey.keys()]);
      for (const value of list(structure.externalReferences, 50_000)) {
        const edge = record(value);
        if (!structureParents.has(label(edge.parentKey, 4096))) invalid();
        if (edge.entryKey !== null && !entries.has(label(edge.entryKey))) invalid();
        if (/^(?:[a-z]:|[\\/])/iu.test(label(edge.reference))) invalid();
        if (typeof edge.configuration !== "string" || edge.configuration.length > 1024) invalid();
        if (edge.parentConfiguration != null) label(edge.parentConfiguration);
      }
      for (const value of list(record(config.bom).issues, 50_000)) {
        const issue = record(value);
        label(issue.code, 120);
        if (!entries.has(label(issue.parentKey)) || /^(?:[a-z]:|[\\/])/iu.test(label(issue.reference))) invalid();
      }
    }
  }
  if (raw.status === "complete" && (!main || !seen.size || !allPassed)) invalid();
  if (raw.status !== "needs_input" && seen.size && selectedConfigurations.length &&
      (seen.size !== selectedConfigurations.length || selectedConfigurations.some(name => !seen.has(name)))) invalid();
  if (raw.status === "needs_input" && !main && !(raw.mainCandidates as string[]).length) invalid();
  if (raw.diagnostic != null) label(raw.diagnostic, 2048);
  validateAssemblyModelPreviews(raw as AssemblyAnalysisResult, manifest);
  return raw as AssemblyAnalysisResult;
}
export function assemblyResultDigest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
