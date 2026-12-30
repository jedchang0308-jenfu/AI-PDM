import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function history(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,base=origin+'/api/'
 const get=async u=>{const r=await api.get(base+u);assert.equal(r.status(),200);return (await r.json()).data}
 const rows=(await get('parts/workbench?query=A0140&limit=100&includePreviews=false')).groups.flatMap(g=>g.rows)
 const target=rows.find(r=>r.code==='A0140-P05'&&r.layer==='formal')
 const info=await get('parts/workbench/'+encodeURIComponent(target.rowKey))
 assert.equal(info.presentation.recognition.partAttributes.find(a=>a.key==='material')?.value,'SUS321')
 const old=await get('pdm/part-change-works/a9659fcb-7f97-4857-99ff-97eee9c9e67b')
 assert.equal(old.payload.materialLabel,'SUS430')
 console.log('DEV137_INHERIT_READBACK_PASS')
 const path='numbering/drawings/workbench'
 const drawings=(await get(path+'?query=A0101&limit=100&includePreviews=false')).groups.flatMap(g=>g.rows)
 const current=drawings.find(r=>r.code==='A0101-M01'&&r.layer==='production'&&r.dataState==='available')
 const url=path+'/'+encodeURIComponent(current.rowKey)
 const history=(await get(url)).presentation.history
 console.log('DEV137_HISTORY_FIELDS',Object.keys(history[0]).join(','))
 for(const label of ['4','5']){
  const entry=history.find(h=>h.revision===label)
  console.log('DEV137_HISTORY_LABEL',label,entry.layerLabel,entry.drawingId===current.entityId)
  assert.ok(entry.id&&entry.drawingId===current.entityId);assert.equal(entry.layerLabel,'正式版')
  const r=await api.post(base+'numbering/recognition-sessions',{headers:{origin,'idempotency-key':randomUUID()},data:{sourceContextType:'drawing_revision',sourceContextId:entry.id}})
  const v=await r.json()
  console.log('DEV137_HISTORY_DENIAL',label,r.status(),v.error?.code??v.code)
  assert.equal(r.status(),409)
  assert.equal(v.error?.code??v.code,'WORKBENCH_EDIT_LOCK_REQUIRED')
 }
 assert.deepEqual((await get(url)).presentation.history,history)
}
