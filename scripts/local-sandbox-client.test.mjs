import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import test from 'node:test'
import{resolveDevLocalInvocation}from'./lib/dev-local-invocation.mjs'
test('retired daily wrapper is absent and default uses the App-owned native host',()=>{
 assert.equal(existsSync(new URL('./local-sandbox-client.mjs',import.meta.url)),false)
 const result=resolveDevLocalInvocation([])
 assert.equal(result.entry,'../local-host.mjs')
 assert.equal(result.mode,'solo')
 assert.deepEqual(result.args,['--standalone'])
})
