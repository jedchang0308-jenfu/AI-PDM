import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

export async function joint(context,origin,mode){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const five=mode.endsWith('-five')
 const resubmit=mode==='--resubmit-five',cancel=mode==='--cancel-five'
 const submitting=resubmit||cancel||mode.startsWith('--submit-')
 const replacing=mode.startsWith('--replace')
 const api=context.request,root=five?'A0136':'A0101',work=five?'1e857931-4023-4ae7-ba2d-c3f24b174ea5':'dd2ea386-b2e5-422e-8cb4-3fe55bededbd'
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
 assert.equal(before.data.jointRows.length,five?5:3)
 assert.equal(before.data.revision,'2')
 async function submit(){
  const {data,meta}=await read()
  const pairs=data.payload.replacementPairs
  const actual=pairs.map(p=>[data.jointRows.find(r=>r.partId===p.sourcePartNumberId)?.number,p.number]).sort()
  assert.deepEqual(actual,cancel?[['A0136-P02','A0136-P06']]:five?[['A0136-P01','A0136-P07'],['A0136-P02','A0136-P06']]:[['A0101-P03','A0101-P04']])
  const {data:b}=await packet(await api.post(drawing+'/submit?batch=check',{headers:{origin},data:{}}))
  console.log('DEV137_JOINT_MEMBERS',JSON.stringify(b.parts))
  assert.ok(b.formal&&b.basis&&b.rowVersion===data.rowVersion)
  assert.deepEqual([...b.parts].sort(),(cancel?[3,4,5,6]:five?[3,4,5,6,7]:[1,2,4]).map(i=>root+'-P0'+i))
  const {data:result}=await packet(await api.post(drawing+'/submit?batch=submit',{headers:{...cmd(data,meta),'x-pdm-submit-source':'saved-work','x-drawing-check':b.basis},data:{}}))
  assert.ok(result.requestId)
  console.log('DEV137_JOINT_SUBMITTED',root,result.requestId)
 }
 if(submitting&&!five)return submit()
 try{
  const proof=await lock('drawing',work)
  const edits=[]
  for(const i of cancel?[1]:resubmit?[5]:submitting?[3,4,5]:replacing?(five?[1,2]:[3]):[1,2]){
   const item=row(before.data,i)
   assert.ok(item.editable)
   const workId=item.workId??(await packet(await api.post(base+'parts/'+item.partId+'/change-works',{headers:cmd({rowVersion:item.formalVersion},before.meta),data:{}}))).data.workId
   const headers=await lock('part',workId)
   const {data}=await packet(await api.get(base+'part-change-works/'+workId))
   assert.equal(data.entityId,item.partId)
   assert.equal(data.readonly,false)
   edits.push({partId:item.partId,workId,rowVersion:data.rowVersion,headers,fields:{...data.payload,partName:'DEV137 '+root+' P0'+i,materialLabel:i===2?'SUS316':'SUS304'}})
  }
  const {data,meta}=await read()
  const changeImpact={...data.payload.changeImpact,formState:'no_impact',fitState:'suspected_impact',functionState:'no_impact',reasonCategory:'fit_review',note:'DEV137 P01 相容，P02 條件相容，裝配需確認'}
  const save=async jointEdits=>api.patch(drawing,{headers:{...cmd(data,meta),...proof},data:{...data.payload,changeImpact,jointEdits,finishEditing:true}})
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
    note:five?'DEV137 P01與P02 分別換號，P03至P05不換號':'DEV137 P01 相容，P02 裝配需確認，P03 功能不相容需換號'}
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
    const expected=root==='A0101'?4:7
    assert.deepEqual(rows.filter(r=>r.layer==='formal').map(r=>r.code).sort(),Array.from({length:expected},(_,n)=>root+'-P0'+(n+1)))
    if(root==='A0136')assert.ok(rows.some(r=>r.code==='A0136-P07'&&r.layer==='work'))
   }else assert.ok(rows.some(r=>r.layer==='production'&&r.code===root+'-M01'))
   for(const r of rows){
    console.log('DEV137_RELEASED_ROW',r.code,r.layer,r.revision,r.dataState,r.rowVersion)
    const data=await get(url+'/'+encodeURIComponent(r.rowKey))
    assert.equal(data.row.code,r.code)
    const p=data.presentation
    if(r.layer==='production'){
     assert.equal(r.revision,'2')
     assert.ok(['0.1','1','2'].every(n=>p.history.some(h=>h.revision===n)))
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
     const expected={'A0101-P01':'SUS304','A0101-P02':'SUS316','A0136-P03':'SUS304','A0136-P04':'SUS304','A0136-P05':'SUS316'}[r.code]
     if(expected)assert.equal(p.recognition.partAttributes.find(a=>a.key==='material')?.value,expected)
     if(r.code==='A0136-P07')assert.equal(r.rowVersion,1)
    }
    console.log('DEV137_RELEASED_DETAIL',r.code,JSON.stringify(fields),p.history?.map(h=>h.revision).join(','))
   }
  }
 }
}
