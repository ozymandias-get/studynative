/**
 * StudyNative agent-context query CLI.
 *
 * Reads agent-context/manifest.json and answers targeted questions without
 * requiring an agent to load the entire manifest. Never modifies the repo.
 *
 * Usage:
 *   node agent-context/scripts/query.mjs <command> [argument] [--json] [--limit N] [--transitive]
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { FEATURE_GUIDES } from './definitions/features.mjs'
import { CONTEXT_DIR, ROOT } from './lib/config.mjs'
import { normalizeRepoRelative } from './lib/path-safety.mjs'
import { compareStrings } from './lib/util.mjs'

const COMMANDS = [
  'file',
  'symbol',
  'feature',
  'module',
  'imports',
  'dependents',
  'tests',
  'impact',
  'search',
  'ipc',
  'stats'
]

export class QueryError extends Error {
  constructor(message) {
    super(message)
    this.name = 'QueryError'
  }
}

function parseQueryArgs(argv) {
  const flags = { json: false, transitive: false, limit: 20, depth: null }
  const positional = []
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--json') flags.json = true
    else if (argument === '--transitive') flags.transitive = true
    else if (argument === '--limit') {
      const value = argv[index + 1]
      index += 1
      flags.limit = parsePositiveInteger(value, '--limit')
    } else if (argument.startsWith('--limit=')) {
      flags.limit = parsePositiveInteger(argument.slice('--limit='.length), '--limit')
    } else if (argument === '--depth') {
      flags.depth = parsePositiveInteger(argv[index + 1], '--depth')
      index += 1
    } else if (argument.startsWith('--depth=')) {
      flags.depth = parsePositiveInteger(argument.slice('--depth='.length), '--depth')
    } else if (argument === '--help' || argument === '-h') {
      flags.help = true
    } else if (argument.startsWith('--')) {
      throw new QueryError(`Unknown option: ${argument}`)
    } else {
      positional.push(argument)
    }
  }
  return { flags, positional }
}

function parsePositiveInteger(value, flag) {
  if (!value || !/^\d+$/.test(value) || Number(value) < 1) {
    throw new QueryError(`${flag} requires a positive integer`)
  }
  return Number(value)
}

function normalizeQueryPath(input) {
  if (!input) throw new QueryError('A repository-relative file path is required')
  let normalized = input.replaceAll('\\', '/')
  if (normalized.startsWith('./')) normalized = normalized.slice(2)
  normalized = normalizeRepoRelative(normalized)
  return normalized
}

function requireFile(manifest, input) {
  const normalized = normalizeQueryPath(input)
  const record = manifest.files.find((file) => file.path === normalized)
  if (!record) {
    const suggestion = manifest.files
      .filter((file) => file.path.includes(normalized) || file.path.endsWith(normalized))
      .slice(0, 5)
      .map((file) => file.path)
    const hint = suggestion.length > 0 ? ` Benzer yollar: ${suggestion.join(', ')}` : ''
    throw new QueryError(`File not found in manifest: ${normalized}.${hint}`)
  }
  return record
}

function fileSymbols(manifest, filePath) {
  return manifest.symbols
    .filter((symbol) => symbol.file === filePath)
    .sort((left, right) => left.line - right.line || compareStrings(left.name, right.name))
}

function directImports(manifest, filePath) {
  return manifest.dependencies
    .filter((edge) => edge.from === filePath)
    .map((edge) => ({
      to: edge.to,
      targetKind: edge.targetKind,
      kinds: edge.kinds,
      relations: edge.relations
    }))
}

function directDependents(manifest, filePath) {
  return manifest.dependencies
    .filter((edge) => edge.to === filePath)
    .map((edge) => ({
      from: edge.from,
      targetKind: edge.targetKind,
      kinds: edge.kinds,
      relationCount: edge.relations.length
    }))
}

function transitiveClosure({ manifest, start, direction, maxDepth }) {
  const visited = new Set([start])
  const direct = new Set()
  const indirect = []
  let frontier = [start]
  let depth = 0
  while (frontier.length > 0) {
    if (maxDepth !== null && depth >= maxDepth) break
    depth += 1
    const next = []
    for (const current of frontier) {
      const edges =
        direction === 'forward'
          ? manifest.dependencies.filter((edge) => edge.from === current)
          : manifest.dependencies.filter((edge) => edge.to === current)
      for (const edge of edges) {
        const neighbor = direction === 'forward' ? edge.to : edge.from
        if (visited.has(neighbor)) continue
        visited.add(neighbor)
        if (depth === 1) direct.add(neighbor)
        else indirect.push({ path: neighbor, depth })
        next.push(neighbor)
      }
    }
    frontier = next
  }
  return { direct: [...direct].sort(compareStrings), indirect }
}

function testsForFile(manifest, filePath) {
  const groups = {
    'direct-import': [],
    'dynamic-import': [],
    'mock-reference': [],
    'explicit-file-reference': [],
    'filename-candidate': [],
    'indirect-dependency': []
  }
  const strongTargetsByTest = new Map()
  for (const test of manifest.tests) {
    const strong = []
    for (const evidence of test.evidence) {
      if (evidence.target === filePath) {
        groups[evidence.kind].push({
          path: test.path,
          line: evidence.line,
          relationKind: evidence.relationKind || ''
        })
      }
      if (['direct-import', 'dynamic-import'].includes(evidence.kind)) strong.push(evidence.target)
    }
    strongTargetsByTest.set(test.path, strong)
    if (test.candidateTargets.includes(filePath)) {
      groups['filename-candidate'].push({ path: test.path, line: null, relationKind: 'candidate' })
    }
  }
  // Indirect evidence: test directly imports a source file that transitively imports the target.
  const reverseCache = new Map()
  const dependsOnTarget = (candidate) => {
    if (reverseCache.has(candidate)) return reverseCache.get(candidate)
    if (candidate === filePath) return true
    const visited = new Set([candidate])
    const queue = [candidate]
    while (queue.length > 0) {
      const current = queue.shift()
      for (const edge of manifest.dependencies) {
        if (edge.from !== current) continue
        if (edge.to === filePath) {
          reverseCache.set(candidate, true)
          return true
        }
        if (!visited.has(edge.to)) {
          visited.add(edge.to)
          queue.push(edge.to)
        }
      }
    }
    reverseCache.set(candidate, false)
    return false
  }
  for (const test of manifest.tests) {
    const strong = strongTargetsByTest.get(test.path) || []
    if (strong.includes(filePath)) continue
    const via = strong.find((target) => dependsOnTarget(target))
    if (via)
      groups['indirect-dependency'].push({
        path: test.path,
        via,
        line: null,
        relationKind: 'indirect'
      })
  }
  for (const key of Object.keys(groups)) {
    groups[key].sort((left, right) => compareStrings(left.path, right.path))
  }
  return groups
}

function ipcChannelsForFile(manifest, filePath) {
  return manifest.ipcChannels
    .filter(
      (channel) =>
        channel.definitionFile === filePath ||
        channel.contract?.file === filePath ||
        channel.preloadMethods.some((method) => method.file === filePath) ||
        channel.mainHandlers.some((handler) => handler.file === filePath) ||
        channel.rendererAdapters.includes(filePath) ||
        channel.tests.includes(filePath)
    )
    .map((channel) => ({
      key: channel.key,
      value: channel.value,
      channelType: channel.channelType
    }))
}

function findFeatureGuide(name, definitions) {
  const query = name.toLowerCase()
  const guides = definitions.features || FEATURE_GUIDES
  const matches = guides.filter(
    (guide) =>
      (guide.feature || '').toLowerCase() === query || guide.task.toLowerCase().includes(query)
  )
  if (matches.length === 0) {
    throw new QueryError(
      `No feature guide matches "${name}". Available features: ${guides
        .map((guide) => guide.feature || guide.task)
        .join(', ')}`
    )
  }
  return matches
}

function commandFile(manifest, args, flags) {
  const record = requireFile(manifest, args[0])
  const symbols = fileSymbols(manifest, record.path)
  const imports = directImports(manifest, record.path)
  const dependents = directDependents(manifest, record.path)
  const tests = testsForFile(manifest, record.path)
  const ipc = ipcChannelsForFile(manifest, record.path)
  const result = {
    file: record,
    symbols: {
      public: symbols.filter((symbol) => symbol.exported).slice(0, flags.limit),
      internal: symbols.filter((symbol) => !symbol.exported).slice(0, flags.limit),
      total: symbols.length
    },
    imports: imports.slice(0, flags.limit),
    importCount: imports.length,
    dependents: dependents.slice(0, flags.limit),
    dependentCount: dependents.length,
    tests,
    ipcChannels: ipc
  }
  if (flags.json) return result
  const lines = [
    `File: ${record.path}`,
    `Module: ${record.module}${record.feature ? ` (feature: ${record.feature})` : ''} · Layer: ${record.layer} · Category: ${record.category}`,
    `Description [${record.descriptionEvidence}]: ${record.responsibility}`,
    `Lines: ${record.lines} · Binary: ${record.binary} · Sensitive: ${record.sensitive}`
  ]
  if (symbols.length > 0) {
    lines.push('Symbols:')
    for (const symbol of symbols.slice(0, flags.limit)) {
      const definition =
        symbol.definitionFile || symbol.definitionLine || symbol.definitionName
          ? ` -> ${symbol.definitionFile || symbol.file}:${symbol.definitionLine ?? symbol.line} (${symbol.definitionName || symbol.name})`
          : ''
      lines.push(
        `  - ${symbol.name} (${symbol.kind}) line ${symbol.line}${symbol.exported ? '' : ' [internal]'}${definition}`
      )
    }
    if (symbols.length > flags.limit) lines.push(`  ... +${symbols.length - flags.limit} more`)
  }
  lines.push(`Imports (${imports.length}):`)
  for (const edge of imports.slice(0, flags.limit)) {
    lines.push(`  - ${edge.to} [${edge.kinds.join(', ')}]`)
  }
  if (imports.length > flags.limit) lines.push(`  ... +${imports.length - flags.limit} more`)
  lines.push(`Dependents (${dependents.length}):`)
  for (const edge of dependents.slice(0, flags.limit)) {
    lines.push(`  - ${edge.from} [${edge.kinds.join(', ')}]`)
  }
  if (dependents.length > flags.limit) lines.push(`  ... +${dependents.length - flags.limit} more`)
  lines.push('Tests (evidence groups):')
  for (const [kind, entries] of Object.entries(tests)) {
    if (entries.length === 0) continue
    lines.push(
      `  - ${kind} (${entries.length}): ${entries
        .slice(0, flags.limit)
        .map((entry) => entry.path)
        .join(', ')}`
    )
  }
  if (ipc.length > 0) {
    lines.push(`IPC channels: ${ipc.map((channel) => channel.key).join(', ')}`)
  }
  return lines.join('\n')
}

function commandSymbol(manifest, args, flags) {
  const query = args[0]
  if (!query) throw new QueryError('Usage: symbol <name>')
  const lower = query.toLowerCase()
  let matches = manifest.symbols.filter((symbol) => symbol.name.toLowerCase() === lower)
  if (matches.length === 0) {
    matches = manifest.symbols.filter((symbol) => symbol.name.toLowerCase().includes(lower))
  }
  matches = matches.sort(
    (left, right) =>
      compareStrings(left.name, right.name) ||
      compareStrings(left.file, right.file) ||
      left.line - right.line
  )
  if (matches.length === 0) throw new QueryError(`Symbol not found: ${query}`)
  const limited = matches.slice(0, flags.limit)
  if (flags.json) return { query, matches: limited, total: matches.length }
  return [
    `Symbol matches for "${query}" (${matches.length}):`,
    ...limited.map((symbol) => {
      const definition =
        symbol.definitionFile || symbol.definitionLine || symbol.definitionName
          ? ` -> ${symbol.definitionFile || symbol.file}:${symbol.definitionLine ?? symbol.line} (${symbol.definitionName || symbol.name})`
          : ''
      const definitionText =
        symbol.definitionFile || symbol.definitionLine || symbol.definitionName
          ? ` -> ${symbol.definitionFile || symbol.file}:${symbol.definitionLine ?? symbol.line} (${symbol.definitionName || symbol.name})`
          : ''
      return `- ${symbol.name} [${symbol.kind}${symbol.exported ? ', exported' : ', internal'}] ${symbol.file}:${symbol.line}${definitionText} tags: ${symbol.tags.join(', ') || '—'}`
    })
  ].join('\n')
}

function commandFeature(args, flags) {
  const name = args[0]
  if (!name) throw new QueryError('Usage: feature <name>')
  const guides = findFeatureGuide(name, { features: FEATURE_GUIDES })
  const result = {
    feature: name,
    guides: guides.map((guide) => ({
      task: guide.task,
      feature: guide.feature,
      primary: guide.primary,
      related: guide.related,
      boundaries: guide.boundaries,
      tests: guide.tests,
      constraints: guide.constraints
    }))
  }
  if (flags.json) return result
  const lines = []
  for (const guide of guides) {
    lines.push(`Feature: ${guide.task} (${guide.feature || 'cross-cutting'})`)
    lines.push('Primary:')
    for (const file of guide.primary.slice(0, flags.limit)) lines.push(`  - ${file}`)
    lines.push('Related:')
    for (const file of guide.related.slice(0, flags.limit)) lines.push(`  - ${file}`)
    lines.push('Tests:')
    for (const file of guide.tests.slice(0, flags.limit)) lines.push(`  - ${file}`)
    lines.push('Constraints:')
    for (const constraint of guide.constraints) lines.push(`  - ${constraint}`)
  }
  return lines.join('\n')
}

function commandModule(manifest, args, flags) {
  const name = args[0]
  if (!name) throw new QueryError('Usage: module <id|name>')
  const lower = name.toLowerCase()
  const module = manifest.modules.find(
    (entry) => entry.id.toLowerCase() === lower || entry.name.toLowerCase() === lower
  )
  if (!module) {
    throw new QueryError(
      `Module not found: ${name}. Available: ${manifest.modules.map((entry) => entry.id).join(', ')}`
    )
  }
  const files = manifest.files
    .filter((file) => file.module === module.id)
    .map((file) => file.path)
    .sort(compareStrings)
  const moduleFileSet = new Set(files)
  const symbols = manifest.symbols.filter((symbol) => moduleFileSet.has(symbol.file))
  const result = {
    module,
    fileCount: files.length,
    files: files.slice(0, flags.limit),
    publicSymbols: symbols
      .filter((symbol) => symbol.exported)
      .slice(0, flags.limit)
      .map((symbol) => ({
        name: symbol.name,
        kind: symbol.kind,
        file: symbol.file,
        line: symbol.line
      })),
    totalSymbols: symbols.length
  }
  if (flags.json) return result
  const lines = [
    `Module: ${module.id} — ${module.name} (${module.layer})`,
    `Description: ${module.description}`,
    `Files: ${files.length} · Symbols: ${symbols.length}`,
    `Entry points: ${module.entryPoints.join(', ') || '—'}`,
    `Public API: ${module.publicApi.join(', ') || '—'}`,
    `Depends on: ${module.dependsOn.map((entry) => entry.module).join(', ') || '—'}`,
    `Used by: ${module.usedBy.map((entry) => entry.module).join(', ') || '—'}`,
    'Files:',
    ...files.slice(0, flags.limit).map((file) => `  - ${file}`),
    ...(files.length > flags.limit ? [`  ... +${files.length - flags.limit} more`] : [])
  ]
  return lines.join('\n')
}

function commandImports(manifest, args, flags) {
  const record = requireFile(manifest, args[0])
  const direct = directImports(manifest, record.path)
  const transitive = flags.transitive
    ? transitiveClosure({
        manifest,
        start: record.path,
        direction: 'forward',
        maxDepth: flags.depth
      })
    : null
  const external = manifest.externalImports.filter((entry) => entry.from === record.path)
  const unresolved = manifest.unresolvedImports.filter((entry) => entry.from === record.path)
  const dynamicRuntime = (manifest.dynamicRuntimeImports || []).filter(
    (entry) => entry.from === record.path
  )
  const result = {
    file: record.path,
    direct: direct.slice(0, flags.limit),
    directCount: direct.length,
    ...(transitive
      ? {
          indirect: transitive.indirect.slice(0, flags.limit),
          indirectCount: transitive.indirect.length
        }
      : {}),
    external,
    unresolved,
    dynamicRuntimeImports: dynamicRuntime
  }
  if (flags.json) return result
  const lines = [`Imports for ${record.path} (${direct.length}):`]
  for (const edge of direct.slice(0, flags.limit)) {
    lines.push(`- ${edge.to} [${edge.kinds.join(', ')}]`)
  }
  if (direct.length > flags.limit) lines.push(`... +${direct.length - flags.limit} more`)
  if (transitive) {
    lines.push(`Indirect imports (${transitive.indirect.length}):`)
    for (const entry of transitive.indirect.slice(0, flags.limit)) {
      lines.push(`- ${entry.path} (depth ${entry.depth})`)
    }
  }
  if (external.length > 0) {
    lines.push(`External packages: ${external.map((entry) => entry.package).join(', ')}`)
  }
  if (unresolved.length > 0) {
    lines.push('Unresolved internal imports:')
    for (const entry of unresolved)
      lines.push(`- ${entry.specifier} (line ${entry.line}: ${entry.reason})`)
  }
  if (dynamicRuntime.length > 0) {
    lines.push('Runtime-generated dynamic imports:')
    for (const entry of dynamicRuntime) {
      lines.push(`- line ${entry.line}: ${entry.reason}`)
    }
  }
  return lines.join('\n')
}

function commandDependents(manifest, args, flags) {
  const record = requireFile(manifest, args[0])
  const direct = directDependents(manifest, record.path)
  const transitive = flags.transitive
    ? transitiveClosure({
        manifest,
        start: record.path,
        direction: 'backward',
        maxDepth: flags.depth
      })
    : null
  const tests = testsForFile(manifest, record.path)
  const result = {
    file: record.path,
    direct: direct.slice(0, flags.limit),
    directCount: direct.length,
    ...(transitive
      ? {
          indirect: transitive.indirect.slice(0, flags.limit),
          indirectCount: transitive.indirect.length
        }
      : {}),
    tests
  }
  if (flags.json) return result
  const lines = [`Dependents of ${record.path} (${direct.length}):`]
  for (const edge of direct.slice(0, flags.limit)) {
    lines.push(`- ${edge.from} [${edge.kinds.join(', ')}]`)
  }
  if (direct.length > flags.limit) lines.push(`... +${direct.length - flags.limit} more`)
  if (transitive) {
    lines.push(`Indirect dependents (${transitive.indirect.length}):`)
    for (const entry of transitive.indirect.slice(0, flags.limit)) {
      lines.push(`- ${entry.path} (depth ${entry.depth})`)
    }
  }
  return lines.join('\n')
}

function commandTests(manifest, args, flags) {
  const record = requireFile(manifest, args[0])
  const groups = testsForFile(manifest, record.path)
  const result = { file: record.path, groups }
  if (flags.json) return result
  const lines = [`Test evidence for ${record.path}:`]
  for (const [kind, entries] of Object.entries(groups)) {
    lines.push(`${kind} (${entries.length}):`)
    for (const entry of entries.slice(0, flags.limit)) {
      const detail = entry.line ? ` line ${entry.line}` : ''
      const via = entry.via ? ` via ${entry.via}` : ''
      lines.push(`  - ${entry.path}${detail}${via}`)
    }
    if (entries.length > flags.limit) lines.push(`  ... +${entries.length - flags.limit} more`)
  }
  lines.push(
    'Not: direct/dynamic import davranis testi kaniti degildir; mock ve string referanslari ayri gosterilir.'
  )
  return lines.join('\n')
}

function commandImpact(manifest, args, flags) {
  const record = requireFile(manifest, args[0])
  const forward = directImports(manifest, record.path)
  const backward = directDependents(manifest, record.path)
  const closure = transitiveClosure({
    manifest,
    start: record.path,
    direction: 'backward',
    maxDepth: flags.depth
  })
  const tests = testsForFile(manifest, record.path)
  const ipc = ipcChannelsForFile(manifest, record.path)
  const result = {
    file: record.path,
    module: record.module,
    directImports: forward.slice(0, flags.limit),
    directDependents: backward.slice(0, flags.limit),
    indirectDependents: closure.indirect.slice(0, flags.limit),
    indirectDependentCount: closure.indirect.length,
    tests,
    ipcChannels: ipc
  }
  if (flags.json) return result
  const lines = [
    `Impact for ${record.path} (module: ${record.module})`,
    `Direct imports: ${forward.length} · Direct dependents: ${backward.length} · Indirect dependents: ${closure.indirect.length}`,
    'Direct dependents:',
    ...backward.slice(0, flags.limit).map((edge) => `  - ${edge.from} [${edge.kinds.join(', ')}]`),
    'Indirect dependents:',
    ...closure.indirect
      .slice(0, flags.limit)
      .map((entry) => `  - ${entry.path} (depth ${entry.depth})`),
    'Tests by evidence:',
    ...Object.entries(tests)
      .filter(([, entries]) => entries.length > 0)
      .map(([kind, entries]) => `  - ${kind}: ${entries.length}`),
    `IPC channels: ${ipc.map((channel) => channel.key).join(', ') || '—'}`
  ]
  return lines.join('\n')
}

function commandSearch(manifest, args, flags) {
  const keyword = args[0]
  if (!keyword) throw new QueryError('Usage: search <keyword>')
  const lower = keyword.toLowerCase()
  const files = manifest.files
    .filter(
      (file) =>
        file.path.toLowerCase().includes(lower) ||
        file.responsibility.toLowerCase().includes(lower) ||
        file.module.toLowerCase().includes(lower)
    )
    .slice(0, flags.limit)
    .map((file) => ({ path: file.path, module: file.module, responsibility: file.responsibility }))
  const symbols = manifest.symbols
    .filter(
      (symbol) =>
        symbol.name.toLowerCase().includes(lower) || symbol.tags.some((tag) => tag.includes(lower))
    )
    .slice(0, flags.limit)
    .map((symbol) => ({
      name: symbol.name,
      kind: symbol.kind,
      file: symbol.file,
      line: symbol.line,
      exported: symbol.exported
    }))
  const modules = manifest.modules
    .filter(
      (module) =>
        module.id.toLowerCase().includes(lower) ||
        module.name.toLowerCase().includes(lower) ||
        module.description.toLowerCase().includes(lower)
    )
    .slice(0, flags.limit)
    .map((module) => ({ id: module.id, name: module.name }))
  const features = FEATURE_GUIDES.filter(
    (guide) => guide.task.toLowerCase().includes(lower) || (guide.feature || '').includes(lower)
  )
    .slice(0, flags.limit)
    .map((guide) => ({ task: guide.task, feature: guide.feature }))
  const result = { keyword, files, symbols, modules, features }
  if (flags.json) return result
  const lines = [`Search results for "${keyword}":`]
  if (files.length > 0) {
    lines.push('Files:')
    for (const file of files) lines.push(`  - ${file.path} — ${file.responsibility}`)
  }
  if (symbols.length > 0) {
    lines.push('Symbols:')
    for (const symbol of symbols) {
      lines.push(
        `  - ${symbol.name} (${symbol.kind}${symbol.exported ? '' : ', internal'}) ${symbol.file}:${symbol.line}`
      )
    }
  }
  if (modules.length > 0) lines.push(`Modules: ${modules.map((module) => module.id).join(', ')}`)
  if (features.length > 0)
    lines.push(`Features: ${features.map((feature) => feature.feature || feature.task).join(', ')}`)
  if (files.length + symbols.length + modules.length + features.length === 0) {
    lines.push('Sonuc bulunamadi.')
  }
  return lines.join('\n')
}

function commandIpc(manifest, args, flags) {
  const query = args[0]
  if (!query) throw new QueryError('Usage: ipc <channel-key-or-value>')
  const lower = query.toLowerCase()
  let matches = manifest.ipcChannels.filter(
    (channel) => channel.key.toLowerCase() === lower || channel.value.toLowerCase() === lower
  )
  if (matches.length === 0) {
    matches = manifest.ipcChannels.filter(
      (channel) =>
        channel.key.toLowerCase().includes(lower) || channel.value.toLowerCase().includes(lower)
    )
  }
  if (matches.length === 0) throw new QueryError(`IPC channel not found: ${query}`)
  const limited = matches.slice(0, flags.limit)
  if (flags.json) return { query, channels: limited, total: matches.length }
  const lines = []
  for (const channel of limited) {
    lines.push(
      `${channel.key} = ${channel.value} [${channel.channelType}] (${channel.definitionFile}:${channel.line})`
    )
    lines.push(
      `  Contract: ${channel.contract ? `${channel.contract.file}:${channel.contract.line} (${channel.contract.type})` : '—'}`
    )
    lines.push(
      `  Preload: ${
        channel.preloadMethods.length > 0
          ? channel.preloadMethods.map((method) => `${method.method} (${method.mode})`).join(', ')
          : '—'
      }`
    )
    lines.push(
      `  Main handlers: ${
        channel.mainHandlers.length > 0
          ? channel.mainHandlers
              .map((handler) => `${handler.file}:${handler.line} ${handler.symbol || ''}`.trim())
              .join(', ')
          : '—'
      }`
    )
    lines.push(`  Renderer adapters: ${channel.rendererAdapters.join(', ') || '—'}`)
    lines.push(`  Tests: ${channel.tests.join(', ') || '—'}`)
  }
  if (matches.length > flags.limit) lines.push(`... +${matches.length - flags.limit} more`)
  return lines.join('\n')
}

function commandStats(manifest, flags) {
  if (flags.json) {
    return {
      schemaVersion: manifest.schemaVersion,
      generatorVersion: manifest.generatorVersion,
      generatedAt: manifest.generatedAt,
      sourceCommit: manifest.sourceCommit,
      sourceHash: manifest.sourceHash,
      stats: manifest.stats,
      ipcTypeCounts: manifest.ipcChannels.reduce((counts, channel) => {
        counts[channel.channelType] = (counts[channel.channelType] || 0) + 1
        return counts
      }, {})
    }
  }
  const stats = manifest.stats
  return [
    `Schema: ${manifest.schemaVersion} · Generator: ${manifest.generatorVersion} · generatedAt: ${manifest.generatedAt}`,
    `Source hash: ${manifest.sourceHash}`,
    `Files: ${stats.files} · Symbols: ${stats.symbols} (public ${stats.publicSymbols} / internal ${stats.internalSymbols})`,
    `Modules: ${stats.modules} · Dependencies: ${stats.dependencies} edges / ${stats.dependencyRelations} relations`,
    `Tests: ${stats.tests} · Evidence: ${JSON.stringify(stats.testEvidence)} · Candidates: ${stats.candidateTestTargets}`,
    `IPC channels: ${stats.ipcChannels} · Unresolved imports: ${stats.unresolvedImports} · Dynamic runtime imports: ${stats.dynamicRuntimeImports || 0} · External imports: ${stats.externalImports} · Unsupported symbols: ${stats.unsupportedSymbols}`,
    `Description evidence: ${JSON.stringify(stats.descriptionEvidence)}`
  ].join('\n')
}

export function queryManifest(manifest, argv, options = {}) {
  try {
    const { flags, positional } = parseQueryArgs(argv)
    if (flags.help) {
      return {
        exitCode: 0,
        output: `Usage: node agent-context/scripts/query.mjs <${COMMANDS.join('|')}> [argument] [--json] [--limit N] [--transitive] [--depth N]\n`
      }
    }
    const [command, ...args] = positional
    if (!command) throw new QueryError(`Missing command. Available: ${COMMANDS.join(', ')}`)
    if (!COMMANDS.includes(command)) {
      throw new QueryError(`Unknown command "${command}". Available: ${COMMANDS.join(', ')}`)
    }
    let result
    switch (command) {
      case 'file':
        result = commandFile(manifest, args, flags)
        break
      case 'symbol':
        result = commandSymbol(manifest, args, flags)
        break
      case 'feature':
        result = commandFeature(args, flags)
        break
      case 'module':
        result = commandModule(manifest, args, flags)
        break
      case 'imports':
        result = commandImports(manifest, args, flags)
        break
      case 'dependents':
        result = commandDependents(manifest, args, flags)
        break
      case 'tests':
        result = commandTests(manifest, args, flags)
        break
      case 'impact':
        result = commandImpact(manifest, args, flags)
        break
      case 'search':
        result = commandSearch(manifest, args, flags)
        break
      case 'ipc':
        result = commandIpc(manifest, args, flags)
        break
      case 'stats':
        result = commandStats(manifest, flags)
        break
      default:
        throw new QueryError(`Unhandled command: ${command}`)
    }
    const output = flags.json ? `${JSON.stringify(result, null, 2)}\n` : `${result}\n`
    return { exitCode: 0, output }
  } catch (error) {
    return { exitCode: 1, error: error.message, output: '' }
  }
}

function loadManifestFromDisk(contextDir) {
  const target = path.join(contextDir, 'manifest.json')
  if (!existsSync(target)) {
    throw new Error(`manifest.json not found at ${target}. Run npm run agent:generate first.`)
  }
  return JSON.parse(readFileSync(target, 'utf8'))
}

async function main() {
  try {
    const manifest = loadManifestFromDisk(CONTEXT_DIR)
    const result = queryManifest(manifest, process.argv.slice(2))
    if (result.exitCode !== 0) {
      process.stderr.write(`[agent-context:query] ${result.error}\n`)
      process.exitCode = result.exitCode
      return
    }
    process.stdout.write(result.output)
  } catch (error) {
    process.stderr.write(`[agent-context:query] ${error.message}\n`)
    process.exitCode = 1
  }
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (entry === fileURLToPath(import.meta.url)) {
  await main()
}

export { COMMANDS, ROOT }
