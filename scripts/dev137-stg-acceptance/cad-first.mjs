import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {pdmFileReadHref} from '../../src/lib/pdm-file-read-contract.ts'

export async function check(context,origin,pdfFirst=false){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const cad=await readFile(new URL('../../output/qa/dev-074-pdm-complete-lifecycle-ui/DEV074-RERUN11-20260815T202354+0800/input/D-0007-MA1.SLDDRW',import.meta.url))
 assert.equal(createHash('sha256').update(cad).digest('hex'),'4e39ce88825ae14948353b79455daa2bc35c8b97f1c5706810f1ad926c301d09')
 const api=context.request
 const created=await api.post(origin+'/api/numbering/records',{headers:{origin,'idempotency-key':randomUUID()},data:{coreName:'DEV137 STG CAD first '+randomUUID(),itemKind:'manufactured',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'}})
 assert.equal(created.status(),201)
 const {drawingWork:w}=await created.json()
 console.log(pdfFirst?'DEV137_PDF_FIRST':'DEV137_CAD_FIRST',w.workId)
 const base=origin+'/api/pdm/drawing-revision-works/'+w.workId
 const lease=origin+'/api/pdm/edit-sessions/drawing/'+w.workId
 const files=async()=>{const r=await api.get(base);assert.equal(r.status(),200);return (await r.json()).data.files}
 const href=f=>origin+pdmFileReadHref({fileAssetId:f.source_file_asset_id,context:'drawing_revision_work',contextId:w.workId,bindingId:f.id})
 const p=await context.newPage()
 p.setDefaultTimeout(25000)
 const pdf=await context.newPage()
 let bytes
 try{await pdf.setContent('<p>DEV137 PDF first page</p>');bytes=await pdf.pdf()}finally{await pdf.close()}
 let headers
 try{
  await p.goto(origin+'/numbering/drawings/'+w.drawingId+'/workspace?workId='+w.workId)
  const [lock]=await Promise.all([p.waitForResponse(r=>r.url()===lease&&r.request().method()==='POST'),p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()])
  const {data}=await lock.json()
  assert.equal(data.owned,true)
  headers={origin,'x-pdm-edit-token':lock.request().headers()['x-pdm-edit-token'],'x-pdm-edit-generation':String(data.generation)}
  const ready=()=>p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
  const input=p.locator('input[type=file][id^=drawing-workspace-upload]').first()
  const uploaded=()=>p.waitForResponse(r=>r.url()===base+'/files'&&r.request().method()==='POST')
  await ready()
  if(pdfFirst){
   const [saved]=await Promise.all([uploaded(),input.setInputFiles({name:'DEV137.pdf',mimeType:'application/pdf',buffer:bytes})])
   assert.ok(saved.ok())
   await ready()
   await p.locator('canvas[aria-label*="DEV137.pdf"]').first().waitFor({state:'visible'})
   const [initial]=await files()
   assert.ok((await (await api.get(href(initial))).body()).equals(bytes))
  }
  const [upload]=await Promise.all([uploaded(),input.setInputFiles({name:'DEV137.SLDDRW',mimeType:'application/octet-stream',buffer:cad})])
  assert.ok(upload.ok())
  await ready()
  const current=await files()
  assert.equal(current.length,pdfFirst?2:1)
  const drawing=current.find(f=>/\.slddrw$/i.test(f.file_name||f.display_name))
  assert.ok(drawing)
  if(pdfFirst){
   const path=href(drawing)+'&preview=1'
   for(let i=0;i<2;i++){
    const missing=await api.get(path)
    console.log('DEV137_PDF_FIRST_READ',missing.status())
    assert.equal(missing.status(),409)
    assert.equal((await missing.json()).error.code,'PREVIEW_NOT_CREATED')
   }
   const requested=await p.evaluate(async url=>{
    const r=await fetch(url,{headers:{'x-pdm-generate-preview':'1'},cache:'no-store'})
    return [r.status,(await r.json()).error?.jobStatus]
   },path)
   console.log('DEV137_MANUAL_REQUEST',requested[0])
   assert.deepEqual(requested,[202,'queued'])
   assert.equal((await api.get(path)).status(),202)
   await p.locator('canvas[aria-label*="DEV137.pdf"]').first().waitFor({state:'visible'})
   console.log('DEV137_PDF_FIRST_MANUAL_PASS',w.workId)
   return
  }
  const preview=await api.get(href(drawing)+'&preview=1')
  console.log('DEV137_CAD_PREVIEW',preview.status())
  assert.equal(preview.status(),202)
  assert.equal((await preview.json()).error.jobStatus,'queued')
  await p.route(base+'/files',r=>r.abort('connectionfailed'),{times:1})
  await input.setInputFiles({name:'DEV137.pdf',mimeType:'application/pdf',buffer:bytes})
  const retry=p.getByRole('button',{name:'重試',exact:true})
  await retry.waitFor()
  assert.deepEqual((await files()).map(f=>f.id),[drawing.id])
  const original=await api.get(href(drawing))
  assert.equal(original.status(),200)
  assert.ok((await original.body()).equals(cad))
  console.log('DEV137_FAILED_UPLOAD_RETAINED_CAD')
  const [saved]=await Promise.all([uploaded(),retry.click()])
  assert.ok(saved.ok())
  await ready()
  const result=await files()
  assert.ok(result.some(f=>f.id===drawing.id))
  const f=result.find(f=>f.file_name==='DEV137.pdf'||f.display_name==='DEV137.pdf')
  assert.ok(f)
  assert.ok((await (await api.get(href(f))).body()).equals(bytes))
  await p.locator('canvas[aria-label*="DEV137.pdf"]').first().waitFor({state:'visible'})
  console.log('DEV137_CAD_FIRST_PDF_PASS',w.workId)
 }finally{
  if(headers)assert.equal((await api.delete(lease,{headers})).status(),200)
  await p.close()
  assert.equal((await (await api.get(lease)).json()).data.editor,null)
 }
}
