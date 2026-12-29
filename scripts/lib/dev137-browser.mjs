import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function exercise({origin,database,contexts,revoke,login}) {
  const api=seat=>contexts.get(seat).request;
  const post=(seat,path,data,headers={})=>api(seat).post(path,{data,headers:{origin,...headers},timeout:90000});
  const read=async(seat,path)=>{
    const res=await api(seat).get(path,{timeout:90000});
    assert.equal(res.status(),200,'TEST-'+seat+' '+path);
    return res.json();
  };
  for (const seat of contexts.keys()) {
    const {actions}=await read(seat,'/api/numbering/permissions');
    assert.equal(actions['numbering.create'],['01','02','05'].includes(seat));
    const {snapshot}=await database.queryOne(`SELECT permission_snapshot AS snapshot FROM principal_session_records
      WHERE principal_id=:principal AND revoked_at IS NULL`,{principal:'pdm-standalone-pilot'+seat});
    assert.equal(snapshot.applicationAdministrator,undefined);
    const canReview=snapshot.permissions['action:approval.request.decide:1']?.some(([,allowed])=>allowed)??false;
    assert.equal(canReview,seat==='02','drawing review TEST-'+seat);
  }
  const record={coreName:'DEV137 isolated drawing',itemKind:'manufactured',drawingOnly:true,
    drawingRequested:true,drawingPurposeCode:'M'};
  const create=seat=>post(seat,'/api/numbering/records',record,{'idempotency-key':randomUUID()});
  const created=await create('01');
  assert.equal(created.status(),201);
  const {drawingWork:work}=await created.json();
  const base='/api/pdm/drawing-revision-works/'+work.workId;
  const lease='/api/pdm/edit-sessions/drawing/'+work.workId;
  await read('01',base);
  await read('01',base+'/assembly-packages');
  await read('01','/api/approvals/inbox?view=count&status=pending&limit=1');
  assert.equal((await read('01',lease)).data.editable,true);
  for (const seat of ['02','03','04','05']) {
    assert.equal((await api(seat).get(base)).status(),seat==='04'?403:200,'work TEST-'+seat);
  }
  console.log('DEV137 verified scope and shared read');
  const countDrawings=async()=> (await database.queryOne('SELECT count(*)::int AS n FROM drawing_numbers')).n;
  const before=await countDrawings();
  for (const seat of ['03','04']) assert.equal((await create(seat)).status(),403,'forbidden creation TEST-'+seat);
  assert.equal(await countDrawings(),before,'denied operations must have no effect');
  const ctx=contexts.get('01');
  const page=await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('dialog',dialog=>dialog.accept());
  try {
    await page.goto(origin+'/numbering/drawings/'+work.drawingId+'/workspace?workId='+work.workId,{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click();
    await page.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false);
    const peer=await post('05',lease,{}, {'x-pdm-edit-token':randomUUID()});
    assert.equal(peer.status(),200);
    const lock=(await peer.json()).data;
    assert.equal(lock.owned,false);
    assert.equal(lock.editor.id,'pdm-standalone-pilot01-user');
    console.log('DEV137 verified exclusive editing');
    await revoke('05');
    assert.equal((await api('05').get(base)).status(),401);
    assert.equal((await login(contexts.get('05'),'05')).status(),403);
    const sheet=await ctx.newPage();
    await sheet.setContent('<p>Material: SUS304</p><p>Color: BLACK</p>');
    const buffer=await sheet.pdf();
    await sheet.close();
    const [posted]=await Promise.all([
      page.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),
      page.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({
        name:'DEV137.pdf',mimeType:'application/pdf',buffer}),
    ]);
    assert.ok(posted.ok());
    const sessions='/api/numbering/recognition-sessions';
    const start=page.getByRole('button',{name:'開始辨識',exact:true}).first();
    await start.waitFor();
    const count=await database.queryOne('SELECT count(*)::int AS n FROM drawing_recognition_sessions WHERE batch_work_id=:id',{id:work.workId});
    assert.equal(count.n,0,'recognition must require a click');
    const [res,pdf]=await Promise.all([
      page.waitForResponse(r=>r.url().endsWith(sessions)&&r.request().method()==='POST')
        .then(response=>{ assert.ok(response.ok(),'recognition '+response.status()); return response; }),
      page.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),
      start.click(),
    ]);
    const {session}=await res.json();
    assert.ok(pdf.ok());
    const {session:result}=await read('01',sessions+'/'+session.id);
    assert.equal(result.batchRunning,false);
    assert.equal(result.pdfOcrSources[0].status,'succeeded');
    assert.ok(result.candidates.some(c=>String(c.proposedValue).includes('SUS304')));
    console.log('DEV137 PDF and manual recognition verified');
    await page.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false);
    // A synthetic attachment verifies dispatch and waiting only. No fabricated
    // renderer response, no dependency on SolidWorks or production credentials.
    const [model]=await Promise.all([
      page.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),
      page.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({
        name:'DEV137.SLDPRT',mimeType:'application/octet-stream',buffer:Buffer.from('synthetic queue fixture DEV137')}),
    ]);
    assert.ok(model.ok(),'model upload '+model.status());
    const jobs=await database.query(`SELECT j.status,j.attempt_count FROM drawing_revision_work_files w
      JOIN drawing_revision_files b ON b.id=w.file_binding_id
      JOIN preview_jobs j ON j.source_file_asset_id=b.source_file_asset_id
      WHERE w.work_id=:id AND j.source_extension='sldprt'`,{id:work.workId});
    assert.deepEqual(jobs.map(j=>[j.status,Number(j.attempt_count)]),[['queued',0]]);
    await page.getByRole('tab',{name:/3D/}).first().click();
    await page.getByText('等待解析機',{exact:true}).first().waitFor({timeout:20000});
    assert.equal(await page.getByText(/已接單|正在解析/).count(),0);
    console.log('DEV137 automatic 3D queue verified before claim');
  } finally {
    const cancel=page.getByRole('button',{name:'取消編輯',exact:true});
    if (await cancel.isVisible()) {
      const [release]=await Promise.all([
        page.waitForResponse(r=>r.url().endsWith(lease)&&r.request().method()==='DELETE'),
        cancel.click(),
      ]);
      assert.equal(release.status(),200,'release edit lease before revocation');
    }
    await page.close();
  }
  assert.equal((await read('02',lease)).data.editor,null,'reviewer sees no editor');
}
