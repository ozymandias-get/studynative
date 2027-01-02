import { Worker } from 'node:worker_threads'

import crypto from 'crypto'
import type { Dirent } from 'fs'
import { promises as fs } from 'fs'
import path from 'path'

import { getErrorMessage } from '../../core/coreHelpers.js'
import { ExtensionInstallError, type ExtensionInstallFailure } from './extensionInstallError.js'
import { deriveExtensionIdFromKey } from './nativeMessagingOrigin.js'

/** The manifest format Chrome needs for an unpacked MV3 extension. */
const SUPPORTED_MANIFEST_VERSION = 3

/** The file types that must be text, not binary garbage. */
const TEXT_EXTENSIONS = new Set(['.js', '.html', '.json', '.css'])

/** A JavaScript file above this size is not compiled for a syntax check. */
const MAX_SYNTAX_CHECK_BYTES = 2 * 1024 * 1024

const SYNTAX_CHECK_WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads')
const vm = require('node:vm')
let result = { ok: true }
for (const script of workerData) {
  try {
    new vm.Script(script.source, { filename: script.filename })
  } catch (error) {
    result = {
      ok: false,
      filename: script.filename,
      message: error instanceof Error ? error.message : String(error)
    }
    break
  }
}
parentPort.postMessage(result)
`

interface ScriptSyntaxCandidate {
  filename: string
  source: string
}

interface ScriptSyntaxResult {
  ok?: unknown
  filename?: unknown
  message?: unknown
}

/** Compiles the scripts off the main thread, returning the first syntax error. */
function checkJavaScriptSyntax(scripts: ScriptSyntaxCandidate[]): Promise<void> {
  if (scripts.length === 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const worker = new Worker(SYNTAX_CHECK_WORKER_SOURCE, {
      eval: true,
      workerData: scripts
    })
    let isSettled = false
    const finish = (error?: ExtensionInstallError): void => {
      if (isSettled) return
      isSettled = true
      void worker.terminate().catch(() => undefined)
      if (error) reject(error)
      else resolve()
    }
    worker.once('message', (message: unknown) => {
      if (typeof message !== 'object' || message === null) {
        finish()
        return
      }
      const result = message as ScriptSyntaxResult
      if (result.ok === true) {
        finish()
        return
      }
      const filename = typeof result.filename === 'string' ? result.filename : 'script'
      const reason = typeof result.message === 'string' ? result.message : 'unknown error'
      finish(
        new ExtensionInstallError(
          'invalid_manifest',
          `The extension script "${filename}" is not valid JavaScript: ${reason}`
        )
      )
    })
    worker.once('error', (error) => {
      finish(
        new ExtensionInstallError(
          'invalid_manifest',
          `The extension script could not be validated: ${getErrorMessage(error)}`
        )
      )
    })
    worker.once('exit', (code) => {
      if (isSettled) return
      if (code === 0) finish()
      else {
        finish(
          new ExtensionInstallError(
            'invalid_manifest',
            `The extension script validation stopped with exit code ${code}`
          )
        )
      }
    })
  })
}

/** The manifest fields the installer reads. */
interface ExtensionManifest {
  manifest_version?: unknown
  version?: unknown
  key?: unknown
  background?: { service_worker?: unknown }
  action?: { default_popup?: unknown }
  side_panel?: { default_path?: unknown }
  icons?: Record<string, unknown>
}

/**
 * The page Chrome shows for the toolbar button, in either form.
 *
 * A popup and a side panel are mutually exclusive in Chrome, so a manifest
 * names one of them. The installer accepts both.
 */
function extensionPagePath(manifest: ExtensionManifest): string | null {
  if (typeof manifest.action?.default_popup === 'string') return manifest.action.default_popup
  if (typeof manifest.side_panel?.default_path === 'string') return manifest.side_panel.default_path
  return null
}

/** What one inspected folder contains. */
export interface InspectedBundle {
  manifest: ExtensionManifest
  version: string
  /** A deterministic hash over every file path and its content. */
  fingerprint: string
}

/**
 * A manifest path that stays inside the extension folder, or null.
 *
 * Chrome names every asset with a forward-slash path relative to the manifest.
 * An absolute path, a drive letter, a backslash or a `..` segment would let the
 * bundle point outside its own folder, so each is refused before any file is
 * read.
 */
function normalizeBundlePath(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return null
  if (raw.includes('\0') || raw.includes('\\')) return null
  if (path.posix.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw)) return null
  const segments = raw.split('/')
  if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) {
    return null
  }
  return segments.join('/')
}

/**
 * Reads, validates and fingerprints a folder.
 *
 * Every file is a regular file inside the folder: a symbolic link, a device
 * or a manifest path that escapes the root is refused. The fingerprint
 * covers the path and the bytes of every file, so a changed `background.js`
 * is detected even when the app and manifest versions are unchanged.
 *
 * `overrides` replaces the bytes of named files without writing them, so an
 * in-memory manifest or script takes part in the fingerprint and in the key
 * check exactly like a file on disk. Both environments inspect the same
 * unified extension manifest and pinned key.
 */
export async function inspectExtensionBundle(
  directory: string,
  missingFailure: ExtensionInstallFailure,
  expectedExtensionId: string,
  overrides: Readonly<Record<string, string>> = {}
): Promise<InspectedBundle> {
  const manifest = await readManifest(
    directory,
    missingFailure,
    expectedExtensionId,
    overrides['manifest.json']
  )
  const files = await collectFiles(directory, missingFailure)

  for (const raw of manifestFiles(manifest)) {
    const normalized = normalizeBundlePath(raw)
    if (!normalized) {
      throw new ExtensionInstallError(
        'invalid_manifest',
        `The extension manifest names an unsafe path: ${String(raw)}`
      )
    }
    if (!files.has(normalized)) {
      throw new ExtensionInstallError(
        missingFailure,
        `The extension file "${normalized}" is missing in ${directory}`
      )
    }
  }

  const digest = crypto.createHash('sha256')
  const scriptsToCheck: ScriptSyntaxCandidate[] = []
  for (const relative of [...files].sort()) {
    const fullPath = path.join(directory, ...relative.split('/'))
    let bytes: Buffer
    const override = overrides[relative]
    try {
      if (override !== undefined) {
        bytes = Buffer.from(override, 'utf-8')
      } else {
        const stat = await fs.lstat(fullPath)
        if (!stat.isFile() || stat.isSymbolicLink()) {
          throw new Error('not a regular file')
        }
        bytes = await fs.readFile(fullPath)
      }
    } catch (error) {
      throw new ExtensionInstallError(
        missingFailure,
        `The extension file "${relative}" could not be read: ${getErrorMessage(error)}`
      )
    }
    if (bytes.length === 0) {
      throw new ExtensionInstallError(
        'invalid_manifest',
        `The extension file "${relative}" is empty`
      )
    }
    const extension = path.posix.extname(relative).toLowerCase()
    if (TEXT_EXTENSIONS.has(extension) && bytes.includes(0)) {
      throw new ExtensionInstallError(
        'invalid_manifest',
        `The extension file "${relative}" is not text`
      )
    }
    if (extension === '.js' && bytes.length <= MAX_SYNTAX_CHECK_BYTES) {
      // Compiles the script without running it; a truncated copy or a
      // corrupted bundle fails instead of inside Chrome. The compilation runs
      // on a worker so a large bundle cannot freeze the main process.
      scriptsToCheck.push({ filename: relative, source: bytes.toString('utf-8') })
    }
    digest.update(relative)
    digest.update('\0')
    digest.update(String(bytes.length))
    digest.update('\0')
    digest.update(bytes)
  }

  await checkJavaScriptSyntax(scriptsToCheck)

  return {
    manifest,
    version: manifest.version as string,
    fingerprint: digest.digest('hex')
  }
}

/** Every regular file below `directory`, as normalized relative paths. */
async function collectFiles(
  directory: string,
  failure: ExtensionInstallFailure
): Promise<Set<string>> {
  const files = new Set<string>()
  const walk = async (current: string): Promise<void> => {
    let entries: Dirent[]
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch (error) {
      throw new ExtensionInstallError(
        failure,
        `The extension folder "${current}" could not be read: ${getErrorMessage(error)}`
      )
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name)
      if (entry.isSymbolicLink()) {
        throw new ExtensionInstallError(
          'invalid_manifest',
          `The extension contains a symbolic link: ${fullPath}`
        )
      }
      if (entry.isDirectory()) {
        await walk(fullPath)
        continue
      }
      if (!entry.isFile()) {
        throw new ExtensionInstallError(
          'invalid_manifest',
          `The extension contains an unsupported entry: ${fullPath}`
        )
      }
      files.add(path.relative(directory, fullPath).split(path.sep).join('/'))
    }
  }
  await walk(directory)
  return files
}

/**
 * Reads and checks the manifest of the bundle.
 *
 * The key is required: it pins the extension id the bridge's origin
 * allowlist accepts. An unpacked copy without it would load under another id
 * and could never pair. The expected id is the one of the build being
 * prepared, so a development manifest can never be written over the release
 * folder (or the other way round).
 */
async function readManifest(
  directory: string,
  missingFailure: ExtensionInstallFailure,
  expectedExtensionId: string,
  overrideText?: string
): Promise<ExtensionManifest> {
  const manifestPath = path.join(directory, 'manifest.json')
  let raw: string
  if (overrideText !== undefined) {
    raw = overrideText
  } else {
    try {
      raw = await fs.readFile(manifestPath, 'utf-8')
    } catch {
      throw new ExtensionInstallError(
        missingFailure,
        `The bundled extension is missing at ${directory}`
      )
    }
  }

  let parsed: ExtensionManifest
  try {
    parsed = JSON.parse(raw) as ExtensionManifest
  } catch {
    throw new ExtensionInstallError('invalid_manifest', 'The extension manifest is not JSON')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new ExtensionInstallError('invalid_manifest', 'The extension manifest is empty')
  }
  if (parsed.manifest_version !== SUPPORTED_MANIFEST_VERSION) {
    throw new ExtensionInstallError('invalid_manifest', 'The extension is not a Manifest V3 one')
  }
  if (typeof parsed.version !== 'string' || parsed.version.trim().length === 0) {
    throw new ExtensionInstallError('invalid_manifest', 'The extension has no version')
  }
  if (typeof parsed.key !== 'string' || parsed.key.length === 0) {
    throw new ExtensionInstallError('invalid_manifest', 'The extension has no pinned key')
  }
  // A changed key would make Chrome load the folder under another id, which
  // the bridge's origin allowlist rejects. Fail here instead of leaving the
  // user with an extension that can never connect.
  if (deriveExtensionIdFromKey(parsed.key) !== expectedExtensionId) {
    throw new ExtensionInstallError(
      'invalid_manifest',
      'The extension key does not belong to this app'
    )
  }
  if (
    typeof parsed.background?.service_worker !== 'string' ||
    extensionPagePath(parsed) === null ||
    !parsed.icons ||
    typeof parsed.icons !== 'object'
  ) {
    throw new ExtensionInstallError('invalid_manifest', 'The extension manifest is incomplete')
  }
  return parsed
}

/** The files the manifest names, relative to the extension folder. */
function manifestFiles(manifest: ExtensionManifest): string[] {
  const files = new Set<string>(['manifest.json'])
  const worker = manifest.background?.service_worker
  const page = extensionPagePath(manifest)
  if (typeof worker === 'string') files.add(worker)
  if (page) {
    files.add(page)
    // The page's script sits next to it and is not named by the manifest.
    if (page.endsWith('.html')) files.add(`${page.slice(0, -'.html'.length)}.js`)
  }
  for (const icon of Object.values(manifest.icons ?? {})) {
    if (typeof icon === 'string') files.add(icon)
  }
  return [...files]
}
