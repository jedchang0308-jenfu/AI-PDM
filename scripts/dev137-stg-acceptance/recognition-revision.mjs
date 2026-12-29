import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

// Creates a dedicated STG fixture; never point this helper at business records.
export async function checkRecognitionRevision(context,origin){
 const allowed='https://ai-pdm-stg-1055054506544.asia-east1.run.app'
 assert.equal(origin,allowed,'DEV137_STG_ONLY')
 const request=context.request
 const created=await request.post(origin+'/api/numbering/records',{
  headers:{origin,'idempotency-key':randomUUID()},
  data:{coreName:'DEV137 STG recognition '+randomUUID(),itemKind:'manufactured',
   drawingOnly:false,structureType:'single_part',drawingRequested:true,drawingPurposeCode:'M'}
 })
 assert.equal(created.status(),201)
 const {drawingWork:w}=await created.json()
 console.log('DEV137_RECOGNITION_FIXTURE',w.workId,w.drawingNumber)
 const base='/api/pdm/drawing-revision-works/'+w.workId
 const lease=origin+'/api/pdm/edit-sessions/drawing/'+w.workId
 const url=origin+'/numbering/drawings/'+w.drawingId+'/workspace?workId='+w.workId
 const p=await context.newPage(),q=await context.newPage()
 try{
  await p.goto(url)
  await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
  await p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
  const pdf=await context.newPage()
  let buffer
  try{await pdf.setContent('<p>Material: SUS304</p><p>Color: BLACK</p>');buffer=await pdf.pdf()}
  finally{await pdf.close()}
  const [upload]=await Promise.all([
   p.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),
   p.locator('input[type=file][id^=drawing-workspace-upload]').first()
    .setInputFiles({name:'DEV137-STG.pdf',mimeType:'application/pdf',buffer})
  ])
  assert.ok(upload.ok())
  const start=p.getByRole('button',{name:'開始辨識',exact:true}).first()
  const [session,adapter]=await Promise.all([
   p.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'),
   p.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),
   start.click()
  ])
  assert.ok(session.ok()&&adapter.ok())
  const {session:initial}=await session.json()
  const done=await request.get(origin+'/api/numbering/recognition-sessions/'+initial.id)
  assert.equal(done.status(),200)
  const {session:recognized}=await done.json()
  assert.equal(recognized.batchRunning,false)
  assert.equal(recognized.pdfOcrSources[0].status,'succeeded')
  const material=p.getByRole('textbox',{name:'材質帶入值'})
  await p.waitForFunction(()=>document.querySelector('input[aria-label="材質帶入值"]')?.readOnly===false)
  assert.equal(await material.inputValue(),'SUS304')
  await material.fill('SUS316')
  const [saved]=await Promise.all([
   p.waitForResponse(r=>r.request().method()==='POST'&&/\/(handoff|commit)$/.test(r.url())&&r.request().postDataJSON()?.previewOnly!==true),
   p.getByRole('button',{name:/^(儲存並帶入料號工作|確認寫入 PDM|更新寫入 PDM)$/}).first().click()
  ])
  assert.ok(saved.ok())
  const read=async()=>{
   const response=await request.get(origin+'/api/numbering/recognition-sessions/'+initial.id)
   assert.equal(response.status(),200)
   return (await response.json()).session
  }
  const stored=await read()
  assert.equal(stored.commonFields.find(x=>x.fieldKey==='material').value,'SUS316')
  await p.goto(url);await q.goto(url)
  await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
  await p.waitForFunction(()=>document.querySelector('input[aria-label="材質帶入值"]')?.readOnly===false)
  await q.waitForFunction(()=>Boolean(document.querySelector('input[aria-label="材質帶入值"]')))
  assert.notEqual(await q.getByRole('textbox',{name:'材質帶入值'}).getAttribute('readonly'),null)
  await material.fill('SUS999')
  await p.getByRole('button',{name:'取消修訂',exact:true}).click()
  await p.waitForFunction(()=>document.querySelector('input[aria-label="材質帶入值"]')?.value==='SUS316')
  assert.equal((await read()).id,stored.id)
 }finally{
  const cancel=p.getByRole('button',{name:'取消編輯',exact:true})
  if(await cancel.isVisible().catch(()=>false))await cancel.click().catch(()=>{})
  await p.close();await q.close()
  const state=await request.get(lease)
  assert.equal(state.status(),200)
  assert.equal((await state.json()).data.editor,null)
 }
 return {workId:w.workId,recognition:true,correction:true,cancel:true,secondTabReadonly:true,leaseReleased:true}
}
