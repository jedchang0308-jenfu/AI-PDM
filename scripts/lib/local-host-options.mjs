import path from 'node:path'
import { fork } from 'node:child_process'

export function startSoloParsers({ mode, origin, root, filename }, launch = fork, platform = process.platform) {
  if (mode !== 'standalone' || !['http://localhost:1021', 'http://127.0.0.1:1021'].includes(origin)) return
  if (platform !== 'win32') {
    console.warn('本機 CAD 解析需要 Windows，網站可繼續使用。')
    return
  }
  const workers = new Map()
  let closing
  for (const account of ['administrator', 'engineer']) {
    const warn = () => console.warn(`本機解析機未啟動或已中斷（${account}），請檢查 Windows 解析服務。網站仍可使用。`)
    try {
      const worker = launch(path.join(root, 'scripts/local-parser.mjs'), [account], {
        cwd: root, windowsHide: true, env: { ...process.env, PDM_LOCAL_HOST_BINDING: filename },
        stdio: ['ignore', 'inherit', 'inherit', 'ipc']
      })
      const done = new Promise(resolve => {
        worker.once('error', warn)
        worker.once('close', code => {
          workers.delete(worker)
          if (code !== 0) warn()
          resolve()
        })
      })
      workers.set(worker, done)
    } catch { warn() }
  }
  return {
    stop() {
      if (!closing) {
        closing = Promise.all(workers.values())
        for (const worker of workers.keys()) {
          if (worker.connected) worker.send('shutdown', () => {})
        }
      }
      return closing
    }
  }
}
export function localHostOrigin(binding, mode) {
  const origin = binding.origins?.[mode] ?? `http://localhost:${mode === 'standalone' ? 1021 : 1020}`
  const url = URL.parse(origin)
  if (binding.version !== 1 || url?.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.origin !== origin || !Number(url.port)) throw new Error('LOCAL_HOST_BINDING_INVALID')
  return origin
}
export function resolveLocalHostOptions(args, root, environment = process.env) {
  if (args.includes('--integrated') && args.includes('--standalone')) throw new Error('LOCAL_HOST_MODE_CONFLICT')
  for (const arg of args) if (!['--standalone', '--integrated', '--check', '--no-browser'].includes(arg)) throw new Error('LOCAL_HOST_OPTION_INVALID')
  const filename = environment.PDM_LOCAL_HOST_BINDING ?? path.join(root, '.local-host.local.json')
  if (!path.isAbsolute(filename)) throw new Error('Set PDM_LOCAL_HOST_BINDING to an absolute private JSON binding.')
  return { filename, mode: args.includes('--integrated') ? 'integrated' : 'standalone' }
}
