import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {pdmFileReadHref} from '../../src/lib/pdm-file-read-contract.ts'

export function fileAccessCheck(){
 let path
 return async function check(ctx,origin,seat,workId){
  assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
  assert.equal(workId,'cec92f9e-793c-49bb-9af2-88fedb037475')
  if(seat==='05'){
   const r=await ctx.request.get(origin+'/api/pdm/drawing-revision-works/'+workId)
   assert.equal(r.status(),200)
   const {data}=await r.json()
   const file=data.files.find(f=>[f.file_name,f.display_name].includes('DEV137-BLOCK2.SLDPRT'))
   assert.ok(file)
   path=pdmFileReadHref({fileAssetId:file.source_file_asset_id,context:'drawing_revision_work',contextId:workId,bindingId:file.id})
  }
  assert.ok(path)
  for(const preview of [false,true]){
   const r=await ctx.request.get(origin+path+(preview?'&preview=1':''),{maxRedirects:0})
   console.log('DEV137_ACCESS',seat,preview?'preview':'source',r.status())
   // cad_3d requires both drawing and model view even for a derivative.
   if(seat==='04'||seat==='03'){
    assert.equal(r.status(),seat==='04'?401:403)
   }else{
    assert.equal(r.status(),200)
    assert.equal(createHash('sha256').update(await r.body()).digest('hex'),preview?
     '3748187183ca1b147aa06f91b1c15faceb0001cf972eee7fd116d1b8244046ae':
     '28d92e6a90544fbfda8b31e68228eb01121960887b30e38a73167875244c6984')
   }
  }
 }
}
