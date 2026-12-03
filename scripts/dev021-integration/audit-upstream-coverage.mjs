import fs from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'
import {createHash} from 'node:crypto'
const base=path.resolve('.tmp/dev021-integration'),binding=JSON.parse(await fs.readFile(path.join(base,'private/binding.json'),'utf8'))
const client=new pg.Client({connectionString:binding.databaseUrl});await client.connect()
try{
 const target=(await client.query("select current_database() as database,inet_server_port() as port,current_setting('track_functions') as track_functions")).rows[0]
 if(target.database!=='jenfu_local_shared_daily'||target.port!==53461)throw new Error('TARGET_MISMATCH')
 const functions=(await client.query(`select p.oid::text as oid,n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as arguments,l.lanname as language,p.prosecdef as security_definer,pg_get_functiondef(p.oid) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang where n.nspname in ('ai_pdm_core','ai_pdm_contract','orgmaster_contract','platform_contract') order by n.nspname,p.proname,arguments`)).rows
 const views=(await client.query(`select n.nspname as schema,c.relname as name,pg_get_viewdef(c.oid,true) as definition from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('v','m') and n.nspname in ('ai_pdm_core','ai_pdm_contract','orgmaster_contract','platform_contract')`)).rows
 const hash=text=>createHash('sha256').update(text).digest('hex')
 const refs=definition=>[...new Set([...definition.matchAll(/\b(ai_pdm_core|ai_pdm_contract|orgmaster_contract|platform_contract)\s*\.\s*([a-z0-9_]+)/giu)].map(m=>m[1].toLowerCase()+'.'+m[2].toLowerCase()))]
 const objects=[...functions.map(f=>({...f,kind:'function',key:f.schema+'.'+f.name})),...views.map(v=>({...v,kind:'view',key:v.schema+'.'+v.name}))]
 const byKey=new Map();for(const item of objects){const list=byKey.get(item.key)??[];list.push(item);byKey.set(item.key,list)}
 function upstream(object,seen=new Set()){
  if(seen.has(object.key))return false;seen.add(object.key)
  for(const ref of refs(object.definition)){
   if(ref.startsWith('orgmaster_contract.')||ref.startsWith('platform_contract.'))return true
   if((byKey.get(ref)??[]).some(callee=>upstream(callee,new Set(seen))))return true
  }
  return false
 }
 const own=functions.filter(f=>f.schema==='ai_pdm_core'||f.schema==='ai_pdm_contract')
 const upstreamCapable=own.filter(f=>upstream(f)).map(({definition,...f})=>({...f,definitionSha256:hash(definition),references:refs(definition)}))
 const upstreamFunctions=functions.filter(f=>['orgmaster_contract','platform_contract'].includes(f.schema)).map(({definition,...f})=>({...f,definitionSha256:hash(definition),references:refs(definition)}))
 const triggers=(await client.query(`select c.relname as table_name,t.tgname as trigger_name,p.oid::text as function_oid,p.proname as function_name
  from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid
  where not t.tgisinternal and n.nspname='ai_pdm_core'`)).rows
 const sourceFiles=['src/lib/jenfu-sso-handoff.ts','src/lib/jenfu-principal-handoff-session-service.ts','src/lib/jenfu-principal-request-guard.ts','src/lib/jenfu-principal-http.ts','src/lib/pdm-principal-dev087-route.ts','src/lib/jenfu-principal-permission-service.ts','src/lib/principal-session-permission-snapshot.ts','src/lib/jenfu-principal-session-registry.ts','src/lib/role-policy-apply-authorization.ts','src/lib/role-policy-service.ts','src/lib/db-async-provider.ts']
 const sourceBindings=Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,hash(await fs.readFile(file))])))
 const result={target,scope:'read-only catalog definition hashes and schema-qualified reference graph; no SQL text/parameters emitted',sourceBindings,
  transport:{activeIntegratedLocal:'jenfuSsoServiceToken returns configured local caller before GoogleAuth; /api/sso/token uses global fetch',ordinaryProtectedScope:'native snapshot guard + numbering permissions + drawing work read/update + local repository file read',excluded:'production GoogleAuth/gaxios, device enrollment, migration/cutover diagnostics, command receivers/reviewer bootstrap/publication readback; not ordinary user authorization cases'},
  positiveControlRequired:['Every actual Next server worker listener PID has same-hash hook-ready.','Normal App SSO callback observes one native authority read/provision entrypoint and nested effective-grant function count; no mocked login.','Ordinary read/write requires localSql>0, driver auth calls0, outbound HTTP0, and nested upstream-capable function counter deltas0.'],
  ownFunctionCount:own.length,upstreamCapable,upstreamFunctions,triggers,
  limitations:['Reference graph conservatively includes all overloads and branches; actual calls need measured function statistics.','track_functions currently '+target.track_functions+'; null statistics are not zero.','SQL inlining may omit individual SQL function rows; enclosing SECURITY DEFINER/PL functions and upstream-capable own entrypoints must provide coverage.','Preload covers pg.Client and global fetch; source-bound active local flow excludes GoogleAuth/gaxios. No production/other app transport claim.']}
 await fs.writeFile(path.join(base,'upstream-coverage.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:'AUDIT_PREPARED_NOT_ACCEPTANCE_PASS',ownFunctionCount:own.length,upstreamCapableOwnFunctions:upstreamCapable.map(f=>f.name),upstreamFunctionCount:upstreamFunctions.length,triggers,target,evidence:path.join(base,'upstream-coverage.json')}))
}finally{await client.end()}
