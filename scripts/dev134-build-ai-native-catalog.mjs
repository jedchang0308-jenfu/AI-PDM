import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { fileURLToPath } from 'node:url'
import { createNativeMethodAnalyzer } from './lib/dev134-native-principal-classification.mjs'
import { createNativeInputContractBuilder, isAiInputHeader } from './lib/dev134-native-input-contract.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const methods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
function files(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(folder, entry.name)
    return entry.isDirectory() ? files(target) : entry.name === 'route.ts' ? [target] : []
  })
}
const policy = JSON.parse(fs.readFileSync(path.join(root, 'config/access-control/jenfu-route-permission-map.v2.json'), 'utf8'))
const inventory = []
const classifyMethod = createNativeMethodAnalyzer(root, policy)
const buildInputContract = createNativeInputContractBuilder(root)
for (const absolute of files(path.join(root, 'src/app/api')).sort()) {
  const file = path.relative(root, absolute).replaceAll('\\', '/')
  if (file.startsWith('src/app/api/ai/')) continue
  const source = fs.readFileSync(absolute, 'utf8')
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const exported = []
  for (const node of ast.statements) {
    if (!node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue
    if (ts.isFunctionDeclaration(node) && methods.has(node.name?.text)) exported.push(node.name.text)
    if (ts.isVariableStatement(node)) for (const declaration of node.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && methods.has(declaration.name.text)) exported.push(declaration.name.text)
    }
  }
  const nativePath = file.slice('src/app'.length, -'/route.ts'.length)
  const service = /^\/api\/(?:auth|account|account-invitations|account-recovery|internal|health|windows-service|preview-jobs|preview-workers|recognition-jobs|recognition-workers|assembly-analysis-jobs|settings-secret-probe-jobs)(?:\/|$)/u.test(nativePath)
  const model = /(?:^\/api\/chat$|\/ai-(?:risks|summary)$)/u.test(nativePath)
  for (const method of exported) {
    const entries = policy.entries.filter(entry => entry.path === file && entry.method === method)
    const methodSupport = classifyMethod(file, method)
    const retired = entries.length > 0 && entries.every(entry => entry.authorizationMode === 'retired') ||
      methodSupport.state === 'retired'
    const metadata = ['/api/production-slice/status', '/api/numbering/state-flow/status'].includes(nativePath)
    const principal = methodSupport.state === 'principal'
    // Native Principal support alone does not qualify new edit leases, BOM or receipt operations for AI.
    // A native Windows executable is not a verified AI document download.
    const awaitingAcceptance = nativePath === '/api/settings/windows-service/installer' ||
      nativePath === '/api/lifecycle/obsolete-requests' ||
      /^\/api\/(?:pdm\/(?:boms|edit-sessions)|numbering\/receipt)(?:\/|$)/u.test(nativePath)
    const status = !awaitingAcceptance && !service && !model && !retired && !metadata && principal ? 'available' : 'pending'
    const reason = service ? 'native service or authentication lifecycle; not a business capability' : model ? 'native paid-model proxy; DEV-023 uses the external client account model' :
      metadata ? 'native non-business feature/status metadata; not a Principal business capability' :
      retired ? 'native retired endpoint; retained for denominator' : !principal ? methodSupport.reason :
      awaitingAcceptance ? 'DEV-136 native AI acceptance pending' : undefined
    const name = 'native.' + nativePath.slice('/api/'.length).split('/').map(segment => segment
      .replace(/^\[\.\.\.(.*)\]$/u, 'path_$1').replace(/^\[(.*)\]$/u, 'by_$1')
      .replaceAll('-', '_').replace(/[A-Z]/gu, char => '_' + char.toLowerCase())).join('.') + '.' + method.toLowerCase()
    const queryFields = [...source.matchAll(/searchParams\.get(?:All)?\(["']([^"']+)["']\)/gu)].map(match => match[1])
    const headers = [...source.matchAll(/headers\.get\(["']([^"']+)["']\)/gu)].map(match => match[1].toLowerCase())
      .filter(isAiInputHeader)
    // These are read by the native shared command parser, outside route.ts.
    // Preserve the same CAS/contract inputs used by the normal workbench.
    if (/\bdev087CommandContext\b/u.test(source)) headers.push('if-match', 'x-pdm-workbench-contract')
    const bodyFields = [...source.matchAll(/\bbody\.([a-zA-Z][a-zA-Z0-9_]*)/gu)].map(match => match[1])
    const formFields = [...source.matchAll(/form(?:Data)?\.get(?:All)?\(["']([^"']+)["']\)/gu)].map(match => match[1])
    // #755 also accepts a preview-rebuild command on this upload route.
    // Keep only the reviewed upload fields until that command has AI acceptance.
    if (nativePath === '/api/pdm/drawing-revision-works/[workId]/files' && method === 'POST') {
      const upload = new Set(['file', 'display_name', 'description', 'purpose'])
      formFields.splice(0, formFields.length, ...formFields.filter(field => upload.has(field)))
    }
    const projectionPermissions = [...source.matchAll(/["']((?:numbering|submission|settings|approval|handoff|transfer|accounts|pdm)\.[a-z0-9_.]+)["']/gu)].map(match => match[1])
    const entry = { name, file, path: nativePath, method, resourceType: nativePath.split('/')[2].replaceAll('-', '_'),
      kind: method === 'GET' ? /file-assets|\/files\/|\/(?:download|content|package|export)$/u.test(nativePath) ? 'attachment' : 'query' : 'command',
      status, ...(reason ? { reason } : {}), queryFields: [...new Set(queryFields)].sort(), headers: [...new Set(headers)].sort(),
      nativeSupport: methodSupport,
      bodyFields: [...new Set(bodyFields)].sort(), formFields: [...new Set(formFields)].sort(), projectionPermissions: [...new Set(projectionPermissions)].sort(),
      policies: entries.map(({ permissionCode, authorizationMode, discriminator, scopeResolver }) => ({ permissionCode, authorizationMode, discriminator, scopeResolver })) }
    inventory.push(entry)
  }
}
for (const entry of inventory.filter(operation => operation.status === 'available')) entry.inputContract = buildInputContract(entry, inventory)
const manifest = { contractVersion: 'jenfu.ai-app.v1', appKey: 'ai_pdm', descriptorVersion: 'ai-pdm.native.2026-12-30.v1',
  owner: 'AIPDM/DEV-134', crossReference: 'JENFU/DEV-023',
  denominator: { routes: new Set(inventory.map(entry => entry.file)).size, methods: inventory.length }, operations: inventory }
const generated = '// Generated by scripts/dev134-build-ai-native-catalog.mjs. Do not hand edit.\n' +
  'export const aiNativeLoaders: Record<string, () => Promise<unknown>> = {\n' + [...new Set(inventory.filter(entry => entry.status === 'available').map(entry => entry.file))]
    .map(file => `  ${JSON.stringify(file)}: () => import(${JSON.stringify('@/' + file.slice('src/'.length, -3))}),`).join('\n') + '\n};\n'
for (const [relative, value] of [['config/ai-app/native-catalog.v1.json', JSON.stringify(manifest, null, 2) + '\n'], ['src/lib/ai-native-loaders.generated.ts', generated]]) {
  const target = path.join(root, relative)
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== value) throw new Error('AI_NATIVE_CATALOG_DRIFT: ' + relative)
  } else { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, value) }
}
process.stdout.write(JSON.stringify({ ...manifest.denominator, available: inventory.filter(entry => entry.status === 'available').length,
  pending: inventory.filter(entry => entry.status === 'pending').length }) + '\n')
