import type { UpdateCheckResult } from '@shared-core/types'

import { useAppVersion } from '@platform/electron/api/useSettingsSystemApi'
import { useOpenExternal } from '@platform/electron/api/useSystemApi'

import { useUpdate } from '@app/providers'
import { APP_CONSTANTS } from '@shared/constants/appConstants'

import { useCallback } from 'react'

interface UseSettingsReturn {
  appVersion: string | null
  updateStatus: 'checking' | 'error' | 'available' | 'latest' | 'idle'
  updateInfo: UpdateCheckResult | null
  checkForUpdates: () => Promise<unknown>
  openReleasesPage: () => void
}

export function useSettings(): UseSettingsReturn {
  const {
    hasUpdateAvailable,
    updateInfo: appUpdateInfo,
    isCheckingUpdate,
    hasCheckedUpdate,
    checkForUpdates
  } = useUpdate()

  const { data: appVersion } = useAppVersion()
  const { mutate: openExternal } = useOpenExternal()

  let updateStatus: UseSettingsReturn['updateStatus'] = 'idle'
  if (isCheckingUpdate) updateStatus = 'checking'
  else if (appUpdateInfo?.error) updateStatus = 'error'
  else if (hasUpdateAvailable) updateStatus = 'available'
  else if (hasCheckedUpdate && !hasUpdateAvailable) updateStatus = 'latest'

  const openReleasesPage = useCallback(() => {
    openExternal(APP_CONSTANTS.GITHUB_RELEASES_URL)
  }, [openExternal])

  return {
    appVersion: appVersion ?? null,
    updateStatus,
    updateInfo: appUpdateInfo,
    checkForUpdates,
    openReleasesPage
  }
}
