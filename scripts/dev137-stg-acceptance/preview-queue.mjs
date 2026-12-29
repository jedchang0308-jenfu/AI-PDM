import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {pdmFileReadHref} from '../../src/lib/pdm-file-read-contract.ts'
import {processFixture} from './personal-worker.mjs'

export async function checkPreviews(ctx,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const real=await readFile(new URL('../../output/qa/dev-074-pdm-complete-lifecycle-ui/DEV074-RERUN11-20260815T202354+0800/input/D-0007-MA1.SLDPRT',import.meta.url))
 const hash=b=>createHash('sha256').update(b).digest('hex')
 assert.equal(hash(real),'695ecccd9f4a6425faef1196b319579a8a5011de26d655baa0509a4f61bfc3e2')
 const api=ctx.request,items=[]
 const failed=async r=>{
  const result=await r.json()
  assert.equal(r.status(),409)
  assert.equal(r.headers()['x-pdm-preview-state'],'failed')
  assert.equal(result.error.code,'PREVIEW_FAILED')
  assert.equal(result.error.retryable,false)
 }
 const prior='c2cd7ffe-59b5-464d-b7ee-e6b85a5389b9'
 const previous=await api.get(origin+'/api/pdm/drawing-revision-works/'+prior)
 assert.equal(previous.status(),200)
 const [old]=(await previous.json()).data.files
 const priorPath=origin+pdmFileReadHref({fileAssetId:old.source_file_asset_id,context:'drawing_revision_work',contextId:prior,bindingId:old.id})
 await failed(await api.get(priorPath+'&preview=1'))
 console.log('DEV137_PRIOR_FAILURE_STABLE',prior)
 for(const buffer of [real,Buffer.from('DEV137 deliberately truncated CAD test fixture')]){
  const created=await api.post(origin+'/api/numbering/records',{headers:{origin,'idempotency-key':randomUUID()},
   data:{coreName:'DEV137 STG preview '+randomUUID(),itemKind:'manufactured',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'}})
  assert.equal(created.status(),201)
  const {drawingWork:w}=await created.json()
  const base=origin+'/api/pdm/drawing-revision-works/'+w.workId,lease=origin+'/api/pdm/edit-sessions/drawing/'+w.workId
  const headers={origin,'x-pdm-edit-token':randomUUID()}
  const {data:lock}=await (await api.post(lease,{headers,data:{}})).json()
  assert.equal(lock.owned,true)
  headers['x-pdm-edit-generation']=String(lock.generation)
  try{
   const {data,meta}=await (await api.get(base)).json()
   const r=await api.post(base+'/files',{headers:{...headers,'if-match':String(data.rowVersion),
    'x-pdm-workbench-contract':meta.contractToken,'idempotency-key':randomUUID()},
    multipart:{file:{name:'DEV137-PREVIEW.SLDPRT',mimeType:'application/octet-stream',buffer}}})
   assert.ok(r.ok())
  }finally{assert.equal((await api.delete(lease,{headers})).status(),200)}
  const {data}=await (await api.get(base)).json()
  const [f]=data.files
  const path=origin+pdmFileReadHref({fileAssetId:f.source_file_asset_id,context:'drawing_revision_work',contextId:w.workId,bindingId:f.id})
  assert.equal(hash(await (await api.get(path)).body()),hash(buffer))
  const get=()=>api.get(path+'&preview=1',{maxRedirects:0})
  const before=await get()
  const state=before.status()===200?'reuse':(await before.json()).error?.jobStatus
  console.log('DEV137_PREVIEW_BEFORE',w.workId,before.status(),state)
  if(buffer!==real||state!=='reuse')assert.equal(state,'queued')
  items.push({get,real:buffer===real,state})
 }
 await processFixture(ctx,origin,'preview')
 for(const item of items){
  for(let i=0;i<2;i++){
   const r=await item.get()
   if(item.real){
    assert.equal(r.status(),200)
    const png=await r.body()
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
    console.log('DEV137_PREVIEW_PNG',hash(png),png.readUInt32BE(16),png.readUInt32BE(20))
   }else{
    await failed(r)
    console.log('DEV137_PREVIEW_FAILED_NONRETRYABLE',i)
   }
  }
 }
 await failed(await api.get(priorPath+'&preview=1'))
}
