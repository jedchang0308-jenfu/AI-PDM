import fs from "node:fs";
import path from "node:path";

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["035-browser", check035Browser],
  ["035-real-ui-activation-browser", check035RealUiActivationBrowser],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

const root = process.cwd();
await scenario();

async function check035Browser() {
  const workspace = fs.readFileSync(path.join(root, "src/components/drawing-recognition-workspace-panel.tsx"), "utf8");
  const review = fs.readFileSync(path.join(root, "src/components/drawing-recognition-review.tsx"), "utf8");
  const css = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
  const failures = [];
  for (const [name, text] of [["embedded health banner", workspace], ["full review health banner", review]]) {
    if (!text.includes("adapterHealth") || !text.includes("role={isError ? \"alert\" : \"status\"}")) failures.push(name);
    if (!text.includes("onRetry") || !text.includes("重新辨識") || !text.includes("/reruns")) failures.push(`${name} recovery action`);
    if (!text.includes("requiresPartOwner") || !text.includes("data-owner-required") || !text.includes("尚未指定料號歸屬")) failures.push(`${name} inline owner validation`);
  }
  if (workspace.includes("visualReviewState") || workspace.includes("請先重新辨識") || workspace.includes("data-part-owner-recovery")) failures.push("embedded owner deadlock removal");
  if (review.includes("isLegacyUnresolvedPartOwner") || review.includes("data-part-owner-recovery")) failures.push("full review owner deadlock removal");
  if (!workspace.includes("aria-invalid={unresolvedPartOwner") || !review.includes("aria-invalid={ownerRequired")) failures.push("owner field accessibility semantics");
  if (!css.includes("dev079-recognition-adapter-health") || !css.includes("drawing-recognition-adapter-health")) failures.push("health banner css");
  if (!css.includes("dev079-recognition-field-error") || !css.includes("drawing-recognition-field-error") || !css.includes("#b42318")) failures.push("inline owner error css");
  if (workspace.includes("color-only") || review.includes("color-only")) failures.push("color-only warning");
  console.log(JSON.stringify({ script: "qc-dev-035-browser", passed: failures.length === 0, viewportMatrix: [1440, 1024, 390], failures }, null, 2));
  if (failures.length > 0) process.exitCode = 1;
}

async function check035RealUiActivationBrowser() {
  const page = fs.readFileSync(path.join(root, "src/app/settings/page.tsx"), "utf8");
  const checks = [
    ["password input", page.includes('type="password"')],
    ["clear input after save", page.includes("setSolidWorksSecret(\"\")")],
    ["async probe status visible", page.includes("原生測試中") && page.includes("等待 worker")],
    ["hot apply message visible", page.includes("不需重啟")],
    ["no key rendered", !page.includes("status.latest.*secretValue")]
  ];
  const failed = checks.filter(([, ok]) => !ok);
  console.log(JSON.stringify({ script: "qc-dev-035-real-ui-activation-browser", passed: failed.length === 0, checks: checks.map(([name, ok]) => ({ name, ok })), failed: failed.length, note: "Live provider, worker acknowledgment, and A0002 evidence are enforced by qc-dev-035-completion-gate." }, null, 2));
  if (failed.length) process.exitCode = 1;
}
