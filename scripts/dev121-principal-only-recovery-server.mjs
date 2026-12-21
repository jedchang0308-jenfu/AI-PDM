import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function recoveryResponse(method, pathname, probe = '/login') {
  const body = '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AI-PDM 維護中</title><body><main><h1>AI-PDM 暫時維護中</h1><p>系統更新中，目前暫停儲存。每分鐘自動檢查一次。</p><a href="/">立即重試</a></main><script>let busy=false,timer;async function check(){;  if(busy||document.hidden)return;  busy=true;  clearTimeout(timer);  try{    const response=await fetch(\'/api/service-status\',{cache:\'no-store\',credentials:\'omit\',redirect:\'error\',signal:AbortSignal.timeout(8000)});    const status=await response.json();    if(response.ok&&status.version===1&&status.state===\'ready\'&&Date.parse(status.expiresAt)>Date.now()){;      location.replace(\'/\');      return;    }  }catch{};  busy=false;  timer=setTimeout(check,60000);};document.addEventListener(\'visibilitychange\',check);window.addEventListener(\'online\',check);window.addEventListener(\'pageshow\',check);check()</script></body></html>'

  const api = pathname.startsWith('/api/')
  const now = Date.now()
  const startupProbe = method === 'GET' && pathname === probe
  return {
    status: startupProbe ? 200 : 503,
    headers: {
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'; script-src 'sha256-UJMQFxLVc7wkfPM7MtVkjmM2ulxvXzXIDTlmGfQeRng='; connect-src 'self'; base-uri 'none'; form-action 'none'",
      'content-type': api ? 'application/json' : 'text/html; charset=utf-8',
      'retry-after': '60',
      'x-content-type-options': 'nosniff',
    },
    body: api ? JSON.stringify({ code: 'SERVICE_MAINTENANCE', retryAfterSeconds: 60,
      ...(pathname === '/api/service-status' ? { version: 1, state: 'maintenance', scope: 'all', eventId: 'pdm-maintenance',
        updatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 90000).toISOString() } : {}) }) : body,
  }
}

export function createRecoveryServer() {
  return createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
    const result = recoveryResponse(request.method, pathname)
    response.writeHead(result.status, result.headers)
    response.end(request.method === 'HEAD' ? undefined : result.body)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? '8080')
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('RECOVERY_PORT_INVALID')
  createRecoveryServer().listen(port, '0.0.0.0')
}
