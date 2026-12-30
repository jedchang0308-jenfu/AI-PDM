import assert from 'node:assert/strict'

// Operator-created research submissions only. No arbitrary target, batch or decision input.
const scenarios={
 '--approve-three-second':{id:'de5a7272-5a42-43c7-a5b2-9b8afe02d85e',work:'dd2ea386-b2e5-422e-8cb4-3fe55bededbd',number:'A0101-M01',decision:'approve',formal:true,parts:[1,2,4]},
 '--return-five-second':{id:'b96afaf0-5235-4d26-9831-99ffd18fb144',work:'1e857931-4023-4ae7-ba2d-c3f24b174ea5',number:'A0136-M01',decision:'return_for_correction',formal:true,parts:[3,4,5,6,7]},
 '--approve-cancel-second':{id:'84a752b8-73a2-43d6-a6f0-80c9dcf2e66e',work:'1e857931-4023-4ae7-ba2d-c3f24b174ea5',number:'A0136-M01',decision:'approve',formal:true,parts:[3,4,5,6]},
 '--return-again-second':{id:'1a651848-57c5-418a-932b-7fa091d4f78d',work:'1e857931-4023-4ae7-ba2d-c3f24b174ea5',number:'A0136-M01',decision:'return_for_correction',formal:true,parts:[3,4,5,6,7]},
 '--approve-five-first':{id:'86e85cd8-9f82-4a0a-9272-fb5db7b401c3',work:'6d65bb3a-bbbb-408a-92c2-985644c71bed',number:'A0136-M01',decision:'approve',formal:true},
 '--approve-first':{id:'3d7a4365-7bf8-4418-91b4-83431ba1cc92',work:'e34df268-d8a6-409b-a185-2380f4d975c6',number:'A0101-M01',decision:'approve',formal:true},
 '--approve-five':{id:'954a97dc-e3ea-4fa0-9cdd-cc6401d61070',work:'d8f12891-5849-46a5-ac74-d0230c36a290',number:'A0136-M01',decision:'approve'},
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
 let {id,work,number,decision}=scenarios[mode]
 const url=origin+'/api/pdm/review-requests/'+id
 const r=await ctx.request.get(url,{maxRedirects:0})
 console.log('DEV137_REVIEW_PREFLIGHT',r.status())
 assert.equal(r.status(),200,'DEV137_REVIEW_PREFLIGHT')
 const {data,meta}=await r.json()
 assert.equal(data.requestId,id)
 assert.equal(data.workId,work)
 assert.equal(data.requestKind,'drawing_revision')
 assert.equal(data.lifecycle?.intent,scenarios[mode].formal?'production_release':'edit')
 const linked=data.targets.slice(1).map(t=>[t.entityType,t.number]).sort()
 console.log('DEV137_LINKED_TARGETS',JSON.stringify(linked))
 if(scenarios[mode].parts){
  const root=number.split('-')[0]
  const targets=data.targets.filter(t=>t.scope==='submitted'&&t.entityType==='part').map(t=>t.number).sort()
  console.log('DEV137_SUBMITTED_TARGETS',JSON.stringify(targets),data.changes?.length)
  assert.deepEqual(targets,scenarios[mode].parts.map(i=>root+'-P0'+i))
  assert.ok(data.targets.every(t=>t.number.startsWith(root+'-')))
  assert.ok(data.changes?.length&&data.interaction.canApprove)
 }else
 assert.deepEqual(linked,decision==='approve'?(number==='A0136-M01'?['01','02','03','04','05']:['01','02','03']).map(i=>['part',number.split('-')[0]+'-P'+i]):[])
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
