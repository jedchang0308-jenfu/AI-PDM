/** One sequential sample from a pinned compiled build, isolated PG and synthetic broker. */
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { execFileSync, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { once } from "node:events";
import assert from "node:assert/strict";
import pg from "pg";
import { buildRoot, dist } from "./qc-dev121-session-build.mjs";

const commit = process.argv[2];
const endurance = process.argv[3] === "--6h";
const smoke = process.argv[3] === "--smoke";
const orgRepo = process.env.DEV121_ORG_115_REPO;
if (endurance) assert.ok(orgRepo, "Use the same OrgMaster 115 inputs as the compiled preflight");
const revision = "286fe7ff80dde53a985383f3358d053c27721ec1";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
// Exact, ordered synthetic fixture inputs from the owner's PG18 comparison.
// Neither the provider checkout nor an existing database is a write target.
function orgInputs() {
  if (!orgRepo) return [];
  assert.ok(path.isAbsolute(orgRepo));
  const show = (...args) =>
    execFileSync("git", ["-C", orgRepo, ...args], { windowsHide: true, stdio: "pipe" });
  const names = show("ls-tree", "-r", "--name-only", revision, "db/migrations")
    .toString("utf8")
    .split(/\r?\n/)
    .filter((n) =>
      /^db\/migrations\/(097|098|099|100|101|103|104|108|109|110|111|112|113|114|115)_[a-z0-9_]+\.sql$/u.test(
        n,
      ),
    )
    .sort();
  assert.equal(names.length, 15);
  const files = names.map((n) => [n, show("show", revision + ":" + n)]);
  const manifest = Object.fromEntries(files.map(([n, bytes]) => [n, digest(bytes)]));
  assert.equal(
    digest(JSON.stringify(manifest)),
    "495e79e9f929474458e77e7dae6deb005fd9d16bc6a07b7471d66902e3729eec",
  );
  return files;
}
const rounds = endurance || smoke ? 1 : Number(process.argv[3] ?? 3);
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 21);
assert.ok(!process.env.K_SERVICE && !process.env.K_REVISION && !process.env.FUNCTION_TARGET);
const cwd = buildRoot(commit);
const upstream = orgInputs();
const info = JSON.parse(fs.readFileSync(path.join(cwd, "built.json")));
assert.equal(info.commit, commit);
assert.equal(info.id, fs.readFileSync(path.join(cwd, dist, "BUILD_ID"), "utf8"));
assert.equal(
  info.config,
  createHash("sha256")
    .update(fs.readFileSync(path.join(cwd, "next.config.mjs")))
    .digest("hex"),
);
const host = "127.0.0.1";
const ports = [21321, 21322, 21323, 21324];
const listening = (port) =>
  new Promise((resolve) => {
    const socket = net.connect(port, host);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
for (const port of ports) assert.ok(!(await listening(port)), "Reserved loopback port already in use");
assert.ok(os.freemem() >= 1150 * 1048576, "Defer browser until other builds finish");
const label = endurance ? "6h-" + commit.slice(0, 12) : "pair-" + commit.slice(0, 12) + "-" + Date.now();
const run = path.resolve(".tmp", label);
const receipt = path.resolve("output/health121", label);
const task = path.join(run, ".tmp/dev121-shared-target");
const free = () => {
  const fsInfo = fs.statfsSync(process.cwd());
  return fsInfo.bavail * fsInfo.bsize;
};
const minFree = 5 * 1024 ** 3,
  maxBytes = 3 * 1024 ** 3;
assert.ok(free() > minFree + maxBytes);
fs.mkdirSync(path.dirname(receipt), { recursive: true });
fs.mkdirSync(receipt);
fs.mkdirSync(run);
const audit = (row) =>
  fs.appendFileSync(path.join(receipt, "run.jsonl"), JSON.stringify({ at: Date.now(), ...row }) + "\n");
const read = (file) => JSON.parse(fs.readFileSync(path.join(task, file)));
const env = {
  ...process.env,
  DEV121_COMPILED_PAIR: "1",
  DEV121_CHECK_RECOVERY: smoke ? "1" : "0",
  PDM_DATA_DIR: path.join(task, "data"),
  PDM_REPOSITORY_DIR: path.join(task, "repository"),
  NEXT_TELEMETRY_DISABLED: "1",
  CIRCLE_NODE_TOTAL: "1",
};
for (const key of [
  "GOOGLE_APPLICATION_CREDENTIALS",
  "JENFU_SSO_IMPERSONATE_SERVICE_ACCOUNT",
  "PDM_LOCAL_HOST_MODE",
  "NODE_OPTIONS",
])
  delete env[key];
const options = { cwd: run, windowsHide: true, stdio: "ignore", env };
const guard = async (check, limit = 60000) => {
  const deadline = Date.now() + limit;
  while (!(await check())) {
    if (Date.now() > deadline) throw Error("Timeout");
    await sleep(250);
  }
};
const live = (p) => p && p.exitCode === null && p.signalCode === null;
function bytesIn(dir) {
  let size = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const file = path.join(dir, entry.name);
    try {
      size += entry.isDirectory() ? bytesIn(file) : fs.statSync(file).size;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return size;
}
async function monitor(driver, deadline) {
  const telemetry = path.join(task, "processes.jsonl");
  let nextScan = 0,
    used = 0;
  while (live(driver)) {
    assert.ok(live(app) && live(broker) && Date.now() < deadline + 180000);
    if (fs.existsSync(path.join(receipt, "stop"))) throw Error("STOP_REQUESTED");
    if (Date.now() >= nextScan) {
      used = bytesIn(run) + bytesIn(receipt);
      nextScan = Date.now() + 300000;
    }
    const db = (
      await observer.query(`select count(*)::integer as connections,
      count(*) filter(where wait_event_type='Lock')::integer as waiting,pg_database_size(current_database())::text as db_bytes
      from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid()`)
    ).rows[0];
    const status = { at: Date.now(), used, free: free(), freeMemory: os.freemem(), ...db };
    fs.appendFileSync(path.join(receipt, "status.jsonl"), JSON.stringify(status) + "\n");
    assert.ok(
      status.free > minFree && used < maxBytes && Date.now() - fs.statSync(telemetry).mtimeMs < 90000,
    );
    for (let i = 0; i < 15 && live(driver); i++) await sleep(1000);
  }
}
const children = [];
const start = (args, extra = {}) => {
  const child = spawn(process.execPath, args, { ...options, ...extra });
  children.push(child);
  return child;
};
const proxies = [];
async function proxy(port, key, cert) {
  const server = https.createServer({ key, cert }, (req, res) => {
    if (req.headers.host !== host + ":" + port || !req.url.startsWith("/")) return res.writeHead(400).end();
    const begin = Date.now();
    const target = http.request(
      {
        host,
        port: port + 2,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-host": req.headers.host },
      },
      (response) => {
        const pathname = req.url.split("?")[0];
        if (
          ["/api/auth/me", "/api/sso/token", "/api/auth/jenfu-sso/callback", "/api/parts/workbench"].includes(
            pathname,
          )
        )
          audit({ pathname, begin, status: response.statusCode, headerMs: Date.now() - begin });
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      },
    );
    // Closing a browser context also cancels in-flight optional detail reads.
    // Never try to send a second set of response headers on a closed socket.
    target.once("error", () => {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) res.destroy();
      else res.writeHead(502).end();
    });
    res.once("close", () => {
      if (!res.writableEnded) target.destroy();
    });
    req.pipe(target);
  });
  proxies.push(server);
  server.listen(port, host);
  await once(server, "listening");
}
let broker, app, cluster, observer;
let stage = "prepare",
  failed = false;
try {
  fs.mkdirSync(path.join(run, "scripts"));
  fs.symlinkSync(path.resolve("node_modules"), path.join(run, "node_modules"), "junction");
  fs.writeFileSync(path.join(run, "dev121-pinned.json"), JSON.stringify(info));
  const probes = {};
  for (const file of [
    "qc-next-app-runner.mjs",
    "qc-process-warning-guard.mjs",
    "qc-dev121-session-fixture.mjs",
    "qc-dev121-session-workbench.mjs",
    "qc-dev121-session-built-probe.mjs",
    "qc-dev121-session-monitor.mjs",
  ]) {
    const bytes = fs.readFileSync(path.join("scripts", file));
    probes[file] = createHash("sha256").update(bytes).digest("hex");
    fs.writeFileSync(path.join(run, "scripts", file), bytes);
  }
  audit({
    run,
    receipt,
    runner: process.pid,
    ports,
    rounds,
    info,
    probes,
    endurance,
    smoke,
    minFree,
    maxBytes,
  });
  console.log({ run, receipt, runner: process.pid });
  const keyFile = path.join(run, "loopback.key"),
    certFile = path.join(run, "loopback.crt");
  execFileSync(
    "C:/Program Files/Git/usr/bin/openssl.exe",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=127.0.0.1",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-out",
      certFile,
      "-keyout",
      keyFile,
    ],
    options,
  );
  const key = fs.readFileSync(keyFile),
    cert = fs.readFileSync(certFile);
  fs.unlinkSync(keyFile);
  await proxy(21321, key, cert);
  await proxy(21322, key, cert);
  stage = "postgres";
  const fixture = "scripts/qc-dev121-session-fixture.mjs";
  execFileSync(process.execPath, [fixture, "init"], options);
  cluster = read("owner.json");
  assert.equal(cluster.root, run);
  assert.equal(cluster.pgdir, path.join(task, "cluster"));
  observer = new pg.Client({
    host,
    port: cluster.port,
    user: "postgres",
    database: cluster.database,
    statement_timeout: 8000,
    query_timeout: 10000,
  });
  await observer.connect();
  assert.equal(
    path.resolve((await observer.query("show data_directory")).rows[0].data_directory),
    cluster.pgdir,
  );
  if (upstream.length) {
    for (const [file, bytes] of upstream) {
      stage = file;
      await observer.query(bytes.toString("utf8"));
    }
    await observer.query("ANALYZE");
    audit({
      stage: "org115",
      revision,
      inputs: Object.fromEntries(upstream.map(([n, bytes]) => [n, digest(bytes)])),
    });
    stage = "postgres";
  }
  // The dev dump uses "local-dev". A compiled runtime requires the persisted
  // authority contract's SHA, common to both samples, distinct from the build.
  const authority = "91de3a65df58dc60ddde88aab5263e9470a84565";
  const bound = await observer.query(
    `UPDATE ai_pdm_core.pdm_workbench_state_authority_control
    SET expected_commit=$1 WHERE id=1 AND mode='canonical_only' AND schema_hash='dev090-v1'
      AND expected_commit='local-dev' RETURNING expected_commit`,
    [authority],
  );
  assert.deepEqual(bound.rows, [{ expected_commit: authority }]);
  audit({ stage, authority });
  stage = "broker";
  broker = start([fixture, "broker"]);
  await guard(async () => {
    assert.ok(live(broker));
    return (
      (await listening(21324)) &&
      fs.existsSync(path.join(task, "broker/binding.json")) &&
      read("broker/binding.json").status === "READY"
    );
  });
  stage = "next";
  app = start(["node_modules/next/dist/bin/next", "start", "--hostname", host, "--port", "21323"], {
    cwd,
    env: {
      ...env,
      NODE_ENV: "production",
      PDM_NEXT_DIST_DIR: dist,
      PDM_NEXT_TSCONFIG_PATH: "tsconfig.next.json",
      PDM_BUILD_COMMIT: commit,
      PDM_AUTH_MODE: "firebase_bff",
      PDM_DB_PROVIDER: "postgres",
      PDM_WORKBENCH_AUTHORITY_COMMIT: authority,
      PDM_AUTH_SECRET: randomBytes(48).toString("hex"),
      PDM_PUBLIC_BASE_URL: "https://127.0.0.1:21321",
      PDM_JENFU_PLATFORM_AUTH_MODE: "on",
      PDM_JENFU_SSO_HANDOFF_MODE: "on",
      PDM_JENFU_SSO_BROKER_ORIGIN: "https://127.0.0.1:21322",
      PDM_JENFU_ENTITLEMENT_MODE: "enforce",
      PDM_SESSION_REVOCATION_ENABLED: "1",
      PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED: "1",
      DEV010_N2_DATABASE_BOUNDARY: "required",
      PDM_POSTGRES_URL: "postgresql://dev122_runtime@127.0.0.1:" + cluster.port + "/" + cluster.database,
      JENFU_FIREBASE_PROJECT_ID: "isolated-native-project",
      PDM_FIREBASE_PROJECT_ID: "isolated-native-project",
      JENFU_IDENTITY_ISSUER: "https://securetoken.google.com/isolated-native-project",
      JENFU_IDENTITY_AUDIENCE: "isolated-native-project",
      PDM_SESSION_ISSUER: "urn:pdm:dev121-isolated",
      PDM_SESSION_AUDIENCE: "ai-pdm",
      PDM_SESSION_CURRENT_KEY_ID: "isolated",
      PDM_SESSION_CURRENT_SECRET: randomBytes(48).toString("hex"),
      NODE_EXTRA_CA_CERTS: certFile,
      NODE_OPTIONS:
        "--import=" + pathToFileURL(path.join(run, "scripts/qc-dev121-session-built-probe.mjs")).href,
    },
  });
  await guard(() => {
    assert.ok(live(app));
    return listening(21323);
  });
  fs.writeFileSync(
    path.join(task, "business/runtime.json"),
    JSON.stringify({ project: run, pid: app.pid, port: 21321 }),
  );
  await observer.query("select health121.pg_stat_statements_reset()");
  stage = "driver";
  const driver = start(["scripts/qc-dev121-session-workbench.mjs", String(rounds), endurance ? "6" : "0"]);
  const declaration = {
    stage,
    app: app.pid,
    broker: broker.pid,
    driver: driver.pid,
    pgPort: cluster.port,
    run,
    receipt,
    commit,
    ports,
    runner: process.pid,
    pgPid: Number(fs.readFileSync(path.join(cluster.pgdir, "postmaster.pid"), "utf8").split("\n")[0]),
  };
  audit(declaration);
  if (endurance)
    await guard(() => {
      assert.ok(live(driver));
      return fs.existsSync(path.join(task, "period.json"));
    });
  const period = endurance ? read("period.json") : {};
  fs.writeFileSync(path.join(receipt, "owner.json"), JSON.stringify({ ...declaration, ...period }, null, 2), {
    flag: "wx",
  });
  const deadline = endurance ? Date.parse(period.deadline) : Date.now() + rounds * 120000;
  if (endurance)
    assert.ok(
      period.pid === driver.pid &&
        period.source === commit &&
        deadline - Date.parse(period.started) === 21600000,
    );
  await monitor(driver, deadline);
  if (endurance) assert.ok(Date.now() >= deadline);
  const stats = (
    await observer.query(`select
    case when query like '%read_principal_session_authority%' then 'authority'
         when query like '%principal_session_records%' then 'registry'
         when query like '%read_ai_pdm_active_principal_identity_v1%' then 'identity'
         when query like '%v_principal_display_profiles_v1%' then 'employee'
         when query like '%read_principal_auth_state_v3%' then 'authEpoch'
         when query like '%orgmaster_contract%' then 'upstream'
         else 'other' end as category,queryid::text,calls::int,total_exec_time as ms,rows::int,
    shared_blks_hit, shared_blks_read,temp_blks_read,temp_blks_written
    from health121.pg_stat_statements where dbid=(select oid from pg_database where datname=current_database())
    and userid='dev122_runtime'::regrole and toplevel order by total_exec_time desc limit 15`)
  ).rows;
  audit({ stage, code: driver.exitCode, stats });
  assert.equal(driver.exitCode, 0);
} catch (error) {
  audit({
    stage,
    error: error.code ?? error.name,
    where: error.stack?.split("\n").find((line) => line.includes("session-pair.mjs")),
  });
  console.error(stage, error.code ?? error.name);
  failed = true;
} finally {
  const errors = [];
  async function cleanup(label, fn) {
    try {
      await fn();
    } catch {
      errors.push(label);
    }
  }
  for (const proxy of proxies)
    await cleanup("proxy", () => {
      proxy.close();
      proxy.closeAllConnections();
    });
  if (live(broker))
    await cleanup("broker", async () => {
      await fetch("http://127.0.0.1:21324/__fixture/stop", { signal: AbortSignal.timeout(5000) });
      await guard(() => !live(broker), 12000);
    });
  for (const child of children.reverse())
    if (live(child))
      await cleanup("pid", () =>
        execFileSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], options),
      );
  await cleanup("observer", () => observer?.end());
  const owned = path.join(task, "cluster");
  if (fs.existsSync(path.join(owned, "postmaster.pid")))
    await cleanup("pg", () =>
      execFileSync(
        "C:/Program Files/PostgreSQL/18/bin/pg_ctl.exe",
        ["-D", owned, "-m", "fast", "-w", "stop"],
        options,
      ),
    );
  for (const port of [...ports, cluster?.port].filter(Boolean))
    await cleanup("port", () => guard(async () => !(await listening(port)), 10000));
  const out = path.join(run, "output/health121");
  for (const file of ["processes.jsonl", "pdm-query-events.jsonl"])
    if (fs.existsSync(path.join(task, file)))
      fs.copyFileSync(path.join(task, file), path.join(receipt, file));
  if (fs.existsSync(out))
    for (const file of fs.readdirSync(out))
      if (/^browser-\d+\.jsonl$/u.test(file)) fs.copyFileSync(path.join(out, file), path.join(receipt, file));
  if (!errors.length)
    await cleanup("temporary", () => {
      assert.equal(path.dirname(run), path.resolve(".tmp"));
      assert.match(path.basename(run), /^(?:pair-[a-f0-9]{12}-\d+|6h-[a-f0-9]{12})$/u);
      assert.equal(fs.realpathSync(run), run);
      const junction = path.join(run, "node_modules");
      if (fs.existsSync(junction)) {
        assert.ok(fs.lstatSync(junction).isSymbolicLink());
        fs.unlinkSync(junction);
      }
      fs.rmSync(run, { recursive: true, maxRetries: 3 });
    });
  audit({ stage: "stopped", failed, errors });
  if (failed || errors.length) process.exitCode = 1;
}
