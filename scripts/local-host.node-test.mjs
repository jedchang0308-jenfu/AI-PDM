import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtemp, mkdir, copyFile, writeFile, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {createServer} from 'node:net'
import {createServer as createHttpServer} from 'node:http'
import {warmLocalHostReceiver} from './local-host-receiver.mjs'
import {localHostDevelopmentEntries} from '../next.config.mjs'
import {execFile, spawn} from 'node:child_process'
import { EventEmitter } from 'node:events'
import { startSoloParsers } from './lib/local-host-options.mjs'

test('solo starts isolated personal parsers only on Windows 1021 and drains owned children once', async () => {
  const options = {mode:'standalone', origin:'http://localhost:1021', root:process.cwd(), filename:'test.json'}
  const children = []
  const launch = (script, [account], opts) => {
    assert.equal(path.basename(script), 'local-parser.mjs')
    assert.equal(opts.env.PDM_LOCAL_HOST_BINDING, options.filename)
    const child = Object.assign(new EventEmitter(), {account, connected:true, sent:[],
      send(message) { this.sent.push(message) }})
    children.push(child)
    return child
  }
  for (const change of [{mode:'integrated'}, {origin:'http://localhost:1020'}, {origin:'https://example.org'}])
    assert.equal(startSoloParsers({...options,...change}, launch, 'win32'), undefined)
  assert.equal(startSoloParsers(options, launch, 'linux'), undefined)
  const parsers = startSoloParsers(options, launch, 'win32')
  assert.deepEqual(children.map(child => child.account), ['administrator','engineer'])
  children[0].emit('close', 0) // Already owned externally.
  const stopped = parsers.stop()
  assert.equal(parsers.stop(), stopped)
  assert.deepEqual(children.map(child => child.sent), [[], ['shutdown']])
  children[1].emit('close', 0)
  await stopped
})

async function prepareHostDependencies(root) {
  await mkdir(path.join(root,'node_modules/@next/env'),{recursive:true})
  await writeFile(path.join(root,'node_modules/@next/env/index.js'),'')
  await writeFile(path.join(root,'package-lock.json'),JSON.stringify({packages:{}}))
}
import {promisify} from 'node:util'

const execute=promisify(execFile)
test('development entry retention is bounded to branded local loopback only',()=>{
 const env={NODE_ENV:'development',PDM_LOCAL_HOST_MODE:'integrated',JENFU_LOCAL_HOST_MODE:'integrated',PDM_PUBLIC_BASE_URL:'http://localhost:12020'}
 assert.deepEqual(localHostDevelopmentEntries(env),{maxInactiveAge:300000,pagesBufferLength:4})
 const solo={...env,PDM_LOCAL_HOST_MODE:'standalone',JENFU_LOCAL_HOST_MODE:'standalone',PDM_PUBLIC_BASE_URL:'http://localhost:1021'}
 assert.deepEqual(localHostDevelopmentEntries(solo),{maxInactiveAge:300000,pagesBufferLength:8})
 assert.equal(localHostDevelopmentEntries({...solo,NODE_ENV:'production'}),undefined)
 assert.equal(localHostDevelopmentEntries({...solo,K_SERVICE:'cloud'}),undefined)
 for(const overrides of [{NODE_ENV:'production'},{PDM_LOCAL_HOST_MODE:'standalone'},{JENFU_LOCAL_HOST_MODE:''},
  {PDM_PUBLIC_BASE_URL:'https://example.invalid'},{K_SERVICE:'cloud'},{K_REVISION:'cloud'},{FUNCTION_TARGET:'cloud'},{FIREBASE_CONFIG:'cloud'}]) {
  assert.equal(localHostDevelopmentEntries({...env,...overrides}),undefined)
 }
})
test('isolated production build can import its copied Next config without launcher files',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'pdm-host-entry-'))
 try{
  await copyFile(new URL('../next.config.mjs',import.meta.url),path.join(root,'next.config.mjs'))
  const result=await execute(process.execPath,['--input-type=module','-e',
   "const {default:c}=await import('./next.config.mjs');console.log(JSON.stringify({output:c.output,cache:c.onDemandEntries??null}))"],
   {cwd:root,windowsHide:true,env:{...process.env,NODE_ENV:'production',PDM_NEXT_DIST_DIR:'',PDM_NEXT_TSCONFIG_PATH:''},timeout:10000})
  assert.deepEqual(JSON.parse(result.stdout),{output:'standalone',cache:null})
 }finally{
  if(!root.startsWith(path.join(tmpdir(),'pdm-host-entry-')))throw new Error('CLEANUP_TARGET_INVALID')
  await rm(root,{recursive:true,force:true})
 }
})
test('startup warmup requires the real caller guard and rejects an unexpected response',async()=>{
 const calls=[]
 const observations=await warmLocalHostReceiver('http://localhost:12020',{fetchImpl:async(url,options)=>{
  calls.push({url,options});return Response.json({code:'pdm_revocation_caller_invalid'},{status:401})
 }})
 assert.equal(observations.length,2)
 assert(calls.every(c=>c.options.body==='{}'&&!c.options.headers.authorization&&c.options.redirect==='error'))
 for(const status of [200,403,503])await assert.rejects(warmLocalHostReceiver('http://localhost:12020',{
  fetchImpl:async()=>Response.json({code:'pdm_revocation_caller_invalid'},{status})}),/LOCAL_HOST_RECEIVER_WARMUP_FAILED/)
 await assert.rejects(warmLocalHostReceiver('https://example.invalid'),/LOCAL_HOST_RECEIVER_ORIGIN_INVALID/)
})
test('cold-route timeout retries only the unauthenticated probe before the shared deadline',async()=>{
 const calls=[]
 const observations=await warmLocalHostReceiver('http://localhost:13020',{fetchImpl:async(url,options)=>{
  calls.push({url,options})
  if(calls.length===1)throw new DOMException('cold route','TimeoutError')
  return Response.json({code:'pdm_revocation_caller_invalid'},{status:401})
 }})
 assert.equal(calls.length,3)
 assert.equal(calls[0].url,calls[1].url)
 assert.equal(observations.length,2)
 assert(calls.every(c=>c.options.body==='{}'&&!c.options.headers.authorization&&c.options.redirect==='error'))
 const controller=new AbortController();controller.abort()
 await assert.rejects(warmLocalHostReceiver('http://localhost:13020',{signal:controller.signal,fetchImpl:async()=>{
  throw new DOMException('cold route','TimeoutError')
 }}),error=>error.diagnostic?.reason==='STARTUP_ABORTED')
})
for(const mode of ['standalone','integrated']) test('local:host binds the owned PostgreSQL schema in '+mode,async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'pdm-host-entry-'))
 const server=createServer(socket=>socket.end())
 let probes=0
 const receiver=createHttpServer((_request,response)=>{
   if(_request.url==='/login'){response.writeHead(200);response.end();return}
   probes++;response.writeHead(401,{'content-type':'application/json'});response.end(JSON.stringify({code:'pdm_revocation_caller_invalid'}))
 })
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  await new Promise((resolve,reject)=>{receiver.once('error',reject);receiver.listen(0,'127.0.0.1',resolve)})
  const databasePort=server.address().port
  const appOrigin='http://127.0.0.1:'+receiver.address().port
  await mkdir(path.join(root,'scripts/lib'),{recursive:true})
  await mkdir(path.join(root,'node_modules/next/dist/bin'),{recursive:true})
  await prepareHostDependencies(root)
  await copyFile(new URL('./local-host.mjs',import.meta.url),path.join(root,'scripts/local-host.mjs'))
  await copyFile(new URL('./lib/local-host-options.mjs',import.meta.url),path.join(root,'scripts/lib/local-host-options.mjs'))
  await copyFile(new URL('./local-host-next.mjs',import.meta.url),path.join(root,'scripts/local-host-next.mjs'))
  await copyFile(new URL('./local-host-receiver.mjs',import.meta.url),path.join(root,'scripts/local-host-receiver.mjs'))
  await writeFile(path.join(root,'scripts/prepare-dev-082-ocr-assets.mjs'),`import fs from 'node:fs';fs.writeFileSync('assets-ready','ready')`)
  // This entrypoint test observes only the environment delivered to Next.
  // App authentication and database behavior have separate real PG coverage.
  await writeFile(path.join(root,'node_modules/next/dist/bin/next'),`console.log(JSON.stringify({
    boundary:process.env.DEV010_N2_DATABASE_BOUNDARY,mode:process.env.PDM_LOCAL_HOST_MODE,
    data:process.env.PDM_DATA_DIR,repository:process.env.PDM_REPOSITORY_DIR,
    sandbox:process.env.PDM_LOCAL_PRINCIPAL_SANDBOX,origin:process.env.PDM_PUBLIC_BASE_URL,
    assetsPrepared:require('node:fs').readFileSync('assets-ready','utf8')==='ready'
  }));setTimeout(()=>process.exit(0),300)`)
  const binding=path.join(root,'binding.json'),data=path.join(root,'isolated-data'),repository=path.join(root,'files')
  await writeFile(binding,JSON.stringify({version:1,dataServiceMode:'external',
   databaseUrl:`postgresql://runtime:fixture@127.0.0.1:${databasePort}/jenfu_local_entry`,
   dataDirectory:data,repositoryDirectory:repository,origins:{standalone:appOrigin,integrated:appOrigin},
   sessionKeys:{standalone:'s'.repeat(43),integrated:'i'.repeat(43)},callerToken:'t'.repeat(43),platformOrigin:'http://localhost:12000'}))
  const child=await execute(process.execPath,['scripts/local-host.mjs',...(mode==='integrated'?['--integrated']:[])],
   {cwd:root,windowsHide:true,env:{...process.env,PDM_LOCAL_HOST_BINDING:binding,PDM_LOCAL_PRINCIPAL_SANDBOX:'1'},timeout:15000})
  const events=child.stdout.trim().split('\n').map(JSON.parse)
  assert.ok(child.stderr.includes(`Local URL: ${appOrigin}`))
  assert.deepEqual(events.find(row=>row.boundary),{boundary:'required',mode,data,repository,origin:appOrigin,assetsPrepared:true})
  assert.equal(probes,mode==='integrated'?2:0)
  assert.equal(events.filter(row=>row.event==='LOCAL_HOST_RECEIVER_READY').length,mode==='integrated'?1:0)
  if(mode==='standalone'){
    await writeFile(path.join(root,'package-lock.json'),JSON.stringify({packages:{'node_modules/@next/env':{version:'16.4.6'}}}))
    await rm(path.join(root,'node_modules/@next/env/index.js'))
    await assert.rejects(execute(process.execPath,['scripts/local-host.mjs'],{
      cwd:root,windowsHide:true,env:{...process.env,PDM_LOCAL_HOST_BINDING:binding},timeout:10000
    }),error=>{
      assert.match(error.stderr,/LOCAL_DEPENDENCIES_INVALID: 1 .*@next\/env/)
      assert.doesNotMatch(error.stderr,/Local URL:/)
      return true
    })
  }
 }finally{
  await new Promise(resolve=>server.close(resolve))
  await new Promise(resolve=>receiver.close(resolve))
  if(!root.startsWith(path.join(tmpdir(),'pdm-host-entry-')))throw new Error('CLEANUP_TARGET_INVALID')
  await rm(root,{recursive:true,force:true})
 }
})

for (const scenario of ['shutdown','disconnect','during-acquire','during-next-start','release-failure','slow-acquire']) test('private IPC cleanup: '+scenario,async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'pdm-host-entry-')),server=createServer(socket=>socket.end())
 let child
 const readEvents=async()=>{const value=await readFile(path.join(root,'events.jsonl'),'utf8').catch(()=> '');return value.trim()?value.trim().split('\n').map(JSON.parse):[]}
 const waitFor=async predicate=>{
  const deadline=Date.now()+(scenario==='slow-acquire'?45000:10000)
  while(Date.now()<deadline){const events=await readEvents();if(predicate(events))return events;await new Promise(resolve=>setTimeout(resolve,20))}
  throw new Error('FIXTURE_EVENT_TIMEOUT')
 }
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  await mkdir(path.join(root,'scripts/lib'),{recursive:true});await mkdir(path.join(root,'node_modules/next/dist/bin'),{recursive:true})
  await prepareHostDependencies(root)
  for(const name of ['local-host.mjs','local-host-next.mjs','local-host-receiver.mjs'])await copyFile(new URL('./'+name,import.meta.url),path.join(root,'scripts',name))
  await copyFile(new URL('./lib/local-host-options.mjs',import.meta.url),path.join(root,'scripts/lib/local-host-options.mjs'))
  await writeFile(path.join(root,'scripts/prepare-dev-082-ocr-assets.mjs'),'')
  await writeFile(path.join(root,'node_modules/next/dist/bin/next'),`
   const fs=require('node:fs'),record=event=>fs.appendFileSync('events.jsonl',JSON.stringify(event)+'\\n');
   record({event:'next-loading'});
   setTimeout(()=>{
    process.on('SIGTERM',()=>{record({event:'next-stop'});setTimeout(()=>{record({event:'next-closed'});process.exit(0)},120)});
    record({event:'next-ready'});
   },${scenario==='during-next-start'?250:0});
   setInterval(()=>{},1000);
  `)
  const port=server.address().port,lease='fixture-original-lease',binding=path.join(root,'binding.json')
  await writeFile(path.join(root,'data-cli.mjs'),`
   import fs from 'node:fs';
   const args=process.argv.slice(2),value=key=>args[args.indexOf(key)+1],record=event=>fs.appendFileSync('events.jsonl',JSON.stringify(event)+'\\n');
   const common={consumer:value('--consumer'),binding:value('--binding'),worktree:value('--worktree')};
   if(args[0]==='acquire'){
    record({event:'acquire',at:Date.now(),...common});
    await new Promise(resolve=>setTimeout(resolve,${scenario==='slow-acquire'?31000:scenario==='during-acquire'?300:0}));
    ${scenario==='slow-acquire'?"record({event:'acquire-complete',at:Date.now()});":''}
    console.log(JSON.stringify({host:'127.0.0.1',port:${port},lease:'${lease}'}));
   }else{
    record({event:'release',lease:value('--lease'),...common});
    await new Promise(resolve=>setTimeout(resolve,100));
    record({event:'release-complete'});
    ${scenario==='release-failure'?"console.error('PRIVATE_BINDING_TOKEN_SHOULD_NOT_APPEAR '+value('--binding'));process.exit(2)":'console.log(JSON.stringify({released:true}))'};
   }
  `)
  await writeFile(binding,JSON.stringify({version:1,databaseUrl:`postgresql://runtime:fixture@127.0.0.1:${port}/jenfu_local_entry`,
   dataDirectory:path.join(root,'data-isolated'),repositoryDirectory:path.join(root,'files'),
   dataServiceCli:path.join(root,'data-cli.mjs'),dataServiceBinding:path.join(root,'data-binding.json'),
   sessionKeys:{standalone:'s'.repeat(43)}}))
  child=spawn(process.execPath,['scripts/local-host.mjs'],{cwd:root,env:{...process.env,PDM_LOCAL_HOST_BINDING:binding},
   windowsHide:true,stdio:['ignore','pipe','pipe','ipc']})
  let stderr='';child.stderr.on('data',data=>{stderr+=data})
  const exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}))})
  await waitFor(events=>events.some(e=>e.event===(scenario==='during-acquire'?'acquire':scenario==='during-next-start'?'next-loading':'next-ready')))
  if(scenario==='during-acquire'||scenario==='during-next-start')child.send('shutdown')
  else if(scenario==='disconnect')child.disconnect()
  else{
   child.send({type:'shutdown'});child.send('stop');
   await new Promise(resolve=>setTimeout(resolve,80))
   assert(!(await readEvents()).some(e=>e.event==='next-stop'))
   child.send('shutdown');child.send('shutdown')
  }
  const exit=await Promise.race([exited,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(new Error('WRAPPER_EXIT_TIMEOUT: '+stderr)),10000);timer.unref()})])
  const events=await readEvents(),acquire=events.find(e=>e.event==='acquire'),release=events.find(e=>e.event==='release')
  assert.equal(exit.signal,null);assert.equal(exit.code,scenario==='release-failure'?1:0,stderr)
  assert.equal(events.filter(e=>e.event==='release').length,1)
  assert.equal(release.lease,lease);assert.equal(release.consumer,acquire.consumer);assert.equal(release.binding,acquire.binding);assert.equal(release.worktree,acquire.worktree)
  assert.equal(events.at(-1).event,'release-complete')
  if(scenario==='slow-acquire') {
   const completed=events.find(e=>e.event==='acquire-complete')
   assert(completed.at-acquire.at>30000,'Acquire must actually outlast the old 30s limit')
   assert(events.findIndex(e=>e.event==='acquire-complete')<events.findIndex(e=>e.event==='next-loading'))
   assert(events.findIndex(e=>e.event==='next-ready')<events.findIndex(e=>e.event==='release'))
  }
  if(scenario==='release-failure') {
   assert.match(stderr,/LOCAL_HOST_DATA_SERVICE_FAILED/)
   assert.match(stderr,/operation: 'release'/)
   assert.match(stderr,/timeoutMs: 180000/)
   assert.match(stderr,/exitCode: 2/)
   assert(!stderr.includes('PRIVATE_BINDING_TOKEN_SHOULD_NOT_APPEAR'))
   assert(!stderr.includes(path.join(root,'data-binding.json')))
  }
  if(scenario==='during-acquire')assert(!events.some(e=>e.event==='next-ready'))
  else{
   assert.equal(events.filter(e=>e.event==='next-stop').length,1)
   assert(events.findIndex(e=>e.event==='next-closed')<events.findIndex(e=>e.event==='release'))
  }
 }finally{
  if(child?.connected)child.send('shutdown')
  await new Promise(resolve=>server.close(resolve))
  if(!root.startsWith(path.join(tmpdir(),'pdm-host-entry-')))throw new Error('CLEANUP_TARGET_INVALID')
  await rm(root,{recursive:true,force:true})
 }
})
