/**
 * StudyNative agent-context validator CLI (read-only).
 *
 * Usage:
 *   node agent-context/scripts/validate.mjs [--mode=working-tree|tracked]
 *
 * Never writes or modifies files. Exits non-zero on stale indexes, schema
 * violations, missing/duplicate records, stale references or path safety
 * problems.
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseModeArgs } from './generate.mjs'
import {
  CONTEXT_DIR,
  DEFAULT_MODE,
  EXCLUDED_PREFIXES,
  GENERATOR_VERSION,
  normalizeMode,
  ROOT,
  SCHEMA_VERSION
} from './lib/config.mjs'
import { buildAgentContext, validateCuratedReferences } from './lib/manifest.mjs'
import { normalizeRepoRelative, resolveSafeRepoPath } from './lib/path-safety.mjs'
import { renderOutputs } from './lib/renderers.mjs'
import { compareStrings } from './lib/util.mjs'

export const REQUIRED_FILES = [
  'README.md',
  'FILE_INDEX.md',
  'SYMBOL_INDEX.md',
  'MODULE_MAP.md',
  'DEPENDENCY_MAP.md',
  'ENTRY_POINTS.md',
  'FEATURE_MAP.md',
  'TEST_MAP.md',
  'CHANGE_GUIDE.md',
  'manifest.json',
  'manifest.schema.json'
]

function deepEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function typeMatches(value, expectedType) {
  if (expectedType === 'null') return value === null
  if (expectedType === 'array') return Array.isArray(value)
  if (expectedType === 'object') {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }
  if (expectedType === 'integer') return Number.isInteger(value)
  if (expectedType === 'number') return typeof value === 'number' && Number.isFinite(value)
  return typeof value === expectedType
}

export function validateSchema(value, schema, location, errors) {
  if (!schema || typeof schema !== 'object') return
  if (schema.const !== undefined && !deepEqual(value, schema.const)) {
    errors.push(`${location}: expected const ${JSON.stringify(schema.const)}`)
    return
  }
  if (schema.enum && !schema.enum.some((entry) => deepEqual(entry, value))) {
    errors.push(`${location}: value is not one of the allowed enum values`)
    return
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type]
    if (!types.some((expectedType) => typeMatches(value, expectedType))) {
      errors.push(`${location}: expected type ${types.join('|')}`)
      return
    }
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${location}: string shorter than minLength ${schema.minLength}`)
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${location}: string does not match pattern ${schema.pattern}`)
    }
  }
  if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum) {
    errors.push(`${location}: number below minimum ${schema.minimum}`)
  }
  if (Array.isArray(value)) {
    if (schema.uniqueItems) {
      const seen = new Set()
      for (const item of value) {
        const key = JSON.stringify(item)
        if (seen.has(key)) errors.push(`${location}: duplicate array item`)
        seen.add(key)
      }
    }
    if (schema.items) {
      for (const [index, item] of value.entries()) {
        validateSchema(item, schema.items, `${location}[${index}]`, errors)
      }
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!(key in value)) errors.push(`${location}: missing required property "${key}"`)
      }
    }
    if (schema.properties) {
      for (const [key, propertySchema] of Object.entries(schema.properties)) {
        if (key in value) {
          validateSchema(value[key], propertySchema, `${location}.${key}`, errors)
        }
      }
      if (schema.additionalProperties === false) {
        for (const key of Object.keys(value)) {
          if (!(key in schema.properties)) {
            errors.push(`${location}: unexpected property "${key}"`)
          }
        }
      }
    } else if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        errors.push(`${location}: unexpected property "${key}"`)
      }
    }
  }
}

function isSorted(items, compare) {
  for (let index = 1; index < items.length; index += 1) {
    if (compare(items[index - 1], items[index]) > 0) return false
  }
  return true
}

function checkDuplicates(items, keyFn, label, errors) {
  const seen = new Set()
  for (const item of items) {
    const key = keyFn(item)
    if (seen.has(key)) errors.push(`duplicate ${label}: ${key}`)
    seen.add(key)
  }
}

function readManifest(contextDir, errors) {
  const target = path.join(contextDir, 'manifest.json')
  if (!existsSync(target)) {
    errors.push('missing required file: agent-context/manifest.json')
    return null
  }
  try {
    return JSON.parse(readFileSync(target, 'utf8'))
  } catch (error) {
    errors.push(`cannot parse manifest.json: ${error.message}`)
    return null
  }
}

function listExtraGeneratedFiles(contextDir, expectedNames) {
  const filesDirectory = path.join(contextDir, 'files')
  if (!existsSync(filesDirectory)) return []
  const stats = lstatSync(filesDirectory, { throwIfNoEntry: false })
  if (!stats || stats.isSymbolicLink() || !stats.isDirectory()) return []
  const extras = []
  for (const entry of readdirSync(filesDirectory)) {
    const relative = `files/${entry}`
    if (!expectedNames.has(relative)) extras.push(relative)
  }
  return extras.sort(compareStrings)
}

export async function validateProject({
  root = ROOT,
  contextDir = CONTEXT_DIR,
  mode = DEFAULT_MODE,
  definitions
} = {}) {
  const errors = []
  const warnings = []
  const normalizedMode = normalizeMode(mode)

  for (const file of REQUIRED_FILES) {
    if (!existsSync(path.join(contextDir, file))) {
      errors.push(`missing required file: agent-context/${file}`)
    }
  }

  let schema = null
  const schemaTarget = path.join(contextDir, 'manifest.schema.json')
  if (existsSync(schemaTarget)) {
    try {
      schema = JSON.parse(readFileSync(schemaTarget, 'utf8'))
    } catch (error) {
      errors.push(`cannot parse manifest.schema.json: ${error.message}`)
    }
  }
  const manifest = readManifest(contextDir, errors)
  if (manifest && schema) validateSchema(manifest, schema, 'manifest', errors)

  let expected
  try {
    const model = await buildAgentContext({
      root,
      mode: normalizedMode,
      definitions
    })
    const expectedOutputs = await renderOutputs({ manifest: model.manifest, model, root })
    expected = { model, expectedOutputs }
  } catch (error) {
    errors.push(`could not rebuild expected model: ${error.message}`)
  }

  if (expected) {
    const { model, expectedOutputs } = expected
    for (const [name, content] of expectedOutputs) {
      const target = path.join(contextDir, name)
      if (!existsSync(target)) {
        errors.push(`stale index: agent-context/${name} is missing (run npm run agent:generate)`)
        continue
      }
      const stats = lstatSync(target)
      if (stats.isSymbolicLink()) {
        errors.push(`unsafe generated file is a symlink/junction: agent-context/${name}`)
        continue
      }
      const current = readFileSync(target, 'utf8')
      if (current !== content) {
        errors.push(
          `stale index: agent-context/${name} differs from generator output (run npm run agent:generate)`
        )
      }
    }
    const extraFiles = listExtraGeneratedFiles(contextDir, new Set(expectedOutputs.keys()))
    for (const extra of extraFiles) {
      warnings.push(`unexpected generated file in agent-context/files: ${extra}`)
    }
    errors.push(...validateCuratedReferences(model))

    if (manifest) {
      if (manifest.schemaVersion !== SCHEMA_VERSION) {
        errors.push(`schemaVersion mismatch: expected ${SCHEMA_VERSION}`)
      }
      if (manifest.generatorVersion !== GENERATOR_VERSION) {
        errors.push(`generatorVersion mismatch: expected ${GENERATOR_VERSION}`)
      }
      if (manifest.sourceHash !== model.manifest.sourceHash) {
        errors.push('sourceHash mismatch: source tree changed since indexes were generated')
      }
      if (manifest.generatedAt !== null) {
        errors.push('generatedAt must stay null for deterministic output')
      }

      const files = Array.isArray(manifest.files) ? manifest.files : []
      const symbols = Array.isArray(manifest.symbols) ? manifest.symbols : []
      const modules = Array.isArray(manifest.modules) ? manifest.modules : []
      const dependencies = Array.isArray(manifest.dependencies) ? manifest.dependencies : []
      const tests = Array.isArray(manifest.tests) ? manifest.tests : []
      const ipcChannels = Array.isArray(manifest.ipcChannels) ? manifest.ipcChannels : []
      const externalImports = Array.isArray(manifest.externalImports)
        ? manifest.externalImports
        : []
      const unresolvedImports = Array.isArray(manifest.unresolvedImports)
        ? manifest.unresolvedImports
        : []
      const dynamicRuntimeImports = Array.isArray(manifest.dynamicRuntimeImports)
        ? manifest.dynamicRuntimeImports
        : []
      const unsupportedSymbols = Array.isArray(manifest.unsupportedSymbols)
        ? manifest.unsupportedSymbols
        : []

      if (!isSorted(files, (left, right) => compareStrings(left.path, right.path))) {
        errors.push('files array is not sorted by path')
      }
      if (
        !isSorted(
          symbols,
          (left, right) =>
            compareStrings(left.file, right.file) ||
            left.line - right.line ||
            compareStrings(left.name, right.name) ||
            compareStrings(left.kind, right.kind) ||
            compareStrings(left.parent || '', right.parent || '')
        )
      ) {
        errors.push('symbols array is not deterministically sorted')
      }
      if (!isSorted(modules, (left, right) => compareStrings(left.id, right.id))) {
        errors.push('modules array is not sorted by id')
      }
      if (
        !isSorted(
          dependencies,
          (left, right) =>
            compareStrings(left.from, right.from) ||
            compareStrings(left.to, right.to) ||
            compareStrings(left.targetKind, right.targetKind)
        )
      ) {
        errors.push('dependencies array is not deterministically sorted')
      }
      if (!isSorted(tests, (left, right) => compareStrings(left.path, right.path))) {
        errors.push('tests array is not sorted by path')
      }
      if (!isSorted(ipcChannels, (left, right) => compareStrings(left.key, right.key))) {
        errors.push('ipcChannels array is not sorted by key')
      }

      checkDuplicates(files, (entry) => entry.path, 'file record', errors)
      checkDuplicates(symbols, (entry) => entry.id, 'symbol id', errors)
      checkDuplicates(modules, (entry) => entry.id, 'module id', errors)
      checkDuplicates(
        dependencies,
        (entry) => `${entry.from}->${entry.to}:${entry.targetKind}`,
        'dependency edge',
        errors
      )
      checkDuplicates(tests, (entry) => entry.path, 'test record', errors)
      checkDuplicates(ipcChannels, (entry) => entry.key, 'ipc channel key', errors)
      checkDuplicates(
        externalImports,
        (entry) => `${entry.from}->${entry.package}`,
        'external import record',
        errors
      )

      const manifestPaths = new Set(files.map((entry) => entry.path))
      const trackedPaths = new Set(model.files)
      for (const file of model.files) {
        if (!manifestPaths.has(file)) errors.push(`missing file record: ${file}`)
      }
      for (const file of manifestPaths) {
        if (typeof file !== 'string') {
          errors.push(`manifest contains non-string file path: ${JSON.stringify(file)}`)
          continue
        }
        if (!trackedPaths.has(file))
          errors.push(`manifest references untracked/deleted file: ${file}`)
        try {
          normalizeRepoRelative(file)
          resolveSafeRepoPath(root, file, { expect: 'file' })
        } catch (error) {
          errors.push(`manifest contains unsafe path ${file}: ${error.message}`)
        }
        if (
          file.startsWith('agent-context/') ||
          EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix))
        ) {
          errors.push(`excluded path leaked into manifest: ${file}`)
        }
      }

      const requireFile = (file, context, allowNull = false) => {
        if (allowNull && file === null) return
        if (!manifestPaths.has(file)) errors.push(`${context}: references unknown file ${file}`)
      }
      for (const symbol of symbols) {
        requireFile(symbol.file, `symbol ${symbol.id}`)
        if (symbol.definitionFile !== null && symbol.definitionFile !== undefined) {
          requireFile(symbol.definitionFile, `symbol ${symbol.id} definition`)
        }
      }
      for (const edge of dependencies) {
        requireFile(edge.from, 'dependency from')
        requireFile(edge.to, 'dependency to')
      }
      for (const test of tests) {
        requireFile(test.path, 'test')
        for (const entry of test.evidence) requireFile(entry.target, `test ${test.path} evidence`)
        for (const target of test.candidateTargets) {
          requireFile(target, `test ${test.path} candidateTarget`)
        }
        const evidenceTargets = new Set(test.evidence.map((entry) => entry.target))
        if (test.candidateTargets.some((target) => evidenceTargets.has(target))) {
          errors.push(`test ${test.path}: target listed as both evidence and candidate`)
        }
      }
      for (const module of modules) {
        for (const file of module.entryPoints) requireFile(file, `module ${module.id} entryPoints`)
        for (const file of module.publicApi) requireFile(file, `module ${module.id} publicApi`)
      }
      for (const channel of ipcChannels) {
        for (const file of channel.rendererAdapters)
          requireFile(file, `ipc ${channel.key} rendererAdapters`)
        for (const file of channel.tests) requireFile(file, `ipc ${channel.key} tests`)
        for (const method of channel.preloadMethods)
          requireFile(method.file, `ipc ${channel.key} preload`)
        for (const handler of channel.mainHandlers)
          requireFile(handler.file, `ipc ${channel.key} handler`)
      }
      for (const entry of unresolvedImports) requireFile(entry.from, 'unresolved import from')
      for (const entry of dynamicRuntimeImports) {
        requireFile(entry.from, 'dynamic runtime import from')
      }
      for (const entry of externalImports) requireFile(entry.from, 'external import from')
      for (const entry of unsupportedSymbols) requireFile(entry.file, 'unsupported symbol file')

      if (unresolvedImports.length > 0) {
        warnings.push(
          `${unresolvedImports.length} unresolved internal import(s) recorded in manifest`
        )
      }
      if (unsupportedSymbols.length > 0) {
        warnings.push(
          `${unsupportedSymbols.length} unsupported symbol/export construct(s) recorded`
        )
      }
      const testsWithoutTargets = tests.filter(
        (test) => test.evidence.length === 0 && test.candidateTargets.length === 0
      )
      if (testsWithoutTargets.length > 0) {
        warnings.push(
          `${testsWithoutTargets.length} test file(s) have no statically resolved evidence or candidate target: ` +
            testsWithoutTargets
              .slice(0, 8)
              .map((test) => test.path)
              .join(', ')
        )
      }
    }
  }

  return { errors, warnings, manifest }
}

async function main() {
  try {
    const parsed = parseModeArgs(process.argv.slice(2))
    if (parsed.help) {
      process.stdout.write(
        'Usage: node agent-context/scripts/validate.mjs [--mode=working-tree|tracked]\n'
      )
      return
    }
    const result = await validateProject({ mode: parsed.mode })
    for (const warning of result.warnings) {
      process.stdout.write(`[agent-context:validate] warning: ${warning}\n`)
    }
    if (result.errors.length > 0) {
      process.stderr.write(`[agent-context:validate] ${result.errors.length} hata bulundu:\n`)
      for (const error of result.errors.slice(0, 200)) {
        process.stderr.write(` - ${error}\n`)
      }
      if (result.errors.length > 200) {
        process.stderr.write(` ... ve ${result.errors.length - 200} daha\n`)
      }
      process.exitCode = 1
      return
    }
    const stats = result.manifest ? result.manifest.stats : {}
    process.stdout.write(
      `[agent-context:validate] OK — mode=${parsed.mode} — ${stats.files ?? 0} dosya, ` +
        `${stats.symbols ?? 0} sembol, ${stats.modules ?? 0} modul, ${stats.dependencies ?? 0} bagimlilik, ` +
        `${stats.tests ?? 0} test, ${stats.ipcChannels ?? 0} IPC kanali dogrulandi.\n`
    )
  } catch (error) {
    process.stderr.write(`[agent-context:validate] failed: ${error.message}\n`)
    process.exitCode = 1
  }
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (entry === fileURLToPath(import.meta.url)) {
  await main()
}
