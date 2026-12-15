import { stabilizeNextDevelopmentUpdates } from "./lib/dev134-next-browser-stability.mjs";
// Native 1021 acceptance for DEV-134 C07. Run with an isolated local-host binding
// and a case containing drawingId, workId, revisionId, configuration and motherNumber.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium, selectors } from "playwright";
import { verifyAssemblyReturn } from "./lib/dev134-assembly-browser-return.mjs";
import { verifyBomHandoff } from "./lib/dev134-bom-browser-handoff.mjs";
import { verifyDrawingAndPart } from "./lib/dev134-drawing-part-browser.mjs";
import { verifyBomReview } from "./lib/dev129-bom-browser-review.mjs";
import { verifyManualBom } from "./lib/dev129-bom-browser-manual.mjs";
import { verifyCadDecisions } from "./lib/dev129-bom-browser-cad.mjs";
import { verifyDrawingReview } from "./lib/dev129-drawing-independent-review-browser.mjs";
import pg from "pg";

import { verifyReconnect } from "./lib/dev134-bom-browser-reconnect.mjs";

import { verifyBomVersions } from "./lib/dev129-bom-browser-versions.mjs";

import { verifyMixedAssembly } from "./lib/dev129-bom-browser-mixed.mjs";
import { verifyCreateFromAssembly } from "./lib/dev129-bom-browser-create-from-assembly.mjs";
import { verifyBomReadScopes } from "./lib/dev129-bom-browser-access.mjs";
import { verifyReviewedImpact } from "./lib/dev129-bom-browser-impact.mjs";
import { verifyCadOrphan } from "./lib/dev129-bom-browser-orphan.mjs";
import { verifyEmptyBom } from "./lib/dev129-bom-browser-empty.mjs";
const scenarios = new Map([
  ["empty-bom", verifyEmptyBom],
  ["cad-orphan", verifyCadOrphan],
  ["reviewed-impact", verifyReviewedImpact],
  ["bom-access", verifyBomReadScopes],
  ["assembly-newcad", verifyCreateFromAssembly],
  ["mixed-assembly", verifyMixedAssembly],
  ["bom-versions", verifyBomVersions],
  ["bom-reconnect", verifyReconnect],
  ["assembly-return", verifyAssemblyReturn], ["bom-handoff", verifyBomHandoff],
  ["drawing-part", verifyDrawingAndPart], ["bom-review", verifyBomReview],
  ["manual-bom", verifyManualBom], ["cad-decisions", verifyCadDecisions],
  ["drawing-review", verifyDrawingReview]
]);
const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "http://localhost:1021";
const checkOnly = process.argv[2] === "--check";
const cases = process.argv.slice(checkOnly ? 3 : 2);
assert.equal(cases.length, 2, "Usage: node scripts/qc-dev134-assembly-return.mjs [--check] <isolated-binding.json> <case.json>");
const [bindingPath, casePath] = cases.map(file => path.resolve(file));
const binding = JSON.parse(await readFile(bindingPath, "utf8"));
const fixture = JSON.parse(await readFile(casePath, "utf8"));
const db = new URL(binding.databaseUrl);
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(db.hostname));
assert.match(db.pathname, /^\/jenfu_local_dev134_[a-z0-9_]+$/);
assert.equal(binding.origins?.standalone, origin);
assert.equal(binding.dataServiceMode, "external");
assert.ok(!binding.dataServiceCli);
for (const key of ["dataDirectory", "repositoryDirectory"]) {
  const relative = path.relative(path.dirname(bindingPath), binding[key]);
  assert.ok(relative && !relative.startsWith("..") && !path.isAbsolute(relative), "Fixture paths must belong to the isolated binding");
}
for (const key of ["drawingId", "workId", "revisionId", "configuration", "motherNumber"]) {
  assert.ok(typeof fixture[key] === "string" && fixture[key].trim(), "Missing fixture field: " + key);
}

// The calling task restores the daily service. This runner only owns its child.
const probe = createServer();
await new Promise((resolve, reject) => {
  probe.once("error", reject);
  probe.listen(1021, "127.0.0.1", resolve);
});
await new Promise(resolve => probe.close(resolve));
// Read the exact work and migration from the candidate, before login can acquire a lease.
const database = new pg.Client({connectionString: binding.databaseUrl, connectionTimeoutMillis: 4000});
await database.connect();
try {
  await database.query("BEGIN READ ONLY");
  const {rows} = await database.query(`SELECT state.revision_id,
    to_regclass('ai_pdm_core.pdm_boms') IS NOT NULL AS has_bom,
    to_regclass('ai_pdm_core.workbench_edit_leases') IS NOT NULL AS has_leases
    FROM ai_pdm_core.drawing_revision_works work JOIN ai_pdm_core.canonical_workbench_states state
      ON state.work_id=work.id AND state.company_id=work.company_id
    JOIN ai_pdm_core.drawing_revisions revision ON revision.id=state.revision_id AND revision.company_id=state.company_id
    JOIN ai_pdm_core.pdm_workbench_aggregates aggregate ON aggregate.company_id=state.company_id
      AND aggregate.entity_type=state.entity_type AND aggregate.canonical_entity_id=state.canonical_entity_id
    WHERE work.id=$1 AND work.drawing_id=$2 AND state.handling='owner'`, [fixture.workId, fixture.drawingId]);
  assert.equal(rows.length, 1, "Expected one editable isolated drawing work");
  assert.equal(rows[0].revision_id, fixture.revisionId);
  assert.ok(rows[0].has_bom && rows[0].has_leases, "Candidate migrations are required");
  await database.query("ROLLBACK");
} finally { await database.end(); }
if (checkOnly) {
  console.log("READY: isolated source, exact drawing revision, migrations and port 1021");
  process.exit(0);
}
const host = fork(path.join(root, "scripts/local-host.mjs"), ["--standalone", "--no-browser"], {
  cwd: root, env: { ...process.env, PDM_LOCAL_HOST_BINDING: bindingPath,
    PDM_NUMBER_LIFECYCLE_V2: "true", PDM_UNIFIED_DRAWING_WORKBENCH_V1: "true", PDM_DRAWING_RECOGNITION_V1: "true" },
  stdio: ["ignore", "pipe", "pipe", "ipc"], windowsHide: true
});
// Only a Ready signal from this launch authorizes navigation to the port.
const closed = once(host, "exit");
let browser;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("Isolated 1021 host did not become ready")), 120_000);
    let recent = "";
    function output(chunk) {
      recent = (recent + chunk.toString().replace(/\x1b\[[0-9;]*m/g, "")).slice(-4096);
      if (/Ready in \d/.test(recent)) finish();
    }
    function exited() { finish(new Error("Isolated 1021 host exited before readiness")); }
    function finish(error) {
      clearTimeout(timer); host.off("exit", exited);
      host.stdout.off("data", output); host.stderr.off("data", output);
      if (error) reject(error); else resolve();
    }
    host.stdout.on("data", output); host.stderr.on("data", output); host.once("exit", exited);
  });
  host.stdout.resume(); host.stderr.resume();
  for (const pathname of ["/api/auth/mode", "/api/auth/local-host"]) {
    const readiness = await fetch(origin + pathname, {signal: AbortSignal.timeout(90_000)});
    assert.ok(readiness.ok, "Native local login readiness " + pathname + " " + readiness.status);
    await readiness.json();
  }
  browser = await chromium.launch({ headless: true, ...(process.platform === "win32" && {channel: "msedge"}) });
  const context = await browser.newContext();
  await stabilizeNextDevelopmentUpdates(context);
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  page.setDefaultNavigationTimeout(90_000);
  selectors.setTestIdAttribute("data-bom-key");
  const scenario = fixture.scenario ?? "assembly-return";
  const verify = scenarios.get(scenario);
  assert.ok(verify, "Unknown acceptance scenario: " + scenario);
  if (scenario !== "assembly-return") {
    await page.goto(origin + "/login?returnTo=%2Fnumbering%2Fassembly-boms");
    await page.getByRole("button", {name: fixture.actorLabel || "PDM 測試研發", exact:true}).click();
    await page.waitForURL(url => url.pathname === "/numbering/assembly-boms");
  }
  await verify({browser, page, origin, fixture, motherNumber:fixture.motherNumber, ...fixture.inputs});
} finally {
  try { await browser?.close(); }
  finally {
    if (host.connected) host.send("shutdown", () => {});
    const timeout = new AbortController();
    try {
      await Promise.race([closed, delay(60_000, null, {signal:timeout.signal}).then(() => {throw new Error("Isolated 1021 shutdown timed out");})]);
    } finally { timeout.abort(); }
  }
}
