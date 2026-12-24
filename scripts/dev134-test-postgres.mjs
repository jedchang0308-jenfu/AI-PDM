import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import net from 'node:net'
import { randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import pg from 'pg'
const task = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-pdm-dev134-pg-'))
const cluster = path.join(task, 'cluster'), bin = process.env.PG_BIN ?? 'C:/Program Files/PostgreSQL/18/bin'
const nonce = randomUUID()
function run(name, args) {
  const result = spawnSync(path.join(bin, name + (process.platform === 'win32' ? '.exe' : '')), args,
    { encoding: 'utf8', windowsHide: true, ...(name === 'pg_ctl' ? { stdio: 'ignore' } : {}) })
  if (result.status !== 0) throw Error(`DEV134_${name}_FAILED`)
}
let started = false, port
try {
  port = await new Promise((resolve, reject) => { const server = net.createServer(); server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)) }) })
  console.log(JSON.stringify({ purpose: 'DEV134 synthetic native-session/transaction concurrency proof', ownerPid: process.pid,
    task, port, cleanup: 'stop exact disposable PG then remove only this task root' }))
  run('initdb', ['-D', cluster, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'])
  run('pg_ctl', ['-D', cluster, '-l', path.join(task, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${port} -c shared_buffers=16MB -c max_connections=12`, '-w', 'start'])
  started = true
  const admin = new pg.Client({ host: '127.0.0.1', port, database: 'postgres', user: 'postgres' })
  await admin.connect()
  try {
    await admin.query('CREATE DATABASE dev134_native_guard_test')
    await admin.query(`COMMENT ON DATABASE dev134_native_guard_test IS 'ai-pdm.dev134.synthetic-native-test.v1:${nonce}'`)
  } finally { await admin.end() }
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('vitest.mjs',import.meta.resolve('vitest/package.json'))), 'run', '--config', 'vitest.config.ts', '--configLoader', 'runner',
      '--maxWorkers=1', 'src/lib/ai-app.postgres.test.ts', ...process.argv.slice(2)], { cwd: process.cwd(), windowsHide: true, stdio: 'inherit',
      env: { ...process.env, DEV134_TEST_POSTGRES_URL: `postgresql://postgres@127.0.0.1:${port}/dev134_native_guard_test`,
        DEV134_TEST_NONCE: nonce, PDM_DATA_DIR: path.join(task, 'data'), PDM_REPOSITORY_DIR: path.join(task, 'repository') } })
    const timer = setTimeout(() => { child.kill(); reject(Error('DEV134_POSTGRES_TEST_TIMEOUT')) }, 180_000)
    child.once('error', error => { clearTimeout(timer); reject(error) })
    child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(Error('DEV134_POSTGRES_TEST_FAILED')) })
  })
} finally {
  if (started) run('pg_ctl', ['-D', cluster, '-m', 'fast', '-w', 'stop'])
  if (port) await new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }); socket.once('connect', () => { socket.destroy(); reject(Error('DEV134_PORT_NOT_RELEASED')) });
    socket.once('error', resolve)
  })
  if (path.dirname(path.resolve(task)) !== path.resolve(os.tmpdir()) || !path.basename(task).startsWith('ai-pdm-dev134-pg-')) throw Error('DEV134_CLEANUP_SCOPE_INVALID')
  fs.rmSync(task, { recursive: true, force: true })
  console.log(JSON.stringify({ cleanup: true, portReleased: true, port }))
}
