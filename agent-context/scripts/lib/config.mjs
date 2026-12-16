/**
 * Shared constants and policies for the agent-context tooling.
 *
 * Context and script locations are derived from this module's own path, never
 * from the caller's working directory.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url))
export const SCRIPTS_DIR = path.resolve(LIB_DIR, '..')
export const CONTEXT_DIR = path.resolve(SCRIPTS_DIR, '..')
export const ROOT = path.resolve(CONTEXT_DIR, '..')

export const GENERATOR_VERSION = '2.0.0'
export const SCHEMA_VERSION = 2

export const DEFAULT_MODE = 'tracked'
export const VALID_MODES = ['working-tree', 'tracked']

export const EXCLUDED_PREFIXES = [
  'node_modules/',
  'dist/',
  'dist-electron/',
  'release/',
  'coverage/',
  '.cache/',
  'reports/',
  'artifacts/',
  'agent-context/'
]

export const EXCLUDED_FILES = new Set(['AGENTS.md'])

/**
 * Explicit policy for files whose content must never be read into the index.
 * Matching tracked files may still appear as metadata-only records so the
 * inventory stays complete, but their bytes, lines and comments are ignored.
 */
export const SENSITIVE_PATH_PATTERNS = [
  /(^|\/)\.env(?:\..+)?$/,
  /(^|\/)\.npmrc$/,
  /(^|\/)\.pypirc$/,
  /(^|\/)\.git-credentials$/,
  /(^|\/)(?:credentials?|secrets?)(?:\.[^/]+)?$/i,
  /(^|\/)id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?$/i,
  /\.(?:pem|key|p12|pfx|keystore|jks)$/i,
  /(^|\/)(?:cookies?(?:\.sqlite)?|app_settings\.json|site-sessions\.json|bridge-profiles\.json|pdf-allowlist\.json)$/i,
  /\.(?:sqlite3?|db)$/i
]

/** Files in this list are metadata-only even when they are public examples. */
export const METADATA_ONLY_FILES = new Set(['.env.example'])

export const GENERATED_DOC_FILES = [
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

export function normalizeMode(value) {
  if (!value) return DEFAULT_MODE
  if (!VALID_MODES.includes(value)) {
    throw new Error(`Unsupported discovery mode "${value}". Use one of: ${VALID_MODES.join(', ')}`)
  }
  return value
}

export function isSensitivePath(file) {
  return (
    METADATA_ONLY_FILES.has(file) || SENSITIVE_PATH_PATTERNS.some((pattern) => pattern.test(file))
  )
}

export function isExcludedPath(file) {
  if (EXCLUDED_FILES.has(file)) return true
  return EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix))
}
