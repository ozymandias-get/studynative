import { promises as fs } from 'fs'
import path from 'path'

import { APP_CONFIG } from '../../app/constants.js'
import type { CacheFileEntry } from '../cacheMonitor.js'
import { isProtectedPath, isSymlinkSafe } from '../cacheRegistry.js'
import { Logger } from '../logger.js'

const { BATCH_DELETE_SIZE, TEMP_FILE_TTL_MS } = APP_CONFIG.CLEANUP

function normalizePathForCompare(filePath: string): string {
  const resolved = path.resolve(filePath)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

async function isWithinUserData(targetPath: string, userDataPath: string): Promise<boolean> {
  try {
    const [realTarget, realUserData] = await Promise.all([
      fs.realpath(targetPath),
      fs.realpath(userDataPath)
    ])
    const target = normalizePathForCompare(realTarget)
    const userRoot = normalizePathForCompare(realUserData)
    // The userData root itself is never a cache file to delete.
    if (target === userRoot) return false
    const prefix = userRoot.endsWith(path.sep) ? userRoot : userRoot + path.sep
    return target.startsWith(prefix)
  } catch {
    return false
  }
}

export async function safeDeleteFile(filePath: string, userDataPath: string): Promise<boolean> {
  try {
    if (!(await isWithinUserData(filePath, userDataPath))) return false
    if (isProtectedPath(filePath, userDataPath)) return false

    const stat = await fs.lstat(filePath)
    if (stat.isSymbolicLink()) {
      if (!isSymlinkSafe(filePath)) return false
      await fs.unlink(filePath)
      return true
    }

    await fs.rm(filePath, { recursive: true, force: true })
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      Logger.warn('[CacheCleanup] A cache file could not be deleted:', filePath, error)
    }
    return false
  }
}

export async function deleteBatch(
  files: CacheFileEntry[],
  userDataPath: string,
  batchSize: number = BATCH_DELETE_SIZE
): Promise<{ deleted: number; freed: number; errors: number }> {
  let deleted = 0
  let freed = 0
  let errors = 0

  const batch = files.slice(0, batchSize)
  const results = await Promise.allSettled(
    batch.map(async (file) => {
      const isDeleted = await safeDeleteFile(file.absolutePath, userDataPath)
      if (isDeleted) {
        deleted++
        freed += file.size
      } else {
        errors++
      }
    })
  )

  errors += results.filter((r) => r.status === 'rejected').length
  return { deleted, freed, errors }
}

export async function cleanupOrphanedTempFiles(
  userDataPath: string
): Promise<{ deleted: number; freed: number; errors: number }> {
  let totalDeleted = 0
  let totalFreed = 0
  let totalErrors = 0
  const now = Date.now()

  try {
    const entries = await fs.readdir(userDataPath, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isFile()) continue
      if (!entry.name.endsWith('.tmp')) continue

      const tmpPath = path.join(userDataPath, entry.name)
      try {
        const stat = await fs.lstat(tmpPath)
        if (stat.isSymbolicLink()) continue

        const age = now - stat.mtimeMs
        if (age < 0 || age > TEMP_FILE_TTL_MS) {
          const isDeleted = await safeDeleteFile(tmpPath, userDataPath)
          if (isDeleted) {
            totalDeleted++
            totalFreed += stat.size
          } else {
            totalErrors++
          }
        }
      } catch (error) {
        totalErrors++
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          Logger.warn('[CacheCleanup] A temporary file could not be inspected:', tmpPath, error)
        }
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      Logger.warn('[CacheCleanup] The user data directory could not be read for cleanup:', error)
    }
  }

  return { deleted: totalDeleted, freed: totalFreed, errors: totalErrors }
}
