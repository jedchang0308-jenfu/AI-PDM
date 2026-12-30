import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

export async function joint(context,origin,mode){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const batch=mode==='--batch-hold'||mode==='--batch-send'
 const sixth=mode.endsWith('-sixth')
 const compatible=mode==='--compatible'
 const fourth=mode==='--new-prefill'
 const five=mode.endsWith('-five')
 const resubmit=mode==='--resubmit-five',cancel=mode==='--cancel-five'
 const submitting=resubmit||cancel||mode.startsWith('--submit-')
 const replacing=fourth||mode.startsWith('--replace')
 const api=context.request,root=batch||five?'A0136':'A0101',work=batch?'179448e6-708e-4619-b579-f6844af2a9c6':sixth?'6add2d6f-ff80-4b04-b147-677dae8f56af':compatible?'7b5ee542-3e32-4e27-a380-692549cc5e8d':fourth?'38cadbe8-169d-424e-9380-fab46e688866':five?'1e857931-4023-4ae7-ba2d-c3f24b174ea5':'dd2ea386-b2e5-422e-8cb4-3fe55bededbd'
 const base=origin+'/api/pdm/',drawing=base+'drawing-revision-works/'+work
 const held=[]
 async function packet(response){
  const obj=await response.json()
  if(!response.ok())console.log('DEV137_JOINT_ERROR',response.status(),obj?.error?.code??obj.code)
  assert.ok(response.ok())
  return obj
 }
 const read=async()=>packet(await api.get(drawing))
 async function lock(type,id){
  const url=base+'edit-sessions/'+type+'/'+id
  const headers={'x-pdm-edit-token':randomUUID()}
  const {data}=await packet(await api.post(url,{headers:{origin,...headers},data:{}}))
  assert.equal(data.owned,true)
  headers['x-pdm-edit-generation']=String(data.generation)
  held.push({url,headers})
  return headers
 }
 const row=(d,i)=>d.jointRows.find(r=>r.number===root+'-P0'+i)
 const cmd=(data,meta)=>({origin,'if-match':String(data.rowVersion),'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()})
 const before=await read()
 assert.equal(before.data.identity.code,root+'-M01')
 assert.equal(before.data.targetKind,'formal')
 assert.equal(before.data.files.length,4)
 assert.equal(before.data.jointRows.length,batch?6:sixth||compatible?7:fourth||five?5:3)
 assert.equal(before.data.revision,batch?'3':sixth?'6':compatible?'5':fourth?'4':'2')
 async function submit(){
  const {data,meta}=await read()
  const pairs=data.payload.replacementPairs
  const actual=pairs.map(p=>[data.jointRows.find(r=>r.partId===p.sourcePartNumberId)?.number,p.number]).sort()
  assert.deepEqual(actual,sixth?[['A0101-P05','A0101-P08']]:cancel?[['A0136-P02','A0136-P06']]:five?[['A0136-P01','A0136-P07'],['A0136-P02','A0136-P06']]:[['A0101-P03','A0101-P04']])
  const {data:b}=await packet(await api.post(drawing+'/submit?batch=check',{headers:{origin},data:{}}))
  console.log('DEV137_JOINT_MEMBERS',JSON.stringify(b.parts))
  assert.ok(b.formal&&b.basis&&b.rowVersion===data.rowVersion)
  assert.deepEqual([...b.parts].sort(),(sixth?[8]:cancel?[3,4,5,6]:five?[3,4,5,6,7]:[1,2,4]).map(i=>root+'-P0'+i))
  const {data:result}=await packet(await api.post(drawing+'/submit?batch=submit',{headers:{...cmd(data,meta),'x-pdm-submit-source':'saved-work','x-drawing-check':b.basis},data:{}}))
  assert.ok(result.requestId)
  console.log('DEV137_JOINT_SUBMITTED',root,result.requestId)
 }
 if(mode==='--batch-send'){
  const {data,meta}=before
  assert.deepEqual(data.payload.replacementPairs.map(p=>[data.jointRows.find(r=>r.partId===p.sourcePartNumberId).number,p.number]).sort(),[['A0136-P03','A0136-P08'],['A0136-P04','A0136-P09']])
  const {data:b}=await packet(await api.post(drawing+'/submit?batch=check',{headers:{origin},data:{}}))
  assert.deepEqual([...b.parts].sort(),[1,2,5,8,9].map(i=>'A0136-P0'+i))
  console.log('DEV137_BATCH_READY',JSON.stringify(b.summary))
  assert.ok(b.formal&&b.basis&&b.rowVersion===data.rowVersion)
  const {data:result}=await packet(await api.post(drawing+'/submit?batch=submit',{headers:{...cmd(data,meta),'x-pdm-submit-source':'saved-work','x-drawing-check':b.basis},data:{}}))
  assert.ok(result.requestId)
  console.log('DEV137_BATCH_SENT',result.requestId)
  return
 }
 if(submitting&&!five)return submit()
 try{
  const proof=await lock('drawing',work)
  const edits=[]
  for(const i of batch?[4,3,1,2,5]:sixth?[5]:compatible?[1,2,5]:cancel?[1]:resubmit?[5]:submitting?[3,4,5]:replacing?(fourth||five?[1,2]:[3]):[1,2]){
   const item=row(before.data,i)
   assert.ok(item.editable)
   const workId=item.workId??(await packet(await api.post(base+'parts/'+item.partId+'/change-works',{headers:cmd({rowVersion:item.formalVersion},before.meta),data:{}}))).data.workId
   const headers=await lock('part',workId)
   const {data}=await packet(await api.get(base+'part-change-works/'+workId))
   assert.equal(data.entityId,item.partId)
   assert.equal(data.readonly,false)
   edits.push({partId:item.partId,workId,rowVersion:data.rowVersion,headers,fields:{...data.payload,partName:'DEV137 '+root+' P0'+i,materialLabel:i===2?'SUS316':'SUS304'}})
   if(compatible){
    const e=edits.at(-1)
    e.fields={...data.payload}
    if(i===1)e.fields.partName='DEV137 相容修正件'
    if(i===2)e.fields.surfaceTreatment='PASSIVATION'
    if(i===5){
     const endpoint=origin+'/api/parts/A0101-P05/attachments'
     const state=async()=>packet(await api.get(endpoint+'?surface=work'))
     const current=await state()
     const file=current.attachments.find(f=>f.fileName==='DEV137-A0101-P05-report.pdf')
     assert.ok(file)
     if(!current.pendingRemovalIds.includes(file.id)){
      await packet(await api.delete(endpoint+'/'+file.id,{headers:{...headers,origin,'x-pdm-work-id':workId,'idempotency-key':randomUUID()},data:{reason:'DEV137 STG 移除專用驗收報告'}}))
     }
     assert.ok((await state()).pendingRemovalIds.includes(file.id))
     e.rowVersion=(await packet(await api.get(base+'part-change-works/'+workId))).data.rowVersion
     e.fields.colorLabel=null
     console.log('DEV137_REPORT_PENDING_REMOVAL')
    }
   }
  }
  const {data,meta}=await read()
  const changeImpact={...data.payload.changeImpact,formState:'no_impact',fitState:'suspected_impact',functionState:'no_impact',reasonCategory:'fit_review',note:'DEV137 P01 相容，P02 條件相容，裝配需確認'}
  const save=async jointEdits=>api.patch(drawing,{headers:{...cmd(data,meta),...proof},data:{...data.payload,changeImpact,jointEdits,finishEditing:true}})
  if(batch){
   const inspect=async()=>{
    const current=await read()
    const pairs=current.data.payload.replacementPairs
    assert.equal(pairs.length,2)
    assert.deepEqual(pairs.map(p=>p.number).sort(),['A0136-P08','A0136-P09'])
    for(const n of [3,4]){
     const source=row(current.data,n)
     const match=pairs.find(v=>v.sourcePartNumberId===source.partId)
     assert.deepEqual(match.sourceFields,source.formal)
     console.log('DEV137_BATCH_PAIR',source.number,match.number)
    }
    assert.deepEqual(current.data.payload.jointParts.map(j=>j.partId).sort(),[1,2,5].map(i=>row(current.data,i).partId).sort())
    return current
   }
   if(mode==='--batch-hold'){
    assert.ok(!data.payload.replacementPairs?.length)
    const jointEdits=edits.map(({fields,...e},i)=>i<2?{...e,replace:true}:{...e,fields:{...data.jointRows.find(r=>r.partId===e.partId).fields,variantNote:'DEV137 整案 '+i}})
    const impact={...changeImpact,functionState:'confirmed_impact',reasonCategory:'function_change',note:'DEV137 P03、P04 換號，P01、P02、P05 同案修正'}
    const patch=items=>api.patch(drawing,{headers:{...cmd(data,meta),...proof},data:{...data.payload,changeImpact:impact,jointEdits:items,finishEditing:true}})
    const stale=structuredClone(jointEdits)
    stale.at(-1).rowVersion++
    const rejection=await patch(stale)
    assert.equal(rejection.status(),409)
    assert.equal((await rejection.json()).error.code,'WORKBENCH_ROW_VERSION_CONFLICT')
    const unchanged=(await read()).data
    assert.deepEqual(unchanged.payload,data.payload)
    assert.deepEqual(unchanged.jointRows,data.jointRows)
    console.log('DEV137_FIVE_ROLLBACK_PASS')
    await packet(await patch(jointEdits))
    held.length=0
    const saved=await inspect()
    await lock('part',row(saved.data,5).workId)
    const denied=await api.post(drawing+'/submit?batch=check',{headers:{origin},data:{}})
    const failure=await denied.json()
    console.log('DEV137_INCOMPLETE',denied.status(),failure.error?.code)
    assert.equal(denied.status(),409)
    assert.equal(failure.error.code,'WORKBENCH_EDIT_LOCK_REQUIRED')
    assert.deepEqual((await read()).data.payload,saved.data.payload)
    return
   }

  }
  if(compatible){
   Object.assign(changeImpact,{fitState:'no_impact',reasonCategory:null,note:'DEV137 STG 相容修正'})
   await packet(await save(edits))
   for(const h of held)assert.equal((await packet(await api.get(h.url))).data.editor,null)
   held.length=0
   const updated=await read()
   const after=updated.data
   assert.equal(after.payload.changeImpact.outcome,'no_impact')
   assert.ok(!after.payload.replacementPairs?.length)
   for(const i of [1,2,3,5])assert.deepEqual(row(after,i).formal,row(data,i).formal)
   assert.equal(row(after,2).fields.partName,row(data,2).formal.partName)
   assert.equal(row(after,5).fields.colorLabel,null)
   assert.equal(row(after,5).removals,1)
   const page=await context.newPage()
   try{
    await page.goto(origin+'/numbering/drawings/'+after.entityId+'/workspace?workId='+work)
    await page.getByRole('table',{name:'進版料號比較'}).waitFor()
    assert.equal(await page.getByText('指定換號來源',{exact:true}).count(),0)
    assert.ok((await page.getByRole('table',{name:'進版料號比較'}).innerText()).includes('DEV137-A0101-P05-report.pdf'))
   }finally{await page.close()}
   const {data:b}=await packet(await api.post(drawing+'/submit?batch=check',{headers:{origin},data:{}}))
   console.log('DEV137_COMPATIBLE_SUMMARY',JSON.stringify(b.summary))
   assert.deepEqual([...b.parts].sort(),['A0101-P01','A0101-P02','A0101-P05'])
   for(const v of ['相容修正件','PASSIVATION','BLACK → 空白','移除 DEV137-A0101-P05-report.pdf'])assert.ok(b.summary.join(' ').includes(v))
   const {data:result}=await packet(await api.post(drawing+'/submit?batch=submit',{headers:{...cmd(after,updated.meta),'x-pdm-submit-source':'saved-work','x-drawing-check':b.basis},data:{}}))
   console.log('DEV137_COMPATIBLE_SUBMITTED',result.requestId)
   return
  }
  if(submitting){
   assert.equal(data.payload.replacementPairs.length,2)
   if(resubmit||cancel){
    for(const i of [3,4,5]){
     assert.ok(row(data,i).workId)
     assert.equal(row(data,i).fields.materialLabel,cancel&&i===5?'SUS316':'SUS304')
    }
    console.log('DEV137_RETURN_REOPENED',data.payload.replacementPairs.map(p=>p.number).sort().join(','))
    assert.deepEqual(data.payload.replacementPairs.map(p=>p.number).sort(),['A0136-P06','A0136-P07'])
    if(cancel){delete edits[0].fields;edits[0].replace=false}
    else edits[0].fields.materialLabel='SUS316'
   }
   await packet(await api.patch(drawing,{headers:{...cmd(data,meta),...proof},data:{...data.payload,jointEdits:edits,finishEditing:true}}))
   for(const h of held)assert.equal((await packet(await api.get(h.url))).data.editor,null)
   held.length=0
   const reopened=(await read()).data
   if(resubmit||cancel){
    assert.equal(row(reopened,5).fields.materialLabel,'SUS316')
    assert.deepEqual(reopened.payload.replacementPairs,data.payload.replacementPairs.filter(p=>!cancel||p.number!=='A0136-P07'))
   }
   return await submit()
  }
  if(replacing){
   assert.ok(!data.payload.replacementPairs?.length)
   const impact={...data.payload.changeImpact,formState:'no_impact',fitState:'suspected_impact',functionState:'confirmed_impact',reasonCategory:'function_change',
    note:sixth?'DEV137 P05 換號，保留兩份既有 BOM 用料':fourth?'DEV137 來源正式值更新後雙料預填測試':five?'DEV137 P01與P02 分別換號，P03至P05不換號':'DEV137 P01 相容，P02 裝配需確認，P03 功能不相容需換號'}
   const jointEdits=edits.map(({fields,...e})=>({...e,replace:true}))
   const saved=await api.patch(drawing,{headers:{...cmd(data,meta),...proof},data:{...data.payload,changeImpact:impact,jointEdits,finishEditing:true}})
   await packet(saved)
   const after=(await read()).data
   const pairs=after.payload.replacementPairs
   console.log('DEV137_PAIRS',JSON.stringify(pairs.map(p=>[data.jointRows.find(r=>r.partId===p.sourcePartNumberId)?.number,p.number])))
   assert.equal(pairs.length,edits.length)
   assert.equal(new Set(pairs.map(p=>p.number)).size,pairs.length)
   for(const e of edits){
    const pair=pairs.find(p=>p.sourcePartNumberId===e.partId)
    assert.ok(pair&&pair.number.startsWith(root+'-P'))
    assert.deepEqual(pair.sourceFields,data.jointRows.find(r=>r.partId===e.partId).formal)
   }
   assert.deepEqual((await read()).data.payload.replacementPairs,pairs)
   for(const h of held)assert.equal((await packet(await api.get(h.url))).data.editor,null)
   held.length=0
   if(fourth){
    const fresh=pairs.find(p=>p.sourcePartNumberId===row(data,1).partId)
    assert.equal(fresh.sourceFields.materialLabel,'SUS316')
    assert.equal(fresh.sourceFields.colorLabel,'WHITE')
    assert.equal(pairs.find(p=>p.sourcePartNumberId===row(data,2).partId).sourceFields.materialLabel,'SUS304')
    console.log('DEV137_NEW_FORMAL_PREFILL_PASS')
   }
   const check=await api.post(drawing+'/submit?batch=check',{headers:{origin},data:{}})
   const result=await check.json()
   console.log('DEV137_REPLACEMENT_CHECK',check.status(),result.error?.code,JSON.stringify(result.data?.parts))
   assert.ok(check.ok())
   return
  }
  const invalid=structuredClone(edits)
  invalid[1].rowVersion++
  const failed=await save(invalid)
  const code=(await failed.json()).error?.code
  console.log('DEV137_CONFLICT',failed.status(),code)
  assert.equal(failed.status(),409)
  assert.equal(code,'WORKBENCH_ROW_VERSION_CONFLICT')
  const current=(await read()).data
  assert.equal(current.rowVersion,data.rowVersion)
  assert.deepEqual(current.payload,data.payload)
  assert.deepEqual(current.files.map(f=>f.id),data.files.map(f=>f.id))
  assert.deepEqual(current.jointRows,data.jointRows)
  for(const h of held)assert.ok((await packet(await api.get(h.url))).data.editor)
  console.log('DEV137_ROLLBACK_PASS')
  await packet(await save(edits))
  const after=(await read()).data
  assert.equal(after.payload.changeImpact.note,changeImpact.note)
  for(const i of [1,2]){
   assert.deepEqual(row(after,i).formal,row(data,i).formal)
   assert.equal(row(after,i).fields.materialLabel,edits[i-1].fields.materialLabel)
   assert.equal(row(after,i).fields.partName,edits[i-1].fields.partName)
  }
  assert.equal(row(after,3).workId,null)
  for(const h of held)assert.equal((await packet(await api.get(h.url))).data.editor,null)
  held.length=0
  console.log('DEV137_ATOMIC_PASS',work)
 }finally{
  for(const h of held.reverse()){
   const r=await api.delete(h.url,{headers:{origin,...h.headers}})
   console.log('DEV137_RELEASE_LEASE',r.status())
  }
 }
}

export async function released(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request
 const get=async path=>{
  const r=await api.get(origin+'/api/'+path)
  assert.equal(r.status(),200)
  return (await r.json()).data
 }
 for(const root of ['A0101','A0136']){
  for(const path of ['numbering/drawings','parts']){
   const url=path+'/workbench'
   const list=await get(url+'?query='+root+'&includePreviews=false&limit=100')
   const rows=list.groups.flatMap(g=>g.rows).filter(r=>r.code.startsWith(root+'-'))
   if(path==='parts'){
    const expected=root==='A0101'?8:9
    assert.deepEqual(rows.filter(r=>r.layer==='formal').map(r=>r.code).sort(),Array.from({length:expected},(_,n)=>root+'-P0'+(n+1)))
    if(root==='A0136')assert.ok(rows.some(r=>r.code==='A0136-P07'&&r.layer==='work'))
   }else assert.ok(rows.some(r=>r.layer==='production'&&r.dataState==='available'&&r.code===root+'-M01'))
   for(const r of rows){
    console.log('DEV137_RELEASED_ROW',r.code,r.layer,r.revision,r.dataState,r.rowVersion)
    const data=await get(url+'/'+encodeURIComponent(r.rowKey))
    assert.equal(data.row.code,r.code)
    const p=data.presentation
    if(r.layer==='production'&&r.dataState==='editing'){assert.equal(r.code,'A0101-M01');assert.equal(r.revision,'8')}
    if(r.layer==='production'&&r.dataState==='available'&&r.code===root+'-M01'){
     assert.equal(r.revision,root==='A0101'?'7':'3')
     assert.ok((root==='A0101'?['0.1','1','2','3','4','5','6','7']:['0.1','1','2','3']).every(n=>p.history.some(h=>h.revision===n)))
    }
    if(r.code==='A0136-P07'&&r.layer==='work'){
     assert.equal(r.dataState,'editing')
     console.log('DEV137_INDEPENDENT',r.actions.map(a=>a.key).join(','))
     const action=r.actions.find(a=>a.href?.includes('workId='))
     assert.ok(action)
     if(action){
      const id=new URL(action.href,origin).searchParams.get('workId')
      const work=await get('pdm/part-change-works/'+encodeURIComponent(id))
      assert.equal(work.entityId,r.entityId)
      assert.equal(work.readonly,false)
      assert.equal(work.lifecycleIntent,'edit')
      console.log('DEV137_P07_INTENT',work.lifecycleIntent,work.readonly)
     }
    }
    const fields=[...p.fields,...p.recognition.partAttributes].filter(f=>/材質|狀態|替代|取代|換號/.test(f.label)).map(f=>[f.label,f.value])
    if(r.layer==='formal'){
     const expected={'A0101-P01':'SUS316','A0101-P02':'SUS321','A0101-P03':'SUS316','A0101-P05':'SUS304','A0101-P06':'SUS304','A0101-P07':'SUS316','A0136-P03':'SUS304','A0136-P04':'SUS304','A0136-P05':'SUS316'}[r.code]
     if(expected)assert.equal(p.recognition.partAttributes.find(a=>a.key==='material')?.value,expected)
     if(r.code==='A0101-P05'){
      assert.equal(r.name,'DEV137 參考件')
      assert.ok(p.relationMatrix.cells.some(c=>c.partNumber===r.code&&c.drawingNumber==='A0101-R01'&&c.relationType==='reference'))
      const files=await api.get(origin+'/api/parts/A0101-P05/attachments')
      assert.equal(files.status(),200)
      assert.equal((await files.json()).attachments.filter(a=>a.fileName==='DEV137-A0101-P05-report.pdf').length,0)
      console.log('DEV137_ATTACHMENT_FORMAL_PASS')
     }
     if(r.code==='A0101-P01')assert.equal(r.name,'DEV137 相容修正件')
     if(r.code==='A0101-P03')assert.equal(r.rowVersion,3)
     if(['A0101-P02','A0101-P03'].includes(r.code))assert.equal(p.recognition.partAttributes.find(a=>a.key==='color')?.value,'BLACK')
     if(r.code==='A0101-P02')assert.equal(p.recognition.partAttributes.find(a=>a.key==='surface_treatment')?.value,'PASSIVATION')
     if(r.code==='A0101-P02')assert.equal(r.name,'DEV137 交接 P02')
     if(r.code==='A0101-P05')assert.equal(p.recognition.partAttributes.find(a=>a.key==='color')?.value??'','')
     if(r.code==='A0136-P07')assert.equal(r.rowVersion,1)
    }
    console.log('DEV137_RELEASED_DETAIL',r.code,JSON.stringify(fields),p.history?.map(h=>h.revision).join(','))
   }
  }
 }
}
