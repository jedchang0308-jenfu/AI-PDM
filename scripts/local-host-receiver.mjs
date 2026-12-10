import { setTimeout as delay } from 'node:timers/promises'

function loopbackOrigin(value) {
  const url = URL.parse(value ?? '')
  return url?.origin === value && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
}

export async function warmLocalHostReceiver(origin, { signal, fetchImpl = fetch } = {}) {
  if (!loopbackOrigin(origin)) throw new Error('LOCAL_HOST_RECEIVER_ORIGIN_INVALID')
  const deadline = Date.now() + 90000, observations = []
  for (const suffix of ['/readback', '']) {
    const pathname = '/api/internal/pdm-session-revocation/v1' + suffix
    for (;;) {
      const started = Date.now()
      let status = null, responseCode = null
      try {
        const response = await fetchImpl(origin + pathname, { method: 'POST', redirect: 'error',
          signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(Math.min(30000, Math.max(1, deadline - started)))]),
          headers: { 'content-type': 'application/json' }, body: '{}' })
        status = response.status
        const body = await response.json()
        responseCode = body?.code === 'pdm_revocation_caller_invalid' ? body.code : 'UNEXPECTED_CODE'
        if (response.status !== 401 || body?.code !== 'pdm_revocation_caller_invalid') throw new Error('LOCAL_HOST_RECEIVER_WARMUP_FAILED')
        observations.push({ pathname, status: response.status, code: body.code, elapsedMs: Date.now() - started })
        break
      } catch (error) {
        // A cold Next route can still be compiling when the first 30s probe
        // times out. Retry only transport failures without a response inside
        // the same 90s startup budget; this unauthenticated probe has no command.
        const retryable = error?.cause?.code === 'ECONNREFUSED' ||
          status === null && error?.name === 'TimeoutError'
        if (!retryable || signal?.aborted || Date.now() >= deadline) {
          const reason = signal?.aborted ? 'STARTUP_ABORTED' : status !== null ? 'UNEXPECTED_RESPONSE' :
            ['TimeoutError', 'AbortError'].includes(error?.name) ? 'REQUEST_TIMEOUT' :
              error?.cause?.code === 'ECONNREFUSED' ? 'LISTENER_UNAVAILABLE' : 'REQUEST_FAILED'
          throw Object.assign(new Error('LOCAL_HOST_RECEIVER_WARMUP_FAILED'), {
            diagnostic: { pathname, status, responseCode, reason, elapsedMs: Date.now() - started }
          })
        }
        await delay(250, undefined, { signal })
      }
    }
  }
  return observations
}
