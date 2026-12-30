// Run from a clean Windows checkout. Only creates a local image, never pushes.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { verifyDev125WindowsInstallerArtifact } from "./lib/dev125-windows-installer-artifact.mjs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
// The temporary index exports only committed inputs, including on CI.
const sourceRevision = git("rev-parse", "HEAD");
const version = "stg." + sourceRevision.slice(0, 16);
const site = "https://ai-pdm-stg-1055054506544.asia-east1.run.app";
mkdirSync(".tmp", { recursive: true });
const root = mkdtempSync(resolve(".tmp", "processor-"));
const context = join(root, "context");
mkdirSync(context);
const env = { ...process.env, GIT_INDEX_FILE: join(root, "index") };
execFileSync("git", ["read-tree", sourceRevision], { env });
execFileSync("git", ["-c", "core.autocrlf=false", "checkout-index", "--all",
  "--prefix=" + context.replaceAll("\\", "/") + "/"], { env });
const run = (command, args) => execFileSync(command, args, { stdio: "inherit" });
run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
  join(context, "scripts/build-dev125-windows-installer.ps1"), "-BaseUrl", site,
  "-Version", version, "-SourceRevision", sourceRevision]);
const output = join(context, ".tmp/dev125-windows-installer");
const installer = verifyDev125WindowsInstallerArtifact({ root: output, sourceRevision, requireBuildEvidence: true });
const { product } = JSON.parse(readFileSync(join(output, "build-evidence.json"), "utf8"));
if (product.baseUrl !== site || product.version !== version || product.sourceRevision !== sourceRevision ||
    installer.version !== version || installer.fileName !== "AI-PDM-Windows-Setup-" + version + ".exe")
  throw Error("STG_INSTALLER_MISMATCH");
mkdirSync(join(context, "worker-downloads/windows-service"), { recursive: true });
for (const file of installer.relativeFiles) copyFileSync(join(output, file), join(context, file));
verifyDev125WindowsInstallerArtifact({ root: context, sourceRevision });
console.log({ sourceRevision, version, sha256: installer.sha256, root });
if (process.argv.includes("--package-only")) {
  for (const file of [...installer.relativeFiles, "build-evidence.json"]) {
    const target = join(".tmp/stg-processor", file);
    mkdirSync(join(target, ".."), { recursive: true });
    copyFileSync(join(output, file), target);
  }
} else run("docker", ["build", "--target", "runner", "--build-arg", "DEV125_INSTALLER_REQUIRED=true",
  "--build-arg", "SOURCE_REVISION=" + sourceRevision, "--build-arg", "SOURCE_VERSION=" + sourceRevision,
  "--build-arg", "SOURCE_STATE=frozen", "-t", "ai-pdm-stg:" + version, context]);
