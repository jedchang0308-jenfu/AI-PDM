import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtemp, mkdir, copyFile, writeFile, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {createServer} from 'node:net'
import {execFile, spawn} from 'node:child_process'
import {promisify} from 'node:util'

const execute=promisify(execFile)
for(const mode of ['standalone','integrated']) test('local:host binds the owned PostgreSQL schema in '+mode,async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'pdm-host-entry-'))
 const server=createServer(socket=>socket.end())
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  const databasePort=server.address().port
  await mkdir(path.join(root,'scripts'),{recursive:true})
  await mkdir(path.join(root,'node_modules/next/dist/bin'),{recursive:true})
  await copyFile(new URL('./local-host.mjs',import.meta.url),path.join(root,'scripts/local-host.mjs'))
  await copyFile(new URL('./local-host-next.mjs',import.meta.url),path.join(root,'scripts/local-host-next.mjs'))
  await writeFile(path.join(root,'scripts/prepare-dev-082-ocr-assets.mjs'),`import fs from 'node:fs';fs.writeFileSync('assets-ready','ready')`)
  // This entrypoint test observes only the environment delivered to Next.
  // App authentication and database behavior have separate real PG coverage.
  await writeFile(path.join(root,'node_modules/next/dist/bin/next'),`console.log(JSON.stringify({
    boundary:process.env.DEV010_N2_DATABASE_BOUNDARY,mode:process.env.PDM_LOCAL_HOST_MODE,
    data:process.env.PDM_DATA_DIR,repository:process.env.PDM_REPOSITORY_DIR,
    sandbox:process.env.PDM_LOCAL_PRINCIPAL_SANDBOX,origin:process.env.PDM_PUBLIC_BASE_URL,
    assetsPrepared:require('node:fs').readFileSync('assets-ready','utf8')==='ready'
  }));process.exit(0)`)
  const binding=path.join(root,'binding.json'),data=path.join(root,'isolated-data'),repository=path.join(root,'files')
  await writeFile(binding,JSON.stringify({version:1,dataServiceMode:'external',
   databaseUrl:`postgresql://runtime:fixture@127.0.0.1:${databasePort}/jenfu_local_entry`,
   dataDirectory:data,repositoryDirectory:repository,origins:{standalone:'http://localhost:12021',integrated:'http://localhost:12020'},
   sessionKeys:{standalone:'s'.repeat(43),integrated:'i'.repeat(43)},callerToken:'t'.repeat(43),platformOrigin:'http://localhost:12000'}))
  const child=await execute(process.execPath,['scripts/local-host.mjs',...(mode==='integrated'?['--integrated']:[])],
   {cwd:root,windowsHide:true,env:{...process.env,PDM_LOCAL_HOST_BINDING:binding,PDM_LOCAL_PRINCIPAL_SANDBOX:'1'},timeout:15000})
  assert.deepEqual(JSON.parse(child.stdout),{boundary:'required',mode,data,repository,
   origin:mode==='standalone'?'http://localhost:12021':'http://localhost:12020',assetsPrepared:true})
 }finally{
  await new Promise(resolve=>server.close(resolve))
  if(!root.startsWith(path.join(tmpdir(),'pdm-host-entry-')))throw new Error('CLEANUP_TARGET_INVALID')
  await rm(root,{recursive:true,force:true})
 }
})

for (const scenario of ['shutdown','disconnect','during-acquire','during-next-start','release-failure']) test('private IPC cleanup: '+scenario,async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'pdm-host-entry-')),server=createServer(socket=>socket.end())
 let child
 const readEvents=async()=>{const value=await readFile(path.join(root,'events.jsonl'),'utf8').catch(()=> '');return value.trim()?value.trim().split('\n').map(JSON.parse):[]}
 const waitFor=async predicate=>{
  const deadline=Date.now()+10000
  while(Date.now()<deadline){const events=await readEvents();if(predicate(events))return events;await new Promise(resolve=>setTimeout(resolve,20))}
  throw new Error('FIXTURE_EVENT_TIMEOUT')
 }
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  await mkdir(path.join(root,'scripts'),{recursive:true});await mkdir(path.join(root,'node_modules/next/dist/bin'),{recursive:true})
  for(const name of ['local-host.mjs','local-host-next.mjs'])await copyFile(new URL('./'+name,import.meta.url),path.join(root,'scripts',name))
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
    record({event:'acquire',...common});
    await new Promise(resolve=>setTimeout(resolve,${scenario==='during-acquire'?300:0}));
    console.log(JSON.stringify({host:'127.0.0.1',port:${port},lease:'${lease}'}));
   }else{
    record({event:'release',lease:value('--lease'),...common});
    await new Promise(resolve=>setTimeout(resolve,100));
    record({event:'release-complete'});
    ${scenario==='release-failure'?'process.exit(2)':'console.log(JSON.stringify({released:true}))'};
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
