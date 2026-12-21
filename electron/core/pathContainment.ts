import path from 'node:path'

export interface PathContainmentOptions {
  /** When false, the root directory itself is outside the boundary. */
  allowRoot?: boolean
  /** Reject any relative name beginning with `..`, not only `..` path segments. */
  rejectAnyDotDotPrefix?: boolean
}

/**
 * True when `targetPath` is the root itself or a descendant of `rootPath`.
 * Windows path comparisons are case-insensitive; callers resolving symlinks
 * should pass the already-resolved paths.
 */
export function isPathWithinRoot(
  targetPath: string,
  rootPath: string,
  options: PathContainmentOptions = {}
): boolean {
  const allowRoot = options.allowRoot ?? true
  const rawRelative = path.relative(rootPath, targetPath)
  const relative = process.platform === 'win32' ? rawRelative.toLowerCase() : rawRelative

  if (relative === '') return allowRoot
  if (path.isAbsolute(relative)) return false

  const startsWithParentSegment = options.rejectAnyDotDotPrefix
    ? relative.startsWith('..')
    : relative === '..' || relative.startsWith(`..${path.sep}`)
  return !startsWithParentSegment
}
