import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function checkRecognition(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const request=context.request
 const created=await request.post(origin+'/api/numbering/records',{headers:{origin,'idempotency-key':randomUUID()},data:{coreName:'DEV137 STG recognition acceptance '+randomUUID(),itemKind:'manufactured',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'}})
 assert.equal(created.status(),201)
 const {drawingWork:w}=await created.json()
 const base='/api/pdm/drawing-revision-works/'+w.workId,lease='/api/pdm/edit-sessions/drawing/'+w.workId
 const page=await context.newPage();page.setDefaultTimeout(24000)
 let warned=false,starts=0
 page.on('dialog',async d=>{
  if(d.message().includes('尚未確認的辨識修改會捨棄'))warned=true
  if(d.type()==='confirm'&&d.message().includes('DEV137-STG.pdf'))await d.accept()
  else if(d.message().includes('放棄未儲存'))await d.accept();else await d.dismiss()
 })
 page.on('request',r=>{if(r.url().endsWith('/api/numbering/recognition-sessions')&&r.method()==='POST'&&!r.postDataJSON()?.confirmLayoutOnly)starts++})
 const results=[]
 try{
 await page.goto(origin+'/numbering/drawings/'+w.drawingId+'/workspace?workId='+w.workId)
 await page.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
 await page.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
 const peer=await request.post(origin+lease,{headers:{origin,'x-pdm-edit-token':randomUUID()+randomUUID()},data:{}})
 assert.equal(peer.status(),200);assert.equal((await peer.json()).data.owned,false)
 const stale=await request.patch(origin+lease,{headers:{origin,'x-pdm-edit-token':randomUUID()+randomUUID(),'x-pdm-edit-generation':'1'},data:{}})
 assert.equal(stale.status(),409);results.push('EXCLUSIVE_AND_STALE_REJECTED')
 const pdf=await context.newPage()
 let bytes
 try{await pdf.setContent('<p>Material: SUS304</p><p>Color: BLACK</p>');bytes=await pdf.pdf()}finally{await pdf.close()}
 const [upload]=await Promise.all([page.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),page.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({name:'DEV137-STG.pdf',mimeType:'application/pdf',buffer:bytes})])
 assert.ok(upload.ok());results.push('PDF_UPLOAD')
 const start=page.getByRole('button',{name:'開始辨識',exact:true}).first();await start.waitFor()
 const [session,adapter]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'),page.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),start.click()])
 assert.ok(session.ok());assert.ok(adapter.ok())
 const {session:initial}=await session.json()
 const read=await request.get(origin+'/api/numbering/recognition-sessions/'+initial.id);assert.equal(read.status(),200)
 const {session:done}=await read.json();assert.equal(done.batchRunning,false);assert.equal(done.pdfOcrSources[0].status,'succeeded');assert.ok(done.candidates.some(c=>String(c.proposedValue).includes('SUS304')));results.push('MANUAL_RECOGNITION')
 await page.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
 const row=page.locator('li').filter({has:page.getByText('DEV137-STG.pdf',{exact:true})}).filter({has:page.getByRole('button',{name:'移除',exact:true})}).first()
 const replace=async html=>{
  const [removed]=await Promise.all([page.waitForResponse(r=>r.url().includes(base+'/files/')&&r.request().method()==='DELETE'),row.getByRole('button',{name:'移除',exact:true}).click()])
  assert.ok(removed.ok())
  const pdf2=await context.newPage();let updated
  try{await pdf2.setContent(html);updated=await pdf2.pdf()}finally{await pdf2.close()}
  const [uploaded]=await Promise.all([page.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),page.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({name:'DEV137-STG.pdf',mimeType:'application/pdf',buffer:updated})])
  assert.ok(uploaded.ok())
 }
 await replace('<div style="padding:32px"><p>Material: SUS304</p><p>Color: BLACK</p></div>')
 const [layout]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'&&r.request().postDataJSON()?.confirmLayoutOnly===true),
  page.getByRole('button',{name:'我確認僅改排版，沿用原辨識結果'}).click()])
 assert.ok(layout.ok())
 const original=await request.get(origin+'/api/numbering/recognition-sessions/'+initial.id)
 const retained=(await original.json()).session
 assert.ok(!retained.sourceStale&&retained.candidates.some(c=>c.proposedValue==='SUS304'))
 assert.equal(starts,1)
 console.log('DEV137_LAYOUT_PASS',w.workId)
 await page.getByRole('button',{name:/新增空白欄位/}).click()
 await page.getByLabel('自訂欄位 1 內容').fill('UNSAVED')
 await page.getByText('請先儲存智慧辨識欄位修改',{exact:true}).waitFor()
 const report=await context.newPage()
 let buffer
 try{await report.setContent('<p>Inspection only. Material: AL6061</p>');buffer=await report.pdf()}finally{await report.close()}
 const file={name:'DEV137-INSPECTION.pdf',mimeType:'application/pdf',buffer}
 const snapshot=async()=>{const res=await request.get(origin+base);assert.ok(res.ok());return res.json()}
 const beforeReport=await snapshot()
 const [added]=await Promise.all([
  page.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),
  page.getByLabel('一般 PDF 附件',{exact:true}).setInputFiles(file)
 ])
 assert.ok(added.ok())
 await page.getByText(file.name,{exact:true}).first().waitFor()
 assert.equal(await page.getByLabel('自訂欄位 1 內容').inputValue(),'UNSAVED')
 assert.equal(warned,false)
 const {data}=await snapshot()
 const binding=data.files.find(f=>f.role==='other'&&f.display_name===file.name)
 assert.ok(binding)
 assert.deepEqual(data.files.filter(f=>f.role==='pdf'),beforeReport.data.files.filter(f=>f.role==='pdf'))
 const same=(await (await request.get(origin+'/api/numbering/recognition-sessions/'+initial.id)).json()).session
 assert.ok(!same.sourceStale&&same.sourceSetFingerprint===retained.sourceSetFingerprint)
 assert.deepEqual(same.candidates,retained.candidates)
 assert.equal(starts,1)
 console.log('DEV137_REPORT_IGNORED',w.workId)
 await replace('<p>Material: SUS316</p><p>Color: WHITE</p>')
 assert.ok(warned)
 assert.equal(starts,1)
 const staleSession=await request.get(origin+'/api/numbering/recognition-sessions/'+initial.id)
 assert.equal((await staleSession.json()).session.sourceStale,true)
 console.log('DEV137_SOURCE_STALE',w.workId)
 const restart=page.getByRole('button',{name:'開始辨識',exact:true}).first();await restart.waitFor()
 const [next,adapted]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'),page.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),restart.click()])
 assert.ok(next.ok());assert.ok(adapted.ok())
 const {session:n}=await next.json()
 const fresh=await request.get(origin+'/api/numbering/recognition-sessions/'+n.id);assert.equal(fresh.status(),200)
 const {session:updatedSession}=await fresh.json()
 assert.notEqual(updatedSession.sourceSetFingerprint,done.sourceSetFingerprint)
 assert.ok(updatedSession.candidates.some(c=>String(c.proposedValue).includes('SUS316')))
 const {data:latest,meta}=await snapshot()
 const headers=added.request().headers()
 const update=await request.post(origin+base+'/files',{headers:{origin,'x-pdm-edit-token':headers['x-pdm-edit-token'],
  'x-pdm-edit-generation':headers['x-pdm-edit-generation'],'if-match':String(latest.rowVersion),
  'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},
  multipart:{file,purpose:'attachment',description:'DEV137 檢驗報告 第二次說明'}})
 assert.equal(update.status(),200)
 const after=(await snapshot()).data
 assert.equal(after.files.length,latest.files.length)
 assert.equal(after.files.find(f=>f.id===binding.id)?.description,'DEV137 檢驗報告 第二次說明')
 const afterDescription=(await (await request.get(origin+'/api/numbering/recognition-sessions/'+n.id)).json()).session
 assert.ok(!afterDescription.sourceStale&&afterDescription.sourceSetFingerprint===updatedSession.sourceSetFingerprint)
 assert.deepEqual(afterDescription.candidates,updatedSession.candidates)
 console.log('DEV137_REPORT_DESCRIPTION_PASS',w.workId)
 results.push('ENGINEERING_SOURCE_CHANGE_NEW_FINGERPRINT')
 }finally{
 const cancel=page.getByRole('button',{name:'取消編輯',exact:true})
 if(await cancel.isVisible()){const [r]=await Promise.all([page.waitForResponse(r=>r.url().endsWith(lease)&&r.request().method()==='DELETE'),cancel.click()]);assert.equal(r.status(),200)}
 await page.close()
 }
 return {workId:w.workId,results,leaseReleased:true}
}
