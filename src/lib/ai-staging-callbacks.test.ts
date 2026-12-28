import {afterEach, expect, it, vi} from 'vitest'
import {aiStaging as config} from './ai-staging'
import {agentStatus} from './agent-status'
import {exchangeAiHandoff} from './ai-app-workload'
import {jenfuSsoServiceToken} from './jenfu-sso-handoff'
vi.mock('./jenfu-sso-handoff',()=>({jenfuSsoServiceToken:vi.fn()}))
const platform = config.PDM_AI_PLATFORM_ORIGIN
const appKey = 'ai_pdm'
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs()})

it('binds staging handoff and site status to the same verified portal and employee',async()=>{
  for(const [key,value] of Object.entries(config)) vi.stubEnv(key,value)
  const token=vi.mocked(jenfuSsoServiceToken).mockResolvedValue('synthetic')
  const exchange=exchangeAiHandoff
  const principal={principalId:'test',employeeId:'employee',identityIssuer:'https://accounts.google.com',identitySubject:'synthetic'}
  const grant={contractVersion:'jenfu.ai-app.v1',appKey,environment:'staging',principal,authEpoch:1,
    connectionId:crypto.randomUUID(),connectionGeneration:1,expiresAt:new Date(Date.now()+60000).toISOString(),
    authentication:{authenticatedAt:new Date().toISOString(),assuranceLevel:'aal1',context:{}}}
  const send=vi.fn().mockResolvedValueOnce(Response.json(grant)).mockResolvedValueOnce(Response.json({status:'recent'}))
  vi.stubGlobal('fetch',send)
  const handoff=await exchange('opaque')
  expect(handoff).toEqual(grant)
  await expect(agentStatus('test','employee')).resolves.toEqual({status:'recent'})
  expect(token.mock.calls).toEqual([[platform],[platform]])
  const [a,b]=send.mock.calls
  expect(a[0]).toBe(platform+'/api/ai/v1/handoffs/exchange')
  expect(b[0]).toBe(platform+'/api/ai/v1/site-status')
  for(const [,init] of [a,b]){
    expect(init.method).toBe('POST')
    expect(init.redirect).toBe('error')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer synthetic')
  }
  expect(JSON.parse(a[1].body)).toEqual({contractVersion:'jenfu.ai-app.v1',appKey,handoffCode:'opaque',loginSourceVersion:1})
  expect(JSON.parse(b[1].body)).toEqual({appKey,principalId:'test',employeeId:'employee'})
  await expect(agentStatus('test',null)).rejects.toThrow()
  expect(send).toHaveBeenCalledTimes(2)
  send.mockResolvedValueOnce(Response.json({status:'ready'},{status:503}))
  await expect(agentStatus('test','employee')).rejects.toThrow()
  send.mockResolvedValueOnce(new Response(null,{status:401}))
  await expect(exchange('invalid')).rejects.toMatchObject({status:401})
  expect(send).toHaveBeenCalledTimes(4)
})
