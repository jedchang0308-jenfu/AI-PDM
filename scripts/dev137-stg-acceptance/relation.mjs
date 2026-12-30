import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function select(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,base=origin+'/api/pdm/'
 const read=async r=>{const v=await r.json();if(!r.ok())console.log('DEV137_LINK_ERROR',r.status(),v.error?.code??v.code);assert.ok(r.ok());return v}
 const get=async u=>read(await api.get(u))
 const cmd=(m,v)=>({origin,'idempotency-key':randomUUID(),'if-match':String(v),'x-pdm-workbench-contract':m.contractToken})
 for(const code of ['A0101-P05','A0101-P08']){
  const v=await get(origin+'/api/numbering/search?entityType=part_number&limit=12&query='+code)
  assert.ok(v.results.some(a=>a.displayCode===code))
  console.log('DEV137_PICKABLE',code)
 }
 const number='A0140-P04'
 const url=origin+'/api/parts/workbench'
 const list=(await get(url+'?query='+number+'&limit=100&includePreviews=false')).data.groups.flatMap(g=>g.rows).filter(r=>r.code===number)
 const row=list.find(r=>r.layer==='formal')
 const {data,meta}=await get(url+'/'+encodeURIComponent(row.rowKey))
 assert.equal(data.row.code,number)
 const partId=row.entityId
 const action=list.find(r=>r.layer==='work')?.actions.find(a=>a.href?.includes('workId='))
 const id=action?new URL(action.href,origin).searchParams.get('workId'):(await read(await api.post(base+'parts/'+partId+'/change-works',{headers:cmd(meta,row.rowVersion),data:{}}))).data.workId
 console.log('DEV137_PRELINK_WORK',id)
 const part=base+'part-change-works/'+id
 const lease=base+'edit-sessions/part/'+id
 const token=randomUUID()
 const {data:lock}=await read(await api.post(lease,{headers:{origin,'x-pdm-edit-token':token},data:{}}))
 assert.ok(lock.owned)
 const proof={'x-pdm-edit-token':token,'x-pdm-edit-generation':String(lock.generation)}
 try{
  const w=await get(part)
  assert.equal(w.data.entityId,partId)
  if(!w.data.payload.materialLabel){
   const fields=['partName','itemKind','customSpecification','isUniversal','materialCode','materialLabel','colorCode','colorLabel','surfaceTreatment','variantNote']
   const attrs=Object.fromEntries(fields.map(k=>[k,w.data.payload[k]]))
   await read(await api.patch(part,{headers:{...cmd(w.meta,w.data.rowVersion),...proof},data:{...attrs,materialLabel:'SUS430'}}))
  }
  assert.equal((await get(part)).data.payload.materialLabel,'SUS430')
  const matrixUrl=base+'relations/'+data.presentation.relationMatrix.rootId+'/matrix'
  const matrix=()=>get(matrixUrl+'?surface=work&workId='+id)
  for(const relationType of ['manufacturing_basis',null,'reference']){
   const m=await matrix()
   assert.equal(m.data.rootCode,'A0140')
   const drawingNumberId=m.data.drawings.find(d=>d.number==='A0140-M01').id
   const match=c=>c.partNumberId===partId&&c.drawingNumberId===drawingNumberId
   if((m.data.cells.find(match)?.relationType??null)!==relationType){
    await read(await api.patch(matrixUrl,{headers:cmd(m.meta,'"'+m.data.matrixEtag+'"'),data:{sourcePartWorkId:id,changes:[{drawingNumberId,partNumberId:partId,relationType}],partEditors:{[partId]:{workId:id,proof:{token,generation:lock.generation}}}}}))
   }
   assert.equal((await matrix()).data.cells.find(match)?.relationType??null,relationType)
   assert.equal((await get(part)).data.payload.materialLabel,'SUS430')
   console.log('DEV137_MATERIAL_PRESERVED',relationType)
  }
 }finally{assert.ok((await api.delete(lease,{headers:{origin,...proof}})).ok())}
}
