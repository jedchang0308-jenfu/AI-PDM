import path from 'node:path'
export function resolveLocalHostOptions(args, root, environment = process.env) {
  if (args.includes('--integrated') && args.includes('--standalone')) throw new Error('LOCAL_HOST_MODE_CONFLICT')
  for (const arg of args) if (!['--standalone', '--integrated', '--check', '--no-browser'].includes(arg)) throw new Error('LOCAL_HOST_OPTION_INVALID')
  const filename = environment.PDM_LOCAL_HOST_BINDING ?? path.join(root, '.local-host.local.json')
  if (!path.isAbsolute(filename)) throw new Error('Set PDM_LOCAL_HOST_BINDING to an absolute private JSON binding.')
  return { filename, mode: args.includes('--integrated') ? 'integrated' : 'standalone' }
}
