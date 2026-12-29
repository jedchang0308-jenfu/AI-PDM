import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

export async function checkExpiry(context,origin,workId){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,url=origin+'/api/pdm/edit-sessions/part/'+workId
 const work=origin+'/api/pdm/part-change-works/'+workId
 const read=async path=>{
  const r=await api.get(path)
  assert.equal(r.status(),200)
  return r.json()
 }
 const acquire=async()=>{
  const headers={origin,'x-pdm-edit-token':randomUUID()}
  const r=await api.post(url,{headers,data:{}})
  assert.equal(r.status(),200)
  const {data}=await r.json()
  assert.equal(data.owned,true)
  return {...headers,'x-pdm-edit-generation':String(data.generation)}
 }
 const before=await read(work)
 const old=await acquire()
 console.log('DEV137_EXPIRY_WAIT')
 await delay(93000)
 assert.equal((await read(url)).data.editor,null,'DEV137_LEASE_EXPIRED')
 const next=await acquire()
 try{
  assert.ok(Number(next['x-pdm-edit-generation'])>Number(old['x-pdm-edit-generation']))
  const renew=await api.patch(url,{headers:old,data:{}})
  assert.equal(renew.status(),409)
  const stale=await api.patch(work,{headers:{...old,'if-match':String(before.data.rowVersion),
   'x-pdm-workbench-contract':before.meta.contractToken,'idempotency-key':randomUUID()},
   data:{...before.data.payload,colorLabel:'STALE'}})
  assert.equal(stale.status(),409)
  assert.equal((await stale.json()).error.code,'WORKBENCH_EDIT_LOCK_REQUIRED')
  const release=await api.delete(url,{headers:old})
  assert.equal(release.status(),200)
  const current=await api.get(url,{headers:next})
  assert.equal((await current.json()).data.owned,true)
  const after=await read(work)
  assert.equal(after.data.rowVersion,before.data.rowVersion)
  assert.deepEqual(after.data.payload,before.data.payload)
 }finally{
  assert.equal((await api.delete(url,{headers:next})).status(),200)
  assert.equal((await read(url)).data.editor,null)
 }
 console.log('DEV137_EXPIRY_PASS',workId)
}
