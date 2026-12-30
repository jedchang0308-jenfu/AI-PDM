import assert from 'node:assert/strict'

// Operator-created research submissions only. No arbitrary target, batch or decision input.
const scenarios={
 '--approve-seventh':{id:'dd6a00c5-e81a-4bd2-91b5-bf86338ddb53',work:'c75da133-c9a7-477e-9bd6-bb3df3c6f0da',number:'A0101-M01',decision:'approve',parts:[2,3],formal:true},
 '--return-seventh':{id:'56a1bbcb-62e4-4c3d-98f6-6103cf2f1019',work:'c75da133-c9a7-477e-9bd6-bb3df3c6f0da',number:'A0101-M01',decision:'return_for_correction',parts:[2,3],formal:true},
 '--approve-inherit':{id:'ff11ee2b-e72a-449a-97c7-d6e9a62cdcd6',work:'59473397-25e8-44d4-af70-2107d8882306',number:'A0140-P05',decision:'approve',part:true},
 '--approve-batch':{id:'71d131eb-34b4-4d91-bf13-95a4418432e6',work:'179448e6-708e-4619-b579-f6844af2a9c6',number:'A0136-M01',decision:'approve',parts:[1,2,5,8,9],formal:true},
 '--approve-sixth':{id:'bb621208-18c0-4180-b6b5-1a9356eebd86',work:'6add2d6f-ff80-4b04-b147-677dae8f56af',number:'A0101-M01',decision:'approve',parts:[8],formal:true},
 '--approve-fifth':{id:'bce71a3b-e128-4f5b-9c45-7a3029441b45',work:'7b5ee542-3e32-4e27-a380-692549cc5e8d',number:'A0101-M01',decision:'approve',parts:[1,2,5],formal:true,compatible:true},
 '--return-fourth':{id:'6f537cc9-2eb0-4999-a508-642f8a9f6cfa',work:'38cadbe8-169d-424e-9380-fab46e688866',number:'A0101-M01',decision:'return_for_correction',parts:[5,6,7],formal:true,report:true},
 '--approve-fourth':{id:'e8773b1c-1152-44fb-bbd2-5ef8f074a00f',work:'38cadbe8-169d-424e-9380-fab46e688866',number:'A0101-M01',decision:'approve',parts:[5,6,7],formal:true,report:true},
 '--return-third':{id:'8e50da5b-0cd4-4d97-bbb7-8b48bb9352b9',work:'96c2c7ce-05fa-42dc-a4d7-66bc08988aed',number:'A0101-M01',decision:'return_for_correction',parts:[2,5],formal:true,transfer:true},
 '--approve-third':{id:'0cc80602-d68c-4087-ae2a-c859dbc4f136',work:'96c2c7ce-05fa-42dc-a4d7-66bc08988aed',number:'A0101-M01',decision:'approve',parts:[2,5],formal:true,transfer:true},
 '--approve-source':{id:'dbce6bba-a58b-45ee-9360-2b7b0735a116',work:'5f05676b-939f-4d5a-87ca-adea2031014d',number:'A0101-P01',decision:'approve',part:true},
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
 const proof=mode==='--approve-inherit'||mode==='--approve-seventh'
 const r=await ctx.request.get(proof?url+'?includePrimary=true':url,{maxRedirects:0})
 console.log('DEV137_REVIEW_PREFLIGHT',r.status())
 assert.equal(r.status(),200,'DEV137_REVIEW_PREFLIGHT')
 const {data,meta}=await r.json()
 assert.equal(data.requestId,id)
 if(mode==='--approve-seventh'){
  assert.equal(data.initialTarget.targetKey,data.primaryTargetKey)
  assert.equal(data.initialTarget.workspace.recognition,null)
  console.log('DEV137_STALE_REVIEW_EXCLUDED')
 }
 assert.equal(data.workId,work)
 const part=scenarios[mode].part
 assert.equal(data.requestKind,part?'part_change':'drawing_revision')
 assert.equal(data.lifecycle?.intent,scenarios[mode].formal?'production_release':'edit')
 const linked=data.targets.slice(1).map(t=>[t.entityType,t.number]).sort()
 console.log('DEV137_LINKED_TARGETS',JSON.stringify(linked))
 if(part){
  assert.ok(data.targets.every(t=>t.number.startsWith(number.split('-')[0]+'-')))
  if(mode==='--approve-inherit'){
   const primary=data.targets.find(t=>t.targetKey===data.primaryTargetKey)
   const fields=o=>Object.keys(o).filter(k=>JSON.stringify(o[k])?.includes('SUS321'))
   console.log('DEV137_REVIEW_VALUES',fields(data),fields(data.initialTarget??{}))
   assert.equal(data.initialTarget.targetKey,data.primaryTargetKey);assert.ok(JSON.stringify(data.initialTarget).includes('SUS321'))
   assert.ok(!JSON.stringify(primary).includes('SUS430'))
  }
  assert.deepEqual(data.targets.filter(t=>t.scope==='submitted').map(t=>t.number),[number])
 }else if(scenarios[mode].parts){
  const root=number.split('-')[0]
  const targets=data.targets.filter(t=>t.scope==='submitted'&&t.entityType==='part').map(t=>t.number).sort()
  console.log('DEV137_SUBMITTED_TARGETS',JSON.stringify(targets),data.changes?.length)
  assert.deepEqual(targets,scenarios[mode].parts.map(i=>root+'-P0'+i))
  assert.ok(data.targets.every(t=>t.number.startsWith(root+'-')))
  assert.ok(data.changes?.length&&data.interaction.canApprove)
  if(mode==='--approve-seventh'||mode==='--return-seventh')assert.deepEqual([...data.changes].sort(),['A0101-P03　材質 空白 → SUS316','A0101-P03　顏色 空白 → BLACK','A0101-P02　材質 SUS304 → SUS321','A0101-P02　顏色 空白 → BLACK'].sort())
  if(mode==='--approve-batch')assert.deepEqual([...data.changes].sort(),['A0136-P03 → A0136-P08','A0136-P04 → A0136-P09','A0136-P02　個別備註 空白 → DEV137 整案 3','A0136-P01　個別備註 空白 → DEV137 整案 2','A0136-P05　個別備註 空白 → DEV137 整案 4','A0136-P08　首次發行','A0136-P09　首次發行'].sort())
  if(mode==='--approve-sixth')assert.ok(data.changes.join(' ').includes('A0101-P05 → A0101-P08'))
  if(scenarios[mode].compatible){
   assert.equal(data.changes.length,4)
   for(const value of ['相容修正件','PASSIVATION','BLACK → 空白','移除 DEV137-A0101-P05-report.pdf'])assert.ok(data.changes.join(' ').includes(value))
   const files=await ctx.request.get(origin+'/api/parts/A0101-P05/attachments')
   assert.equal(files.status(),200)
   assert.ok((await files.json()).attachments.some(f=>f.fileName==='DEV137-A0101-P05-report.pdf'))
   console.log('DEV137_REPORT_BEFORE_APPROVAL_PASS')
  }
  if(scenarios[mode].report){
   const changes=data.changes.join(' ')
   for(const value of ['DEV137 參考件','A0101-R01','DEV137-A0101-P05-report.pdf','A0101-P02 → A0101-P06','A0101-P01 → A0101-P07'])assert.ok(changes.includes(value))
   assert.ok(!changes.includes('暫名')&&!changes.includes('材質'))
   console.log('DEV137_REVIEW_REPORT_PASS')
  }
  if(scenarios[mode].transfer){
   const changes=data.changes.join(' ')
   console.log('DEV137_TRANSFER_REVIEW',JSON.stringify(data.changes).slice(0,200))
   for(const v of ['A0101-P02','DEV137 交接 P02','SUS304','來源正式值已變更'])assert.ok(changes.includes(v))
  }
 }else
 assert.deepEqual(linked,decision==='approve'?(number==='A0136-M01'?['01','02','03','04','05']:['01','02','03']).map(i=>['part',number.split('-')[0]+'-P'+i]):[])
 const primary=data.targets.find(t=>t.targetKey===data.primaryTargetKey)
 assert.ok(primary)
 assert.equal(primary.number,number)
 assert.equal(primary.entityType,part?'part':'drawing')
 assert.ok(primary.identity.name?.startsWith('DEV137'))
 assert.ok(!data.jointBom&&data.readonly&&data.interaction.canMutateContent===false)
 assert.ok(data.actions.some(a=>a.key===decision))
 if(decision==='approve'&&!part)assert.equal(primary.fileCount,4)
 assert.ok(meta.contractToken&&Number.isSafeInteger(data.rowVersion))
 const out=await ctx.request.post(url+'/decisions',{maxRedirects:0,headers:{origin,
  'if-match':String(data.rowVersion),'x-pdm-workbench-contract':meta.contractToken,
  'idempotency-key':mode==='--return-seventh'?'a4a06fb3-9e07-4d28-9101-b1bc04e3b542':id},data:{decision}}).catch(()=>null)
 const after=await ctx.request.get(url,{maxRedirects:0})
 console.log('DEV137_REVIEW_RESULT',number,decision,out?.status(),after.status())
 assert.equal(out?.status(),200)
 assert.equal((await out.json()).data.acknowledged,true)
 assert.equal(after.status(),404)
}
