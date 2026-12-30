import assert from 'node:assert/strict'

// Operator-created research submissions only. No arbitrary target, batch or decision input.
const scenarios={
 '--approve-research':{
  id:'55d4a0bc-ba19-460f-a0a2-4fb589f68333',work:'a9514707-ecbd-4b59-98a5-beae98f6d65e',
  number:'A0101-M01',decision:'approve'
 },
 '--return-research':{
  id:'ffd09f24-2d6d-4b51-a6c6-a4e2119ba317',work:'3f65fc9e-dc08-40c2-a31c-609999324321',
  number:'A0009-M01',decision:'return_for_correction'
 }
}
export async function checkDecision(ctx,origin,mode){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const {id,work,number,decision}=scenarios[mode]
 const url=origin+'/api/pdm/review-requests/'+id
 const r=await ctx.request.get(url,{maxRedirects:0})
 assert.equal(r.status(),200,'DEV137_REVIEW_PREFLIGHT')
 const {data,meta}=await r.json()
 assert.equal(data.requestId,id)
 assert.equal(data.workId,work)
 assert.equal(data.requestKind,'drawing_revision')
 assert.equal(data.lifecycle?.intent,'edit')
 const linked=data.targets.slice(1).map(t=>[t.entityType,t.number]).sort()
 console.log('DEV137_LINKED_TARGETS',JSON.stringify(linked))
 assert.deepEqual(linked,decision==='approve'?['01','02','03'].map(i=>['part','A0101-P'+i]):[])
 assert.equal(data.targets[0].number,number)
 assert.equal(data.targets[0].entityType,'drawing')
 assert.ok(data.targets[0].identity.name?.startsWith('DEV137'))
 assert.ok(!data.jointBom&&data.readonly&&data.interaction.canMutateContent===false)
 assert.ok(data.actions.some(a=>a.key===decision))
 if(decision==='approve')assert.equal(data.targets[0].fileCount,4)
 assert.ok(meta.contractToken&&Number.isSafeInteger(data.rowVersion))
 const out=await ctx.request.post(url+'/decisions',{maxRedirects:0,headers:{origin,
  'if-match':String(data.rowVersion),'x-pdm-workbench-contract':meta.contractToken,
  'idempotency-key':id},data:{decision}}).catch(()=>null)
 const after=await ctx.request.get(url,{maxRedirects:0})
 console.log('DEV137_REVIEW_RESULT',number,decision,out?.status(),after.status())
 assert.equal(out?.status(),200)
 assert.equal((await out.json()).data.acknowledged,true)
 assert.equal(after.status(),404)
}
