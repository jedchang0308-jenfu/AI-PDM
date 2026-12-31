import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

// Discovery only: native admission/resource guards remain authoritative.
// Resolve the exported METHOD's actual named calls, including local wrappers,
// rather than finding a Principal word elsewhere in the same route file.
export function createNativeMethodAnalyzer(root, routePolicy) {
  const modules = new Map()
  function load(file) {
    if (modules.has(file)) return modules.get(file)
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
    const imports = new Map(), functions = new Map()
    for (const node of ast.statements) {
      if (ts.isImportDeclaration(node) && node.importClause?.namedBindings &&
          ts.isNamedImports(node.importClause.namedBindings)) {
        for (const item of node.importClause.namedBindings.elements) {
          imports.set(item.name.text, { module: node.moduleSpecifier.text, name: item.propertyName?.text ?? item.name.text })
        }
      }
      if (ts.isFunctionDeclaration(node) && node.name && node.body) functions.set(node.name.text, node)
      if (ts.isClassDeclaration(node) && node.name) for (const member of node.members) {
        if (ts.isMethodDeclaration(member) && member.name && member.body) {
          functions.set(node.name.text + '.' + member.name.getText(ast), member)
        }
      }
      if (ts.isVariableStatement(node)) for (const item of node.declarationList.declarations) {
        if (ts.isIdentifier(item.name) && item.initializer) functions.set(item.name.text, item.initializer)
      }
    }
    const result = { ast, functions, imports }
    modules.set(file, result)
    return result
  }
  function resolve(file, module) {
    const base = module.startsWith('@/') ? 'src/' + module.slice(2) :
      module.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(file), module)) : null
    if (!base) return null
    return [base, base + '.ts', base + '.tsx', base + '/index.ts']
      .find(candidate => fs.existsSync(path.join(root, candidate)) && fs.statSync(path.join(root, candidate)).isFile()) ?? null
  }
  const decision = (state, file, node, ast, symbol, reason) => ({
    state, reason, evidence: [{ file, line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1, symbol }]
  })
  return function classify(file, method) {
    const policies = routePolicy.entries.filter(entry => entry.path === file && entry.method === method)
    const memo = new Map()
    function inspect(currentFile, symbol, visited = new Set()) {
      const key = currentFile + '#' + symbol
      if (visited.has(key) || visited.size > 12) return null
      if (memo.has(key)) return memo.get(key)
      const { ast, functions, imports } = load(currentFile), node = functions.get(symbol)
      if (!node) return null
      const result = (state, reason) => decision(state, currentFile, node, ast, symbol, reason)
      if (currentFile === 'src/lib/auth-async.ts' && symbol === 'requireAuthAsync' ||
          currentFile === 'src/lib/numbering-permission-guard.ts' && symbol === 'requireNumberingPermissionAsync') {
        return result('blocked', 'native Principal mode rejects this legacy guard with 503')
      }
      if (currentFile === 'src/lib/auth.ts' && symbol === 'requireAuth') {
        return result('blocked', 'native central mode does not admit a legacy user')
      }
      if (currentFile === 'src/lib/jenfu-principal-request-guard.ts' && symbol === 'withVerifiedJenfuPrincipalRequest') {
        return result('principal', 'native verified Principal request guard')
      }
      if (currentFile === 'src/lib/platform-command-context.ts' && symbol === 'requireNumberingPlatformCommandAsync' &&
          !policies.some(entry => entry.authorizationMode === 'permission' && entry.scopeResolver === 'workspace')) {
        return result('blocked', 'native command has no reviewed workspace route policy; returns 503')
      }
      const calls = [], strings = [], returns = []
      function visit(child) {
        if (child !== node && ts.isFunctionDeclaration(child)) return
        if (ts.isCallExpression(child)) calls.push(child)
        if (ts.isStringLiteral(child)) strings.push(child.text)
        if (ts.isReturnStatement(child)) returns.push(child)
        ts.forEachChild(child, visit)
      }
      visit(node)
      if (strings.includes('principal_enrollment_required')) {
        return result('blocked', 'native Principal branch requires enrollment; it does not execute the legacy invitation command')
      }
      const body = node.body
      const topReturns = body && ts.isBlock(body) ? body.statements.filter(ts.isReturnStatement) : []
      if (topReturns.length === 1 && body.statements.every(statement =>
        ts.isVariableStatement(statement) || ts.isReturnStatement(statement)) &&
          /status:\s*410\b/u.test(topReturns[0].getText(ast))) {
        return result('retired', 'native unconditional retired response 410')
      }
      for (const call of calls) {
        let name, binding
        if (ts.isIdentifier(call.expression)) {
          name = call.expression.text
          binding = imports.get(name)
        } else if (ts.isPropertyAccessExpression(call.expression)) {
          const receiver = call.expression.expression, member = call.expression.name.text
          if (ts.isNewExpression(receiver) && ts.isIdentifier(receiver.expression)) {
            const className = receiver.expression.text, imported = imports.get(className)
            name = className + '.' + member
            binding = imported && { ...imported, name: imported.name + '.' + member }
          } else if (receiver.kind === ts.SyntaxKind.ThisKeyword && symbol.includes('.')) {
            name = symbol.split('.')[0] + '.' + member
          }
        }
        if (!name) continue
        // The shared POST also handles a native-only preview command. Its guard cannot prove upload access.
        if (currentFile === 'src/app/api/pdm/drawing-revision-works/[workId]/files/route.ts' &&
          symbol === 'POST' && name !== 'DrawingRevisionWorkService.uploadFilePrincipal') continue
        const targetFile = binding ? resolve(currentFile, binding.module) : currentFile
        if (!targetFile) continue
        const nextVisited = new Set([...visited, key])
        let next = inspect(targetFile, binding?.name ?? name, nextVisited)
        // A native wrapper can hand a concrete domain service to a callback.
        // Resolve that receiver from execute(new Service(...)), not its label.
        if (!next) {
          const target = load(targetFile), targetNode = target.functions.get(binding?.name ?? name)
          for (const [index, parameter] of (targetNode?.parameters ?? []).entries()) {
            const callback = call.arguments[index]
            if (!ts.isIdentifier(parameter.name) || !callback ||
                !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) ||
                !callback.parameters[0] || !ts.isIdentifier(callback.parameters[0].name)) continue
            const factories = []
            function factoryVisit(child) {
              if (ts.isCallExpression(child) && ts.isIdentifier(child.expression) &&
                  child.expression.text === parameter.name.text &&
                  child.arguments[0] && ts.isNewExpression(child.arguments[0]) &&
                  ts.isIdentifier(child.arguments[0].expression)) factories.push(child.arguments[0].expression.text)
              ts.forEachChild(child, factoryVisit)
            }
            ts.forEachChild(targetNode, factoryVisit)
            for (const className of factories) {
              const imported = target.imports.get(className), classFile = imported ? resolve(targetFile, imported.module) : targetFile
              if (!classFile) continue
              const methods = []
              function callbackVisit(child) {
                if (ts.isCallExpression(child) && ts.isPropertyAccessExpression(child.expression) &&
                    ts.isIdentifier(child.expression.expression) &&
                    child.expression.expression.text === callback.parameters[0].name.text) methods.push(child.expression.name.text)
                ts.forEachChild(child, callbackVisit)
              }
              callbackVisit(callback)
              for (const member of methods) {
                next = inspect(classFile, (imported?.name ?? className) + '.' + member, nextVisited)
                if (next) break
              }
              if (next) break
            }
            if (next) break
          }
        }
        if (next) {
          const answer = { ...next, evidence: [
            { file: currentFile, line: ast.getLineAndCharacterOfPosition(call.getStart(ast)).line + 1, symbol, call: name },
            ...next.evidence
          ] }
          memo.set(key, answer)
          return answer
        }
      }
      memo.set(key, null)
      return null
    }
    return inspect(file, method) ?? { state: 'unconfirmed', reason: 'native Principal method integration requires verification', evidence: [] }
  }
}
