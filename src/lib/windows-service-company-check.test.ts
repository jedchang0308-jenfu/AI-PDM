import { describe, expect, it } from "vitest";
import { isCompanyParserCheckEvidenceReady, matchesCompanyParserCheckReceipt, parseCompanyParserCheckEvidence } from "@/lib/windows-service-company-check";

const evidence = {
  version: 1,
  checkId: "2cb1228f-e9f9-4d0b-9fd5-b8b127cdf07c",
  keyVersion: 7,
  keyFingerprint: "a".repeat(64),
  capabilities: [
    { code: "solidworks_3d_preview_png", fixture: "3d-preview.SLDPRT", status: "ready", issueCode: null,
      readerVersion: "company-parser-check.v1", sourceSha256: "b".repeat(64), output: { width: 640, height: 480 } },
    { code: "solidworks_2d_preview_png", fixture: "2d-preview.SLDDRW", status: "ready", issueCode: null,
      readerVersion: "company-parser-check.v1", sourceSha256: "c".repeat(64), output: { width: 640, height: 480 } },
    { code: "solidworks_document_manager", fixture: "3d-preview.SLDPRT", status: "ready", issueCode: null,
      readerVersion: "solidworks-native-properties.v1", sourceSha256: "b".repeat(64) },
    { code: "solidworks_assembly_analysis", fixture: "assembly/main.SLDASM", status: "ready", issueCode: null,
      readerVersion: "solidworks-document-manager.assembly.v2", sourceSha256: "d".repeat(64) }
  ]
};

describe("DEV-131 company parser check evidence", () => {
  it("retains the reported supported assembly version and rejects unknown or misplaced versions", () => {
    const check = (index: number, readerVersion: string) => parseCompanyParserCheckEvidence({
      ...evidence, capabilities: evidence.capabilities.map((item, i) => i === index ? { ...item, readerVersion } : item)
    }, evidence.checkId);
    const current = "solidworks-document-manager.assembly.v3";
    expect(check(3, current)?.capabilities[3].readerVersion).toBe(current);
    expect(check(3, "solidworks-document-manager.assembly.v2")?.capabilities[3].readerVersion).toBe("solidworks-document-manager.assembly.v2");
    expect(check(3, "solidworks-document-manager.assembly.v4")).toBeNull();
    expect(check(2, current)).toBeNull();
  });

  it("accepts only all-four capability evidence bound to the requested check", () => {
    const parsed = parseCompanyParserCheckEvidence(evidence, evidence.checkId);
    expect(parsed).not.toBeNull();
    expect(isCompanyParserCheckEvidenceReady(parsed)).toBe(true);
    expect(parseCompanyParserCheckEvidence(evidence, "different-check-id")).toBeNull();
  });

  it("fails closed when a capability is missing, failed, or has no image proof", () => {
    expect(parseCompanyParserCheckEvidence({ ...evidence, capabilities: evidence.capabilities.slice(0, 3) }, evidence.checkId)).toBeNull();
    const failed = { ...evidence, capabilities: evidence.capabilities.map((capability, index) => index === 2
      ? { ...capability, status: "blocked" as const, issueCode: "attribute_unavailable" }
      : capability) };
    const parsedFailed = parseCompanyParserCheckEvidence(failed, evidence.checkId);
    expect(parsedFailed).not.toBeNull();
    expect(isCompanyParserCheckEvidenceReady(parsedFailed)).toBe(false);
    const noPngDimensions = structuredClone(evidence);
    delete noPngDimensions.capabilities[0]!.output;
    expect(parseCompanyParserCheckEvidence(noPngDimensions, evidence.checkId)).toBeNull();
  });

  it("rejects non-allowlisted issue text and path disclosure", () => {
    const rawError = { ...evidence, capabilities: evidence.capabilities.map((capability, index) => index === 0
      ? { ...capability, status: "blocked" as const, issueCode: "C:\\Users\\someone\\private\\drawing.SLDPRT" }
      : capability) };
    expect(parseCompanyParserCheckEvidence(rawError, evidence.checkId)).toBeNull();
  });

  it("allows activation only with the same check, device instance, install, and key receipt", () => {
    const parsed = parseCompanyParserCheckEvidence(evidence, evidence.checkId);
    const binding = {
      evidence: parsed, result: "ready", checkId: evidence.checkId, deviceId: "device-one", instanceId: "instance-one",
      serviceVersion: "1.0.0", receiptDeviceId: "device-one", receiptInstanceId: "instance-one",
      receiptServiceVersion: "1.0.0", receiptCheckId: evidence.checkId, keyVersion: 7, keyFingerprint: "a".repeat(64)
    };
    expect(matchesCompanyParserCheckReceipt(binding)).toBe(true);
    expect(matchesCompanyParserCheckReceipt({ ...binding, receiptInstanceId: "old-instance" })).toBe(false);
    expect(matchesCompanyParserCheckReceipt({ ...binding, receiptServiceVersion: "old-version" })).toBe(false);
    expect(matchesCompanyParserCheckReceipt({ ...binding, keyFingerprint: "e".repeat(64) })).toBe(false);
    expect(matchesCompanyParserCheckReceipt({ ...binding, receiptCheckId: "old-check" })).toBe(false);
  });
});
