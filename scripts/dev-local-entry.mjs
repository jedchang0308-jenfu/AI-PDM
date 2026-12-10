import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDevLocalInvocation } from './lib/dev-local-invocation.mjs'
import { runManagedLocalHost } from './lib/dev-local-managed.mjs'
const invocation = resolveDevLocalInvocation(process.argv.slice(2))
const root = fileURLToPath(new URL('../', import.meta.url))
if (invocation.args.includes('--check')) {
  process.argv = [process.argv[0], process.argv[1], ...invocation.args]
  await import(new URL(invocation.entry, new URL('./lib/', import.meta.url)))
} else {
  await runManagedLocalHost({ root, controlDirectory: path.join(root, '.tmp', 'dev-local'), invocation })
}
