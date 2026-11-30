import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const checkId = "2cb1228f-e9f9-4d0b-9fd5-b8b127cdf07c";
const fingerprint = "a".repeat(64);

async function runFixtureCheck({ missing2d = false } = {}) {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), "aipdm-company-check-"));
  const previousProgramData = process.env.ProgramData;
  const previousFetch = globalThis.fetch;
  const install = path.join(temporary, "install");
  const service = path.join(install, "service");
  const extractors = path.join(install, "extractors");
  const fixtures = path.join(temporary, "fixtures");
  const output = path.join(temporary, "worker-data");
  const calls = [];
  try {
    await fs.mkdir(service, { recursive: true });
    await fs.mkdir(extractors, { recursive: true });
    await fs.mkdir(path.join(fixtures, "assembly"), { recursive: true });
    for (const name of ["worker.mjs", "metadata-mapper.mjs", "assembly-analysis.mjs"])
      await fs.copyFile(path.resolve("windows-service/service", name), path.join(service, name));
    await fs.copyFile(path.resolve("config/solidworks-metadata-field-aliases.json"),
      path.join(service, "solidworks-metadata-field-aliases.json"));
    for (const name of ["SolidWorksDocumentManagerPreviewExporter.exe", "SolidWorksDocumentManagerMetadataExporter.exe",
      "SolidWorksDocumentManagerCredentialProbe.exe", "AipdmAssemblyAnalyzer.exe"])
      await fs.writeFile(path.join(extractors, name), "controlled-test-placeholder");
    await fs.writeFile(path.join(fixtures, "3d-preview.SLDPRT"), "controlled-3d-fixture");
    if (!missing2d) await fs.writeFile(path.join(fixtures, "2d-preview.SLDDRW"), "controlled-2d-fixture");
    await fs.writeFile(path.join(fixtures, "assembly", "main.SLDASM"), "controlled-assembly-fixture");
    await fs.writeFile(path.join(fixtures, "assembly", "part.SLDPRT"), "controlled-part-fixture");
    process.env.ProgramData = path.join(temporary, "program-data");
    globalThis.fetch = async address => {
      const url = new URL(address);
      assert.equal(url.pathname, "/api/preview-workers/solidworks-document-manager-key");
      assert.equal(url.searchParams.get("kind"), "company_parser_check");
      assert.equal(url.searchParams.get("jobId"), checkId);
      return Response.json({ key: "fixture-only-key", version: 7, fingerprint });
    };
    const { runCompanyParserCheck } = await import(pathToFileURL(path.join(service, "worker.mjs")).href);
    const runNative = async (executable, args, key) => {
      assert.equal(key, "fixture-only-key");
      const name = path.basename(executable);
      calls.push(name);
      if (name === "SolidWorksDocumentManagerCredentialProbe.exe") return { code: 0, body: {} };
      if (name === "SolidWorksDocumentManagerMetadataExporter.exe") return { code: 0, body: {
        schemaVersion: "solidworks-native-properties.v1", status: "succeeded",
        properties: [{ name: "Description", scope: "document", evaluatedValue: "Controlled test component" }]
      } };
      if (name === "SolidWorksDocumentManagerPreviewExporter.exe") {
        const png = Buffer.alloc(24);
        Buffer.from([137,80,78,71,13,10,26,10]).copy(png, 0);
        png.write("IHDR", 12, "ascii"); png.writeUInt32BE(640, 16); png.writeUInt32BE(480, 20);
        await fs.writeFile(args[1], png);
        return { code: 0, body: { ok: true } };
      }
      if (name === "AipdmAssemblyAnalyzer.exe") return { code: 0, body: {
        version: 1, status: "complete", configurations: [{ references: { status: "passed" }, bom: { rows: [{ partNumber: "fixture-only" }] } }]
      } };
      throw new Error(`unexpected test command: ${name}`);
    };
    const result = await runCompanyParserCheck({ baseUrl: "https://fixture.invalid", token: "fixture-token" },
      "device:instance", checkId, { fixturesRoot: fixtures, temporaryRoot: output, runNative });
    return { result, calls };
  } finally {
    globalThis.fetch = previousFetch;
    if (previousProgramData === undefined) delete process.env.ProgramData;
    else process.env.ProgramData = previousProgramData;
    await fs.rm(temporary, { recursive: true, force: true });
  }
}

test("company parser check proves PNG, native metadata, and assembly using local fixtures", async () => {
  const { result, calls } = await runFixtureCheck();
  assert.equal(result.result, "ready");
  assert.equal(result.evidence.checkId, checkId);
  assert.equal(result.evidence.keyVersion, 7);
  assert.equal(result.evidence.keyFingerprint, fingerprint);
  assert.deepEqual(result.evidence.capabilities.map(item => item.code), [
    "solidworks_3d_preview_png", "solidworks_2d_preview_png", "solidworks_document_manager", "solidworks_assembly_analysis"
  ]);
  assert.ok(result.evidence.capabilities.every(item => item.status === "ready" && /^[a-f0-9]{64}$/u.test(item.sourceSha256)));
  assert.deepEqual(result.evidence.capabilities.filter(item => item.output).map(item => item.output), [
    { width: 640, height: 480 }, { width: 640, height: 480 }
  ]);
  assert.equal(calls.filter(name => name === "SolidWorksDocumentManagerPreviewExporter.exe").length, 2);
  assert.ok(calls.includes("SolidWorksDocumentManagerMetadataExporter.exe"));
  assert.ok(calls.includes("AipdmAssemblyAnalyzer.exe"));
});

test("missing local source fixture keeps company dispatch readiness blocked", async () => {
  const { result } = await runFixtureCheck({ missing2d: true });
  assert.equal(result.result, "native_probe_failed");
  assert.equal(result.evidence.capabilities.find(item => item.code === "solidworks_3d_preview_png")?.status, "ready");
  assert.equal(result.evidence.capabilities.find(item => item.code === "solidworks_2d_preview_png")?.issueCode, "fixture_missing");
  assert.equal(result.evidence.capabilities.find(item => item.code === "solidworks_document_manager")?.status, "ready");
  assert.equal(result.evidence.capabilities.find(item => item.code === "solidworks_assembly_analysis")?.status, "ready");
});
