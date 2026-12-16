import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { generateProject } from '../generate.mjs'
import {
  analyzeDependencies,
  extractModuleRelations,
  loadAliasConfiguration,
  resolveSpecifier
} from '../lib/dependency-resolution.mjs'
import { listProjectFiles } from '../lib/file-discovery.mjs'
import { validateSchema, validateProject } from '../validate.mjs'
import { buildManifestSchema } from '../lib/manifest.mjs'
import { PathSafetyError, normalizeRepoRelative, resolveSafeRepoPath } from '../lib/path-safety.mjs'
import { queryManifest } from '../query.mjs'
import { extractSymbols } from '../lib/symbol-extraction.mjs'
import { loadVitestConfiguration, resolveTestEnvironment } from '../lib/test-mapping.mjs'
import { sanitizeText } from '../lib/util.mjs'

const EMPTY_DEFINITIONS = {
  modules: [],
  features: [],
  entryPoints: [],
  workflows: []
}

function git(root, args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })
}

function createRepo(t, files, options = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'studynative-agent-context-'))
  t.after(() => {
    try {
      rmSync(root, { recursive: true, force: true })
    } catch {
      // Windows may keep a junction handle briefly; tests still fail on assertions.
    }
  })
  git(root, ['init'])
  git(root, ['config', 'user.email', 'agent-context-test@example.invalid'])
  git(root, ['config', 'user.name', 'Agent Context Test'])
  const allFiles = { ...files }
  if (options.withAliases !== false) {
    allFiles['tsconfig.json'] = JSON.stringify(
      {
        compilerOptions: {
          paths: {
            '@alias/*': ['./src/*'],
            '@shared/*': ['./shared/*']
          }
        }
      },
      null,
      2
    )
    allFiles['config/vite.aliases.mts'] = `import path from 'node:path'
const rootDir = path.resolve('.')
export const viteAliases = {
  '@vite': path.resolve(rootDir, 'src/vite'),
  '@shared': path.resolve(rootDir, 'shared')
}
`
  }
  for (const [relative, content] of Object.entries(allFiles)) {
    const target = path.join(root, relative)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, content, 'utf8')
  }
  if (options.stage !== false) {
    git(root, ['add', '-A'])
    for (const file of options.forceAdd || []) {
      git(root, ['add', '-f', '--', file])
    }
  }
  if (options.commit) {
    git(root, ['commit', '-m', 'fixture'])
  }
  return { root, contextDir: path.join(root, 'agent-context') }
}

async function generateFixture(repo, mode = 'tracked') {
  return generateProject({
    root: repo.root,
    contextDir: repo.contextDir,
    mode,
    definitions: EMPTY_DEFINITIONS
  })
}

test('path safety rejects traversal, absolute paths and repository escapes', () => {
  assert.throws(() => normalizeRepoRelative('../outside.ts'), PathSafetyError)
  assert.throws(() => normalizeRepoRelative('/etc/passwd'), PathSafetyError)
  assert.throws(() => normalizeRepoRelative('C:\\Users\\secret.ts'), PathSafetyError)
  assert.throws(() => normalizeRepoRelative('src/../outside.ts'), PathSafetyError)
  assert.throws(() => normalizeRepoRelative('src/a.ts\0'), PathSafetyError)
  assert.equal(normalizeRepoRelative('src/a.ts'), 'src/a.ts')
})

test('symlink targets and symlinked parent directories are rejected', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'studynative-agent-context-symlink-'))
  const outside = mkdtempSync(path.join(os.tmpdir(), 'studynative-agent-context-outside-'))
  t.after(() => {
    rmSync(root, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  })
  writeFileSync(path.join(outside, 'secret.ts'), 'export const value = 1\n')
  mkdirSync(path.join(root, 'src'), { recursive: true })
  try {
    symlinkSync(path.join(outside, 'secret.ts'), path.join(root, 'src', 'linked.ts'), 'file')
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EPERM') {
      t.skip('Creating file symlinks requires privileges on this platform')
      return
    }
    throw error
  }
  assert.throws(
    () => resolveSafeRepoPath(root, 'src/linked.ts', { expect: 'file' }),
    PathSafetyError
  )
  assert.throws(
    () => resolveSafeRepoPath(root, 'src/../outside.ts', { allowMissing: true }),
    PathSafetyError
  )
})

test('Windows junction or directory symlink in a parent path is rejected when supported', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'studynative-agent-context-junction-'))
  const outside = mkdtempSync(path.join(os.tmpdir(), 'studynative-agent-context-junction-out-'))
  t.after(() => {
    rmSync(root, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  })
  writeFileSync(path.join(outside, 'file.ts'), 'export const x = 1\n')
  try {
    symlinkSync(
      outside,
      path.join(root, 'linked-dir'),
      process.platform === 'win32' ? 'junction' : 'dir'
    )
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      ['EPERM', 'EACCES'].includes(error.code)
    ) {
      t.skip('Directory links are not permitted on this platform')
      return
    }
    throw error
  }
  assert.equal(lstatSync(path.join(root, 'linked-dir')).isSymbolicLink(), true)
  assert.throws(
    () => resolveSafeRepoPath(root, 'linked-dir/file.ts', { expect: 'file' }),
    PathSafetyError
  )
})

test('a tracked file replaced by a symlink or junction parent fails discovery', (t) => {
  const repo = createRepo(t, { 'src/tracked.ts': 'export const a = 1\n' }, { withAliases: false })
  const outside = mkdtempSync(path.join(os.tmpdir(), 'studynative-agent-context-replace-'))
  t.after(() => rmSync(outside, { recursive: true, force: true }))
  writeFileSync(path.join(outside, 'tracked.ts'), 'export const a = 2\n')
  const sourceDir = path.join(repo.root, 'src')
  rmSync(sourceDir, { recursive: true, force: true })
  try {
    symlinkSync(outside, sourceDir, process.platform === 'win32' ? 'junction' : 'dir')
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      ['EPERM', 'EACCES'].includes(error.code)
    ) {
      t.skip('Creating directory links is not permitted on this platform')
      return
    }
    throw error
  }
  assert.throws(() => listProjectFiles(repo.root, 'tracked'), PathSafetyError)
})

test('git failure throws instead of producing an empty index', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'studynative-agent-context-nogit-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(path.join(root, 'a.ts'), 'export const a = 1\n')
  assert.throws(() => listProjectFiles(root, 'tracked'), /git ls-files/)
  await assert.rejects(
    generateProject({
      root,
      contextDir: path.join(root, 'agent-context'),
      mode: 'tracked',
      definitions: EMPTY_DEFINITIONS
    })
  )
  assert.equal(existsSync(path.join(root, 'agent-context', 'manifest.json')), false)
})

test('tracked and working-tree discovery handle new, deleted, moved and ignored files', async (t) => {
  const repo = createRepo(
    t,
    {
      '.gitignore': 'ignored.ts\n',
      'src/a.ts': 'export const a = 1\n',
      'src/b.ts': 'export const b = 2\n'
    },
    { withAliases: false, commit: true }
  )
  writeFileSync(path.join(repo.root, 'src', 'new.ts'), 'export const n = 3\n')
  writeFileSync(path.join(repo.root, 'ignored.ts'), 'export const ignored = true\n')
  writeFileSync(path.join(repo.root, 'src', 'a.ts'), 'export const a = 10\n')
  rmSync(path.join(repo.root, 'src', 'a.ts'))
  rmSync(path.join(repo.root, 'src', 'b.ts'))
  writeFileSync(path.join(repo.root, 'src', 'moved.ts'), 'export const moved = 4\n')

  const trackedFiles = listProjectFiles(repo.root, 'tracked')
  assert.deepEqual(trackedFiles, ['.gitignore'])
  const workingFiles = listProjectFiles(repo.root, 'working-tree')
  assert.deepEqual(workingFiles, ['.gitignore', 'src/moved.ts', 'src/new.ts'])

  const trackedResult = await generateFixture(repo, 'tracked')
  const trackedPaths = trackedResult.manifest.files.map((file) => file.path)
  assert.deepEqual(trackedPaths, ['.gitignore'])
  const workingResult = await generateFixture(repo, 'working-tree')
  const workingPaths = workingResult.manifest.files.map((file) => file.path)
  assert.equal(workingPaths.includes('src/moved.ts'), true)
  assert.equal(workingPaths.includes('ignored.ts'), false)
  assert.equal(workingPaths.includes('src/new.ts'), true)
  assert.equal(workingPaths.includes('src/a.ts'), false)
  assert.equal(workingPaths.includes('src/b.ts'), false)
})

test('sensitive files are metadata-only and secrets are not copied into outputs', async (t) => {
  const secret = 'secret-token-value-should-never-appear-12345'
  const repo = createRepo(
    t,
    {
      '.env': `API_KEY=${secret}\n`,
      'src/a.ts': `/**\n * Module doc with api_key=${secret}\n */\nexport const a = 1\n`
    },
    { withAliases: false, forceAdd: ['.env'] }
  )
  const result = await generateFixture(repo)
  const text = readFileSync(path.join(repo.contextDir, 'manifest.json'), 'utf8')
  assert.equal(text.includes(secret), false)
  assert.equal(text.includes('unverified'), true)
  const envRecord = result.manifest.files.find((file) => file.path === '.env')
  assert.ok(envRecord)
  assert.equal(envRecord.sensitive, true)
  assert.equal(envRecord.contentIndexed, false)
  assert.equal(envRecord.lines, 0)
  assert.equal(sanitizeText(`token=${secret}`).includes(secret), false)
})

test('symbol extraction handles anonymous defaults, re-exports, classes and CommonJS', () => {
  const tsx = `
export default () => <div>hello</div>
export * from './other'
export * as ns from './other'
export { type Foo, bar as baz } from './types'
export { localValue as renamed }
const localValue = 1
export class Service {
  run() { return 1 }
  #hidden() { return 2 }
}
`
  const { symbols, unsupported } = extractSymbols('src/component.tsx', tsx)
  assert.equal(unsupported.length, 0)
  const anonymous = symbols.find((symbol) => symbol.name === 'default')
  assert.ok(anonymous)
  assert.equal(anonymous.kind, 'Component')
  assert.ok(anonymous.tags.includes('anonymous'))
  assert.ok(anonymous.tags.includes('default-export'))
  assert.ok(symbols.some((symbol) => symbol.kind === 'StarReExport'))
  assert.ok(symbols.some((symbol) => symbol.kind === 'NamespaceReExport' && symbol.name === 'ns'))
  assert.ok(
    symbols.some(
      (symbol) =>
        symbol.kind === 'TypeReExport' && symbol.name === 'Foo' && symbol.importedName === 'Foo'
    )
  )
  assert.ok(symbols.some((symbol) => symbol.name === 'baz' && symbol.importedName === 'bar'))
  assert.ok(
    symbols.some((symbol) => symbol.name === 'renamed' && symbol.localName === 'localValue')
  )
  assert.ok(
    symbols.some(
      (symbol) => symbol.kind === 'Method' && symbol.name === 'run' && symbol.parent === 'Service'
    )
  )
  assert.equal(
    symbols.some((symbol) => symbol.name === 'hidden'),
    false
  )

  const cjs = `exports.alpha = function alpha() {}\nmodule.exports.beta = 1\nconst x = 1\nexports.dynamic = x\n`
  const cjsResult = extractSymbols('lib/legacy.cjs', cjs)
  assert.ok(cjsResult.symbols.some((symbol) => symbol.name === 'alpha'))
  assert.ok(cjsResult.symbols.some((symbol) => symbol.name === 'beta'))
  assert.ok(
    cjsResult.symbols.every((symbol) => symbol.tags.includes('commonjs') || symbol.name === 'x')
  )
  const dynamic = extractSymbols('lib/dynamic.cjs', 'const key = "x"\nmodule.exports[key] = 1\n')
  assert.ok(dynamic.unsupported.some((entry) => entry.reason.includes('CommonJS')))
})

test('mixed type/value imports and reexports keep relation kinds and bindings', () => {
  const { relations } = extractModuleRelations(
    'src/a.ts',
    `import Default, { type T, value } from './b'
import type { OnlyType } from './c'
export { type T2, other as renamed } from './d'
const asset = import('./asset.css')
`
  )
  const mixed = relations.find((relation) => relation.specifier === './b')
  assert.equal(mixed.kind, 'mixed')
  assert.equal(mixed.names.find((entry) => entry.local === 'Default').typeOnly, false)
  assert.equal(mixed.names.find((entry) => entry.local === 'T').typeOnly, true)
  assert.equal(relations.find((relation) => relation.specifier === './c').kind, 'type-only')
  assert.equal(relations.find((relation) => relation.specifier === './d').kind, 'mixed-reexport')
  assert.equal(relations.find((relation) => relation.specifier === './asset.css').kind, 'dynamic')
})

test('alias configuration comes from tsconfig and vite and resolves files, assets and externals', (t) => {
  const repo = createRepo(
    t,
    {
      'src/mod.ts': 'export const mod = 1\n',
      'src/vite/feature.ts': 'export const feature = 1\n',
      'src/style.css': 'body { color: red; }\n',
      'src/index.ts': 'export const index = 1\n'
    },
    { withAliases: true }
  )
  const aliasConfig = loadAliasConfiguration(repo.root)
  assert.ok(aliasConfig.sources.includes('tsconfig.json'))
  assert.ok(aliasConfig.sources.includes('config/vite.aliases.mts'))
  const fileSet = new Set(['src/mod.ts', 'src/vite/feature.ts', 'src/style.css', 'src/index.ts'])
  assert.equal(
    resolveSpecifier({ fileSet, aliasConfig, fromFile: 'src/app.ts', rawSpecifier: '@alias/mod' })
      .target,
    'src/mod.ts'
  )
  assert.equal(
    resolveSpecifier({
      fileSet,
      aliasConfig,
      fromFile: 'src/app.ts',
      rawSpecifier: '@vite/feature'
    }).target,
    'src/vite/feature.ts'
  )
  assert.equal(
    resolveSpecifier({ fileSet, aliasConfig, fromFile: 'src/app.ts', rawSpecifier: './mod.js' })
      .target,
    'src/mod.ts'
  )
  assert.equal(
    resolveSpecifier({ fileSet, aliasConfig, fromFile: 'src/app.ts', rawSpecifier: './style.css' })
      .kind,
    'asset'
  )
  assert.equal(
    resolveSpecifier({ fileSet, aliasConfig, fromFile: 'src/app.ts', rawSpecifier: 'react' }).kind,
    'external'
  )
  assert.equal(
    resolveSpecifier({ fileSet, aliasConfig, fromFile: 'src/app.ts', rawSpecifier: './missing' })
      .kind,
    'unresolved'
  )
})

test('dependency analysis merges multiple relations per file pair and records unresolved imports', () => {
  const files = ['src/a.ts', 'src/b.ts']
  const texts = new Map([
    [
      'src/a.ts',
      `import { one } from './b'
import type { Two } from './b'
import { missing } from './missing'
import React from 'react'
const dynamicPath = './b'
const later = import(dynamicPath)
`
    ],
    ['src/b.ts', 'export const one = 1\nexport type Two = number\n']
  ])
  const aliasConfig = { entries: [], sources: [], hasTsconfig: false, hasVite: false }
  const result = analyzeDependencies({
    root: '.',
    files,
    texts,
    aliasConfig,
    isProductionFile: () => true
  })
  const edge = result.dependencies.find(
    (entry) => entry.from === 'src/a.ts' && entry.to === 'src/b.ts'
  )
  assert.ok(edge)
  assert.equal(edge.relations.length, 2)
  assert.deepEqual(edge.kinds, ['import', 'type-only'])
  assert.ok(edge.relations.some((relation) => relation.names?.some((name) => name.local === 'one')))
  assert.ok(edge.relations.some((relation) => relation.names?.some((name) => name.local === 'Two')))
  assert.ok(result.unresolvedImports.some((entry) => entry.specifier === './missing'))
  assert.ok(result.externalImports.some((entry) => entry.package === 'react'))
  assert.equal(
    result.unresolvedImports.some((entry) => entry.specifier === '<dynamic>'),
    false
  )
  assert.ok(result.dynamicRuntimeImports.some((entry) => entry.from === 'src/a.ts'))
})

test('test evidence separates direct imports, mocks, explicit references and filename candidates', async (t) => {
  const vitestConfig = `export default {
  test: {
    projects: [
      { test: { name: 'renderer', environment: 'jsdom', include: ['src/__tests__/**/*.test.ts'] } },
      { test: { name: 'main', environment: 'node', include: ['electron/__tests__/core/**/*.test.ts'] } }
    ]
  }
}
`
  const repo = createRepo(
    t,
    {
      'vitest.config.mts': vitestConfig,
      'src/target.ts': 'export const target = 1\n',
      'src/mocked.ts': 'export const mocked = 1\n',
      'src/explicit.ts': 'export const explicit = 1\n',
      'src/candidate.ts': 'export const candidate = 1\n',
      'src/__tests__/target.test.ts': `import { target } from '../target'
describe('target suite', () => {
  vi.mock('../mocked')
  const pathRef = 'src/explicit.ts'
  it('works', () => { expect(target).toBe(1); expect(pathRef).toBeTruthy() })
})
`,
      'src/__tests__/candidate.test.ts': `describe('candidate suite', () => { it('runs', () => {}) })\n`,
      'extensions/demo/content/engine.js': 'export const engine = 1\n',
      'src/__tests__/pathref.test.ts': `import { readFileSync } from 'node:fs'
import path from 'node:path'
const EXTENSION_DIR = path.join(process.cwd(), 'extensions/demo/content')
const ENGINE_SOURCE = readFileSync(path.join(EXTENSION_DIR, 'engine.js'), 'utf-8')
describe('path ref suite', () => { it('reads', () => { expect(ENGINE_SOURCE.length).toBeGreaterThan(0) }) })
`,
      'electron/__tests__/core/main.test.ts': `describe('main suite', () => { it('runs', () => {}) })\n`
    },
    { withAliases: false }
  )
  const config = loadVitestConfiguration(repo.root)
  assert.equal(
    resolveTestEnvironment('electron/__tests__/core/main.test.ts', config).project,
    'main'
  )
  assert.equal(resolveTestEnvironment('src/__tests__/target.test.ts', config).project, 'renderer')
  assert.equal(resolveTestEnvironment('src/__tests__/target.test.ts', config).environment, 'jsdom')

  const result = await generateFixture(repo)
  const testRecord = result.manifest.tests.find(
    (entry) => entry.path === 'src/__tests__/target.test.ts'
  )
  assert.ok(testRecord)
  assert.equal(testRecord.project, 'renderer')
  assert.equal(testRecord.environment, 'jsdom')
  assert.ok(
    testRecord.evidence.some(
      (entry) => entry.target === 'src/target.ts' && entry.kind === 'direct-import'
    )
  )
  assert.ok(
    testRecord.evidence.some(
      (entry) => entry.target === 'src/mocked.ts' && entry.kind === 'mock-reference'
    )
  )
  assert.ok(
    testRecord.evidence.some(
      (entry) => entry.target === 'src/explicit.ts' && entry.kind === 'explicit-file-reference'
    )
  )
  assert.equal(
    testRecord.evidence.some(
      (entry) => entry.target === 'src/explicit.ts' && entry.kind === 'direct-import'
    ),
    false
  )
  const explicitFile = result.manifest.files.find((file) => file.path === 'src/explicit.ts')
  assert.deepEqual(explicitFile.relatedTests, [])
  const targetFile = result.manifest.files.find((file) => file.path === 'src/target.ts')
  assert.deepEqual(targetFile.relatedTests, ['src/__tests__/target.test.ts'])
  const candidateRecord = result.manifest.tests.find(
    (entry) => entry.path === 'src/__tests__/candidate.test.ts'
  )
  assert.deepEqual(candidateRecord.candidateTargets, ['src/candidate.ts'])
  const pathRefRecord = result.manifest.tests.find(
    (entry) => entry.path === 'src/__tests__/pathref.test.ts'
  )
  assert.ok(
    pathRefRecord.evidence.some(
      (entry) =>
        entry.target === 'extensions/demo/content/engine.js' &&
        entry.kind === 'explicit-file-reference'
    )
  )
  const targetDescription = result.manifest.files.find((file) => file.path === 'src/target.ts')
  assert.equal(targetDescription.descriptionEvidence, 'structural')
  assert.match(targetDescription.responsibility, /Structural summary/)
})

test('generation is deterministic and validator is read-only', async (t) => {
  const repo = createRepo(t, {
    'src/a.ts': 'export const a = 1\n',
    'src/b.ts': "import { a } from './a'\nexport const b = a + 1\n"
  })
  const first = await generateFixture(repo)
  const manifestFirst = readFileSync(path.join(repo.contextDir, 'manifest.json'), 'utf8')
  const second = await generateFixture(repo)
  assert.deepEqual(second.changed, [])
  assert.equal(readFileSync(path.join(repo.contextDir, 'manifest.json'), 'utf8'), manifestFirst)
  assert.ok(first.manifest.stats.files >= 2)

  const beforeValidation = new Map()
  for (const name of ['manifest.json', 'README.md', 'manifest.schema.json']) {
    beforeValidation.set(name, readFileSync(path.join(repo.contextDir, name), 'utf8'))
  }
  const validation = await validateProject({
    root: repo.root,
    contextDir: repo.contextDir,
    mode: 'tracked',
    definitions: EMPTY_DEFINITIONS
  })
  assert.deepEqual(validation.errors, [])
  for (const [name, content] of beforeValidation) {
    assert.equal(readFileSync(path.join(repo.contextDir, name), 'utf8'), content)
  }
})

test('validator reports stale indexes, invalid manifests and duplicate IDs', async (t) => {
  const repo = createRepo(t, { 'src/a.ts': 'export const a = 1\n' })
  await generateFixture(repo)
  const manifestPath = path.join(repo.contextDir, 'manifest.json')
  const original = readFileSync(manifestPath, 'utf8')

  writeFileSync(path.join(repo.contextDir, 'README.md'), 'stale\n', 'utf8')
  const stale = await validateProject({
    root: repo.root,
    contextDir: repo.contextDir,
    mode: 'tracked',
    definitions: EMPTY_DEFINITIONS
  })
  assert.ok(stale.errors.some((error) => error.includes('stale index: agent-context/README.md')))

  const manifest = JSON.parse(original)
  manifest.symbols.push({ ...manifest.symbols[0] })
  manifest.files = manifest.files.map((file, index) =>
    index === 0 ? { ...file, path: 123 } : file
  )
  writeFileSync(manifestPath, `${JSON.stringify(manifest)}\n`, 'utf8')
  const invalid = await validateProject({
    root: repo.root,
    contextDir: repo.contextDir,
    mode: 'tracked',
    definitions: EMPTY_DEFINITIONS
  })
  assert.ok(invalid.errors.some((error) => error.includes('duplicate symbol id')))
  assert.ok(invalid.errors.some((error) => error.includes('expected type string')))
  assert.ok(
    invalid.errors.some((error) => error.includes('stale index: agent-context/manifest.json'))
  )

  // Schema validator flags additional properties and missing required keys.
  const schemaErrors = []
  validateSchema({ schemaVersion: 2, extra: true }, buildManifestSchema(), 'manifest', schemaErrors)
  assert.ok(schemaErrors.length > 0)
  assert.equal(existsSync(path.join(repo.contextDir, 'files')), true)
})

test('query CLI returns structured JSON, separates evidence and survives cycles', async (t) => {
  const repo = createRepo(t, {
    'src/a.ts': "import { b } from './b'\nexport const a = b + 1\n",
    'src/b.ts': "import { a } from './a'\nexport const b = 1 + (a || 0)\n"
  })
  const result = await generateFixture(repo)
  const manifest = result.manifest
  const stats = queryManifest(manifest, ['stats', '--json'])
  assert.equal(stats.exitCode, 0)
  assert.equal(JSON.parse(stats.output).schemaVersion, 2)

  const imports = queryManifest(manifest, ['imports', 'src/a.ts', '--json', '--transitive'])
  assert.equal(imports.exitCode, 0)
  const parsed = JSON.parse(imports.output)
  assert.equal(parsed.direct[0].to, 'src/b.ts')
  assert.ok(parsed.indirectCount >= 0)

  const dependents = queryManifest(manifest, ['dependents', 'src/a.ts', '--transitive', '--json'])
  assert.equal(dependents.exitCode, 0)
  assert.ok(JSON.parse(dependents.output).direct.some((entry) => entry.from === 'src/b.ts'))

  const tests = queryManifest(manifest, ['tests', 'src/a.ts', '--json'])
  assert.equal(tests.exitCode, 0)
  assert.ok('direct-import' in JSON.parse(tests.output).groups)

  const invalid = queryManifest(manifest, ['file', 'src/does-not-exist.ts'])
  assert.equal(invalid.exitCode, 1)
  assert.match(invalid.error, /File not found/)
  const unknown = queryManifest(manifest, ['nonsense'])
  assert.equal(unknown.exitCode, 1)
  assert.match(unknown.error, /Unknown command/)
  const traversal = queryManifest(manifest, ['file', '../outside.ts'])
  assert.equal(traversal.exitCode, 1)
})

test('real query CLI works against the repository manifest and never writes', () => {
  const manifestPath = path.resolve(import.meta.dirname, '..', '..', 'manifest.json')
  const before = readFileSync(manifestPath, 'utf8')
  const run = spawnSync(
    process.execPath,
    [path.resolve(import.meta.dirname, '..', 'query.mjs'), 'stats', '--json'],
    {
      cwd: path.resolve(import.meta.dirname, '..', '..', '..'),
      encoding: 'utf8'
    }
  )
  assert.equal(run.status, 0)
  const parsed = JSON.parse(run.stdout)
  assert.equal(parsed.schemaVersion, 2)
  assert.equal(readFileSync(manifestPath, 'utf8'), before)
})

test('curated definition references to missing files fail generation without writing', async (t) => {
  const repo = createRepo(t, { 'src/a.ts': 'export const a = 1\n' })
  await assert.rejects(
    generateProject({
      root: repo.root,
      contextDir: repo.contextDir,
      mode: 'tracked',
      definitions: {
        ...EMPTY_DEFINITIONS,
        modules: [
          {
            id: 'fixture-module',
            name: 'Fixture',
            layer: 'renderer-feature',
            feature: '',
            description: 'fixture',
            prefixes: ['src/'],
            entryPoints: ['src/missing.ts'],
            publicApi: []
          }
        ]
      }
    }),
    /Curated agent-context definitions/
  )
  assert.equal(existsSync(path.join(repo.contextDir, 'manifest.json')), false)
})
