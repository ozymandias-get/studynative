/**
 * Import extraction, alias configuration loading and static resolution.
 *
 * Aliases come from the real tsconfig.json and config/vite.aliases.mts files
 * rather than a hand-maintained map. NodeNext-style `.js` specifiers resolve
 * back to their TypeScript source files.
 */
import path from 'node:path'

import ts from 'typescript'

import { isAssetExtension, scriptKindFor } from './file-classification.mjs'
import { fileExistsSafe, readSafeText } from './path-safety.mjs'
import { compareStrings, uniqueSorted } from './util.mjs'

const BUILTIN_MODULES = new Set([
  'assert',
  'buffer',
  'child_process',
  'cluster',
  'crypto',
  'dgram',
  'dns',
  'events',
  'fs',
  'http',
  'https',
  'module',
  'net',
  'os',
  'path',
  'process',
  'querystring',
  'readline',
  'repl',
  'stream',
  'timers',
  'tls',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'worker_threads',
  'zlib'
])

const RESOLVE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.d.ts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json'
]

function normalizeAliasTarget(target) {
  return target.replace(/^\.\//, '').replaceAll('\\', '/')
}

function parseTsconfigPaths(root) {
  if (!fileExistsSafe(root, 'tsconfig.json')) return { entries: [], source: null }
  const text = readSafeText(root, 'tsconfig.json')
  const parsed = ts.parseConfigFileTextToJson('tsconfig.json', text)
  if (parsed.error) return { entries: [], source: 'tsconfig.json' }
  const paths =
    parsed.config && parsed.config.compilerOptions && parsed.config.compilerOptions.paths
  if (!paths || typeof paths !== 'object') return { entries: [], source: 'tsconfig.json' }
  const entries = []
  for (const [pattern, targets] of Object.entries(paths)) {
    if (!Array.isArray(targets) || targets.length === 0) continue
    entries.push({
      pattern,
      target: normalizeAliasTarget(String(targets[0]))
    })
  }
  return { entries, source: 'tsconfig.json' }
}

function parseViteAliases(root) {
  const file = 'config/vite.aliases.mts'
  if (!fileExistsSafe(root, file)) return { entries: [], source: null }
  const text = readSafeText(root, file)
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const entries = []
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'viteAliases' &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      for (const property of node.initializer.properties) {
        if (!ts.isPropertyAssignment(property) || !ts.isStringLiteral(property.name)) continue
        let target = ''
        const value = property.initializer
        if (ts.isStringLiteral(value)) target = value.text
        else if (ts.isCallExpression(value)) {
          const args = value.arguments
          if (args.length > 0 && ts.isStringLiteral(args[args.length - 1])) {
            target = args[args.length - 1].text
          }
        }
        if (target) {
          const normalized = normalizeAliasTarget(target).replace(/\/$/, '')
          entries.push({ pattern: `${property.name.text}/*`, target: `${normalized}/*` })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return { entries, source: file }
}

function patternToRegex(pattern) {
  const escaped = pattern
    .split('*')
    .map((part) => part.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('(.*)')
  return new RegExp(`^${escaped}$`)
}

export function loadAliasConfiguration(root) {
  const tsconfig = parseTsconfigPaths(root)
  const vite = parseViteAliases(root)
  const merged = new Map()
  for (const entry of tsconfig.entries)
    merged.set(entry.pattern, { ...entry, source: 'tsconfig.json' })
  for (const entry of vite.entries) {
    const existing = merged.get(entry.pattern)
    if (existing && existing.target !== entry.target) {
      merged.set(`${entry.pattern}#vite`, { ...entry, source: 'config/vite.aliases.mts' })
    } else if (!existing) {
      merged.set(entry.pattern, { ...entry, source: 'config/vite.aliases.mts' })
    }
  }
  const entries = [...merged.values()].sort((left, right) => {
    const leftPrefix = left.pattern.replace('*', '')
    const rightPrefix = right.pattern.replace('*', '')
    return rightPrefix.length - leftPrefix.length || compareStrings(left.pattern, right.pattern)
  })
  return {
    entries,
    sources: [tsconfig.source, vite.source].filter(Boolean),
    hasTsconfig: tsconfig.source !== null,
    hasVite: vite.source !== null
  }
}

export function isInternalSpecifier(specifier, aliasConfig) {
  if (specifier.startsWith('.')) return true
  if (specifier.startsWith('@src/')) return true
  return aliasConfig.entries.some((entry) => patternToRegex(entry.pattern).test(specifier))
}

function applyAlias(specifier, aliasConfig) {
  for (const entry of aliasConfig.entries) {
    const match = specifier.match(patternToRegex(entry.pattern))
    if (!match) continue
    return entry.target.replace('*', match[1] || '')
  }
  return null
}

function candidateVariants(base) {
  const candidates = []
  if (base.endsWith('.js')) {
    const stem = base.slice(0, -3)
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.d.ts`, `${stem}.mts`, base)
  } else if (base.endsWith('.jsx')) {
    const stem = base.slice(0, -4)
    candidates.push(`${stem}.tsx`, `${stem}.ts`, base)
  } else if (base.endsWith('.mjs')) {
    const stem = base.slice(0, -4)
    candidates.push(`${stem}.mts`, `${stem}.ts`, base)
  } else if (base.endsWith('.cjs')) {
    const stem = base.slice(0, -4)
    candidates.push(`${stem}.cts`, `${stem}.ts`, base)
  } else {
    candidates.push(base)
  }
  for (const extension of RESOLVE_EXTENSIONS) {
    if (!base.endsWith(extension)) candidates.push(`${base}${extension}`)
  }
  for (const extension of ['.ts', '.tsx', '.js', '.jsx']) {
    candidates.push(`${base}/index${extension}`)
  }
  return [...new Set(candidates)]
}

export function resolveSpecifier({ fileSet, aliasConfig, fromFile, rawSpecifier }) {
  if (!rawSpecifier) return { kind: 'unresolved', reason: 'empty specifier' }
  const queryIndex = rawSpecifier.indexOf('?')
  const specifier = queryIndex >= 0 ? rawSpecifier.slice(0, queryIndex) : rawSpecifier
  if (specifier.startsWith('node:') || BUILTIN_MODULES.has(specifier)) {
    return { kind: 'builtin', target: specifier }
  }
  const internal =
    specifier.startsWith('.') ||
    applyAlias(specifier, aliasConfig) !== null ||
    specifier.startsWith('@src/')
  if (!internal) {
    const parts = specifier.split('/')
    const packageName = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
    return { kind: 'external', packageName }
  }
  let base = ''
  if (specifier.startsWith('.')) {
    base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier))
  } else {
    const aliased = applyAlias(specifier, aliasConfig)
    if (aliased) base = path.posix.normalize(aliased)
    else return { kind: 'unresolved', reason: 'unknown internal alias' }
  }
  if (
    base.startsWith('../') ||
    base === '..' ||
    path.posix.isAbsolute(base) ||
    base.startsWith('/')
  ) {
    return { kind: 'unresolved', reason: 'path escapes repository root' }
  }
  const candidates = candidateVariants(base.replace(/^\.\//, ''))
  for (const candidate of candidates) {
    if (fileSet.has(candidate)) {
      const extension = path.posix.extname(candidate)
      return {
        kind: isAssetExtension(extension) ? 'asset' : 'file',
        target: candidate
      }
    }
  }
  return { kind: 'unresolved', reason: 'no matching repository file' }
}

function binding(name, imported, local, typeOnly) {
  return { imported: imported || name, local: local || name, typeOnly: Boolean(typeOnly) }
}

function classifyImportKind(bindings) {
  if (bindings.length === 0) return 'import'
  if (bindings.every((entry) => entry.typeOnly)) return 'type-only'
  if (bindings.some((entry) => entry.typeOnly)) return 'mixed'
  return 'import'
}

/**
 * Extract import/re-export relations from a source file.
 */
export function extractModuleRelations(file, text) {
  const sourceFile = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(file)
  )
  const relations = []
  const unresolvedDynamic = []
  const lineOf = (node) =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const specifier = statement.moduleSpecifier.text
      const clause = statement.importClause
      if (!clause) {
        relations.push({
          specifier,
          kind: 'import',
          line: lineOf(statement),
          names: [],
          sideEffect: true
        })
        continue
      }
      const bindings = []
      if (clause.name)
        bindings.push(binding('default', 'default', clause.name.text, clause.isTypeOnly))
      if (clause.namedBindings) {
        if (ts.isNamespaceImport(clause.namedBindings)) {
          bindings.push(binding('*', '*', clause.namedBindings.name.text, clause.isTypeOnly))
        } else {
          for (const element of clause.namedBindings.elements) {
            bindings.push(
              binding(
                element.name.text,
                element.propertyName ? element.propertyName.text : element.name.text,
                element.name.text,
                clause.isTypeOnly || element.isTypeOnly
              )
            )
          }
        }
      }
      relations.push({
        specifier,
        kind: classifyImportKind(bindings),
        line: lineOf(statement),
        names: bindings
      })
      continue
    }
    if (ts.isImportEqualsDeclaration(statement)) {
      if (
        statement.moduleReference &&
        ts.isExternalModuleReference(statement.moduleReference) &&
        statement.moduleReference.expression &&
        ts.isStringLiteral(statement.moduleReference.expression)
      ) {
        relations.push({
          specifier: statement.moduleReference.expression.text,
          kind: 'require',
          line: lineOf(statement),
          names: [binding('default', 'default', statement.name.text, false)]
        })
      }
      continue
    }
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const specifier = statement.moduleSpecifier.text
      const clause = statement.exportClause
      if (!clause) {
        relations.push({
          specifier,
          kind: statement.isTypeOnly ? 'type-only-reexport' : 're-export',
          line: lineOf(statement),
          names: []
        })
        continue
      }
      if (ts.isNamespaceExport(clause)) {
        relations.push({
          specifier,
          kind: 'namespace-reexport',
          line: lineOf(statement),
          names: [binding('*', '*', clause.name.text, statement.isTypeOnly)]
        })
        continue
      }
      if (ts.isNamedExports(clause)) {
        const bindings = clause.elements.map((element) =>
          binding(
            element.name.text,
            element.propertyName ? element.propertyName.text : element.name.text,
            element.name.text,
            statement.isTypeOnly || element.isTypeOnly
          )
        )
        let kind = 're-export'
        if (bindings.every((entry) => entry.typeOnly)) kind = 'type-only-reexport'
        else if (bindings.some((entry) => entry.typeOnly)) kind = 'mixed-reexport'
        relations.push({
          specifier,
          kind,
          line: lineOf(statement),
          names: bindings
        })
      }
      continue
    }
  }

  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const firstArgument = node.arguments[0]
      const isStaticString =
        firstArgument &&
        (ts.isStringLiteral(firstArgument) || ts.isNoSubstitutionTemplateLiteral(firstArgument))
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        if (isStaticString) {
          relations.push({
            specifier: firstArgument.text,
            kind: 'dynamic',
            line: lineOf(node),
            names: []
          })
        } else {
          unresolvedDynamic.push({
            line: lineOf(node),
            reason: 'non-static dynamic import cannot be resolved statically'
          })
        }
      } else if (ts.isIdentifier(node.expression) && node.expression.text === 'require') {
        if (isStaticString) {
          relations.push({
            specifier: firstArgument.text,
            kind: 'require',
            line: lineOf(node),
            names: []
          })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)

  relations.sort(
    (left, right) => left.line - right.line || compareStrings(left.specifier, right.specifier)
  )
  return { relations, unresolvedDynamic }
}

function normalizeRelation(relation) {
  const names = relation.names
    .map((entry) => {
      const record = { local: entry.local }
      if (entry.imported && entry.imported !== entry.local) record.imported = entry.imported
      if (entry.typeOnly) record.typeOnly = true
      return record
    })
    .sort(
      (left, right) =>
        compareStrings(left.local, right.local) ||
        compareStrings(left.imported || left.local, right.imported || right.local) ||
        Number(Boolean(left.typeOnly)) - Number(Boolean(right.typeOnly))
    )
  const normalized = {
    kind: relation.kind,
    specifier: relation.specifier,
    line: relation.line
  }
  if (names.length > 0) normalized.names = names
  return normalized
}

/**
 * Analyze dependencies for a set of code files. Test files do not contribute
 * production dependency edges; they are analyzed by test-mapping.mjs.
 */
export function analyzeDependencies({ root, files, texts, aliasConfig, isProductionFile }) {
  const fileSet = new Set(files)
  const edgesByPair = new Map()
  const unresolvedImports = []
  const dynamicRuntimeImports = []
  const externalByPair = new Map()
  const perFileRelations = new Map()

  for (const file of files) {
    if (!isProductionFile(file)) continue
    const text = texts.get(file) || ''
    const { relations, unresolvedDynamic } = extractModuleRelations(file, text)
    const resolvedRelations = []
    for (const relation of relations) {
      const resolution = resolveSpecifier({
        fileSet,
        aliasConfig,
        fromFile: file,
        rawSpecifier: relation.specifier
      })
      resolvedRelations.push({ relation, resolution })
      if (resolution.kind === 'file' || resolution.kind === 'asset') {
        const key = `${file}\0${resolution.target}`
        if (!edgesByPair.has(key)) {
          edgesByPair.set(key, {
            from: file,
            to: resolution.target,
            targetKind: resolution.kind === 'asset' ? 'asset' : 'code',
            relations: []
          })
        }
        edgesByPair.get(key).relations.push(normalizeRelation(relation))
      } else if (resolution.kind === 'external') {
        const key = `${file}\0${resolution.packageName}`
        if (!externalByPair.has(key)) {
          externalByPair.set(key, {
            from: file,
            package: resolution.packageName,
            kinds: new Set(),
            specifiers: new Set()
          })
        }
        const record = externalByPair.get(key)
        record.kinds.add(relation.kind)
        record.specifiers.add(relation.specifier)
      } else if (resolution.kind === 'unresolved') {
        unresolvedImports.push({
          from: file,
          specifier: relation.specifier,
          kind: relation.kind,
          line: relation.line,
          reason: resolution.reason
        })
      }
    }
    for (const entry of unresolvedDynamic) {
      dynamicRuntimeImports.push({
        from: file,
        kind: 'dynamic',
        line: entry.line,
        reason: entry.reason
      })
    }
    perFileRelations.set(file, resolvedRelations)
  }

  const dependencies = [...edgesByPair.values()]
    .map((edge) => {
      edge.relations.sort(
        (left, right) =>
          left.line - right.line ||
          compareStrings(left.kind, right.kind) ||
          compareStrings(left.specifier, right.specifier)
      )
      const kinds = uniqueSorted(edge.relations.map((relation) => relation.kind))
      return {
        from: edge.from,
        to: edge.to,
        targetKind: edge.targetKind,
        kinds,
        relations: edge.relations
      }
    })
    .sort(
      (left, right) =>
        compareStrings(left.from, right.from) ||
        compareStrings(left.to, right.to) ||
        compareStrings(left.targetKind, right.targetKind)
    )

  const externalImports = [...externalByPair.values()]
    .map((record) => ({
      from: record.from,
      package: record.package,
      kinds: uniqueSorted([...record.kinds]),
      specifiers: uniqueSorted([...record.specifiers])
    }))
    .sort(
      (left, right) =>
        compareStrings(left.from, right.from) || compareStrings(left.package, right.package)
    )

  unresolvedImports.sort(
    (left, right) =>
      compareStrings(left.from, right.from) ||
      left.line - right.line ||
      compareStrings(left.specifier, right.specifier)
  )
  dynamicRuntimeImports.sort(
    (left, right) => compareStrings(left.from, right.from) || left.line - right.line
  )

  return {
    dependencies,
    unresolvedImports,
    dynamicRuntimeImports,
    externalImports,
    perFileRelations
  }
}

export { BUILTIN_MODULES }
