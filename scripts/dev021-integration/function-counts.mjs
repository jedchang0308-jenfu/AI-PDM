import fs from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'
import {createHash} from 'node:crypto'
const base=path.resolve('.tmp/dev021-integration')
export async function captureFunctionCounts(){
 const binding=JSON.parse(await fs.readFile(path.join(base,'private/binding.json'),'utf8'))
 const coverage=JSON.parse(await fs.readFile(path.join(base,'upstream-coverage.json'),'utf8'))
 const tracked=[...coverage.upstreamCapable,...coverage.upstreamFunctions],oids=tracked.map(f=>Number(f.oid))
 const client=new pg.Client({connectionString:binding.databaseUrl});await client.connect()
 try{
  const target=(await client.query("select current_database() as database,inet_server_port() as port,current_setting('track_functions') as track_functions")).rows[0]
  if(target.database!=='jenfu_local_shared_daily'||target.port!==53461)throw new Error('TARGET_MISMATCH')
  if(target.track_functions!=='all')throw new Error('NOT_RUN_NESTED_FUNCTION_TRACKING_UNAVAILABLE')
  await client.query('select pg_stat_clear_snapshot()')
  const rows=(await client.query('select p.oid::text as oid,coalesce(s.calls,0)::bigint as calls,pg_get_functiondef(p.oid) as definition from pg_proc p left join pg_stat_user_functions s on s.funcid=p.oid where p.oid=any($1::oid[])',[oids])).rows
  return {at:Date.now(),target,counts:tracked.map(f=>{
   const row=rows.find(r=>r.oid===f.oid),hash=row&&createHash('sha256').update(row.definition).digest('hex')
   if(hash!==f.definitionSha256)throw new Error('NOT_RUN_FUNCTION_DEFINITION_CHANGED')
   return {oid:f.oid,schema:f.schema,name:f.name,arguments:f.arguments,definitionSha256:hash,calls:Number(row.calls)}
  })}
 }finally{await client.end()}
}
export function functionDelta(before,after){
 return before.counts.map(old=>{const next=after.counts.find(row=>row.oid===old.oid);if(!next||next.definitionSha256!==old.definitionSha256||next.calls<old.calls)throw new Error('FUNCTION_COUNTER_SOURCE_OR_RESET_DRIFT');return {...old,calls:next.calls-old.calls}})
}
