import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import pg from 'pg'
import {chromium,request} from 'playwright'
import {captureFunctionCounts,functionDelta} from './function-counts.mjs'
import {safeFailure} from './safe-window-error.mjs'

const root=process.cwd(),base=path.join(root,'.tmp/dev021-integration'),helperRoot=fileURLToPath(new URL('./',import.meta.url)),phase=process.argv[2]??'inspect',windowId=process.argv[3]
const phases=['baseline','arm-grant','reject-grant','admin-allow','arm-withdraw','reject-withdraw','restored']
if(phase!=='inspect'&&(!phases.includes(phase)||!/^[a-z0-9-]{1,60}$/.test(windowId??'')))throw new Error('Use inspect, or <phase> <Platform-owned-window-id>. Only Platform schedules mutation phases.')
const read=async file=>JSON.parse(await fs.readFile(file,'utf8')),binding=await read(path.join(base,'private/binding.json'))
const created=await read(path.join(base,'create-receipt.json')),attachment=await read(path.join(base,'attachment-receipt.json'))
const app='http://localhost:12020',portal='http://localhost:12000',workId=created.responses[0].body.drawingWork.workId,workPath='/api/pdm/drawing-revision-works/'+workId
assert.equal(binding.origins.integrated,app);assert.equal(binding.platformOrigin,portal)
const folder=path.join(base,'private','window-'+(windowId??'inspect'));await fs.mkdir(folder,{recursive:true})
const frozenFiles=['pdm-call-trace.mjs','pdm-window.mjs','function-counts.mjs','window-matrix.mjs','safe-window-error.mjs','upstream-coverage.json']
const probeHashes=async()=>Object.fromEntries(await Promise.all(frozenFiles.map(async file=>[file,createHash('sha256').update(await fs.readFile(path.join(file.endsWith('.json')?base:helperRoot,file))).digest('hex')])))
const traceFile=path.join(base,'pdm-query-trace.jsonl'),contexts=[],measurementReceipts=[]
const save=async(file,value)=>fs.writeFile(path.join(folder,file),JSON.stringify(value,null,2),{mode:0o600})
const trace=async()=>{const data=await fs.readFile(traceFile,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e});return data.trim()?data.trim().split('\n').map(JSON.parse):[]}
const stats=rows=>({effective:rows.filter(r=>r.kind==='effective-authority').length,upstreamSql:rows.filter(r=>r.kind==='upstream-sql'||r.kind==='effective-authority').length,upstreamHttp:rows.filter(r=>r.kind==='upstream-http').length,localSql:rows.filter(r=>r.kind==='local-sql').length})
async function liveWorkerPid(){
 try{
  const owner=await promisify(execFile)('powershell.exe',['-NoProfile','-Command','(Get-NetTCPConnection -LocalPort 12020 -State Listen).OwningProcess | ConvertTo-Json -Compress'],{windowsHide:true,timeout:10000})
  const raw=JSON.parse(owner.stdout),ids=[...new Set(Array.isArray(raw)?raw:[raw])]
  if(ids.length!==1||!Number.isInteger(ids[0])||ids[0]<1)throw new Error()
  return ids[0]
 }catch{throw new Error('NOT_RUN_SERVER_WORKER_NOT_READY')}
}
async function measured(action,{login=false,drain}={}){
 const before=await trace();if(!before.some(r=>r.kind==='hook-ready'))throw new Error('NOT_RUN_MEASUREMENT_NOT_ENABLED')
 const hookHash=createHash('sha256').update(await fs.readFile(path.join(helperRoot,'pdm-call-trace.mjs'))).digest('hex')
 const workerPid=await liveWorkerPid();if(!before.some(r=>r.kind==='hook-ready'&&r.pid===workerPid&&r.hookSha256===hookHash))throw new Error('NOT_RUN_ACTUAL_WORKER_HOOK_NOT_READY')
 const functionBefore=await captureFunctionCounts(),value=await action()
 const actionEvidence=path.join(base,'window-'+windowId+'-'+phase+'-action-'+Date.now()+'.json')
 await fs.writeFile(actionEvidence,JSON.stringify({phase,windowId,status:'ACTION_RESULT_CAPTURED_NOT_ACCEPTANCE_PASS',value},null,2),{flag:'wx'});measurementReceipts.push(actionEvidence)
 // The controlled API sequence uses pg-pool's idle LIFO connection. After its
 // reporting interval, one ordinary request flushes that backend's cumulative
 // counters; positive control must then be physically visible, never inferred.
 await new Promise(resolve=>setTimeout(resolve,1300));if(drain)await drain()
 const functionAfter=await captureFunctionCounts(),deltas=functionDelta(functionBefore,functionAfter)
 const all=await trace(),rows=all.slice(before.length),counts=stats(rows),workerPidAfter=await liveWorkerPid()
 const sourcePids=[...new Set(rows.filter(row=>row.kind.endsWith('sql')||row.kind==='effective-authority').map(row=>row.pid))]
 const countsByPid=sourcePids.map(pid=>({pid,...stats(rows.filter(row=>row.pid===pid))}))
 const countEvidence=path.join(base,'window-'+windowId+'-'+phase+'-counts-'+Date.now()+'.json')
 await fs.writeFile(countEvidence,JSON.stringify({phase,windowId,status:'OBSERVED_COUNTS_BEFORE_ASSERTIONS',counts,workerPid,workerPidAfter,countsByPid,hookHash,functionBeforeAt:functionBefore.at,functionAfterAt:functionAfter.at,nestedFunctionDeltas:deltas.filter(row=>row.calls)},null,2),{flag:'wx'});measurementReceipts.push(countEvidence)
 if(workerPidAfter!==workerPid||sourcePids.some(pid=>!before.some(r=>r.kind==='hook-ready'&&r.pid===pid&&r.hookSha256===hookHash)))throw new Error('NOT_RUN_SERVER_GENERATION_CHANGED')
 assert.equal(counts.effective,login?1:0,'effective permission resolutions')
 if(login){
  const effective=deltas.filter(row=>row.schema==='orgmaster_contract'&&row.name==='read_ai_pdm_principal_effective_grants_v6').reduce((sum,row)=>sum+row.calls,0)
  assert.equal(effective,1,'actual nested effective-grants positive control / one resolution')
 }else{
  assert.equal(counts.upstreamSql,0,'general upstream authorization SQL');assert.equal(counts.upstreamHttp,0,'general upstream HTTP');assert(counts.localSql>0,'PG hook must observe the protected operations')
  assert.equal(deltas.reduce((sum,row)=>sum+row.calls,0),0,'nested upstream-capable SQL function calls')
 }
 return {value,counts,workerPid,workerPidAfter,countsByPid,hookHash,nestedFunctionDeltas:deltas.filter(row=>row.calls),functionBeforeAt:functionBefore.at,functionAfterAt:functionAfter.at,traceStart:before.length,traceEnd:before.length+rows.length}
}
async function context(file){const ctx=await request.newContext({storageState:file,timeout:30000});contexts.push(ctx);return ctx}
async function call(ctx,url,{method='GET',data,headers={}}={}){
 const target=new URL(url,app);assert([app,portal].includes(target.origin))
 const response=await ctx.fetch(target.href,{method,maxRedirects:0,headers:{origin:target.origin,...headers},...(data===undefined?{}:{data})})
 return {status:response.status(),location:response.headers().location,body:await response.json().catch(()=>null),response}
}
async function nativeSnapshot(file){
 const state=await read(file),claims=state.cookies.map(c=>{try{return JSON.parse(Buffer.from(c.value.split('.')[1],'base64url').toString())}catch{return null}}).find(c=>c?.sessionId&&c?.principalId)
 if(!claims)throw new Error('NATIVE_SESSION_MISSING')
 const client=new pg.Client({connectionString:binding.databaseUrl});await client.connect()
 try{
  const target=(await client.query('select current_database() as name,inet_server_port() as port')).rows[0];assert.equal(target.port,53461);assert.equal(target.name,'jenfu_local_shared_daily')
  const hash=createHash('sha256').update('pdm-principal-session-v2:'+claims.sessionId).digest('hex')
  const row=(await client.query('select permission_snapshot,revoked_at,expires_at from ai_pdm_core.principal_session_records where session_id_hash=$1',[hash])).rows[0]
  return {actor:{principalId:claims.principalId,companyId:claims.companyId},snapshot:row?.permission_snapshot,revokedAt:row?.revoked_at,expiresAt:row?.expires_at,sessionHash:hash}
 }finally{await client.end()}
}
async function login(identityId,file){
 return await measured(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true})
  try{
   const ctx=await browser.newContext({viewport:{width:1440,height:1000}}),page=await ctx.newPage()
   await page.goto(app+'/login?returnTo='+encodeURIComponent(created.destination),{waitUntil:'domcontentloaded',timeout:180000})
   await page.getByRole('button',{name:'使用 Google 登入',exact:true}).click({timeout:180000})
   await page.waitForURL(u=>u.origin===portal&&u.pathname==='/login',{timeout:180000})
   await page.getByRole('combobox').selectOption(identityId)
   await page.getByRole('button',{name:'使用測試身分登入',exact:true}).click()
   await page.waitForURL(u=>u.origin===app&&!u.pathname.startsWith('/api'),{timeout:180000})
   assert(!new URL(page.url()).searchParams.get('auth_error'),'normal callback failed')
   assert.equal((await ctx.request.get(app+'/api/auth/me')).status(),200)
   await ctx.storageState({path:file})
   return {identityId,path:new URL(page.url()).pathname}
  }finally{await browser.close()}
 },{login:true,drain:async()=>{const ctx=await context(file);assert.equal((await call(ctx,'/api/auth/me')).status,200)}})
}
async function unaffected(){const ctx=await context(path.join(folder,'unrelated-session.json'));const me=await call(ctx,'/api/auth/me');assert.equal(me.status,200,'unrelated PDM engineer session must survive');return me.status}
async function portalSessionRetained(file){
 const ctx=await context(file),me=await call(ctx,portal+'/api/auth/me')
 assert.equal(me.status,200,'same-principal Portal session must survive PDM-only authority change');assert.equal(me.body.user.principalId,'local-catalog-pdm-admin')
 const state=await read(file),cookie=state.cookies.find(c=>c.name==='jenfu_portal_session_local_host_integrated');assert(cookie)
 return {status:me.status,sessionFingerprint:createHash('sha256').update(cookie.value).digest('hex')}
}
async function projection(ctx){const result=await call(ctx,'/api/numbering/permissions');assert.equal(result.status,200);return {pages:result.body.pages,actions:result.body.actions}}
const result={phase,windowId:windowId??null,result:'FAIL',scope:'PDM owner component; Platform alone schedules grant/business mutations',at:new Date().toISOString()}
try{
 if(phase==='inspect'){
  const orgRoot = process.env.DEV021_ORGMASTER_ROOT
  assert.ok(orgRoot && path.isAbsolute(orgRoot), 'DEV021_ORGMASTER_ROOT must be absolute')
  const definitions=await read(path.join(orgRoot, 'contracts/orgmaster-administration/v4/administrative-definitions.json'))
  const definition=definitions.definitions.find(d=>d.applicationId==='ai-pdm')
  assert.equal(definition.definitionVersion,'ai-pdm.administration.2026-12-01.v2');assert.equal(definition.definitionSha256,'cb5faa69f9adf0055f0ee9fb2dd72840a94823d18a802ff8f6b8654355e630e4')
  result.definition=definition;result.fixture={drawingNumber:'A0065-M01',workId,fileName:attachment.fileName,sha256:attachment.sourceHash}
  result.oldSession=await nativeSnapshot(path.join(base,'private/integrated-admin-browser-state.json')).then(({actor,snapshot,revokedAt,expiresAt,sessionHash})=>({actor,assignmentVersion:snapshot?.assignmentVersion,applicationAdministrator:snapshot?.applicationAdministrator??null,revokedAt,expiresAt,sessionHash}))
  const original=await context(path.join(base,'private/integrated-admin-browser-state.json'));result.oldSessionHttpStatus=(await call(original,'/api/auth/me')).status
  result.measurementActive=(await trace()).some(r=>r.kind==='hook-ready');result.result='READY_FOR_PLATFORM_WINDOW';result.phases=phases
 }else if(phase==='baseline'){
  const ownerHandoff=await read(path.join(base,'handoff.json'))
  if(ownerHandoff.measurement?.preBaselineCleanup?.status!=='CONFIRMED_REVOKED')throw new Error('NOT_RUN_PORTAL_SESSION_CLEANUP_NOT_CONFIRMED')
  const old=path.join(folder,'old-session.json'),other=path.join(folder,'unrelated-session.json')
  await fs.copyFile(path.join(base,'private/integrated-admin-browser-state.json'),old)
  const original=await context(old),originalStatus=(await call(original,'/api/auth/me')).status
  result.originalSessionStatus=originalStatus
  if(originalStatus===200)result.reusedOriginalAdminSession=true
  else{result.baselineAdminLogin=await login('pdm-admin',old);result.originalStoredStatePreserved=true}
  result.unrelatedLogin=await login('pdm-engineer',other)
  const ctx=await context(old),baseline=await measured(async()=>({projection:await projection(ctx),other:await unaffected()}),{drain:async()=>assert.equal((await call(ctx,'/api/auth/me')).status,200)})
  await save('baseline.json',baseline.value);result.baseline=baseline
 }else if(phase==='arm-grant'||phase==='arm-withdraw'){
  const session=phase==='arm-grant'?'old-session.json':'admin-session.json',ctx=await context(path.join(folder,session))
  assert.equal((await call(ctx,'/api/auth/me')).status,200)
  const central=await call(ctx,portal+'/api/auth/me');assert.equal(central.status,200);assert.equal(central.body.user.principalId,'local-catalog-pdm-admin')
  const start=await call(ctx,'/api/auth/jenfu-sso/start?returnTo='+encodeURIComponent(created.destination));assert([302,303,307].includes(start.status));assert.equal(new URL(start.location).origin,portal)
  const authorize=await call(ctx,start.location);assert.equal(authorize.status,303);const callback=new URL(authorize.location);assert.equal(callback.origin,app);assert.equal(callback.pathname,'/api/auth/jenfu-sso/callback')
  const now=Date.now(),intent={callback:callback.href,createdAt:now,notAfter:now+55000,storageState:await ctx.storageState()}
  await save(phase+'-intent.json',intent);result.intent={createdAt:new Date(now).toISOString(),notAfter:new Date(intent.notAfter).toISOString(),budgetSeconds:55,privateFile:path.join(folder,phase+'-intent.json')}
  const ready={state:'READY',windowId,phase,createdAt:result.intent.createdAt,notAfter:result.intent.notAfter,oldIntentSha256:createHash('sha256').update(intent.callback).digest('hex'),privateIntentFile:result.intent.privateFile,probeHashes:await probeHashes()}
  await save('watcher-ready.tmp',ready);await fs.rename(path.join(folder,'watcher-ready.tmp'),path.join(folder,'watcher-ready.json'));result.watcherReadyFile=path.join(folder,'watcher-ready.json')
 }else if(phase==='reject-grant'||phase==='reject-withdraw'){
  const frozen=await read(path.join(folder,'watcher-ready.json'));assert.deepEqual(await probeHashes(),frozen.probeHashes,'measurement code must not change inside the publication window')
  const intent=await read(path.join(folder,(phase==='reject-grant'?'arm-grant':'arm-withdraw')+'-intent.json'))
  if(Date.now()>intent.notAfter)throw new Error('NOT_RUN_OLD_INTENT_EXPIRED_REARM_BEFORE_NEXT_PUBLICATION')
  const old=await context(path.join(folder,phase==='reject-grant'?'old-session.json':'admin-session.json'))
  const me=await call(old,'/api/auth/me');assert([401,403].includes(me.status),'old session must be rejected before accepting new authority')
  const ctx=await request.newContext({storageState:intent.storageState,timeout:30000});contexts.push(ctx)
  const callback=await call(ctx,intent.callback),error=callback.location?new URL(callback.location,app).searchParams.get('auth_error'):callback.body?.code
  assert(error&&['sso_principal_stale','principal_access_denied','principal_not_active','sso_code_invalid'].includes(error),String(error))
  result.oldSessionStatus=me.status;result.oldIntentError=error;result.elapsedSinceIntentMs=Date.now()-intent.createdAt;result.unrelatedStatus=await unaffected()
  // Cross-App same-principal observation is outside ordinary PDM measurement;
  // Portal owns its transport/authorization counters. No Portal cookie is output.
  result.originalPortalSession=await portalSessionRetained(path.join(folder,'old-session.json'))
  if(phase==='reject-withdraw')result.adminPortalSession=await portalSessionRetained(path.join(folder,'admin-session.json'))
  await new Promise(resolve=>setTimeout(resolve,1300));await unaffected();result.afterRejectCounters=await captureFunctionCounts()
 }else if(phase==='admin-allow'){
  const file=path.join(folder,'admin-session.json');result.login=await login('pdm-admin',file)
  const actual=await nativeSnapshot(file);assert(actual.snapshot?.applicationAdministrator,'effective v2 App admin grant required before representative write');await save('actual-admin-snapshot.json',actual)
  const execute=promisify(execFile),matrix=await execute(process.execPath,['--experimental-transform-types','--experimental-loader','./scripts/qc-ts-path-loader.mjs',path.join(helperRoot,'window-matrix.mjs'),path.join(folder,'actual-admin-snapshot.json')],{cwd:root,windowsHide:true,timeout:30000})
  result.matrix=JSON.parse(matrix.stdout)
  const ctx=await context(file)
  result.operations=await measured(async()=>{
   const permissions=await projection(ctx);assert(Object.values(permissions.pages).every(Boolean));assert(Object.values(permissions.actions).every(Boolean))
   const before=await call(ctx,workPath);assert.equal(before.status,200)
   const headers={'if-match':'"'+before.body.data.rowVersion+'"','x-pdm-workbench-contract':before.body.meta.contractToken,'idempotency-key':randomUUID()}
   const updated=await call(ctx,workPath,{method:'PATCH',headers,data:before.body.data.payload});assert.equal(updated.status,200)
   const after=await call(ctx,workPath);assert.equal(after.status,200);assert.equal(after.body.data.rowVersion,before.body.data.rowVersion+1);assert.deepEqual(after.body.data.payload,before.body.data.payload)
   await save('last-work.json',after.body)
   const fileResult=await ctx.get(app+attachment.href);assert.equal(fileResult.status(),200);const sha256=createHash('sha256').update(await fileResult.body()).digest('hex');assert.equal(sha256,attachment.sourceHash)
   return {pageCount:Object.keys(permissions.pages).length,actionCount:Object.keys(permissions.actions).length,patchStatus:updated.status,rowVersionBefore:before.body.data.rowVersion,rowVersionAfter:after.body.data.rowVersion,payloadUnchanged:true,downloadSha256:sha256,unrelatedStatus:await unaffected()}
  },{drain:async()=>assert.equal((await call(ctx,'/api/auth/me')).status,200)})
 }else if(phase==='restored'){
  const file=path.join(folder,'restored-session.json');result.login=await login('pdm-admin',file)
  const actual=await nativeSnapshot(file);assert(!actual.snapshot?.applicationAdministrator)
  const ctx=await context(file),baseline=await read(path.join(folder,'baseline.json')),last=await read(path.join(folder,'last-work.json'))
  result.operations=await measured(async()=>{
   const permissions=await projection(ctx);assert.deepEqual(permissions,baseline.projection)
   const headers={'if-match':'"'+last.data.rowVersion+'"','x-pdm-workbench-contract':last.meta.contractToken,'idempotency-key':randomUUID()}
   const patch=await call(ctx,workPath,{method:'PATCH',headers,data:last.data.payload}),submit=await call(ctx,workPath+'/submit',{method:'POST',headers:{...headers,'idempotency-key':randomUUID()},data:{}})
   assert.equal(patch.status,403);assert.equal(submit.status,403)
   return {baselinePermissionsRestored:true,patchStatus:patch.status,submitStatus:submit.status,unrelatedStatus:await unaffected()}
  },{drain:async()=>assert.equal((await call(ctx,'/api/auth/me')).status,200)})
 }
 if(phase!=='inspect')result.result='PASS'
}catch(error){result.error=safeFailure(error);result.result=result.error.code.startsWith('NOT_RUN_')?'NOT_RUN':'FAIL';process.exitCode=result.result==='NOT_RUN'?2:1}
finally{
 result.measurementReceipts=measurementReceipts
 await Promise.all(contexts.map(ctx=>ctx.dispose().catch(()=>undefined)))
 const output=path.join(base,'window-'+(windowId??'inspect')+'-'+phase+'-'+Date.now()+'.json')
 await fs.writeFile(output,JSON.stringify(result,null,2),{flag:'wx'});console.log(JSON.stringify({...result,receipt:output}))
}
