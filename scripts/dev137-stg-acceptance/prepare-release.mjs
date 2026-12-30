import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {checkLinkedParts} from './linked-parts.mjs'

const hashes={
 SLDDRW:'4E39CE88825AE14948353B79455DAA2BC35C8B97F1C5706810F1AD926C301D09',
 SLDPRT:'695ECCCD9F4A6425FAEF1196B319579A8A5011DE26D655BAA0509A4F61BFC3E2',
 pdf:'82CA40E3583184CF54A071B7E317F306547E86A468949D50C9A8CA471C90B4A0',
 DWG:'94E1B392C711B1D4486977E80FD466EA7932CC95538BD0AE2645789C8F67A38C'
}

async function packet(r,step){
 const j=await r.json().catch(()=>null)
 if(!r.ok()||!j){
  console.log('DEV137_RELEASE_ERROR',step,r.status(),j?.error?.code??j?.code)
  throw Error('DEV137_RELEASE_'+step)
 }
 return j
}
export async function prepareRelease(context,origin,first=false,count=3){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const files=[]
 for(const [ext,hash] of Object.entries(hashes)){
  const buffer=await readFile(new URL('../../output/qa/dev-074-pdm-complete-lifecycle-ui/DEV074-RERUN11-20260815T202354+0800/input/D-0007-MA1.'+ext,import.meta.url))
  assert.equal(createHash('sha256').update(buffer).digest('hex').toUpperCase(),hash)
  files.push({name:'DEV137-RELEASE.'+ext,mimeType:ext==='pdf'?'application/pdf':'application/octet-stream',buffer})
 }
 const fixture=first==='baseline'?{drawing:'A0101-M01',workId:'e34df268-d8a6-409b-a185-2380f4d975c6'}:first?await advance(context.request,origin,count,first):await checkLinkedParts(context,origin,count)
 const {workId,drawing}=fixture
 const api=context.request,base=origin+'/api/pdm/drawing-revision-works/'+workId
 if(first===7){const {data}=await packet(await api.get(base),'READ');assert.equal(data.identity.code,'A0101-M01');console.log('DEV137_SEVENTH',data.revision,data.files.length,data.jointRows?.length);return}
 const lease=origin+'/api/pdm/edit-sessions/drawing/'+workId
 const read=async()=>packet(await api.get(base),'READ')
 const headers={origin,'x-pdm-edit-token':randomUUID()}
 const lock=await packet(await api.post(lease,{headers,data:{}}),'LEASE')
 assert.equal(lock.data.owned,true)
 headers['x-pdm-edit-generation']=String(lock.data.generation)
 try{
  if(first!=='baseline')
  for(const file of files){
   const {data,meta}=await read()
   assert.equal(data.identity.code,drawing)
   assert.equal(data.workId,workId)
   await packet(await api.post(base+'/files',{headers:{...headers,'if-match':String(data.rowVersion),
    'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},multipart:{file}}),'UPLOAD')
   console.log('DEV137_RELEASE_FILE',file.name)
  }
  if(first>=2){
   const {data}=await read()
   console.log('DEV137_JOINT_ROWS',JSON.stringify(data.jointRows?.map(r=>[r.number,r.editable,!!r.workId,r.formalVersion])))
   if(first>=3){assert.ok(data.fileReadiness.ready&&data.revision===String(first));return}
   assert.deepEqual(data.jointRows.map(r=>r.number).sort(),numbers(count))
   assert.ok(data.fileReadiness.ready&&data.jointRows.every(r=>r.editable&&!r.workId))
   return
  }
  if(first){
   const {data,meta}=await read()
   assert.equal(data.identity.code,drawing)
   assert.equal(data.targetKind,'formal')
   assert.deepEqual(data.relatedParts.map(p=>p.code).sort(),numbers(count))
   assert.equal(data.files.length,4)
   const {pdmFileReadHref}=await import('../../src/lib/pdm-file-read-contract.ts')
   const remaining=new Set(Object.values(hashes))
   for(const f of data.files){
    const raw=await api.get(origin+pdmFileReadHref({fileAssetId:f.source_file_asset_id,context:'drawing_revision_work',contextId:workId,bindingId:f.id}))
    assert.equal(raw.status(),200)
    assert.ok(remaining.delete(createHash('sha256').update(await raw.body()).digest('hex').toUpperCase()))
   }
   console.log('DEV137_BASELINE_IDENTICAL')
   const impact=data.payload.changeImpact??{}
   assert.ok(!impact.replacement&&!impact.replacements?.length)
   const changeImpact={...impact,formState:'no_impact',fitState:'no_impact',functionState:'no_impact',note:'DEV137 STG 原四檔同版建立量產基準，無工程變更'}
   if(impact.outcome){
    for(const k of ['formState','fitState','functionState','note'])assert.equal(impact[k],changeImpact[k])
   }else await packet(await api.patch(base,{headers:{...headers,'if-match':String(data.rowVersion),'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},data:{...data.payload,changeImpact}}),'BASELINE')
   console.log('DEV137_BASELINE_SAVED')
  }
 }finally{
  assert.equal((await api.delete(lease,{headers})).status(),200)
 }
 const {data,meta}=await read()
 console.log('DEV137_RELEASE_READY',drawing,data.targetKind,data.fileReadiness.ready,data.relatedParts.length)
 assert.equal(data.fileReadiness.ready,true)
 assert.equal(data.relatedParts.length,count)
 const {data:b}=await packet(await api.post(base+'/submit?batch=check',{headers:{origin},data:{}}),'CHECK')
 assert.ok(b.basis&&b.rowVersion===data.rowVersion)
 assert.equal(b.formal,Boolean(first))
 if(b.formal){
  console.log('DEV137_RELEASE_MEMBERS',JSON.stringify(b.parts))
  assert.deepEqual([...b.parts].sort(),data.relatedParts.map(p=>p.code).sort())
  assert.deepEqual([...b.partIds].sort(),data.relatedParts.map(p=>p.id).sort())
 }
 const {data:submitted}=await packet(await api.post(base+'/submit?batch=submit',{headers:{origin,
  'x-pdm-submit-source':'saved-work','if-match':String(b.rowVersion),'x-pdm-workbench-contract':meta.contractToken,
  'x-drawing-check':b.basis,'idempotency-key':randomUUID()},data:{}}),'SUBMIT')
 assert.ok(submitted.requestId)
 console.log('DEV137_RELEASE_SUBMITTED',workId,drawing,submitted.requestId,b.formal,b.parts.length)
}

export async function advance(api,origin,count,version){
 const second=version>=2
 const root=(count===5&&version!==4)||(count===7&&version===3)?'A0136':'A0101'
 const drawing=root+'-M01'
 const list=async path=>{
  const {data}=await packet(await api.get(origin+'/api/'+path+'/workbench?query='+root+'&includePreviews=false&limit=100'),'LIST')
  const rows=data.groups.flatMap(g=>g.rows).filter(r=>r.code.startsWith(root+'-'))
  console.log('DEV137_ROWS',JSON.stringify(rows.map(r=>[r.code,r.layer,r.dataState,r.actions.map(a=>a.key)])))
  return rows
 }
 const parts=(await list('parts')).filter(r=>version<3||r.layer==='formal')
 assert.deepEqual(parts.map(p=>p.code).sort(),Array.from({length:count},(_,i)=>root+'-P0'+(i+1)))
 assert.ok(parts.every(p=>p.layer==='formal'&&p.dataState==='available'))
 const all=await list('numbering/drawings')
 const rows=second?all.filter(r=>r.layer==='production'):all
 assert.equal(rows.length,1)
 const [row]=rows
 assert.equal(row.code,drawing)
 assert.equal(row.layer,second?'production':'rd')
 const href=row.actions.find(a=>a.key==='advance')?.href
 const base=origin+'/api/pdm/drawings/'+encodeURIComponent(row.entityId)
 assert.ok(href&&origin+href===base+'/revision-targets?sourceRowKey='+encodeURIComponent(row.rowKey))
 const {data,meta}=await packet(await api.get(origin+href),'TARGETS')
 assert.equal(data.source.rowKey,row.rowKey)
 const target=data.candidates.find(c=>c.kind==='production')
 console.log('DEV137_TARGET',target?.enabled,target?.target?.label)
 assert.equal(String(target?.target?.label),String(Number(version)))
 assert.ok(target?.candidateToken&&target.enabled&&data.manualRule.enabled)
 const result=await packet(await api.post(base+'/revision-works',{headers:{origin,'if-match':String(data.source.rowVersion),
  'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},
  data:{sourceRowKey:row.rowKey,selectionMode:'recommended',candidateToken:target.candidateToken}}),'ADVANCE')
 assert.ok(result.data.workId)
 console.log('DEV137_ADVANCE',result.data.workId)
 return {workId:result.data.workId,drawing}
}

function numbers(count){return Array.from({length:count},(_,i)=>(count===5?'A0136':'A0101')+'-P0'+(i+1))}
