import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

export async function transfer(one,five,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const work='96c2c7ce-05fa-42dc-a4d7-66bc08988aed'
 const api=origin+'/api/pdm/',drawing=api+'drawing-revision-works/'+work
 const a=one.request,b=five.request
 const held=new Map()
 async function packet(r){
  const o=await r.json()
  if(!r.ok())console.log('DEV137_TRANSFER_ERROR',r.status(),o.error?.code??o.code)
  assert.ok(r.ok())
  return o
 }
 const read=async()=>packet(await b.get(drawing))
 const row=(d,n)=>d.jointRows.find(x=>x.number==='A0101-P0'+n)
 const headers=(meta,version)=>({origin,'if-match':String(version),'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()})
 const first=await read()
 assert.equal(first.data.identity.code,'A0101-M01')
 assert.equal(first.data.revision,'3')
 assert.equal(row(first.data,1).formal.materialLabel,'SUS304')
 assert.equal(row(first.data,2).formal.materialLabel,'SUS316')
 assert.equal(row(first.data,1).formal.colorLabel,null)
 async function acquire(c,id,want=true){
  const url=api+'edit-sessions/'+(id===work?'drawing/':'part/')+id
  const proof={'x-pdm-edit-token':randomUUID()}
  const lock=(await packet(await c.post(url,{headers:{origin,...proof},data:{}}))).data
  proof['x-pdm-edit-generation']=String(lock.generation)
  if(lock.owned)held.set(proof,{c,url})
  assert.equal(lock.owned,want)
  if(!want)assert.ok(lock.editor)
  return proof
 }
 async function release(proof){
  const {c,url}=held.get(proof)
  const r=await c.delete(url,{headers:{origin,...proof}})
  assert.equal(r.status(),200)
  held.delete(proof)
 }
 async function open(c,n){
  const r=row(first.data,n)
  const id=r.workId??(await packet(await b.post(api+'parts/'+r.partId+'/change-works',{headers:headers(first.meta,r.formalVersion),data:{}}))).data.workId
  const proof=await acquire(c,id)
  const url=api+'part-change-works/'+id
  const {data,meta}=await packet(await c.get(url))
  assert.equal(data.entityId,r.partId)
  assert.equal(data.readonly,false)
  return {url,proof,id,data,meta}
 }
 async function save(c,item,delta){
  const {data,meta,proof,url}=item
  const next={...data.payload,...delta}
  await packet(await c.patch(url,{headers:{...headers(meta,data.rowVersion),...proof},data:next}))
  const current=(await packet(await c.get(url))).data
  for(const key of Object.keys(delta))assert.equal(current.payload[key],delta[key])
  return current
 }
 try{
  const drawingKey=await acquire(b,work)
  const second=await open(a,2)
  await acquire(b,second.id,false)
  const firstPart=await open(b,1)
  const p1=await save(b,firstPart,{materialLabel:'SUS316',colorLabel:'WHITE'})
  const p2=await save(a,second,{materialLabel:'SUS304'})
  await release(second.proof)
  console.log('DEV137_PART_PARALLEL',firstPart.id,second.id)
  const take=async()=>{
   const proof=await acquire(b,second.id)
   const {data}=await packet(await b.get(second.url))
   assert.equal(data.rowVersion,p2.rowVersion)
   assert.equal(data.payload.materialLabel,'SUS304')
   assert.equal(data.payload.partName,p2.payload.partName)
   return proof
  }
  const cancel=await take()
  await release(cancel)
  const next=await take()
  const {data,meta}=await read()
  assert.equal(row(data,2).workId,second.id)
  assert.equal(row(data,2).formal.materialLabel,'SUS316')
  assert.equal(row(data,2).fields.materialLabel,'SUS304')
  const edits=[{partId:p1.entityId,workId:firstPart.id,rowVersion:p1.rowVersion,headers:firstPart.proof,replace:true},
   {partId:p2.entityId,workId:second.id,rowVersion:p2.rowVersion,headers:next,fields:{...p2.payload,partName:'DEV137 交接 P02'}}]
  const impact={...data.payload.changeImpact,formState:'no_impact',fitState:'confirmed_impact',functionState:'no_impact',reasonCategory:'fit_review',note:'DEV137 STG 換號只取正式值及跨人接手'}
  await packet(await b.patch(drawing,{headers:{...headers(meta,data.rowVersion),...drawingKey},data:{...data.payload,changeImpact:impact,jointEdits:edits,finishEditing:true}}))
  for(const {c,url} of held.values())assert.equal((await packet(await c.get(url))).data.editor,null)
  held.clear()
  const after=(await read()).data
  const pair=after.payload.replacementPairs[0]
  assert.equal(pair.sourcePartNumberId,p1.entityId)
  assert.equal(pair.sourceFields.materialLabel,'SUS304')
  assert.equal(pair.sourceFields.colorLabel,null)
  assert.equal(row(after,1).fields.colorLabel,'WHITE')
  assert.equal(row(after,1).fields.materialLabel,'SUS316')
  assert.equal(row(after,2).fields.partName,'DEV137 交接 P02')
  assert.equal(row(after,2).fields.materialLabel,'SUS304')
  assert.deepEqual(row(after,2).formal,row(first.data,2).formal)
  console.log('DEV137_HANDOFF_PREFILL_PASS',pair.number)
 }finally{
  for(const proof of [...held.keys()].reverse())await release(proof)
 }
}

export async function source(context,origin,mode){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,base=origin+'/api/pdm/'
 const url=base+'drawing-revision-works/96c2c7ce-05fa-42dc-a4d7-66bc08988aed'
 const packet=async r=>{
  const obj=await r.json()
  if(!r.ok())console.log('DEV137_SOURCE_ERROR',r.status(),obj.error?.code??obj.code)
  assert.ok(r.ok())
  return obj
 }
 const read=async u=>packet(await api.get(u))
 const headers=(meta,v)=>({origin,'if-match':String(v),'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()})
 const {data:d,meta}=await read(url)
 assert.equal(d.identity.code,'A0101-M01')
 assert.equal(d.revision,'3')
 const p2=d.jointRows.find(r=>r.number==='A0101-P02')
 assert.equal(p2.formal.materialLabel,'SUS316')
 assert.equal(p2.formal.partName,'DEV137 三料 P02')
 assert.equal(p2.fields.materialLabel,'SUS304')
 assert.equal(p2.fields.partName,'DEV137 交接 P02')
 console.log('DEV137_FORMAL_PRESERVED')
 const source=d.jointRows.find(r=>r.number==='A0101-P01')
 const pair=d.payload.replacementPairs[0]
 assert.equal(pair.sourcePartNumberId,source.partId)
 assert.equal(pair.number,'A0101-P05')
 assert.equal(pair.sourceFields.materialLabel,'SUS304')
 assert.equal(pair.sourceFields.colorLabel,null)
 const changed=mode==='--after-source'
 assert.equal(source.formal.materialLabel,changed?'SUS316':'SUS304')
 const check=async()=>{
  const {data:b}=await packet(await api.post(url+'/submit?batch=check',{headers:{origin},data:{}}))
  assert.deepEqual([...b.parts].sort(),['A0101-P02','A0101-P05'])
  const line=b.summary.find(s=>s.startsWith('A0101-P01 → A0101-P05'))
  console.log('DEV137_SOURCE_NOTICE',line)
  assert.ok(line)
  assert.equal(line.includes('來源正式值已變更'),changed)
  return b
 }
 async function edit(id,run){
  const lease=base+'edit-sessions/part/'+id
  const proof={'x-pdm-edit-token':randomUUID()}
  const {data}=await packet(await api.post(lease,{headers:{origin,...proof},data:{}}))
  assert.ok(data.owned)
  proof['x-pdm-edit-generation']=String(data.generation)
  try{
   const u=base+'part-change-works/'+id
   const p=await read(u)
   await run(u,p.data,{...headers(p.meta,p.data.rowVersion),...proof})
  }finally{
   if((await read(lease)).data.editor)await packet(await api.delete(lease,{headers:{origin,...proof}}))
  }
 }
 const list=await read(origin+'/api/parts/workbench?query=A0101-P05&includePreviews=false&limit=100')
 const rows=list.data.groups.flatMap(g=>g.rows).filter(r=>r.code===pair.number&&r.entityId===pair.partId)
 const formal=rows.find(r=>r.layer==='formal')
 assert.ok(formal)
 let id=new URL(rows.find(r=>r.layer==='work')?.actions.find(a=>a.key==='edit')?.href??'/',origin).searchParams.get('workId')
 if(!id&&!changed){
  const result=await packet(await api.post(base+'parts/'+pair.partId+'/change-works',{headers:headers(list.meta,formal.rowVersion),data:{}}))
  id=result.data.workId
 }
 assert.ok(id)
 console.log('DEV137_SOURCE_NEW_WORK',id)
 if(!changed)await edit(id,async(u,p,h)=>{
  assert.equal(p.payload.materialLabel,'SUS304')
  assert.ok([null,'BLACK'].includes(p.payload.colorLabel))
  if(!p.payload.colorLabel)await packet(await api.patch(u,{headers:h,data:{...p.payload,colorLabel:'BLACK'}}))
 })
 const saved=(await read(base+'part-change-works/'+id)).data
 assert.equal(saved.payload.materialLabel,'SUS304')
 assert.equal(saved.payload.colorLabel,'BLACK')
 const b=await check()
 if(!changed){
  assert.equal(source.workId,'5f05676b-939f-4d5a-87ca-adea2031014d')
  await edit(source.workId,async(u,p,h)=>{
   assert.equal(p.payload.materialLabel,'SUS316')
   assert.equal(p.payload.colorLabel,'WHITE')
   const result=await packet(await api.post(u+'/submit',{headers:h,data:{}}))
   console.log('DEV137_SOURCE_SUBMITTED',result.data.requestId)
  })
  await check()
 }else{
  const result=await packet(await api.post(url+'/submit?batch=submit',{headers:{...headers(meta,d.rowVersion),'x-pdm-submit-source':'saved-work','x-drawing-check':b.basis},data:{}}))
  console.log('DEV137_THIRD_SUBMITTED',result.data.requestId)
 }
}
