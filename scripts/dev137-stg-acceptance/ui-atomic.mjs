import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
export async function select(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,base=origin+'/api/pdm/',id='c75da133-c9a7-477e-9bd6-bb3df3c6f0da'
 const get=async u=>{const r=await api.get(u);assert.equal(r.status(),200);return (await r.json()).data}
 const url=base+'drawing-revision-works/'+id
 const data=await get(url)
 assert.equal(data.identity.code,'A0101-M01')
 assert.equal(data.revision,'7')
 const row=(d,n)=>d.jointRows.find(r=>r.number==='A0101-P0'+n)
 const p=await context.newPage(),lease=base+'edit-sessions/',locks=new Map()
 p.on('response',r=>{
  if(r.ok()&&r.request().method()==='POST'&&r.url().startsWith(lease)){
   const token=r.request().headers()['x-pdm-edit-token']
   locks.set(r.url(),r.json().then(({data})=>data.owned&&token?{origin,'x-pdm-edit-token':token,'x-pdm-edit-generation':String(data.generation)}:null).catch(()=>null))
  }
 })
 try{
  await p.goto(origin+'/numbering/drawings/'+data.entityId+'/workspace?workId='+id)
  await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
  await p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
  const table=p.getByRole('table',{name:'進版料號比較'})
  const field=n=>p.getByLabel('A0101-P0'+n+'材質',{exact:true})
  const note=p.getByLabel('判定備註',{exact:true})
  const text='DEV137 進版整批修改 P02、P03'
  assert.notEqual(data.payload.changeImpact?.note,text)
  for(const n of [2,3]){
   await table.getByRole('columnheader').filter({hasText:'A0101-P0'+n}).getByText('編輯料號').click()
   await field(n).waitFor()
   await field(n).fill(n===2?'SUS321':'SUS316')
  }
  for(const k of ['formState','fitState','functionState'])await p.locator('[data-fff-axis='+k+']').selectOption('no_impact')
  await note.fill(text)
  const files=[]
  for(const [ext,hash] of Object.entries({SLDDRW:'4E39CE88825AE14948353B79455DAA2BC35C8B97F1C5706810F1AD926C301D09',SLDPRT:'695ECCCD9F4A6425FAEF1196B319579A8A5011DE26D655BAA0509A4F61BFC3E2',DWG:'94E1B392C711B1D4486977E80FD466EA7932CC95538BD0AE2645789C8F67A38C'})){
   if(data.files.some(f=>f.file_ext.toUpperCase()===ext))continue
   const buffer=await readFile('output/qa/dev-074-pdm-complete-lifecycle-ui/DEV074-RERUN11-20260815T202354+0800/input/D-0007-MA1.'+ext)
   assert.equal(createHash('sha256').update(buffer).digest('hex').toUpperCase(),hash)
   files.push({name:'DEV137-RELEASE.'+ext,mimeType:'application/octet-stream',buffer})
  }
  if(files.length){
   await p.locator('input[id^=drawing-workspace-upload]').first().setInputFiles(files)
   for(const f of files)await p.getByText(f.name,{exact:true}).first().waitFor()
   await p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
  }
  const before=await get(url)
  console.log('DEV137_UI_FILES',before.files.length,before.fileReadiness.ready,locks.size)
  assert.equal(before.files.length,4)
  assert.deepEqual(before.payload,data.payload)
  for(const n of [2,3])assert.deepEqual(row(before,n).fields,row(data,n).fields)
  const save=p.getByRole('button',{name:'儲存',exact:true}).first()
  const click=async()=>{const [r]=await Promise.all([p.waitForResponse(r=>r.url()===url&&r.request().method()==='PATCH'),save.click()]);return r}
  await p.route(url,route=>{
   if(route.request().method()!=='PATCH')return route.continue()
   const payload=route.request().postDataJSON()
   payload.jointEdits.find(e=>e.partId===row(before,2).partId).rowVersion++
   return route.continue({postData:JSON.stringify(payload)})
  },{times:1})
  const failed=await click()
  console.log('DEV137_UI_DENIED',failed.status())
  assert.equal(failed.status(),409)
  const unchanged=await get(url)
  assert.deepEqual(unchanged.payload,before.payload)
  assert.deepEqual(unchanged.jointRows,before.jointRows)
  assert.deepEqual(unchanged.files,before.files)
  assert.equal(await p.locator('label').filter({hasText:'判定備註'}).locator('textarea').inputValue(),text)
  assert.equal(await field(2).inputValue(),'SUS321')
  assert.equal(await field(3).inputValue(),'SUS316')
  assert.equal(locks.size,3)
  for(const u of locks.keys())assert.ok((await get(u)).editor)
  const ok=await click()
  console.log('DEV137_UI_SAVED',ok.status())
  assert.ok(ok.ok())
  const final=await get(url)
  assert.equal(final.payload.changeImpact.note,text)
  for(const n of [2,3]){
   assert.equal(row(final,n).fields.materialLabel,n===2?'SUS321':'SUS316')
   assert.deepEqual(row(final,n).formal,row(before,n).formal)
  }
  for(const u of locks.keys())assert.equal((await get(u)).editor,null)
  console.log('DEV137_UI_ATOMIC_PASS')
 }finally{
  for(const [u,pending] of locks){
   const proof=await pending
   if(proof&&(await get(u)).editor)assert.ok((await api.delete(u,{headers:proof})).ok())
  }
  await p.close()
 }
}
