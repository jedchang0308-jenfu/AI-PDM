/** Windows only. One immutable DEV-121 source copy and one loopback cluster.
 * Start from the candidate checkout. No scheduler or desktop profile is used.
 * A stop file in the receipt directory requests task-owned cleanup. */
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import pg from "pg";
import { createHash } from "node:crypto";

assert.equal(process.platform, "win32");
assert.ok(process.env.DEV121_SYNTHETIC_FIXTURE);
const root = process.cwd();
const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", windowsHide: true }).trim();
assert.match(commit, /^[a-f0-9]{40}$/u);
const smoke = process.argv[2] === "--smoke";
assert.ok(smoke || process.argv[2] === "--72h");
const label = smoke ? "smoke" : "72h";
const directory = path.join(root, ".tmp", "health121-" + label + "-" + commit.slice(0, 12));
const receipts = path.join(root, "output", "health121", label + "-" + commit.slice(0, 12));
const task = path.join(directory, ".tmp/dev121-shared-target");
const read = (name) => JSON.parse(fs.readFileSync(path.join(task, name)));
const options = { cwd: directory, windowsHide: true };
const space = () => {
  const s = fs.statfsSync(directory);
  return s.bavail * s.bsize;
};
const sizes = (dir) => {
  let bytes = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const name = path.join(dir, entry.name);
    try {
      bytes += entry.isDirectory() ? sizes(name) : fs.statSync(name).size;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  return bytes;
};
const activePort = (port) =>
  new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    s.once("connect", () => {
      s.destroy();
      resolve(true);
    });
    s.once("error", () => resolve(false));
  });
for (const port of [21321, 21322]) assert.equal(await activePort(port), false);
fs.mkdirSync(directory);
fs.mkdirSync(receipts);
const audit = (event) =>
  fs.appendFileSync(path.join(receipts, "status.jsonl"), JSON.stringify({ at: new Date(), ...event }) + "\n");
const env = {
  ...process.env,
  PDM_DATA_DIR: path.join(task, "data"),
  PDM_REPOSITORY_DIR: path.join(task, "repository"),
  NEXT_TELEMETRY_DISABLED: "1",
  CIRCLE_NODE_TOTAL: "1",
};
const launch = (script, ...args) =>
  spawn(process.execPath, [script, ...args], { ...options, env, stdio: "ignore" });
const alive = (child) => child && child.exitCode === null && child.signalCode === null;
const until = async (predicate, ms) => {
  const limit = Date.now() + ms;
  while (!(await predicate())) {
    if (Date.now() > limit) throw new Error("TIMEOUT");
    await sleep(1000);
  }
};
function stopTree(child) {
  if (alive(child))
    execFileSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
}
function archive() {
  const tar = path.join(directory, "input.tar");
  execFileSync(
    "git",
    [
      "archive",
      "--output=" + tar,
      commit,
      "src",
      "scripts",
      "db",
      "config",
      "contracts",
      "package.json",
      "package-lock.json",
      "tsconfig.json",
      "tsconfig.app.json",
      "tsconfig.next.json",
      "next.config.mjs",
      "vitest.config.ts",
    ],
    { windowsHide: true },
  );
  const sha = createHash("sha256").update(fs.readFileSync(tar)).digest("hex");
  execFileSync("tar.exe", ["-xf", tar], options);
  fs.unlinkSync(tar);
  fs.symlinkSync(path.join(root, "node_modules"), path.join(directory, "node_modules"), "junction");
  fs.writeFileSync(path.join(directory, "dev121-pinned.json"), JSON.stringify({ commit, sha }), { flag: "wx" });
  return sha;
}
let app,
  broker,
  driver,
  db,
  cluster,
  stage = "archive";
const runner = process.pid;
const limitBytes = 5 * 1024 ** 3,
  minFree = 5 * 1024 ** 3;
let fail = false;
try {
  assert.ok(space() > minFree + limitBytes);
  const sha = archive();
  audit({ runner, commit, sha, directory, stage, free: space(), limitBytes, minFree });
  stage = "postgres";
  execFileSync(process.execPath, ["scripts/qc-dev121-session-fixture.mjs", "init"], {
    ...options,
    env,
    stdio: "ignore",
  });
  cluster = read("owner.json");
  assert.equal(cluster.root, directory);
  assert.equal(cluster.pgdir, path.join(task, "cluster"));
  db = new pg.Client({
    host: "127.0.0.1",
    port: cluster.port,
    user: "postgres",
    database: cluster.database,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    query_timeout: 8000,
  });
  await db.connect();
  assert.equal(path.resolve((await db.query("show data_directory")).rows[0].data_directory), cluster.pgdir);
  stage = "broker";
  broker = launch("scripts/qc-dev121-session-fixture.mjs", "broker");
  await until(
    async () =>
      alive(broker) &&
      fs.existsSync(path.join(task, "broker/binding.json")) &&
      read("broker/binding.json").status === "READY" &&
      (await activePort(cluster.broker)),
    120000,
  );
  stage = "next";
  app = launch("output/qa/dev121-shared-target/start-pdm.mjs");
  await until(
    async () =>
      alive(app) && fs.existsSync(path.join(task, "business/runtime.json")) && (await activePort(cluster.app)),
    120000,
  );
  const runtime = read("business/runtime.json");
  const processes = path.join(task, "processes.jsonl");
  assert.ok(fs.existsSync(processes), "Missing Next process telemetry");
  stage = "browser";
  driver = launch("scripts/qc-dev121-session-workbench.mjs", "1", smoke ? "0" : "72");
  const declaration = {
    commit,
    runner,
    driver: driver.pid,
    app: runtime.pid,
    appPort: cluster.app,
    brokerRunner: broker.pid,
    brokerPort: cluster.broker,
    pgPort: cluster.port,
    pgPid: Number(fs.readFileSync(path.join(cluster.pgdir, "postmaster.pid"), "utf8").split("\n")[0]),
    directory,
    receipts,
  };
  if (!smoke) await until(() => fs.existsSync(path.join(task, "period.json")), 60000);
  audit({ ...declaration, ...(smoke ? {} : read("period.json")), stage });
  fs.writeFileSync(
    path.join(receipts, "owner.json"),
    JSON.stringify({ ...declaration, ...(smoke ? {} : read("period.json")) }, null, 2),
  );
  stage = "sampling";
  const deadline = smoke ? Date.now() + 12 * 60000 : Date.parse(read("period.json").deadline) + 15 * 60000;
  let scanAt = 0,
    used = 0;
  while (alive(driver)) {
    if (fs.existsSync(path.join(receipts, "stop"))) throw new Error("STOP_REQUESTED");
    assert.ok(Date.now() < deadline && alive(app) && alive(broker));
    if (Date.now() >= scanAt) {
      used = sizes(directory);
      scanAt = Date.now() + 300000;
    }
    const free = space();
    const metrics = (
      await db.query(
        "select count(*)::int as connections, count(*) filter(where wait_event_type='Lock')::int as waiting,pg_database_size(current_database())::text as db_bytes from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid()",
      )
    ).rows[0];
    const stat = fs.statSync(processes);
    const tail = Buffer.alloc(Math.min(32768, stat.size));
    const fd = fs.openSync(processes, "r");
    try {
      fs.readSync(fd, tail, 0, tail.length, stat.size - tail.length);
    } finally {
      fs.closeSync(fd);
    }
    const recent = new Map();
    for (const line of tail
      .toString()
      .split("\n")
      .slice(stat.size > tail.length ? 1 : 0, -1)) {
      const row = JSON.parse(line);
      if (row.at >= Date.now() - 30000) recent.set(row.pid, row);
    }
    audit({ stage, used, free, ...metrics, processes: [...recent.values()] });
    assert.ok(used < limitBytes && free > minFree);
    for (let i = 0; i < 30 && alive(driver); i++) await sleep(1000);
  }
  assert.equal(driver.exitCode, 0);
  if (!smoke) assert.ok(Date.now() >= Date.parse(read("period.json").deadline));
  audit({ stage: "finished" });
} catch (e) {
  fail = true;
  audit({
    stage,
    error: e.code ?? e.name,
    where: e.stack?.split("\n").find((l) => l.includes("session-soak.mjs")),
  });
} finally {
  const cleanupErrors = [];
  async function clean(name, fn) {
    try {
      await fn();
    } catch {
      cleanupErrors.push(name);
    }
  }
  await clean("driver", () => stopTree(driver));
  await clean("app", () => stopTree(app));
  await clean("broker", async () => {
    if (alive(broker)) {
      try {
        await fetch("http://127.0.0.1:21322/__fixture/stop", { signal: AbortSignal.timeout(5000) });
        await until(() => !alive(broker), 12000);
      } finally {
        stopTree(broker);
      }
    }
  });
  await clean("observer", () => db?.end());
  await clean("cluster", () => {
    const owned = path.join(task, "cluster");
    if (fs.existsSync(path.join(owned, "postmaster.pid")))
      execFileSync("C:/Program Files/PostgreSQL/18/bin/pg_ctl.exe", ["-D", owned, "-m", "fast", "-w", "stop"], {
        ...options,
        stdio: "ignore",
      });
  });
  await clean("ports", async () => {
    for (const port of [21321, 21322, cluster?.port].filter(Boolean))
      await until(async () => !(await activePort(port)), 10000);
  });
  await clean("evidence", () => {
    for (const name of ["processes.jsonl", "pdm-query-events.jsonl", "token-events.jsonl"]) {
      if (fs.existsSync(path.join(task, name))) fs.copyFileSync(path.join(task, name), path.join(receipts, name));
    }
    const output = path.join(directory, "output/health121");
    if (fs.existsSync(output))
      for (const name of fs.readdirSync(output))
        if (/^browser-\d+\.jsonl$/u.test(name))
          fs.copyFileSync(path.join(output, name), path.join(receipts, name));
  });
  audit({ stage: "stopped", fail, cleanupErrors });
  if (fail || cleanupErrors.length) process.exitCode = 1;
}
