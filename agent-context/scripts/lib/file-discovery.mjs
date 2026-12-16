/**
 * Repository file discovery with explicit tracked / working-tree modes.
 *
 * Discovery never stages files and never silently turns a Git failure into an
 * empty index. Path safety is applied to every candidate from Git.
 */
import { execFileSync } from 'node:child_process'
import { lstatSync } from 'node:fs'
import path from 'node:path'

import { isExcludedPath, normalizeMode } from './config.mjs'
import { normalizeRepoRelative, PathSafetyError, resolveSafeRepoPath } from './path-safety.mjs'
import { compareStrings } from './util.mjs'

export class GitCommandError extends Error {
  constructor(message) {
    super(message)
    this.name = 'GitCommandError'
  }
}

export function runGit(root, args) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe']
    })
  } catch (error) {
    const stderr =
      error && typeof error === 'object' && 'stderr' in error ? String(error.stderr) : ''
    const detail = stderr.trim() || (error && error.message ? error.message : String(error))
    throw new GitCommandError(`git ${args.join(' ')} failed: ${detail}`)
  }
}

function parseNulOutput(output) {
  if (!output) return []
  const parts = output.split('\0')
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop()
  return parts
}

/**
 * List project files for a mode.
 * - tracked: files present in the Git index that also exist on disk.
 * - working-tree: tracked files plus untracked, non-ignored files present on disk.
 * Deleted working-tree files are excluded in both modes; ignored untracked files
 * are excluded by Git's --exclude-standard handling.
 */
export function listProjectFiles(root, modeOption) {
  const mode = normalizeMode(modeOption)
  const args =
    mode === 'tracked'
      ? ['ls-files', '-z', '--cached']
      : ['ls-files', '-z', '--cached', '--others', '--exclude-standard']
  const raw = runGit(root, args)
  const candidates = new Set(parseNulOutput(raw))
  const accepted = []
  for (const candidate of candidates) {
    if (candidate.length === 0) continue
    if (isExcludedPath(candidate)) continue
    const relative = normalizeRepoRelative(candidate)
    let absolute
    try {
      absolute = path.resolve(root, relative)
    } catch (error) {
      throw new PathSafetyError(`Invalid repository path ${relative}: ${error.message}`)
    }
    const rootRelative = path.relative(path.resolve(root), absolute)
    if (
      rootRelative === '..' ||
      rootRelative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(rootRelative)
    ) {
      throw new PathSafetyError(`Path escapes repository: ${relative}`)
    }
    let stats
    try {
      stats = lstatSync(absolute)
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        // Deleted but still present in the index: skip until removal is committed.
        continue
      }
      throw new PathSafetyError(`Cannot inspect ${relative}: ${error.message}`)
    }
    if (stats.isSymbolicLink()) {
      throw new PathSafetyError(
        `Tracked or discovered path was replaced by a symlink/junction: ${relative}`
      )
    }
    if (!stats.isFile()) continue
    // Full parent/realpath validation (symlink/junction ancestors, root escape).
    resolveSafeRepoPath(root, relative, { expect: 'file' })
    accepted.push(relative)
  }
  return accepted.sort(compareStrings)
}
