/**
 * Repository path safety: symlink/junction checks, traversal rejection and
 * atomic output writes shared by generator, validator and query tooling.
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'

export class PathSafetyError extends Error {
  constructor(message) {
    super(message)
    this.name = 'PathSafetyError'
  }
}

function isInsideRoot(rootAbsolute, candidateAbsolute) {
  const relativePath = path.relative(rootAbsolute, candidateAbsolute)
  if (!relativePath) return true
  if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`)) return false
  return !path.isAbsolute(relativePath)
}

function canonicalForCompare(value) {
  const resolved = path.resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

/**
 * Normalize and validate a repository-relative path before touching disk.
 * Rejects absolute paths, drive letters, NUL bytes, empty segments, "." / ".."
 * segments, backslashes and paths that resolve outside the repository.
 */
export function normalizeRepoRelative(input) {
  if (typeof input !== 'string' || input.length === 0) {
    throw new PathSafetyError('Path must be a non-empty string')
  }
  if (input.includes('\0')) throw new PathSafetyError('Path contains a NUL byte')
  if (input.includes('\\')) throw new PathSafetyError(`Path must use forward slashes: ${input}`)
  if (path.posix.isAbsolute(input) || path.isAbsolute(input)) {
    throw new PathSafetyError(`Absolute paths are not allowed: ${input}`)
  }
  if (/^[A-Za-z]:/.test(input)) {
    throw new PathSafetyError(`Drive-prefixed paths are not allowed: ${input}`)
  }
  const segments = input.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new PathSafetyError(`Path contains empty or traversal segments: ${input}`)
  }
  return input
}

function assertRoot(root) {
  const rootAbsolute = path.resolve(root)
  if (!existsSync(rootAbsolute))
    throw new PathSafetyError(`Repository root does not exist: ${root}`)
  const rootStats = lstatSync(rootAbsolute)
  if (rootStats.isSymbolicLink()) {
    throw new PathSafetyError(`Repository root must not be a symlink or junction: ${root}`)
  }
  if (!rootStats.isDirectory()) {
    throw new PathSafetyError(`Repository root is not a directory: ${root}`)
  }
  return rootAbsolute
}

/**
 * Walk from the root through every parent directory of the relative path and
 * reject symlinks/junctions on the way. lstatSync does not follow links, unlike
 * statSync.
 */
function assertNoSymlinkOnPath(rootAbsolute, relativeFile, { allowMissing = false } = {}) {
  const segments = relativeFile.split('/')
  let current = rootAbsolute
  for (const segment of segments) {
    current = path.join(current, segment)
    let stats = null
    try {
      stats = lstatSync(current)
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        if (allowMissing) return
        throw new PathSafetyError(`Path does not exist: ${relativeFile}`)
      }
      throw new PathSafetyError(`Cannot stat path ${relativeFile}: ${error.message}`)
    }
    if (stats.isSymbolicLink()) {
      throw new PathSafetyError(
        `Symlink or junction is not allowed in repository path: ${relativeFile}`
      )
    }
    current = current
  }
}

/**
 * Resolve and verify one repository-relative path. Returns the absolute path
 * after confirming it stays inside the repository and contains no links.
 */
export function resolveSafeRepoPath(root, input, options = {}) {
  const { allowMissing = false, expect = 'any' } = options
  const rootAbsolute = assertRoot(root)
  const relativeFile = normalizeRepoRelative(input)
  assertNoSymlinkOnPath(rootAbsolute, relativeFile, { allowMissing })
  const absolute = path.resolve(rootAbsolute, relativeFile)
  if (!isInsideRoot(rootAbsolute, absolute)) {
    throw new PathSafetyError(`Path escapes repository: ${input}`)
  }
  if (existsSync(absolute)) {
    const stats = lstatSync(absolute)
    if (stats.isSymbolicLink()) {
      throw new PathSafetyError(`Symlink or junction is not allowed: ${input}`)
    }
    if (expect === 'file' && !stats.isFile()) {
      throw new PathSafetyError(`Expected a regular file: ${input}`)
    }
    if (expect === 'directory' && !stats.isDirectory()) {
      throw new PathSafetyError(`Expected a directory: ${input}`)
    }
    const rootReal = canonicalForCompare(realpathSync(rootAbsolute))
    const targetReal = canonicalForCompare(realpathSync(absolute))
    if (!isInsideRoot(rootReal, targetReal)) {
      throw new PathSafetyError(`Real path escapes repository: ${input}`)
    }
  } else if (!allowMissing) {
    throw new PathSafetyError(`Path does not exist: ${input}`)
  } else if (expect === 'file') {
    throw new PathSafetyError(`Path does not exist: ${input}`)
  }
  return absolute
}

export function assertSafeOutputPath(root, contextDir, relativeOutput) {
  const rootAbsolute = assertRoot(root)
  const contextAbsolute = path.resolve(contextDir)
  if (!isInsideRoot(rootAbsolute, contextAbsolute)) {
    throw new PathSafetyError(`Output directory escapes repository: ${contextDir}`)
  }
  if (existsSync(contextAbsolute)) {
    const contextStats = lstatSync(contextAbsolute)
    if (contextStats.isSymbolicLink()) {
      throw new PathSafetyError(`Output directory must not be a symlink: ${contextDir}`)
    }
    if (!contextStats.isDirectory()) {
      throw new PathSafetyError(`Output directory is not a directory: ${contextDir}`)
    }
  }
  const relativeContext = path.relative(rootAbsolute, contextAbsolute)
  if (relativeContext.startsWith('..') || path.isAbsolute(relativeContext)) {
    throw new PathSafetyError(`Output directory escapes repository: ${contextDir}`)
  }
  const normalizedOutput = normalizeRepoRelative(relativeOutput)
  const contextPrefix = relativeContext ? `${relativeContext.split(path.sep).join('/')}/` : ''
  const repoRelativeOutput = `${contextPrefix}${normalizedOutput}`
  // Validate every component from the repository root through the output file.
  const absolute = resolveSafeRepoPath(root, repoRelativeOutput, {
    allowMissing: true,
    expect: 'any'
  })
  return absolute
}

export function readSafeText(root, relativeFile) {
  const absolute = resolveSafeRepoPath(root, relativeFile, { expect: 'file' })
  return readFileSync(absolute, 'utf8')
}

export function readSafeBytes(root, relativeFile) {
  const absolute = resolveSafeRepoPath(root, relativeFile, { expect: 'file' })
  return readFileSync(absolute)
}

export function fileExistsSafe(root, relativeFile) {
  try {
    const absolute = resolveSafeRepoPath(root, relativeFile, { allowMissing: true })
    if (!existsSync(absolute)) return false
    return lstatSync(absolute).isFile()
  } catch {
    return false
  }
}

export function ensureDirectorySafe(root, directoryAbsolute) {
  const rootAbsolute = assertRoot(root)
  if (!isInsideRoot(rootAbsolute, directoryAbsolute)) {
    throw new PathSafetyError(`Directory escapes repository: ${directoryAbsolute}`)
  }
  const relative = path.relative(rootAbsolute, directoryAbsolute).split(path.sep).join('/')
  if (relative) {
    const segments = relative.split('/')
    let current = rootAbsolute
    for (const segment of segments) {
      current = path.join(current, segment)
      if (existsSync(current)) {
        const stats = lstatSync(current)
        if (stats.isSymbolicLink()) {
          throw new PathSafetyError(`Symlink or junction in output directory: ${relative}`)
        }
        if (!stats.isDirectory()) {
          throw new PathSafetyError(`Output directory component is not a directory: ${relative}`)
        }
      } else {
        mkdirSync(current)
      }
    }
  }
}

/**
 * Write only changed outputs. All files are validated and written to temporary
 * siblings first; renames happen afterwards so a failed validation never leaves
 * half-written indexes behind.
 */
export function writeOutputsAtomically(root, contextDir, outputs) {
  const changed = []
  const pending = []
  for (const [name, content] of outputs) {
    const target = assertSafeOutputPath(root, contextDir, name)
    let current = null
    if (existsSync(target)) {
      const stats = lstatSync(target)
      if (stats.isSymbolicLink()) {
        throw new PathSafetyError(`Refusing to overwrite symlink output: ${name}`)
      }
      if (!stats.isFile()) throw new PathSafetyError(`Output target is not a file: ${name}`)
      current = readFileSync(target, 'utf8')
    }
    if (current === content) continue
    changed.push(name)
    pending.push({ target, content, name })
  }
  if (pending.length === 0) return changed

  const temporary = []
  try {
    ensureDirectorySafe(root, path.resolve(contextDir))
    for (const item of pending) {
      const directory = path.dirname(item.target)
      ensureDirectorySafe(root, directory)
      const tempPath = path.join(
        directory,
        `.${path.basename(item.target)}.tmp-${process.pid}-${temporary.length}`
      )
      writeFileSync(tempPath, item.content, 'utf8')
      temporary.push({ tempPath, target: item.target })
    }
    for (const entry of temporary) {
      renameSync(entry.tempPath, entry.target)
    }
  } catch (error) {
    for (const entry of temporary) {
      try {
        rmSync(entry.tempPath, { force: true })
      } catch {
        // Best-effort cleanup; the original error still propagates.
      }
    }
    throw error
  }
  return changed
}
