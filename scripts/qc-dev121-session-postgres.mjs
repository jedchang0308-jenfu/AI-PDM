import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { createAsyncDatabaseClient } from "@/lib/db-async-provider";
import { issueSessionForPrincipalHandoff } from "@/lib/jenfu-principal-handoff-session-service";
import { JenfuPrincipalSessionRegistry } from "@/lib/jenfu-principal-session-registry";
import { JenfuAuthEpochRepository } from "@/lib/jenfu-auth-epoch-repository";

const task = path.resolve(".tmp/dev121-shared-target");
const read = (name) => JSON.parse(fs.readFileSync(path.join(task, name)));
const owner = read("owner.json");
const broker = read("broker/binding.json");
assert.equal(owner.root, process.cwd());
assert.equal(owner.pgdir, path.join(task, "cluster"));
assert.equal(broker.database.port, owner.port);
assert.equal(broker.database.databaseName, owner.database);
assert.match(owner.database, /^dev014_[a-f0-9]{20}$/u);
assert.ok(Number.isInteger(owner.port));
const admin = new pg.Client({ host: "127.0.0.1", port: owner.port, user: "postgres", database: owner.database });
const runtime = createAsyncDatabaseClient({
  kind: "postgres",
  maxConnections: 1,
  connectionString: "postgresql://dev122_runtime@127.0.0.1:" + owner.port + "/" + owner.database,
  searchPath: "ai_pdm_core,pg_catalog",
});
process.env.PDM_SESSION_REVOCATION_ENABLED = "1";
process.env.PDM_SESSION_PERMISSION_SNAPSHOTS_ENABLED = "1";
const identity = Object.fromEntries(
  ["identityIssuer", "identitySubject", "principalId", "employeeId"].map((key) => [key, broker[key]]),
);
const keyRing = {
  issuer: "urn:pdm:dev121-isolated",
  audience: "ai-pdm",
  currentKeyId: "isolated",
  keys: { isolated: randomBytes(32).toString("hex") },
};
const trustPolicy = { enabled: false, domains: [], allowAal1PrivilegedPilot: false };
const now = (offset) => new Date(Date.now() + offset).toISOString();
const file = path.resolve("output/health121", "native-" + Date.now() + ".jsonl");
const record = (event) => {
  fs.appendFileSync(file, JSON.stringify(event) + "\n");
  console.log(JSON.stringify(event));
};
async function measure(name, count, run) {
  const ms = [];
  let failed = 0;
  const start = Date.now();
  for (let i = 0; i < count; i++) {
    const t = performance.now();
    try {
      await run();
    } catch (error) {
      failed++;
      if (failed === 1)
        record({ name, firstFailure: error.code ?? error.name, where: error.stack?.split("\n")[1] });
      process.exitCode = 1;
      if (process.argv.includes("--growth")) {
        record({
          name,
          completed: ms.length,
          failed,
          blocked: count - ms.length - failed,
          code: error.cause?.code,
        });
        throw new Error("Growth sample invalidated. Roll back the complete serializable fixture.");
      }
      continue;
    }
    ms.push(+(performance.now() - t).toFixed(3));
  }
  const sorted = ms.slice().sort((a, b) => a - b);
  const p = (q) => sorted[Math.ceil(q * ms.length) - 1];
  record({ name, start, count, failed, p50: p(0.5), p95: ms.length >= 20 ? p(0.95) : null, ms });
}
try {
  await admin.connect();
  assert.equal(path.resolve((await admin.query("show data_directory")).rows[0].data_directory), owner.pgdir);
  const state = await new JenfuAuthEpochRepository(runtime).readCanonicalPrincipalState(identity.principalId);
  const issue = (database = runtime) =>
    issueSessionForPrincipalHandoff({
      database,
      keyRing,
      expectedIdentityIssuer: identity.identityIssuer,
      trustPolicy,
      handoff: {
        identity,
        authState: state,
        authentication: {
          authenticatedAt: now(0),
          email: "fixture@example.invalid",
          signInProvider: "google.com",
          emailVerified: true,
          assuranceLevel: "aal1",
          secondFactor: null,
        },
        expiresAt: now(60000),
        sourceSessionExpiresAt: now(3600000),
      },
    });
  const { claims } = await issue();
  if (process.argv.includes("--growth")) {
    // Only the fixture owner adds synthetic rows. All measured reads use the runtime role.
    const fixture = createAsyncDatabaseClient({
      kind: "postgres",
      maxConnections: 1,
      connectionString: "postgresql://postgres@127.0.0.1:" + owner.port + "/" + owner.database,
      searchPath: "ai_pdm_core,pg_catalog",
    });
    const rollback = new Error("rollback growth fixtures");
    try {
      await fixture.transaction(
        async (tx) => {
          const dir = await tx.queryOne("show data_directory");
          assert.equal(path.resolve(dir.data_directory), owner.pgdir);
          const registry = new JenfuPrincipalSessionRegistry(tx);
          const inspect = () =>
            tx.queryOne(
              "select (select count(*) from principal_session_records)::int as sessions,(select count(*) from principal_accounts)::int as accounts",
            );
          const baseline = await inspect();
          assert.equal(baseline.accounts, 1);
          const others = await tx.queryOne(
            "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend' AND state<>'idle'",
          );
          assert.equal(others.n, 0, "Stop other users of this disposable database before serial growth sampling.");
          assert.ok(baseline.sessions > 0 && baseline.sessions < 5000);
          const reference = await registry.readPermissions(claims, false);
          assert.ok(reference?.permissions);
          const sample = async (name) => {
            record({ name, ...(await inspect()) });
            await tx.execute("SET LOCAL ROLE dev122_runtime");
            const check = async () => assert.deepEqual(await registry.readPermissions(claims, false), reference);
            for (let i = 0; i < 10; i++) await check();
            await measure(name, 100, check);
            if (process.argv.includes("--login")) {
              await measure("issue-" + name, 20, async () => {
                await tx.execute("SAVEPOINT one_login");
                try {
                  const fresh = await issue(tx);
                  assert.deepEqual(await registry.readPermissions(fresh.claims, false), reference);
                } finally {
                  await tx.execute("ROLLBACK TO SAVEPOINT one_login");
                  await tx.execute("RELEASE SAVEPOINT one_login");
                }
              });
            }
            await tx.execute("RESET ROLE");
          };
          await sample("base");
          await tx.execute("SAVEPOINT growth");
          await tx.execute(`INSERT INTO principal_session_records
          (principal_id,session_id_hash,principal_auth_epoch,lifecycle_version,profile_version,authenticated_at,
          issued_at,expires_at,revoked_at,revoke_reason,assurance_level,assurance_policy_hash,permission_snapshot,
          identity_issuer,identity_subject,account_type)
          SELECT principal_id,encode(sha256(convert_to(session_id_hash||'-growth-'||n,'UTF8')),'hex'),principal_auth_epoch,
          lifecycle_version,profile_version,authenticated_at,issued_at,expires_at,clock_timestamp(),'logout',
          assurance_level,assurance_policy_hash,permission_snapshot,identity_issuer,identity_subject,account_type
          FROM principal_session_records CROSS JOIN generate_series(1,9) n`);
          assert.equal((await inspect()).sessions, 10 * baseline.sessions);
          await sample("history-x10");
          await tx.execute("ROLLBACK TO SAVEPOINT growth");
          await tx.execute(`INSERT INTO users(id,display_name,role,company_id)
          SELECT 'growth-'||n,'Fixture '||n,u.role,u.company_id FROM users u JOIN principal_accounts a ON a.pdm_user_id=u.id
          CROSS JOIN generate_series(1,4) n`);
          await tx.execute(`INSERT INTO principal_accounts(principal_id,pdm_user_id,company_id,employee_id,account_type,
          account_status,lifecycle_version,profile_version,system_role_enabled,minimum_assurance)
          SELECT 'growth-'||n,'growth-'||n,company_id,'fixture-'||n,account_type,account_status,lifecycle_version,
          profile_version,system_role_enabled,minimum_assurance FROM principal_accounts CROSS JOIN generate_series(1,4) n`);
          assert.equal((await inspect()).accounts, 5 * baseline.accounts);
          await sample("accounts-x5");
          throw rollback;
        },
        { serializable: true },
      );
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      await fixture.close();
    }
  } else if (process.argv.includes("--jobs")) {
    const { runJobs } = await import("./qc-dev121-session-jobs.mjs");
    await runJobs(claims);
  } else {
    const registry = new JenfuPrincipalSessionRegistry(runtime);
    const readSession = async () => assert.ok((await registry.readPermissions(claims, false))?.permissions);
    await readSession();
    await measure("snapshot", 100, readSession);
    await measure("issue", 24, issue);
  }
} finally {
  await runtime.close();
  await admin.end();
}
