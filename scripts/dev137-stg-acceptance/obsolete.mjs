import assert from 'node:assert/strict'
const code='A0136-P02'
const fingerprint='e9df040a86853e914bddfa3b86fa8b48426d9944a16123bc284471414b1118a0'
export async function checkObsolete(context,origin,mode,expectedId){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,base=origin+'/api/'
 const status=async()=>{
  const r=await api.get(base+'lifecycle/obsolete-impact?entityType=part_number&entityCode='+code)
  const v=await r.json()
  console.log('DEV137_IMPACT_STATUS',r.status(),v.error??v.impact?.recordStatus,v.impact?.pendingRequestId)
  if(!r.ok()){assert.equal(r.status(),409);assert.equal(v.error,'LIFE_OBSOLETE_NOT_FORMAL');return null}
  const {impact}=v
  assert.equal(impact.entityCode,code)
  assert.equal(impact.recordStatus,'Released')
  assert.equal(impact.fingerprint,fingerprint)
  assert.deepEqual(impact.dependencies.map(d=>d.code).sort(),['A0136-M01','A0136-P06'])
  return impact
 }
 const initial=await status()
 const rows=async()=>{
  const r=await api.get(base+'parts/workbench?query=A0136&includePreviews=false&limit=100')
  assert.ok(r.ok())
  return (await r.json()).data.groups.flatMap(g=>g.rows).filter(r=>r.code.startsWith('A0136-'))
 }
 if(mode==='--obsolete-state'){
  for(const [part,expected] of [[code,'Obsolete'],['A0136-P06','Released'],['A0101-P05','Released'],['A0101-P08','Released']]){
   const r=await api.get(base+'numbering/search?entityType=part_number&limit=12&query='+part)
   assert.equal(r.status(),200)
   const target=(await r.json()).results.find(x=>x.displayCode===part)
   console.log('DEV137_OBSOLETE_SEARCH',part,target?.recordStatus)
   assert.equal(target?.recordStatus,expected)
  }
  assert.equal(initial,null)
  console.log('DEV137_OBSOLETE_ROWS',JSON.stringify((await rows()).map(r=>[r.code.slice(-3),r.layer,r.dataState])))
  return
 }
 const headers={origin,'idempotency-key':'dev137-a19-'+mode.slice(2)+'-'+fingerprint}
 const data={entityId:initial.entityId,entityCode:code,impactFingerprint:fingerprint}
 if(mode==='--obsolete-request'){
  assert.equal(initial.pendingRequestId,null)
  const matches=(await rows()).filter(r=>r.code===code)
  assert.equal(matches.length,1)
  assert.equal(matches[0].layer,'formal')
  assert.equal(matches[0].entityId,initial.entityId)
  const r=await api.post(base+'lifecycle/obsolete-requests',{headers,data:{...data,entityType:'part_number',reason:'DEV137 A19 僅作廢已換號的測試舊料 A0136-P02，替代料 P06 維持可用'}}).catch(()=>null)
  const v=await r?.json().catch(()=>null)
  console.log('DEV137_OBSOLETE_REQUEST',r?.status(),String(v?.code??v?.error?.code??v?.error??'').slice(0,95),v?.approvalRequest?.id)
  const after=await status()
  assert.equal(r?.status(),201)
  assert.ok(v.approvalRequest.id)
  assert.equal(after.pendingRequestId,v.approvalRequest.id)
 }else{
  assert.equal(mode,'--obsolete-review')
  assert.match(expectedId,/^[a-f0-9-]{36}$/)
  assert.equal(initial.pendingRequestId,expectedId)
  const r=await api.post(base+'approvals/requests/'+encodeURIComponent('legacy:legacy_numbering:'+expectedId)+'/decisions',{headers,data:{...data,decision:'approved'}}).catch(()=>null)
  const v=await r?.json().catch(()=>null)
  console.log('DEV137_OBSOLETE_REVIEW',r?.status(),v?.code??v?.error?.code,v?.request?.status)
  const after=await status()
  assert.equal(r?.status(),200)
  assert.equal(v.request.status,'approved')
  assert.equal(v.request.entityId,initial.entityId)
  assert.equal(after,null)
 }
}
