import {verifyDev137Baseline} from './baseline/dev026-pdm137-staging.mjs'
import { chromium } from 'playwright'
import {mkdir,rmdir} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {googleEmployeeLogin,portalSessionHooks} from './baseline/dev026-account.mjs'
const seatsByMode=new Map([
 ['--baseline-release',['05']],
 ['--second-three',['05']],
 ['--second-five',['05']],
 ['--resubmit-five',['05']],
 ['--cancel-five',['05']],
 ['--submit-three',['05']],
 ['--submit-five',['05']],
 ['--replace-three',['05']],
 ['--replace-five',['05']],
 ['--clear-suggestion',['05']],
 ['--ui-atomic',['05']],
 ['--submit-seventh',['05']],
 ['--inherit',['05']],
 ['--relation',['05']],
 ['--two-drawings',['05']],
 ['--compare',['01']],
 ['--approve-inherit',['02']],
 ['--return-seventh',['02']],
 ['--approve-seventh',['02']],
 ['--obsolete-request',['01']],
 ['--obsolete-review',['02']],
 ['--picker',['05']],
 ['--obsolete-state',['05']],
 ['--released',['01']],
 ['--before-source',['05']],['--after-source',['05']],['--new-prefill',['05']],['--report-peer',['01']],['--report-submit',['05']],['--report',['05']],['--compatible',['05']],['--bom-approve',['02']],['--bom-impact-reader',['03']],['--bom-impact',['05']],['--bom-read',['05']],['--bom-prepare',['05']],['--replace-sixth',['05']],['--submit-sixth',['05']],['--selection',['05']],['--reapply-peer',['01']],['--reapply',['05']],['--batch-third',['05']],['--batch-hold',['05']],['--batch-send',['05']],['--seventh',['05']],['--sixth',['05']],['--fifth',['05']],['--fourth',['05']],['--third',['05']],['--atomic',['05']],
 ['--first-five',['05']],
 ['--prepare-five',['05']],
 ['--first-release',['05']],
 ['--approve-five-first',['02']],
 ['--approve-three-second',['02']],
 ['--return-again-second',['02']],
 ['--approve-cancel-second',['02']],
 ['--return-five-second',['02']],
 ['--approve-third',['02']],['--approve-batch',['02']],['--approve-sixth',['02']],['--approve-fifth',['02']],['--approve-fourth',['02']],['--return-fourth',['02']],['--return-third',['02']],['--approve-source',['02']],['--approve-first',['02']],
 ['--approve-five',['02']],
 ['--approve-research',['02']],
 ['--return-research',['02']],
 ['--raw-note',['05']],
 ['--preview-queue',['05']],
 ['--material-conflict',['05']],['--history',['05']],['--source-change',['05']],
 ['--batch-failure',['05']],
 ['--file-access',['05','03','04']],
 ['--pending-review',['02','01']],
 ['--prepare-release',['05']],
 ['--check-exit',['05']],
 ['--stop-rerun',['05']],
 ['--transfer',['01','05']],['--part-handoff',['01','05']],
 ['--pdf-first',['05']],
 ['--cad-first',['01']],
 ['--integrated',['01','05']]
])
const mode=process.argv[2]??'--integrated'
if(process.argv.length>3||!seatsByMode.has(mode))throw Error('DEV137_MODE_INVALID')
if(process.stdin.isTTY)process.stdin.setRawMode(true)
process.stdin.setEncoding('utf8')
let pairs=await new Promise(resolve=>{let s='';process.stdin.on('data',function input(c){s+=c;if(/[\r\n]/.test(s)){process.stdin.off('data',input);process.stdin.pause();resolve(JSON.parse(s.trim()))}});console.log('READY137')})
const root=join(homedir(),'.jenfu-dev026'),pdm='https://ai-pdm-stg-1055054506544.asia-east1.run.app',site='https://jenfu-platform-stg-1055054506544.asia-east1.run.app'

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

async function uploadModel(ctx,workId,token,generation){
 const {randomUUID,createHash}=await import('node:crypto')
 const {readFile}=await import('node:fs/promises')
 const buffer=await readFile(new URL('./fixtures/DEV137-BLOCK2.SLDPRT',import.meta.url))
 const base=pdm+'/api/pdm/drawing-revision-works/'+workId
 const current=await ctx.request.get(base);if(!current.ok())throw Error('DEV137_READ_FAILED')
 const {data,meta}=await current.json()
 const result=await ctx.request.post(base+'/files',{headers:{origin:pdm,'if-match':String(data.rowVersion),'x-pdm-workbench-contract':meta.contractToken,'x-pdm-edit-token':token,'x-pdm-edit-generation':String(generation),'idempotency-key':randomUUID()},multipart:{file:{name:'DEV137-CONCURRENT.SLDPRT',mimeType:'application/octet-stream',buffer}}})
 if(!result.ok())throw Error('DEV137_UPLOAD_'+result.status())
 const after=await (await ctx.request.get(base)).json()
 const file=after.data.files.find(f=>f.file_name==='DEV137-CONCURRENT.SLDPRT'||f.display_name==='DEV137-CONCURRENT.SLDPRT')
 if(!file)throw Error('DEV137_FILE_BINDING_MISSING')
 return {workId,binding:file.id}
}
const fileAccess=mode==='--file-access'?(await import('./file-access.mjs')).fileAccessCheck():null
const logged=new Set();let competing=null,firstUpload=null,partPeer=null
await mkdir(root,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
async function task([seat,pair]){
 let deferredFailure=null
 const lock=join(root,'TEST-'+seat)
 try{await mkdir(lock)}catch{console.log(seat,'BUSY');process.exitCode=1;return}
 let allowed=false,exchangeStarted=false
 const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false})
 context.on('request',r=>{
  if(r.method()==='POST'&&r.url().split('?')[0]===site+'/api/auth/firebase/session')exchangeStarted=true
 })
 const hooks=portalSessionHooks({})
 try{
 await context.route('**/*',r=>[site,...(allowed?[pdm]:[]),'https://accounts.google.com','https://jenfu-platform-nonprod.firebaseapp.com','https://identitytoolkit.googleapis.com','https://securetoken.googleapis.com','https://www.gstatic.com','https://apis.google.com','https://www.google.com','https://www.googleapis.com'].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
 const page=await context.newPage()
 await page.goto(site+'/login',{waitUntil:'domcontentloaded'})
 await googleEmployeeLogin(async()=>pair)(page)
 const r=await context.request.get(site+'/api/auth/me',{maxRedirects:0,headers:{'X-Jenfu-Session-Probe':'1'}})
 if(r.status()!==200)throw Error('TEST_READ_DENIED')
 const v=await r.json()
 const u=v.user
 if(!u?.employeeId||!u.principalId||u.administration?.role!==null||u.administration?.dataState!=='current'||logged.has(u.principalId))throw Error('TEST_BINDING_UNCONFIRMED')
 const tag=v=>[7,29,47].map((n,i)=>[...v].reduce((a,c)=>(Math.imul(a,[131,167,251][i])+c.charCodeAt(0))>>>0,n).toString(16)).join('-')
 if(tag(u.principalId)!==['616da645-ba3fef2b-9b9d48d','3a54f5d-2e07fcc7-4ab0a19d','673ce43f-402be111-8fb7b74f','f1dbee6a-294212bc-f562defa','4c56b5fe-7caa621c-6a813a76'][Number(seat)-1])throw Error('TEST_PRINCIPAL_MISMATCH')
 logged.add(u.principalId)
 allowed=true
 const resourceId='cec92f9e-793c-49bb-9af2-88fedb037475'
 const assignmentVersion=({ '05':54,'02':54,'03':54,'01':54 })[seat]
 const launch=site+'/api/apps/ai-pdm/launch'
 if(seat!=='04'){
 const tab=await context.newPage()
 await tab.goto(launch,{waitUntil:'domcontentloaded',timeout:90000})
 await tab.waitForURL(pdm+'/**',{timeout:50000})
 for(let i=0;i<12;i++){
  const auth=await context.request.get(pdm+'/api/auth/me',{maxRedirects:0,timeout:45000})
  console.log(seat,'PDM SSO',auth.status())
  if(auth.ok())break
  if(auth.status()===403)break
  await new Promise(r=>setTimeout(r,2500))
 }
 await tab.close()
 }
 const result=await verifyDev137Baseline({seat,context,user:u,resourceId,assignmentVersion})
 console.log(seat,'PDM PASS',JSON.stringify(result))
 if(seat==='01'||seat==='05'){
 const res=await context.request.get(pdm+'/api/settings/secrets',{maxRedirects:0})
 console.log(seat,'PDM admin status',res.status());if(res.status()!==403)throw Error('DEV137_ADMIN_EFFECT')
 }

if(mode==='--before-source'||mode==='--after-source'){await (await import('./transfer.mjs')).source(context,pdm,mode);return}
if(mode.startsWith('--report')){await (await import('./attachments.mjs')).attachments(context,pdm,mode);return}
if(mode.startsWith('--bom-')){await (await import('./boms.mjs')).boms(context,pdm,mode,seat);return}
if(mode==='--clear-suggestion'){await (await import('./clear-suggestion.mjs')).select(context,pdm);return}
if(mode==='--ui-atomic'){await (await import('./ui-atomic.mjs')).select(context,pdm);return}
if(mode==='--submit-seventh'){await (await import('./submit-seventh.mjs')).select(context,pdm);return}
if(mode==='--inherit'){await (await import('./inherit.mjs')).select(context,pdm);return}
if(mode==='--relation'){await (await import('./relation.mjs')).select(context,pdm);return}
if(mode==='--two-drawings'){await (await import('./two-drawings.mjs')).select(context,pdm);return}
if(mode==='--compare'){await (await import('./compare.mjs')).select(context,pdm);return}
if(['--approve-seventh','--return-seventh','--approve-inherit'].includes(mode)){await (await import('./research-review.mjs')).checkDecision(context,pdm,mode);return}
if(mode==='--picker'){await (await import('./picker.mjs')).select(context,pdm);return}
if(mode.startsWith('--obsolete-')){await (await import('./obsolete.mjs')).checkObsolete(context,pdm,mode,'df41cfe1-b5f9-4383-88d8-f54755b3c489');return}
if(mode==='--selection'||mode.startsWith('--reapply')){await (await import('./linked-parts.mjs')).reapply(context,pdm,seat,mode);return}
if(mode==='--batch-third'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,3,7);return}
if(mode==='--seventh'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,7,8);return}
if(mode==='--sixth'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,6,7);return}
if(mode==='--fifth'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,5,7);return}
if(mode==='--fourth'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,4,5);return}
if(mode==='--third'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,3,4);return}
if(mode==='--baseline-release'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,'baseline');return}
if(mode.startsWith('--second-')){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,2,mode==='--second-five'?5:3);return}
if(mode==='--released'){await (await import('./joint.mjs')).released(context,pdm);return}
if(mode.startsWith('--batch-')&&mode!=='--batch-failure'||mode==='--compatible'||mode==='--new-prefill'||mode==='--resubmit-five'||mode==='--cancel-five'||mode==='--atomic'||mode.startsWith('--submit-')||mode.startsWith('--replace-')){await (await import('./joint.mjs')).joint(context,pdm,mode);return}
if(mode==='--first-five'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,true,5);return}
if(mode==='--prepare-five'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,false,5);return}
if(mode==='--first-release'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm,true);return}
if(mode==='--approve-batch'||mode==='--approve-sixth'||mode==='--approve-fifth'||mode==='--approve-fourth'||mode==='--return-fourth'||mode==='--approve-third'||mode==='--return-third'||mode==='--approve-source'||mode.endsWith('-second')||mode==='--approve-five-first'||mode==='--approve-first'||mode==='--approve-five'||mode==='--approve-research'||mode==='--return-research'){
 await (await import('./research-review.mjs')).checkDecision(context,pdm,mode)
 return
}
if(mode==='--raw-note'){
 await (await import('./recognition-revision.mjs')).checkRecognitionRevision(context,pdm,{drawingOnly:true,rawNotes:true})
 return
}
if(mode==='--preview-queue'){
 await (await import('./preview-queue.mjs')).checkPreviews(context,pdm)
 return
}
if(mode==='--history'){await (await import('./history.mjs')).history(context,pdm);return}
if(mode==='--material-conflict'){await (await import('./material-conflict.mjs')).checkMaterialConflict(context,pdm);return}
if(mode==='--source-change'){
 console.log('DEV137_SOURCE_PASS',JSON.stringify(await (await import('./source-change.mjs')).checkRecognition(context,pdm)))
 return
}
if(mode==='--batch-failure'){
 const {checkBatchFailure}=await import('./batch-failure.mjs')
 for(const mixed of [false,true]){
  try{await checkBatchFailure(context,pdm,mixed)}
  catch(e){console.log('DEV137_BATCH_INCOMPLETE',mixed,e.name,e.message.match(/^DEV137_[A-Z0-9_]+/)?.[0],String(e.stack).match(/(?:personal-worker|batch-failure).mjs:[0-9]+/)?.[0]);deferredFailure=e}
 }
 if(deferredFailure)throw deferredFailure
 return
}
if(mode==='--stop-rerun'){
 await (await import('./interrupted.mjs')).checkInterruptedBatch(context,pdm,'stop')
 return
}
if(mode==='--check-exit'){
 const {checkRecognitionRevision}=await import('./recognition-revision.mjs')
 for(const drawingOnly of [true,false]){
  try{await checkRecognitionRevision(context,pdm,{drawingOnly,checkExit:true})}
  catch(e){console.log('DEV137_EXIT_INCOMPLETE',drawingOnly);deferredFailure=e}
 }
 if(deferredFailure)throw deferredFailure
 return
}
if(fileAccess){await fileAccess(context,pdm,seat,resourceId);return}
if(mode==='--prepare-release'){await (await import('./prepare-release.mjs')).prepareRelease(context,pdm);return}
if(mode==='--part-handoff'||mode==='--transfer'){
 if(seat==='05'){await partPeer(context);return}
 const checkHandoff=mode==='--transfer'?(await import('./transfer.mjs')).transfer:(await import('./handoff.mjs')).checkHandoff
 let completed=false
 partPeer=async peer=>{await checkHandoff(context,peer,pdm);completed=true}
 await task(pairs[1])
 assert.ok(completed,'DEV137_HANDOFF_NOT_COMPLETED')
 return
}
if(mode==='--pending-review'){
 if(seat==='02'){
  const id='ffd09f24-2d6d-4b51-a6c6-a4e2119ba317'
  const review=await context.request.get(pdm+'/api/pdm/review-requests/'+id)
  if(review.status()!==200)throw Error('DEV137_REVIEW_READ_'+review.status())
  assert.equal((await review.json()).data.requestId,id)
  console.log('DEV137_REVIEW_READ_PASS')
  return
 }
 const work='3f65fc9e-dc08-40c2-a31c-609999324321'
 const lease=pdm+'/api/pdm/edit-sessions/drawing/'+work
 const r=await context.request.get(lease)
 assert.equal(r.status(),200)
 const {data}=await r.json()
 console.log('DEV137_SUBMITTED_EDITABLE',data.editable)
 assert.equal(data.editable,false)
 const headers={origin:pdm,'x-pdm-edit-token':randomUUID()}
 const denied=await context.request.post(lease,{headers,data:{}})
 const body=await denied.json()
 if(body.data?.owned)await context.request.delete(lease,{headers:{...headers,'x-pdm-edit-generation':String(body.data.generation)}})
 assert.equal(denied.status(),409)
 assert.equal(body.error.code,'WORKBENCH_ROW_VERSION_CONFLICT')
 console.log('DEV137_SUBMITTED_LOCK_PASS')
 return
}
if(mode==='--cad-first'||mode==='--pdf-first'){
 const {check}=await import('./cad-first.mjs')
 await check(context,pdm,mode==='--pdf-first')
 return
}
if(seat==='05'&&competing){
 const {randomUUID}=await import('node:crypto')
 const peer=await context.request.post(competing,{headers:{origin:pdm,'x-pdm-edit-token':randomUUID()+randomUUID()},data:{}})
 const {data:a}=await peer.json()
 if(!peer.ok()||a.owned!==false||!a.editor)throw Error('DEV137_PEER_MUTEX_FAILED')
 const made=await context.request.post(pdm+'/api/numbering/records',{headers:{origin:pdm,'idempotency-key':randomUUID()},data:{coreName:'DEV137 STG independent '+randomUUID(),itemKind:'manufactured',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'}})
 if(made.status()!==201)throw Error('DEV137_INDEPENDENT_CREATE')
 const {drawingWork:other}=await made.json(),otherLease=pdm+'/api/pdm/edit-sessions/drawing/'+other.workId,otherToken=randomUUID()+randomUUID()
 const got=await context.request.post(otherLease,{headers:{origin:pdm,'x-pdm-edit-token':otherToken},data:{}})
 const {data:owned}=await got.json()
 if(!got.ok()||!owned.owned)throw Error('DEV137_INDEPENDENT_LOCK')
 const both=await Promise.all([firstUpload(),uploadModel(context,other.workId,otherToken,owned.generation)])
 if(both[0].workId===both[1].workId||both[0].binding===both[1].binding)throw Error('DEV137_BINDING_COLLISION')
 console.log('DEV137 CONCURRENT_UPLOAD_DISTINCT_BINDINGS PASS')
 const freed=await context.request.delete(otherLease,{headers:{origin:pdm,'x-pdm-edit-token':otherToken,'x-pdm-edit-generation':String(owned.generation)}})
 if(!freed.ok())throw Error('DEV137_INDEPENDENT_RELEASE')
 console.log('DEV137 TWO_ACTOR_MUTEX PASS')
 }
if(seat==='05'&&partPeer)await partPeer(context)
if(seat==='01'){
 const {randomUUID}=await import('node:crypto')
 const {checkLinkedParts,checkLinkedRecognition,checkRehandoff,checkClearedRehandoff,checkPartConcurrency}=await import('./linked-parts.mjs')
 const linked=await checkLinkedParts(context,pdm)
 const previous=await checkLinkedRecognition(context,pdm,linked)
 const rehandoff=await checkRehandoff(context,pdm,linked,previous)
 const cleared=await checkClearedRehandoff(context,pdm,linked,previous)
 console.log('DEV137_LINKED_PARTS',JSON.stringify({rehandoff,cleared}))
 const created=await context.request.post(pdm+'/api/numbering/records',{headers:{origin:pdm,'idempotency-key':randomUUID()},data:{coreName:'DEV137 STG concurrent '+randomUUID(),itemKind:'manufactured',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'}})
 if(created.status()!==201)throw Error('DEV137_CREATE_FAILED')
 const {drawingWork:w}=await created.json(),concurrentLease=pdm+'/api/pdm/edit-sessions/drawing/'+w.workId,token=randomUUID()+randomUUID()
 const acquired=await context.request.post(concurrentLease,{headers:{origin:pdm,'x-pdm-edit-token':token},data:{}})
 const {data:a}=await acquired.json()
 if(!acquired.ok()||!a.owned)throw Error('DEV137_LEASE_FAILED')
 firstUpload=()=>uploadModel(context,w.workId,token,a.generation)
 try{
 competing=concurrentLease
 try{
  const parts=await checkPartConcurrency(context,pdm,previous,async callback=>{partPeer=async peer=>{
   const {checkInterruptedBatch}=await import('./interrupted.mjs')
   await checkInterruptedBatch(context,pdm,'retry',peer)
   await callback(peer)
  };await task(pairs.find(([s])=>s==='05'))})
  console.log('DEV137_PART_CONCURRENCY',JSON.stringify(parts))
 }catch(e){deferredFailure=e;console.log('DEV137_PART_CONCURRENCY_INCOMPLETE')}
 }finally{
 const release=await context.request.delete(concurrentLease,{headers:{origin:pdm,'x-pdm-edit-token':token,'x-pdm-edit-generation':String(a.generation)}})
 console.log('DEV137 LEASE_RELEASE',release.status());if(!release.ok())throw Error('DEV137_RELEASE_FAILED');competing=null
 }
 const {checkExpiry}=await import('./expiry.mjs')
 await checkExpiry(context,pdm,previous.partWorkId)
 const info=await (await context.request.get(pdm+'/api/pdm/drawing-revision-works/'+resourceId)).json()
const expected='28d92e6a90544fbfda8b31e68228eb01121960887b30e38a73167875244c6984',filename='DEV137-BLOCK2.SLDPRT'
const {readFile}=await import('node:fs/promises'),{createHash}=await import('node:crypto')
const sha=x=>createHash('sha256').update(x).digest('hex')
const bytes=await readFile(new URL('./fixtures/DEV137-BLOCK2.SLDPRT',import.meta.url))
assert.equal(sha(bytes),expected)
const origin=pdm,work={"workId":"cec92f9e-793c-49bb-9af2-88fedb037475","drawingId":"drawing-formal-de30572e-ddef-4ddf-b3e6-d70e0768e470","drawingNumber":"A0002-M01"},base='/api/pdm/drawing-revision-works/'+resourceId,lease='/api/pdm/edit-sessions/drawing/'+work.workId

const findFile=a=>a.files.find(f=>f.file_name===filename||f.display_name===filename)

const f=findFile(info.data)
if(!f)throw Error('DEV137_FILE_MISSING')
const {pdmFileReadHref}=await import('../../src/lib/pdm-file-read-contract.ts')
const href=pdm+pdmFileReadHref({fileAssetId:f.source_file_asset_id,context:'drawing_revision_work',contextId:resourceId,bindingId:f.id})
const source=await context.request.get(href)
assert.equal(source.status(),200)
assert.equal(sha(await source.body()),expected)
const cold=false
const preview=await context.request.get(href+'&preview=1',{maxRedirects:0})
assert.equal(preview.status(),200)
assert.equal(sha(await preview.body()),'3748187183ca1b147aa06f91b1c15faceb0001cf972eee7fd116d1b8244046ae')
assert.equal((await (await context.request.get(pdm+lease)).json()).data.editor,null)
console.log('PDM preview',cold?'fresh':'readback')
const show=async()=>{
 const q=await context.newPage()
 await q.goto(origin+'/numbering/drawings/'+work.drawingId+'/workspace?workId='+work.workId,{waitUntil:'domcontentloaded'})
 await q.getByRole('tab',{name:/3D/}).first().click()
 await q.waitForFunction(name=>Array.from(document.images).some(i=>i.alt===name&&i.naturalWidth===640&&i.naturalHeight===480),filename,{timeout:20000})
 console.log('PDM STG 3D UI PASS')
 await q.close()
}
await show()
 const {checkRecognitionRevision}=await import('./recognition-revision.mjs')
 console.log('DEV137_RECOGNITION_REVISION',JSON.stringify(await checkRecognitionRevision(context,pdm)))
 const {checkInterruptedBatch}=await import('./interrupted.mjs')

 await checkInterruptedBatch(context,pdm)
 await checkInterruptedBatch(context,pdm,'timeout')
 if(deferredFailure)throw deferredFailure
}
 }catch(e){process.exitCode=1;console.log(seat,/^(TEST_|DEV137_)[A-Z_0-9]+$/.test(e.message)?e.message:'SESSION_INCOMPLETE');console.log('DEV137_FAILURE_LOCATION',JSON.stringify(String(e.stack??'').split('\n').flatMap(l=>l.match(/(?:picker|obsolete|compare|ui-atomic|submit-seventh|two-drawings|clear-suggestion|inherit|relation|material-conflict|history|boms|attachments|transfer|joint|prepare-release|research-review|personal-worker|linked-parts|source-change|recognition-revision|run)\.mjs:\d+:\d+/g)??[]).slice(0,4)))}
 finally{
 let ok=false
 if(!allowed)for(const p of context.pages())await p.close().catch(()=>{})
 if(!allowed&&!exchangeStarted){
  const probe=await context.request.get(site+'/api/auth/me',{maxRedirects:0,headers:{'X-Jenfu-Session-Probe':'1'}}).catch(()=>null)
  ok=probe?.status()===401
 }
 if(!ok)ok=await hooks.cleanup(context,allowed?[pdm]:[]).catch(()=>false)
 // Keep the original context until both sites confirm revocation. Recheck
 // ambiguous writes before retrying logout on the same isolated session.
 for(let attempt=0;!ok&&attempt<5;attempt++){
  if(attempt)await new Promise(resolve=>setTimeout(resolve,5000*attempt))
  ok=true
  for(const host of allowed?[pdm,site]:[site]){
   const probe=()=>context.request.get(host+'/api/auth/me',{maxRedirects:0,timeout:15000,
    headers:{'X-Jenfu-Session-Probe':host===site?'1':'v1'}}).then(r=>r.status()).catch(()=>0)
   const status=await probe()
   if(status===401)continue
   if(status!==200){ok=false;continue}
   await context.request.post(host+'/api/auth/logout',{maxRedirects:0,timeout:15000,
    headers:{origin:host},data:{}}).catch(()=>null)
   if(await probe()!==401)ok=false
  }
 }
 await context.close()
 if(ok)await rmdir(lock);else process.exitCode=1
 console.log(seat,'LOGOUT',ok)
 }
}
assert.deepEqual(pairs.map(([seat])=>seat),seatsByMode.get(mode))
if(fileAccess||mode==='--pending-review'){
 for(const pair of pairs)await task(pair)
}else await task(pairs[0])
}finally{await browser.close()}
