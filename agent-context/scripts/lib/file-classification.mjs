/**
 * File classification and evidence-backed file descriptions.
 *
 * Evidence levels:
 * - verified: hand-checked description in definitions/descriptions.mjs
 * - source-documentation: leading module comment from the file itself
 * - structural: derived from the file's location or verified AST structure
 * - unverified: no reliable description available
 */
import path from 'node:path'

import ts from 'typescript'

import { VERIFIED_FILE_DESCRIPTIONS } from '../definitions/descriptions.mjs'
import { isSensitivePath, METADATA_ONLY_FILES } from './config.mjs'
import { firstSentence, sanitizeText, uniqueSorted } from './util.mjs'

function uniqueNames(names) {
  return uniqueSorted(names)
}

export const DESCRIPTION_EVIDENCE = {
  VERIFIED: 'verified',
  SOURCE_DOCUMENTATION: 'source-documentation',
  STRUCTURAL: 'structural',
  UNVERIFIED: 'unverified'
}

const TEST_FILE_PATTERN = /(^|\/)(__tests__\/|[^/]+\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$)/
const TEST_SUITE_PATTERN = /\/[^/]+\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/

const HANDLER_MODULE_MAP = {
  ai: 'electron-feature-ai',
  'ai-view': 'electron-feature-ai-view',
  automation: 'electron-feature-automation',
  'native-messaging': 'electron-feature-native-messaging',
  'web-session': 'electron-feature-web-session',
  pdf: 'electron-feature-pdf',
  screenshot: 'electron-feature-screenshot',
  settings: 'electron-feature-settings',
  'shell-open': 'electron-feature-shell-open',
  'toast-overlay': 'electron-feature-toast-overlay'
}

export function isTestFile(file) {
  return TEST_FILE_PATTERN.test(file)
}

export function isTestSuiteFile(file) {
  return TEST_SUITE_PATTERN.test(file)
}

export function isCodeFile(file) {
  return /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(file)
}

export function isIndexableCode(file) {
  return isCodeFile(file) && !isTestFile(file)
}

export function isTypeScriptCode(file) {
  return /\.(ts|tsx|mts|cts)$/.test(file)
}

export function isBinaryFile(file) {
  return /\.(png|ico|jpg|jpeg|gif|webp|bmp|icns|woff2?|ttf|otf|eot|zip|pdf)$/i.test(file)
}

export function isAssetExtension(extension) {
  return [
    '.css',
    '.svg',
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.webp',
    '.ico',
    '.woff',
    '.woff2',
    '.ttf',
    '.otf',
    '.json',
    '.txt'
  ].includes(extension.toLowerCase())
}

export function scriptKindFor(file) {
  const extension = path.extname(file).toLowerCase()
  if (extension === '.tsx') return ts.ScriptKind.TSX
  if (extension === '.jsx') return ts.ScriptKind.JSX
  if (extension === '.js' || extension === '.mjs' || extension === '.cjs') return ts.ScriptKind.JS
  if (extension === '.json') return ts.ScriptKind.JSON
  return ts.ScriptKind.TS
}

export function classifyFile(file) {
  const extension = path.extname(file).toLowerCase()
  const binary = isBinaryFile(file)
  const sensitive = isSensitivePath(file)
  const metadataOnly = METADATA_ONLY_FILES.has(file)
  let category = 'Configuration'
  let layer = 'config'
  let module = 'project-config'
  let feature = ''

  if (isTestFile(file)) {
    category = 'Tests'
    layer = 'test'
    if (file.startsWith('electron/__tests__/')) {
      module = 'electron-tests'
      const match = file.match(/^electron\/__tests__\/features\/([^/]+)\//)
      if (match) feature = match[1]
    } else {
      module = 'renderer-tests'
      const match = file.match(/^src\/__tests__\/features\/([^/]+)\//)
      if (match) feature = match[1]
    }
  } else if (file.startsWith('electron/preload/')) {
    category = 'Electron preload'
    layer = 'electron-preload'
    module = 'electron-preload'
  } else if (file.startsWith('electron/app/')) {
    category = 'Electron main process'
    layer = 'electron-main'
    module = 'electron-app'
  } else if (file.startsWith('electron/core/')) {
    category = 'Electron main process'
    layer = 'electron-main'
    module = 'electron-core'
  } else if (file.startsWith('electron/features/')) {
    category = 'Electron main process'
    layer = 'electron-main'
    const match = file.match(/^electron\/features\/([^/]+)\//)
    module = match ? HANDLER_MODULE_MAP[match[1]] || 'electron-core' : 'electron-core'
    if (match && ['ai', 'automation'].includes(match[1])) feature = 'ai'
    if (match && ['pdf', 'screenshot', 'settings'].includes(match[1])) feature = match[1]
  } else if (file.startsWith('shared/')) {
    category = 'Shared contracts'
    layer = 'shared-core'
    module = 'shared-contracts'
  } else if (file.startsWith('src/features/')) {
    category = 'Production source'
    const match = file.match(/^src\/features\/([^/]+)\//)
    feature = match ? match[1] : ''
    layer = 'renderer-feature'
    module = feature ? `feature-${feature}` : 'feature-pdf'
  } else if (file.startsWith('src/app/')) {
    category = 'Renderer'
    layer = 'renderer-app'
    module = 'app-shell'
  } else if (file.startsWith('src/shared/')) {
    category = 'Renderer'
    layer = 'renderer-shared'
    module = 'renderer-shared'
  } else if (file.startsWith('src/platform/')) {
    category = 'Renderer'
    layer = 'renderer-platform'
    module = 'platform-bridge'
  } else if (file.startsWith('extensions/')) {
    category = 'Browser extensions'
    layer = 'extension'
    module = 'chrome-extension'
  } else if (file.startsWith('scripts/')) {
    category = 'Scripts'
    layer = 'tooling'
    module = 'tooling-scripts'
  } else if (
    file.startsWith('docs/') ||
    ['README.md', 'README_TR.md', 'DESIGN.md', 'LICENSE'].includes(file)
  ) {
    category = extension === '.png' ? 'Assets' : 'Documentation'
    layer = 'docs'
    module = 'documentation'
  } else if (file.startsWith('resources/') || /\.(png|ico|jpg|jpeg|svg|gif|webp)$/i.test(file)) {
    category = 'Assets'
    layer = 'assets'
    module = 'project-config'
  } else if (file.startsWith('src/')) {
    category = 'Renderer'
    layer = 'renderer-shared'
    module = 'renderer-shared'
  }
  if (category === 'Documentation' && file.startsWith('docs/screenshots/')) {
    category = 'Assets'
  }

  return {
    extension: extension.replace('.', '') || 'none',
    binary,
    sensitive,
    metadataOnly,
    category,
    layer,
    module,
    feature
  }
}

function cleanComment(raw) {
  return raw
    .replace(/^\/\*+/, '')
    .replace(/\*+\/$/, '')
    .replace(/^\/\//, '')
    .split('\n')
    .map((line) => line.replace(/^\s*\*? ?/, '').trim())
    .filter((line) => line.length > 0)
    .filter((line) => !/^@\w/.test(line))
    .join(' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
}

/** Only a true leading module comment is treated as source documentation. */
export function extractLeadingModuleComment(sourceFile, text) {
  const normalized = text.replace(/^#![^\n]*\n/, '')
  const offset = text.length - normalized.length
  const ranges = ts.getLeadingCommentRanges(normalized, 0)
  if (!ranges) return ''
  for (const range of ranges) {
    if (offset > 0 && range.end <= offset) continue
    const raw = text.slice(range.pos, range.end)
    const cleaned = cleanComment(raw)
    if (cleaned.length < 16) continue
    if (/^(eslint|@ts-|prettier-ignore|istanbul|TODO|FIXME)/i.test(cleaned)) continue
    return sanitizeText(cleaned, 170)
  }
  return ''
}

function extractFirstLineComment(text) {
  for (const line of text.split('\n').slice(0, 12)) {
    const match = line.match(/^\s*\/\/\s*(.+)$/)
    if (match && match[1].trim().length > 12) return sanitizeText(match[1].trim(), 150)
    const block = line.match(/^\s*\/\*\s*(.+?)\s*\*\/\s*$/)
    if (block && block[1].trim().length > 12) return sanitizeText(block[1].trim(), 150)
    if (/^\s*[#*]/.test(line)) continue
    if (line.trim().length > 0) break
  }
  return ''
}

export function describeFile(file, info, context) {
  const classification = info.classification || classifyFile(file)
  const { sourceFile, text, testInfo, symbols, definitionHints } = info

  if (classification.sensitive || classification.metadataOnly) {
    return {
      responsibility:
        file === '.env.example'
          ? 'Example environment variable placeholders (content intentionally not indexed)'
          : 'Sensitive configuration or local data file (content intentionally not indexed)',
      evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
    }
  }
  if (classification.binary) {
    return {
      responsibility:
        VERIFIED_FILE_DESCRIPTIONS[file] ||
        `Binary asset (${classification.extension || 'file'}, metadata only)`,
      evidence: VERIFIED_FILE_DESCRIPTIONS[file]
        ? DESCRIPTION_EVIDENCE.VERIFIED
        : DESCRIPTION_EVIDENCE.STRUCTURAL
    }
  }
  if (VERIFIED_FILE_DESCRIPTIONS[file]) {
    return {
      responsibility: sanitizeText(VERIFIED_FILE_DESCRIPTIONS[file], 170),
      evidence: DESCRIPTION_EVIDENCE.VERIFIED
    }
  }
  if (file.startsWith('src/shared/i18n/locales/')) {
    const match = file.match(/locales\/(en|tr)\/(.+)\.json$/)
    if (match) {
      return {
        responsibility: `${match[1] === 'tr' ? 'Turkish' : 'English'} translation catalog: ${match[2]}`,
        evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
      }
    }
  }
  if (file.endsWith('.css')) {
    return {
      responsibility: `Stylesheet: ${path.posix.basename(file)}`,
      evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
    }
  }
  if (file.endsWith('.md')) {
    const title = text
      .split('\n')
      .find((line) => line.startsWith('# '))
      ?.replace(/^#\s+/, '')
      .trim()
    if (title) {
      return {
        responsibility: sanitizeText(`Documentation: ${title}`, 140),
        evidence: DESCRIPTION_EVIDENCE.SOURCE_DOCUMENTATION
      }
    }
  }
  if (isTestFile(file)) {
    if (!isTestSuiteFile(file)) {
      return {
        responsibility:
          file === 'src/__tests__/setup.ts'
            ? 'Vitest shared setup file (jsdom matchers and global test mocks)'
            : 'Test helper or harness (not a Vitest test suite)',
        evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
      }
    }
    const evidenceCount = testInfo ? testInfo.evidence.length : 0
    const title = testInfo && testInfo.title ? sanitizeText(testInfo.title, 110) : ''
    return {
      responsibility: title
        ? `Test suite: ${title} (${evidenceCount} evidence target(s))`
        : `Vitest test suite (${evidenceCount} evidence target(s))`,
      evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
    }
  }
  if (sourceFile) {
    const comment = extractLeadingModuleComment(sourceFile, text)
    if (comment) {
      return { responsibility: comment, evidence: DESCRIPTION_EVIDENCE.SOURCE_DOCUMENTATION }
    }
  }
  if (file.endsWith('.json') || file.endsWith('.jsonc')) {
    const comment = extractFirstLineComment(text)
    if (comment)
      return { responsibility: comment, evidence: DESCRIPTION_EVIDENCE.SOURCE_DOCUMENTATION }
    return { responsibility: 'unverified', evidence: DESCRIPTION_EVIDENCE.UNVERIFIED }
  }
  if (
    file.endsWith('.yml') ||
    file.endsWith('.yaml') ||
    file.endsWith('.nsh') ||
    file.endsWith('.patch')
  ) {
    const comment = extractFirstLineComment(text)
    if (comment)
      return { responsibility: comment, evidence: DESCRIPTION_EVIDENCE.SOURCE_DOCUMENTATION }
    return { responsibility: 'unverified', evidence: DESCRIPTION_EVIDENCE.UNVERIFIED }
  }
  if (symbols && symbols.length > 0) {
    const exported = symbols.filter((symbol) => symbol.exported && symbol.kind !== 'Method')
    if (/(^|\/)index\.(ts|tsx|js|mjs|cjs)$/.test(file) && exported.length > 0) {
      return {
        responsibility: `Barrel/module entry re-exporting or exporting ${exported.length} symbol(s)`,
        evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
      }
    }
    const handlers = exported.filter((symbol) => /^register.*Handlers$/.test(symbol.name))
    if (handlers.length > 0) {
      const names = handlers
        .slice(0, 3)
        .map((handler) => handler.name)
        .join(', ')
      return {
        responsibility: `Main-process IPC handler registration (${names})`,
        evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
      }
    }
    const reExports = exported.filter((symbol) =>
      [
        'ReExport',
        'TypeReExport',
        'StarReExport',
        'TypeStarReExport',
        'NamespaceReExport'
      ].includes(symbol.kind)
    )
    if (reExports.length > 0 && reExports.length === exported.length) {
      return {
        responsibility: `Module re-exporting ${exported.length} public symbol(s) from other modules`,
        evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
      }
    }
    if (exported.length > 0) {
      const groups = [
        ['hooks', ['Hook']],
        ['components', ['Component', 'Provider']],
        ['stores', ['Store']],
        ['contexts', ['Context']],
        ['functions', ['Function', 'Service', 'Handler']],
        ['constants', ['Constant']],
        ['types', ['Interface', 'Type', 'Enum', 'TypeReExport']],
        ['reexports', ['ReExport', 'StarReExport', 'TypeStarReExport', 'NamespaceReExport']],
        ['default export', ['DefaultExport']]
      ]
      const parts = []
      for (const [label, kinds] of groups) {
        const names = uniqueNames(
          exported.filter((symbol) => kinds.includes(symbol.kind)).map((symbol) => symbol.name)
        )
        if (names.length === 0) continue
        parts.push(`${label} (${names.slice(0, 4).join(', ')}${names.length > 4 ? ', …' : ''})`)
      }
      if (parts.length > 0) {
        return {
          responsibility: `Structural summary — exports ${parts.join('; ')}`,
          evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
        }
      }
    }
    const internal = symbols.filter((symbol) => !symbol.exported && symbol.kind !== 'Method')
    if (internal.length > 0) {
      const names = uniqueNames(internal.map((symbol) => symbol.name)).slice(0, 5)
      return {
        responsibility: `No public exports; internal top-level helpers (${names.join(', ')})`,
        evidence: DESCRIPTION_EVIDENCE.STRUCTURAL
      }
    }
  }
  if (definitionHints && definitionHints[file]) {
    return { responsibility: definitionHints[file], evidence: DESCRIPTION_EVIDENCE.STRUCTURAL }
  }
  return { responsibility: 'unverified', evidence: DESCRIPTION_EVIDENCE.UNVERIFIED }
}

export function describeSourceFile(file, text) {
  const sourceFile = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(file)
  )
  const comment = extractLeadingModuleComment(sourceFile, text)
  const clean = firstSentence(comment, 150)
  if (clean) return { responsibility: clean, evidence: DESCRIPTION_EVIDENCE.SOURCE_DOCUMENTATION }
  return null
}
