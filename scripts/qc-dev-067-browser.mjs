import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { isCanonical } from "./qc-dev-067-canonical.mjs";

const require = createRequire(import.meta.url);
const lock = require("../package-lock.json");
const pin = require("../package.json").devDependencies.playwright;
const core = createRequire(require.resolve("playwright"));
assert.match(pin, /^\d+\.\d+\.\d+$/);
for (const [name, loader] of [["playwright", require], ["playwright-core", core]]) {
  assert.equal(lock.packages["node_modules/" + name].version, pin);
  assert.equal(loader(name + "/package.json").version, pin, name + " differs from the locked version");
}
if (!isCanonical()) {
  assert.ok(require("node:fs").existsSync("src/components/unified-pdm-entity-detail-drawer.tsx"), "No supported workbench source");
  await import("./qc-dev-067-browser-legacy.mjs");
} else {
  // This runner checks a unique database marker, uses real local Principal login
  // and verifies teardown. Reject a successful exit with missing browser evidence.
  const run = spawnSync(process.execPath, ["--experimental-transform-types","--experimental-loader",
    "./scripts/qc-ts-path-loader.mjs","scripts/qc-draft-numbering-delete-repository-postgres.mjs"], {
    env:{...process.env,DEV132_API_ACCEPTANCE:"1",DEV133_API_ACCEPTANCE:"1",DEV067_BROWSER:"1"},
    encoding:"utf8", stdio:["ignore","pipe","inherit"], maxBuffer: 8*1024*1024
  });
  if (run.error) throw run.error;
  process.stdout.write(run.stdout);
  assert.equal(run.status,0,"DEV067 integration failed");
  const checks = run.stdout.split(/\r?\n/).filter(line=>line.startsWith("DEV133 "));
  for (const width of [1440,1024,768,390]) {
    for (const route of ["/parts","/numbering/drawings","/numbering/search"]) {
      assert.ok(checks.includes("DEV133 detail "+route+" "+width), route+" "+width);
    }
  }
  assert.ok(checks.includes("DEV133 pending review and return"));
  assert.ok(checks.includes("DEV133 keyboard and retired endpoint"));
  assert.ok(run.stdout.split(/\r?\n/).some(line=>line.startsWith('{"apiAcceptance":{"status":"PASS"')));
  console.log("DEV067 PASS, Playwright "+pin);
}
