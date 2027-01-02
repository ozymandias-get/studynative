/**
 * Cross-process lock around preparing the shared extension folder.
 *
 * The lock is a directory next to the installed extension. Its `owner.json`
 * names the holder so a release never deletes another process's lock, and a
 * stale lock is taken over by atomically renaming the directory aside before
 * it is removed. The holder refreshes the lock timestamps while it works so a
 * long legitimate install is not treated as a crashed one.
 */
import crypto from 'crypto'
import { promises as fs } from 'fs'
import path from 'path'

import { getErrnoCode, getErrorMessage } from '../../core/coreHelpers.js'
import { Logger } from '../../core/logger.js'
import { ExtensionInstallError } from './extensionInstallError.js'

const OWNER_FILE_NAME = 'owner.json'

export interface InstallLockOptions {
  /** How long to wait for another process to release the lock. */
  timeoutMs: number
  /** A lock whose freshest timestamp is older than this is abandoned. */
  staleAgeMs: number
  /** Poll interval while the lock is held by someone else. */
  retryDelayMs: number
  /** How often the holder refreshes the lock timestamps. */
  heartbeatMs?: number
}

export interface InstallLockHandle {
  release(): Promise<void>
}

interface InstallLockOwner {
  token: string
  pid: number
  createdAt: number
}

function ownerFilePath(lockPath: string): string {
  return path.join(lockPath, OWNER_FILE_NAME)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function timeoutError(): ExtensionInstallError {
  return new ExtensionInstallError(
    'copy_failed',
    'Another StudyNative process is still installing the extension; try again.'
  )
}

async function readLockOwner(lockPath: string): Promise<InstallLockOwner | null> {
  try {
    const raw = await fs.readFile(ownerFilePath(lockPath), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<InstallLockOwner>
    if (typeof parsed?.token !== 'string' || parsed.token.length === 0) return null
    return {
      token: parsed.token,
      pid: typeof parsed.pid === 'number' ? parsed.pid : 0,
      createdAt:
        typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt)
          ? parsed.createdAt
          : 0
    }
  } catch {
    return null
  }
}

/**
 * The newest timestamp that shows the lock is alive: the directory itself
 * (covers a lock whose owner file is not written yet) or its owner file.
 */
async function lockFreshnessMs(lockPath: string): Promise<number | null> {
  let freshness: number
  try {
    freshness = (await fs.stat(lockPath)).mtimeMs
  } catch (error) {
    if (getErrnoCode(error) === 'ENOENT') return null
    throw error
  }
  try {
    const ownerStats = await fs.stat(ownerFilePath(lockPath))
    freshness = Math.max(freshness, ownerStats.mtimeMs)
  } catch (error) {
    const code = getErrnoCode(error)
    // A lock directory created a moment ago has no owner file yet; its own
    // mtime is fresh enough to wait for the owner to finish writing it.
    if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error
  }
  return freshness
}

/**
 * Takes a stale lock over by renaming it to a unique path first: only one
 * waiter can win the rename, and every other waiter sees ENOENT and retries.
 */
async function takeOverStaleLock(
  lockPath: string,
  staleAgeMs: number
): Promise<'removed' | 'gone' | 'not_stale' | 'failed'> {
  const takeoverPath = `${lockPath}.stale-${process.pid}-${Date.now()}-${crypto.randomUUID()}`
  try {
    await fs.rename(lockPath, takeoverPath)
  } catch (error) {
    if (getErrnoCode(error) === 'ENOENT') return 'gone'
    Logger.warn('[ExtensionInstaller] The stale install lock could not be moved aside:', error)
    return 'failed'
  }

  // The lock may have been refreshed or replaced between the stale check and
  // the rename. Check the moved directory again before deleting it.
  try {
    const freshness = await lockFreshnessMs(takeoverPath)
    if (freshness !== null && Date.now() - freshness <= staleAgeMs) {
      try {
        await fs.rename(takeoverPath, lockPath)
      } catch (error) {
        Logger.warn('[ExtensionInstaller] A refreshed install lock could not be restored:', error)
      }
      return 'not_stale'
    }
  } catch (error) {
    Logger.warn('[ExtensionInstaller] The moved install lock could not be inspected:', error)
    try {
      await fs.rename(takeoverPath, lockPath)
    } catch (restoreError) {
      Logger.warn(
        '[ExtensionInstaller] The moved install lock could not be restored:',
        restoreError
      )
    }
    return 'failed'
  }

  try {
    await fs.rm(takeoverPath, { recursive: true, force: true })
    return 'removed'
  } catch (error) {
    Logger.warn('[ExtensionInstaller] The stale install lock could not be deleted:', error)
    // Put the stale lock back so the next loop can retry within the deadline
    // instead of spinning on an unremovable path.
    try {
      await fs.rename(takeoverPath, lockPath)
      return 'failed'
    } catch (restoreError) {
      Logger.warn(
        '[ExtensionInstaller] The undeleted install lock could not be put back:',
        restoreError
      )
      // The lock path is free (or another process already took it); the next
      // loop checks it and respects the deadline.
      return 'gone'
    }
  }
}

async function releaseOwnedLock(lockPath: string, token: string): Promise<void> {
  const releasePath = `${lockPath}.release-${process.pid}-${Date.now()}-${crypto.randomUUID()}`
  try {
    await fs.rename(lockPath, releasePath)
  } catch (error) {
    if (getErrnoCode(error) === 'ENOENT') return
    Logger.warn('[ExtensionInstaller] The install lock could not be released:', error)
    // If the rename failed but the directory still names this process as its
    // owner, removing it directly is still safe; a foreign lock is untouched.
    const owner = await readLockOwner(lockPath)
    if (owner?.token === token) {
      try {
        await fs.rm(lockPath, { recursive: true, force: true })
      } catch (removeError) {
        Logger.warn('[ExtensionInstaller] The install lock could not be removed:', removeError)
      }
    }
    return
  }

  const owner = await readLockOwner(releasePath)
  if (owner?.token === token) {
    try {
      await fs.rm(releasePath, { recursive: true, force: true })
    } catch (error) {
      Logger.warn('[ExtensionInstaller] The released install lock could not be deleted:', error)
    }
    return
  }

  // Our lock was already replaced by another owner. Put the foreign lock back
  // instead of deleting it.
  try {
    await fs.rename(releasePath, lockPath)
  } catch (error) {
    Logger.warn('[ExtensionInstaller] A foreign install lock could not be restored:', error)
  }
}

export async function acquireInstallLock(
  lockPath: string,
  options: InstallLockOptions
): Promise<InstallLockHandle> {
  await fs.mkdir(path.dirname(lockPath), { recursive: true })
  const deadline = Date.now() + options.timeoutMs
  const heartbeatMs = Math.max(
    1,
    options.heartbeatMs ?? Math.min(15_000, Math.floor(options.staleAgeMs / 3))
  )

  for (;;) {
    const token = crypto.randomUUID()
    let hasCreatedDirectory = false
    try {
      await fs.mkdir(lockPath)
      hasCreatedDirectory = true
    } catch (error) {
      if (getErrnoCode(error) !== 'EEXIST') {
        throw new ExtensionInstallError(
          'copy_failed',
          `The extension install lock could not be created: ${getErrorMessage(error)}`
        )
      }
    }

    if (hasCreatedDirectory) {
      const owner: InstallLockOwner = { token, pid: process.pid, createdAt: Date.now() }
      try {
        await fs.writeFile(ownerFilePath(lockPath), JSON.stringify(owner), 'utf-8')
      } catch (error) {
        await fs.rm(lockPath, { recursive: true, force: true }).catch(() => undefined)
        throw new ExtensionInstallError(
          'copy_failed',
          `The extension install lock owner could not be written: ${getErrorMessage(error)}`
        )
      }

      const ownerPath = ownerFilePath(lockPath)
      const refresh = (): void => {
        const now = new Date()
        void Promise.allSettled([fs.utimes(lockPath, now, now), fs.utimes(ownerPath, now, now)])
      }
      const heartbeat = setInterval(refresh, heartbeatMs)
      const unref = (heartbeat as { unref?: () => void }).unref
      if (typeof unref === 'function') unref.call(heartbeat)

      let isReleased = false
      return {
        release: async () => {
          if (isReleased) return
          isReleased = true
          clearInterval(heartbeat)
          await releaseOwnedLock(lockPath, token)
        }
      }
    }

    let freshness: number | null = null
    try {
      freshness = await lockFreshnessMs(lockPath)
    } catch (error) {
      Logger.warn('[ExtensionInstaller] The install lock could not be inspected:', error)
    }

    if (freshness === null) {
      // The lock disappeared between mkdir and stat: retry after the poll
      // delay so a churning lock cannot spin this loop.
      if (Date.now() >= deadline) throw timeoutError()
      await delay(options.retryDelayMs)
      continue
    }

    if (Date.now() - freshness > options.staleAgeMs) {
      const outcome = await takeOverStaleLock(lockPath, options.staleAgeMs)
      if (outcome === 'removed' || outcome === 'gone') continue
    }

    if (Date.now() >= deadline) throw timeoutError()
    await delay(options.retryDelayMs)
  }
}
