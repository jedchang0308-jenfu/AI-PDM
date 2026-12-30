import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function select(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request
 async function post(path,data){
  const r=await api.post(origin+'/api/numbering/'+path,{headers:{origin,'idempotency-key':randomUUID()},data})
  const v=await r.json()
  if(!r.ok())console.log('DEV137_TWO_ERROR',r.status(),v.error?.code)
  assert.equal(r.status(),201)
  return v
 }
 const first=await post('records',{coreName:'DEV137 STG two drawings '+randomUUID(),itemKind:'manufactured',structureType:'single_part',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'})
 const get=async url=>{const r=await api.get(origin+'/api/'+url);assert.ok(r.ok());return (await r.json()).data}
 const firstData=await get('pdm/drawing-revision-works/'+first.drawingWork.workId)
 const root=firstData.identity.code.split('-')[0]
 console.log('DEV137_TWO_ROOT',root,first.drawingWork.workId)
 const add='roots/'+root+'/'
 const second=await post(add+'drawings',{purposeCode:'M',reason:'DEV137 驗證同根製造圖版',purposeDescription:'第二份製造圖',linkRelationType:'none',sourceEntrypoint:'root_drawer'})
 const works=[first.drawingWork,second.drawingWork]
 for(const [i,w] of works.entries()){
  const path='/api/pdm/drawing-revision-works/'+w.workId
  const lease=origin+'/api/pdm/edit-sessions/drawing/'+w.workId
  const p=await context.newPage()
  let proof
  try{
   await p.goto(origin+'/numbering/drawings/'+w.drawingId+'/workspace?workId='+w.workId)
   const [held]=await Promise.all([p.waitForResponse(r=>r.url()===lease&&r.request().method()==='POST'),p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()])
   const lock=(await held.json()).data
   assert.ok(lock.owned)
   proof={origin,'x-pdm-edit-token':held.request().headers()['x-pdm-edit-token'],'x-pdm-edit-generation':String(lock.generation)}
   await p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
   const material=i?'SUS316':'SUS304'
   const pdf=await context.newPage()
   let buffer
   try{await pdf.setContent('<p>Material: '+material+'</p><p>Length: 120 mm</p><p>Tolerance: ±0.1 mm</p>');buffer=await pdf.pdf()}finally{await pdf.close()}
   const [uploaded]=await Promise.all([p.waitForResponse(r=>r.url().endsWith(path+'/files')&&r.request().method()==='POST'),p.locator('input[id^=drawing-workspace-upload]').first().setInputFiles({name:'DEV137-TWO.pdf',mimeType:'application/pdf',buffer})])
   assert.ok(uploaded.ok())
   const [adapter]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/client-adapter-results')),p.getByRole('button',{name:'開始辨識',exact:true}).first().click()])
   assert.ok(adapter.ok())
   const field=p.getByLabel('材質帶入值',{exact:true})
   await field.waitFor()
   assert.equal(await field.inputValue(),material)
   const [saved]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/commit')),p.getByRole('button',{name:'確認寫入 PDM',exact:true}).first().click()])
   assert.ok(saved.ok())
   console.log('DEV137_TWO_DRAWING',i,w.workId,material)
  }finally{
   await p.close()
   if(proof&&(await (await api.get(lease)).json()).data.editor)assert.ok((await api.delete(lease,{headers:proof})).ok())
  }
 }
 for(const i of [1,0,2,3]){
  const v=await post(add+'parts',{sourceEntrypoint:i<2?'drawing_workspace':'root_drawer',...(i<2?{linkDrawingNumber:root+'-M0'+(i+1),linkRelationType:'primary_manufacturing',sourceDrawingWorkId:works[i].workId}:i===2?{linkDrawingNumber:root+'-M01',linkRelationType:'reference'}:{linkRelationType:'none'})})
  console.log('DEV137_TWO_ALLOCATION',v.partNumber.partNumber,i)
 }
 const rows=(await get('parts/workbench?query='+root+'&limit=100&includePreviews=false')).groups.flatMap(g=>g.rows)
 for(const r of rows.filter(r=>r.code.startsWith(root+'-'))){
  const info=await get('parts/workbench/'+encodeURIComponent(r.rowKey))
  console.log('DEV137_TWO_READ',r.code,r.layer,info.presentation.recognition.partAttributes.find(a=>a.key==='material')?.value)
 }
}
