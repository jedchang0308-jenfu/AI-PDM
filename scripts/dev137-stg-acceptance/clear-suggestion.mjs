import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function select(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,base=origin+'/api/pdm/',id='c75da133-c9a7-477e-9bd6-bb3df3c6f0da'
 const get=async u=>{const r=await api.get(u);assert.equal(r.status(),200);return r.json()}
 const url=base+'drawing-revision-works/'+id
 const {data}=await get(url)
 assert.equal(data.identity.code,'A0101-M01')
 assert.equal(data.revision,'7')
 const row=d=>d.jointRows.find(r=>r.number==='A0101-P03')
 const target=row(data)
 console.log('DEV137_DIFF_START',JSON.stringify(data.common),target.formal.materialLabel,target.fields.materialLabel,target.fields.colorLabel,target.workId)
 assert.ok(target.workId&&target.editable)
 const part=base+'part-change-works/'+target.workId,session=base+'edit-sessions/'
 const latest=await get(origin+'/api/numbering/drawings/A0101-M01/recognition-session')
 const result=origin+'/api/numbering/recognition-sessions/'+latest.session.id
 const evidence=async()=>(await get(result)).session.candidates.flatMap(c=>c.observations.map(o=>o.rawText))
 const original=await evidence()
 assert.ok(original.some(v=>v.includes('SUS304')))
 const key=session+'part/'+target.workId
 const token=randomUUID()
 const l=await api.post(key,{headers:{origin,'x-pdm-edit-token':token},data:{}})
 const {data:lock}=await l.json()
 assert.ok(lock.owned)
 const proof={origin,'x-pdm-edit-token':token,'x-pdm-edit-generation':String(lock.generation)}
 try{
  const w=await get(part)
  if(w.data.payload.materialLabel!=='SUS430'){
   const response=await api.patch(part,{headers:{...proof,'if-match':String(w.data.rowVersion),'idempotency-key':randomUUID(),'x-pdm-workbench-contract':w.meta.contractToken},data:{...w.data.payload,materialCode:null,materialLabel:'SUS430'}})
   assert.ok(response.ok())
  }
 }finally{assert.ok((await api.delete(key,{headers:proof})).ok())}
 const now=(await get(url)).data
 assert.deepEqual(now.identity,data.identity)
 assert.deepEqual(now.jointRows.find(r=>r.number==='A0101-P01'),data.jointRows.find(r=>r.number==='A0101-P01'))
 assert.equal(row(now).fields.materialLabel,'SUS430')
 assert.deepEqual(await evidence(),original)
 console.log('DEV137_DIFF_INDEPENDENT')
 const p=await context.newPage(),lease=session+'drawing/'+id
 let dh
 try{
  await p.goto(origin+'/numbering/drawings/'+data.entityId+'/workspace?workId='+id)
  const [held]=await Promise.all([p.waitForResponse(r=>r.url()===lease&&r.request().method()==='POST'),p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()])
  const locked=(await held.json()).data
  assert.ok(locked.owned)
  dh={origin,'x-pdm-edit-token':held.request().headers()['x-pdm-edit-token'],'x-pdm-edit-generation':String(locked.generation)}
  const field=p.getByLabel('材質帶入值',{exact:true})
  await field.waitFor()
  console.log('DEV137_DIFF_DRAWING',await field.inputValue(),await p.getByText(/A0101-P03 · 保留原值 SUS430/).count())
  assert.equal(await field.inputValue(),'SUS304')
  await p.getByRole('button',{name:'清除材質內容',exact:true}).click()
  await p.getByLabel('顏色帶入值',{exact:true}).fill('')
  await p.route(u=>u.pathname.startsWith('/parts'),r=>r.request().isNavigationRequest()?r.abort():r.continue())
  const [save]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/handoff')&&!r.request().postDataJSON().previewOnly),p.getByRole('button',{name:'儲存並帶入料號工作',exact:true}).click()])
  assert.ok(save.ok())
  const after=(await get(part)).data
  assert.equal(after.payload.materialLabel,'SUS430')
  assert.equal(after.payload.colorLabel,'BLACK')
  console.log('DEV137_DELETE_SUGGESTION_PASS')
 }finally{
  await p.close()
  if(dh&&(await get(lease)).data.editor)assert.ok((await api.delete(lease,{headers:dh})).ok())
 }
}
