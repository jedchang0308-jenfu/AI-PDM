export function resolveDevLocalInvocation(args) {
  const explicit = args[0] && !args[0].startsWith('-')
  const mode = explicit ? args[0] : 'solo'
  if (!['solo', 'joint'].includes(mode)) throw new Error('DEV_LOCAL_MODE_INVALID: expected solo or joint')
  const forwarded = explicit ? args.slice(1) : [...args]
  let action = 'start'
  const native = []
  for (let index = 0; index < forwarded.length; index++) {
    const arg = forwarded[index]
    if (['--stop', '--status'].includes(arg)) {
      if (action !== 'start') throw new Error('DEV_LOCAL_ACTION_CONFLICT')
      action = arg.slice(2)
    } else if (['--no-browser', '--check'].includes(arg)) native.push(arg)
    else throw new Error('DEV_LOCAL_OPTION_INVALID: unsupported option ' + arg)
  }
  if (action !== 'start' && native.includes('--check')) throw new Error('DEV_LOCAL_ACTION_CONFLICT')
  return { mode, action, entry: '../local-host.mjs', args: [mode === 'solo' ? '--standalone' : '--integrated'].concat(native) }
}
