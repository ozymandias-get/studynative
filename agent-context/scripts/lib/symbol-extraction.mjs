/**
 * AST-based symbol extraction (TypeScript Compiler API).
 *
 * Extracts public exports, re-exports, internal top-level declarations and
 * class methods without regex guessing. Re-export definition locations are
 * resolved later against the complete file graph (see manifest.mjs).
 */
import path from 'node:path'

import ts from 'typescript'

import { scriptKindFor } from './file-classification.mjs'
import { compareStrings } from './util.mjs'

function getModifiers(node) {
  return ts.canHaveModifiers(node) ? ts.getModifiers(node) || [] : []
}

function hasModifier(node, kind) {
  return getModifiers(node).some((modifier) => modifier.kind === kind)
}

function isExported(node) {
  return hasModifier(node, ts.SyntaxKind.ExportKeyword)
}

function isDefaultExport(node) {
  return hasModifier(node, ts.SyntaxKind.DefaultKeyword)
}

function isPrivateModifier(node) {
  return hasModifier(node, ts.SyntaxKind.PrivateKeyword)
}

function unwrapExpression(expression) {
  let current = expression
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression(current))
  ) {
    current = current.expression
  }
  return current
}

function containsJsx(node) {
  let found = false
  const visit = (current) => {
    if (found || !current) return
    if (
      ts.isJsxElement(current) ||
      ts.isJsxSelfClosingElement(current) ||
      ts.isJsxFragment(current)
    ) {
      found = true
      return
    }
    ts.forEachChild(current, visit)
  }
  visit(node)
  return found
}

function isFunctionLikeInitializer(expression) {
  return ts.isArrowFunction(expression) || ts.isFunctionExpression(expression)
}

function classifyFunctionNode(name, node, file) {
  if (/^use[A-Z]/.test(name)) return 'Hook'
  if (/^[A-Z]/.test(name) && containsJsx(node)) {
    return /Provider$/.test(name) ? 'Provider' : 'Component'
  }
  if (/^[A-Z]/.test(name) && /\.(tsx|jsx)$/.test(file)) return 'Component'
  return 'Function'
}

function classifyNamedKind(name, expression, file, exported, sourceText) {
  const normalized = expression ? unwrapExpression(expression) : null
  if (normalized && isFunctionLikeInitializer(normalized)) {
    if (/^use[A-Z]/.test(name)) return 'Hook'
    if (/^[A-Z]/.test(name) && containsJsx(normalized)) {
      return /Provider$/.test(name) ? 'Provider' : 'Component'
    }
    if (/^[A-Z]/.test(name) && /\.(tsx|jsx)$/.test(file)) return 'Component'
    return 'Function'
  }
  if (normalized && ts.isCallExpression(normalized)) {
    const callee = normalized.expression.getText()
    if (callee === 'createContext' || callee.endsWith('.createContext')) return 'Context'
    if (
      (callee === 'create' || callee.endsWith('.create')) &&
      (/^use[A-Z]\w*Store$/.test(name) ||
        sourceText.includes("from 'zustand'") ||
        sourceText.includes('from "zustand"'))
    ) {
      return 'Store'
    }
    if (callee === 'React.memo' || callee === 'memo' || callee === 'forwardRef') {
      const firstArgument = normalized.arguments[0]
      if (
        firstArgument &&
        (isFunctionLikeInitializer(unwrapExpression(firstArgument)) || containsJsx(firstArgument))
      ) {
        if (/^[A-Z]/.test(name)) return /Provider$/.test(name) ? 'Provider' : 'Component'
      }
    }
    if (/^(create|build|make|register|load)[A-Z]/.test(name) || /Service$/.test(name)) {
      return 'Service'
    }
    return 'Constant'
  }
  if (normalized && ts.isClassExpression(normalized)) {
    return /^[A-Z]/.test(name) && /\.(tsx|jsx)$/.test(file) ? 'Component' : 'Class'
  }
  if (
    normalized &&
    (ts.isObjectLiteralExpression(normalized) || ts.isArrayLiteralExpression(normalized))
  ) {
    return 'Constant'
  }
  if (normalized && ts.isNewExpression(normalized)) return 'Service'
  if (!exported) return 'Internal'
  return 'Constant'
}

function tagsFor(kind, name, file) {
  const tags = []
  if (kind === 'Hook') tags.push('hook')
  if (kind === 'Component') tags.push('component')
  if (kind === 'Provider') tags.push('provider', 'component')
  if (kind === 'Store') tags.push('store')
  if (kind === 'Context') tags.push('context')
  if (kind === 'Service') tags.push('service')
  if (/^register.*Handlers$/.test(name)) tags.push('ipc-handler')
  if (file === 'shared/constants/ipcChannels.ts' || file === 'shared/types/ipcContract.ts') {
    tags.push('ipc-contract')
  }
  if (/(^|\/)index\.(ts|tsx|js|mjs|cjs)$/.test(file)) tags.push('barrel')
  return tags
}

function symbolBase(file, name, kind, line, exported, tags) {
  return {
    file,
    name,
    kind,
    exported,
    line,
    tags: [...new Set(tags)].sort(compareStrings)
  }
}

function addClassMethods(file, classNode, className, classExported, symbols, lineOf) {
  for (const member of classNode.members) {
    const isMethod =
      ts.isMethodDeclaration(member) ||
      ts.isGetAccessorDeclaration(member) ||
      ts.isSetAccessorDeclaration(member)
    if (!isMethod) continue
    if (ts.isConstructorDeclaration(member)) continue
    if (isPrivateModifier(member)) continue
    if (!member.name) continue
    let memberName = ''
    if (
      ts.isIdentifier(member.name) ||
      ts.isStringLiteral(member.name) ||
      ts.isNumericLiteral(member.name)
    ) {
      memberName = member.name.text
    } else if (ts.isPrivateIdentifier(member.name)) {
      continue
    } else {
      continue
    }
    const tags = classExported ? ['class-method'] : ['class-method', 'internal']
    if (ts.isGetAccessorDeclaration(member)) tags.push('getter')
    if (ts.isSetAccessorDeclaration(member)) tags.push('setter')
    const symbol = symbolBase(file, memberName, 'Method', lineOf(member), classExported, tags)
    symbol.parent = className
    symbols.push(symbol)
  }
}

function propertyNameText(name) {
  if (!name) return ''
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text
  }
  return ''
}

function collectCommonJsSymbols(sourceFile, file, symbols, unsupported, lineOf, sourceText) {
  const visit = (node) => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const left = node.left
      const right = unwrapExpression(node.right)
      if (
        ts.isPropertyAccessExpression(left) &&
        ts.isIdentifier(left.expression) &&
        left.expression.text === 'module' &&
        left.name.text === 'exports'
      ) {
        if (ts.isObjectLiteralExpression(right)) {
          for (const property of right.properties) {
            if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) {
              if (ts.isSpreadAssignment(property)) continue
              continue
            }
            const name = propertyNameText(property.name)
            if (!name) continue
            const value = ts.isPropertyAssignment(property)
              ? unwrapExpression(property.initializer)
              : property.name
            const kind = classifyNamedKind(name, value, file, true, sourceText)
            const symbol = symbolBase(file, name, kind, lineOf(property), true, [
              'commonjs',
              'named-export',
              ...tagsFor(kind, name, file)
            ])
            symbols.push(symbol)
          }
        } else {
          let kind = 'DefaultExport'
          let localName = ''
          if (right && ts.isIdentifier(right)) localName = right.text
          if (
            right &&
            (isFunctionLikeInitializer(right) || ts.isClassExpression(right) || containsJsx(right))
          ) {
            kind = /^[A-Z]/.test(localName) && containsJsx(right) ? 'Component' : 'Function'
          }
          const symbol = symbolBase(file, 'default', kind, lineOf(node), true, [
            'commonjs',
            'default-export'
          ])
          if (localName) {
            symbol.localName = localName
            symbol.definitionName = localName
          }
          symbols.push(symbol)
        }
      } else if (
        ts.isPropertyAccessExpression(left) &&
        ts.isPropertyAccessExpression(left.expression) &&
        ts.isIdentifier(left.expression.expression) &&
        left.expression.expression.text === 'module' &&
        left.expression.name.text === 'exports'
      ) {
        const name = left.name.text
        const kind = classifyNamedKind(name, right, file, true, sourceText)
        symbols.push(
          symbolBase(file, name, kind, lineOf(node), true, [
            'commonjs',
            'named-export',
            ...tagsFor(kind, name, file)
          ])
        )
      } else if (
        ts.isPropertyAccessExpression(left) &&
        ts.isIdentifier(left.expression) &&
        left.expression.text === 'exports'
      ) {
        const name = left.name.text
        const kind = classifyNamedKind(name, right, file, true, sourceText)
        symbols.push(
          symbolBase(file, name, kind, lineOf(node), true, [
            'commonjs',
            'named-export',
            ...tagsFor(kind, name, file)
          ])
        )
      } else if (
        ts.isElementAccessExpression(left) &&
        ((ts.isIdentifier(left.expression) && left.expression.text === 'exports') ||
          (ts.isPropertyAccessExpression(left.expression) &&
            ts.isIdentifier(left.expression.expression) &&
            left.expression.expression.text === 'module' &&
            left.expression.name.text === 'exports'))
      ) {
        if (ts.isStringLiteral(left.argumentExpression)) {
          const name = left.argumentExpression.text
          const kind = classifyNamedKind(name, right, file, true, sourceText)
          symbols.push(
            symbolBase(file, name, kind, lineOf(node), true, [
              'commonjs',
              'named-export',
              ...tagsFor(kind, name, file)
            ])
          )
        } else {
          unsupported.push({
            file,
            line: lineOf(node),
            reason: 'dynamic CommonJS export property cannot be resolved statically'
          })
        }
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'Object' &&
      node.expression.name.text === 'defineProperty' &&
      node.arguments.length >= 2 &&
      ts.isIdentifier(node.arguments[0]) &&
      node.arguments[0].text === 'exports' &&
      ts.isStringLiteral(node.arguments[1])
    ) {
      const name = node.arguments[1].text
      const symbol = symbolBase(file, name, 'Constant', lineOf(node), true, [
        'commonjs',
        'named-export'
      ])
      symbols.push(symbol)
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
}

/**
 * Extract symbols from one source file.
 * @returns {{symbols: object[], unsupported: Array<{file:string,line:number,reason:string}>}}
 */
export function extractSymbols(file, text) {
  const sourceFile = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(file)
  )
  const symbols = []
  const unsupported = []
  const lineOf = (node) =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1

  // Named local export lists: `export { foo as bar }` (without a module specifier).
  const localExports = new Map()
  for (const statement of sourceFile.statements) {
    if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        const localName = element.propertyName ? element.propertyName.text : element.name.text
        const exportedName = element.name.text
        localExports.set(localName, { exportedName, node: statement, element })
      }
    }
  }

  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement)) {
      const name = statement.name ? statement.name.text : 'default'
      const exported = isExported(statement)
      if (!exported && !statement.name) continue
      if (!exported && !ts.isFunctionDeclaration(statement)) continue
      const effectiveExported = exported || localExports.has(name)
      if (!effectiveExported && !statement.name) continue
      if (effectiveExported || exported === false) {
        // Internal top-level functions are included only when named.
      }
      if (!statement.name && !isDefaultExport(statement)) continue
      const kind = classifyFunctionNode(name, statement, file)
      const symbol = symbolBase(
        file,
        name,
        kind,
        lineOf(statement),
        effectiveExported,
        effectiveExported ? tagsFor(kind, name, file) : ['internal', 'top-level']
      )
      if (isDefaultExport(statement)) symbol.tags.push('default-export')
      if (isDefaultExport(statement) && !statement.name) symbol.tags.push('anonymous')
      if (/^register.*Handlers$/.test(name) && effectiveExported) symbol.tags.push('ipc-handler')
      symbols.push(symbol)
      continue
    }

    if (ts.isClassDeclaration(statement)) {
      const className = statement.name ? statement.name.text : 'default'
      const exported = isExported(statement)
      if (!statement.name && !isDefaultExport(statement)) continue
      const effectiveExported = exported || localExports.has(className)
      const kind =
        /^[A-Z]/.test(className) && containsJsx(statement) && /\.(tsx|jsx)$/.test(file)
          ? 'Component'
          : 'Class'
      const symbol = symbolBase(
        file,
        className,
        kind,
        lineOf(statement),
        effectiveExported,
        effectiveExported ? tagsFor(kind, className, file) : ['internal', 'top-level']
      )
      if (isDefaultExport(statement)) symbol.tags.push('default-export')
      if (isDefaultExport(statement) && !statement.name) symbol.tags.push('anonymous')
      symbols.push(symbol)
      addClassMethods(file, statement, className, effectiveExported, symbols, lineOf)
      continue
    }

    if (ts.isInterfaceDeclaration(statement)) {
      if (isExported(statement) || localExports.has(statement.name.text)) {
        symbols.push(
          symbolBase(
            file,
            statement.name.text,
            'Interface',
            lineOf(statement),
            true,
            tagsFor('Interface', statement.name.text, file)
          )
        )
      }
      continue
    }
    if (ts.isTypeAliasDeclaration(statement)) {
      if (isExported(statement) || localExports.has(statement.name.text)) {
        symbols.push(
          symbolBase(
            file,
            statement.name.text,
            'Type',
            lineOf(statement),
            true,
            tagsFor('Type', statement.name.text, file)
          )
        )
      }
      continue
    }
    if (ts.isEnumDeclaration(statement)) {
      if (isExported(statement) || localExports.has(statement.name.text)) {
        symbols.push(
          symbolBase(
            file,
            statement.name.text,
            'Enum',
            lineOf(statement),
            true,
            tagsFor('Enum', statement.name.text, file)
          )
        )
      }
      continue
    }
    if (ts.isVariableStatement(statement)) {
      const exported = isExported(statement)
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue
        const name = declaration.name.text
        const effectiveExported = exported || localExports.has(name)
        if (!effectiveExported) continue
        const kind = classifyNamedKind(name, declaration.initializer, file, true, text)
        symbols.push(
          symbolBase(file, name, kind, lineOf(statement), true, tagsFor(kind, name, file))
        )
      }
      continue
    }
    if (ts.isExportAssignment(statement)) {
      const expression = unwrapExpression(statement.expression)
      let expressionForKind = expression
      let name = 'default'
      let localName = ''
      if (
        expression &&
        ts.isCallExpression(expression) &&
        ts.isIdentifier(expression.expression) &&
        ['memo', 'forwardRef'].includes(expression.expression.text) &&
        expression.arguments.length > 0
      ) {
        expressionForKind = unwrapExpression(expression.arguments[0])
      }
      if (statement.isExportEquals) {
        name = 'default'
      } else if (expressionForKind && ts.isIdentifier(expressionForKind)) {
        localName = expressionForKind.text
      }
      let kind = 'DefaultExport'
      if (expressionForKind && isFunctionLikeInitializer(expressionForKind)) {
        if (containsJsx(expressionForKind)) {
          kind = /Provider$/.test(localName) ? 'Provider' : 'Component'
        } else if (/\.(tsx|jsx)$/.test(file) && /^[A-Z]/.test(localName)) {
          kind = 'Component'
        } else {
          kind = 'Function'
        }
      } else if (expressionForKind && ts.isClassExpression(expressionForKind)) {
        kind = containsJsx(expressionForKind) ? 'Component' : 'Class'
      } else if (expressionForKind && ts.isIdentifier(expressionForKind)) {
        const named = symbols.find(
          (symbol) => symbol.name === expressionForKind.text && symbol.line < lineOf(statement)
        )
        if (named) kind = named.kind
      }
      const symbol = symbolBase(file, name, kind, lineOf(statement), true, [
        'default-export',
        ...tagsFor(kind, name, file)
      ])
      if (localName) {
        symbol.localName = localName
        symbol.definitionName = localName
      }
      if (
        !localName &&
        !statement.isExportEquals &&
        expression &&
        (isFunctionLikeInitializer(expression) || ts.isClassExpression(expression))
      ) {
        symbol.tags.push('anonymous')
      }
      if (statement.isExportEquals) symbol.tags.push('commonjs', 'export-equals')
      symbols.push(symbol)
      continue
    }
    if (ts.isExportDeclaration(statement)) {
      const clause = statement.exportClause
      if (statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
        const specifier = statement.moduleSpecifier.text
        if (!clause) {
          symbols.push({
            ...symbolBase(
              file,
              `* from '${specifier}'`,
              statement.isTypeOnly ? 'TypeStarReExport' : 'StarReExport',
              lineOf(statement),
              true,
              ['barrel', 'star-reexport', ...(statement.isTypeOnly ? ['type-only'] : [])]
            ),
            targetSpecifier: specifier
          })
          continue
        }
        if (ts.isNamespaceExport(clause)) {
          const symbol = {
            ...symbolBase(file, clause.name.text, 'NamespaceReExport', lineOf(statement), true, [
              'barrel',
              'namespace-reexport',
              ...(statement.isTypeOnly ? ['type-only'] : [])
            ]),
            targetSpecifier: specifier,
            importedName: '*'
          }
          if (statement.isTypeOnly) symbol.typeOnly = true
          symbols.push(symbol)
          continue
        }
        if (ts.isNamedExports(clause)) {
          for (const element of clause.elements) {
            const importedName = element.propertyName
              ? element.propertyName.text
              : element.name.text
            const exportedName = element.name.text
            const typeOnly = statement.isTypeOnly || element.isTypeOnly
            const symbol = {
              ...symbolBase(
                file,
                exportedName,
                typeOnly ? 'TypeReExport' : 'ReExport',
                lineOf(element),
                true,
                ['barrel', 'reexport', ...(typeOnly ? ['type-only'] : [])]
              ),
              targetSpecifier: specifier,
              importedName
            }
            if (typeOnly) symbol.typeOnly = true
            if (importedName !== exportedName) symbol.tags.push('alias-reexport')
            symbols.push(symbol)
          }
        }
        continue
      }
      if (clause && ts.isNamedExports(clause)) {
        for (const element of clause.elements) {
          const localName = element.propertyName ? element.propertyName.text : element.name.text
          const exportedName = element.name.text
          if (exportedName === localName) continue
          const symbol = {
            ...symbolBase(
              file,
              exportedName,
              statement.isTypeOnly ? 'TypeReExport' : 'ReExport',
              lineOf(element),
              true,
              ['alias-export', ...(statement.isTypeOnly ? ['type-only'] : [])]
            ),
            localName
          }
          if (statement.isTypeOnly) symbol.typeOnly = true
          symbols.push(symbol)
        }
      }
      continue
    }
  }

  collectCommonJsSymbols(sourceFile, file, symbols, unsupported, lineOf, text)

  // De-duplicate identical declarations produced by both declaration and export forms.
  for (const symbol of symbols) {
    symbol.tags = [...new Set(symbol.tags)].sort(compareStrings)
  }
  const seen = new Map()
  for (const symbol of symbols) {
    const key = `${symbol.name}|${symbol.kind}|${symbol.parent || ''}|${symbol.line}|${symbol.exported}`
    if (seen.has(key)) {
      const existing = seen.get(key)
      if (symbol.tags.length > 0) {
        existing.tags = [...new Set([...existing.tags, ...symbol.tags])].sort(compareStrings)
      }
      continue
    }
    seen.set(key, symbol)
  }
  return { symbols: [...seen.values()], unsupported, sourceFile }
}

export function extractSymbolsSafe(file, text) {
  const result = extractSymbols(file, text)
  return { symbols: result.symbols, unsupported: result.unsupported }
}

export function isRelativeOrAliasSpecifier(specifier) {
  return (
    specifier.startsWith('.') ||
    specifier.startsWith('@app/') ||
    specifier.startsWith('@shared/') ||
    specifier.startsWith('@shared-core/') ||
    specifier.startsWith('@electron/') ||
    specifier.startsWith('@ui/') ||
    specifier.startsWith('@features/') ||
    specifier.startsWith('@platform/')
  )
}

export function fileBasenameWithoutExtension(file) {
  return path.posix.basename(file).replace(/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, '')
}
