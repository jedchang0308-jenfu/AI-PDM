import assert from 'node:assert/strict'
export async function select(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request
 const get=async u=>{const r=await api.get(origin+'/api/'+u);assert.equal(r.status(),200);return (await r.json()).data}
 const drawings=(await get('numbering/drawings/workbench?query=A0101&limit=100&includePreviews=false')).groups.flatMap(g=>g.rows)
 const current=drawings.find(r=>r.code==='A0101-M01'&&r.layer==='production'&&r.dataState==='available')
 assert.equal(current.revision,'7')
 const draft=drawings.find(r=>r.code==='A0101-M01'&&r.layer==='production'&&r.dataState==='editing')
 let id
 if(!draft){
  const {advance:open}=await import('./prepare-release.mjs')
  id=(await open(api,origin,8,8)).workId
 }else{
  assert.equal(draft.revision,'8')
  id=new URL(draft.actions.find(a=>a.href?.includes('workId=')).href,origin).searchParams.get('workId')
 }
 assert.ok(id)
 const path='pdm/drawing-revision-works/'+id
 const data=await get(path)
 assert.equal(data.identity.code,'A0101-M01')
 assert.equal(data.revision,'8')
 const p03=d=>d.jointRows.find(r=>r.number==='A0101-P03')
 const preserved=d=>{
  for(const attr of ['fields','formal']){
   assert.equal(p03(d)[attr].materialLabel,'SUS316')
   assert.equal(p03(d)[attr].colorLabel,'BLACK')
  }
 }
 preserved(data)
 const lease='pdm/edit-sessions/',locks=new Map()
 async function edit(cb){
  const p=await context.newPage()
  p.on('response',r=>{
   if(r.ok()&&r.request().method()==='POST'&&r.url().startsWith(origin+'/api/'+lease)){
    const token=r.request().headers()['x-pdm-edit-token']
    locks.set(r.url().slice((origin+'/api/').length),r.json().then(({data})=>data.owned&&token?{origin,'x-pdm-edit-token':token,'x-pdm-edit-generation':String(data.generation)}:null).catch(()=>null))
   }
  })
  try{
   await p.goto(origin+'/numbering/drawings/'+data.entityId+'/workspace?workId='+id)
   await p.getByRole('button',{name:/^(編輯|重新取得編輯權)$/}).first().click()
   await p.waitForFunction(()=>document.querySelector('button[aria-label="選取資料夾"]')?.disabled===false)
   await cb(p)
  }finally{
   await p.close()
   for(const [u,pending] of locks){
    const proof=await pending
    if(proof&&(await get(u)).editor)assert.ok((await api.delete(origin+'/api/'+u,{headers:proof})).ok())
   }
   locks.clear()
  }
 }
 if(!data.common?.materialLabel)await edit(async p=>{
  if(!data.files.length){
   const page=await context.newPage()
   let buffer
   try{await page.setContent('<p>Material: SUS304</p>');buffer=await page.pdf()}finally{await page.close()}
   const [upload]=await Promise.all([p.waitForResponse(r=>r.url().endsWith(path+'/files')&&r.request().method()==='POST'),
    p.locator('input[type=file][id^=drawing-workspace-upload]').first().setInputFiles({name:'DEV137-COMPARE.pdf',mimeType:'application/pdf',buffer})])
   assert.ok(upload.ok())
  }else assert.equal(data.files.length,1)
  const field=p.getByLabel('材質帶入值',{exact:true})
  if(!await field.isVisible()){
   const [adapter]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/client-adapter-results')&&r.request().method()==='POST'),
    p.getByRole('button',{name:'開始辨識',exact:true}).first().click()])
   assert.ok(adapter.ok())
  }
  await field.waitFor()
  assert.equal(await field.inputValue(),'SUS304')
  assert.equal(await p.getByLabel('顏色帶入值',{exact:true}).inputValue(),'')
  await p.route(u=>u.pathname.startsWith('/parts'),r=>r.request().isNavigationRequest()?r.abort():r.continue())
  const [save]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/handoff')&&!r.request().postDataJSON().previewOnly),p.getByRole('button',{name:'儲存並帶入料號工作',exact:true}).click()])
  console.log('DEV137_COMPARE_HANDOFF',save.status())
  assert.ok(save.ok())
 })
 const next=await get(path)
 console.log('DEV137_COMPARE_COMMON',JSON.stringify(next.common))
 assert.equal(next.common.materialLabel,'SUS304')
 assert.ok(!next.common.colorLabel)
 preserved(next)
 await edit(async p=>{
  const table=p.getByRole('table',{name:'進版料號比較'})
  await table.getByRole('columnheader').filter({hasText:'A0101-P03'}).getByText('編輯料號').click()
  const cell=label=>table.getByRole('cell').filter({has:p.getByLabel('A0101-P03'+label,{exact:true})})
  await cell('材質').getByText('與圖面不同',{exact:true}).waitFor()
  assert.equal(await cell('材質').getByText('採用圖面值').count(),1)
  assert.equal(await cell('顏色').getByText('採用圖面值').count(),0)
  assert.equal(await p.getByLabel('A0101-P03顏色',{exact:true}).inputValue(),'BLACK')
  assert.equal(await p.getByLabel('A0101-P03材質',{exact:true}).inputValue(),'SUS316')
 })
 preserved(await get(path))
 console.log('DEV137_COMPARE_PASS',id)
}
