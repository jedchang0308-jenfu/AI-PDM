import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import pg from 'pg'

const archive = resolve('tools/local-dev/jenfu-local-data-service-1.0.1.tgz')
const expectedHash = '527f48b9c89d409579a0886557b91f0d5054513c30d712e138a5076408635854'
assert.equal(createHash('sha256').update(readFileSync(archive)).digest('hex'), expectedHash)
const installed = resolve('.tmp/dev021-local-tools/node_modules/@jenfu/local-data-service')
assert.equal(JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')).version, '1.0.1')
const directory = mkdtempSync(join(tmpdir(), 'pdm-dev021-lease-'))
const cluster = join(directory, 'cluster')
const port = await new Promise((done, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => done(port)) })
})
const binding = join(directory, 'binding.json')
writeFileSync(binding, JSON.stringify({ version: 1, mode: 'external', stateRoot: directory, host: '127.0.0.1', port }))
function postgres(command, args) {
  const child = spawnSync('C:/Program Files/PostgreSQL/18/bin/' + command + '.exe', args,
    { windowsHide: true, encoding: 'utf8', stdio: command === 'pg_ctl' ? 'ignore' : 'pipe' })
  assert.equal(child.status, 0, child.stderr || child.stdout)
}
function cli(command, consumer, lease) {
  const args = [join(installed, 'cli.mjs'), command, '--binding', binding]
  if (consumer) args.push('--consumer', consumer, '--worktree', process.cwd())
  if (lease) args.push('--lease', lease)
  const child = spawnSync(process.execPath, args, { windowsHide: true, encoding: 'utf8', timeout: 15000 })
  assert.equal(child.status, 0, child.stderr)
  return JSON.parse(child.stdout)
}
let started = false, database
try {
  postgres('initdb', ['-D', cluster, '-A', 'trust', '-U', 'postgres', '--no-locale', '-E', 'UTF8'])
  postgres('pg_ctl', ['-D', cluster, '-l', join(directory, 'postgres.log'), '-o', '-h 127.0.0.1 -p ' + port, '-w', 'start'])
  started = true
  console.log(JSON.stringify({ project: process.cwd(), purpose: 'installed data-service 1.0.1 external PG lease',
    port, cluster, cleanup: 'release own leases, close client, stop exact task-owned cluster and remove directory' }))
  database = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres' })
  await database.connect()
  const standalone = 'ai-pdm:standalone:' + randomUUID()
  const integrated = 'ai-pdm:integrated:' + randomUUID()
  const first = cli('acquire', standalone)
  const second = cli('acquire', integrated)
  assert.equal(first.started, false)
  assert.equal(second.started, false)
  const releaseFirst = cli('release', standalone, first.lease)
  assert.equal(releaseFirst.retained, true)
  assert.equal((await database.query('SELECT 1 AS alive')).rows[0].alive, 1)
  const releaseSecond = cli('release', integrated, second.lease)
  assert.equal(releaseSecond.stopped, false)
  assert.equal(releaseSecond.external, true)
  assert.equal((await database.query('SELECT 1 AS alive')).rows[0].alive, 1)
  const status = cli('status')
  assert.equal(status.demands.length, 0)
  writeFileSync('.tmp/dev021-data-service-101-result.json', JSON.stringify({
    status: 'PASS', version: '1.0.1', archiveSha256: expectedHash, installedCli: join(installed, 'cli.mjs'),
    externalPostgresPort: port, acquireBothModes: true, releaseFirstRetainsDatabase: true,
    releaseLastLeavesExternalDatabaseAlive: true, remainingDemands: 0
  }, null, 2))
} finally {
  await database?.end()
  if (started) postgres('pg_ctl', ['-D', cluster, '-m', 'fast', '-w', 'stop'])
  if (!directory.startsWith(join(tmpdir(), 'pdm-dev021-lease-'))) throw new Error('CLEANUP_TARGET_INVALID')
  rmSync(directory, { recursive: true, force: true })
}
