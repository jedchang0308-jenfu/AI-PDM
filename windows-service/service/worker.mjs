import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { canonicalDigest, mapNativeProperties } from "./metadata-mapper.mjs";
import { stageAssembly } from "./assembly-analysis.mjs";

const installDir = path.resolve(import.meta.dirname, "..");
const extractors = path.join(installDir, "extractors");
const dataRoot = path.join(process.env.ProgramData || os.tmpdir(), "AI-PDM Windows Service");
const jobsRoot = path.join(dataRoot, "jobs");
const maxSourceBytes = 268_435_456;
const nativeExtensions = new Set(["sldprt", "sldasm", "slddrw"]);

function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function safe(value) { return String(value ?? "").replace(/[^A-Za-z0-9._-]/gu, "_").slice(0, 120) || "item"; }
function hash(bytes) { return crypto.createHash("sha256").update(bytes).digest("hex"); }
function jsonDigest(value) { return hash(Buffer.from(JSON.stringify(value), "utf8")); }
function leaseHeader(protocolVersion, leaseBasis) {
  return Buffer.from(JSON.stringify({ leaseProtocolVersion: protocolVersion, leaseBasis }), "utf8").toString("base64url");
}

async function api(credentials, workerId, endpoint, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 30_000);
  try {
    const response = await fetch(`${credentials.baseUrl}${endpoint}`, {
      method: init.method ?? "GET", signal: controller.signal,
      headers: { authorization: `Bearer ${credentials.token}`, "x-pdm-worker-id": workerId,
        ...(init.headers ?? {}), ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body)
    });
    const body = response.status === 204 ? null : await response.json().catch(() => ({}));
    if (!response.ok && response.status !== 204) {
      const error = new Error(String(body?.error ?? `WORKER_HTTP_${response.status}`));
      error.status = response.status; error.body = body; throw error;
    }
    return body;
  } finally { clearTimeout(timer); }
}

function createClaimPoll(request, now) {
  let dueAt = 0;
  let emptyDelay = 5_000;
  let forbiddenDelay = 15_000;
  return {
    get dueAt() { return dueAt; },
    async take() {
      if (now() < dueAt) return null;
      let job;
      try {
        job = await request();
      } catch (error) {
        // A claim can reject a single job. Device revocation is handled by the next report.
        if (Number(error?.status) !== 403) throw error;
        dueAt = now() + forbiddenDelay;
        forbiddenDelay = Math.min(forbiddenDelay * 2, 120_000);
        emptyDelay = 5_000;
        return null;
      }
      forbiddenDelay = 15_000;
      if (job) {
        dueAt = now();
        emptyDelay = 5_000;
      } else {
        dueAt = now() + emptyDelay;
        emptyDelay = Math.min(emptyDelay * 2, 20_000);
      }
      return job;
    }
  };
}

async function content(credentials, workerId, endpoint, headers, expected) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(`${credentials.baseUrl}${endpoint}`, { signal: controller.signal,
      headers: { authorization: `Bearer ${credentials.token}`, "x-pdm-worker-id": workerId, ...headers } });
    if (!response.ok) throw Object.assign(new Error(`SOURCE_HTTP_${response.status}`), { status: response.status });
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxSourceBytes || (expected.bytes != null && bytes.length !== Number(expected.bytes)) ||
        hash(bytes) !== String(expected.hash).toLowerCase()) throw new Error("SOURCE_INTEGRITY_MISMATCH");
    return bytes;
  } finally { clearTimeout(timer); }
}

function terminate(child) {
  if (!child.pid) return;
  const killer = spawn("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
  killer.once("error", () => child.kill());
}

async function runJson(executable, args, credential, timeoutMs = 120_000, maxOutput = 4_000_000) {
  return await new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.PDM_WORKLOAD_AUTH_CREDENTIALS;
    delete env.PDM_WORKLOAD_CREDENTIAL;
    if (credential) env.PDM_SOLIDWORKS_DOCUMENT_MANAGER_KEY = credential;
    const child = spawn(executable, args, { windowsHide: true, shell: false, stdio: ["ignore", "pipe", "pipe"], env });
    const output = [];
    let outputBytes = 0, stderr = "", timedOut = false;
    const timer = setTimeout(() => { timedOut = true; terminate(child); }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      outputBytes += chunk.length;
      if (outputBytes <= maxOutput) output.push(chunk);
    });
    child.stderr.on("data", (chunk) => { stderr = `${stderr}${chunk}`.slice(0, 8_000); });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (timedOut) return reject(new Error("NATIVE_PROCESS_TIMEOUT"));
      if (outputBytes > maxOutput) return reject(new Error("NATIVE_RESULT_TOO_LARGE"));
      let parsed; try { parsed = JSON.parse(Buffer.concat(output).toString("utf8").trim() || "{}"); } catch { return reject(new Error("NATIVE_RESULT_INVALID")); }
      resolve({ code: Number(code ?? 1), body: parsed, stderr });
    });
  });
}

async function stage(kind, id, extension, bytes) {
  await fs.mkdir(jobsRoot, { recursive: true });
  const directory = await fs.mkdtemp(path.join(jobsRoot, `${safe(kind)}-${safe(id)}-`));
  const sourcePath = path.join(directory, `source.${safe(extension)}`);
  await fs.writeFile(sourcePath, bytes, { flag: "wx" });
  return { directory, sourcePath };
}

async function cleanupStaleJobs() {
  await fs.mkdir(jobsRoot, { recursive: true });
  const now = Date.now();
  for (const entry of await fs.readdir(jobsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const target = path.join(jobsRoot, entry.name);
    const stat = await fs.stat(target).catch(() => null);
    if (stat && now - stat.mtimeMs > 24 * 60 * 60 * 1_000) await fs.rm(target, { recursive: true, force: true });
  }
}

async function documentManagerCredential(credentials, workerId, job, isStopping, probe, sleep) {
  const query = new URLSearchParams({ kind: job.kind, jobId: job.id,
    ...(job.sourceId ? { sourceId: job.sourceId } : {}) });
  const preview = job.kind === "preview";
  const header = job.kind === "assembly_analysis" ? "x-pdm-assembly-lease" : preview ? "x-pdm-preview-lease" : "x-pdm-recognition-lease";
  while (!isStopping()) {
    try {
      const body = await api(credentials, workerId, `/api/preview-workers/solidworks-document-manager-key?${query}`, {
        headers: { [header]:
          leaseHeader(preview ? 2 : 1, job.leaseBasis) }
      });
      if (!body?.key) throw new Error("DOCUMENT_MANAGER_LICENSE_KEY_MISSING");
      return { value: String(body.key), version: body.version ?? null, fingerprint: body.fingerprint ?? null };
    } catch (error) {
      if ([401, 403, 409, 426].includes(Number(error?.status))) throw error;
      // A missing/temporarily unavailable provider must not complete or reclaim
      // this job. Its existing pulse keeps the same lease and attempt alive.
      recordCapability(credentials, null, "document_manager_credential_waiting");
      // No business CAD has been downloaded or executed yet. Keep its pulse
      // alive while giving an authorized management probe a serial recovery
      // turn, so this computer can repair the key it is waiting for.
      await sleep(5_000);
      if (isStopping()) break;
      try {
        await processProbe(credentials, workerId, await probe.take());
      } catch (error) {
        if ([401, 403, 426].includes(Number(error?.status))) throw error;
      }
    }
  }
  throw new Error("WORKER_STOPPING");
}

function recordCapability(credentials, credential, issueCode = null) {
  credentials.recordCapability({ status: credential ? "ready" : "blocked",
    version: credential?.version ?? null, fingerprint: credential?.fingerprint ?? null, issueCode });
}

async function readbackCompletion(credentials, workerId, kind, jobId, expectation) {
  const readback = await api(credentials, workerId, `/api/windows-service/jobs/${kind}/${encodeURIComponent(jobId)}`);
  return readback?.completion?.resultDigest === expectation.digest &&
    readback.completion.workerId === workerId &&
    (!expectation.status || readback.status === expectation.status);
}

async function completeWithReadback(credentials, workerId, kind, jobId, endpoint, body, expectation, headers) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try { return await api(credentials, workerId, endpoint, { method: "POST", body, headers, timeoutMs: 30_000 }); }
    catch (error) {
      if (await readbackCompletion(credentials, workerId, kind, jobId, expectation).catch(() => false)) return { readback: true };
      if (error?.status && error.status < 500) throw error;
      if (attempt === 2) throw error;
      await delay(1_000 * (attempt + 1));
    }
  }
}

export async function processPreview(credentials, workerId, job, isStopping, probe, sleep) {
  if (!job) return false;
  const pulse = () => api(credentials, workerId, `/api/preview-jobs/${encodeURIComponent(job.jobId)}/heartbeat`, {
    method: "POST", body: { workerId, leaseProtocolVersion: 2, leaseBasis: job.leaseBasis } });
  await pulse();
  const heartbeat = setInterval(() => void pulse().catch(() => undefined), 5_000);
  let staged;
  let credential = null;
  let completionStarted = false;
  try {
    credential = await documentManagerCredential(credentials, workerId,
      { kind: "preview", id: job.jobId, leaseBasis: job.leaseBasis }, isStopping, probe, sleep);
    recordCapability(credentials, credential);
    const bytes = await content(credentials, workerId, `/api/preview-jobs/${encodeURIComponent(job.jobId)}/content`,
      { "x-pdm-preview-lease": leaseHeader(2, job.leaseBasis) }, { hash: job.sourceContentHash });
    staged = await stage("preview", job.jobId, job.sourceExtension, bytes);
    const outputPath = path.join(staged.directory, "preview.png");
    const result = await runJson(path.join(extractors, "SolidWorksDocumentManagerPreviewExporter.exe"),
      [staged.sourcePath, outputPath], credential.value);
    if (result.code === 71) throw new Error("DOCUMENT_MANAGER_OPEN_FAILED");
    if (result.code === 72) throw new Error("DOCUMENT_MANAGER_PREVIEW_NOT_AVAILABLE");
    if (result.code !== 0) throw new Error("DOCUMENT_MANAGER_PREVIEW_FAILED");
    const output = await fs.readFile(outputPath);
    const kind = job.sourceExtension === "slddrw" ? "sheet_png" : "model_preview_png";
    const complete = { workerId, jobId: job.jobId, leaseProtocolVersion: 2, leaseBasis: job.leaseBasis,
      status: "succeeded", sourceContentHash: job.sourceContentHash, derivatives: [{ kind,
        fileName: `${safe(job.sourceFileAssetId)}.png`, mimeType: "image/png", contentBase64: output.toString("base64"),
        generatorProfile: "solidworks_document_manager", generatorVersion: "1" }] };
    completionStarted = true;
    await completeWithReadback(credentials, workerId, "preview", job.jobId,
      `/api/preview-jobs/${encodeURIComponent(job.jobId)}/complete`, complete,
      { digest: canonicalDigest({ workerId, jobId: job.jobId, leaseBasis: job.leaseBasis, status: "succeeded",
        sourceContentHash: job.sourceContentHash, derivatives: complete.derivatives }), status: "succeeded" });
  } catch (error) {
    if (credential && !completionStarted) {
      const diagnostic = error?.message === "DOCUMENT_MANAGER_PREVIEW_NOT_AVAILABLE"
        ? { errorCode: "document_manager_preview_not_available", errorSummary: "已開啟原檔，但未取得可用的預覽圖。" }
        : error?.message === "DOCUMENT_MANAGER_OPEN_FAILED"
        ? { errorCode: "document_manager_open_failed", errorSummary: "解析機無法開啟本版原檔。" }
        : { errorCode: "document_manager_preview_failed", errorSummary: "解析機未完成預覽擷取。" };
      const failed = { workerId, leaseProtocolVersion: 2, leaseBasis: job.leaseBasis, status: "failed",
        ...diagnostic };
      await completeWithReadback(credentials, workerId, "preview", job.jobId,
        `/api/preview-jobs/${encodeURIComponent(job.jobId)}/complete`, failed,
        { digest: canonicalDigest({ workerId, jobId: job.jobId, leaseBasis: job.leaseBasis, status: "failed",
          errorCode: failed.errorCode, errorSummary: failed.errorSummary }), status: "failed" }).catch(() => undefined);
    }
    throw error;
  } finally { credential = null; clearInterval(heartbeat); if (staged) await fs.rm(staged.directory, { recursive: true, force: true }); }
  return true;
}

export function filenameResult(source) {
  // Match buildFilenameAdapterResult: a truncated native document cannot
  // supply even a trustworthy identity from its filename.
  if (nativeExtensions.has(String(source.fileExt ?? "").toLowerCase().replace(/^\./u, "")) && source.fileSize < 512) {
    return { sourceId: source.id, adapterCode: "filename.v1", adapterVersion: "1.0.0",
      status: "failed", diagnostics: ["native_document_truncated"], observations: [] };
  }
  const stem = String(source.fileName).replace(/\.[^.]+$/u, "");
  return { sourceId: source.id, adapterCode: "filename.v1", adapterVersion: "1.0.0", status: "succeeded",
    observations: [{ rawText: source.fileName, rawValue: stem, normalizedValue: stem, locationKind: "filename",
      confidenceBand: "high", category: "identity_relation", fieldKey: "source_file_stem", fieldLabel: "來源檔名",
      applicabilityScope: source.sourceRole }] };
}

export async function processRecognition(credentials, workerId, job, isStopping, probe, sleep) {
  if (!job) return false;
  const pulse = () => api(credentials, workerId, `/api/recognition-jobs/${encodeURIComponent(job.sessionId)}/heartbeat`, {
    method: "POST", body: { workerId, leaseProtocolVersion: 1, leaseBasis: job.leaseBasis } });
  await pulse();
  const heartbeat = setInterval(() => void pulse().catch(() => undefined), 5_000);
  const results = [];
  let credential = null;
  try {
    const nativeSource = job.sources.find(source => nativeExtensions.has(String(source.fileExt ?? "").toLowerCase().replace(/^\./u, "")));
    if (nativeSource) {
      credential = await documentManagerCredential(credentials, workerId,
        { kind: "recognition", id: job.sessionId, sourceId: nativeSource.id, leaseBasis: job.leaseBasis }, isStopping, probe, sleep);
      recordCapability(credentials, credential);
    }
    for (const source of job.sources) {
      results.push(filenameResult(source));
      const extension = String(source.fileExt ?? "").toLowerCase().replace(/^\./u, "");
      if (!nativeExtensions.has(extension)) continue;
      let staged;
      try {
        const bytes = await content(credentials, workerId,
          `/api/recognition-jobs/${encodeURIComponent(job.sessionId)}/sources/${encodeURIComponent(source.id)}/content`,
          { "x-pdm-recognition-lease": leaseHeader(1, job.leaseBasis) }, { bytes: source.fileSize, hash: source.contentHash });
        staged = await stage("recognition", job.sessionId, extension, bytes);
        const extracted = await runJson(path.join(extractors, "SolidWorksDocumentManagerMetadataExporter.exe"), [staged.sourcePath], credential.value);
        results.push(mapNativeProperties(job, source, extracted.body));
      } catch {
        results.push({ sourceId: source.id, adapterCode: "native-metadata-bridge.v1", adapterVersion: "solidworks-document-manager.v1",
          status: "failed", diagnostics: ["native_metadata_failed"], observations: [] });
      } finally { if (staged) await fs.rm(staged.directory, { recursive: true, force: true }); }
    }
    const complete = { workerId, leaseProtocolVersion: 1, leaseBasis: job.leaseBasis, results };
    await completeWithReadback(credentials, workerId, "recognition", job.sessionId,
      `/api/recognition-jobs/${encodeURIComponent(job.sessionId)}/complete`, complete,
      { digest: canonicalDigest({ results }) });
  } finally { credential = null; clearInterval(heartbeat); }
  return true;
}

async function processProbe(credentials, workerId, job) {
  if (!job) return false;
  const pulse = () => api(credentials, workerId, `/api/settings-secret-probe-jobs/${encodeURIComponent(job.id)}/heartbeat`, {
    method: "POST", body: { workerId, leaseAttempt: job.leaseAttempt } });
  await pulse();
  const heartbeat = setInterval(() => void pulse().catch(() => undefined), 5_000);
  try {
    const credential = await api(credentials, workerId,
      `/api/settings-secret-probe-jobs/${encodeURIComponent(job.id)}/credential?leaseAttempt=${job.leaseAttempt}`);
    const result = await runJson(path.join(extractors, "SolidWorksDocumentManagerCredentialProbe.exe"), [], credential.value);
    recordCapability(credentials, result.code === 0 ? credential : null,
      result.code === 0 ? null : "document_manager_probe_failed");
    const completion = { workerId, leaseAttempt: job.leaseAttempt, status: result.code === 0 ? "passed" : "failed",
      resultCode: result.code === 0 ? null : "native_metadata_credential_probe_failed",
      readerVersion: "solidworks-document-manager.v1",
      summary: result.code === 0 ? "SolidWorks Document Manager application probe 通過。" : "SolidWorks Document Manager application probe 未通過。" };
    const digest = jsonDigest({ workerId, referenceId: job.secretReferenceId, attempt: job.leaseAttempt,
      status: completion.status, resultCode: completion.resultCode, readerVersion: completion.readerVersion,
      summary: completion.summary });
    await completeWithReadback(credentials, workerId, "probe", job.id,
      `/api/settings-secret-probe-jobs/${encodeURIComponent(job.id)}/complete`, completion,
      { digest, status: completion.status });
  } finally { clearInterval(heartbeat); }
  return true;
}

const companyParserCheckCapabilities = [
  { code: "solidworks_3d_preview_png", fixture: "3d-preview.SLDPRT", readerVersion: "company-parser-check.v1" },
  { code: "solidworks_2d_preview_png", fixture: "2d-preview.SLDDRW", readerVersion: "company-parser-check.v1" },
  { code: "solidworks_document_manager", fixture: "3d-preview.SLDPRT", readerVersion: "solidworks-native-properties.v1" },
  { code: "solidworks_assembly_analysis", fixture: "assembly/main.SLDASM", readerVersion: "solidworks-document-manager.assembly.v3" }
];

function pngDimensions(bytes) {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  return width > 0 && height > 0 && width <= 8192 && height <= 8192 ? { width, height } : null;
}

async function safeCompanyFixture(root, relativePath) {
  const absoluteRoot = path.resolve(root);
  const rootStat = await fs.lstat(absoluteRoot).catch(() => null);
  if (!rootStat?.isDirectory() || rootStat.isSymbolicLink()) throw new Error("company_fixture_missing");
  const absolute = path.resolve(absoluteRoot, relativePath);
  const rel = path.relative(absoluteRoot, absolute);
  if (!rel || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) throw new Error("company_fixture_path_invalid");
  let current = absoluteRoot;
  for (const segment of rel.split(path.sep)) {
    current = path.join(current, segment);
    const stat = await fs.lstat(current).catch(() => null);
    if (!stat || stat.isSymbolicLink() || current === absolute && !stat.isFile() || current !== absolute && !stat.isDirectory()) {
      throw new Error("company_fixture_missing");
    }
  }
  const bytes = await fs.readFile(absolute);
  if (!bytes.length || bytes.length > maxSourceBytes) throw new Error("company_fixture_size_invalid");
  return { absolute, bytes, sha256: hash(bytes) };
}

async function companyAssemblyManifest(root) {
  const absoluteRoot = path.resolve(root);
  const rootStat = await fs.lstat(absoluteRoot).catch(() => null);
  if (!rootStat?.isDirectory() || rootStat.isSymbolicLink()) throw new Error("company_fixture_missing");
  const entries = [];
  let totalBytes = 0;
  async function walk(directory, relative = "") {
    const children = await fs.readdir(directory, { withFileTypes: true });
    for (const child of children.sort((left, right) => left.name.localeCompare(right.name))) {
      const childPath = path.join(directory, child.name);
      const stat = await fs.lstat(childPath);
      if (stat.isSymbolicLink()) throw new Error("company_fixture_link_not_allowed");
      const childRelative = relative ? `${relative}/${child.name}` : child.name;
      if (stat.isDirectory()) { await walk(childPath, childRelative); continue; }
      if (!stat.isFile() || !/\.(?:sldasm|sldprt)$/iu.test(child.name)) throw new Error("company_fixture_type_invalid");
      if (entries.length >= 512) throw new Error("company_fixture_limit_exceeded");
      const bytes = await fs.readFile(childPath);
      totalBytes += bytes.length;
      if (!bytes.length || bytes.length > maxSourceBytes || totalBytes > 536_870_912) throw new Error("company_fixture_size_invalid");
      entries.push({ entryKey: `fixture-${entries.length + 1}`, relativePath: childRelative.replaceAll("\\", "/"),
        sha256: hash(bytes), byteSize: bytes.length });
    }
  }
  await walk(absoluteRoot);
  const main = entries.filter(entry => entry.relativePath.toLowerCase() === "main.sldasm");
  if (main.length !== 1 || !entries.some(entry => entry.relativePath.toLowerCase().endsWith(".sldprt"))) {
    throw new Error("company_assembly_fixture_incomplete");
  }
  return { root: absoluteRoot, entries, mainEntryKey: main[0].entryKey };
}

function checkEvidenceItem(capability, status, issueCode, sha256 = null, dimensions = null) {
  return { code: capability.code, fixture: capability.fixture, status, issueCode,
    readerVersion: capability.readerVersion, ...(sha256 ? { sourceSha256: sha256 } : {}),
    ...(dimensions ? { output: dimensions } : {}) };
}

function companyCheckResult(evidence) {
  if (evidence.every(item => item.status === "ready")) return "ready";
  return evidence.some(item => item.issueCode === "key_unavailable") ? "key_unavailable"
    : evidence.some(item => item.issueCode === "required_component_missing") ? "missing_component" : "native_probe_failed";
}

export async function runCompanyParserCheck(credentials, workerId, checkId, options = {}) {
  const fixturesRoot = options.fixturesRoot ?? path.join(dataRoot, "company-parser-check", "fixtures");
  const temporaryRoot = options.temporaryRoot ?? jobsRoot;
  const runNative = options.runNative ?? runJson;
  const evidence = [];
  const componentFor = {
    solidworks_3d_preview_png: "SolidWorksDocumentManagerPreviewExporter.exe",
    solidworks_2d_preview_png: "SolidWorksDocumentManagerPreviewExporter.exe",
    solidworks_document_manager: "SolidWorksDocumentManagerMetadataExporter.exe",
    solidworks_assembly_analysis: "AipdmAssemblyAnalyzer.exe"
  };
  const missing = new Set((await Promise.all([
    "SolidWorksDocumentManagerPreviewExporter.exe", "SolidWorksDocumentManagerMetadataExporter.exe",
    "SolidWorksDocumentManagerCredentialProbe.exe", "AipdmAssemblyAnalyzer.exe"
  ].map(async name => await fs.access(path.join(extractors, name)).then(() => null, () => name)))).filter(Boolean));

  const query = new URLSearchParams({ kind: "company_parser_check", jobId: checkId });
  let credential;
  try {
    credential = await api(credentials, workerId, `/api/preview-workers/solidworks-document-manager-key?${query}`);
  } catch (error) {
    if (error?.status !== 404 && error?.body?.error !== "DOCUMENT_MANAGER_CREDENTIAL_READ_FAILED") throw error;
    for (const capability of companyParserCheckCapabilities) evidence.push(checkEvidenceItem(capability, "blocked", "key_unavailable"));
    return { result: "key_unavailable", evidence: { version: 1, checkId, keyVersion: null,
      keyFingerprint: null, capabilities: evidence } };
  }
  if (typeof credential?.key !== "string" || !credential.key) {
    for (const capability of companyParserCheckCapabilities) evidence.push(checkEvidenceItem(capability, "blocked", "key_unavailable"));
    return { result: "key_unavailable", evidence: { version: 1, checkId, keyVersion: null,
      keyFingerprint: null, capabilities: evidence } };
  }

  if (missing.has("SolidWorksDocumentManagerCredentialProbe.exe")) {
    for (const capability of companyParserCheckCapabilities) evidence.push(checkEvidenceItem(capability, "blocked", "required_component_missing"));
    return { result: companyCheckResult(evidence), evidence: { version: 1, checkId, keyVersion: null,
      keyFingerprint: null, capabilities: evidence } };
  }
  try {
    const probe = await runNative(path.join(extractors, "SolidWorksDocumentManagerCredentialProbe.exe"), [], credential.key, 30_000);
    if (probe.code !== 0) throw new Error("native_probe_failed");
  } catch (error) {
    for (const capability of companyParserCheckCapabilities) evidence.push(checkEvidenceItem(capability, "blocked", "native_probe_failed"));
    return { result: companyCheckResult(evidence), evidence: { version: 1, checkId, keyVersion: null,
      keyFingerprint: null, capabilities: evidence } };
  }

  for (const capability of companyParserCheckCapabilities) {
    const component = componentFor[capability.code];
    if (missing.has(component)) {
      evidence.push(checkEvidenceItem(capability, "blocked", "required_component_missing"));
      continue;
    }
    if (capability.code === "solidworks_3d_preview_png" || capability.code === "solidworks_2d_preview_png") {
      try {
        const source = await safeCompanyFixture(fixturesRoot, capability.fixture);
        await fs.mkdir(temporaryRoot, { recursive: true });
        const outputDir = await fs.mkdtemp(path.join(temporaryRoot, "company-check-"));
        try {
          const outputPath = path.join(outputDir, "preview.png");
          const rendered = await runNative(path.join(extractors, component), [source.absolute, outputPath], credential.key);
          const output = rendered.code === 0 ? await fs.readFile(outputPath).catch(() => Buffer.alloc(0)) : Buffer.alloc(0);
          const dimensions = pngDimensions(output);
          evidence.push(checkEvidenceItem(capability, dimensions ? "ready" : "blocked",
            dimensions ? null : "native_png_export_failed", source.sha256, dimensions));
        } finally { await fs.rm(outputDir, { recursive: true, force: true }); }
      } catch (error) {
        const issueCode = error?.message === "company_fixture_missing" ? "fixture_missing"
          : error?.message === "company_fixture_size_invalid" ? "fixture_invalid" : "native_png_export_failed";
        evidence.push(checkEvidenceItem(capability, "blocked", issueCode));
      }
      continue;
    }
    if (capability.code === "solidworks_document_manager") {
      try {
        const source = await safeCompanyFixture(fixturesRoot, "3d-preview.SLDPRT");
        const metadata = await runNative(path.join(extractors, component), [source.absolute], credential.key);
        const hasReadableAttribute = metadata.code === 0 && metadata.body?.schemaVersion === "solidworks-native-properties.v1" &&
          metadata.body?.status === "succeeded" && Array.isArray(metadata.body?.properties) &&
          metadata.body.properties.some(property => typeof property?.name === "string" && property.name.trim() &&
            typeof property?.evaluatedValue === "string" && property.evaluatedValue.trim());
        evidence.push(checkEvidenceItem(capability, hasReadableAttribute ? "ready" : "blocked",
          hasReadableAttribute ? null : "attribute_unavailable", source.sha256));
      } catch (error) {
        const issueCode = error?.message === "company_fixture_missing" ? "fixture_missing"
          : error?.message === "company_fixture_size_invalid" ? "fixture_invalid" : "native_probe_failed";
        evidence.push(checkEvidenceItem(capability, "blocked", issueCode));
      }
      continue;
    }
    try {
      const manifest = await companyAssemblyManifest(path.join(fixturesRoot, "assembly"));
      const requestPath = path.join(temporaryRoot, `company-check-${safe(checkId)}.json`);
      await fs.mkdir(temporaryRoot, { recursive: true });
      await fs.writeFile(requestPath, JSON.stringify(manifest), { flag: "wx" });
      try {
        const analyzed = await runNative(path.join(extractors, component), [requestPath], credential.key, 180_000, 8 * 1024 * 1024);
        const passed = analyzed.code === 0 && analyzed.body?.version === 1 && analyzed.body?.status === "complete" &&
          Array.isArray(analyzed.body?.configurations) && analyzed.body.configurations.length > 0 &&
          analyzed.body.configurations.every(configuration => configuration?.references?.status === "passed" &&
            Array.isArray(configuration?.bom?.rows) && configuration.bom.rows.length > 0);
        evidence.push(checkEvidenceItem(capability, passed ? "ready" : "blocked",
          passed ? null : "assembly_analysis_not_complete", hash(Buffer.from(JSON.stringify(manifest.entries)))));
      } finally { await fs.rm(requestPath, { force: true }); }
    } catch (error) {
      const issueCode = error?.message === "company_fixture_missing" || error?.message === "company_assembly_fixture_incomplete"
        ? "assembly_fixture_missing" : error?.message === "company_fixture_link_not_allowed" ||
          error?.message === "company_fixture_type_invalid" ? "assembly_fixture_invalid" : "assembly_analysis_not_complete";
      evidence.push(checkEvidenceItem(capability, "blocked", issueCode));
    }
  }
  const order = new Map(companyParserCheckCapabilities.map((item, index) => [item.code, index]));
  evidence.sort((left, right) => order.get(left.code) - order.get(right.code));
  return { result: companyCheckResult(evidence), evidence: { version: 1, checkId,
    keyVersion: Number.isSafeInteger(credential.version) ? credential.version : null,
    keyFingerprint: typeof credential.fingerprint === "string" && /^[a-f0-9]{64}$/iu.test(credential.fingerprint)
      ? credential.fingerprint.toLowerCase() : null, capabilities: evidence } };
}

async function processAssembly(credentials, workerId, job, isStopping, probe, sleep) {
  if (!job) return false;
  const base = `/api/assembly-analysis-jobs/${encodeURIComponent(job.jobId)}`;
  const headers = {"x-pdm-assembly-lease":leaseHeader(1,job.leaseBasis)};
  const pulse = () => api(credentials,workerId,`${base}/heartbeat`,{method:"POST",headers});
  const controller = new AbortController();
  const heartbeat = setInterval(() => void pulse().catch(error => {
    if ([401,403,409,426].includes(error.status)) controller.abort();
  }),5000);
  let directory;
  try {
    await pulse();
    const stopped = () => isStopping() || controller.signal.aborted;
    const credential = await documentManagerCredential(credentials,workerId,
      {kind:"assembly_analysis",id:job.jobId,leaseBasis:job.leaseBasis},stopped,probe,sleep);
    directory = await fs.mkdtemp(path.join(jobsRoot,"assembly-"));
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(240000)]);
    const response = await fetch(`${credentials.baseUrl}${base}/content`,{signal,redirect:"error",
      headers:{authorization:`Bearer ${credentials.token}`,"x-pdm-worker-id":workerId,...headers}});
    if (!response.ok || !response.body) throw new Error(`ASSEMBLY_CONTENT_HTTP_${response.status}`);
    const requestPath = await stageAssembly(job,response.body,directory,signal);
    if (stopped()) throw new Error("ASSEMBLY_LEASE_LOST");
    const native = await runJson(path.join(extractors,"AipdmAssemblyAnalyzer.exe"),[requestPath],credential.value,180000,8*1024*1024);
    if (native.body?.version !== 1 || !native.body.status) throw new Error("ASSEMBLY_NATIVE_RESULT_INVALID");
    if (stopped()) throw new Error("ASSEMBLY_LEASE_LOST");
    await completeWithReadback(credentials,workerId,"assembly_analysis",job.jobId,`${base}/complete`,native.body,
      {digest:jsonDigest(native.body),status:native.body.status},headers);
    return true;
  } finally {
    controller.abort();
    clearInterval(heartbeat);
    if (directory) await fs.rm(directory,{recursive:true,force:true});
  }
}

export async function runWindowsWorker({ credentials, workerId, isStopping, log, now = () => performance.now(), sleep = delay }) {
  // One installation owns one device connection. Capability observations travel on its next report.
  let capability = null;
  credentials = { ...credentials, recordCapability: report => { capability = report; } };
  await cleanupStaleJobs();
  const supportsAssembly = await fs.access(path.join(extractors, "AipdmAssemblyAnalyzer.exe")).then(() => true, () => false);
  const claim = (endpoint, body) => api(credentials, workerId, endpoint, { method: "POST", body });
  const probe = createClaimPoll(() => claim("/api/settings-secret-probe-jobs/claim", { workerId, protocolVersion: 2 }), now);
  const preview = createClaimPoll(async () => (await claim("/api/preview-jobs/claim", {
    workerId, leaseProtocolVersion: 2, supportedKinds: ["native_thumbnail_png"],
    supportedExtensions: ["sldprt", "sldasm", "slddrw"]
  }))?.job, now);
  const recognition = createClaimPoll(() => claim("/api/recognition-jobs/claim", {
    workerId, maxAttempts: 2, allowNativeSources: true
  }), now);
  const assembly = createClaimPoll(async () => (await claim("/api/assembly-analysis-jobs/claim", {
    workerId, protocolVersion: 1, parserVersion: "solidworks-document-manager.assembly.v3"
  }))?.job, now);
  let companyCheck = null;
  let checking = null;
  let reportFailure = null;
  const stopped = () => isStopping() || Boolean(reportFailure);
  const report = async busy => {
    const sentCapability = capability;
    const sentCheck = companyCheck;
    const response = await api(credentials, workerId, "/api/windows-service/report", {
      method: "POST", body: { busy, supportsAssembly, companyCheck: sentCheck, capability: sentCapability }
    });
    if (capability === sentCapability) capability = null;
    if (companyCheck === sentCheck) companyCheck = null;
    const id = response?.companyCheckId;
    if (typeof id === "string" && /^[0-9a-f-]{36}$/u.test(id) && !checking) {
      checking = runCompanyParserCheck(credentials, workerId, id)
        .then(result => { companyCheck = { id, ...result }; })
        .catch(() => log("company_parser_check_retry"))
        .finally(() => { checking = null; });
    }
    return response?.kinds ?? [];
  };
  const work = {
    preview: async () => processPreview(credentials, workerId, await preview.take(), stopped, probe, sleep),
    recognition: async () => processRecognition(credentials, workerId, await recognition.take(), stopped, probe, sleep),
    assembly: async () => processAssembly(credentials, workerId, await assembly.take(), stopped, probe, sleep)
  };
  const kinds = supportsAssembly ? ["preview", "recognition", "assembly"] : ["preview", "recognition"];
  let first = 0;
  async function takeOffered(offered) {
    if (offered.includes("probe") && await processProbe(credentials, workerId, await probe.take())) return true;
    if (stopped() || !kinds.some(kind => offered.includes(kind))) return false;
    const readiness = await api(credentials, workerId, "/api/preview-workers/solidworks-document-manager-key?readiness=1");
    if (readiness?.available !== true) {
      recordCapability(credentials, null, "document_manager_credential_waiting");
      return false;
    }
    for (let offset = 0; offset < kinds.length && !stopped(); offset++) {
      const index = (first + offset) % kinds.length;
      if (offered.includes(kinds[index]) && await work[kinds[index]]()) {
        first = (index + 1) % kinds.length;
        return true;
      }
    }
    return false;
  }
  while (!stopped()) {
    let completed = false;
    let timer;
    let pending = null;
    try {
      const offered = await report(false);
      if (offered.length && !stopped()) {
        // Slow CAD work must still update device presence. Never overlap reports.
        timer = setInterval(() => {
          if (!pending && !stopped()) pending = report(true).catch(error => {
            if ([401, 403, 426].includes(error.status)) reportFailure = error;
            else log("device_report_retry", { reason: String(error.message).slice(0, 180) });
          }).finally(() => { pending = null; });
        }, 10_000);
        completed = await takeOffered(offered);
      }
    } catch (error) {
      if ([401, 403, 426].includes(Number(error?.status))) throw error;
      log("worker_cycle_retry", { reason: String(error?.message ?? error).slice(0, 180) });
    } finally {
      clearInterval(timer);
      if (pending) await pending;
    }
    if (!completed) {
      for (let part = 0; part < 2 && !stopped(); part++) await sleep(5_000);
    }
  }
  if (checking) await checking;
  if (reportFailure) throw reportFailure;
}
