import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

export async function attachments(context,origin,mode){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const work='38cadbe8-169d-424e-9380-fab46e688866',number='A0101-P05'
 const api=context.request,base=origin+'/api/pdm/',drawing=base+'drawing-revision-works/'+work
 const endpoint=origin+'/api/parts/'+number+'/attachments'
 const packet=async r=>{
  const v=await r.json()
  if(!r.ok())console.log('DEV137_ATTACHMENT_ERROR',r.status(),v.error?.code??v.code??String(v.error).slice(0,60))
  assert.ok(r.ok())
  return v
 }
 const get=async u=>packet(await api.get(u))
 const head=()=>({origin,'idempotency-key':randomUUID()})
 const cmd=(meta,v)=>({...head(),'if-match':String(v),'x-pdm-workbench-contract':meta.contractToken})
 const {data,meta}=await get(drawing)
 assert.equal(data.identity.code,'A0101-M01')
 assert.equal(data.revision,'4')
 const item=data.jointRows.find(r=>r.number===number)
 assert.ok(item.editable&&item.formal.materialLabel==='SUS304')
 const id=item.workId??(await packet(await api.post(base+'parts/'+item.partId+'/change-works',{headers:cmd(meta,item.formalVersion),data:{}}))).data.workId
 console.log('DEV137_ATTACHMENT_WORK',id)
 const part=base+'part-change-works/'+id
 const lease=base+'edit-sessions/part/'+id
 const token=randomUUID()
 const {data:lock}=await packet(await api.post(lease,{headers:{origin,'x-pdm-edit-token':token},data:{}}))
 assert.ok(lock.owned)
 const proof={'x-pdm-edit-token':token,'x-pdm-edit-generation':String(lock.generation)}
 try{
  const p=await get(part)
  assert.equal(p.data.entityId,item.partId)
  if(mode!=='--report'){
   assert.equal(id,'d571ee38-7920-4f94-b800-9068c986788d')
   assert.ok(item.relations.includes('A0101-R01'))
   assert.equal(item.additions,1)
   if(mode==='--report-peer'){
    assert.equal(p.data.payload.materialLabel,'SUS316')
    const interim={...p.data.payload,materialLabel:'SUS304',partName:'DEV137 暫名'}
    await packet(await api.patch(part,{headers:{...cmd(p.meta,p.data.rowVersion),...proof},data:interim}))
    const temp=await get(part)
    assert.equal(temp.data.payload.partName,interim.partName)
    await packet(await api.patch(part,{headers:{...cmd(temp.meta,temp.data.rowVersion),...proof},data:{...temp.data.payload,partName:'DEV137 參考件'}}))
    const last=(await get(drawing)).data.jointRows.find(r=>r.number===number)
    assert.equal(last.fields.partName,'DEV137 參考件')
    assert.deepEqual(last.formal,item.formal)
    console.log('DEV137_PEER_SAVED')
    return
   }
   assert.equal(p.data.payload.partName,'DEV137 參考件')
   assert.equal(p.data.payload.materialLabel,'SUS304')
   if(data.payload.jointParts?.some(j=>j.workId===id)){
    const check=await api.post(drawing+'/submit?batch=check',{headers:{origin},data:{}})
    const v=await check.json()
    console.log('DEV137_BUSY_PART_CHECK',check.status(),v.error?.code)
    assert.equal(check.status(),409)
    assert.equal(v.error?.code,'WORKBENCH_EDIT_LOCK_REQUIRED')
   }
   const dl=base+'edit-sessions/drawing/'+work
   const dh={'x-pdm-edit-token':randomUUID()}
   const state=(await packet(await api.post(dl,{headers:{origin,...dh},data:{}}))).data
   assert.ok(state.owned)
   dh['x-pdm-edit-generation']=String(state.generation)
   try{
    const latest=await get(drawing)
    const edit={partId:item.partId,workId:id,rowVersion:p.data.rowVersion,fields:p.data.payload,headers:proof}
    await packet(await api.patch(drawing,{headers:{...cmd(latest.meta,latest.data.rowVersion),...dh},data:{...latest.data.payload,jointEdits:[edit],finishEditing:true}}))
   }finally{
    if((await get(dl)).data.editor)await api.delete(dl,{headers:{origin,...dh}})
   }
   const updated=await get(drawing)
   const {data:b}=await packet(await api.post(drawing+'/submit?batch=check',{headers:{origin},data:{}}))
   console.log('DEV137_ATTACHMENT_SUMMARY',JSON.stringify(b.summary).slice(0,210))
   assert.deepEqual([...b.parts].sort(),['A0101-P05','A0101-P06','A0101-P07'])
   const summary=b.summary.join(' ')
   assert.ok(!summary.includes('暫名')&&!summary.includes('材質'))
   for(const value of ['DEV137 參考件','A0101-R01','DEV137-A0101-P05-report.pdf'])assert.ok(summary.includes(value))
   const result=await packet(await api.post(drawing+'/submit?batch=submit',{headers:{...cmd(updated.meta,b.rowVersion),'x-pdm-submit-source':'saved-work','x-drawing-check':b.basis},data:{}}))
   console.log('DEV137_REPORT_SUBMITTED',result.data.requestId)
   return
  }
  if(p.data.payload.materialLabel==='SUS304'){
   await packet(await api.patch(part,{headers:{...cmd(p.meta,p.data.rowVersion),...proof},data:{...p.data.payload,materialLabel:'SUS316'}}))
  }
  const name='DEV137-A0101-P05-report.pdf'
  const existing=await get(endpoint+"?surface=work")
  assert.ok(Array.isArray(existing.pendingAdditions))
  if(!existing.pendingAdditions.length){
   const page=await context.newPage()
   try{
    await page.setContent('<p>DEV137 STG inspection report for A0101-P05</p>')
    const file={name,mimeType:'application/pdf',buffer:await page.pdf()}
    await packet(await api.post(endpoint,{headers:{...head(),...proof,'x-pdm-work-id':id},multipart:{file}}))
   }finally{await page.close()}
  }
  const files=await get(endpoint+"?surface=work")
  assert.equal(files.pendingAdditions.filter(f=>f.name===name).length,1)
  console.log('DEV137_REPORT_ADDED')
  const root=data.relationMatrix.rootId
  const matrixUrl=base+'relations/'+root+'/matrix'
  const matrix=async()=>get(matrixUrl+'?surface=work&workId='+id)
  let m=await matrix()
  assert.equal(m.data.rootCode,'A0101')
  if(!m.data.drawings.some(d=>d.number==='A0101-R01')){
   assert.equal(m.data.drawings.length,1)
   await packet(await api.post(origin+'/api/numbering/roots/A0101/drawings',{headers:head(),data:{purposeCode:'R',reason:'DEV137 STG 驗證同根參考圖與製造基準的獨立關聯',purposeDescription:'DEV137 STG 檢驗參考',linkRelationType:'none',sourceEntrypoint:'root_drawer'}}))
   m=await matrix()
  }
  const ref=m.data.drawings.find(d=>d.number==='A0101-R01')
  assert.ok(ref)
  const linked=c=>c.drawingNumberId===ref.id&&c.partNumberId===item.partId&&c.relationType==='reference'
  if(!m.data.cells.some(linked)){
   await packet(await api.patch(matrixUrl,{headers:cmd(m.meta,'"'+m.data.matrixEtag+'"'),data:{sourcePartWorkId:id,
    changes:[{drawingNumberId:ref.id,partNumberId:item.partId,relationType:'reference'}],
    partEditors:{[item.partId]:{workId:id,proof:{token,generation:lock.generation}}}}}))
  }
  assert.ok((await matrix()).data.cells.some(linked))
  assert.ok(!(await get(matrixUrl)).data.cells.some(linked))
  const updated=(await get(drawing)).data.jointRows.find(r=>r.number===number)
  assert.ok(updated.attachmentChanges.some(s=>s.includes(name)))
  assert.ok(updated.relations.includes('A0101-R01'))
  assert.equal(updated.fields.materialLabel,'SUS316')
  console.log('DEV137_REFERENCE_PENDING_PASS')
 }finally{if((await get(lease)).data.editor)assert.equal((await api.delete(lease,{headers:{origin,...proof}})).status(),200)}
}
