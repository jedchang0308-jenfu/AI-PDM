import test from 'node:test'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createNativeMethodAnalyzer } from './lib/dev134-native-principal-classification.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'config/ai-app/native-catalog.v1.json'), 'utf8'))
const policy = JSON.parse(fs.readFileSync(path.join(root, 'config/access-control/jenfu-route-permission-map.v2.json'), 'utf8'))
const classify = createNativeMethodAnalyzer(root, policy)
const op = name => {
  const result = catalog.operations.find(entry => entry.name === 'native.' + name)
  assert.ok(result, name)
  return result
}
test('native method/helper chain admits all nineteen reviewed business methods', () => {
  const names = ['handoff.export.get', 'integrations.procurement.releases.get',
    'numbering.drawings.by_drawing_number.attachments.by_attachment_id.previews.post',
    ...['amendments', 'cancel_amendment', 'commit', 'formalize', 'handoff'].map(action =>
      'numbering.recognition_sessions.by_session_id.' + action + '.post'),
    'numbering.records.by_root_code.obsolete.post',
    ...['drawing_part', 'drawings', 'parts'].map(action => 'numbering.roots.by_root_code.' + action + '.post'),
    'parts.by_part_number.attachments.by_attachment_id.restore.post', 'parts.by_part_number.attachments.by_attachment_id.delete',
    'technical_transfer.by_id.export.get', 'technical_transfer.get',
    ...['publish', 'submit_review', 'withdraw_review'].map(action => 'transfer_packages.by_id.' + action + '.post')]
  assert.equal(names.length, 19)
  for (const name of names) {
    assert.equal(op(name).status, 'available', name)
    assert.equal(classify(op(name).file, op(name).method).state, 'principal', name)
  }
})
test('a preceding legacy guard wins over a later Principal-aware command helper', () => {
  const entry = op('numbering.part_number_drafts.post')
  assert.equal(entry.status, 'pending')
  const evidence = classify(entry.file, entry.method)
  assert.equal(evidence.state, 'blocked')
  assert.equal(evidence.evidence[0].call, 'requireNumberingActionAsync')
  assert.equal(op('lifecycle.obsolete_requests.post').status, 'pending')
})
test('same-file methods cannot borrow another method admission or retirement', () => {
  for (const name of ['admin.account_invitations.get', 'admin.account_invitations.post', 'admin.account_invitations.patch',
    'approvals.requests.by_request_id.get', 'numbering.drawings.by_drawing_number.attachments.post',
    'numbering.monthly_audit_reports.post']) assert.equal(op(name).status, 'pending', name)
  assert.equal(op('numbering.drawings.by_drawing_number.attachments.get').status, 'available')
  assert.equal(op('numbering.drawings.by_drawing_number.attachments.by_attachment_id.previews.get').status, 'pending')
  assert.equal(op('numbering.drawings.by_drawing_number.attachments.by_attachment_id.previews.post').status, 'available')
  assert.equal(op('numbering.monthly_audit_reports.get').status, 'available')
  assert.equal(op('policy.management.get').status, 'available')
  assert.equal(op('policy.management.put').status, 'pending')
  assert.equal(op('submissions.get').status, 'available')
  assert.equal(op('submissions.post').status, 'pending')
})
test('feature metadata stays outside business tools; exports reuse native attachment chunk transport', () => {
  for (const name of ['production_slice.status.get', 'numbering.state_flow.status.get']) {
    assert.equal(op(name).status, 'pending')
    assert.match(op(name).reason, /non-business/u)
  }
  for (const name of ['handoff.export.get', 'technical_transfer.by_id.export.get']) assert.equal(op(name).kind, 'attachment')
})

test('catalog and loaders match native routes without promoting unverified business operations', () => {
  execFileSync(process.execPath, ['scripts/dev134-build-ai-native-catalog.mjs', '--check'], { cwd: root })
  for (const entry of catalog.operations.filter(row => row.status === 'available')) {
    const fields = [...entry.headers, ...Object.keys(entry.inputContract.properties.headers?.properties ?? {})]
    assert.ok(!fields.some(name => /^(?:sec-|x-pdm-(?:cancel-source|submit-source|inspect|generate-preview)|x-drawing-check)/iu.test(name)), entry.name)
  }
  for (const prefix of ['native.pdm.boms.', 'native.pdm.edit_sessions.', 'native.numbering.receipt.']) {
    const group = catalog.operations.filter(entry => entry.name.startsWith(prefix))
    assert.ok(group.length, prefix)
    for (const entry of group) assert.equal(entry.status, 'pending', entry.name)
  }
})

test('assembly BOM reads retain native pagination while internal and login routes stay excluded', () => {
  const read = op('pdm.assembly_boms.get')
  assert.equal(read.status, 'available')
  assert.equal(read.inputContract.properties.query.properties.query.maxLength, 150)
  assert.equal(read.inputContract.properties.query.properties.cursor.type, 'string')
  for (const name of ['auth.local_host.get', 'auth.local_host.post', 'internal.pdm_session_publication.v2.readback.post',
    'internal.pdm_session_publication.v2.post', 'windows_service.report.post']) assert.equal(op(name).status, 'pending')
})

test('native decision, baseline and recognition inputs expose required fields and aliases', () => {
  const body = name => {
    const schema = op(name).inputContract
    assert.ok(schema.required.includes('body'))
    return schema.properties.body
  }
  const approval = body('approvals.requests.by_request_id.decisions.post')
  assert.deepEqual(approval.required, ['decision'])
  assert.deepEqual(approval.properties.decision.enum.slice().sort(), ['approved', 'needs_info', 'rejected'])
  const baseline = body('manufacturing_baselines.post')
  assert.deepEqual(baseline.required.slice().sort(), ['ownerCode', 'sharedModelVersionId'])
  assert.match(baseline.properties.sharedModelVersionId.description, /shared_models/)
  const session = body('numbering.recognition_sessions.post')
  assert.deepEqual(session.allOf.map(group => group.anyOf.flatMap(item => item.required)),
    [['sourceContextType', 'source_context_type'], ['sourceContextId', 'source_context_id']])
  assert.deepEqual(session.properties.sourceContextType.enum, session.properties.source_context_type.enum)
  assert.ok(session.properties.sourceContextType.enum.includes('drawing_number'))
})

test('Windows setup stays in the inventory without loading the native executable into AI routes', () => {
  const setup = op('settings.windows_service.installer.get')
  assert.equal(setup.nativeSupport.state, 'principal')
  assert.equal(setup.status, 'pending')
  assert.ok(!setup.inputContract)
  const loaders = fs.readFileSync(path.join(root, 'src/lib/ai-native-loaders.generated.ts'), 'utf8')
  assert.ok(!loaders.includes(setup.file))
  assert.ok(catalog.operations.some(entry => entry.kind === 'attachment' && entry.status === 'available' && loaders.includes(entry.file)))
})

test('drawing upload does not opt into preview regeneration through the shared POST', () => {
  const entry = op('pdm.drawing_revision_works.by_work_id.files.post')
  assert.equal(entry.status, 'available')
  assert.equal(entry.nativeSupport.evidence[0].call, 'DrawingRevisionWorkService.uploadFilePrincipal')
  assert.equal(entry.inputContract.properties.form.additionalProperties, false)
  assert.deepEqual(entry.formFields, ['description', 'display_name', 'file', 'purpose'])
  assert.doesNotMatch(JSON.stringify(entry.inputContract), /"(action|asset|binding)"/u)
})
