#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createOwnerTransport } from './lib/dev012-owner-release-runtime.mjs'
import { assertDev117V3Profile } from './lib/dev117-ai-pdm-continuous-release.mjs'
import { runCanonicalReadback } from './lib/dev117-canonical-readback.mjs'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'output/qa/dev121-canonical-readback/result.json')
try {
  if (process.argv.length !== 4 || process.argv[2] !== '--release-capsule-ref') throw Object.assign(new Error(), { code: 'CANONICAL_READBACK_ARGUMENT_INVALID' })
  const read = file => fs.readFile(path.join(root, file), 'utf8').then(JSON.parse)
  const [profile, v1, n1c] = await Promise.all(['config/release/dev117-ai-pdm-independent-production-v3.json',
    'config/release/dev117-ai-pdm-independent-production.json', 'config/platform/dev-010-n1c-ai-pdm.json'].map(read))
  assertDev117V3Profile(profile, v1, n1c)
  const result = await runCanonicalReadback({ profile, capsuleRef: process.argv[3], environment: process.env, root,
    transport: createOwnerTransport({ token: process.env.GOOGLE_OAUTH_ACCESS_TOKEN ?? '' }) })
  await fs.mkdir(path.dirname(output), { recursive: true })
  await fs.writeFile(output, JSON.stringify(result, null, 2) + '\n')
  process.stdout.write(JSON.stringify({ status: result.report.status, outputRef: result.outputRef, reportSha256: result.reportSha256 }) + '\n')
  if (result.report.status !== 'PASS') process.exitCode = 1
} catch (error) {
  const code = /^[A-Z][A-Z0-9_]{2,100}$/u.test(error?.code ?? '') ? error.code : 'CANONICAL_READBACK_FAILED'
  await fs.mkdir(path.dirname(output), { recursive: true })
  await fs.writeFile(output, JSON.stringify({ status: 'FAIL', failureCode: code, observedAt: new Date().toISOString() }) + '\n')
  process.stderr.write(code + '\n'); process.exitCode = 1
}
