import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import pg from "pg";
import assert from "node:assert/strict";
import { getFreePort } from "./qc-next-app-runner.mjs";

// The synthetic, cross-repository snapshot is deliberately not in source control.
// Bind the generator and the disposable dump before executing any fixture code.
assert.ok(["init", "broker", "check"].includes(process.argv[2]));
assert.ok(process.env.DEV121_SYNTHETIC_FIXTURE);
assert.ok(!process.env.K_SERVICE && !process.env.K_REVISION && !process.env.FUNCTION_TARGET);
const source = path.resolve(process.env.DEV121_SYNTHETIC_FIXTURE).replaceAll("\\", "/");
for (const [name, digest] of Object.entries({
  "attached-private-fixture.mjs": "64125b4f86383a218f139ba19eaa2f412efc41070ebb903a45c5979b323bff01",
  "candidate-broker.test.ts": "ad3ef1dedaaa295147dd2ed1e187d61cd5f14e9e5a6c2287f8f442095c551eed",
  "start-pdm.mjs": "67bb78d676e7702c91cc914dd5664305acdf15a2af6cf576838f4dc33b45a39d",
  "isolated-identity.mjs": "b9df431d086b58ddc9857af765bafb1790a4520f87d8c9e12c41957b544899c3",
  "same-input-checkpoint.dump": "5bd98447afa7fea7f68fa380cf85fb702c8091e676c6a0fe1773b1f6b7d8ff9e",
}))
  assert.equal(
    createHash("sha256")
      .update(fs.readFileSync(path.join(source, name)))
      .digest("hex"),
    digest,
  );
const read = (name) => fs.readFileSync(source + "/" + name, "utf8");
const root = process.cwd(),
  task = path.resolve(".tmp/dev121-shared-target"),
  tools = path.resolve("output/qa/dev121-shared-target");
const save = (name, obj) =>
  fs.writeFileSync(path.resolve(tools, name), typeof obj === "string" ? obj : JSON.stringify(obj));
const native = (name, args, stdio = "pipe") =>
  execFileSync("C:/Program Files/PostgreSQL/18/bin/" + name + ".exe", args, { windowsHide: true, stdio });
const pgdir = path.join(task, "cluster");
const app = 21321,
  broker = 21322;
const receipt = path.join(task, "owner.json");
if (process.argv[2] === "init") {
  fs.mkdirSync(path.resolve("output/health121"), { recursive: true });
  assert(!fs.existsSync(pgdir));
  fs.mkdirSync(task, { recursive: true });
  fs.mkdirSync(tools, { recursive: true });
  const port = await getFreePort(),
    database = "dev014_" + randomBytes(10).toString("hex");
  native("initdb", ["-D", pgdir, "-A", "trust", "-U", "postgres", "--no-locale", "-E", "UTF8"]);
  native(
    "pg_ctl",
    [
      "-D",
      pgdir,
      "-l",
      path.join(task, "postgres.log"),
      "-o",
      "-h 127.0.0.1 -p " +
        port +
        " -c shared_preload_libraries=pg_stat_statements -c pg_stat_statements.track=all -c track_functions=all -c track_io_timing=on -c log_min_error_statement=panic -c log_parameter_max_length_on_error=0",
      "-w",
      "start",
    ],
    "ignore",
  );
  const owner = {
    root,
    pgdir,
    port,
    database,
    app,
    broker,
    pid: process.pid,
    cleanup: "stop task-only cluster after DEV121 measurements",
  };
  console.log(owner);
  fs.writeFileSync(receipt, JSON.stringify(owner));
  const admin = new pg.Client({ host: "127.0.0.1", port, user: "postgres", database: "postgres" });
  await admin.connect();
  try {
    assert.equal(path.resolve((await admin.query("show data_directory")).rows[0].data_directory), pgdir);
    for (const role of [
      "fms_runtime",
      "jenfu_ai_pdm_migrator",
      "jenfu_ai_pdm_runtime",
      "jenfu_grease_trap_runtime",
      "jenfu_orgmaster_migrator",
      "jenfu_orgmaster_runtime",
      "jenfu_platform_migrator",
      "jenfu_platform_runtime",
      "jenfu_r1_verifier",
      "projed_importer_disposable",
      "projed_owner_disposable",
      "projed_runtime_disposable",
    ])
      await admin.query("CREATE ROLE " + role);
    await admin.query(
      'CREATE ROLE dev122_runtime LOGIN IN ROLE jenfu_ai_pdm_runtime; CREATE ROLE "platform-prod-runtime@jenfu-platform-prod.iam" LOGIN IN ROLE jenfu_platform_runtime; CREATE ROLE "orgmaster-prod-runtime@jenfu-platform-prod.iam" LOGIN IN ROLE jenfu_orgmaster_runtime; CREATE ROLE unified_pdm_runtime LOGIN IN ROLE jenfu_ai_pdm_runtime;CREATE ROLE dev122_migration LOGIN IN ROLE jenfu_ai_pdm_migrator',
    );
    await admin.query("CREATE DATABASE " + database);
  } finally {
    await admin.end();
  }
}
const owner = JSON.parse(fs.readFileSync(receipt));
assert.equal(owner.pgdir, pgdir);
assert.equal(owner.root, root);
const { port, database } = owner;
assert.match(database, /^dev014_[a-f0-9]{20}$/u);
assert.ok(Number.isInteger(port));
const db = new pg.Client({ host: "127.0.0.1", port, user: "postgres", database });
await db.connect();
try {
  assert.equal(path.resolve((await db.query("show data_directory")).rows[0].data_directory), pgdir);
  if (process.argv[2] === "init") {
    native("pg_restore", [
      "-h",
      "127.0.0.1",
      "-p",
      String(port),
      "-U",
      "postgres",
      "--single-transaction",
      "-d",
      database,
      source + "/same-input-checkpoint.dump",
    ]);
    await db.query("CREATE SCHEMA health121; CREATE EXTENSION pg_stat_statements WITH SCHEMA health121");
  }
  console.log(
    (
      await db.query(
        "SELECT (select count(*) from ai_pdm_core.part_numbers) parts,(select count(*) from ai_pdm_core.principal_accounts) users,(select count(*) from ai_pdm_core.principal_session_records) sessions,(select count(*) from ai_pdm_core.windows_service_devices) devices",
      )
    ).rows,
  );
} finally {
  await db.end();
}
if (process.argv[2] === "check") process.exit(0);
const binding = {
  ...JSON.parse(read("candidate-last-binding.json")),
  database: { host: "127.0.0.1", port, databaseName: database },
};
save("candidate-last-binding.json", binding);
save("owned-pg-handover.json", { target: binding.database });
save("attached-private-fixture.mjs", read("attached-private-fixture.mjs"));
save("empty-server-only.mjs", "export {}");
save(
  "candidate-broker.test.ts",
  read("candidate-broker.test.ts")
    .replace(
      /response = await fetch\('http:\/\/127\.0\.0\.1:14861'[\s\S]*?headers: \{ accept:.*?\}\s*\}\)/,
      "response = new Response(null,{status:404})",
    )
    .replace(/file:\/\/\/[^'"]+?\/candidate-source\//gu, pathToFileURL(source + "/candidate-source/").href),
);
const compiled = process.env.DEV121_COMPILED_PAIR === "1";
const protocol = compiled ? "https:" : "http:";
save("broker-settings.json", {
  output: path.join(task, "broker"),
  port: compiled ? 21324 : broker,
  logicalOrigin: protocol + "//127.0.0.1:" + broker,
  callbacks: { "ai-pdm": protocol + "//127.0.0.1:" + app + "/api/auth/jenfu-sso/callback" },
});
save(
  "candidate.vitest.config.mjs",
  "export default " +
    JSON.stringify({
      resolve: {
        alias: { "@": source + "/candidate-source/src", "server-only": tools + "/empty-server-only.mjs" },
      },
      root,
      cacheDir: task + "/vitest",
      test: { include: ["output/qa/dev121-shared-target/candidate-broker.test.ts"], testTimeout: 280000000 },
    }),
);
for (const name of ["isolated-identity.mjs", "start-pdm.mjs"])
  save(
    name,
    read(name)
      .replaceAll("14890", broker)
      .replaceAll("18210", app)
      // Avoid writing callback query strings to development logs.
      .replace(
        "const log=fs.openSync(path.join(directory,'next.log'),'a')",
        "env.NODE_OPTIONS+=' --import='+pathToFileURL(path.resolve('scripts/qc-dev121-session-monitor.mjs')).href\nconst log='ignore'",
      ),
  );
fs.mkdirSync(path.join(task, "business"), { recursive: true });
if (process.argv[2] === "broker") {
  const child = spawn(
    process.execPath,
    [
      "node_modules/vitest/vitest.mjs",
      "run",
      "--maxWorkers=1",
      "--config",
      tools + "/candidate.vitest.config.mjs",
    ],
    {
      windowsHide: true,
      env: { ...process.env, DEV015_TARGET_LOGIN_BINDING: tools + "/broker-settings.json" },
      stdio: "inherit",
    },
  );
  console.log("isolated broker", child.pid, broker);
  child.once("exit", (code) => (process.exitCode = code ?? 1));
}
