/**
 * Evidence-based test-to-source mapping.
 *
 * A string literal, mock or import is recorded with its own evidence kind and
 * is never silently promoted to "this behavior is tested".
 */
import path from 'node:path'

import ts from 'typescript'

import { resolveSpecifier } from './dependency-resolution.mjs'
import { isTestFile, isTestSuiteFile, scriptKindFor } from './file-classification.mjs'
import { fileExistsSafe, readSafeText } from './path-safety.mjs'
import { compareStrings, sanitizeText, uniqueSorted } from './util.mjs'

export const TEST_EVIDENCE_KINDS = [
  'direct-import',
  'dynamic-import',
  'mock-reference',
  'explicit-file-reference'
]

const DEFAULT_NODE_PREFIXES = [
  'electron/__tests__/app/',
  'electron/__tests__/core/',
  'electron/__tests__/features/pdf/',
  'electron/__tests__/features/screenshot/',
  'electron/__tests__/features/ai/',
  'electron/__tests__/features/web-session/',
  'electron/__tests__/features/native-messaging/',
  'electron/__tests__/features/shell-open/',
  'electron/__tests__/preload/'
]

function templateHeadText(node) {
  if (!node || !ts.isTemplateExpression(node)) return ''
  return node.head.text
}

function includeToPrefix(pattern) {
  const wildcardIndex = pattern.indexOf('*')
  const head = wildcardIndex >= 0 ? pattern.slice(0, wildcardIndex) : pattern
  if (head.endsWith('/')) return head
  const slashIndex = head.lastIndexOf('/')
  return slashIndex >= 0 ? `${head.slice(0, slashIndex + 1)}` : head
}

function parseProjectIncludePrefixes(expression, variables) {
  if (!expression) return []
  if (ts.isStringLiteral(expression)) return [includeToPrefix(expression.text)]
  if (ts.isTemplateExpression(expression)) return [includeToPrefix(templateHeadText(expression))]
  if (ts.isIdentifier(expression) && variables.has(expression.text)) {
    return parseProjectIncludePrefixes(variables.get(expression.text), variables)
  }
  if (ts.isArrayLiteralExpression(expression)) {
    const result = []
    for (const element of expression.elements) {
      result.push(...parseProjectIncludePrefixes(element, variables))
    }
    return result
  }
  return []
}

function parseObjectProperty(objectLiteral, name) {
  for (const property of objectLiteral.properties) {
    if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) continue
    if (property.name.text === name) return property.initializer
  }
  return null
}

/**
 * Read the Vitest project configuration (renderer/main environments and prefix
 * patterns) from vitest.config.mts; fall back to documented defaults when the
 * config is absent (e.g. minimal test fixtures).
 */
export function loadVitestConfiguration(root) {
  const file = 'vitest.config.mts'
  if (!fileExistsSafe(root, file)) {
    return {
      source: null,
      projects: [
        {
          name: 'renderer',
          environment: 'jsdom',
          prefixes: ['src/__tests__/', 'electron/__tests__/']
        },
        { name: 'main', environment: 'node', prefixes: DEFAULT_NODE_PREFIXES }
      ],
      nodePrefixes: DEFAULT_NODE_PREFIXES,
      rendererPrefixes: ['src/__tests__/', 'electron/__tests__/']
    }
  }
  const text = readSafeText(root, file)
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const variables = new Map()
  const visitVariables = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      variables.set(node.name.text, node.initializer)
    }
    ts.forEachChild(node, visitVariables)
  }
  visitVariables(sourceFile)

  const projects = []
  const visitProjects = (node) => {
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'projects' &&
      ts.isArrayLiteralExpression(node.initializer)
    ) {
      for (const element of node.initializer.elements) {
        if (!ts.isObjectLiteralExpression(element)) continue
        const testProperty = parseObjectProperty(element, 'test')
        const testObject =
          testProperty && ts.isObjectLiteralExpression(testProperty) ? testProperty : element
        const nameNode = parseObjectProperty(testObject, 'name')
        const environmentNode = parseObjectProperty(testObject, 'environment')
        const includeNode = parseObjectProperty(testObject, 'include')
        const name = nameNode && ts.isStringLiteral(nameNode) ? nameNode.text : 'unnamed'
        const environment =
          environmentNode && ts.isStringLiteral(environmentNode) ? environmentNode.text : 'unknown'
        let prefixes = parseProjectIncludePrefixes(includeNode, variables)
        if (name === 'renderer') {
          // Renderer excludes the node-project prefixes; main takes precedence below.
          prefixes = ['src/__tests__/', 'electron/__tests__/']
        }
        if (name === 'main' && prefixes.length === 0) prefixes = [...DEFAULT_NODE_PREFIXES]
        projects.push({
          name,
          environment,
          prefixes: uniqueSorted(prefixes.map((prefix) => prefix.replace(/\$\{[^}]+\}.*$/, '')))
        })
      }
    }
    ts.forEachChild(node, visitProjects)
  }
  visitProjects(sourceFile)

  if (projects.length === 0) {
    return {
      source: file,
      projects: [
        {
          name: 'renderer',
          environment: 'jsdom',
          prefixes: ['src/__tests__/', 'electron/__tests__/']
        },
        { name: 'main', environment: 'node', prefixes: DEFAULT_NODE_PREFIXES }
      ],
      nodePrefixes: DEFAULT_NODE_PREFIXES,
      rendererPrefixes: ['src/__tests__/', 'electron/__tests__/']
    }
  }
  const mainProject = projects.find((project) => project.name === 'main')
  const rendererProject = projects.find((project) => project.name === 'renderer')
  return {
    source: file,
    projects,
    nodePrefixes: mainProject ? mainProject.prefixes : DEFAULT_NODE_PREFIXES,
    rendererPrefixes: rendererProject ? rendererProject.prefixes : []
  }
}

export function resolveTestEnvironment(file, vitestConfig) {
  for (const project of vitestConfig.projects) {
    if (project.name === 'main' && project.prefixes.some((prefix) => file.startsWith(prefix))) {
      return { project: project.name, environment: project.environment }
    }
  }
  for (const project of vitestConfig.projects) {
    if (project.name === 'renderer' && project.prefixes.some((prefix) => file.startsWith(prefix))) {
      return { project: project.name, environment: project.environment }
    }
  }
  return { project: 'unmatched', environment: 'unknown' }
}

function isRootLikeIdentifier(name) {
  return /^(?:ROOT|REPO_ROOT|PROJECT_ROOT|APP_ROOT|rootDir)$/i.test(name)
}

function isProcessCwdCall(node) {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === 'process' &&
    node.expression.name.text === 'cwd'
  )
}

export function evaluateStaticPath(node, env) {
  if (!node) return null
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) {
    return evaluateStaticPath(node.expression, env)
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text
  }
  if (ts.isTemplateExpression(node)) {
    let result = node.head.text
    for (const span of node.templateSpans) {
      const value = evaluateStaticPath(span.expression, env)
      if (value === null) return null
      result += value + span.literal.text
    }
    return result
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = evaluateStaticPath(node.left, env)
    const right = evaluateStaticPath(node.right, env)
    if (left === null || right === null) return null
    return left + right
  }
  if (ts.isIdentifier(node)) {
    return env.has(node.text) ? env.get(node.text) : null
  }
  if (
    ts.isPropertyAccessExpression(node) &&
    node.expression.getText() === 'process' &&
    node.name.text === 'cwd'
  ) {
    return null
  }
  if (ts.isCallExpression(node)) {
    if (isProcessCwdCall(node)) return ''
    if (ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text
      if (method === 'join' || method === 'resolve') {
        const parts = []
        for (const argument of node.arguments) {
          let value = evaluateStaticPath(argument, env)
          if (value === null) {
            if (ts.isIdentifier(argument) && isRootLikeIdentifier(argument.text)) {
              value = ''
            } else if (isProcessCwdCall(argument)) {
              value = ''
            } else {
              return null
            }
          }
          if (value.length > 0) parts.push(value)
        }
        return path.posix.join(...parts)
      }
      if (
        [
          'readFileSync',
          'readFile',
          'existsSync',
          'statSync',
          'lstatSync',
          'realpathSync'
        ].includes(method)
      ) {
        return node.arguments.length > 0 ? evaluateStaticPath(node.arguments[0], env) : null
      }
      if (method === 'parse' && node.arguments.length > 0) {
        return evaluateStaticPath(node.arguments[0], env)
      }
    }
    if (ts.isIdentifier(node.expression)) {
      const calleeName = node.expression.text
      if (calleeName === 'join' || calleeName === 'resolve') {
        const parts = []
        for (const argument of node.arguments) {
          let value = evaluateStaticPath(argument, env)
          if (value === null) {
            if (ts.isIdentifier(argument) && isRootLikeIdentifier(argument.text)) {
              value = ''
            } else if (isProcessCwdCall(argument)) {
              value = ''
            } else {
              return null
            }
          }
          if (value.length > 0) parts.push(value)
        }
        return path.posix.join(...parts)
      }
      if (
        [
          'readFileSync',
          'readFile',
          'existsSync',
          'statSync',
          'lstatSync',
          'realpathSync'
        ].includes(calleeName)
      ) {
        return node.arguments.length > 0 ? evaluateStaticPath(node.arguments[0], env) : null
      }
    }
  }
  return null
}

export function buildStaticStringEnv(sourceFile) {
  const env = new Map()
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue
      const value = evaluateStaticPath(declaration.initializer, env)
      if (value !== null) env.set(declaration.name.text, value)
    }
  }
  return env
}

function isPathReferenceCall(node) {
  if (!ts.isCallExpression(node)) return false
  if (ts.isIdentifier(node.expression)) {
    return [
      'readFileSync',
      'readFile',
      'existsSync',
      'statSync',
      'lstatSync',
      'realpathSync'
    ].includes(node.expression.text)
  }
  if (ts.isPropertyAccessExpression(node.expression)) {
    const name = node.expression.name.text
    if (
      ['readFileSync', 'readFile', 'existsSync', 'statSync', 'lstatSync', 'realpathSync'].includes(
        name
      )
    ) {
      return true
    }
    return (
      name === 'parse' &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'JSON'
    )
  }
  return false
}

function collectLiteralRefs(sourceFile, skipNodes) {
  const refs = []
  const env = buildStaticStringEnv(sourceFile)
  const add = (text, node, relationKind = 'string-literal') => {
    if (!text || text.length >= 400 || text.includes('\n')) return
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
    refs.push({ text, line, relationKind })
  }
  const visit = (node) => {
    if (isPathReferenceCall(node) && node.arguments.length > 0) {
      const evaluated = evaluateStaticPath(node, env)
      if (evaluated) add(evaluated, node, 'static-path-expression')
    }
    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      !skipNodes.has(node) &&
      node.text.includes('/')
    ) {
      add(node.text, node)
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return refs
}

function resolveExplicitReference(file, value, fileSet) {
  const clean = value.split('?')[0]
  if (!clean) return null
  if (clean.startsWith('./') || clean.startsWith('../')) {
    const normalized = path.posix.normalize(path.posix.join(path.posix.dirname(file), clean))
    if (!normalized.startsWith('../') && fileSet.has(normalized)) return normalized
    return null
  }
  if (fileSet.has(clean)) return clean
  return null
}

function isMockCall(node) {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false
  const target = node.expression.expression
  const name = node.expression.name.text
  if (!ts.isIdentifier(target)) return false
  return (
    (target.text === 'vi' || target.text === 'jest') &&
    ['mock', 'doMock', 'importMock', 'mockModule'].includes(name)
  )
}

function isDynamicImportCall(node) {
  if (!ts.isCallExpression(node) || node.expression.kind !== ts.SyntaxKind.ImportKeyword)
    return false
  return true
}

/**
 * Extract test evidence from one test file.
 */
export function extractTestEvidence({ file, text, fileSet, aliasConfig }) {
  const sourceFile = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(file)
  )
  const evidence = []
  const skipNodes = new WeakSet()
  const lineOf = (node) =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
  let title = ''

  const addEvidence = (target, kind, line, relationKind) => {
    if (!target || isTestFile(target)) return
    const existing = evidence.find(
      (entry) =>
        entry.target === target &&
        entry.kind === kind &&
        entry.relationKind === (relationKind || '')
    )
    if (existing) {
      if (line < existing.line) existing.line = line
      return
    }
    evidence.push({
      target,
      kind,
      line,
      ...(relationKind ? { relationKind } : {})
    })
  }

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      skipNodes.add(statement.moduleSpecifier)
      const relationKind = statement.importClause
        ? statement.importClause.isTypeOnly
          ? 'type-only'
          : 'import'
        : 'side-effect'
      const resolution = resolveSpecifier({
        fileSet,
        aliasConfig,
        fromFile: file,
        rawSpecifier: statement.moduleSpecifier.text
      })
      if (resolution.kind === 'file' || resolution.kind === 'asset') {
        addEvidence(resolution.target, 'direct-import', lineOf(statement), relationKind)
      }
      continue
    }
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      skipNodes.add(statement.moduleSpecifier)
      const resolution = resolveSpecifier({
        fileSet,
        aliasConfig,
        fromFile: file,
        rawSpecifier: statement.moduleSpecifier.text
      })
      if (resolution.kind === 'file' || resolution.kind === 'asset') {
        addEvidence(resolution.target, 'direct-import', lineOf(statement), 're-export')
      }
    }
  }

  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ['describe', 'suite'].includes(node.expression.text) &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0]) &&
      !title
    ) {
      title = node.arguments[0].text
    }
    if (isMockCall(node) && node.arguments.length > 0) {
      const argument = node.arguments[0]
      if (ts.isStringLiteral(argument)) {
        skipNodes.add(argument)
        const resolution = resolveSpecifier({
          fileSet,
          aliasConfig,
          fromFile: file,
          rawSpecifier: argument.text
        })
        if (resolution.kind === 'file' || resolution.kind === 'asset') {
          addEvidence(resolution.target, 'mock-reference', lineOf(node), 'vi.mock')
        }
      }
    } else if (isDynamicImportCall(node) && node.arguments.length > 0) {
      const argument = node.arguments[0]
      if (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument)) {
        skipNodes.add(argument)
        const resolution = resolveSpecifier({
          fileSet,
          aliasConfig,
          fromFile: file,
          rawSpecifier: argument.text
        })
        if (resolution.kind === 'file' || resolution.kind === 'asset') {
          addEvidence(resolution.target, 'dynamic-import', lineOf(node), 'import()')
        }
      }
    } else if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'require' &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      skipNodes.add(node.arguments[0])
      const resolution = resolveSpecifier({
        fileSet,
        aliasConfig,
        fromFile: file,
        rawSpecifier: node.arguments[0].text
      })
      if (resolution.kind === 'file' || resolution.kind === 'asset') {
        addEvidence(resolution.target, 'dynamic-import', lineOf(node), 'require')
      }
    } else if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'vi' &&
      node.expression.name.text === 'importActual' &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      skipNodes.add(node.arguments[0])
      const resolution = resolveSpecifier({
        fileSet,
        aliasConfig,
        fromFile: file,
        rawSpecifier: node.arguments[0].text
      })
      if (resolution.kind === 'file' || resolution.kind === 'asset') {
        addEvidence(resolution.target, 'dynamic-import', lineOf(node), 'vi.importActual')
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)

  for (const ref of collectLiteralRefs(sourceFile, skipNodes)) {
    const target = resolveExplicitReference(file, ref.text, fileSet)
    if (target) addEvidence(target, 'explicit-file-reference', ref.line, ref.relationKind)
  }

  evidence.sort(
    (left, right) =>
      compareStrings(left.target, right.target) ||
      compareStrings(left.kind, right.kind) ||
      left.line - right.line
  )
  return { title, evidence }
}

export function classifyTestKind(file, text, evidence) {
  if (file.startsWith('src/__tests__/architecture/')) return 'architecture'
  if (
    /security/i.test(file) ||
    /ipcSecurity|permissionPolicy|permissionConsent|remoteContentSecurity|externalLinkPolicy/.test(
      file
    )
  ) {
    return 'security'
  }
  if (
    file.startsWith('electron/__tests__/preload/') ||
    /ipcContract|typedIpcMain|ipcHandlers/.test(file)
  ) {
    return 'ipc'
  }
  if (
    file.includes('extension') ||
    file.includes('native-messaging') ||
    text.includes('studynative-session-extension') ||
    evidence.some((entry) => entry.target.startsWith('extensions/'))
  ) {
    return 'extension'
  }
  if (file.endsWith('.tsx') || text.includes('@testing-library/react')) return 'component'
  if (text.includes('vi.mock(') || evidence.length > 8) return 'integration'
  return 'unit'
}

export function buildTestRecords({ files, texts, fileSet, aliasConfig, vitestConfig }) {
  const tests = []
  const baseNameIndex = new Map()
  for (const file of files) {
    if (isTestFile(file) || !/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(file)) continue
    const base = path.posix
      .basename(file)
      .replace(/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, '')
      .replace(/\.(test|spec)$/, '')
    if (!baseNameIndex.has(base)) baseNameIndex.set(base, [])
    baseNameIndex.get(base).push(file)
  }

  for (const file of files) {
    if (!isTestSuiteFile(file)) continue
    const text = texts.get(file) || ''
    const { title, evidence } = extractTestEvidence({ file, text, fileSet, aliasConfig })
    const environmentInfo = resolveTestEnvironment(file, vitestConfig)
    const evidenceTargets = new Set(evidence.map((entry) => entry.target))
    const base = path.posix
      .basename(file)
      .replace(/\.(test|spec)\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, '')
      .replace(/\.(extended|lifecycle|contract|gate|runtime|dom|integration|unit)$/, '')
    const candidateTargets = uniqueSorted(
      (baseNameIndex.get(base) || []).filter((target) => !evidenceTargets.has(target))
    )
    const kind = classifyTestKind(file, text, evidence)
    tests.push({
      id: file,
      path: file,
      kind,
      project: environmentInfo.project,
      environment: environmentInfo.environment,
      title: title ? sanitizeText(title, 140) : '',
      evidence,
      candidateTargets
    })
  }
  tests.sort((left, right) => compareStrings(left.path, right.path))
  return tests
}

export function testTargetsByFile(tests) {
  const map = new Map()
  for (const test of tests) {
    for (const entry of test.evidence) {
      if (!map.has(entry.target)) map.set(entry.target, [])
      map.get(entry.target).push({ test: test.path, kind: entry.kind })
    }
  }
  return map
}

export { isTestFile, isTestSuiteFile }
