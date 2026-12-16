/**
 * StudyNative agent-context validator.
 *
 * Read-only: never writes or modifies files. Fails with a non-zero exit code
 * when the indexes are stale, the manifest violates its schema, records are
 * duplicated or missing, or curated references point to deleted files.
 *
 * Usage:
 *   node agent-context/scripts/validate.mjs
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  buildModel,
  CONTEXT_DIR,
  EXCLUDED_FILES,
  EXCLUDED_PREFIXES,
  GENERATOR_VERSION,
  ROOT,
  SCHEMA_VERSION,
  validateCuratedReferences
} from './generate.mjs'

const REQUIRED_FILES = [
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

/**
 * Minimal JSON Schema subset validator for manifest.schema.json.
 * Supports the keywords used by the shipped schema: type, required,
 * properties, additionalProperties, items, enum, const, minLength, minimum,
 * pattern and uniqueItems.
 */
function validateSchema(value, schema, location, errors) {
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

function isSafeRepoPath(file) {
  if (!file || path.isAbsolute(file)) return false
  const normalized = file.replaceAll('\\', '/')
  if (normalized.split('/').includes('..')) return false
  const absolute = path.resolve(ROOT, normalized)
  const relativePath = path.relative(ROOT, absolute)
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) return false
  return existsSync(absolute) && !statSync(absolute).isSymbolicLink()
}

async function main() {
  const errors = []
  const warnings = []

  for (const file of REQUIRED_FILES) {
    if (!existsSync(path.join(CONTEXT_DIR, file))) {
      errors.push(`missing required file: agent-context/${file}`)
    }
  }

  let schema = null
  try {
    schema = JSON.parse(readFileSync(path.join(CONTEXT_DIR, 'manifest.schema.json'), 'utf8'))
  } catch (error) {
    errors.push(`cannot parse manifest.schema.json: ${error.message}`)
  }

  let manifest = null
  try {
    manifest = JSON.parse(readFileSync(path.join(CONTEXT_DIR, 'manifest.json'), 'utf8'))
  } catch (error) {
    errors.push(`cannot parse manifest.json: ${error.message}`)
  }

  if (manifest && schema) {
    validateSchema(manifest, schema, 'manifest', errors)
  }

  const { manifest: expectedManifest, model, outputs } = await buildModel()

  // Stale file detection (index freshness and determinism).
  for (const [name, content] of outputs) {
    const target = path.join(CONTEXT_DIR, name)
    if (!existsSync(target)) {
      errors.push(`stale index: agent-context/${name} is missing (run npm run agent:generate)`)
      continue
    }
    const current = readFileSync(target, 'utf8')
    if (current !== content) {
      errors.push(
        `stale index: agent-context/${name} differs from generator output (run npm run agent:generate)`
      )
    }
  }

  // Curated metadata path/symbol validation.
  errors.push(...validateCuratedReferences(model))

  if (manifest) {
    if (manifest.schemaVersion !== SCHEMA_VERSION) {
      errors.push(`schemaVersion mismatch: expected ${SCHEMA_VERSION}`)
    }
    if (manifest.generatorVersion !== GENERATOR_VERSION) {
      errors.push(`generatorVersion mismatch: expected ${GENERATOR_VERSION}`)
    }
    if (manifest.sourceHash !== expectedManifest.sourceHash) {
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

    // Deterministic ordering.
    if (!isSorted(files, (left, right) => left.path.localeCompare(right.path))) {
      errors.push('files array is not sorted by path')
    }
    if (
      !isSorted(
        symbols,
        (left, right) =>
          left.file.localeCompare(right.file) ||
          left.line - right.line ||
          left.name.localeCompare(right.name) ||
          left.kind.localeCompare(right.kind)
      )
    ) {
      errors.push('symbols array is not deterministically sorted')
    }
    if (!isSorted(modules, (left, right) => left.id.localeCompare(right.id))) {
      errors.push('modules array is not sorted by id')
    }
    if (
      !isSorted(
        dependencies,
        (left, right) =>
          left.from.localeCompare(right.from) ||
          left.to.localeCompare(right.to) ||
          left.kind.localeCompare(right.kind)
      )
    ) {
      errors.push('dependencies array is not deterministically sorted')
    }
    if (!isSorted(tests, (left, right) => left.path.localeCompare(right.path))) {
      errors.push('tests array is not sorted by path')
    }
    if (!isSorted(ipcChannels, (left, right) => left.key.localeCompare(right.key))) {
      errors.push('ipcChannels array is not sorted by key')
    }

    // Duplicate checks.
    checkDuplicates(files, (entry) => entry.path, 'file record', errors)
    checkDuplicates(symbols, (entry) => entry.id, 'symbol id', errors)
    checkDuplicates(modules, (entry) => entry.id, 'module id', errors)
    checkDuplicates(
      dependencies,
      (entry) => `${entry.from}->${entry.to}:${entry.kind}`,
      'dependency edge',
      errors
    )
    checkDuplicates(tests, (entry) => entry.path, 'test record', errors)
    checkDuplicates(ipcChannels, (entry) => entry.key, 'ipc channel key', errors)

    // Completeness: every tracked eligible file indexed, no extras, no stale paths.
    const manifestPaths = new Set(files.map((entry) => entry.path))
    const trackedPaths = new Set(model.tracked)
    for (const file of model.tracked) {
      if (!manifestPaths.has(file)) errors.push(`missing file record: ${file}`)
    }
    for (const file of manifestPaths) {
      if (!trackedPaths.has(file))
        errors.push(`manifest references untracked/deleted file: ${file}`)
      if (!isSafeRepoPath(file)) errors.push(`manifest contains unsafe/missing path: ${file}`)
      if (file.startsWith('agent-context/') || EXCLUDED_FILES.has(file)) {
        errors.push(`excluded path leaked into manifest: ${file}`)
      }
      if (EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix))) {
        errors.push(`excluded prefix leaked into manifest: ${file}`)
      }
    }

    // Cross-references must point to indexed files.
    const requireFile = (file, context) => {
      if (!manifestPaths.has(file)) errors.push(`${context}: references unknown file ${file}`)
    }
    for (const symbol of symbols) requireFile(symbol.file, `symbol ${symbol.id}`)
    for (const edge of dependencies) {
      requireFile(edge.from, 'dependency from')
      requireFile(edge.to, 'dependency to')
    }
    for (const test of tests) {
      requireFile(test.path, 'test')
      for (const target of test.verifiedTargets) {
        requireFile(target, `test ${test.path} verifiedTarget`)
      }
      for (const target of test.candidateTargets) {
        requireFile(target, `test ${test.path} candidateTarget`)
      }
      if (test.verifiedTargets.some((target) => test.candidateTargets.includes(target))) {
        errors.push(`test ${test.path}: target listed as both verified and candidate`)
      }
    }
    for (const module of modules) {
      for (const file of module.files) requireFile(file, `module ${module.id} files`)
      for (const file of module.entryPoints) requireFile(file, `module ${module.id} entryPoints`)
      for (const file of module.publicApi) requireFile(file, `module ${module.id} publicApi`)
    }
    for (const channel of ipcChannels) {
      for (const file of channel.referencedBy) requireFile(file, `ipc channel ${channel.key}`)
    }

    // Test relationship reporting without inventing links.
    const testsWithoutTargets = tests.filter(
      (test) => test.verifiedTargets.length === 0 && test.candidateTargets.length === 0
    )
    if (testsWithoutTargets.length > 0) {
      warnings.push(
        `${testsWithoutTargets.length} test file(s) have no statically verified or candidate target: ` +
          testsWithoutTargets
            .slice(0, 8)
            .map((test) => test.path)
            .join(', ')
      )
    }
    const productionFilesWithoutTests = model.fileEntries.filter(
      (entry) =>
        /\.(ts|tsx)$/.test(entry.path) &&
        !entry.path.includes('__tests__') &&
        !entry.path.endsWith('.d.ts') &&
        entry.relatedTests.length === 0
    )
    warnings.push(
      `${productionFilesWithoutTests.length} production TS/TSX file(s) have no direct verified test import ` +
        '(documented as expected gaps; see manifest.json files[].relatedTests)'
    )
  }

  for (const warning of warnings) {
    process.stdout.write(`[agent-context:validate] warning: ${warning}\n`)
  }
  if (errors.length > 0) {
    process.stderr.write(`[agent-context:validate] ${errors.length} hata bulundu:\n`)
    for (const error of errors.slice(0, 200)) {
      process.stderr.write(` - ${error}\n`)
    }
    if (errors.length > 200) {
      process.stderr.write(` ... ve ${errors.length - 200} daha\n`)
    }
    process.exitCode = 1
    return
  }
  process.stdout.write(
    `[agent-context:validate] OK — ${expectedManifest.files.length} dosya, ${expectedManifest.symbols.length} sembol, ` +
      `${expectedManifest.modules.length} modul, ${expectedManifest.dependencies.length} bagimlilik, ` +
      `${expectedManifest.tests.length} test, ${expectedManifest.ipcChannels.length} IPC kanali dogrulandi.\n`
  )
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (entry === fileURLToPath(import.meta.url)) {
  await main()
}
