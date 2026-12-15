import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { buildPrincipalRouteMapV2 } from './dev121-build-principal-route-map-v2.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const source = JSON.parse(readFileSync(join(root,
  'config/access-control/jenfu-route-permission-map.v1.json'), 'utf8'))
const reviewed = JSON.parse(readFileSync(join(root,
  'config/access-control/jenfu-route-permission-map.v2.json'), 'utf8'))

test('v2 source hash binds every reviewed route and retired cross-owner mutation', () => {
  assert.deepEqual(buildPrincipalRouteMapV2(source, reviewed), reviewed)
  assert.deepEqual(reviewed.denominator, { uniqueFiles: 188, uniqueMethods: 219, policyEntries: 229 })
  assert.equal(reviewed.entries.filter(entry => entry.path === 'src/app/api/numbering/export-jobs/route.ts' &&
    entry.method === 'POST' && entry.permissionCode === 'numbering.export.create' && entry.scopeResolver === 'workspace').length, 1)
  assert.equal(reviewed.entries.filter(entry =>
    entry.path === 'src/app/api/numbering/drawings/[drawingNumber]/attachments/[attachmentId]/previews/route.ts' &&
    entry.method === 'POST' && entry.permissionCode === 'numbering.attachments.manage').length, 1)
  assert.equal(reviewed.entries.filter(e => e.path.includes('/openswx-metadata/')).length, 0)
  assert.equal(reviewed.entries.filter(e => e.path.includes('/settings/windows-service/') &&
    e.authorizationMode === 'authenticated_domain' && e.permissionCode === null &&
    e.scopeResolver === 'workspace').length, 5)
  assert.equal(reviewed.entries.filter(entry =>
    entry.path === 'src/app/api/settings/windows-service/devices/route.ts' &&
    entry.method === 'POST' && entry.authorizationMode === 'authenticated_domain' &&
    entry.permissionCode === null && entry.scopeResolver === 'workspace').length, 1)
})

test('edit sessions retain native view/update authorization on every lease operation', () => {
  const entries = reviewed.entries.filter(entry => entry.path === 'src/app/api/pdm/edit-sessions/[kind]/[workId]/route.ts')
  assert.deepEqual(entries.map(entry => [entry.method, entry.permissionCode]), [
    ['GET', 'numbering.workspace.view'], ['POST', 'numbering.workspace.update'],
    ['PATCH', 'numbering.workspace.update'], ['DELETE', 'numbering.workspace.update']])
  assert.ok(entries.every(entry => entry.authorizationMode === 'permission' && entry.scopeResolver === 'workspace'))
})

test('independent BOM routes retain native part/workspace authorization instead of drawing ownership', () => {
  const entries = reviewed.entries.filter(entry => entry.path.startsWith('src/app/api/pdm/boms/'))
  assert.equal(entries.length, 19)
  assert.ok(entries.every(entry => entry.authorizationMode === 'permission' && entry.scopeResolver === 'workspace'))
  assert.equal(entries.find(entry => entry.path === 'src/app/api/pdm/boms/route.ts' && entry.method === 'POST').permissionCode, 'numbering.workspace.create')
  assert.ok(entries.filter(entry => entry.method === 'GET').every(entry => entry.permissionCode === 'numbering.workspace.view'))
  assert.ok(entries.filter(entry => entry.method !== 'GET' && entry.path !== 'src/app/api/pdm/boms/route.ts' && !entry.path.endsWith('/adopt/route.ts') && !/\/(submit|decision|withdraw)\/route\.ts$/.test(entry.path)).every(entry => entry.permissionCode === 'numbering.workspace.update'))
  assert.equal(entries.find(entry => entry.path.endsWith('/adopt/route.ts')).permissionCode, 'numbering.workspace.create')
  const reviewMethods = entries.filter(entry => /\/(submit|decision|withdraw)\/route\.ts$/.test(entry.path))
  assert.equal(reviewMethods.length, 4)
  assert.ok(reviewMethods.every(entry => entry.method === 'POST' && entry.permissionCode === (entry.path.endsWith('/decision/route.ts') ? 'approval.request.decide' : 'numbering.candidate.review.submit')))
})

test('new grants, restored old mutations, and deleted policies all fail the source lock', () => {
  const changedGrant = structuredClone(reviewed)
  changedGrant.entries.find((entry) => entry.path ===
    'src/app/api/transfer-packages/route.ts').permissionCode = 'settings.admin_matrix'
  assert.throws(() => buildPrincipalRouteMapV2(source, changedGrant),
    /unreviewed v2 route policy change/)

  const restoredMutation = structuredClone(reviewed)
  restoredMutation.entries.find((entry) => entry.path ===
    'src/app/api/settings/access/role-capabilities/publish/route.ts').authorizationMode = 'permission'
  assert.throws(() => buildPrincipalRouteMapV2(source, restoredMutation),
    /unreviewed v2 route policy change/)

  const deletedPolicy = structuredClone(reviewed)
  deletedPolicy.entries.pop()
  assert.throws(() => buildPrincipalRouteMapV2(source, deletedPolicy),
    /unreviewed v2 route policy change/)

  const changedDuplicateAudit = structuredClone(reviewed)
  changedDuplicateAudit.entries.find((entry) => entry.path ===
    'src/app/api/numbering/duplicate-check/route.ts').permissionCode = 'numbering.create'
  assert.throws(() => buildPrincipalRouteMapV2(source, changedDuplicateAudit),
    /unreviewed v2 route policy change/)

  const changedAppend = structuredClone(reviewed)
  changedAppend.entries.find((entry) => entry.path ===
    'src/app/api/numbering/roots/[rootCode]/drawing-part/route.ts').permissionCode = 'numbering.link_variant'
  assert.throws(() => buildPrincipalRouteMapV2(source, changedAppend),
    /unreviewed v2 route policy change/)

  const restoredSubmission = structuredClone(reviewed)
  restoredSubmission.entries.find((entry) => entry.path ===
    'src/app/api/submissions/route.ts' && entry.method === 'POST').authorizationMode = 'permission'
  assert.throws(() => buildPrincipalRouteMapV2(source, restoredSubmission),
    /unreviewed v2 route policy change/)
})
