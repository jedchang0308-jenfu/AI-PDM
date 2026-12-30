import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function boms(context,origin,mode,seat){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,root=origin+'/api/pdm/boms'
 async function read(r){
  const v=await r.json()
  if(!r.ok())console.log('DEV137_BOM_ERROR',r.status(),v.error?.code??v.code,v.error?.message?.slice(0,70))
  assert.ok(r.ok())
  return v.data
 }
 const headers=(v,proof)=>({origin,'idempotency-key':randomUUID(),...(v?{'if-match':String(v)}:{}),...proof})
 async function part(code){
  const list=await read(await api.get(origin+'/api/parts/workbench?query='+code+'&limit=100&includePreviews=false'))
  const rows=list.groups.flatMap(g=>g.rows).filter(r=>r.code===code&&r.layer==='formal')
  assert.equal(rows.length,1)
  assert.equal(rows[0].dataState,'available')
  return rows[0].entityId
 }
 if(mode.startsWith('--bom-impact')){
  const data=await read(await api.get(origin+'/api/pdm/drawing-revision-works/6add2d6f-ff80-4b04-b147-677dae8f56af'))
  assert.equal(data.identity.code,'A0101-M01')
  const usage=data.jointRows?.find(r=>r.number==='A0101-P05')?.usage??[]
  const statuses=[]
  for(const id of ['a9864d29-e5b2-4c4e-93c0-60d966edf736','2956d449-c728-4a23-805c-19475f3be9a4']){
   statuses.push((await api.get(root+'/'+id)).status())
  }
  console.log('DEV137_BOM_VISIBILITY',seat,statuses.join(','),usage.length)
  assert.ok(statuses.every(s=>s===200||s===403))
  assert.deepEqual(usage.sort(),['A0136-P03','A0136-P04'].filter((_,i)=>statuses[i]===200))
  if(seat==='05')assert.equal(usage.length,2)
  return
 }
 if(mode!=='--bom-prepare'){
  for(const [mother,bom,review,quantity] of [
   ['A0136-P03','a9864d29-e5b2-4c4e-93c0-60d966edf736','fd699d10-54b5-4290-a4d7-5a8619c22a1a','1'],
   ['A0136-P04','2956d449-c728-4a23-805c-19475f3be9a4','80856bfa-e99a-423a-9973-d683864aa009','2']]){
   const url=root+'/'+bom,req=url+'/reviews/'+review
   const verify=p=>{
    assert.equal(p.mother.number,mother)
    assert.equal(p.lines.length,1)
    assert.equal(p.lines[0].number,'A0101-P05')
    assert.equal(p.lines[0].quantity,quantity)
    assert.equal(p.lines[0].included,true)
   }
   if(mode==='--bom-approve'){
    const r=await read(await api.get(req))
    verify(r.payload)
    assert.equal(r.purpose,'formal')
    assert.equal(r.reviewAttempt,1)
    if(r.status==='reviewing'){
     const result=await read(await api.post(req+'/decision',{headers:headers(r.rowVersion),data:{operation:'approve',attempt:1}}))
     assert.equal(result.status,'released')
    }
   }
   const current=await read(await api.get(url))
   verify(current.payload)
   assert.equal(current.selector.kind,'revision')
   assert.equal(current.selector.id,quantity==='1'?'c41dddfc-3779-49b1-8dba-efcf84616f6f':'44e4f045-d6c8-4bd9-88e4-880817201e15')
   console.log('DEV137_BOM_EFFECTIVE',mother,current.selector.id,current.label)
  }
  if(mode==='--bom-read'){
   await part('A0101-P05')
   await part('A0101-P08')
   const list=await read(await api.get(origin+'/api/parts/workbench?query=A0101-P03&limit=100&includePreviews=false'))
   const draft=list.groups.flatMap(g=>g.rows).find(r=>r.code==='A0101-P03'&&r.layer==='work')
   const action=draft?.actions.find(a=>a.href?.includes('workId='))
   assert.ok(action)
   const work=new URL(action.href,origin).searchParams.get('workId')
   const matrix=await read(await api.get(origin+'/api/pdm/parts/'+encodeURIComponent(draft.entityId)+'/matrix-workspace?workId='+encodeURIComponent(work)))
   const old=matrix.columns.find(c=>c.partNumber==='A0101-P05')
   console.log('DEV137_BOM_REPLACEMENT',old?.replacementNumbers)
   assert.equal(old.replacementNumbers,'A0101-P08')
  }
  return
 }
 const child=await part('A0101-P05')
 for(const mother of ['A0136-P03','A0136-P04']){
  const motherPartId=await part(mother)
  const {bomId,workId}=await read(await api.post(root,{headers:headers(),data:{motherPartId}}))
  assert.ok(bomId&&workId)
  console.log('DEV137_BOM_WORK',mother,bomId,workId)
  const url=root+'/'+bomId
  const work=url+'/works/'+workId
  const current=await read(await api.get(url+'?kind=work&id='+workId))
  assert.equal(current.payload.mother.number,mother)
  assert.equal(current.payload.lines.length,0)
  const lease=origin+'/api/pdm/edit-sessions/bom/'+workId
  const proof={'x-pdm-edit-token':randomUUID()}
  const state=await read(await api.post(lease,{headers:{origin,...proof},data:{}}))
  assert.equal(state.owned,true)
  proof['x-pdm-edit-generation']=String(state.generation)
  try{
   const lines=[{id:randomUUID(),partId:child,name:'DEV137 參考件',quantity:mother.endsWith('03')?'1':'2',unit:'pcs',included:true,origin:'manual'}]
   const saved=await read(await api.patch(work,{headers:headers(current.rowVersion,proof),data:{lines,noChildrenConfirmed:false}}))
   assert.equal(saved.payload.lines[0].number,'A0101-P05')
   const result=await read(await api.post(work+'/submit',{headers:headers(saved.rowVersion,proof),data:{purpose:'formal'}}))
   console.log('DEV137_BOM_REVIEW',mother,bomId,result.reviewId)
   assert.ok(result.reviewId)
  }finally{
   if((await read(await api.get(lease))).editor)assert.equal((await api.delete(lease,{headers:{origin,...proof}})).status(),200)
  }
 }
}
