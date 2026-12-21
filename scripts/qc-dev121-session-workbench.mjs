/** Drive the isolated DEV-015 synthetic broker and a real PDM Next process.
 * Never accept a session, external URL or a live database from the command line. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { setTimeout as sleep } from "node:timers/promises";
import { execFileSync } from "node:child_process";

const task = path.resolve(".tmp/dev121-shared-target");
const read = (name) => JSON.parse(fs.readFileSync(path.join(task, name)));
const owner = read("owner.json");
const broker = read("broker/binding.json");
const runtime = read("business/runtime.json");
assert.equal(owner.root, process.cwd());
assert.equal(runtime.project, owner.root);
assert.equal(runtime.port, owner.app);
assert.equal(broker.status, "READY");
assert.equal(broker.database.host, "127.0.0.1");
assert.equal(broker.database.port, owner.port);
assert.equal(broker.database.databaseName, owner.database);
assert.match(owner.database, /^dev014_[a-f0-9]{20}$/u);
for (const port of [owner.app, owner.broker])
  assert.ok(Number.isInteger(port) && port >= 21300 && port < 21400);
const compiled = process.env.DEV121_COMPILED_PAIR === "1";
const loopback = compiled ? "https://127.0.0.1:" : "http://127.0.0.1:";
const origin = loopback + owner.app;
assert.equal(broker.origin, loopback + owner.broker);
assert.equal(broker.callbacks["ai-pdm"], origin + "/api/auth/jenfu-sso/callback");
const rounds = Number(process.argv[2] ?? 3);
const duration = Number(process.argv[3] ?? 0);
if (compiled) assert.ok(rounds <= 21);
assert.ok(Number.isInteger(rounds) && rounds > 0 && rounds <= 100);
assert.ok(duration === 0 || (compiled && rounds === 1 && duration === 6));
const file = path.resolve("output/health121", "browser-" + Date.now() + ".jsonl");
fs.mkdirSync(path.dirname(file), { recursive: true });
const record = (data) => {
  const line = JSON.stringify({ at: new Date(), ...data });
  fs.appendFileSync(file, line + "\n");
  console.log(line);
};
const git = (...args) => execFileSync("git", args, { encoding: "utf8", windowsHide: true }).trim();
const pinned = path.resolve("dev121-pinned.json");
const source = fs.existsSync(pinned) ? JSON.parse(fs.readFileSync(pinned)).commit : git("rev-parse", "HEAD");
const pin = () => {
  assert.equal(read("business/runtime.json").pid, runtime.pid);
  if (fs.existsSync(pinned)) {
    assert.equal(JSON.parse(fs.readFileSync(pinned)).commit, source);
    assert.match(source, /^[a-f0-9]{40}$/u);
    return;
  }
  assert.equal(git("rev-parse", "HEAD"), source);
  if (duration)
    assert.equal(
      git(
        "status",
        "--porcelain",
        "--",
        "src",
        "scripts",
        "package.json",
        "package-lock.json",
        "next.config.mjs",
      ),
      "",
    );
};
pin();
const queries = path.join(task, "pdm-query-events.jsonl");
let offset = fs.existsSync(queries) ? fs.statSync(queries).size : 0;
function counters() {
  const end = fs.statSync(queries).size;
  const bytes = Buffer.alloc(end - offset);
  const file = fs.openSync(queries, "r");
  try {
    fs.readSync(file, bytes, 0, bytes.length, offset);
  } finally {
    fs.closeSync(file);
  }
  offset = end;
  const events = bytes
    .toString()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return {
    sql: events.length,
    upstream: events.filter((e) => e.upstream).length,
    registry: events.filter((e) => e.registry).length,
  };
}
const browser = await chromium.launch({
  channel: "msedge",
  headless: true,
  ...(compiled
    ? { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--no-proxy-server"] }
    : {}),
});
const started = Date.now();
const deadline = started + duration * 3600000;
if (duration)
  fs.writeFileSync(
    path.join(task, "period.json"),
    JSON.stringify({
      pid: process.pid,
      source,
      started: new Date(started),
      deadline: new Date(deadline),
      file,
    }),
    { flag: "wx" },
  );
const steps = new Map([
  ["/api/auth/jenfu-sso/start", "start"],
  ["/api/sso/authorize", "authorize"],
  ["/api/auth/jenfu-sso/callback", "callback"],
  ["/api/auth/me", "me"],
  ["/api/numbering/permissions", "permissions"],
  ["/api/parts/workbench", "list"],
  ["/api/numbering/series-codes", "series"],
]);
record({ source, browser: browser.version(), app: runtime.pid, rounds, duration, file });
let failed = 0;
async function cycle(index) {
  const context = await browser.newContext({ ignoreHTTPSErrors: compiled });
  try {
    const login = await context.request.get(broker.origin + "/__fixture/login", { maxRedirects: 0 });
    assert.equal(login.status(), 303);
    const page = await context.newPage();
    page.setDefaultTimeout(compiled ? 30000 : index === 0 ? 240000 : 60000);
    let item;
    let begin;
    const ms = () => Math.round(performance.now() - begin);
    let apiRequests = 0;
    page.on("request", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (pathname.startsWith("/api/")) apiRequests++;
      if (item && pathname === "/api/auth/me") item.meStart ??= ms();
    });
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (!item || !url.pathname.startsWith("/api/")) return;
      const step =
        steps.get(url.pathname) ?? (url.pathname.startsWith("/api/parts/workbench/") ? "detail" : "other");
      item.responses.push([step, response.status(), ms()]);
    });
    for (const journey of ["sso", "reopen", "switch"]) {
      item = null;
      if (journey === "sso")
        await page.goto(origin + "/login?returnTo=%2Fparts", { waitUntil: "domcontentloaded" });
      if (journey === "switch") {
        await page.locator('nav a[href="/numbering/search"]').first().click();
        await page.getByRole("heading", { name: "編號搜尋", exact: true }).waitFor();
      }
      if (journey === "sso")
        await page.getByRole("button", { name: "使用 Google 登入", exact: true }).waitFor();
      if (fs.existsSync(queries)) counters();
      item = { index, journey, responses: [] };
      begin = performance.now();
      try {
        const identity =
          journey === "switch"
            ? null
            : page
                .waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/me")
                .then(
                  async (response) =>
                    response.ok() && (await response.json()).session.principalId === broker.principalId,
                )
                .catch(() => false);
        if (journey === "sso")
          await page.getByRole("button", { name: "使用 Google 登入", exact: true }).click();
        if (journey === "reopen") await page.goto(origin + "/parts", { waitUntil: "domcontentloaded" });
        if (journey === "switch") await page.locator('nav a[href="/parts"]').first().click();
        const row = page.locator("button.canonical-row-open").filter({ hasText: "A0121-P01" }).first();
        await row.waitFor();
        item.visible = ms();
        if (identity) assert.ok(await identity, "unexpected identity");
        await row.click();
        await page.locator('[data-section="part-attachments"]').waitFor();
        item.action = ms();
        for (const step of journey === "switch" ? ["detail"] : ["list", "detail"])
          assert.ok(
            item.responses.some(([s, status]) => s === step && status === 200),
            step,
          );
        if (journey === "sso")
          for (const step of ["start", "authorize", "callback"]) {
            assert.ok(
              item.responses.some(([s, status]) => s === step && status >= 200 && status < 400),
              step,
            );
          }
        assert.ok(!item.responses.some(([, status]) => status >= 500), "server error");
        item.ok = true;
      } catch (error) {
        item.ok = false;
        item.failure = error.name;
        item.elapsed = ms();
        failed++;
      }
      record({ ...item, ...(fs.existsSync(queries) ? counters() : {}) });
      if (!item.ok) break;
    }
    if (compiled && !duration && item.ok && process.env.DEV121_CHECK_RECOVERY !== "1") {
      await page.locator(".jf-account").click();
      const [logout] = await Promise.all([
        page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/logout"),
        page.getByRole("button", { name: "登出", exact: true }).first().click(),
      ]);
      assert.ok(logout.ok());
      assert.equal((await context.request.get(origin + "/api/auth/me")).status(), 401);
      record({ index, logout: true });
    } else if (item.ok && (duration || index === rounds - 1)) {
      // Attribute any already-issued supplemental detail request to the click.
      const before = apiRequests;
      const pendingAtStart = item.responses.length;
      await sleep(duration ? 60000 : 3000);
      record({
        index,
        idleRequests: apiRequests - before,
        completedWhileIdle: item.responses.length - pendingAtStart,
        ...counters(),
      });
      const account = () =>
        page.evaluate(async () => {
          try {
            const res = await fetch("/api/auth/me", { cache: "no-store" });
            return res.ok ? (await res.json()).session.principalId : res.status;
          } catch {
            return "offline";
          }
        });
      await context.setOffline(true);
      try {
        assert.equal(await account(), "offline");
      } finally {
        await context.setOffline(false);
      }
      assert.equal(await account(), broker.principalId);
      record({ index, recovered: true });
      const other = await context.newPage();
      await other.goto(origin + "/parts", { waitUntil: "domcontentloaded" });
      await other.locator("button.canonical-row-open").first().waitFor({ timeout: 60000 });
      await other.locator(".jf-account").click();
      const [logout] = await Promise.all([
        other.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/logout", { timeout: 60000 }),
        other
          .getByRole("button", { name: "登出", exact: true })
          .first()
          .click({ timeout: 60000 }),
      ]);
      assert.ok(logout.ok());
      await page.locator("button.canonical-row-open").first().waitFor({ state: "detached" });
      assert.equal(await account(), 401);
      record({ index, tabLogout: true });
    }
  } finally {
    await context.close();
  }
}
try {
  let index = 0;
  do {
    pin();
    const priorFailures = failed;
    const cycleStart = Date.now();
    try {
      await cycle(index);
    } catch (error) {
      failed++;
      record({
        index,
        failure: error.name,
        where: error.stack?.split("\n").find((line) => line.includes("at cycle(")),
        ok: false,
      });
    }
    index++;
    if (duration) {
      record({ cycle: index, failed, elapsedMs: Date.now() - cycleStart, success: priorFailures === failed });
      // Limit each cycle to one login per two minutes, including failures.
      await sleep(Math.max(0, Math.min(deadline, cycleStart + 120000) - Date.now()));
    }
  } while (duration ? Date.now() - started < duration * 3600000 : index < rounds);
} finally {
  await browser.close();
  record({ finished: true, elapsedMs: Date.now() - started, failed });
}
if (failed) process.exitCode = 1;
