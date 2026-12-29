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
export async function prepareRelease(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const files=[]
 for(const [ext,hash] of Object.entries(hashes)){
  const buffer=await readFile(new URL('../../output/qa/dev-074-pdm-complete-lifecycle-ui/DEV074-RERUN11-20260815T202354+0800/input/D-0007-MA1.'+ext,import.meta.url))
  assert.equal(createHash('sha256').update(buffer).digest('hex').toUpperCase(),hash)
  files.push({name:'DEV137-RELEASE.'+ext,mimeType:ext==='pdf'?'application/pdf':'application/octet-stream',buffer})
 }
 const fixture=await checkLinkedParts(context,origin)
 const {workId,drawing}=fixture
 const api=context.request,base=origin+'/api/pdm/drawing-revision-works/'+workId
 const lease=origin+'/api/pdm/edit-sessions/drawing/'+workId
 const read=async()=>packet(await api.get(base),'READ')
 const headers={origin,'x-pdm-edit-token':randomUUID()}
 const lock=await packet(await api.post(lease,{headers,data:{}}),'LEASE')
 assert.equal(lock.data.owned,true)
 headers['x-pdm-edit-generation']=String(lock.data.generation)
 try{
  for(const file of files){
   const {data,meta}=await read()
   assert.equal(data.identity.code,drawing)
   assert.equal(data.workId,workId)
   await packet(await api.post(base+'/files',{headers:{...headers,'if-match':String(data.rowVersion),
    'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},multipart:{file}}),'UPLOAD')
   console.log('DEV137_RELEASE_FILE',file.name)
  }
 }finally{
  assert.equal((await api.delete(lease,{headers})).status(),200)
 }
 const {data,meta}=await read()
 console.log('DEV137_RELEASE_READY',drawing,data.targetKind,data.fileReadiness.ready,data.relatedParts.length)
 assert.equal(data.fileReadiness.ready,true)
 assert.equal(data.relatedParts.length,3)
 const {data:b}=await packet(await api.post(base+'/submit?batch=check',{headers:{origin},data:{}}),'CHECK')
 assert.ok(b.basis&&b.rowVersion===data.rowVersion)
 if(b.formal)assert.equal(b.parts.length,3)
 const {data:submitted}=await packet(await api.post(base+'/submit?batch=submit',{headers:{origin,
  'x-pdm-submit-source':'saved-work','if-match':String(b.rowVersion),'x-pdm-workbench-contract':meta.contractToken,
  'x-drawing-check':b.basis,'idempotency-key':randomUUID()},data:{}}),'SUBMIT')
 assert.ok(submitted.requestId)
 console.log('DEV137_RELEASE_SUBMITTED',workId,drawing,submitted.requestId,b.formal,b.parts.length)
}
