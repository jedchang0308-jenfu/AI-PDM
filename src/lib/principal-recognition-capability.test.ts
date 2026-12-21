import { beforeEach, expect, it, vi } from 'vitest'
import { DrawingRecognitionAsyncRepository } from './repositories/drawing-recognition-async-repository'
const mocks = vi.hoisted(() => ({ dynamic: vi.fn(), authorize: vi.fn(), parse: vi.fn(), job: vi.fn() }))
vi.mock('@/lib/principal-resource-capability', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/principal-resource-capability')>(),
  isDynamicRolePolicyInSnapshot: mocks.dynamic, authorizeDynamicResourceCapabilityInSnapshot: mocks.authorize
}))
vi.mock('@/lib/principal-job-authority', () => ({ parsePrincipalJobInitiator: mocks.parse,
  requirePrincipalJobPermissions: mocks.job }))
import { requireRecognitionImpactCapabilities, requireRecognitionJobAuthority,
  requireRecognitionSourceCapabilities } from '@/lib/principal-recognition-capability'
const verified = { profile: { companyId: 'company-one' } } as never
const session = { id: 'session-one', company_id: 'company-one', created_by: 'profile-one',
  initiator_principal_id: 'principal-one', initiator_authority_json: {} }
beforeEach(() => {
  vi.clearAllMocks(); mocks.dynamic.mockResolvedValue(true); mocks.authorize.mockResolvedValue(null)
  mocks.parse.mockReturnValue({ principalId: 'principal-one', pdmUserId: 'profile-one', companyId: 'company-one' })
  mocks.job.mockResolvedValue(undefined)
})
it('requires both actual drawing and part edit for mixed adoption targets', async () => {
  const changes = [{ targetType: 'drawing_revision' }, { targetType: 'part_number' }] as never
  await requireRecognitionImpactCapabilities({} as never, verified, changes)
  expect(mocks.authorize).toHaveBeenCalledWith({}, verified, ['drawing', 'part'], 'edit')
  mocks.authorize.mockResolvedValue(Response.json({}, { status: 403 }))
  await expect(requireRecognitionImpactCapabilities({} as never, verified, changes)).rejects.toMatchObject({ status: 403 })
})
it('rejects unclassified adoption targets instead of treating them as drawing', async () => {
  await expect(requireRecognitionImpactCapabilities({} as never, verified, [{ targetType: 'unknown' }] as never))
    .rejects.toMatchObject({ code: 'RECOGNITION_TARGET_SCOPE_INVALID', status: 503 })
  expect(mocks.authorize).not.toHaveBeenCalled()
})
it('requires download for actual browser original sources with CAD model group', async () => {
  const db = { query: vi.fn(async (_sql: string) => [{ linked_entity_type: 'drawing_revision', source_role: 'cad_3d' }]) }
  await requireRecognitionSourceCapabilities(db as never, verified, 'session-one', 'download', 'source-one')
  expect(mocks.authorize).toHaveBeenCalledWith(db, verified, ['drawing', 'drawing', 'model'], 'download')
  expect(db.query.mock.calls[0][0]).toContain('source.company_id=session.company_id')
})
it('rejects legacy missing or mismatched durable initiators without deriving current epoch', async () => {
  mocks.parse.mockReturnValueOnce(null).mockReturnValueOnce({ principalId: 'other', pdmUserId: 'profile-one', companyId: 'company-one' })
  for (let i = 0; i < 2; i++) await expect(requireRecognitionJobAuthority({} as never, session))
    .rejects.toMatchObject({ code: 'RECOGNITION_INITIATOR_RETRY_REQUIRED', status: 403 })
  expect(mocks.job).not.toHaveBeenCalled()
})
it('checks drawing and all distinct source groups against one original login read', async () => {
  const source = { linked_entity_type: 'shared_model', source_role: 'cad_3d', document_category: 'other' }
  const db = { query: vi.fn(async () => [source, source]) }
  await requireRecognitionJobAuthority(db as never, session)
  expect(mocks.job).toHaveBeenCalledOnce()
  expect(mocks.job).toHaveBeenCalledWith(db, expect.objectContaining({ principalId: 'principal-one' }),
    ['pdm.drawing.view','pdm.drawing.download','pdm.model.view','pdm.model.download'].map(permissionCode =>
      ({permissionKind:'action',permissionCode})), {}, {})
  mocks.job.mockRejectedValue({ status: 403 })
  await expect(requireRecognitionJobAuthority(db as never, session)).rejects.toMatchObject({ status: 403 })
})
it('rejects unknown actual asset types before admitting a recognition worker', async () => {
  const db = { query: vi.fn(async () => [{ linked_entity_type: 'unknown', source_role: 'pdf' }]) }
  await expect(requireRecognitionJobAuthority(db as never, session)).rejects.toMatchObject({ status: 503 })
  expect(mocks.job).not.toHaveBeenCalled()
})
it('renews only a live recognition lease on unchanged files; protected reads still reject revocation', async () => {
  const file = { file_asset_id:'file', content_hash:'original', source_role:'cad_3d', linked_entity_type:'drawing_revision', sort_order:0 }
  const row = { ...session, source_context_id:'revision', source_context_type:'candidate_revision', source_set_fingerprint:'',
    status:'extracting', locked_by:'worker', heartbeat_at:new Date().toISOString() }
  const queryOne = vi.fn(async (sql:string) => sql.startsWith('UPDATE') ? { id:row.id } : row)
  const db = { kind:'postgres', queryOne, query:async () => [file], transaction:async (run:(tx:unknown)=>unknown) => run(db) }
  const repo = new DrawingRecognitionAsyncRepository(db as never)
  const basis = await repo.readCurrentSourceBasis({ companyId:row.company_id, sourceContextId:'revision', sourceContextType:'candidate_revision' })
  row.source_set_fingerprint = basis.sourceSetFingerprint
  const input = { sessionId:row.id, workerId:row.locked_by, ownerPrincipalId:row.initiator_principal_id,
    leaseBasis:{ companyId:row.company_id, attemptCount:1, lockedAt:row.heartbeat_at, sourceSetFingerprint:basis.sourceSetFingerprint } }
  mocks.job.mockRejectedValue({ code:'PRINCIPAL_JOB_INITIATOR_REVOKED', status:403 })
  await repo.heartbeatJob(input)
  await expect(repo.heartbeatJob({ ...input, ownerPrincipalId:'other' })).rejects.toMatchObject({status:409})
  expect(mocks.job).not.toHaveBeenCalled()
  await expect(repo.getClaimedSourceForWorker({ ...input, sourceId:'source' })).rejects.toMatchObject({code:'RECOGNITION_INITIATOR_RETRY_REQUIRED'})
  row.heartbeat_at = new Date(Date.now()-90_000).toISOString()
  await expect(repo.heartbeatJob(input)).rejects.toMatchObject({code:'RECOGNITION_JOB_LOCK_INVALID'})
  row.heartbeat_at = new Date().toISOString()
  file.content_hash = 'replacement'
  await expect(repo.heartbeatJob(input)).rejects.toMatchObject({code:'RECOGNITION_SOURCE_SET_STALE'})
  expect(queryOne.mock.calls.filter(([sql])=>sql.startsWith('UPDATE'))).toHaveLength(1)
})
it('preserves the legacy publication path without changing its job or target behavior', async () => {
  mocks.dynamic.mockResolvedValue(false)
  await requireRecognitionJobAuthority({} as never, session)
  await requireRecognitionImpactCapabilities({} as never, verified, [{ targetType: 'unknown' }] as never)
  expect(mocks.parse).not.toHaveBeenCalled(); expect(mocks.authorize).not.toHaveBeenCalled()
})
