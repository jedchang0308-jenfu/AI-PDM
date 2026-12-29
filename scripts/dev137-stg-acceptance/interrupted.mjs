import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function checkInterruptedBatch(context,origin,mode='expiry',peer=null){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const request=context.request
 const created=await request.post(origin+'/api/numbering/records',{headers:{origin,'idempotency-key':randomUUID()},data:{coreName:'DEV137 STG recognition acceptance '+randomUUID(),itemKind:'manufactured',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'}})
 assert.equal(created.status(),201)
 const {drawingWork:w}=await created.json()
 const base='/api/pdm/drawing-revision-works/'+w.workId,lease='/api/pdm/edit-sessions/drawing/'+w.workId
 const page=await context.newPage();page.setDefaultTimeout(18000);page.on('dialog',d=>d.accept())
 const results=[]
 try{
 await page.goto(origin+'/numbering/drawings/'+w.drawingId+'/workspace?workId='+w.workId)
 await page.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
 await page.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
 const competing=await request.post(origin+lease,{headers:{origin,'x-pdm-edit-token':randomUUID()+randomUUID()},data:{}})
 assert.equal(competing.status(),200);assert.equal((await competing.json()).data.owned,false)
 const stale=await request.patch(origin+lease,{headers:{origin,'x-pdm-edit-token':randomUUID()+randomUUID(),'x-pdm-edit-generation':'1'},data:{}})
 assert.equal(stale.status(),409);results.push('EXCLUSIVE_AND_STALE_REJECTED')
 const pdf=await context.newPage()
 let bytes
 try{await pdf.setContent('<p>Material: SUS304</p><p>Color: BLACK</p>');bytes=await pdf.pdf()}finally{await pdf.close()}
 const [upload]=await Promise.all([page.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),page.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({name:'DEV137-STG.pdf',mimeType:'application/pdf',buffer:bytes})])
 assert.ok(upload.ok());results.push('PDF_UPLOAD')
 await page.route('**/client-adapter-results',route=>route.abort(),{times:1})
 const [session,delayed]=await Promise.all([
  page.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'),
  page.waitForRequest('**/client-adapter-results'),
  page.getByRole('button',{name:'開始辨識',exact:true}).first().click()
 ])
 assert.ok(session.ok())
 const {session:first}=await session.json()
 const status=async()=>{
  const r=await request.get(origin+'/api/numbering/recognition-sessions/'+first.id)
  assert.equal(r.status(),200)
  return (await r.json()).session
 }
 assert.equal((await status()).batchRunning,true,'DEV137_BATCH_RUNNING')
 if(mode==='stop'){
  const proof=upload.request().headers()
  const headers={origin,'x-pdm-edit-token':proof['x-pdm-edit-token'],'x-pdm-edit-generation':proof['x-pdm-edit-generation']}
  const sessionPost=r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'
  try{
   const [stop]=await Promise.all([page.waitForResponse(sessionPost),page.getByRole('button',{name:'停止辨識',exact:true}).first().click()])
   assert.equal(stop.request().postDataJSON().stopSessionId,first.id)
   assert.ok(stop.ok())
   assert.equal((await status()).batchRunning,false)
   const fresh=await context.newPage()
   let buffer
   try{await fresh.setContent('<p>Material: SUS316</p>');buffer=await fresh.pdf()}finally{await fresh.close()}
   const [added]=await Promise.all([page.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),
    page.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({name:'DEV137-STG.pdf',mimeType:'application/pdf',buffer})])
   assert.ok(added.ok(),'DEV137_UPLOAD_AFTER_STOP')
   console.log('DEV137_STOP_UPLOAD_PASS',w.workId)
   const [restart,adapter]=await Promise.all([page.waitForResponse(sessionPost),page.waitForResponse('**/client-adapter-results'),
    page.getByRole('button',{name:/^(重新辨識|開始辨識)$/}).first().click()])
   assert.ok(restart.ok()&&adapter.ok())
   const {session:next}=await restart.json()
   assert.notEqual(next.id,first.id)
   const readNext=async()=>{const r=await request.get(origin+'/api/numbering/recognition-sessions/'+next.id);assert.ok(r.ok());return (await r.json()).session}
   const before=await readNext()
   assert.equal(before.batchRunning,false)
   assert.ok(before.pdfOcrSources.length&&before.pdfOcrSources.every(f=>f.status==='succeeded'))
   assert.ok(before.candidates.some(c=>c.proposedValue==='SUS316'))
   assert.equal(delayed.url(),origin+'/api/numbering/recognition-sessions/'+first.id+'/client-adapter-results')
   const late=await request.post(delayed.url(),{headers,data:delayed.postDataJSON(),maxRedirects:0})
   console.log('DEV137_LATE_RESPONSE',late.status())
   assert.ok([200,409].includes(late.status()))
   const after=await readNext()
   assert.equal(after.rowVersion,before.rowVersion)
   assert.deepEqual(after.candidates,before.candidates)
   assert.equal((await status()).batchRunning,false)
   console.log('DEV137_STOP_RERUN_PASS',w.workId)
  }finally{
   await page.close()
   assert.equal((await request.delete(origin+lease,{headers})).status(),200)
   assert.equal((await (await request.get(origin+lease)).json()).data.editor,null)
  }
  return
 }
 if(mode==='timeout'){
  const proof=upload.request().headers()
  const headers={origin,'x-pdm-edit-token':proof['x-pdm-edit-token'],'x-pdm-edit-generation':proof['x-pdm-edit-generation']}
  const start=performance.now()
  try{
   const checkOwner=async()=>{
    const response=await request.get(origin+lease,{headers})
    assert.equal(response.status(),200,'DEV137_TIMEOUT_RENEW')
    assert.equal((await response.json()).data.owned,true)
   }
   for(let i=0;i<=10;i++){
    await checkOwner()
    if(i===0||i===5||i===10)console.log('DEV137_TIMEOUT_RENEWED',i,w.workId)
    if(i<10)await new Promise(resolve=>setTimeout(resolve,Math.max(0,(i+1)*58000-(performance.now()-start))))
   }
   assert.equal((await status()).batchRunning,true,'DEV137_EARLY_END')
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,605000-(performance.now()-start))))
   const end=await status()
   assert.equal(end.batchRunning,false)
   assert.match(end.errorSummary,/逾時/)
   assert.equal(end.pdfOcrSources[0].status,'timeout')
   await checkOwner()
   console.log('DEV137_TIMEOUT_PASS',w.workId)
  }finally{
   assert.equal((await request.delete(origin+lease,{headers})).status(),200)
   assert.equal((await (await request.get(origin+lease)).json()).data.editor,null)
  }
  return
 }
 if(mode==='retry'){
  const proof=upload.request().headers()
  const headers={origin,'x-pdm-edit-token':proof['x-pdm-edit-token'],'x-pdm-edit-generation':proof['x-pdm-edit-generation']}
  try{
   if(peer){
    const sessions=origin+'/api/numbering/recognition-sessions'
    const progress=await peer.request.get(sessions+'/'+first.id)
    assert.equal(progress.status(),200,'DEV137_PEER_PROGRESS_'+progress.status())
    const snapshot=(await progress.json()).session
    assert.equal(snapshot.batchRunning,true)
    const input=session.request().postDataJSON()
    assert.equal(input.sourceContextType,'drawing_revision')
    for(const data of [{...input,stopSessionId:first.id},input]){
     const denied=await peer.request.post(sessions,{headers:{origin,'idempotency-key':randomUUID()},data})
     assert.equal(denied.status(),409,'DEV137_PEER_COMMAND_'+denied.status())
     assert.equal((await denied.json()).error.code,'WORKBENCH_EDIT_LOCK_REQUIRED')
    }
    const unchanged=await status()
    assert.equal(unchanged.batchRunning,true)
    assert.equal(unchanged.rowVersion,snapshot.rowVersion)
    console.log('DEV137_PEER_PROGRESS_PROTECTED',w.workId)
   }
   const {data,meta}=await (await request.get(origin+base)).json()
   const blocked=await request.post(origin+base+'/files',{headers:{...headers,'if-match':String(data.rowVersion),'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},multipart:{file:{name:'DEV137-blocked.pdf',mimeType:'application/pdf',buffer:bytes}}})
   assert.equal(blocked.status(),409,'DEV137_FILE_LOCK_'+blocked.status())
   assert.equal((await blocked.json()).error.code,'WORKBENCH_ROW_VERSION_CONFLICT')
   const after=(await (await request.get(origin+base)).json()).data
   assert.equal(after.rowVersion,data.rowVersion)
   assert.deepEqual(after.files.map(f=>f.id),data.files.map(f=>f.id))
   console.log('DEV137_FILE_LOCK_PASS',w.workId)
   const [retry]=await Promise.all([
    page.waitForResponse(r=>r.url().endsWith('/'+first.id+'/client-adapter-results')),
    page.getByRole('button',{name:/^重試(此檔| PDF)$/}).first().click()
   ])
   assert.ok(retry.ok())
   const done=await status()
   assert.equal(done.batchRunning,false)
   assert.equal(done.pdfOcrSources[0].status,'succeeded')
   console.log('DEV137_SAME_BATCH_PASS',w.workId)
   {
  const {data,meta}=await (await request.get(origin+base)).json()
  const duplicate=await request.post(origin+base+'/files',{headers:{...headers,'if-match':String(data.rowVersion),'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},multipart:{file:{name:'DEV137-same.pdf',mimeType:'application/pdf',buffer:bytes}}})
  console.log('DEV137_IDENTICAL_UPLOAD',duplicate.status(),w.workId)
  assert.equal(duplicate.status(),200)
  const after=await status()
  assert.ok(!after.sourceStale)
  assert.equal(after.sourceSetFingerprint,done.sourceSetFingerprint)
  assert.equal(after.pdfOcrSources[0].status,'succeeded')
  assert.ok(after.candidates.some(c=>c.proposedValue==='SUS304'))
  console.log('DEV137_IDENTICAL_PASS',w.workId)
   }
  }finally{
   await page.close()
   assert.equal((await request.delete(origin+lease,{headers})).status(),200)
   assert.equal((await (await request.get(origin+lease)).json()).data.editor,null)
  }
  return
 }
 await page.route('**/edit-sessions/**',route=>route.abort())
 await page.close()
 const check=async()=> (await (await request.get(origin+lease)).json()).data
 assert.ok((await check()).editor,'DEV137_LOST_CONNECTION')
 console.log('DEV137_INTERRUPTED_WAIT',w.workId)
 await new Promise(resolve=>setTimeout(resolve,93000))
 assert.equal((await check()).editor,null)
 const headers={origin,'x-pdm-edit-token':randomUUID()}
 const take=await request.post(origin+lease,{headers,data:{}})
 assert.equal(take.status(),200)
 const {data:proof}=await take.json()
 assert.equal(proof.owned,true)
 headers['x-pdm-edit-generation']=String(proof.generation)
 try{
  const stopped=await status()
  assert.equal(stopped.batchRunning,false)
  assert.equal(stopped.status,'cancelled','DEV137_CANCELLED_ON_EXPIRY')
  const {data,meta}=await (await request.get(origin+base)).json()
  const replacement=await context.newPage()
  let updated
  try{await replacement.setContent('<p>Material: SUS316</p>');updated=await replacement.pdf()}finally{await replacement.close()}
  const add=await request.post(origin+base+'/files',{headers:{...headers,'if-match':String(data.rowVersion),'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},multipart:{file:{name:'DEV137-recovery.pdf',mimeType:'application/pdf',buffer:updated}}})
  assert.equal(add.status(),200,'DEV137_RECOVERY_UPLOAD_'+add.status())
  const after=await request.get(origin+base)
  assert.ok((await after.json()).data.files.some(f=>f.file_name==='DEV137-recovery.pdf'||f.display_name==='DEV137-recovery.pdf'))
 }finally{
  assert.equal((await request.delete(origin+lease,{headers})).status(),200)
  assert.equal((await check()).editor,null)
 }
 console.log('DEV137_INTERRUPTED_PASS',w.workId)
 }finally{await page.close()}
}
