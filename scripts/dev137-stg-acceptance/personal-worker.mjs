import assert from 'node:assert/strict'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {copyFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {resolve,join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

// Personal device only. Never poll the shared company queue or change its configuration.
export async function processFixture(ctx,origin,sessionId){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const start=typeof sessionId==='function'?sessionId:null
 const preview=sessionId==='preview'
 assert.ok(start||preview||sessionId.startsWith('recognition-'))
 const id=randomUUID(),instanceId=randomUUID(),workerId=id+':'+instanceId
 const code=randomBytes(32).toString('base64url'),token=randomBytes(32).toString('base64url')
 const hash=v=>createHash('sha256').update(v).digest('hex')
 const base=resolve('.tmp')
 await mkdir(base,{recursive:true})
 const dir=await mkdtemp(join(base,'dev137-personal-'))
 const previous=process.env.ProgramData
 const serviceVersion='dev137-acceptance'
 let registered=false
 async function admin(path,data){
  const r=await ctx.request.fetch(origin+'/api/settings/windows-service/'+path,{method:data?'POST':'GET',headers:{origin},data,maxRedirects:0})
  if(!r.ok())throw Error('DEV137_DEVICE_ADMIN_'+r.status())
  return r.json()
 }
 async function device(path,data,auth=true,started=true){
  const r=await fetch(origin+'/api/'+path,{method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{origin,'content-type':'application/json',...(auth?{authorization:'Bearer '+token}:{}),...(started?{'x-pdm-worker-id':workerId}:{})},body:JSON.stringify(data)})
  if(!r.ok)throw Error('DEV137_DEVICE_'+r.status)
  return r.status===204?null:r.json()
 }
 try{
  process.env.ProgramData=dir
  await mkdir(join(dir,'service'));await mkdir(join(dir,'extractors'))
  for(const name of ['worker.mjs','metadata-mapper.mjs','assembly-analysis.mjs'])
   await copyFile(resolve('windows-service/service',name),join(dir,'service',name))
  await copyFile(resolve('config/solidworks-metadata-field-aliases.json'),join(dir,'service/solidworks-metadata-field-aliases.json'))
  const exe=preview?'SolidWorksDocumentManagerPreviewExporter.exe':'SolidWorksDocumentManagerMetadataExporter.exe'
  await copyFile(join('C:/Program Files/AI-PDM Windows Service/extractors',exe),join(dir,'extractors',exe))
  const worker=await import(pathToFileURL(join(dir,'service/worker.mjs')))
  const enrollment=await admin('enrollments',{requestId:randomUUID(),codeHash:hash(code)})
  registered=true
  await device('windows-service/enroll',{enrollmentId:enrollment.id,code,deviceId:id,credentialHash:hash(token),name:'DEV137 STG personal',serviceVersion,protocolVersion:1},false,false)
  const own=await device('windows-service/self',undefined,true,false)
  await device('windows-service/start',{instanceId,expectedRowVersion:own.rowVersion,serviceVersion,protocolVersion:1},true,false)
  await device('windows-service/report',{busy:false,supportsAssembly:false})
  if(start)sessionId=await start()
  if(preview){
   const truncated=hash(Buffer.from('DEV137 deliberately truncated CAD test fixture'))
   const sample='695ecccd9f4a6425faef1196b319579a8a5011de26d655baa0509a4f61bfc3e2'
   const seen=new Set()
   for(let i=0;i<10;i++){
    const {job}=await device('preview-jobs/claim',{workerId,leaseProtocolVersion:2,
     supportedKinds:['native_thumbnail_png'],supportedExtensions:['sldprt']})
    if(!job)break
    assert.ok([sample,truncated].includes(job.sourceContentHash),'DEV137_UNEXPECTED_PREVIEW')
    assert.ok(!seen.has(job.jobId),'DEV137_RECLAIM')
    seen.add(job.jobId)
    const stopAt=Date.now()+60000
    let capability
    try{
     await worker.processPreview({baseUrl:origin,token,recordCapability:r=>{capability=r}},workerId,job,
      ()=>Date.now()>stopAt,{take:async()=>null},delay)
    }catch(e){
     if(job.sourceContentHash!==truncated||!['DOCUMENT_MANAGER_OPEN_FAILED','DOCUMENT_MANAGER_PREVIEW_FAILED'].includes(e.message))throw e
    }
    const receipt=await device('windows-service/jobs/preview/'+job.jobId)
    assert.equal(receipt.completion?.workerId,workerId)
    console.log('DEV137_PREVIEW_RECEIPT',job.jobId,receipt.status,job.sourceContentHash===truncated?'truncated':'sample')
    assert.equal(receipt.status,job.sourceContentHash===truncated?'failed':'succeeded')
    assert.equal(capability?.status,'ready')
   }
   console.log('DEV137_PREVIEW_PROCESSED',seen.size)
   assert.ok(seen.size>0,'DEV137_NO_PREVIEW_CLAIM')
   return
  }
  let job
  for(let i=0;i<4&&!job;i++){
   if(i)await delay(4000)
   job=await device('recognition-jobs/claim',{workerId,maxAttempts:2,allowNativeSources:true})
  }
  assert.equal(job?.sessionId,sessionId,'DEV137_CLAIM_TARGET')
  const stopAt=Date.now()+60000
  let capability
  await worker.processRecognition({baseUrl:origin,token,recordCapability:report=>{capability=report}},workerId,job,()=>Date.now()>stopAt,{take:async()=>null},delay)
  assert.equal(capability?.status,'ready')
  await device('windows-service/report',{busy:false,supportsAssembly:false,capability})
  console.log('DEV137_PERSONAL_COMPLETE',sessionId)
 }finally{
  if(previous===undefined)delete process.env.ProgramData
  else process.env.ProgramData=previous
  try{
   if(registered){
    let revoked=false
    for(let i=0;i<4;i++){
     if(i)await delay(3000*i)
     const list=await admin('devices').catch(()=>null)
     if(!Array.isArray(list?.devices))continue
     const item=list.devices.find(d=>d.id===id)
     if(!item||item.status==='revoked'){revoked=true;break}
     assert.ok(item.ownedByCurrentUser&&!item.isCompanyParser)
     if(i<3)await admin('devices/'+id+'/revoke',{expectedRowVersion:item.rowVersion}).catch(()=>null)
    }
    console.log('DEV137_DEVICE_REVOKED',id,revoked)
    assert.ok(revoked,'DEV137_DEVICE_REVOKE_PENDING')
   }
  }finally{
   assert.equal(dirname(dir),base)
   assert.ok(dir.startsWith(join(base,'dev137-personal-')))
   await rm(dir,{recursive:true})
  }
 }
}
