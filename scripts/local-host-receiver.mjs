import { setTimeout as delay } from 'node:timers/promises'

function loopbackOrigin(value) {
  const url = URL.parse(value ?? '')
  return url?.origin === value && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
}

export function localHostDevelopmentEntries(env = process.env) {
  if (env.NODE_ENV !== 'development' || env.PDM_LOCAL_HOST_MODE !== 'integrated' ||
      env.JENFU_LOCAL_HOST_MODE !== 'integrated' || !loopbackOrigin(env.PDM_PUBLIC_BASE_URL) ||
      ['K_SERVICE', 'K_REVISION', 'FUNCTION_TARGET', 'FIREBASE_CONFIG'].some(key => env[key])) return undefined
  // Keep recently compiled local routes through one bounded owner exchange.
  // No polling or authority read is involved; production and standalone use defaults.
  return { maxInactiveAge: 5 * 60 * 1000, pagesBufferLength: 4 }
}

export async function warmLocalHostReceiver(origin, { signal, fetchImpl = fetch } = {}) {
  if (!loopbackOrigin(origin)) throw new Error('LOCAL_HOST_RECEIVER_ORIGIN_INVALID')
  const deadline = Date.now() + 90000, observations = []
  for (const suffix of ['/readback', '']) {
    const pathname = '/api/internal/pdm-session-revocation/v1' + suffix
    for (;;) {
      const started = Date.now()
      try {
        const response = await fetchImpl(origin + pathname, { method: 'POST', redirect: 'error',
          signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(Math.min(30000, Math.max(1, deadline - started)))]),
          headers: { 'content-type': 'application/json' }, body: '{}' })
        const body = await response.json()
        if (response.status !== 401 || body?.code !== 'pdm_revocation_caller_invalid') throw new Error('LOCAL_HOST_RECEIVER_WARMUP_FAILED')
        observations.push({ pathname, status: response.status, code: body.code, elapsedMs: Date.now() - started })
        break
      } catch (error) {
        // Only connection refusal before listen is retried; no authenticated command exists.
        if (error?.cause?.code !== 'ECONNREFUSED' || signal?.aborted || Date.now() >= deadline) throw new Error('LOCAL_HOST_RECEIVER_WARMUP_FAILED')
        await delay(250, undefined, { signal })
      }
    }
  }
  return observations
}
