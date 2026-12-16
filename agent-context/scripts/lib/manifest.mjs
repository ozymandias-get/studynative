/**
 * Builds the complete agent-context model and manifest from repository
 * sources. Orchestration only; extraction lives in the dedicated modules.
 */
import { lstatSync } from 'node:fs'
import path from 'node:path'

import ts from 'typescript'

import { ENTRY_POINTS } from '../definitions/entry-points.mjs'
import { FEATURE_GUIDES } from '../definitions/features.mjs'
import { MODULE_DEFINITIONS } from '../definitions/modules.mjs'
import { WORKFLOWS } from '../definitions/workflows.mjs'
import {
  GENERATOR_VERSION,
  isExcludedPath,
  isSensitivePath,
  normalizeMode,
  SCHEMA_VERSION
} from './config.mjs'
import {
  analyzeDependencies,
  loadAliasConfiguration,
  resolveSpecifier
} from './dependency-resolution.mjs'
import {
  classifyFile,
  describeFile,
  DESCRIPTION_EVIDENCE,
  extractLeadingModuleComment,
  isCodeFile,
  isIndexableCode,
  isTestFile,
  isTestSuiteFile,
  scriptKindFor
} from './file-classification.mjs'
import { listProjectFiles } from './file-discovery.mjs'
import { analyzeIpc } from './ipc-analysis.mjs'
import { readSafeBytes } from './path-safety.mjs'
import { extractSymbols } from './symbol-extraction.mjs'
import { buildTestRecords, loadVitestConfiguration } from './test-mapping.mjs'
import {
  compareStrings,
  countBy,
  normalizeLineEndings,
  sanitizeText,
  sha256,
  uniqueSorted
} from './util.mjs'

export function loadDefinitions(overrides = {}) {
  return {
    modules: overrides.modules || MODULE_DEFINITIONS,
    features: overrides.features || FEATURE_GUIDES,
    entryPoints: overrides.entryPoints || ENTRY_POINTS,
    workflows: overrides.workflows || WORKFLOWS
  }
}

function definitionHintsFor(definitions, fileSet) {
  const hints = {}
  for (const moduleDefinition of definitions.modules || []) {
    for (const entry of moduleDefinition.entryPoints || []) {
      if (fileSet.has(entry) && !hints[entry]) {
        hints[entry] = `Entry point for module: ${moduleDefinition.name}`
      }
    }
    for (const entry of moduleDefinition.publicApi || []) {
      if (fileSet.has(entry) && !hints[entry]) {
        hints[entry] = `Public API entry for module: ${moduleDefinition.name}`
      }
    }
  }
  return hints
}

function parseSourceFile(file, text) {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKindFor(file))
}

function resolveDefinition(
  symbol,
  symbolTable,
  resolveSpecifierFn,
  unsupported,
  visited = new Set()
) {
  if (symbol.targetSpecifier) {
    const target = resolveSpecifierFn(symbol.targetSpecifier)
    if (!target) {
      unsupported.push({
        file: symbol.file,
        line: symbol.line,
        reason: `re-export target could not be resolved: ${symbol.targetSpecifier}`
      })
      return {
        definitionFile: null,
        definitionLine: null,
        definitionName: symbol.importedName || symbol.name
      }
    }
    if (
      symbol.kind === 'NamespaceReExport' ||
      symbol.kind === 'StarReExport' ||
      symbol.kind === 'TypeStarReExport'
    ) {
      return {
        definitionFile: target,
        definitionLine: null,
        definitionName: symbol.importedName || '*'
      }
    }
    const name = symbol.importedName || symbol.name
    return followExportedSymbol(target, name, symbolTable, resolveSpecifierFn, unsupported, visited)
  }
  const localName = symbol.localName || symbol.definitionName || symbol.name
  if (localName && localName !== symbol.name) {
    const own = findDefinitionInFile(symbol.file, localName, symbolTable)
    if (own) {
      return {
        definitionFile: own.file,
        definitionLine: own.line,
        definitionName: own.name
      }
    }
  }
  if (symbol.localName && symbol.kind !== 'Class' && symbol.kind !== 'Function') {
    const own = findDefinitionInFile(symbol.file, symbol.localName, symbolTable)
    if (own) {
      return { definitionFile: own.file, definitionLine: own.line, definitionName: own.name }
    }
  }
  return {
    definitionFile: symbol.file,
    definitionLine: symbol.line,
    definitionName: localName || symbol.name
  }
}

function findDefinitionInFile(file, name, symbolTable) {
  const candidates = (symbolTable.get(file) || []).filter(
    (symbol) => symbol.name === name && !symbol.targetSpecifier && symbol.kind !== 'ReExport'
  )
  return candidates.find((symbol) => symbol.exported) || candidates[0] || null
}

function followExportedSymbol(file, name, symbolTable, resolveSpecifierFn, unsupported, visited) {
  const visitKey = `${file}#${name}`
  if (visited.has(visitKey)) {
    unsupported.push({
      file,
      line: null,
      reason: `re-export cycle while resolving ${name}`
    })
    return { definitionFile: file, definitionLine: null, definitionName: name }
  }
  const nextVisited = new Set(visited)
  nextVisited.add(visitKey)
  const own = findDefinitionInFile(file, name, symbolTable)
  if (own) {
    return {
      definitionFile: own.file,
      definitionLine: own.line,
      definitionName: own.name
    }
  }
  const reExports = (symbolTable.get(file) || []).filter(
    (symbol) => symbol.targetSpecifier && symbol.name === name
  )
  if (reExports.length > 0) {
    return resolveDefinition(
      reExports[0],
      symbolTable,
      resolveSpecifierFn,
      unsupported,
      nextVisited
    )
  }
  const stars = (symbolTable.get(file) || []).filter(
    (symbol) =>
      symbol.targetSpecifier &&
      (symbol.kind === 'StarReExport' || symbol.kind === 'TypeStarReExport')
  )
  for (const star of stars) {
    const target = resolveSpecifierFn(star.targetSpecifier)
    if (!target) continue
    const resolved = followExportedSymbol(
      target,
      name,
      symbolTable,
      resolveSpecifierFn,
      unsupported,
      nextVisited
    )
    if (resolved.definitionLine !== null) return resolved
  }
  return { definitionFile: file, definitionLine: null, definitionName: name }
}

function buildModuleRecords({ definitions, manifestFiles, symbols, dependencies }) {
  const moduleByFile = new Map(manifestFiles.map((entry) => [entry.path, entry.module]))
  const relationCounts = new Map()
  for (const edge of dependencies) {
    const fromModule = moduleByFile.get(edge.from)
    const toModule = moduleByFile.get(edge.to)
    if (!fromModule || !toModule || fromModule === toModule) continue
    const key = `${fromModule}\0${toModule}`
    if (!relationCounts.has(key)) {
      relationCounts.set(key, {
        from: fromModule,
        to: toModule,
        runtime: 0,
        typeOnly: 0,
        reExport: 0,
        dynamic: 0
      })
    }
    const record = relationCounts.get(key)
    for (const relation of edge.relations) {
      if (relation.kind === 'type-only') record.typeOnly += 1
      else if (relation.kind === 'dynamic') record.dynamic += 1
      else if (relation.kind.includes('reexport')) record.reExport += 1
      else record.runtime += 1
    }
  }
  const moduleEdges = [...relationCounts.values()].sort(
    (left, right) => compareStrings(left.from, right.from) || compareStrings(left.to, right.to)
  )
  const filesByModule = new Map()
  for (const file of manifestFiles) {
    if (!filesByModule.has(file.module)) filesByModule.set(file.module, [])
    filesByModule.get(file.module).push(file.path)
  }
  const symbolCounts = countBy(symbols, (symbol) => symbol.module)
  const modules = []
  for (const definition of definitions.modules || []) {
    const owned = new Set(filesByModule.get(definition.id) || [])
    const dependsOn = moduleEdges
      .filter((edge) => edge.from === definition.id)
      .map((edge) => ({
        module: edge.to,
        runtime: edge.runtime,
        typeOnly: edge.typeOnly,
        reExport: edge.reExport,
        dynamic: edge.dynamic
      }))
    const usedBy = moduleEdges
      .filter((edge) => edge.to === definition.id)
      .map((edge) => ({
        module: edge.from,
        runtime: edge.runtime,
        typeOnly: edge.typeOnly,
        reExport: edge.reExport,
        dynamic: edge.dynamic
      }))
    modules.push({
      id: definition.id,
      name: definition.name,
      layer: definition.layer,
      feature: definition.feature || '',
      description: definition.description,
      entryPoints: (definition.entryPoints || []).filter((entry) => owned.has(entry)),
      publicApi: (definition.publicApi || []).filter((entry) => owned.has(entry)),
      symbolCount: symbolCounts.get(definition.id) || 0,
      dependsOn,
      usedBy
    })
  }
  modules.sort((left, right) => compareStrings(left.id, right.id))
  return modules
}

function evidenceCounts(tests) {
  const counts = {}
  for (const kind of [
    'direct-import',
    'dynamic-import',
    'mock-reference',
    'explicit-file-reference'
  ]) {
    counts[kind] = tests.reduce(
      (total, test) => total + test.evidence.filter((entry) => entry.kind === kind).length,
      0
    )
  }
  return counts
}

export async function buildAgentContext({
  root,
  mode: modeOption,
  definitions: definitionOverrides
} = {}) {
  if (!root) throw new Error('buildAgentContext requires a repository root')
  const mode = normalizeMode(modeOption)
  const definitions = loadDefinitions(definitionOverrides)
  const files = listProjectFiles(root, mode)
  const fileSet = new Set(files)
  const aliasConfig = loadAliasConfiguration(root)
  const vitestConfig = loadVitestConfiguration(root)
  const definitionHints = definitionHintsFor(definitions, fileSet)

  const texts = new Map()
  const sourceFiles = new Map()
  const classificationMap = new Map()
  const symbolTable = new Map()
  const allSymbols = []
  const unsupported = []
  const contentHashes = []
  const fileRecords = new Map()
  const entriesWithTestInfo = []

  for (const file of files) {
    const classification = classifyFile(file)
    classificationMap.set(file, classification)
    const absolute = path.join(root, file)
    const stats = lstatSync(absolute)
    let text = ''
    let normalized = ''
    let lines = 0
    let bytes = stats.size
    let contentHash = ''
    let sourceFile = null

    if (!classification.sensitive && !classification.metadataOnly && !classification.binary) {
      const raw = readSafeBytes(root, file)
      bytes = raw.length
      text = raw.toString('utf8')
      normalized = normalizeLineEndings(text)
      lines = normalized.length === 0 ? 0 : normalized.split('\n').length
      const hash = sha256(normalized)
      contentHash = hash
      texts.set(file, normalized)
      contentHashes.push(`${file}\0text\0${hash}`)
    } else if (classification.binary) {
      const raw = readSafeBytes(root, file)
      const hash = sha256(raw)
      contentHash = hash
      contentHashes.push(`${file}\0binary\0${hash}`)
    } else {
      contentHash = `sensitive-meta:${file}`
      contentHashes.push(`${file}\0sensitive\0metadata-only`)
    }

    let symbols = []
    if (
      isIndexableCode(file) &&
      !classification.sensitive &&
      !classification.metadataOnly &&
      normalized
    ) {
      sourceFile = parseSourceFile(file, normalized)
      sourceFiles.set(file, sourceFile)
      const result = extractSymbols(file, normalized)
      symbols = result.symbols.map((symbol) => ({
        ...symbol,
        feature: classification.feature || classification.module,
        module: classification.module
      }))
      symbolTable.set(file, symbols)
      allSymbols.push(...symbols)
      unsupported.push(...result.unsupported)
    }

    let fileKind = classification.extension
    if (classification.category === 'Tests') {
      fileKind = isTestSuiteFile(file) ? 'test-suite' : 'test-helper'
    } else if (/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(file)) {
      fileKind = /(^|\/)index\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(file) ? 'barrel' : 'source'
    }

    const entry = {
      path: file,
      kind: fileKind,
      classification,
      category: classification.category,
      layer: classification.layer,
      module: classification.module,
      feature: classification.feature,
      responsibility: '',
      descriptionEvidence: DESCRIPTION_EVIDENCE.UNVERIFIED,
      symbols,
      relatedTests: [],
      lines,
      bytes,
      binary: classification.binary,
      sensitive: classification.sensitive || classification.metadataOnly,
      contentIndexed: !(classification.sensitive || classification.metadataOnly),
      contentHash
    }
    fileRecords.set(file, entry)
  }

  const productionDependencies = analyzeDependencies({
    root,
    files,
    texts,
    aliasConfig,
    isProductionFile: (file) => isIndexableCode(file) && !classificationMap.get(file)?.sensitive
  })
  const tests = buildTestRecords({ files, texts, fileSet, aliasConfig, vitestConfig })
  const testByPath = new Map(tests.map((test) => [test.path, test]))

  // Descriptions use evidence from source docs, curated verified map, structure or unverified.
  for (const file of files) {
    const record = fileRecords.get(file)
    const classification = classificationMap.get(file)
    const text = texts.get(file) || ''
    let sourceFile = sourceFiles.get(file)
    if (
      !sourceFile &&
      isCodeFile(file) &&
      text &&
      !classification.sensitive &&
      !classification.metadataOnly
    ) {
      sourceFile = parseSourceFile(file, text)
      sourceFiles.set(file, sourceFile)
    }
    const description = describeFile(
      file,
      {
        classification,
        sourceFile,
        text,
        testInfo: testByPath.get(file) || null,
        symbols: record.symbols,
        definitionHints
      },
      {}
    )
    record.responsibility = description.responsibility
    record.descriptionEvidence = description.evidence
  }

  // Resolve re-export definition locations against the complete symbol table.
  const resolveFromFile = (fromFile) => (specifier) => {
    const resolution = resolveSpecifier({ fileSet, aliasConfig, fromFile, rawSpecifier: specifier })
    if (resolution.kind === 'file' || resolution.kind === 'asset') return resolution.target
    return null
  }
  for (const symbol of allSymbols) {
    const resolved = resolveDefinition(
      symbol,
      symbolTable,
      resolveFromFile(symbol.file),
      unsupported,
      new Set()
    )
    symbol.definitionFile = resolved.definitionFile
    symbol.definitionLine = resolved.definitionLine
    symbol.definitionName = resolved.definitionName
  }
  // Local alias exports without a module specifier need the same resolution.
  for (const symbol of allSymbols) {
    if (symbol.localName && !symbol.targetSpecifier) {
      const resolved = resolveDefinition(
        symbol,
        symbolTable,
        resolveFromFile(symbol.file),
        unsupported,
        new Set()
      )
      symbol.definitionFile = resolved.definitionFile
      symbol.definitionLine = resolved.definitionLine
      symbol.definitionName = resolved.definitionName
    }
  }

  // Stable IDs after all symbols are collected.
  const sortedSymbols = allSymbols.sort(
    (left, right) =>
      compareStrings(left.file, right.file) ||
      left.line - right.line ||
      compareStrings(left.name, right.name) ||
      compareStrings(left.kind, right.kind) ||
      compareStrings(left.parent || '', right.parent || '')
  )
  const idCounts = new Map()
  for (const symbol of sortedSymbols) {
    const parent = symbol.parent ? `${symbol.parent}.` : ''
    const baseId = `${symbol.file}#${symbol.kind}#${parent}${symbol.name}`
    const count = (idCounts.get(baseId) || 0) + 1
    idCounts.set(baseId, count)
    symbol.id = count === 1 ? baseId : `${baseId}#${count}`
  }

  const manifestSymbols = sortedSymbols.map((symbol) => {
    const definitionFile = symbol.definitionFile ?? symbol.file
    const definitionLine = symbol.definitionLine ?? symbol.line
    const definitionName = symbol.definitionName || symbol.name
    const record = {
      id: symbol.id,
      name: symbol.name,
      kind: symbol.kind,
      file: symbol.file,
      line: symbol.line,
      exported: symbol.exported,
      feature: symbol.feature,
      tags: symbol.tags
    }
    if (definitionFile !== symbol.file) record.definitionFile = definitionFile
    if (definitionLine !== symbol.line) record.definitionLine = definitionLine
    if (definitionName !== symbol.name) record.definitionName = definitionName
    if (symbol.parent) record.parent = symbol.parent
    if (symbol.localName) record.localName = symbol.localName
    if (symbol.importedName) record.importedName = symbol.importedName
    if (symbol.typeOnly) record.typeOnly = true
    return record
  })

  // relatedTests keeps only direct/dynamic import evidence; mocks and string references stay in tests.evidence.
  for (const test of tests) {
    for (const entry of test.evidence) {
      if (!['direct-import', 'dynamic-import'].includes(entry.kind)) continue
      const record = fileRecords.get(entry.target)
      if (!record) continue
      if (!record.relatedTests.includes(test.path)) record.relatedTests.push(test.path)
    }
  }
  for (const record of fileRecords.values()) {
    record.relatedTests = uniqueSorted(record.relatedTests)
  }

  const manifestFiles = files
    .map((file) => {
      const record = fileRecords.get(file)
      return {
        path: record.path,
        category: record.category,
        layer: record.layer,
        module: record.module,
        feature: record.feature,
        kind: record.kind,
        responsibility: record.responsibility,
        descriptionEvidence: record.descriptionEvidence,
        relatedTests: record.relatedTests,
        lines: record.lines,
        bytes: record.bytes,
        binary: record.binary,
        sensitive: record.sensitive,
        contentIndexed: record.contentIndexed
      }
    })
    .sort((left, right) => compareStrings(left.path, right.path))

  const modules = buildModuleRecords({
    definitions,
    manifestFiles,
    symbols: manifestSymbols,
    dependencies: productionDependencies.dependencies
  })

  const ipc = analyzeIpc({ files, texts })

  const manifestTests = tests.map((test) => ({
    id: test.id,
    path: test.path,
    kind: test.kind,
    project: test.project,
    environment: test.environment,
    title: test.title,
    evidence: test.evidence,
    candidateTargets: test.candidateTargets
  }))

  const externalImports = productionDependencies.externalImports
  const unresolvedImports = productionDependencies.unresolvedImports
  const dynamicRuntimeImports = productionDependencies.dynamicRuntimeImports
  const unsupportedSymbols = unsupported
    .map((entry) => ({
      file: entry.file,
      line: entry.line ?? null,
      reason: sanitizeText(entry.reason, 160)
    }))
    .sort(
      (left, right) =>
        compareStrings(left.file, right.file) ||
        (left.line || 0) - (right.line || 0) ||
        compareStrings(left.reason, right.reason)
    )

  const evidenceSummary = evidenceCounts(manifestTests)
  const descriptionEvidenceCounts = {
    verified: 0,
    'source-documentation': 0,
    structural: 0,
    unverified: 0
  }
  for (const file of manifestFiles) {
    descriptionEvidenceCounts[file.descriptionEvidence] =
      (descriptionEvidenceCounts[file.descriptionEvidence] || 0) + 1
  }

  const sourceHash = sha256(contentHashes.sort(compareStrings).join('\n'))

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    generatorVersion: GENERATOR_VERSION,
    generatedAt: null,
    sourceCommit: null,
    sourceHash,
    stats: {
      files: manifestFiles.length,
      symbols: manifestSymbols.length,
      publicSymbols: manifestSymbols.filter((symbol) => symbol.exported).length,
      internalSymbols: manifestSymbols.filter((symbol) => !symbol.exported).length,
      modules: modules.length,
      dependencies: productionDependencies.dependencies.length,
      dependencyRelations: productionDependencies.dependencies.reduce(
        (total, edge) => total + edge.relations.length,
        0
      ),
      tests: manifestTests.length,
      testEvidence: evidenceSummary,
      candidateTestTargets: manifestTests.reduce(
        (total, test) => total + test.candidateTargets.length,
        0
      ),
      ipcChannels: ipc.channels.length,
      unresolvedImports: unresolvedImports.length,
      dynamicRuntimeImports: dynamicRuntimeImports.length,
      externalImports: externalImports.length,
      unsupportedSymbols: unsupportedSymbols.length,
      descriptionEvidence: descriptionEvidenceCounts
    },
    files: manifestFiles,
    symbols: manifestSymbols,
    modules,
    dependencies: productionDependencies.dependencies,
    tests: manifestTests,
    ipcChannels: ipc.channels,
    externalImports,
    unresolvedImports,
    dynamicRuntimeImports,
    unsupportedSymbols
  }

  const model = {
    manifest,
    root,
    mode,
    definitions,
    files,
    fileRecords,
    texts,
    sourceFiles,
    classificationMap,
    aliasConfig,
    vitestConfig,
    ipc
  }
  return model
}

export function validateCuratedReferences(model) {
  const { manifest, definitions } = model
  const errors = []
  const existingFiles = new Set(manifest.files.map((file) => file.path))
  const directories = new Set()
  for (const file of existingFiles) {
    const parts = file.split('/')
    for (let index = 1; index < parts.length; index += 1) {
      directories.add(parts.slice(0, index).join('/'))
    }
  }
  const checkPath = (value, context, { allowDirectory = true } = {}) => {
    if (typeof value !== 'string' || value.length === 0) {
      errors.push(`${context}: invalid empty path`)
      return
    }
    if (value.startsWith('/') || value.includes('\\') || value.split('/').includes('..')) {
      errors.push(`${context}: unsafe path: ${value}`)
      return
    }
    if (value.endsWith('/') || value.includes('/**')) {
      const prefix = value.replace(/\/\*\*$/, '').replace(/\/$/, '')
      if (
        ![...existingFiles].some((file) => file.startsWith(`${prefix}/`)) &&
        !directories.has(prefix)
      ) {
        errors.push(`${context}: directory does not exist: ${value}`)
      }
      return
    }
    if (existingFiles.has(value)) return
    if (allowDirectory && directories.has(value)) return
    errors.push(`${context}: path does not exist: ${value}`)
  }

  for (const moduleDefinition of definitions.modules || []) {
    for (const entry of [
      ...(moduleDefinition.entryPoints || []),
      ...(moduleDefinition.publicApi || [])
    ]) {
      checkPath(entry, `module ${moduleDefinition.id}`, { allowDirectory: false })
    }
    for (const prefix of [
      ...(moduleDefinition.prefixes || []),
      ...(moduleDefinition.files || [])
    ]) {
      if (prefix.endsWith('/')) {
        if (![...existingFiles].some((file) => file.startsWith(prefix))) {
          errors.push(`module ${moduleDefinition.id}: owner prefix has no files: ${prefix}`)
        }
      } else {
        checkPath(prefix, `module ${moduleDefinition.id}`)
      }
    }
  }
  for (const entry of definitions.entryPoints || []) {
    checkPath(entry.path, `entry point ${entry.name}`, { allowDirectory: false })
    if (entry.symbol) {
      const hasSymbol = manifest.symbols.some(
        (symbol) => symbol.file === entry.path && symbol.name === entry.symbol
      )
      if (!hasSymbol)
        errors.push(`entry point ${entry.name}: symbol not found: ${entry.path}#${entry.symbol}`)
    }
  }
  for (const workflow of definitions.workflows || []) {
    for (const step of workflow.steps) {
      checkPath(step.path, `workflow ${workflow.name}`, { allowDirectory: false })
    }
  }
  for (const guide of definitions.features || []) {
    for (const entry of [...guide.primary, ...guide.related, ...guide.tests]) {
      checkPath(entry, `feature guide ${guide.task}`)
    }
  }
  return errors
}

export function buildManifestSchema() {
  const stringArray = { type: 'array', items: { type: 'string' }, uniqueItems: true }
  const edgeSummarySchema = {
    type: 'object',
    additionalProperties: false,
    required: ['module', 'runtime', 'typeOnly', 'reExport', 'dynamic'],
    properties: {
      module: { type: 'string' },
      runtime: { type: 'integer', minimum: 0 },
      typeOnly: { type: 'integer', minimum: 0 },
      reExport: { type: 'integer', minimum: 0 },
      dynamic: { type: 'integer', minimum: 0 }
    }
  }
  const symbolSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'name', 'kind', 'file', 'line', 'exported', 'feature', 'tags'],
    properties: {
      id: { type: 'string', minLength: 1 },
      name: { type: 'string', minLength: 1 },
      kind: { type: 'string', minLength: 1 },
      file: { type: 'string', minLength: 1 },
      line: { type: 'integer', minimum: 1 },
      exported: { type: 'boolean' },
      feature: { type: 'string' },
      tags: stringArray,
      definitionFile: { type: ['string', 'null'] },
      definitionLine: { type: ['integer', 'null'], minimum: 1 },
      definitionName: { type: 'string' },
      parent: { type: 'string' },
      localName: { type: 'string' },
      importedName: { type: 'string' },
      typeOnly: { type: 'boolean' }
    }
  }
  const fileSchema = {
    type: 'object',
    additionalProperties: false,
    required: [
      'path',
      'category',
      'layer',
      'module',
      'feature',
      'kind',
      'responsibility',
      'descriptionEvidence',
      'relatedTests',
      'lines',
      'bytes',
      'binary',
      'sensitive',
      'contentIndexed'
    ],
    properties: {
      path: { type: 'string', minLength: 1 },
      category: { type: 'string' },
      layer: { type: 'string' },
      module: { type: 'string' },
      feature: { type: 'string' },
      kind: { type: 'string' },
      responsibility: { type: 'string', minLength: 1 },
      descriptionEvidence: {
        type: 'string',
        enum: ['verified', 'source-documentation', 'structural', 'unverified']
      },
      relatedTests: stringArray,
      lines: { type: 'integer', minimum: 0 },
      bytes: { type: 'integer', minimum: 0 },
      binary: { type: 'boolean' },
      sensitive: { type: 'boolean' },
      contentIndexed: { type: 'boolean' }
    }
  }
  const moduleSchema = {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'name',
      'layer',
      'feature',
      'description',
      'entryPoints',
      'publicApi',
      'symbolCount',
      'dependsOn',
      'usedBy'
    ],
    properties: {
      id: { type: 'string', minLength: 1 },
      name: { type: 'string' },
      layer: { type: 'string' },
      feature: { type: 'string' },
      description: { type: 'string' },
      entryPoints: stringArray,
      publicApi: stringArray,
      symbolCount: { type: 'integer', minimum: 0 },
      dependsOn: { type: 'array', items: edgeSummarySchema },
      usedBy: { type: 'array', items: edgeSummarySchema }
    }
  }
  const bindingSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['local'],
    properties: {
      imported: { type: 'string' },
      local: { type: 'string' },
      typeOnly: { type: 'boolean' }
    }
  }
  const dependencySchema = {
    type: 'object',
    additionalProperties: false,
    required: ['from', 'to', 'targetKind', 'kinds', 'relations'],
    properties: {
      from: { type: 'string', minLength: 1 },
      to: { type: 'string', minLength: 1 },
      targetKind: { type: 'string', enum: ['code', 'asset'] },
      kinds: stringArray,
      relations: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['kind', 'specifier', 'line'],
          properties: {
            kind: { type: 'string' },
            specifier: { type: 'string' },
            line: { type: 'integer', minimum: 1 },
            names: { type: 'array', items: bindingSchema }
          }
        }
      }
    }
  }
  const evidenceSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['target', 'kind', 'line'],
    properties: {
      target: { type: 'string', minLength: 1 },
      kind: {
        type: 'string',
        enum: ['direct-import', 'dynamic-import', 'mock-reference', 'explicit-file-reference']
      },
      line: { type: 'integer', minimum: 1 },
      relationKind: { type: 'string' }
    }
  }
  const testSchema = {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'path',
      'kind',
      'project',
      'environment',
      'title',
      'evidence',
      'candidateTargets'
    ],
    properties: {
      id: { type: 'string', minLength: 1 },
      path: { type: 'string', minLength: 1 },
      kind: {
        type: 'string',
        enum: ['unit', 'component', 'integration', 'architecture', 'security', 'ipc', 'extension']
      },
      project: { type: 'string' },
      environment: { type: 'string' },
      title: { type: 'string' },
      evidence: { type: 'array', items: evidenceSchema },
      candidateTargets: stringArray
    }
  }
  const ipcSchema = {
    type: 'object',
    additionalProperties: false,
    required: [
      'key',
      'value',
      'line',
      'definitionFile',
      'channelType',
      'contract',
      'contracts',
      'preloadMethods',
      'mainHandlers',
      'rendererAdapters',
      'tests'
    ],
    properties: {
      key: { type: 'string', minLength: 1 },
      value: { type: 'string', minLength: 1 },
      line: { type: 'integer', minimum: 1 },
      definitionFile: { type: 'string' },
      channelType: { type: 'string', enum: ['invoke', 'event', 'send', 'unknown'] },
      contract: { type: ['object', 'null'] },
      contracts: { type: 'array', items: { type: 'object' } },
      preloadMethods: { type: 'array', items: { type: 'object' } },
      mainHandlers: { type: 'array', items: { type: 'object' } },
      rendererAdapters: stringArray,
      tests: stringArray
    }
  }
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://studynative.local/agent-context/manifest.schema.json',
    title: 'StudyNative Agent Context Manifest',
    type: 'object',
    additionalProperties: false,
    required: [
      'schemaVersion',
      'generatorVersion',
      'generatedAt',
      'sourceCommit',
      'sourceHash',
      'stats',
      'files',
      'symbols',
      'modules',
      'dependencies',
      'tests',
      'ipcChannels',
      'externalImports',
      'unresolvedImports',
      'dynamicRuntimeImports',
      'unsupportedSymbols'
    ],
    properties: {
      schemaVersion: { const: SCHEMA_VERSION },
      generatorVersion: { type: 'string', minLength: 1 },
      generatedAt: { type: 'null' },
      sourceCommit: { type: ['string', 'null'] },
      sourceHash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      stats: { type: 'object' },
      files: { type: 'array', items: fileSchema },
      symbols: { type: 'array', items: symbolSchema },
      modules: { type: 'array', items: moduleSchema },
      dependencies: { type: 'array', items: dependencySchema },
      tests: { type: 'array', items: testSchema },
      ipcChannels: { type: 'array', items: ipcSchema },
      externalImports: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['from', 'package', 'kinds', 'specifiers'],
          properties: {
            from: { type: 'string' },
            package: { type: 'string' },
            kinds: stringArray,
            specifiers: stringArray
          }
        }
      },
      unresolvedImports: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['from', 'specifier', 'kind', 'line', 'reason'],
          properties: {
            from: { type: 'string' },
            specifier: { type: 'string' },
            kind: { type: 'string' },
            line: { type: 'integer', minimum: 1 },
            reason: { type: 'string' }
          }
        }
      },
      dynamicRuntimeImports: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['from', 'kind', 'line', 'reason'],
          properties: {
            from: { type: 'string' },
            kind: { type: 'string' },
            line: { type: 'integer', minimum: 1 },
            reason: { type: 'string' }
          }
        }
      },
      unsupportedSymbols: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['file', 'line', 'reason'],
          properties: {
            file: { type: 'string' },
            line: { type: ['integer', 'null'] },
            reason: { type: 'string' }
          }
        }
      }
    }
  }
}

export { extractLeadingModuleComment, isExcludedPath, isSensitivePath, isTestFile, isTestSuiteFile }
