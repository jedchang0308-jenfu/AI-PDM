import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// Invoked by Platform with the disposable OrgMaster database. Validate the
// actual projection through PDM's own repository and permission catalog.
export async function verifyPdm(fixture, {alpha, beta, ordinary}) {
  const {handle} = fixture
  assert.equal(handle.targetClass, 'task-owned-local')
  assert.equal(handle.host, '127.0.0.1')
  assert.match(handle.databaseName, /^dev014_[a-f0-9]{20}$/)
  const root = fileURLToPath(new URL('../', import.meta.url))
  const loader = await createServer({root, configFile:false, appType:'custom', logLevel:'silent',
    resolve:{alias:{'@':root + 'src'}}, server:{middlewareMode:true, watch:null}, optimizeDeps:{noDiscovery:true}})
  let db
  try {
    const {PostgresAsyncDatabaseClient} = await loader.ssrLoadModule('/src/lib/db-async-provider.ts')
    const {JenfuEntitlementRepository} = await loader.ssrLoadModule('/src/lib/repositories/jenfu-entitlement-repository.ts')
    db = new PostgresAsyncDatabaseClient({
      kind:'postgres', maxConnections:1,
      connectionString:'postgresql://dev022_pdm@127.0.0.1:' + handle.port + '/' + handle.databaseName,
    })
    const read = async name => JSON.parse(await readFile(new URL('../config/access-control/' + name, import.meta.url), 'utf8'))
    const registry = await read('role-policy-editor-registry.v3.json')
    const routes = await read('jenfu-route-permission-map.v2.json')
    const operations = new Map()
    for (const op of [...registry.businessActions, ...registry.legacyBindings]) operations.set(op.kind + ':' + op.code, op)
    for (const route of routes.entries) {
      if (route.authorizationMode === 'permission') operations.set('action:' + route.permissionCode, {kind:'action', code:route.permissionCode})
    }
    assert.ok(operations.size > 50)
    const catalog = await read('jenfu-role-catalog.v8.json')
    const rolePriority = catalog.roles.map(role => role.roleCode)
    const repo = new JenfuEntitlementRepository(db, catalog)
    for (const user of [alpha,beta,ordinary]) {
      const actor = {...user, identityIssuer:user.issuer, identitySubject:user.subject,
        localPrincipalId:user.principalId, companyId:'company-jenfu'}
      const authority = await db.queryOne(`SELECT contract_version,source_version,evaluated_at::text,next_boundary::text,accounts,grants
        FROM orgmaster_contract.read_ai_pdm_session_authority_v1(:principalId,:employeeId)`, {
          principalId:user.principalId, employeeId:user.employeeId })
      const session = await repo.readAssignments(actor,true,authority,'isolated')
      if (user !== ordinary) {
        const prepared = repo.preparePermissions(actor,session.assignments,rolePriority,new Date(session.evaluatedAt))
        const admin = prepared.preparedAssignments.find(row=>row.assignment.roleCode==='application_system_admin')
        assert.ok(session.platformGrantId)
        assert.equal(session.platformGrantId,admin.assignment.assignmentId)
      } else assert.equal(session.platformGrantId,undefined)
      if (user === ordinary) {
        const assignments = await repo.listEffectiveAssignments(actor)
        assert.equal(assignments.some(row => row.roleCode === 'application_system_admin'), false)
        continue
      }
      const inputs = Array.from(operations.values(), op => ({
        permissionKind:op.kind, permissionCode:op.code, actor, rolePriority,
        workspaceCode:actor.companyId, projectCode:'isolated-other-project',
      }))
      const decisions = await repo.evaluatePermissions(inputs)
      assert.equal(decisions.length, operations.size)
      assert.deepEqual(decisions.filter(d => d.decisionCode !== 'allowed' ||
        d.assignment.roleCode !== 'application_system_admin').map(d => d.permissionCode), [])
      const outside = await repo.evaluatePermissions(inputs.map(op => ({...op,workspaceCode:'unrelated-company'})))
      assert.ok(outside.every(d => d.decisionCode === 'entitlement_scope_mismatch'))
    }
    console.log('AI-PDM effective operations per root', operations.size)
  } finally {
    await db?.close()
    await loader.close()
  }
}
