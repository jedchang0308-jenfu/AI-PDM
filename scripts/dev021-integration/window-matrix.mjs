import fs from 'node:fs'
import assert from 'node:assert/strict'
import {resolvePrincipalSessionPermissions} from '../../src/lib/principal-session-permission-snapshot.ts'
// Called separately as an owner read-only replay of the actual issued snapshot.
// This process is not part of measured App login or general operations.
const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
const registry=JSON.parse(fs.readFileSync('config/access-control/role-policy-editor-registry.v3.json','utf8'))
const manifest=JSON.parse(fs.readFileSync('config/access-control/jenfu-route-permission-map.v2.json','utf8'))
const operations=new Map()
for(const operation of [...registry.businessActions,...registry.legacyBindings])operations.set(operation.kind+':'+operation.code,{permissionKind:operation.kind,permissionCode:operation.code})
for(const entry of manifest.entries)if(entry.authorizationMode==='permission')operations.set('action:'+entry.permissionCode,{permissionKind:'action',permissionCode:entry.permissionCode})
assert(input.snapshot.applicationAdministrator,'ACTUAL_SNAPSHOT_HAS_NO_APP_ADMIN')
const results=[]
for(const group of ['drawing','part','model','transfer']){
 const requested=[...operations.values()].map(op=>({...op,resourceGroup:group}))
 const allowed=resolvePrincipalSessionPermissions(input.snapshot,input.actor,requested,{workspaceCode:input.actor.companyId}).filter(r=>r.allowed).length
 const deniedCrossCompany=resolvePrincipalSessionPermissions(input.snapshot,input.actor,requested,{workspaceCode:'dev021-unrelated-company'}).filter(r=>!r.allowed).length
 assert.equal(allowed,operations.size);assert.equal(deniedCrossCompany,operations.size);results.push({group,allowed,deniedCrossCompany})
}
console.log(JSON.stringify({result:'PASS',scope:'owner read-only replay of actual issued native snapshot',operationCount:operations.size,permissionManifestEntries:manifest.entries.filter(e=>e.authorizationMode==='permission').length,results}))
