import { session } from 'electron'

import { APP_CONFIG } from '../app/constants.js'

export type PartitionCleanupStep = 'cache' | 'storage' | 'authCache' | 'flushStorageData'

export interface PartitionSessionCleanupOptions {
  clearAuthCache?: boolean
  flushStorageData?: boolean
  /** When omitted, the first failure is thrown to the caller. */
  onError?: (step: PartitionCleanupStep, error: unknown) => void
}

/**
 * Clears a partition's Electron HTTP cache and storage in one place.
 * Extra flush/auth steps stay opt-in for destructive platform deletion.
 */
export async function clearPartitionStorageAndCache(
  partition: string,
  options: PartitionSessionCleanupOptions = {}
): Promise<boolean> {
  const targetSession = session.fromPartition(partition)
  let hasFailed = false

  const runStep = async (
    step: PartitionCleanupStep,
    task: () => Promise<void> | void
  ): Promise<void> => {
    try {
      await task()
    } catch (error) {
      hasFailed = true
      if (!options.onError) throw error
      options.onError(step, error)
    }
  }

  await runStep('cache', () => targetSession.clearCache())
  await runStep('storage', () =>
    targetSession.clearStorageData({
      storages: [...APP_CONFIG.CLEANUP.PARTITION_STORAGE_TYPES]
    })
  )
  if (options.clearAuthCache) {
    await runStep('authCache', () => targetSession.clearAuthCache())
  }
  if (options.flushStorageData) {
    await runStep('flushStorageData', () => targetSession.flushStorageData())
  }

  return !hasFailed
}
