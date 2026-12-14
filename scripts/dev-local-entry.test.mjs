import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { resolveDevLocalInvocation } from './lib/dev-local-invocation.mjs'

const nativeEntry = '../local-host.mjs'
const soloArgs = ['--standalone']
const jointArgs = ['--integrated']

test('public modes have concrete native targets, default solo, and no legacy escape', () => {
  assert.deepEqual(resolveDevLocalInvocation([]), { mode: 'solo', action: 'start', entry: nativeEntry, args: soloArgs })
  assert.deepEqual(resolveDevLocalInvocation(['joint', '--no-browser']), { mode: 'joint', action: 'start', entry: nativeEntry, args: [...jointArgs, '--no-browser'] })
  assert.deepEqual(resolveDevLocalInvocation(['--status']), { mode: 'solo', action: 'status', entry: nativeEntry, args: soloArgs })
  assert.deepEqual(resolveDevLocalInvocation(['joint', '--stop']), { mode: 'joint', action: 'stop', entry: nativeEntry, args: jointArgs })
  for (const args of [['wrong-mode'], ['--legacy-binding', 'fixture.json'], ['--standalone'], ['--integrated'], ['--mode', 'standalone'], ['--stop', '--status'], ['--stop', '--check'], ['solo', 'joint']]) {
    assert.throws(() => resolveDevLocalInvocation(args), /DEV_LOCAL_/)
  }
})

test('real npm dispatch reaches native solo by default without a Platform checkout', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'dev021-cli-'))
  try {
    mkdirSync(path.join(root, 'scripts/lib'), { recursive: true })
    for (const file of ['dev-local-entry.mjs', 'lib/dev-local-invocation.mjs', 'lib/dev-local-managed.mjs', 'lib/local-host-options.mjs']) copyFileSync(new URL(file, import.meta.url), path.join(root, 'scripts', file))
    writeFileSync(path.join(root, '.local-host.local.json'), '{"version":1}')
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({ type: 'module', scripts: { 'dev:local': 'node scripts/dev-local-entry.mjs' } }))
    writeFileSync(path.join(root, 'scripts/lib', nativeEntry), "console.log(JSON.stringify({native:true,args:process.argv.slice(2)}))")
    const bundledNpm = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
    const npm = process.env.npm_execpath ?? (existsSync(bundledNpm) ? bundledNpm : undefined)
    const invoke = args => npm ? spawnSync(process.execPath, [npm, 'run', '--silent', 'dev:local', ...args], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000 }) : spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', '--silent', 'dev:local', ...args], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000, shell: process.platform === 'win32' })
    for (const [args, expected] of [[[], soloArgs], [['solo'], soloArgs], [['joint'], jointArgs], [['--', 'solo', '--no-browser'], [...soloArgs, '--no-browser']], [['--', '--check'], [...soloArgs, '--check']]]) {
      const result = invoke(args)
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(JSON.parse(result.stdout.trim()), { native: true, args: expected })
    }
    for (const args of [['--', '--status'], ['--', 'joint', '--stop']]) {
      const result = invoke(args)
      assert.equal(result.status, 0, result.stderr)
      assert.equal(JSON.parse(result.stdout.trim()).state, 'not-managed')
    }
    const invalid = invoke(['--', '--legacy-binding', 'fixture.json'])
    assert.notEqual(invalid.status, 0)
    assert.match(invalid.stderr, /DEV_LOCAL_OPTION_INVALID/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('BAT start, stop and status all select native solo explicitly', () => {
  for (const [file, args] of [['啟動本系統.bat', 'solo'], ['停止本系統.bat', 'solo --stop'], ['本系統狀態.bat', 'solo --status']]) {
    const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    assert.ok(source.includes('call npm.cmd run dev:local -- ' + args + '\n') || source.includes('call npm.cmd run dev:local -- ' + args + '\r\n'))
  }
})

import { resolveLocalHostOptions } from './lib/local-host-options.mjs'
test('private default and existing override preserve separate mode selection', () => {
  const root = process.cwd()
  assert.deepEqual(resolveLocalHostOptions(['--standalone'], root, {}), { filename: path.join(root, '.local-host.local.json'), mode: 'standalone' })
  assert.deepEqual(resolveLocalHostOptions(['--integrated', '--check'], root, {}), { filename: path.join(root, '.local-host.local.json'), mode: 'integrated' })
  const override = path.join(root, 'private.json')
  assert.equal(resolveLocalHostOptions([], root, { PDM_LOCAL_HOST_BINDING: override }).filename, override)
  assert.throws(() => resolveLocalHostOptions([], root, { PDM_LOCAL_HOST_BINDING: 'relative.json' }), /absolute private/)
  assert.throws(() => resolveLocalHostOptions(['--standalone', '--integrated'], root, {}), /MODE_CONFLICT/)
  assert.throws(() => resolveLocalHostOptions(['--unknown'], root, {}), /OPTION_INVALID/)
})

test('package source contract wires dispatcher and focused regressions', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.scripts['dev:local'], 'node scripts/dev-local-entry.mjs')
  assert.ok(pkg.scripts["test:dev126:local-sandbox"].includes('scripts/dev-local-entry.test.mjs'))
})
