import {createRequire} from 'node:module'
import {appendFileSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {createHash} from 'node:crypto'
const file=process.env.PDM_DEV021_TRACE_FILE
if(file&&process.env.NODE_ENV==='development'&&['standalone','integrated'].includes(process.env.PDM_LOCAL_HOST_MODE)){
 if(process.env.K_SERVICE||process.env.K_REVISION||process.env.FUNCTION_TARGET||process.env.FIREBASE_CONFIG)throw new Error('PDM_DEV021_TRACE_CLOUD_FORBIDDEN')
 const root=fileURLToPath(new URL('../../',import.meta.url)),relative=path.relative(path.join(root,'.tmp'),path.resolve(file))
 if(!path.isAbsolute(file)||!relative||relative.startsWith('..')||path.isAbsolute(relative))throw new Error('PDM_DEV021_TRACE_TARGET_INVALID')
 const record=event=>appendFileSync(file,JSON.stringify({at:Date.now(),pid:process.pid,...event})+'\n',{mode:0o600})
 const pg=createRequire(new URL('../../package.json',import.meta.url))('pg'),original=pg.Client.prototype.query
 pg.Client.prototype.query=function(...args){
  const sql=typeof args[0]==='string'?args[0]:args[0]?.text
  if(typeof sql==='string'){
   const effective=/\b(?:read_principal_session_authority_v2|ensure_principal_session_account_v3)\s*\(/iu.test(sql)
   const upstream=effective||/\b(?:orgmaster|platform)_contract\s*\./iu.test(sql)
   record({kind:effective?'effective-authority':upstream?'upstream-sql':'local-sql',sqlSha256:createHash('sha256').update(sql).digest('hex'),functions:[...sql.matchAll(/\bai_pdm_core\.([a-z0-9_]+)\s*\(/giu)].map(match=>match[1])})
  }
  return original.apply(this,args)
 }
 const originalFetch=globalThis.fetch
 globalThis.fetch=function(input,...args){
  const url=new URL(typeof input==='string'||input instanceof URL?input:input.url),own=new URL(process.env.PDM_PUBLIC_BASE_URL)
  if(!(url.protocol===own.protocol&&url.port===own.port&&['localhost','127.0.0.1'].includes(url.hostname)))record({kind:'upstream-http',origin:url.origin,pathSha256:createHash('sha256').update(url.pathname).digest('hex')})
  return originalFetch.call(this,input,...args)
 }
 record({kind:'hook-ready',hookSha256:createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex')})
}
