import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeRecognitionKey,
  normalizeRecognitionValue,
  type DrawingRecognitionAdapterCompletion,
  type DrawingRecognitionCategory,
  type DrawingRecognitionConfidence,
  type DrawingRecognitionObservationInput
} from "./drawing-recognition-contract.ts";
import { sha256Canonical } from "./drawing-recognition-hash.ts";
import { resolveRecognitionPartOwner } from "./drawing-recognition-part-owner.ts";

export type NativeMetadataProperty = {
  scope?: string | null;
  configurationName?: string | null;
  name: string;
  propertyType?: string | null;
  linkedExpression?: string | null;
  evaluatedValue?: string | null;
};

export type NativeMetadataMappingContext = {
  sourceId: string;
  companyId?: string | null;
  companyCode?: string | null;
  fileName: string;
  fileExt: string;
  targetContext: {
    drawingId: string | null;
    drawingRevisionId: string | null;
    parts: Array<{ id: string; partNumber: string; partName: string; recordStatus: string }>;
  };
  properties: NativeMetadataProperty[];
  diagnostics?: string[];
};

type AliasEntry = {
  aliases: string[];
  stableKey: string;
  category: DrawingRecognitionCategory;
  owner: "part_number" | "drawing" | "drawing_revision";
  writePolicy: string;
};

type AliasConfig = { profiles: Record<string, { aliases: AliasEntry[] }>; fallbackProfile: string };

const aliasConfigPath = path.join(process.cwd(), "config", "solidworks-metadata-field-aliases.json");
const cachedAliases = new Map<string, Map<string, AliasEntry>>();

function normalizeAlias(value: unknown) {
  return String(value ?? "")
    .trim()
    .normalize("NFKC")
    .replace(/[（）]/gu, (match) => (match === "（" ? "(" : ")"))
    .toLocaleLowerCase("en-US");
}

function aliases(companyId?: string | null, companyCode?: string | null) {
  const config = JSON.parse(fs.readFileSync(aliasConfigPath, "utf8")) as AliasConfig;
  const profileKey = [companyId, companyCode, config.fallbackProfile, "default"].map((value) => String(value ?? "").trim()).find((value) => value && config.profiles[value]);
  const profile = profileKey ? config.profiles[profileKey] : null;
  if (!profile) throw new Error("SOLIDWORKS_METADATA_ALIAS_PROFILE_MISSING");
  const cached = cachedAliases.get(profileKey!);
  if (cached) return cached;
  const map = new Map<string, AliasEntry>();
  for (const entry of profile.aliases) {
    for (const alias of entry.aliases) {
      const key = normalizeAlias(alias);
      if (!key || map.has(key)) throw new Error(`SOLIDWORKS_METADATA_ALIAS_DUPLICATE:${key}`);
      map.set(key, entry);
    }
  }
  cachedAliases.set(profileKey!, map);
  return map;
}

function extension(value: string) {
  return value.trim().toLowerCase().replace(/^\./u, "");
}

function scopeKey(property: NativeMetadataProperty) {
  const configuration = String(property.configurationName ?? "").trim();
  if (configuration) return `configuration:${configuration}`;
  return String(property.scope ?? "document").trim() || "document";
}

function valueOf(property: NativeMetadataProperty) {
  const evaluated = property.evaluatedValue === null || property.evaluatedValue === undefined ? "" : String(property.evaluatedValue);
  const evaluatedValue = normalizeRecognitionValue(evaluated);
  if (evaluatedValue) return evaluatedValue;
  const linkedOrRaw = normalizeRecognitionValue(property.linkedExpression ?? "");
  if (!linkedOrRaw || /^\$(?:PRP|PRPSHEET|SW-)/iu.test(linkedOrRaw)) return null;
  return linkedOrRaw;
}

function resolvePartOwner(input: NativeMetadataMappingContext, scope: string, anchor: string | null) {
  const resolution = resolveRecognitionPartOwner({
    targets: input.targetContext.parts.map((part) => ({
      id: part.id,
      partNumber: part.partNumber,
      recordStatus: part.recordStatus,
      source: "context" as const
    })),
    anchorPartNumber: anchor,
    configurationName: scope.startsWith("configuration:") ? scope.slice("configuration:".length) : null,
    allowUnanchored: ["sldprt", "sldasm"].includes(extension(input.fileExt))
  });
  if (resolution.kind !== "resolved") {
    return {
      part: null,
      confidence: "unknown" as DrawingRecognitionConfidence,
      resolution: resolution.kind === "ambiguous" ? "ambiguous" as const : "missing" as const
    };
  }
  const part = input.targetContext.parts.find((candidate) => candidate.id === resolution.ownerId)
    ?? input.targetContext.parts.find((candidate) => normalizeRecognitionValue(candidate.partNumber).toLocaleUpperCase("en-US") === resolution.logicalPartNumber)
    ?? null;
  return {
    part,
    confidence: anchor ? "high" as DrawingRecognitionConfidence : "medium" as DrawingRecognitionConfidence,
    resolution: part ? "resolved" as const : "missing" as const
  };
}

function mappedObservation(input: NativeMetadataMappingContext, property: NativeMetadataProperty, entry: AliasEntry | null, anchorByScope: Map<string, string>, index: number): DrawingRecognitionObservationInput {
  const scope = scopeKey(property);
  const value = valueOf(property);
  const name = normalizeRecognitionValue(property.name);
  const isUnknown = !entry;
  const stableKey = entry?.stableKey ?? `sw_custom_${normalizeRecognitionKey(name) || "unnamed"}_${crypto.createHash("sha256").update(name).digest("hex").slice(0, 8)}`;
  const category = entry?.category ?? "unclassified";
  let proposedOwnerType: string | null = entry?.owner ?? null;
  let proposedOwnerId: string | null = null;
  let proposedOwnerResolution: "resolved" | "ambiguous" | "missing" | undefined;
  let confidence: DrawingRecognitionConfidence = isUnknown ? "unknown" : "high";
  if (entry?.owner === "drawing") {
    proposedOwnerId = input.targetContext.drawingId;
    proposedOwnerResolution = proposedOwnerId ? "resolved" : "missing";
  } else if (entry?.owner === "drawing_revision") {
    proposedOwnerId = input.targetContext.drawingRevisionId;
    proposedOwnerResolution = proposedOwnerId ? "resolved" : "missing";
  } else if (entry?.owner === "part_number") {
    const owner = resolvePartOwner(input, scope, anchorByScope.get(scope) ?? (entry.stableKey === "part_number" ? value : null));
    proposedOwnerId = owner.part?.id ?? null;
    proposedOwnerResolution = owner.resolution;
    confidence = owner.confidence;
  }
  return {
    rawText: `${name}${value === null ? "" : `=${value}`}`.slice(0, 8_000),
    rawValue: value,
    normalizedValue: value,
    locationKind: "cad_property",
    configurationName: scope.startsWith("configuration:") ? scope.slice("configuration:".length) : null,
    confidenceBand: confidence,
    category,
    fieldKey: stableKey,
    fieldLabel: name || "未命名 SolidWorks 屬性",
    proposedOwnerType,
    proposedOwnerId,
    proposedOwnerResolution,
    applicabilityScope: scope,
    rawPayloadHash: sha256Canonical({ sourceId: input.sourceId, name, value, scope, index })
  };
}

export function mapNativePropertiesToAdapterResult(input: NativeMetadataMappingContext): DrawingRecognitionAdapterCompletion {
  const aliasMap = aliases(input.companyId, input.companyCode);
  const anchorByScope = new Map<string, string>();
  const entries = input.properties.map(property => aliasMap.get(normalizeAlias(property.name)) ?? null);
  input.properties.forEach((property, index) => {
    const anchor = entries[index]?.stableKey === "part_number" && valueOf(property);
    if (anchor) anchorByScope.set(scopeKey(property), anchor);
  });
  const observations = input.properties.map((property, index) => mappedObservation(input, property, entries[index], anchorByScope, index));
  const diagnostics = (input.diagnostics ?? []).filter(Boolean).slice(0, 20);
  return {
    sourceId: input.sourceId,
    adapterCode: "native-metadata-bridge.v1",
    adapterVersion: "solidworks-document-manager.v1",
    status: diagnostics.some((item) => item.startsWith("native_metadata_")) ? "partial" : "succeeded",
    diagnostics,
    observations
  };
}
