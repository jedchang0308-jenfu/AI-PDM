import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function select(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const api=context.request,url=origin+'/api/pdm/drawing-revision-works/c75da133-c9a7-477e-9bd6-bb3df3c6f0da'
 const packet=async r=>{const v=await r.json();if(!r.ok())console.log('DEV137_ERROR',r.status(),v.error?.code);assert.ok(r.ok());return v}
 const {data,meta}=await packet(await api.get(url))
 assert.equal(data.identity.code,'A0101-M01')
 assert.equal(data.revision,'7')
 assert.equal(data.payload.changeImpact.note,'DEV137 進版整批修改 P02、P03')
 const {data:b}=await packet(await api.post(url+'/submit?batch=check',{headers:{origin},data:{}}))
 console.log('DEV137_SEVENTH',JSON.stringify(b.summary),b.parts)
 assert.deepEqual([...b.parts].sort(),['A0101-P02','A0101-P03'])
 for(const value of ['SUS321','SUS316'])assert.ok(b.summary.join(' ').includes(value))
 const result=await packet(await api.post(url+'/submit?batch=submit',{headers:{origin,'idempotency-key':randomUUID(),'if-match':String(b.rowVersion),'x-pdm-workbench-contract':meta.contractToken,'x-pdm-submit-source':'saved-work','x-drawing-check':b.basis},data:{}}))
 console.log('DEV137_SEVENTH_SUBMITTED',result.data.requestId)
}
