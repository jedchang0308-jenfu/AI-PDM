import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'

export async function checkBatchFailure(context,origin,mixed){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const locked=await readFile(new URL('./fixtures/DEV137-LOCKED.pdf',import.meta.url))
 const api=context.request
 const created=await api.post(origin+'/api/numbering/records',{headers:{origin,'idempotency-key':randomUUID()},
  data:{coreName:'DEV137 STG OCR failure '+randomUUID(),itemKind:'manufactured',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'}})
 assert.equal(created.status(),201)
 const {drawingWork:w}=await created.json()
 const lease=origin+'/api/pdm/edit-sessions/drawing/'+w.workId
 const p=await context.newPage()
 p.setDefaultTimeout(30000)
 let proof
 try{
  const base=origin+'/api/pdm/drawing-revision-works/'+w.workId
  const headers={origin,'x-pdm-edit-token':randomUUID()}
  const {data:lock}=await (await api.post(lease,{headers,data:{}})).json()
  assert.equal(lock.owned,true)
  proof={...headers,'x-pdm-edit-generation':String(lock.generation)}
  const upload=async(name,buffer)=>{
   const {data,meta}=await (await api.get(base)).json()
   const r=await api.post(base+'/files',{headers:{...proof,'if-match':String(data.rowVersion),
    'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},
    multipart:{file:{name,mimeType:name.endsWith('.pdf')?'application/pdf':'application/octet-stream',buffer}}})
   assert.ok(r.ok(),'DEV137_FILE_'+r.status())
  }
  if(mixed){
   await upload('DEV137-LOCKED.pdf',locked)
   await upload('DEV137-BLOCK2.SLDPRT',await readFile(new URL('./fixtures/DEV137-BLOCK2.SLDPRT',import.meta.url)))
  }else await upload('DEV137-TRUNCATED.SLDPRT',Buffer.from('DEV137 deliberately truncated CAD test fixture'))
  assert.equal((await api.delete(lease,{headers:proof})).status(),200)
  proof=null
  await p.goto(origin+'/numbering/drawings/'+w.drawingId+'/workspace?workId='+w.workId)
  const [held]=await Promise.all([p.waitForResponse(r=>r.url()===lease&&r.request().method()==='POST'),
   p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()])
  const {data:owned}=await held.json()
  assert.equal(owned.owned,true)
  proof={origin,'x-pdm-edit-token':held.request().headers()['x-pdm-edit-token'],'x-pdm-edit-generation':String(owned.generation)}
  const [start,adapter]=await Promise.all([
   p.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'),
   mixed?p.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'):null,
   p.getByRole('button',{name:'開始辨識',exact:true}).first().click()
  ])
  assert.ok(start.ok()&&(!mixed||adapter.ok()))
  const {session}=await start.json()
  if(!mixed)await (await import('./personal-worker.mjs')).processFixture(context,origin,session.id)
  const r=await api.get(origin+'/api/numbering/recognition-sessions/'+session.id)
  assert.equal(r.status(),200)
  const {session:end}=await r.json()
  console.log('DEV137_FAILURE_RESULT',mixed,w.workId,end.status,end.batchRunning,end.pdfOcrSources.map(x=>x.status),end.candidates.length)
  assert.equal(end.pdfOcrSources.length,mixed?1:0)
  if(mixed)assert.equal(end.pdfOcrSources[0].status,'failed')
  assert.equal(end.batchRunning,false)
  assert.equal(end.status,mixed?'extraction_partial':'extraction_failed')
  if(mixed)assert.ok(end.candidates.length)
  else assert.equal(end.candidates.length,0)
 }finally{
  await p.close()
  const state=await api.get(lease)
  assert.equal(state.status(),200)
  if((await state.json()).data.editor&&proof)assert.equal((await api.delete(lease,{headers:proof})).status(),200)
  assert.equal((await (await api.get(lease)).json()).data.editor,null)
 }
}
