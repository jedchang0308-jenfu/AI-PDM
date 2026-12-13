import assert from "node:assert/strict";
import {
  principalJobInitiatorFromVerifiedRequest,
  requirePrincipalJobPermissions,
} from "../src/lib/principal-job-authority.ts";

/** Extend the disposable DEV-021 native role fixture, without touching the remote SSO broker. */
export async function checkConcurrentLogins({ owner, login, request, http, guard, local, permissions }) {
  const target = (await owner.query("SELECT current_database() AS db,host(inet_server_addr()) AS address"))
    .rows[0];
  assert.deepEqual(target, { db: "jenfu_local_dev021_component", address: "127.0.0.1" });
  const actors = Array.from({ length: 10 }, (_, i) => ({ id: "dev121-" + i, admin: i % 2 === 0 }));
  for (const { id, admin } of actors) {
    const source = admin ? "administrator" : "engineer";
    const inserted = await owner.query(
      `INSERT INTO ai_pdm_core.local_host_test_people(id,label,role_id,scope_kind,scope_key)
      SELECT $1,$1,role_id,scope_kind,scope_key FROM ai_pdm_core.local_host_test_people WHERE id=$2 AND active`,
      [id, source],
    );
    assert.equal(inserted.rowCount, 1);
    await owner.query(
      `INSERT INTO ai_pdm_core.users(id,display_name,email,role,company_id,account_status,system_role_enabled)
      VALUES($1,$2,$3,'Engineer','company-jenfu','active',1)`,
      ["pdm-standalone-" + id + "-user", id, id + "@example.invalid"],
    );
    await owner.query(
      `INSERT INTO ai_pdm_core.principal_accounts(principal_id,pdm_user_id,company_id,employee_id,account_type,
      account_status,lifecycle_version,profile_version,system_role_enabled,minimum_assurance)
      VALUES($1,$2,'company-jenfu',$3,'human_personal','active',1,1,true,'aal1')`,
      ["pdm-standalone-" + id, "pdm-standalone-" + id + "-user", "pdm-standalone-employee-" + id],
    );
  }
  const operations = [
    { permissionKind: "action", permissionCode: "numbering.workspace.update", resourceGroup: "drawing" },
  ];
  const results = actors.map(() => ({ status: null }));
  const started = performance.now();
  const attempts = await Promise.allSettled(
    actors.map(async ({ id }, i) => {
      const begin = performance.now();
      const token = await login(id, (status) =>
        Object.assign(results[i], { status, ms: Math.round(performance.now() - begin) }),
      );
      return { token, input: await http.principalRequestInput(token, request(token, "GET")) };
    }),
  );
  console.log(
    JSON.stringify({ kind: "standalone-v3", elapsedMs: Math.round(performance.now() - started), results }),
  );
  assert.equal(attempts.filter((r) => r.status === "rejected").length, 0);
  const logins = attempts.map((r) => r.value);
  const runtime = await local.localHostRuntime(request());
  for (const [i, { input }] of logins.entries()) {
    const { id, admin } = actors[i];
    await guard.withVerifiedJenfuPrincipalRequest(input, async (tx, verified) => {
      assert.equal(verified.session.principalId, "pdm-standalone-" + id);
      assert.equal(verified.permissions.canManageRolePolicy === true, admin);
      const initiator = principalJobInitiatorFromVerifiedRequest(verified);
      const home = { workspaceCode: "company-jenfu" };
      const foreign = { workspaceCode: "another-company" };
      const allowed = async (scope) =>
        (await permissions.evaluatePrincipalResourcePermissionsInSnapshot(tx, verified, operations, scope))[0]
          .allowed;
      assert.equal(await allowed(home), true);
      await requirePrincipalJobPermissions(tx, initiator, operations, home, { lock: false });
      if (!admin) {
        assert.equal(await allowed(foreign), false);
        await assert.rejects(
          requirePrincipalJobPermissions(tx, initiator, operations, foreign, { lock: false }),
          { status: 403 },
        );
      }
      logins[i].initiator = initiator;
    });
  }
  await local.logoutLocalHost(request(logins[0].token));
  await assert.rejects(
    guard.withVerifiedJenfuPrincipalRequest(logins[0].input, async () => true),
    { code: "auth_session_invalid" },
  );
  await assert.rejects(requirePrincipalJobPermissions(runtime.database, logins[0].initiator, operations), {
    status: 403,
  });
  for (const { input, initiator, token } of logins.slice(1)) {
    await guard.withVerifiedJenfuPrincipalRequest(input, async () => true);
    await requirePrincipalJobPermissions(runtime.database, initiator, operations);
    await local.logoutLocalHost(request(token));
  }
}
