import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
export async function select(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,base=origin+'/api/pdm/'
 const read=async r=>{const v=await r.json();if(!r.ok())console.log('DEV137_INHERIT_ERROR',r.status(),v.error?.code);assert.ok(r.ok());return v}
 const get=async u=>read(await api.get(u))
 const work=id=>base+'part-change-works/'+id
 const prior=work('a9659fcb-7f97-4857-99ff-97eee9c9e67b')
 const target=work('59473397-25e8-44d4-af70-2107d8882306')
 const check=async()=>assert.equal((await get(prior)).data.payload.materialLabel,'SUS430')
 async function edit(url,next,submit=false){
  const first=await get(url)
  const {data:d}=first
  console.log('DEV137_PREFILL',d.identity.code,d.payload.materialLabel,d.lifecycleIntent)
  assert.equal(d.identity.code,submit?'A0140-P05':'A0140-P01')
  assert.ok(['SUS316',next].includes(d.payload.materialLabel))
  assert.equal(d.lifecycleIntent,'edit')
  const lease=base+'edit-sessions/part/'+d.workId
  const token=randomUUID()
  const {data:lock}=await read(await api.post(lease,{headers:{origin,'x-pdm-edit-token':token},data:{}}))
  assert.ok(lock.owned)
  const proof={origin,'x-pdm-edit-token':token,'x-pdm-edit-generation':String(lock.generation)}
  const headers=p=>({...proof,'if-match':String(p.data.rowVersion),'idempotency-key':randomUUID(),'x-pdm-workbench-contract':p.meta.contractToken})
  try{
   if(d.payload.materialLabel!==next)await read(await api.patch(url,{headers:headers(first),data:{...d.payload,materialLabel:next}}))
   const after=await get(url)
   assert.equal(after.data.payload.materialLabel,next)
   if(submit){
    await check()
    const result=await read(await api.post(url+'/submit',{headers:headers(after),data:{}}))
    console.log('DEV137_INHERIT_REVIEW',result.data.requestId)
   }
  }finally{if((await get(lease)).data.editor)assert.ok((await api.delete(lease,{headers:proof})).ok())}
 }
 await edit(prior,'SUS430')
 await edit(target,'SUS321',true)
 await check()
}
