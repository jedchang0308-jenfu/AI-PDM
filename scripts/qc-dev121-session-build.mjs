/** Isolated, single-worker browser comparison. This is not a release artifact. */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

export const dist = ".tmp/dev121-compiled";
const git = (...args) => execFileSync("git", args, { encoding: "utf8", windowsHide: true }).trim();
const hash = (input) => createHash("sha256").update(input).digest("hex");
export function buildRoot(commit) {
  assert.match(commit, /^[0-9a-f]{40}$/u);
  assert.equal(git("rev-parse", commit + "^{commit}"), commit);
  assert.equal(git("diff", "--name-only", commit, "--", "package.json", "package-lock.json"), "");
  return path.resolve(".tmp", "dev121-built-" + commit.slice(0, 12));
}
function build(commit) {
  assert.ok(!process.env.K_SERVICE && !process.env.K_REVISION && !process.env.FUNCTION_TARGET);
  const cwd = buildRoot(commit);
  const availableMiB = Math.floor(os.freemem() / 1048576);
  console.log({ availableMiB, commit, cwd });
  assert.ok(availableMiB >= 1950, "Defer local build until other work releases memory");
  const stats = fs.statfsSync(process.cwd());
  assert.ok(stats.bavail * stats.bsize > 6 * 1024 ** 3);
  fs.mkdirSync(cwd);
  const archive = path.join(cwd, "inputs.tar");
  git(
    "archive",
    "--output=" + archive,
    commit,
    "src",
    "config",
    "db",
    "contracts",
    "package.json",
    "package-lock.json",
    "next.config.mjs",
    "tsconfig.json",
    "tsconfig.app.json",
    "tsconfig.next.json",
    "scripts/lib/preview-worker-lease.mjs",
    "scripts/lib/preview-worker-lease.d.mts",
  );
  const inputs = hash(fs.readFileSync(archive));
  execFileSync("tar.exe", ["-xf", archive], { cwd, windowsHide: true });
  fs.unlinkSync(archive);
  fs.symlinkSync(path.resolve("node_modules"), path.join(cwd, "node_modules"), "junction");
  const config = path.join(cwd, "next.config.mjs");
  // Externalize only the synthetic broker's caller identity adapter so that the
  // process can inject a loopback-only fake Google provider without cloud access.
  const settings = fs
    .readFileSync(config, "utf8")
    .replace(
      'serverExternalPackages: ["pdfjs-dist"]',
      'experimental: { webpackMemoryOptimizations: true }, serverExternalPackages: ["pdfjs-dist", "google-auth-library"]',
    );
  assert.ok(settings.includes("webpackMemoryOptimizations"));
  fs.writeFileSync(config, settings);
  const data = path.join(cwd, ".runtime-data");
  fs.mkdirSync(path.join(data, "repository"), { recursive: true });
  execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "build", "--webpack"], {
    cwd,
    windowsHide: true,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      PDM_DB_PROVIDER: "sqlite",
      PDM_DATA_DIR: data,
      PDM_REPOSITORY_DIR: path.join(data, "repository"),
      PDM_NEXT_DIST_DIR: dist,
      PDM_NEXT_TSCONFIG_PATH: "tsconfig.next.json",
      PDM_BUILD_COMMIT: commit,
      CIRCLE_NODE_TOTAL: "1",
      NODE_OPTIONS: "--max-old-space-size=1536",
    },
  });
  const id = fs.readFileSync(path.join(cwd, dist, "BUILD_ID"), "utf8");
  const info = { commit, inputs, config: hash(settings), id, workers: 1 };
  fs.writeFileSync(path.join(cwd, "built.json"), JSON.stringify(info), { flag: "wx" });
  console.log(info);
}
if (process.argv[1] === import.meta.filename) build(process.argv[2]);
