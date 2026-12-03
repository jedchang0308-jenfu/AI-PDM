import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtemp, mkdir, copyFile, writeFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {createServer} from 'node:net'
import {execFile} from 'node:child_process'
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
  await writeFile(path.join(root,'scripts/prepare-dev-082-ocr-assets.mjs'),`import fs from 'node:fs';fs.writeFileSync('assets-ready','ready')`)
  // This entrypoint test observes only the environment delivered to Next.
  // App authentication and database behavior have separate real PG coverage.
  await writeFile(path.join(root,'node_modules/next/dist/bin/next'),`console.log(JSON.stringify({
    boundary:process.env.DEV010_N2_DATABASE_BOUNDARY,mode:process.env.PDM_LOCAL_HOST_MODE,
    data:process.env.PDM_DATA_DIR,repository:process.env.PDM_REPOSITORY_DIR,
    sandbox:process.env.PDM_LOCAL_PRINCIPAL_SANDBOX,origin:process.env.PDM_PUBLIC_BASE_URL,
    assetsPrepared:require('node:fs').readFileSync('assets-ready','utf8')==='ready'
  }))`)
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
