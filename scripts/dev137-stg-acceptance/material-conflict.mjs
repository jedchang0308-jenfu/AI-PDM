import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'

export async function checkMaterialConflict(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request
 const created=await api.post(origin+'/api/numbering/records',{headers:{origin,'idempotency-key':randomUUID()},
  data:{coreName:'DEV137 STG CAD selection '+randomUUID(),itemKind:'manufactured',structureType:"single_part",drawingOnly:false,drawingRequested:true,drawingPurposeCode:'M'}})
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
  const number=(await (await api.get(base)).json()).data.identity.code.replace('-M01','-P01')
  const pdf=await context.newPage()
  try{await pdf.setContent('<p>'+number+' Material: SUS316</p>');await upload('DEV137-CONFLICT.pdf',await pdf.pdf())}finally{await pdf.close()}
  const data=await readFile('output/qa/dev-074-pdm-complete-lifecycle-ui/DEV074-RERUN11-20260815T202354+0800/input/D-0007-MA1.SLDPRT')
  assert.equal((await import('node:crypto')).createHash('sha256').update(data).digest('hex'),'695ecccd9f4a6425faef1196b319579a8a5011de26d655baa0509a4f61bfc3e2')
  await upload('DEV137-CAD.SLDPRT',data)
  assert.equal((await api.delete(lease,{headers:proof})).status(),200)
  proof=null
  await p.goto(origin+'/numbering/drawings/'+w.drawingId+'/workspace?workId='+w.workId)
  const [held]=await Promise.all([p.waitForResponse(r=>r.url()===lease&&r.request().method()==='POST'),
   p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()])
  const {data:owned}=await held.json()
  assert.equal(owned.owned,true)
  proof={origin,'x-pdm-edit-token':held.request().headers()['x-pdm-edit-token'],'x-pdm-edit-generation':String(owned.generation)}
  let session
  await (await import('./personal-worker.mjs')).processFixture(context,origin,async()=>{
   const [response,adapter]=await Promise.all([
    p.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'),
    p.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),
    p.getByRole('button',{name:'開始辨識',exact:true}).first().click()
   ])
   assert.ok(response.ok()&&adapter.ok())
   session=(await response.json()).session
   console.log('DEV137_NATIVE_BEGIN',w.workId,session.id)
   return session.id
  })
  const read=async()=>(await (await api.get(origin+'/api/numbering/recognition-sessions/'+session.id)).json()).session
  const end=await read()
  const sessionUrl=origin+'/api/numbering/recognition-sessions/'+session.id
  assert.ok(end.candidates.some(c=>c.fieldKey==='material'&&c.proposedValue==='不鏽鋼SUS304'))
  assert.ok(end.candidates.some(c=>c.fieldKey==='material'&&c.proposedValue==='SUS316'))
  const owners=p.locator('select[aria-label$="適用料號"]')
  await owners.first().waitFor()
  let preview
  for(let k=0;k<end.ownerConflicts.length;k++){
   const box=owners.first()
   const [resp]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/handoff')&&r.request().postDataJSON().previewOnly),box.selectOption({label:number})])
   assert.ok(resp.ok())
   preview=(await resp.json()).preview
   await p.waitForFunction(n=>document.querySelectorAll('select[aria-label$="適用料號"]').length===n,preview.ownerConflicts.length)
  }
  console.log('DEV137_CAD_OPTIONS',JSON.stringify(preview.sourceConflicts.map(c=>[c.fieldKey,c.options.map(o=>o.value)])))
  assert.deepEqual(preview.sourceConflicts.map(c=>[c.fieldKey,c.options.map(o=>o.value)]),[['material',['SUS316','不鏽鋼SUS304']]])
  const choose=p.getByLabel(number+' 材質辨識選值',{exact:true})
  const save=p.getByRole('button',{name:'儲存並帶入料號工作',exact:true})
  assert.equal(await choose.inputValue(),'')
  assert.ok(await save.isDisabled())
  await choose.selectOption('SUS316')
  await p.route(u=>u.pathname.startsWith('/parts'),route=>route.request().isNavigationRequest()?route.abort():route.continue())
  const [r]=await Promise.all([p.waitForResponse(r=>r.url()===sessionUrl+'/handoff'&&!r.request().postDataJSON().previewOnly),save.click()])
  const response=await r.json()
  console.log('DEV137_CAD_DECISION',r.status(),response.error?.code)
  assert.ok(r.ok())
  const targets=response.handoff.targets
  assert.equal(targets.length,1)
  assert.equal(targets[0].partNumber,number)
  const part=(await (await api.get(origin+'/api/pdm/part-change-works/'+targets[0].workId)).json()).data
  assert.equal(part.payload.materialLabel,'SUS316')
  const final=(await (await api.get(sessionUrl)).json()).session
  assert.ok(final.candidates.some(c=>c.observations.some(o=>o.rawText.includes('不鏽鋼SUS304'))))
  console.log('DEV137_CAD_SAVED',number,part.payload.materialLabel,final.status)
 }finally{
  await p.close()
  const state=await api.get(lease)
  assert.equal(state.status(),200)
  if((await state.json()).data.editor&&proof)assert.equal((await api.delete(lease,{headers:proof})).status(),200)
  assert.equal((await (await api.get(lease)).json()).data.editor,null)
 }
}
