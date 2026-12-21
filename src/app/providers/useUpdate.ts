import type { UpdateCheckResult } from '@shared-core/types'

import { useCheckForUpdates } from '@platform/electron/api/useSystemApi'

import { useCallback, useMemo } from 'react'

export interface UpdateState {
  hasUpdateAvailable: boolean
  updateInfo: UpdateCheckResult | null
  isCheckingUpdate: boolean
  hasCheckedUpdate: boolean
  checkForUpdates: () => Promise<UpdateCheckResult>
}

/**
 * Reads the shared update query cache. The delayed startup fetch is triggered
 * once by `AppEffects`; this hook stays disabled so merely mounting the app
 * shell does not start the network request early, while manual refetch still
 * works and both consumers observe the same cache entry.
 */
export function useUpdate(): UpdateState {
  const { data, isFetching, isFetched, refetch } = useCheckForUpdates(false)

  const updateInfo: UpdateCheckResult | null = data ?? null
  const hasUpdateAvailable = !!data?.available

  const checkForUpdates = useCallback(async (): Promise<UpdateCheckResult> => {
    const result = await refetch()
    return result.data ?? { available: false, error: 'Refetch failed' }
  }, [refetch])

  return useMemo(
    () => ({
      hasUpdateAvailable,
      updateInfo,
      isCheckingUpdate: isFetching,
      hasCheckedUpdate: isFetched,
      checkForUpdates
    }),
    [hasUpdateAvailable, updateInfo, isFetching, isFetched, checkForUpdates]
  )
}
