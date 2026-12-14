import path from 'node:path'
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
