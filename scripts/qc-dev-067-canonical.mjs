import fs from "node:fs";
import path from "node:path";

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";

// The unified drawer was replaced in 3324cf82b. Keep the original checks for
// legacy sources. A mixed tree must fail rather than silently select a subset.
const canonical = "src/components/canonical-pdm-workbench.tsx";
const suites = [
  "src/components/canonical-preview-media.status.test.tsx",
  "src/components/canonical-preview-media.dev122.test.tsx",
  "src/app/api/pdm/review-requests/[requestId]/targets/principal-targets.test.ts",
  "src/app/api/pdm/file-assets/[fileAssetId]/principal-review-file.test.ts",
  "src/app/api/pdm/relations/[rootId]/matrix/principal-matrix.test.ts",
  "src/app/api/pdm/review-requests/[requestId]/decisions/principal-decision.test.ts",
  "src/app/api/pdm/review-requests/[requestId]/principal-review-detail.test.ts",
  "src/components/canonical-drawing-change-workspace.permissions.test.tsx",
  "src/components/canonical-pdm-workbench.approved-navigation.test.tsx",
  "src/components/canonical-pdm-workbench.navigation.test.tsx",
  "src/components/canonical-pdm-workbench.preview-detail.test.tsx",
  "src/components/canonical-review-package-workspace.decision.test.tsx",
  "src/components/canonical-workbench-drawer.history.test.tsx",
  "src/lib/pdm-canonical-command.test.ts",
  "src/lib/pdm-canonical-workbench-contract.error.test.ts",
  "src/lib/pdm-canonical-workbench-state.test.ts",
  "src/lib/pdm-canonical-workbench.preview.test.ts",
  "src/lib/pdm-principal-canonical-workbench-read.test.ts",
  "src/lib/pdm-principal-review-resource.test.ts",
  "src/lib/pdm-review-package-lifecycle.test.ts",
  "src/lib/repositories/pdm-work-review-async-repository.test.ts",
  "src/lib/repositories/pdm-workbench-read-snapshot.test.ts",
  "src/lib/repositories/relation-formal-authority-principal.test.ts"
];

export function isCanonical() {
  const markers = [canonical, "src/lib/pdm-principal-canonical-workbench-read.test.ts"];
  const old = ["src/lib/pdm-entity-detail-policy.ts", "src/lib/pdm-entity-detail.ts",
    "src/components/unified-pdm-entity-detail-drawer.tsx"];
  if (!fs.existsSync(canonical)) return false;
  if (!markers.every(f => fs.existsSync(f)) || old.some(f => fs.existsSync(f))) {
    throw new Error("Mixed DEV-067 sources; check the worktree before testing");
  }
  return true;
}

// Multiple DEV-067 checks can share one successful run in the same process.
// A failing or incomplete result is never cached.
let verified = false;
export function checkCanonical() {
  if (verified) return;
  for (const file of [canonical, ...suites]) {
    if (!fs.statSync(file).isFile()) throw new Error("Missing DEV-067 input: " + file);
  }
  for (const source of ["pdm-canonical-workbench-contract", "pdm-canonical-workbench", "pdm-entity-detail-contract"]) {
    if (/payload_json|snapshotJson/.test(fs.readFileSync("src/lib/" + source + ".ts", "utf8"))) {
      throw new Error("Unexpected raw review payload in " + source);
    }
  }
  const require = createRequire(import.meta.url);
  const runner = path.join(path.dirname(require.resolve("vitest/package.json")), "vitest.mjs");
  const dir = fs.mkdtempSync(path.join(tmpdir(), "pdm-067-"));
  try {
    const report = path.join(dir, "result.json");
    const run = spawnSync(process.execPath, [runner, "run", "--maxWorkers=3",
      "--reporter=default", "--reporter=json", "--outputFile.json=" + report, ...suites],
      { stdio: "inherit" });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error("DEV-067 canonical tests failed");
    const result = JSON.parse(fs.readFileSync(report, "utf8"));
    for (const file of suites) {
      const entry = result.testResults.find(item => path.resolve(item.name) === path.resolve(file));
      if (!entry?.assertionResults.length || entry.assertionResults.some(test => test.status !== "passed")) {
        throw new Error("DEV-067 incomplete suite: " + file);
      }
    }
    verified = true;
    console.log("DEV-067 verified", suites.length, "suites,", result.numPassedTests, "tests");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
