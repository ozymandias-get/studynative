import type { UpdateCheckResult } from '@shared-core/types'

import { useCheckForUpdates } from '@platform/electron/api/useSystemApi'

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'

interface UpdateContextType {
  hasUpdateAvailable: boolean
  updateInfo: UpdateCheckResult | null
  isCheckingUpdate: boolean
  hasCheckedUpdate: boolean
  checkForUpdates: () => Promise<UpdateCheckResult>
}

const UPDATE_CHECK_DELAY = 5000
const UpdateContext = createContext<UpdateContextType | null>(null)

function UpdateProvider({ children }: { children: ReactNode }) {
  const [isEnabled, setIsEnabled] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setIsEnabled(true), UPDATE_CHECK_DELAY)
    return () => clearTimeout(timer)
  }, [])

  const { data, isFetching, isFetched, refetch } = useCheckForUpdates(isEnabled)

  const updateInfo: UpdateCheckResult | null = data ?? null
  const hasUpdateAvailable = !!data?.available

  const checkForUpdates = useCallback(async (): Promise<UpdateCheckResult> => {
    const result = await refetch()
    return result.data ?? { available: false, error: 'Refetch failed' }
  }, [refetch])

  const contextValue = useMemo(
    () => ({
      hasUpdateAvailable,
      updateInfo,
      isCheckingUpdate: isFetching && isEnabled,
      hasCheckedUpdate: isFetched,
      checkForUpdates
    }),
    [hasUpdateAvailable, updateInfo, isFetching, isEnabled, isFetched, checkForUpdates]
  )

  return <UpdateContext.Provider value={contextValue}>{children}</UpdateContext.Provider>
}

export default UpdateProvider

export function useUpdate(): UpdateContextType {
  const context = useContext(UpdateContext)
  if (!context) throw new Error('useUpdate must be used within UpdateProvider')
  return context
}
