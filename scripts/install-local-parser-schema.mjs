import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { executeMigration } from './lib/dev126-local-native-bootstrap-owner.mjs';

const binding = JSON.parse(fs.readFileSync('.local-host.local.json', 'utf8'));
const target = new URL(binding.databaseUrl);
assert.equal(target.hostname, '127.0.0.1');
assert.match(target.pathname, /^\/jenfu_local_[a-z0-9_]+$/);
const cluster = JSON.parse(fs.readFileSync(path.resolve(binding.dataDirectory, '../../postgres/private/control/cluster.json'), 'utf8'));
assert.equal(cluster.connection.host, target.hostname);
assert.equal(Number(cluster.connection.port), Number(target.port));
const hash = value => createHash('sha256').update(value).digest('hex');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim();
const client = new Client({ ...cluster.connection, database: target.pathname.slice(1), connectionTimeoutMillis: 5000 });
try {
  await client.connect();
  const state = (await client.query("SELECT shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()")).rows[0];
  assert.match(state.marker, /^jenfu\.local-principal-bootstrap\.v1:/);
  const migrations = [
    { number: 111, name: 'dev131_shared_windows_cad_parser', column: 'company_dispatch' },
    { number: 112, name: 'dev129_bom_source_comparison', column: 'comparison_json' },
  ];
  for (const migration of migrations) {
    const sourcePath = `db/postgres/${migration.number}_${migration.name}.sql`;
    const bytes = fs.readFileSync(sourcePath);
    const text = bytes.toString('utf8').replace(/\r\n/gu, '\n');
    const envelope = /^(?<leading>(?:(?:--[^\n]*)?\n)*)BEGIN;\s*\n(?<body>[\s\S]*?)\nCOMMIT;\s*$/u.exec(text);
    assert.ok(envelope && text.match(/^BEGIN;\s*$/gmu)?.length === 1 && text.match(/^COMMIT;\s*$/gmu)?.length === 1);
    const sql = `${envelope.groups.leading}${envelope.groups.body}\n`;
    const present = (await client.query("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='ai_pdm_core' AND table_name='drawing_assembly_analysis' AND column_name=$1) present", [migration.column])).rows[0].present;
    if (process.argv.includes('--apply')) {
      const result = await executeMigration(client, { owner: 'ai-pdm', version: `local-ai-pdm-${migration.number}`,
        name: migration.name, path: sourcePath, sourceSha256: hash(bytes), appliedSha256: hash(sql), sql, localOnly: true }, revision);
      console.log(JSON.stringify({ event: 'LOCAL_PARSER_SCHEMA_READY', reused: result.reused, sourcePath, sourceSha256: hash(bytes) }));
    } else console.log(JSON.stringify({ event: 'LOCAL_PARSER_SCHEMA_PREFLIGHT', present, sourcePath, sourceSha256: hash(bytes) }));
  }
  if (process.argv.includes('--apply')) {
    // Reuse the existing owner installer before parser login. Never pass this
    // owner connection to the app or expose it as a command-line argument.
    const installer = new URL(target.href);
    installer.username = cluster.connection.user ?? 'postgres';
    installer.password = cluster.connection.password ?? '';
    execFileSync(process.execPath, ['scripts/install-local-host-people.mjs'], {
      windowsHide: true, stdio: 'inherit', env: { ...process.env, PDM_LOCAL_HOST_INSTALL_URL: installer.href }
    });
  }
} finally { await client.end(); }
