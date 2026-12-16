import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { IndependentBomService } from '../../src/lib/independent-bom/service.ts';
import { IndependentBomReviewService } from '../../src/lib/independent-bom/review.ts';
import { IndependentBomCadService } from '../../src/lib/independent-bom/cad-source.ts';
import { AsyncApprovalPlatformRepository } from '../../src/lib/repositories/approval-platform-async-repository.ts';
import { WorkbenchEditLease } from '../../src/lib/workbench-edit-lease.ts';

export async function checkIndependentBomReview(admin, database) {
  const checks = [];
  await admin.query(`INSERT INTO ai_pdm_core.part_numbers VALUES
    ('review-mother','company','A0300-P01','審核母件','Released'),('review-child','company','A0301-P01','送審時子件名稱','Draft')`);
  const codes = ['numbering.workspace.view', 'numbering.workspace.create', 'numbering.workspace.update', 'numbering.candidate.review.submit', 'approval.request.decide', 'numbering.publish'];
  const actor = (user, denied = []) => ({ profile: { pdmUserId: user, companyId: 'company' },
    session: { contractVersion: 'jenfu.ai-pdm-session.v3', appId: 'ai-pdm', principalId: 'principal-' + user, sessionId: 'session-' + user },
    permissions: { version: 1, resolutionVersion: 2, sourceVersion: 'synthetic-review-source', assignmentVersion: 1,
      assignmentVersionId: 'synthetic', catalogVersion: 'ai-pdm.principal-role-catalog.v7', employeeName: user, scopes: [['global', null]],
      permissions: Object.fromEntries(codes.flatMap(code => ['', ':1', ':2'].map(mask => ['action:' + code + mask, [[0, !denied.includes(code), 'engineer', 'synthetic-assignment']]]))) } });
  const alice = actor('alice'), bob = actor('bob'), context = () => ({ idempotencyKey: randomUUID(), expectedAttempt: 1 });
  const rt = (who, fn) => database.transaction(async tx => { await tx.execute('SET LOCAL ROLE jenfu_ai_pdm_runtime');
    const bom = new IndependentBomService(tx, who); return fn(bom, new IndependentBomReviewService(bom), tx); }, { serializable: true });
  const acquire = (who, workId) => rt(who, async (_bom, _review, tx) => {
    const token = randomBytes(32).toString('base64url');
    const lease = await new WorkbenchEditLease(tx).acquire({ companyId: 'company', kind: 'bom', workId }, who, token);
    assert.equal(lease.owned, true); return { token, generation: lease.generation };
  });
  const viewWork = (bomId, workId) => rt(alice, bom => bom.read(bomId, { kind: 'work', id: workId }));
  const viewReview = (bomId, reviewId) => rt(alice, (_bom, reviews) => reviews.read(bomId, reviewId));
  const { bomId, workId } = await rt(alice, bom => bom.create('review-mother', context()));
  let proof = await acquire(alice, workId);
  let saved = await rt(alice, bom => bom.save(bomId, workId, { lines: [{ id: 'bearing', parentId: null, partId: null, name: '待配對軸承',
    quantity: '2', unit: '件', included: true, origin: 'manual', sourceKey: null }], noChildrenConfirmed: true }, { ...context(), proof, expectedRowVersion: 1 }));
  assert.equal(saved.payload.noChildrenConfirmed, false);
  await assert.rejects(() => rt(alice, (_bom, reviews) => reviews.submitWork(bomId, workId, 'research', { ...context(), proof, expectedRowVersion: saved.rowVersion })),
    error => error.status === 422 && error.issues.some(issue => issue.lineId === 'bearing' && issue.field === 'partId'));
  assert.equal((await viewWork(bomId, workId)).status, 'editing');
  saved = await rt(alice, bom => bom.save(bomId, workId, { lines: [{ ...saved.payload.lines[0], partId: 'review-child' }], noChildrenConfirmed: false },
    { ...context(), proof, expectedRowVersion: saved.rowVersion }));
  const first = await rt(alice, (_bom, reviews) => reviews.submitWork(bomId, workId, 'research', { ...context(), proof, expectedRowVersion: saved.rowVersion }));
  assert.equal(first.attempt, 1); assert.equal((await viewWork(bomId, workId)).readonly, true);
  await assert.rejects(() => rt(alice, bom => bom.save(bomId, workId, { lines: saved.payload.lines, noChildrenConfirmed: false }, { ...context(), proof, expectedRowVersion: first.rowVersion })), { status: 409 });
  checks.push('research-requires-mapped-included-lines-but-permits-draft-parts-and-freezes-submitted-work');
  const inbox = (purpose, companyId = 'company', visible = true) => rt(bob, async (_bom, _reviews, tx) => {
    const page = await new AsyncApprovalPlatformRepository(tx).listPrincipalWorkReviewInbox({
      companyId, actorId: 'bob', principalId: 'principal-bob', query: 'A0300-P01',
      sharedAccess: { bom: visible, part: true }, actionCode: 'numbering.pdm_bom_' + purpose + '_review'
    });
    return page;
  });
  const firstPage = await inbox('research');
  assert.equal(firstPage.summary.pending, 1);
  assert.equal(firstPage.items[0].id, first.reviewId);
  assert.equal(firstPage.items[0].primaryTarget.targetId, bomId);
  assert.equal(firstPage.items[0].requestedBy, 'alice');
  assert.equal((await inbox('formal')).summary.pending, 0);
  assert.equal((await inbox('research', 'other-company')).summary.pending, 0);
  assert.equal((await inbox('research', 'company', false)).summary.pending, 0);
  const reviewOne = await viewReview(bomId, first.reviewId);
  await assert.rejects(() => rt(bob, (_bom, reviews) => reviews.decide(bomId, first.reviewId, 'return', '', { ...context(), expectedRowVersion: reviewOne.rowVersion })), { status: 422 });
  const returned = await rt(bob, (_bom, reviews) => reviews.decide(bomId, first.reviewId, 'return', '軸承改為三件', { ...context(), expectedRowVersion: reviewOne.rowVersion }));
  assert.equal(returned.workId, workId);
  assert.equal((await inbox('research')).summary.pending, 0);
  const returnedWork = await viewWork(bomId, workId); assert.equal(returnedWork.label, '0.1'); assert.equal(returnedWork.readonly, false);
  proof = await acquire(bob, workId);
  saved = await rt(bob, bom => bom.save(bomId, workId, { lines: [{ ...returnedWork.payload.lines[0], quantity: '3' }], noChildrenConfirmed: false },
    { ...context(), proof, expectedRowVersion: returnedWork.rowVersion }));
  const second = await rt(bob, (_bom, reviews) => reviews.submitWork(bomId, workId, 'research', { ...context(), proof, expectedRowVersion: saved.rowVersion }));
  assert.equal(second.reviewId, first.reviewId); assert.equal(second.attempt, 2);
  const resubmitted = await inbox('research');
  assert.equal(resubmitted.summary.pending, 1);
  assert.equal(resubmitted.items[0].id, second.reviewId);
  assert.equal(resubmitted.items[0].requestedBy, 'bob');
  checks.push('review-inbox-count-scopes-company-rights-purpose-and-current-attempt-on-resubmission');
  const reviewTwo = await viewReview(bomId, first.reviewId);
  assert.equal(reviewTwo.label, '0.1'); assert.equal(reviewTwo.payload.lines[0].quantity, '3');
  assert.equal(reviewTwo.review.comparison.lines[0].quantity, '2');
  const oldAttempt = await rt(alice, (_bom, reviews) => reviews.read(bomId, first.reviewId, 1));
  assert.equal(oldAttempt.payload.lines[0].quantity, '2');
  assert.ok(reviewTwo.review.opinions.some(event => event.detail.reason === '軸承改為三件'));
  await assert.rejects(() => rt(bob, (_bom, reviews) => reviews.decide(bomId, first.reviewId, 'approve', '', { ...context(), expectedAttempt: 1, expectedRowVersion: reviewTwo.rowVersion })), { status: 409 });
  const researchRelease = await rt(bob, (_bom, reviews) => reviews.decide(bomId, first.reviewId, 'approve', '', { ...context(), expectedAttempt: 2, expectedRowVersion: reviewTwo.rowVersion }));
  assert.equal(researchRelease.label, '0.1'); assert.equal(await rt(alice, bom => bom.openDraft(bomId)), null);
  await assert.rejects(() => rt(bob, (_bom, reviews) => reviews.decide(bomId, first.reviewId, 'approve', '', { ...context(), expectedRowVersion: reviewTwo.rowVersion })), { status: 409 });
  checks.push('research-return-keeps-01-with-immutable-attempts-opinion-and-previous-attempt-comparison-no-auto-draft');
  await assert.rejects(() => rt(alice, (_bom, reviews) => reviews.submitRevision(bomId, researchRelease.revisionId, context())),
    error => error.status === 422 && error.issues.some(issue => issue.message === '料號尚未發行'));
  await admin.query("UPDATE ai_pdm_core.part_numbers SET record_status='Released' WHERE id='review-child'");
  const regular = await rt(alice, bom => bom.revise(bomId, researchRelease.revisionId, context()));
  assert.equal(regular.label, '0.2');
  const formal = await rt(alice, (_bom, reviews) => reviews.submitRevision(bomId, researchRelease.revisionId, context()));
  const sameFormal = await rt(bob, (_bom, reviews) => reviews.submitRevision(bomId, researchRelease.revisionId, context()));
  assert.equal(sameFormal.reviewId, formal.reviewId);
  const regularProof = await acquire(alice, regular.workId);
  await assert.rejects(() => rt(alice, (_bom, reviews) => reviews.submitWork(bomId, regular.workId, 'formal', { ...context(), proof: regularProof, expectedRowVersion: 1 })), { status: 409 });
  await assert.rejects(() => rt(alice, (_bom, reviews) => reviews.submitWork(bomId, regular.workId, 'research', { ...context(), proof: regularProof, expectedRowVersion: 1 })), { status: 409 });
  checks.push('formal-validates-released-parts-single-case-and-research02-blocked-during-formal01');
  const formalInbox = await inbox('formal');
  assert.equal(formalInbox.items[0].id, formal.reviewId);
  assert.equal(formalInbox.items[0].actionTitle, 'BOM 正式版審核');
  const formalView = await viewReview(bomId, formal.reviewId);
  for (const denied of ['approval.request.decide', 'numbering.publish']) await assert.rejects(() => rt(actor('bob', [denied]),
    (_bom, reviews) => reviews.decide(bomId, formal.reviewId, 'approve', '', { ...context(), expectedRowVersion: formalView.rowVersion })), { status: 403 });
  const correction = await rt(bob, (_bom, reviews) => reviews.decide(bomId, formal.reviewId, 'return', '正式用量改為五件', { ...context(), expectedRowVersion: formalView.rowVersion }));
  const correctionView = await viewWork(bomId, correction.workId);
  assert.equal(correctionView.label, '0.1'); assert.equal(correctionView.workKind, 'correction');
  assert.equal((await viewWork(bomId, regular.workId)).status, 'editing');
  assert.equal((await rt(alice, bom => bom.revision(bomId, researchRelease.revisionId))).payload.lines[0].quantity, '3');
  const draftScope = { companyId: 'company', kind: 'bom', workId: regular.workId };
  const busy = await rt(bob, (_bom, _review, tx) => new WorkbenchEditLease(tx).acquire({ ...draftScope, workId: correction.workId }, bob, randomBytes(32).toString('base64url')));
  assert.equal(busy.owned, false);
  await rt(alice, (_bom, _review, tx) => new WorkbenchEditLease(tx).release(draftScope, alice, regularProof));
  const correctionProof = await acquire(alice, correction.workId);
  const corrected = await rt(alice, bom => bom.save(bomId, correction.workId, { lines: [{ ...correctionView.payload.lines[0], quantity: '5' }], noChildrenConfirmed: false },
    { ...context(), proof: correctionProof, expectedRowVersion: correctionView.rowVersion }));
  const formalAgain = await rt(alice, (_bom, reviews) => reviews.submitWork(bomId, correction.workId, 'formal', { ...context(), proof: correctionProof, expectedRowVersion: corrected.rowVersion }));
  assert.equal(formalAgain.reviewId, formal.reviewId); assert.equal(formalAgain.attempt, 2);
  const formalTwo = await viewReview(bomId, formal.reviewId);
  assert.equal(formalTwo.payload.lines[0].quantity, '5'); assert.equal(formalTwo.review.comparison.lines[0].quantity, '3');

  checks.push('issued-research-return-creates-same-label-correction-without-changing-issued-source-or-parallel-draft');
  const releaseContext = { ...context(), expectedAttempt: 2, expectedRowVersion: formalTwo.rowVersion };
  await admin.query("UPDATE ai_pdm_core.part_numbers SET record_status='Draft' WHERE id='review-child'");
  await assert.rejects(() => rt(bob, (_bom, reviews) => reviews.decide(bomId, formal.reviewId, 'approve', '', releaseContext)),
    error => error.status === 422 && error.issues.some(issue => issue.lineId === 'bearing' && issue.field === 'partId'));
  assert.equal((await viewReview(bomId, formal.reviewId)).status, 'reviewing');
  await admin.query("UPDATE ai_pdm_core.part_numbers SET record_status='Released' WHERE id='review-child'");
  await assert.rejects(() => rt(bob, async (_bom, reviews) => { await reviews.decide(bomId, formal.reviewId, 'approve', '', releaseContext); throw new Error('simulated-commit-failure'); }), /simulated-commit-failure/);
  assert.equal((await viewReview(bomId, formal.reviewId)).status, 'reviewing');
  assert.equal((await admin.query("SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_revisions WHERE bom_id=$1 AND kind='formal'", [bomId])).rows[0].n, 0);
  const released = await rt(bob, (_bom, reviews) => reviews.decide(bomId, formal.reviewId, 'approve', '', releaseContext));
  assert.equal(released.label, '1');
  assert.deepEqual(await rt(bob, (_bom, reviews) => reviews.decide(bomId, formal.reviewId, 'approve', '', releaseContext)), released);
  const formalOne = await rt(alice, bom => bom.read(bomId, { kind: 'revision', id: released.revisionId }));
  assert.equal(formalOne.readonly, true); assert.equal(formalOne.payload.lines[0].quantity, '5');
  assert.equal(formalOne.payload.childBomVersions['review-child'], null);
  assert.equal((await rt(alice, bom => bom.read(bomId))).selector.id, released.revisionId);
  checks.push('final-approval-atomically-publishes-integer1-effective-pointer-idempotently-rollback-consumes-no-number');
  // A child's later release cannot rewrite the historical parent, including the
  // explicit fact that the parent had no child BOM to pin at its first release.
  const child = await rt(alice, bom => bom.create('review-child', context())), childProof = await acquire(alice, child.workId);
  await assert.rejects(() => rt(alice, (_bom, reviews) => reviews.submitWork(child.bomId, child.workId, 'formal', { ...context(), proof: childProof, expectedRowVersion: 1 })),
    error => error.status === 422 && error.issues.some(issue => issue.field === 'noChildrenConfirmed'));
  const declared = await rt(alice, bom => bom.save(child.bomId, child.workId, { lines: [], noChildrenConfirmed: true }, { ...context(), proof: childProof, expectedRowVersion: 1 }));
  const childSubmitted = await rt(alice, (_bom, reviews) => reviews.submitWork(child.bomId, child.workId, 'formal', { ...context(), proof: childProof, expectedRowVersion: declared.rowVersion }));
  const childRelease = await rt(bob, (_bom, reviews) => reviews.decide(child.bomId, childSubmitted.reviewId, 'approve', '', { ...context(), expectedRowVersion: 1 }));
  const awaitProof = await acquire(alice, regular.workId);
  const parallel = await rt(alice, (_bom, reviews) => reviews.submitWork(bomId, regular.workId, 'research', { ...context(), proof: awaitProof, expectedRowVersion: 1 }));
  await assert.rejects(() => rt(alice, (_bom, reviews) => reviews.submitRevision(bomId, researchRelease.revisionId, context())), { status: 409 });
  const parallelView = await viewReview(bomId, parallel.reviewId);
  const parallelRelease = await rt(bob, (_bom, reviews) => reviews.decide(bomId, parallel.reviewId, 'approve', '', { ...context(), expectedRowVersion: parallelView.rowVersion }));
  assert.equal(parallelRelease.label, '0.2');
  const withdrew = await rt(alice, (_bom, reviews) => reviews.submitRevision(bomId, parallelRelease.revisionId, context()));
  await rt(bob, (_bom, reviews) => reviews.withdraw(bomId, withdrew.reviewId, '由另一位有權工程師撤回', { ...context(), expectedRowVersion: 1 }));
  assert.equal((await rt(alice, bom => bom.read(bomId))).label, '1');
  const finalCase = await rt(alice, (_bom, reviews) => reviews.submitRevision(bomId, parallelRelease.revisionId, context()));
  const opening = await rt(alice, (_bom,reviews) => reviews.read(bomId, finalCase.reviewId, 1));
  const againstFormal = await rt(alice, (_bom,reviews) => reviews.read(bomId, finalCase.reviewId, 1, true));
  assert.deepEqual(opening.review.formalComparison,{label:'1',selected:false});
  assert.deepEqual(againstFormal.review.formalComparison,{label:'1',selected:true});
  assert.deepEqual(againstFormal.review.comparison,formalOne.payload);
  const secondFormal = await rt(bob, (_bom, reviews) => reviews.decide(bomId, finalCase.reviewId, 'approve', '', { ...context(), expectedRowVersion: 1 }));
  assert.equal(secondFormal.label, '2');
  const pinned = await rt(alice, bom => bom.revision(bomId, secondFormal.revisionId));
  assert.equal(pinned.payload.childBomVersions['review-child'].revisionId, childRelease.revisionId);
  assert.equal((await rt(alice, bom => bom.revision(bomId, released.revisionId))).payload.childBomVersions['review-child'], null);
  await admin.query("UPDATE ai_pdm_core.part_numbers SET part_name='後來改名' WHERE id='review-child'");
  assert.equal((await rt(alice, bom => bom.revision(bomId, released.revisionId))).payload.lines[0].name, '送審時子件名稱');
  const partRowId = randomUUID();
  await admin.query(`INSERT INTO ai_pdm_core.canonical_workbench_states VALUES
    ($1,'company','part','review-child','part_formal'),($2,'company','part','review-child','part_work'),
    ($3,'other-company','part','review-mother','part_formal')`, [partRowId, randomUUID(), randomUUID()]);
  const historical = await rt(alice, bom => bom.read(bomId, {kind:'revision',id:released.revisionId}));
  assert.deepEqual(historical.currentPartLinks, {'review-child': '/parts?detail=cw_' + partRowId});
  const currentPart = await admin.query(`SELECT p.part_name FROM ai_pdm_core.canonical_workbench_states s
    JOIN ai_pdm_core.part_numbers p ON p.company_id=s.company_id AND p.id=s.canonical_entity_id WHERE s.id=$1`, [partRowId]);
  assert.equal(currentPart.rows[0].part_name, '後來改名');
  assert.equal(historical.payload.childBomVersions['review-child'], null);
  assert.equal(historical.latestChildVersions['review-child'].revisionId, childRelease.revisionId);
  const {bomRevisionDownload} = await import('../../src/lib/independent-bom/revision-download.ts');
  const attachment = bomRevisionDownload(historical);
  const csv = await attachment.text();
  assert.ok(csv.includes('送審時子件名稱')); assert.ok(!csv.includes('後來改名'));
  assert.ok(csv.includes(released.revisionId)); assert.match(attachment.headers.get('content-disposition'), /attachment/);
  checks.push('formal-comparison-switch-historical-child-latest-and-exact-revision-download-after-rename');
  checks.push('zero-child-declaration-required-child-history-pins-presence-or-absence-and-withdraw-does-not-reserve-integer');
  await admin.query(`UPDATE ai_pdm_core.part_numbers SET record_status='Released' WHERE id IN ('cad-mother','service-child');
    UPDATE ai_pdm_core.drawing_assembly_packages SET configurations_json='["預設","其他"]' WHERE id='cad-package-next'`);
  const cadGroup = (await rt(alice, bom => bom.list('A0200-P01'))).groups[0];
  const cadWorkId = cadGroup.rows.find(row => row.selector.kind === 'work').selector.id;
  const cadView = await viewWork(cadGroup.bomId, cadWorkId), cadProof = await acquire(alice, cadWorkId);
  const cadSave = await rt(alice, bom => bom.save(cadGroup.bomId, cadWorkId, { lines: cadView.payload.lines.map(line => ({ ...line, included: Boolean(line.partId) })), noChildrenConfirmed: false },
    { ...context(), proof: cadProof, expectedRowVersion: cadView.rowVersion }));
  const cadSubmitted = await rt(alice, (_bom, reviews) => reviews.submitWork(cadGroup.bomId, cadWorkId, 'formal', { ...context(), proof: cadProof, expectedRowVersion: cadSave.rowVersion }));
  const native = JSON.parse((await admin.query("SELECT result_json FROM ai_pdm_core.drawing_assembly_analysis WHERE id='cad-analysis-next'")).rows[0].result_json);
  native.configurations.find(config => config.name === '預設').bom.rows[0].quantity = '7';
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_analysis SET result_json=$1,result_digest='post-submit-analysis',draft_version=2 WHERE id='cad-analysis-next'", [JSON.stringify(native)]);
  const cadReview = await viewReview(cadGroup.bomId, cadSubmitted.reviewId);
  assert.equal(cadReview.payload.lines.find(line => line.partId === 'service-child').quantity, '3');
  assert.equal(cadReview.review.cadAfterSubmission.changes[0].before.quantity, '6');
  assert.equal(cadReview.review.cadAfterSubmission.changes[0].after.quantity, '7');
  const cadReleased = await rt(bob, (_bom, reviews) => reviews.decide(cadGroup.bomId, cadSubmitted.reviewId, 'approve', '', { ...context(), expectedRowVersion: 1 }));
  const frozenCad = await rt(alice, bom => bom.revision(cadGroup.bomId, cadReleased.revisionId));
  assert.equal(frozenCad.payload.lines.find(line => line.partId === 'service-child').quantity, '3');
  checks.push('formal-allows-unresolved-cad-differences-before-submit-later-cad-change-is-visible-but-does-not-rewrite-or-block-frozen-approval');
  // DEV-135: leave a CAD delta unresolved for one release, then explicitly adopt it.
  native.configurations.find(config => config.name === '預設').bom.rows[0].quantity = '3';
  await admin.query("UPDATE ai_pdm_core.drawing_assembly_analysis SET result_json=$1,result_digest='three-pieces',draft_version=3 WHERE id='cad-analysis-next'", [JSON.stringify(native)]);
  const quantity = view => view.payload.lines.find(line => line.partId === 'service-child').quantity;
  const releaseCad = async (sourceId, adopt) => {
    const {workId} = await rt(alice, bom => bom.revise(cadGroup.bomId, sourceId, context()));
    const proof = await acquire(alice, workId);
    const work = await viewWork(cadGroup.bomId, workId);
    let edited = work;
    if (!adopt) edited = await rt(alice, bom => bom.save(cadGroup.bomId, workId, {
      lines: work.payload.lines.map(line => line.partId === 'service-child' ? {...line, quantity:'2'} : line),
      noChildrenConfirmed:false
    }, {...context(), proof, expectedRowVersion: work.rowVersion}));
    const preview = await rt(alice, bom => new IndependentBomCadService(bom).preview(cadGroup.bomId, workId));
    assert.equal(preview.differences[0].after.quantity, '3');
    assert.equal(quantity(await viewWork(cadGroup.bomId, workId)), '2');
    if (adopt) edited = await rt(alice, bom => new IndependentBomCadService(bom).apply(cadGroup.bomId, workId, {
      sourceToken:preview.sourceToken, resolutions:[{key:preview.differences[0].key,decision:'adopt'}]
    }, {...context(), proof, expectedRowVersion: edited.rowVersion}));
    const submitted = await rt(alice, (_, reviews) => reviews.submitWork(cadGroup.bomId, workId, 'formal',
      {...context(),proof,expectedRowVersion:edited.rowVersion}));
    const reviewed = await viewReview(cadGroup.bomId,submitted.reviewId);
    assert.equal(quantity(reviewed),adopt?'3':'2');
    const issued = await rt(bob, (_, reviews) => reviews.decide(cadGroup.bomId,submitted.reviewId,'approve','',
      {...context(),expectedRowVersion:reviewed.rowVersion}));
    assert.equal(quantity(await rt(alice,bom=>bom.revision(cadGroup.bomId,issued.revisionId))),adopt?'3':'2');
    return issued.revisionId;
  };
  const two = await releaseCad(cadReleased.revisionId,false);
  await releaseCad(two,true);
  assert.equal(quantity(await rt(alice,bom=>bom.revision(cadGroup.bomId,two))),'2');
  checks.push('cad-three-keeps-two-until-adopted-and-reviewed-prior-two-remains-frozen');
  // B13. The same bearing is present in two branches. Correct only the nominated line.
  await admin.query(`INSERT INTO ai_pdm_core.part_numbers VALUES
    ('dual-root','company','A0330-P01','雙軸座','Released'),('dual-left','company','A0331-P01','左座','Released'),
    ('dual-right','company','A0332-P01','右座','Released'),('dual-bearing','company','A0333-P01','軸承','Released')`);
  const base = await rt(alice, bom => bom.create('dual-root', context()));
  const rows = ['left','right'].flatMap(side => {
    const parent = { id:side, parentId:null, partId:'dual-'+side, name:side, quantity:'1', unit:'件', included:true, origin:'manual', sourceKey:null };
    return [parent, { ...parent, id:side+'-bearing', parentId:side, partId:'dual-bearing', name:'軸承', quantity:'2' }];
  });
  const initialProof = await acquire(alice, base.workId);
  const initial = await rt(alice, bom => bom.save(base.bomId, base.workId, { lines:rows, noChildrenConfirmed:false },
    { ...context(), proof:initialProof, expectedRowVersion:1 }));
  const draft = await rt(alice, bom => bom.retainOrCancel(base.bomId, base.workId, 'retain',
    { ...context(), proof:initialProof, expectedRowVersion:initial.rowVersion }));
  const submit = (proof, expectedRowVersion) => rt(alice, (_bom, reviews) =>
    reviews.submitWork(base.bomId, draft.workId, 'formal', { ...context(), proof, expectedRowVersion }));
  const original = await submit(await acquire(alice, draft.workId), (await viewWork(base.bomId, draft.workId)).rowVersion);
  const pending = await viewReview(base.bomId, original.reviewId);
  assert.equal(pending.label, '0.2');
  const reason = '右座 A0332-P01 下的軸承 A0333-P01 應為三件，左座維持兩件';
  await rt(bob, (_bom, reviews) => reviews.decide(base.bomId, original.reviewId, 'return', reason,
    { ...context(), expectedRowVersion:pending.rowVersion }));
  const prior = await viewWork(base.bomId, draft.workId);
  const correctedProof = await acquire(alice, draft.workId);
  const correctedPair = await rt(alice, bom => bom.save(base.bomId, draft.workId, {
    lines:prior.payload.lines.map(row => row.id === 'right-bearing' ? { ...row, quantity:'3' } : row), noChildrenConfirmed:false
  }, { ...context(), proof:correctedProof, expectedRowVersion:prior.rowVersion }));
  const resubmission = await submit(correctedProof, correctedPair.rowVersion);
  assert.equal(resubmission.reviewId, original.reviewId);
  assert.equal(resubmission.attempt, 2);
  const latest = await viewReview(base.bomId, original.reviewId);
  assert.equal(latest.label, '0.2');
  assert.ok(latest.review.opinions.some(event => event.detail.reason === reason));
  const quantities = view => Object.fromEntries(view.payload.lines.filter(row => row.partId === 'dual-bearing').map(row => [row.parentId,row.quantity]));
  const previous = await rt(alice, (_bom, reviews) => reviews.read(base.bomId, original.reviewId, 1));
  assert.deepEqual(quantities(previous), { left:'2', right:'2' });
  assert.deepEqual(quantities(latest), { left:'2', right:'3' });
  const result = await rt(bob, (_bom, reviews) => reviews.decide(base.bomId, original.reviewId, 'approve', '',
    { ...context(), expectedAttempt:2, expectedRowVersion:latest.rowVersion }));
  assert.deepEqual(quantities(await rt(alice, bom => bom.revision(base.bomId, result.revisionId))), { left:'2', right:'3' });
  assert.equal((await admin.query('SELECT count(*)::int n FROM ai_pdm_core.pdm_bom_works WHERE bom_id=$1 AND minor=3',[base.bomId])).rows[0].n, 0);
  checks.push('formal-02-return-same-bearing-two-parents-only-nominated-line-changes-on-resubmission-and-release');
  return { checks, scope: 'isolated PostgreSQL review/release service and shared pending-inbox queries with synthetic actors; this runner does not test HTTP or the browser' };
}
