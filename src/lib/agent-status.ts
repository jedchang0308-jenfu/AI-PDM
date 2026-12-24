import {jenfuSsoServiceToken} from '@/lib/jenfu-sso-handoff'
import { verifiedStaging, aiStaging } from './ai-staging'
const productionPortal = 'https://jenfu-platform-prod-9536592944.asia-east1.run.app'

export async function agentStatus(principalId:string, employeeId:string|null) {
  const staging = verifiedStaging()
  const portal = staging ? aiStaging.PDM_AI_PLATFORM_ORIGIN : productionPortal
  if (!principalId || !(employeeId && process.env.PDM_AI_ENABLED === '1' && (staging || process.env.PDM_AI_ENVIRONMENT === 'production') && process.env.PDM_AI_PLATFORM_ORIGIN === portal)) throw Error('agent_unavailable')
  const token = await jenfuSsoServiceToken(portal)
  const response = await fetch(portal+'/api/ai/v1/site-status', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(6000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({appKey:'ai_pdm',principalId,employeeId})
  })
  if (!response.ok) throw Error('agent_unavailable')
  const data = await response.json() as {status?:unknown}
  if (data.status !== 'ready' && data.status !== 'recent' && data.status !== 'empty') throw Error('agent_unavailable')
  return {status:data.status}
}
