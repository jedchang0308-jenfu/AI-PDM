import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

export async function checkHandoff(owner,peer,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const id='0c74aa43-b007-4804-b86c-a293df9fed7b'
 const url=origin+'/api/pdm/edit-sessions/part/'+id
 const work=origin+'/api/pdm/part-change-works/'+id
 async function read(ctx){
  const r=await ctx.request.get(work)
  assert.equal(r.status(),200,'DEV137_HANDOFF_READ_'+r.status())
  const {data}=await r.json()
  assert.ok(data.rowVersion>0)
  return data.rowVersion
 }
 async function lease(ctx,expected,run){
  const headers={origin,'x-pdm-edit-token':randomUUID()+randomUUID()}
  const r=await ctx.request.post(url,{headers,data:{}})
  assert.equal(r.status(),200,'DEV137_HANDOFF_LEASE_'+r.status())
  const {data}=await r.json()
  try{
   assert.equal(data.owned,expected)
   if(!expected)assert.ok(data.editor)
   await run()
  }finally{
   if(data.owned){
    const out=await ctx.request.delete(url,{headers:{...headers,'x-pdm-edit-generation':String(data.generation)}})
    assert.equal(out.status(),200)
   }
  }
 }
 const version=await read(owner)
 await lease(owner,true,()=>lease(peer,false,async()=>{}))
 await lease(peer,true,async()=>{
  assert.equal(await read(peer),version)
  await lease(owner,false,async()=>{})
 })
 const after=await owner.request.get(url)
 assert.equal(after.status(),200)
 assert.equal((await after.json()).data.editor,null)
 console.log('DEV137_HANDOFF_PASS',id,version)
}
