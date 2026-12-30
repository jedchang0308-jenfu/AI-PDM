import { CURRENT_ASSEMBLY_PARSER_VERSION, isSupportedAssemblyParserVersion } from "./assembly-parser-version";

export const companyParserCheckCapabilities = [
  { code: "solidworks_3d_preview_png", fixture: "3d-preview.SLDPRT", readerVersion: "company-parser-check.v1" },
  { code: "solidworks_2d_preview_png", fixture: "2d-preview.SLDDRW", readerVersion: "company-parser-check.v1" },
  { code: "solidworks_document_manager", fixture: "3d-preview.SLDPRT", readerVersion: "solidworks-native-properties.v1" },
  { code: "solidworks_assembly_analysis", fixture: "assembly/main.SLDASM", readerVersion: CURRENT_ASSEMBLY_PARSER_VERSION }
] as const;

export type CompanyParserCapabilityCode = typeof companyParserCheckCapabilities[number]["code"];
export type CompanyParserCapabilityEvidence = {
  code: CompanyParserCapabilityCode;
  fixture: string;
  status: "ready" | "blocked";
  issueCode: string | null;
  readerVersion: string;
  sourceSha256?: string;
  output?: { width: number; height: number };
};
export type CompanyParserCheckEvidence = {
  version: 1;
  checkId: string;
  keyVersion: number | null;
  keyFingerprint: string | null;
  capabilities: CompanyParserCapabilityEvidence[];
};
export type CompanyParserCheckReceipt = CompanyParserCheckEvidence & {
  checkedAt: string;
  serviceVersion: string;
};

const issueCodes = new Set([
  "required_component_missing", "not_run", "key_unavailable", "fixture_missing", "fixture_invalid",
  "attribute_unavailable", "native_png_export_failed", "assembly_fixture_missing", "assembly_fixture_invalid",
  "assembly_analysis_not_complete", "native_probe_failed"
]);

export function parseCompanyParserCheckEvidence(value: unknown, expectedCheckId: string): CompanyParserCheckEvidence | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (candidate.version !== 1 || candidate.checkId !== expectedCheckId ||
      !(candidate.keyVersion === null || Number.isSafeInteger(candidate.keyVersion)) ||
      !(candidate.keyFingerprint === null || typeof candidate.keyFingerprint === "string" && /^[a-f0-9]{64}$/iu.test(candidate.keyFingerprint)) ||
      !Array.isArray(candidate.capabilities) || candidate.capabilities.length !== companyParserCheckCapabilities.length) return null;
  const byCode = new Map<string, CompanyParserCapabilityEvidence>();
  for (const raw of candidate.capabilities) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const evidence = raw as Record<string, unknown>;
    const spec = companyParserCheckCapabilities.find(item => item.code === evidence.code);
    if (!spec || byCode.has(spec.code) || evidence.fixture !== spec.fixture ||
        !(spec.code === "solidworks_assembly_analysis" ? isSupportedAssemblyParserVersion(evidence.readerVersion)
          : evidence.readerVersion === spec.readerVersion) ||
        !(evidence.status === "ready" || evidence.status === "blocked") ||
        !(evidence.issueCode === null || typeof evidence.issueCode === "string" && issueCodes.has(evidence.issueCode)) ||
        !(evidence.sourceSha256 === undefined || typeof evidence.sourceSha256 === "string" && /^[a-f0-9]{64}$/iu.test(evidence.sourceSha256))) return null;
    let output: CompanyParserCapabilityEvidence["output"];
    if (evidence.output !== undefined) {
      if (spec.code !== "solidworks_3d_preview_png" && spec.code !== "solidworks_2d_preview_png") return null;
      const dimensions = evidence.output as Record<string, unknown> | null;
      if (!dimensions || !Number.isInteger(dimensions.width) || !Number.isInteger(dimensions.height) ||
          Number(dimensions.width) < 1 || Number(dimensions.width) > 8192 || Number(dimensions.height) < 1 || Number(dimensions.height) > 8192) return null;
      output = { width: Number(dimensions.width), height: Number(dimensions.height) };
    }
    if (evidence.status === "ready" && (evidence.issueCode !== null ||
        typeof evidence.sourceSha256 !== "string" ||
        (spec.code === "solidworks_3d_preview_png" || spec.code === "solidworks_2d_preview_png") && !output)) return null;
    byCode.set(spec.code, { code: spec.code, fixture: spec.fixture, status: evidence.status,
      issueCode: evidence.issueCode as string | null, readerVersion: String(evidence.readerVersion),
      ...(typeof evidence.sourceSha256 === "string" ? { sourceSha256: evidence.sourceSha256.toLowerCase() } : {}),
      ...(output ? { output } : {}) });
  }
  return { version: 1, checkId: expectedCheckId, keyVersion: candidate.keyVersion as number | null,
    keyFingerprint: typeof candidate.keyFingerprint === "string" ? candidate.keyFingerprint.toLowerCase() : null,
    capabilities: companyParserCheckCapabilities.map(capability => byCode.get(capability.code)!) };
}

export function isCompanyParserCheckEvidenceReady(evidence: CompanyParserCheckEvidence | null) {
  return Boolean(evidence && evidence.capabilities.length === companyParserCheckCapabilities.length &&
    evidence.capabilities.every(item => item.status === "ready"));
}

export function matchesCompanyParserCheckReceipt(input: {
  evidence: CompanyParserCheckEvidence | null;
  result: unknown;
  checkId: string;
  deviceId: string;
  instanceId: string;
  serviceVersion: string;
  receiptDeviceId: unknown;
  receiptInstanceId: unknown;
  receiptServiceVersion: unknown;
  receiptCheckId: unknown;
  keyVersion: number | null;
  keyFingerprint: string;
}) {
  return Boolean(input.result === "ready" && input.receiptCheckId === input.checkId &&
    input.receiptDeviceId === input.deviceId && input.receiptInstanceId === input.instanceId &&
    input.receiptServiceVersion === input.serviceVersion && input.evidence?.checkId === input.checkId &&
    input.evidence.keyVersion === input.keyVersion && input.evidence.keyFingerprint === input.keyFingerprint &&
    isCompanyParserCheckEvidenceReady(input.evidence));
}
