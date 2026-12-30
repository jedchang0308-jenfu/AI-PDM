import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

function trackLease(page,context,origin,workId){
 const url=origin+'/api/pdm/edit-sessions/drawing/'+workId
 let proof=null,observed=Promise.resolve()
 page.on('response',r=>{
  if(r.url()===url&&r.request().method()==='POST'&&r.ok()){
   observed=(async()=>{
    const token=r.request().headers()['x-pdm-edit-token']
    const {data}=await r.json()
    if(token&&data.owned)proof={token,generation:data.generation}
   })()
  }
 })
 return async()=>{
  if(!page.isClosed())await page.close()
  await observed
  let state=await context.request.get(url)
  assert.equal(state.status(),200,'DEV137_DRAWING_LEASE_READ')
  if((await state.json()).data.editor&&proof){
   const released=await context.request.delete(url,{headers:{origin,'x-pdm-edit-token':proof.token,'x-pdm-edit-generation':String(proof.generation)}})
   assert.equal(released.status(),200,'DEV137_DRAWING_LEASE_DELETE')
   state=await context.request.get(url)
  }
  assert.equal((await state.json()).data.editor,null,'DEV137_DRAWING_LEASE_RELEASE')
 }
}

// The handoff normally opens the destination part editor. These checks stay
// on the drawing and explicitly acquire part leases later, so prevent that
// navigation from opening an untracked editor.
async function stayOnDrawing(page){
 await page.route(url=>url.pathname==='/parts'||url.pathname.startsWith('/parts/'),route=>
  route.request().isNavigationRequest()?route.abort():route.continue())
}

export async function checkLinkedParts(context,origin,count=3){
 assert.ok(count===3||count===5)
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const request=context.request
 const headers=()=>({origin,'idempotency-key':randomUUID()})
 const created=await request.post(origin+'/api/numbering/records',{headers:headers(),data:{
  coreName:'DEV137 STG linked parts '+randomUUID(),itemKind:'manufactured',
  structureType:'single_part',drawingOnly:false,drawingRequested:true,drawingPurposeCode:'M'
 }})
 assert.equal(created.status(),201)
 const {drawingWork:w}=await created.json()
 const url=origin+'/api/pdm/drawing-revision-works/'+w.workId
 const initial=await request.get(url)
 assert.equal(initial.status(),200,'DEV137_LINK_INITIAL_READ')
 const first=(await initial.json()).data
 const drawing=first.identity.code
 const root=drawing.split('-')[0]
 console.log('DEV137_LINKED_FIXTURE',w.workId)
 const added=[]
 for(let i=0;i<count-1;i++){
  const r=await request.post(origin+'/api/numbering/roots/'+root+'/parts',{headers:headers(),data:{
   itemKind:'manufactured',structureType:'single_part',linkDrawingNumber:drawing,
   linkRelationType:'primary_manufacturing',sourceEntrypoint:'root_drawer'
  }})
  assert.equal(r.status(),201,'DEV137_APPEND_PART')
  const result=await r.json()
  added.push(result.partNumber?.partNumber)
 }
 const after=await request.get(url);assert.equal(after.status(),200,'DEV137_LINK_FINAL_READ')
 const data=(await after.json()).data
 const parts=data.relatedParts
 assert.equal(parts.length,count,'DEV137_LINKED_PART_COUNT')
 assert.equal(new Set(parts.map(p=>p.id??p.partId??p.partNumber)).size,count)
 assert.ok(added.every(n=>n&&JSON.stringify(parts).includes(n)))
 const matrix=data.relationMatrix
 for(const part of parts){
  assert.ok(matrix.cells.some(c=>c.partNumberId===part.id&&c.drawingNumber===drawing&&c.relationType==='manufacturing_basis'))
 }
 return {workId:w.workId,drawingId:w.drawingId,drawing,linkedCount:parts.length}
}

export async function checkLinkedRecognition(context,origin,fixture){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const {workId,drawingId}=fixture
 const p=await context.newPage(),lease=origin+'/api/pdm/edit-sessions/drawing/'+workId
 const finish=trackLease(p,context,origin,workId)
 const base='/api/pdm/drawing-revision-works/'+workId
 try{
  await p.goto(origin+'/numbering/drawings/'+drawingId+'/workspace?workId='+workId)
  await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
  await p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
  const pdf=await context.newPage()
  let bytes
  try{await pdf.setContent('<p>Material: SUS304</p>');bytes=await pdf.pdf()}finally{await pdf.close()}
  const [upload]=await Promise.all([
   p.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),
   p.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({name:'DEV137-MULTI.pdf',mimeType:'application/pdf',buffer:bytes})
  ])
  assert.ok(upload.ok())
  const [session,adapter]=await Promise.all([
   p.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'),
   p.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),
   p.getByRole('button',{name:'開始辨識',exact:true}).first().click()
  ])
  assert.ok(session.ok()&&adapter.ok())
  const {session:initial}=await session.json()
  const material=p.getByRole('textbox',{name:'材質帶入值'})
  await p.waitForFunction(()=>document.querySelector('input[aria-label="材質帶入值"]')?.readOnly===false)
  await material.fill('SUS316')
  await stayOnDrawing(p)
  const [save]=await Promise.all([
   p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/handoff')&&r.request().postDataJSON()?.previewOnly!==true),
   p.getByRole('button',{name:'儲存並帶入料號工作',exact:true}).click()
  ])
  assert.ok(save.ok())
  const handoff=(await save.json()).handoff
  assert.equal(handoff.targets.length,3,'DEV137_HANDOFF_TARGET_COUNT')
  const read=await context.request.get(origin+'/api/numbering/recognition-sessions/'+initial.id)
  assert.equal(read.status(),200)
  const {session:s}=await read.json()
  assert.equal(s.applicationScope.eligiblePartCount,3,'DEV137_ELIGIBLE_COUNT')
  assert.equal(s.commonFields.find(x=>x.fieldKey==='material').value,'SUS316')
  const values=s.workValues.filter(x=>x.fieldKey==='material')
  assert.equal(new Set(values.map(x=>x.partId)).size,3)
  assert.ok(values.every(x=>x.formalValue===null&&x.workValue==='SUS316'))
  const target=handoff.targets.find(x=>x.partNumber.endsWith('P03'))
  assert.ok(target?.workId)
  await savePartOverride(context,origin,target.workId)
  const fourth=await context.request.post(origin+'/api/numbering/roots/'+fixture.drawing.split('-')[0]+'/parts',{
   headers:{origin,'idempotency-key':randomUUID()},data:{itemKind:'manufactured',structureType:'single_part',
    linkDrawingNumber:fixture.drawing,linkRelationType:'primary_manufacturing',sourceEntrypoint:'root_drawer'}
  })
  assert.equal(fourth.status(),201,'DEV137_FOURTH_PART')
  const first=handoff.targets.find(x=>x.partNumber.endsWith('P01'))
  assert.ok(first?.workId)
  return {eligible:3,materialReviewed:true,workValues:values.length,individualPartSaved:true,fourthCreated:true,partWorkId:target.workId,firstWorkId:first.workId}
 }finally{
  const cancel=p.getByRole('button',{name:'取消編輯',exact:true})
  if(await cancel.isVisible().catch(()=>false))await cancel.click().catch(()=>{})
  await finish()
 }
}

export async function savePartOverride(context,origin,workId,colorLabel='WHITE',existingLease=null){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
  const partUrl=origin+'/api/pdm/part-change-works/'+workId
  const token=existingLease?.token??randomUUID()+randomUUID(),partLease=origin+'/api/pdm/edit-sessions/part/'+workId
  let lock=existingLease?.lock
  if(!lock){
   const acquired=await context.request.post(partLease,{headers:{origin,'x-pdm-edit-token':token},data:{}})
   assert.equal(acquired.status(),200)
   lock=(await acquired.json()).data
  }
  assert.equal(lock.owned,true)
  try{
   const before=await context.request.get(partUrl);assert.equal(before.status(),200)
   const {data:part,meta}=await before.json()
   const fields=['partName','itemKind','customSpecification','isUniversal','materialCode','materialLabel','colorCode','colorLabel','surfaceTreatment','variantNote']
   const attributes=Object.fromEntries(fields.map(k=>[k,part.payload[k]]))
   assert.equal(typeof attributes.partName,'string')
   if(!attributes.partName.trim())attributes.partName='DEV137 STG P03'
   assert.ok(['manufactured','purchased'].includes(attributes.itemKind))
   assert.equal(typeof attributes.isUniversal,'boolean')
   const headers={origin,'content-type':'application/json','if-match':String(part.rowVersion),'x-pdm-workbench-contract':meta.contractToken,
    'x-pdm-edit-token':token,'x-pdm-edit-generation':String(lock.generation),'idempotency-key':randomUUID()}
   const changed=await context.request.patch(partUrl,{headers,data:JSON.stringify({...attributes,colorLabel})})
   if(!changed.ok()){
    const failure=await changed.json().catch(()=>({}))
    console.log('DEV137_PART_SAVE_FAILURE',JSON.stringify({status:changed.status(),code:failure.code,error:failure.error,keys:Object.keys(part.payload??{}),itemKind:part.payload?.itemKind,isUniversal:part.payload?.isUniversal}))
   }
   assert.equal(changed.status(),200,'DEV137_PART_EXCEPTION_SAVE')
   const readPart=await context.request.get(partUrl);assert.equal(readPart.status(),200)
   assert.equal((await readPart.json()).data.payload.colorLabel,colorLabel)
  }finally{
   if(!existingLease){
    const released=await context.request.delete(partLease,{headers:{origin,'x-pdm-edit-token':token,'x-pdm-edit-generation':String(lock.generation)}})
    assert.equal(released.status(),200)
   }
  }
}

export async function checkRehandoff(context,origin,fixture,previous){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const p=await context.newPage(),lease=origin+'/api/pdm/edit-sessions/drawing/'+fixture.workId
 const finish=trackLease(p,context,origin,fixture.workId)
 try{
  await p.goto(origin+'/numbering/drawings/'+fixture.drawingId+'/workspace?workId='+fixture.workId)
  await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
  const start=p.getByRole('button',{name:/^(重新辨識|開始辨識)$/}).first()
  await start.waitFor()
  const [session,adapter]=await Promise.all([
   p.waitForResponse(r=>r.url().endsWith('/api/numbering/recognition-sessions')&&r.request().method()==='POST'),
   p.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),
   start.click()
  ])
  assert.ok(session.ok()&&adapter.ok())
  const {session:initial}=await session.json()
  await p.waitForFunction(()=>document.querySelector('input[aria-label="材質帶入值"]')?.readOnly===false)
  await p.getByRole('textbox',{name:'材質帶入值'}).fill('SUS316')
  await stayOnDrawing(p)
  const [save]=await Promise.all([
   p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/handoff')&&r.request().postDataJSON()?.previewOnly!==true),
   p.getByRole('button',{name:'儲存並帶入料號工作',exact:true}).click()
  ])
  assert.ok(save.ok())
  const r=await context.request.get(origin+'/api/numbering/recognition-sessions/'+initial.id)
  assert.equal(r.status(),200)
  const {session:s}=await r.json()
  assert.equal(s.applicationScope.eligiblePartCount,4,'DEV137_REHANDOFF_SCOPE')
  const values=s.workValues.filter(x=>x.fieldKey==='material')
  assert.equal(new Set(values.map(x=>x.partId)).size,4)
  assert.ok(values.every(x=>x.workValue==='SUS316'&&x.formalValue===null))
  const part=await context.request.get(origin+'/api/pdm/part-change-works/'+previous.partWorkId)
  assert.equal(part.status(),200)
  assert.equal((await part.json()).data.payload.colorLabel,'WHITE')
  return {eligible:4,commonPreserved:true,individualPreserved:true,sessionId:initial.id}
 }finally{
  const cancel=p.getByRole('button',{name:'取消編輯',exact:true})
  if(await cancel.isVisible().catch(()=>false))await cancel.click().catch(()=>{})
  await finish()
 }
}

export async function checkClearedRehandoff(context,origin,fixture,previous){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 await savePartOverride(context,origin,previous.partWorkId,null)
 const p=await context.newPage(),finish=trackLease(p,context,origin,fixture.workId)
 try{
  await p.goto(origin+'/numbering/drawings/'+fixture.drawingId+'/workspace?workId='+fixture.workId)
  await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
  await p.waitForFunction(()=>document.querySelector('input[aria-label="顏色帶入值"]')?.readOnly===false)
  await p.getByRole('textbox',{name:'顏色帶入值'}).fill('BLACK')
  await stayOnDrawing(p)
  const [save]=await Promise.all([
   p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/handoff')&&r.request().postDataJSON()?.previewOnly!==true),
   p.getByRole('button',{name:'儲存並帶入料號工作',exact:true}).click()
  ])
  if(!save.ok()){const body=await save.json().catch(()=>({}));console.log('DEV137_HANDOFF_FAILURE',JSON.stringify({status:save.status(),code:typeof body.error?.code==='string'&&/^[A-Z_0-9]+$/.test(body.error.code)?body.error.code:null}))}
  assert.ok(save.ok(),'DEV137_CLEARED_HANDOFF_FAILED')
  assert.ok(save.request().postDataJSON().commonValues.some(x=>x.fieldKey==='color'&&x.value==='BLACK'),'DEV137_COLOR_DRAFT_NOT_SUBMITTED')
  const sessionId=new URL(save.url()).pathname.split('/').at(-2)
  const read=await context.request.get(origin+'/api/numbering/recognition-sessions/'+sessionId)
  assert.equal(read.status(),200)
  const {session:s}=await read.json()
  const colors=s.workValues.filter(x=>x.fieldKey==='coating_or_color'||x.fieldKey==='color')
  const cleared=colors.find(x=>x.partNumber.endsWith('P03'))
  assert.ok(cleared,'DEV137_CLEARED_FIELD_MISSING')
  assert.equal(cleared.workValue,null)
  assert.equal(cleared.manuallyCleared,true)
  assert.ok(colors.filter(x=>!x.partNumber.endsWith('P03')).every(x=>x.workValue==='BLACK'),'DEV137_COLOR_FILL_OTHER_PARTS')
  const part=await context.request.get(origin+'/api/pdm/part-change-works/'+previous.partWorkId)
  assert.equal(part.status(),200)
  assert.equal((await part.json()).data.payload.colorLabel,null,'DEV137_CLEAR_PERSISTED')
  return {manualClearPreserved:true}
 }finally{await finish()}
}

export async function checkPartConcurrency(context,origin,previous,runPeer){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const url=origin+'/api/pdm/edit-sessions/part/'+previous.partWorkId,token=randomUUID()+randomUUID()
 const acquired=await context.request.post(url,{headers:{origin,'x-pdm-edit-token':token},data:{}})
 assert.equal(acquired.status(),200)
 const {data:lock}=await acquired.json();assert.equal(lock.owned,true)
 let released=false,completed=false
 const release=async()=>{
  const r=await context.request.delete(url,{headers:{origin,'x-pdm-edit-token':token,'x-pdm-edit-generation':String(lock.generation)}})
  assert.equal(r.status(),200,'DEV137_PART_OWNER_RELEASE');released=true
 }
 try{
  await runPeer(async peer=>{
   const denied=await peer.request.post(url,{headers:{origin,'x-pdm-edit-token':randomUUID()+randomUUID()},data:{}})
   if(denied.status()!==200){const body=await denied.json().catch(()=>({}));console.log('DEV137_PART_PEER_DENIAL',JSON.stringify({status:denied.status(),code:body.error?.code??null}))}
   if(denied.status()===403)throw Error('DEV137_CROSS_OWNER_DENIED')
   assert.equal(denied.status(),200)
   const state=(await denied.json()).data;assert.equal(state.owned,false);assert.ok(state.editor)
   await savePartOverride(peer,origin,previous.firstWorkId,'BLUE')
   await savePartOverride(context,origin,previous.partWorkId,'GREEN',{token,lock})
   await release()
   const peerToken=randomUUID()+randomUUID()
   const next=await peer.request.post(url,{headers:{origin,'x-pdm-edit-token':peerToken},data:{}})
   assert.equal(next.status(),200)
   const {data:nextLock}=await next.json();assert.equal(nextLock.owned,true)
   try{
    const r=await peer.request.get(origin+'/api/pdm/part-change-works/'+previous.partWorkId)
    assert.equal(r.status(),200);assert.equal((await r.json()).data.payload.colorLabel,'GREEN')
    completed=true
   }finally{
    const r=await peer.request.delete(url,{headers:{origin,'x-pdm-edit-token':peerToken,'x-pdm-edit-generation':String(nextLock.generation)}})
    assert.equal(r.status(),200,'DEV137_PART_PEER_RELEASE')
   }
  })
  assert.ok(completed,'DEV137_PART_PEER_INCOMPLETE')
  return {independentPartEditable:true,occupiedPartProtected:true,latestReadAfterRelease:true}
 }finally{if(!released)await release()}
}

export async function reapply(context,origin,seat,mode){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const workId='c75da133-c9a7-477e-9bd6-bb3df3c6f0da'
 const base='/api/pdm/drawing-revision-works/'+workId
 const {data}=await (await context.request.get(origin+base)).json()
 assert.equal(data.identity.code,'A0101-M01')
 assert.equal(data.revision,'7')
 const list=await (await context.request.get(origin+'/api/numbering/drawings/workbench?query=A0101&includePreviews=false&limit=100')).json()
 const drawingId=list.data.groups.flatMap(g=>g.rows).find(r=>r.code==='A0101-M01'&&r.layer==='production').entityId
 const p=await context.newPage(),finish=trackLease(p,context,origin,workId)
 const claims=new Map()
 p.on('response',r=>{
  if(r.ok()&&r.request().method()==='POST'&&r.url().startsWith(origin+'/api/pdm/edit-sessions/part/')){
   const token=r.request().headers()['x-pdm-edit-token']
   claims.set(r.url(),r.json().then(({data})=>data.owned&&token?{token,generation:data.generation}:null).catch(()=>null))
  }
 })
 try{
  await p.goto(origin+'/numbering/drawings/'+drawingId+'/workspace?workId='+workId)
  await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
  await p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
  if(mode==='--selection'){
   const rows=data.jointRows
   const getRow=n=>rows.find(r=>r.number==='A0101-P0'+n)
   const lease=n=>origin+'/api/pdm/edit-sessions/part/'+getRow(n).workId
   const held=async n=>{
    const r=await context.request.get(lease(n))
    assert.equal(r.status(),200)
    return !!(await r.json()).data.editor
   }
   const table=p.getByRole('table',{name:'進版料號比較'})
   const field=n=>p.getByLabel('A0101-P0'+n+'材質',{exact:true})
   await table.waitFor()
   console.log('DEV137_SELECTION_ROWS',JSON.stringify(rows.map(r=>[r.number,!!r.workId,r.editable])))
   for(const n of [2,3])assert.equal(await held(n),false)
   await table.getByRole('columnheader').filter({hasText:'A0101-P02'}).getByText('編輯料號').click()
   await field(2).waitFor()
   assert.ok(await held(2))
   assert.equal(await held(3),false)
   for(const k of ['formState','fitState','functionState'])await p.locator('[data-fff-axis='+k+']').selectOption('no_impact')
   assert.equal(await p.locator('.canonical-fff-replacement').count(),0)
   await p.locator('[data-fff-axis=functionState]').selectOption('confirmed_impact')
   const box=p.locator('.canonical-fff-replacement').getByRole('checkbox',{name:/A0101-P03/})
   await box.click()
   await field(3).waitFor()
   assert.ok(await box.isChecked())
   assert.ok(await held(3))
   assert.ok(await p.locator('.canonical-fff-replacement').getByText(/A0101-P03.*預估/).count())
   assert.equal(await field(3).inputValue(),getRow(3).fields.materialLabel??'')
   await field(3).fill('SUS316')
   p.on('dialog',d=>d.type()==='confirm'&&d.message().includes('放棄未儲存的修改')?d.accept():d.dismiss())
   await p.getByRole('button',{name:'取消編輯',exact:true}).click()
   await p.getByRole('button',{name:'取消編輯',exact:true}).waitFor({state:'hidden'})
   for(const n of [2,3])assert.equal(await held(n),false)
   const after=(await (await context.request.get(origin+base)).json()).data
   assert.equal(after.rowVersion,data.rowVersion)
   assert.deepEqual(after.payload,data.payload)
   assert.deepEqual(after.jointRows.find(r=>r.number==='A0101-P03').fields,getRow(3).fields)
   console.log('DEV137_SELECTION_PASS')
   return
  }
  if(!data.files.length){
   const pdf=await context.newPage()
   let buffer
   try{await pdf.setContent('<p>Material: SUS304</p>');buffer=await pdf.pdf()}finally{await pdf.close()}
   const [upload]=await Promise.all([
    p.waitForResponse(r=>r.url().endsWith(base+'/files')&&r.request().method()==='POST'),
    p.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({name:'DEV137-REAPPLY.pdf',mimeType:'application/pdf',buffer})
   ])
   assert.ok(upload.ok())
   const [adapter]=await Promise.all([
    p.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),
    p.getByRole('button',{name:'開始辨識',exact:true}).first().click()
   ])
   assert.ok(adapter.ok())
  }
  const color=p.getByRole('textbox',{name:'顏色帶入值'})
  await color.waitFor()
  console.log('DEV137_REAPPLY_UI',await color.isEditable(),await p.getByRole('button',{name:'儲存並帶入料號工作',exact:true}).count())
  assert.ok(await color.isEditable())
  const peer=seat==='01'
  const incoming=peer?'BLUE':'BLACK'
  if(peer){
   assert.equal(await color.inputValue(),'BLACK')
   const other=await context.newPage()
   try{
    await other.goto(p.url())
    const readonly=other.getByRole('textbox',{name:'顏色帶入值'})
    await readonly.waitFor()
    assert.equal(await readonly.isEditable(),false)
   }finally{await other.close()}
   let prompts=0
   p.on('dialog',async d=>{
    if(d.type()==='confirm'&&d.message().includes('放棄未儲存的修改')){prompts++;await d.accept()}
    else await d.dismiss()
   })
   const exit=async()=>{
    const cancel=p.getByRole('button',{name:'取消編輯',exact:true})
    await cancel.click()
    await cancel.waitFor({state:'hidden'})
    await p.reload()
    await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
    await color.waitFor()
    assert.equal(await color.inputValue(),'BLACK')
   }
   await exit()
   assert.equal(prompts,0)
   await color.fill('GREEN')
   await exit()
   assert.equal(prompts,1)
   console.log('DEV137_REAPPLY_CANCEL_PASS')
  }
  await color.fill(incoming)
  const preserved=await p.getByText(/A0101-P05 · 保留人工清空/).count()
  const white=await p.getByText(/A0101-P01 · 保留原值 WHITE/).count()
  console.log('DEV137_REAPPLY_PREVIEW',preserved,white,await p.getByText(/A0101-P05 · 保留/).allTextContents())
  assert.ok(preserved&&white)
  await stayOnDrawing(p)
  const [save]=await Promise.all([
   p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/handoff')&&!r.request().postDataJSON().previewOnly),
   p.getByRole('button',{name:'儲存並帶入料號工作',exact:true}).click()
  ])
  assert.ok(save.ok())
  const {session}=await (await context.request.get(save.url().replace(/\/handoff$/,''))).json()
  const values=session.workValues.filter(x=>x.fieldKey==='color')
  console.log('DEV137_REAPPLIED',JSON.stringify(values.map(v=>[v.partNumber.slice(-3),v.workValue,v.manuallyCleared])))
  const old=values.find(v=>v.partNumber==='A0101-P05')
  assert.equal(old.workValue,null)
  assert.equal(old.manuallyCleared,true)
  assert.equal(values.find(v=>v.partNumber==='A0101-P01').workValue,'WHITE')
  assert.ok(values.some(v=>v.workValue==='BLACK'))
  if(peer)assert.ok(values.every(v=>v.workValue!=='BLUE')&&session.commonFields.some(f=>f.fieldKey==='color'&&f.value==='BLUE'))
 }finally{
  await finish()
  for(const [url,result] of claims){
   const proof=await result
   if(!proof)continue
   const state=await context.request.get(url)
   if((await state.json()).data.editor){
    const r=await context.request.delete(url,{headers:{origin,'x-pdm-edit-token':proof.token,'x-pdm-edit-generation':String(proof.generation)}})
    assert.ok(r.ok())
   }
  }
 }
}
