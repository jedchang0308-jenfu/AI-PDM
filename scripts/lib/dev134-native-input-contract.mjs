import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

// Build discovery from existing TypeScript DTOs and native parser expressions.
// Route code reads browser and workflow selectors too. Only expose approved transport and CAS fields.
const aiHeaders = new Set(['x-pdm-workbench-contract', 'if-none-match', 'content-length', 'if-match', 'content-range', 'range', 'content-type'])
export const isAiInputHeader = key => aiHeaders.has(key.toLowerCase())

// These schemas describe requests; they never replace native validation/PEP.
export function createNativeInputContractBuilder(root) {
  const cache = new Map()
  function load(file) {
    if (!cache.has(file)) {
      const source = fs.readFileSync(path.join(root, file), 'utf8')
      cache.set(file, { source, ast: ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true) })
    }
    return cache.get(file)
  }
  function dto(file, name) {
    const { ast } = load(file)
    const alias = ast.statements.find(node => ts.isTypeAliasDeclaration(node) && node.name.text === name)
    function schema(node) {
      if (!node) return { type: 'object' }
      if (node.kind === ts.SyntaxKind.StringKeyword) return { type: 'string' }
      if (node.kind === ts.SyntaxKind.NumberKeyword) return { type: 'number' }
      if (node.kind === ts.SyntaxKind.BooleanKeyword) return { type: 'boolean' }
      if (node.kind === ts.SyntaxKind.NeverKeyword) return { not: {} }
      if (ts.isLiteralTypeNode(node)) return { const: node.literal.kind === ts.SyntaxKind.NullKeyword ? null : node.literal.text }
      if (ts.isArrayTypeNode(node)) return { type: 'array', items: schema(node.elementType) }
      if (ts.isParenthesizedTypeNode(node)) return schema(node.type)
      if (ts.isIndexedAccessTypeNode(node)) {
        let object = node.objectType
        if (ts.isParenthesizedTypeNode(object)) object = object.type
        if (ts.isTypeQueryNode(object)) {
          const name = object.exprName.getText(ast)
          for (const statement of ast.statements.filter(ts.isVariableStatement)) for (const item of statement.declarationList.declarations) {
            if (item.name.getText(ast) !== name || !item.initializer) continue
            let value = item.initializer
            if (ts.isAsExpression(value)) value = value.expression
            if (ts.isArrayLiteralExpression(value) && value.elements.every(ts.isStringLiteral)) return { type: 'string', enum: value.elements.map(entry => entry.text) }
          }
        }
      }
      if (ts.isUnionTypeNode(node) && node.types.every(type => ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal))) {
        return { type: 'string', enum: node.types.map(type => type.literal.text) }
      }
      if (ts.isUnionTypeNode(node)) return { oneOf: node.types.map(schema) }
      if (ts.isTypeLiteralNode(node)) {
        const members = node.members.filter(ts.isPropertySignature)
        return { type: 'object', additionalProperties: false,
          properties: Object.fromEntries(members.map(member => [member.name.getText(ast), schema(member.type)])),
          required: members.filter(member => !member.questionToken).map(member => member.name.getText(ast)) }
      }
      return { type: ['object', 'string', 'number', 'boolean', 'array', 'null'], description: 'Native value; retain the corresponding native read-result shape.' }
    }
    return schema(alias?.type)
  }
  const partPayload = dto('src/lib/repositories/part-change-work-async-repository.ts', 'PartChangePayload')
  // The native validator accepts omitted nullable fields and requires these
  // fields explicitly; derive that requirement from its rejecting conditions.
  const partAst = load('src/lib/repositories/part-change-work-async-repository.ts').ast
  const validator = partAst.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'validatePartChangePayload')
  const partRequired = new Set()
  function requiredVisit(node) {
    if (ts.isIfStatement(node) && /throw /u.test(node.thenStatement.getText(partAst))) {
      function fieldVisit(child) {
        if (ts.isPropertyAccessExpression(child) && child.expression.getText(partAst) === 'candidate' &&
            child.name.text in partPayload.properties) partRequired.add(child.name.text)
        ts.forEachChild(child, fieldVisit)
      }
      fieldVisit(node.expression)
    }
    ts.forEachChild(node, requiredVisit)
  }
  requiredVisit(validator)
  partPayload.required = [...partRequired]
  partPayload.properties.partName.minLength = 1
  const drawingSelection = dto('src/lib/drawing-revision-target-contract.ts', 'DrawingRevisionCreateSelection')
  for (const branch of drawingSelection.oneOf) {
    branch.properties.sourceRowKey.minLength = 1
    if (branch.properties.requestedMinor?.type === 'number') branch.properties.requestedMinor = { type: 'integer', minimum: 1, maximum: 2147483647 }
    if (branch.properties.candidateToken?.type === 'string') branch.properties.candidateToken.minLength = 1
  }
  const canonical = load('src/lib/pdm-canonical-workbench-contract.ts')
  const version = canonical.source.match(/DEV087_CONTRACT_VERSION\s*=\s*"([^"]+)"/u)?.[1]
  return function build(op, inventory = []) {
    const { ast, source } = load(op.file)
    const method = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === op.method)
    const text = method?.getText(ast) ?? source
    const body = {}, query = {}, headers = {}, form = {}, required = [], bodyRequired = new Set(), locals = new Map(), enums = new Map()
    for (const statement of ast.statements.filter(ts.isVariableStatement)) for (const item of statement.declarationList.declarations) {
      if (!ts.isIdentifier(item.name) || !item.initializer || !ts.isNewExpression(item.initializer) ||
          item.initializer.expression.getText(ast) !== 'Set') continue
      const values = item.initializer.arguments?.[0]
      if (values && ts.isArrayLiteralExpression(values) && values.elements.every(ts.isStringLiteral)) enums.set(item.name.text, values.elements.map(value => value.text))
    }
    const fields = node => {
      const names = []
      function visit(child) {
        if (ts.isPropertyAccessExpression(child) && ['body', 'raw', 'input'].includes(child.expression.getText(ast))) names.push(child.name.text)
        ts.forEachChild(child, visit)
      }
      visit(node)
      return [...new Set(names)]
    }
    function infer(node) {
      let parent = node.parent
      while (parent && !ts.isStatement(parent) && !ts.isPropertyAssignment(parent)) {
        if (ts.isConditionalExpression(parent) && ts.isStringLiteral(parent.whenTrue) && ts.isStringLiteral(parent.whenFalse)) {
          return { type: 'string', enum: [...new Set([parent.whenTrue.text, parent.whenFalse.text])] }
        }
        if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression)) {
          if (parent.expression.text === 'String') return { type: 'string' }
          if (parent.expression.text === 'Number') return { type: 'number' }
          if (parent.expression.text === 'Boolean') return { type: 'boolean' }
        }
        if (ts.isBinaryExpression(parent)) {
          const other = parent.left === node ? parent.right : parent.left
          if ([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(other.kind)) return { type: 'boolean' }
        }
        parent = parent.parent
      }
      return { type: ['string', 'number', 'boolean', 'object', 'array', 'null'], description: 'Preserve this field from the native read DTO; its native parser performs final validation.' }
    }
    function visit(node) {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const names = fields(node.initializer)
        if (names.length) locals.set(node.name.text, names)
        if (ts.isCallExpression(node.initializer) && node.initializer.expression.getText(ast) === 'normalizeEnum' &&
            node.initializer.arguments[1] && enums.has(node.initializer.arguments[1].getText(ast))) {
          for (const name of names) body[name] = { type: 'string', enum: enums.get(node.initializer.arguments[1].getText(ast)) }
        }
      }
      if (ts.isPropertyAccessExpression(node) && ['body', 'raw', 'input'].includes(node.expression.getText(ast))) body[node.name.text] ??= infer(node)
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
        const owner = node.expression.expression.getText(ast), key = node.arguments[0].text
        if (/searchParams$/u.test(owner)) query[key] = { type: 'string' }
        if (/headers$/u.test(owner) && isAiInputHeader(key)) headers[key.toLowerCase()] = { type: 'string' }
        if (/form(?:Data)?$/u.test(owner)) form[key] = { type: 'string' }
      }
      if (ts.isIfStatement(node) && /throw |status:\s*(?:400|422)/u.test(node.thenStatement.getText(ast)) &&
          !/!==?\s*undefined|===?\s*undefined/u.test(node.expression.getText(ast))) {
        function condition(child) {
          if (ts.isPrefixUnaryExpression(child) && child.operator === ts.SyntaxKind.ExclamationToken && ts.isIdentifier(child.operand)) {
            const names = locals.get(child.operand.text)
            if (names?.length) {
              bodyRequired.add(names[0])
              if (body[names[0]]?.type === 'string') body[names[0]].minLength = 1
            }
          }
          if (ts.isPrefixUnaryExpression(child) && child.operator === ts.SyntaxKind.ExclamationToken &&
              ts.isCallExpression(child.operand) && /^Number\.is(?:Safe)?Integer$/u.test(child.operand.expression.getText(ast))) {
            const value = child.operand.arguments[0], names = value && ts.isIdentifier(value) ? locals.get(value.text) : []
            if (names?.length) {
              body[names[0]] = { type: 'integer' }
              bodyRequired.add(names[0])
            }
          }
          if (ts.isBinaryExpression(child) && child.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
              child.right.kind === ts.SyntaxKind.TrueKeyword) {
            const names = fields(child.left)
            if (names.length) {
              const aliases = fields(node.expression).filter(name => name.replaceAll('_', '').toLowerCase() === names[0].replaceAll('_', '').toLowerCase())
              const primary = aliases[0] ?? names[0]
              body[primary] = { type: 'boolean', const: true }
              bodyRequired.add(primary)
            }
          }
          ts.forEachChild(child, condition)
        }
        condition(node.expression)
      }
      ts.forEachChild(node, visit)
    }
    if (method) visit(method)
    const properties = {
      query: { type: 'object', additionalProperties: true, properties: query },
      body: { type: 'object', additionalProperties: true, properties: body, ...(bodyRequired.size ? { required: [...bodyRequired] } : {}) },
      headers: { type: 'object', additionalProperties: false, properties: headers },
      form: { type: 'object', additionalProperties: true, properties: form }
    }
    if (op.name === 'native.pdm.drawing_revision_works.by_work_id.files.post') {
      properties.form.additionalProperties = false
      for (const field of Object.keys(form)) if (!op.formFields.includes(field)) delete form[field]
    }
    if (op.path.includes('[')) required.push('path')
    if (op.kind === 'attachment') required.push('action')
    const readContext = []
    const ancestors = op.path.split('/')
    let nativeRead
    while (ancestors.length > 2 && !nativeRead) {
      nativeRead = inventory.find(entry => entry.status === 'available' && entry.method === 'GET' && entry.path === ancestors.join('/'))
      ancestors.pop()
    }
    if (op.kind === 'command' && nativeRead) readContext.push('Native read operation: ' + nativeRead.name + '. Its DTO is preserved under the AI response data; use its current document/payload, IDs and versions as the command basis.')
    if (op.method === 'PATCH' || op.method === 'PUT') readContext.push('Read the corresponding GET first; retain its document/payload shape and versions. Change only native editable fields.')
    if (op.path.endsWith('/workbench')) {
      Object.assign(query, { query: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
        sortBy: { enum: ['code', 'name'] }, sort: { enum: ['asc', 'desc'] }, direction: { enum: ['after', 'before'] },
        layer: { type: 'array', items: { enum: op.path.includes('/parts/') ? ['formal', 'work'] : ['production', 'rd', 'formal', 'work'] } },
        stage: { type: 'array', items: { enum: ['editing', 'reviewing', 'publishing', 'available'] } },
        handling: { type: 'array', items: { enum: ['none', 'owner', 'review_owner', 'system', 'system_admin', 'blocked'] } } })
      readContext.push('For continuation use the AI envelope completeness.nextCursor as input.cursor, preserving the same filters; do not substitute the raw native cursor.')
    }
    if (op.path === '/api/pdm/assembly-boms' && op.method === 'GET') Object.assign(query, {
      query: { type: 'string', maxLength: 150 },
      cursor: { type: 'string', description: 'Use nextCursor from the previous response with the same query. Stop when null.' },
    })
    if (op.path === '/api/submissions') Object.assign(query, { limit: { type: 'integer', minimum: 1, maximum: 200 }, offset: { type: 'integer', minimum: 0 }, status: { type: 'string', description: 'Use Obsolete to include native history.' } })
    if (text.includes('parseCanonicalNumberingItemKind')) {
      body.itemKind = dto('src/lib/numbering-item-kind.ts', 'CanonicalNumberingItemKind')
      if ('item_kind' in body) body.item_kind = body.itemKind
    }
    if (text.includes('parseNumberingStructureType')) {
      body.structureType = dto('src/lib/numbering-structure-type.ts', 'NumberingStructureType')
      if ('structure_type' in body) body.structure_type = body.structureType
    }
    if (op.path.endsWith('/revision-targets')) {
      query.sourceRowKey = { type: 'string', minLength: 1, description: 'Copy the selected data.data.groups[].rows[].rowKey from the canonical drawing workbench.' }
      properties.query.required = ['sourceRowKey']; required.push('query')
    }
    if (text.includes('dev087CommandContext') || text.includes('verifyCanonicalWorkbenchCommandContract')) {
      if (text.includes('dev087CommandContext')) headers['if-match'] = { type: 'string', pattern: '^(?:W/)?"?[1-9][0-9]*"?$', description: 'Copy the CURRENT rowVersion from the native work/detail/create result, serialized as a decimal string. For creation use the selected source/formal row version; for update/submit/cancel use the work rowVersion. A stale version is rejected; reread, do not blindly rewrite.' }
      headers['x-pdm-workbench-contract'] = { type: 'string', minLength: 1, description: 'Copy data.meta.contractToken from the SAME person/company AI response to a native workbench/work GET. This is the signed, expiring token, not a hard-coded header value. Native payload version is ' + version + '; never send that version string in place of the token.' }
      properties.headers.required = [...(text.includes('dev087CommandContext') ? ['if-match'] : []), 'x-pdm-workbench-contract']
      required.push('headers')
      readContext.push('AI envelope: work GET gives data.data.rowVersion; canonical detail gives data.data.row.rowVersion, list gives data.data.groups[].rows[].rowVersion. All give data.meta.contractToken. Preserve current versions and the token; binary native ETag, when present, is projected only as data.etag.')
    }
    if (op.path === '/api/approvals/requests/[requestId]/decisions' && op.method === 'POST') {
      body.decision = dto('src/lib/repositories/approval-platform-async-repository.ts', 'ApprovalPlatformDecision')
      bodyRequired.add('decision')
      for (const key of ['comment', 'decisionReason', 'decision_reason']) body[key] = { type: ['string', 'null'] }
      readContext.push('從 native.approvals.inbox.get 取得待簽 requestId。可用決定依案件來源而定，意見用 comment。')
    }
    if (op.path === '/api/manufacturing-baselines' && op.method === 'POST') {
      body.ownerScope = dto('src/lib/repositories/shared-3d-baseline-async-repository.ts', 'SharedModelOwnerScope')
      body.ownerCode = { type: 'string', minLength: 1 }
      body.sharedModelVersionId = { type: 'string', minLength: 1, description: '從 native.parts.by_part_number.shared_models.get 選取同一料件根號的共用模型版本 ID。' }
      bodyRequired.add('ownerCode')
      bodyRequired.add('sharedModelVersionId')
      body.baselineRevision = { type: 'string', default: '1' }
      body.selectedPackageIds = { type: 'array', items: { type: 'string' } }
      body.exclusions = { type: 'array', items: { type: 'object', properties: {
        drawingNumberId: { type: 'string' }, reason: { type: 'string' }, approved: { type: 'boolean' }
      } } }
    }
    if (op.path === '/api/numbering/recognition-sessions' && op.method === 'POST') {
      body.sourceContextType = body.source_context_type = dto('src/lib/drawing-recognition-contract.ts', 'DrawingRecognitionSourceContextType')
      body.sourceContextId = body.source_context_id = { type: 'string', minLength: 1 }
      body.sourceAssetIds = { type: 'array', items: { type: 'string', minLength: 1 } }
      properties.body.allOf = [['sourceContextType', 'source_context_type'], ['sourceContextId', 'source_context_id']]
        .map(keys => ({ anyOf: keys.map(key => ({ required: [key] })) }))
      required.push('body')
    }
    if (source.includes('validateDev087ReviewDecision') && op.method === 'POST') {
      body.decision = dto('src/lib/pdm-work-review.ts', 'Dev087ReviewDecision')
      bodyRequired.add('decision'); required.push('body')
    }
    if (op.path === '/api/pdm/file-assets/[fileAssetId]') {
      const fileRoute = load(op.file)
      const importMatch = fileRoute.source.match(/import\s*\{[^}]*isPdmFileReadContext[^}]*\}\s*from\s*"([^"]+)"/u)
      if (importMatch?.[1]?.startsWith('@/')) {
        const contextModule = load('src/' + importMatch[1].slice(2) + '.ts')
        const contextType = contextModule.ast.statements.find(node => ts.isTypeAliasDeclaration(node) && node.name.text === 'PdmFileReadContext')
        if (contextType) query.context = dto('src/' + importMatch[1].slice(2) + '.ts', 'PdmFileReadContext')
      }
      query.context ??= { type: 'string', description: 'Copy the exact native file read context from the parent attachment/revision/work/review GET.' }
      query.contextId = { type: 'string', minLength: 1, description: 'ID of that native parent context, never the represented actor.' }
      query.bindingId = { type: 'string', minLength: 1, description: 'File binding ID from the SAME parent native GET; this is not necessarily fileAssetId.' }
      properties.query.required = ['context', 'contextId', 'bindingId']; required.push('query')
      readContext.push('Read the corresponding parent revision/work/review/attachment first; copy context, contextId, bindingId and fileAssetId together. Preview permission never implies original download permission.')
    }
    if (op.path === '/api/pdm/drawings/[drawingId]/revision-works' && op.method === 'POST') {
      properties.body = drawingSelection
      required.push('body')
      readContext.push('Read native.pdm.drawings.by_drawing_id.revision_targets.get first for sourceRowKey, sourceRowVersion and the opaque candidateToken; recommended and manual_minor are exclusive native variants.')
    }
    if (op.path === '/api/pdm/part-change-works/[workId]' && op.method === 'PATCH') {
      properties.body = structuredClone(partPayload)
      properties.body.properties.lifecycleIntent = { enum: ['edit', 'first_release'] }
      required.push('body')
      readContext.push('Copy data.data.payload from AI response to native.pdm.part_change_works.by_work_id.get. Only the listed native attributes and optional lifecycleIntent belong in this patch; attachment/relation changes use their native commands. Do not submit actor/company/system fields.')
    }
    if (op.path === '/api/pdm/parts/[partId]/change-works' && op.method === 'POST') body.initialPayload = partPayload
    if (op.path === '/api/pdm/drawing-revision-works/[workId]' && op.method === 'PATCH') {
      required.push('body')
      readContext.push('Copy data.data.payload from AI response to native.pdm.drawing_revision_works.by_work_id.get. Keep nested changeImpact/review context shape from that read; native immutable system fields remain forbidden.')
    }
    if (/\/recognition-sessions\/\[sessionId\]\/(?:amendments|cancel-amendment|commit|handoff)$/u.test(op.path) && op.method === 'POST') {
      body.expectedRowVersion = { type: 'integer', minimum: 1, description: 'Current recognition session.rowVersion from the corresponding native recognition GET.' }
      bodyRequired.add('expectedRowVersion'); required.push('body')
    }
    if (/\/transfer-packages\/\[id\]\/(?:publish|submit-review|withdraw-review)$/u.test(op.path)) {
      body.expectedRowVersion = { type: 'integer', minimum: 1, description: 'Current native transfer package rowVersion, obtained by native transfer package GET.' }
      bodyRequired.add('expectedRowVersion'); required.push('body')
    }
    if (bodyRequired.size && properties.body.properties === body) properties.body.required = [...bodyRequired]
    if (bodyRequired.size) required.push('body')
    const fileFields = Object.keys(form).filter(field => /^(?:file|files|sourceFile|archive)$/u.test(field))
    if (fileFields.length) readContext.push('Binary multipart fields: ' + fileFields.join(', ') + '. Supply files entries with that field name, or stage large bytes through transport.files.begin/append and finalize with files:[{uploadId}]; form contains text values only.')
    if (op.path === '/api/pdm/relations/[rootId]/matrix' && op.method === 'PATCH') {
      headers['if-match'] = { type: 'string', minLength: 1, description: 'Copy data.data.matrixEtag from AI response to native.pdm.relations.by_root_id.matrix.get; retain its exact quoting. This is the native matrix version, not a numeric work rowVersion.' }
      properties.headers.required = ['if-match', 'x-pdm-workbench-contract']
      body.changes = { type: 'array', items: dto('src/lib/repositories/relation-formal-authority-async-repository.ts', 'RelationMatrixChange'),
        description: 'Use current native data.data.cells drawingNumberId/partNumberId and explicit relationType, including null to remove a relation.' }
      readContext.push('Read native.pdm.relations.by_root_id.matrix.get first: data.data.matrixEtag, data.data.cells and data.meta.contractToken are the native CAS/binding basis.')
    }
    return { type: 'object', required: [...new Set(required)], properties, 'x-native-read-context': readContext,
      ...(nativeRead && op.kind === 'command' ? { 'x-native-read-operations': [nativeRead.name] } : {}) }
  }
}
