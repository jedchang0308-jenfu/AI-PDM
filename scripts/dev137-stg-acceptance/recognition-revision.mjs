import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

// Creates a dedicated STG fixture; never point this helper at business records.
export async function checkRecognitionRevision(context,origin,{drawingOnly=false,checkExit=false,rawNotes=false}={}){
 const allowed='https://ai-pdm-stg-1055054506544.asia-east1.run.app'
 assert.equal(origin,allowed,'DEV137_STG_ONLY')
 const request=context.request
 const created=await request.post(origin+'/api/numbering/records',{
  headers:{origin,'idempotency-key':randomUUID()},
  data:{coreName:'DEV137 STG recognition '+randomUUID(),itemKind:'manufactured',
   drawingOnly,structureType:'single_part',drawingRequested:true,drawingPurposeCode:'M'}
 })
 assert.equal(created.status(),201)
 const {drawingWork:w}=await created.json()
 console.log('DEV137_RECOGNITION_FIXTURE',w.workId,w.drawingNumber)
 const base='/api/pdm/drawing-revision-works/'+w.workId
 const lease=origin+'/api/pdm/edit-sessions/drawing/'+w.workId
 const url=origin+'/numbering/drawings/'+w.drawingId+'/workspace?workId='+w.workId
 const p=await context.newPage()
 const q=await context.newPage()
 let stage='EDIT'
 let prompts=0
 if(checkExit)p.on('dialog',async d=>{
    console.log('DEV137_EXIT_DIALOG',stage,d.type(),d.type()==='confirm'&&d.message().includes('放棄未儲存的修改'))
    if(d.type()==='confirm'&&d.message().includes('放棄未儲存的修改')){
     prompts++
     await d.accept()
    }else{prompts+=10;await d.dismiss()}
   })
 try{
  await p.goto(url)
  await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
  await p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
  stage='UPLOAD'
  const pdf=await context.newPage()
  let buffer
  try{await pdf.setContent('<p>Material: SUS304</p><p>Color: BLACK</p>'+(rawNotes?'<p>Deburr both ends</p><p>Weld inside only</p><p>Inspection before machining</p>':''));buffer=await pdf.pdf()}
  finally{await pdf.close()}
  const [upload]=await Promise.all([
   p.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),
   p.locator('input[type=file][id^=drawing-workspace-upload]').first()
    .setInputFiles({name:'DEV137-STG.pdf',mimeType:'application/pdf',buffer})
  ])
  assert.ok(upload.ok())
  stage='RECOGNIZE'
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
  stage='SAVE'
  const material=p.getByRole('textbox',{name:'材質帶入值'})
  if(!drawingOnly)await p.waitForFunction(()=>document.querySelector('input[aria-label="材質帶入值"]')?.readOnly===false)
  assert.equal(await material.inputValue(),'SUS304')
  await q.goto(url)
  await q.waitForFunction(()=>Boolean(document.querySelector('input[aria-label="材質帶入值"]')))
  assert.notEqual(await q.getByRole('textbox',{name:'材質帶入值'}).getAttribute('readonly'),null)
  await q.close()
  if(!drawingOnly)await material.fill('SUS316')
  stage='CUSTOM'
  const values=['待定','TBD','無','不適用']
  const add=p.getByRole('button',{name:/新增空白欄位/})
  for(const [i,value] of values.entries()){
   await add.click()
   await p.getByLabel('自訂欄位 '+(i+1)+' 名稱').fill('DEV137-'+i)
   await p.getByLabel('自訂欄位 '+(i+1)+' 內容').fill(value)
  }
  await add.click()
  await p.getByLabel('自訂欄位 5 名稱').fill('DEV137-discard')
  await p.getByRole('button',{name:'移除欄位'}).last().click()
  if(rawNotes){
   stage='UNCLASSIFIED'
   const section=p.getByRole('region',{name:'自訂欄位'})
   await section.getByText('未歸類原文（選用）',{exact:true}).click()
   const original=section.locator('pre')
   console.log('DEV137_UNCLASSIFIED_COUNT',await original.count())
   assert.ok(await original.count()>=2)
   const raw=await original.first().innerText()
   assert.match(raw,/deburr|weld|inspection|machining/i)
   await context.grantPermissions(['clipboard-read','clipboard-write'],{origin})
   await p.bringToFront()
   await section.getByRole('button',{name:'複製',exact:true}).first().click()
   await p.waitForFunction(async expected=>(await navigator.clipboard.readText())===expected,raw,{timeout:5000})
   await context.clearPermissions()
   await section.getByRole('button',{name:'帶入自訂欄位',exact:true}).first().click()
   assert.equal(await p.getByLabel('自訂欄位 5 內容').inputValue(),raw)
   await p.getByLabel('自訂欄位 5 名稱').fill('DEV137-4')
   values.push(raw)
  }
  stage='SAVE'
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
  stage='READBACK'
  const stored=await read()
  if(!drawingOnly)assert.equal(stored.commonFields.find(x=>x.fieldKey==='material').value,'SUS316')
  const notes=stored.candidates.filter(c=>c.fieldKey?.startsWith('manual-note-')&&c.reviewState!=='ignored')
  assert.equal(notes.length,values.length)
  for(const [i,value] of values.entries()){
   assert.equal(notes.find(c=>c.fieldLabel==='DEV137-'+i)?.proposedValue,value)
  }
  console.log('DEV137_CUSTOM_FIELDS_PASS',w.workId)
  if(rawNotes){
   await p.reload()
   await p.getByLabel('自訂欄位 5 內容').waitFor()
   assert.equal(await p.getByLabel('自訂欄位 5 內容').inputValue(),values[4])
   assert.ok(stored.candidates.filter(c=>c.category==='unclassified'&&!c.fieldKey?.startsWith('manual-note-')).length>=2)
   console.log('DEV137_RAW_NOTE_PASS',w.workId)
  }
  if(checkExit){
   stage='CANCEL'
   const cancel=p.getByRole('button',{name:'取消編輯',exact:true})
   const begin=async()=>{
    await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
    await add.waitFor()
    assert.equal(await add.isEnabled(),true,'ADD_DISABLED')
   }
   const leave=async()=>{
    const [r]=await Promise.all([p.waitForResponse(r=>r.url()===lease&&r.request().method()==='DELETE'),cancel.click()])
    assert.equal(r.status(),200)
    await cancel.waitFor({state:'hidden'})
    assert.equal((await (await request.get(lease)).json()).data.editor,null)
   }
   if(!drawingOnly){
    await p.waitForURL(u=>u.origin===origin&&u.pathname.startsWith('/parts'),{waitUntil:'domcontentloaded'})
    assert.equal(prompts,0,'UNEXPECTED_NAVIGATION_PROMPT')
    await p.goto(url)
    await material.waitFor()
   }
   stage='AFTER_SAVE'
   if(await cancel.isVisible())await leave()
   assert.equal(prompts,0,'UNEXPECTED_SAVED_PROMPT')
   await p.reload()
   await begin()
   await leave()
   assert.equal(prompts,0,'UNEXPECTED_CLEAN_PROMPT')
   await begin()
   stage='UNSAVED'
   await add.click()
   await p.locator('textarea[aria-label^="自訂欄位"]').last().fill('DEV137-UNSAVED')
   await leave()
   assert.equal(prompts,1,'DIRTY_PROMPT_COUNT')
   await p.reload()
   await material.waitFor()
   assert.equal(await material.inputValue(),drawingOnly?'SUS304':'SUS316','REOPEN_VALUE')
   assert.ok(!(await p.locator('textarea').evaluateAll(items=>items.map(e=>e.value))).includes('DEV137-UNSAVED'))
   const reopened=await read()
   assert.ok(!JSON.stringify(reopened).includes('DEV137-UNSAVED'))
   if(!drawingOnly)assert.equal(reopened.commonFields.find(x=>x.fieldKey==='material').value,'SUS316')
   console.log('DEV137_CANCEL_PASS',w.workId,drawingOnly,prompts)
  }
 }catch(error){
  console.log('DEV137_RECOGNITION_FAILURE',stage,error.name,String(error.stack).match(/recognition-revision.mjs:[0-9]+/)?.[0],String(error.message).split('\n')[0].replace(/https?:\/\/\S+/g,'[url]').slice(0,160))
  throw Error('DEV137_RECOGNITION_'+stage,{cause:error})
 }finally{
  const cancel=p.getByRole('button',{name:'取消編輯',exact:true})
  if(await cancel.isVisible().catch(()=>false))await cancel.click().catch(()=>{})
  await p.close();if(!q.isClosed())await q.close()
  const state=await request.get(lease)
  assert.equal(state.status(),200)
  assert.equal((await state.json()).data.editor,null)
 }
 return {workId:w.workId,recognition:true,correction:true,secondTabReadonly:true,leaseReleased:true}
}
