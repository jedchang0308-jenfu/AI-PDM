import {test} from 'node:test'
import assert from 'node:assert/strict'
import {safeFailure} from './safe-window-error.mjs'
test('network diagnostics never persist Playwright headers or callback credentials',()=>{
 const secret='private-fixture-cookie-and-code'
 const error=Object.assign(new Error('connect ECONNREFUSED; cookie: '+secret+'; GET /callback?code='+secret),{name:'AggregateError',stack:secret})
 const result=safeFailure(error)
 assert.equal(result.code,'ECONNREFUSED');assert(!JSON.stringify(result).includes(secret))
 assert.deepEqual(Object.keys(result).sort(),['code','kind'])
})
test('assertion diagnostics retain numeric counts but never arbitrary private values',()=>{
 const secret={cookie:'sensitive-fixture',callback:'private-fixture'}
 const result=safeFailure(Object.assign(new Error('contains-private-details'),{code:'ERR_ASSERTION',actual:secret,expected:1}))
 assert.equal(result.code,'ASSERTION_FAILED');assert.equal(result.expected,1);assert(!('actual'in result));assert(!JSON.stringify(result).includes('sensitive-fixture'))
 assert.deepEqual(safeFailure(new Error('NOT_RUN_MEASUREMENT_NOT_ENABLED')),{code:'NOT_RUN_MEASUREMENT_NOT_ENABLED',kind:'Error'})
})
