import { useAppearance, useUpdate } from '@app/providers'
import { STORAGE_KEYS } from '@shared/constants/storageKeys'
import { useAiSurfaceMount, usePanelResize } from '@shared/hooks'
import { DEFAULT_MIN_LEFT_PX, DEFAULT_MIN_RIGHT_PX } from '@shared/hooks/usePanelResize'

import { useCallback, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { useOnlineStatus } from './useOnlineStatus'

export function useAppShellState() {
  useOnlineStatus()

  const { hasUpdateAvailable, updateInfo } = useUpdate()
  const { isLayoutSwapped, focusMode, setFocusMode } = useAppearance(
    useShallow((s) => ({
      isLayoutSwapped: s.isLayoutSwapped,
      focusMode: s.focusMode,
      setFocusMode: s.setFocusMode
    }))
  )
  const [isUpdateNoticeVisible, setIsUpdateNoticeVisible] = useState(true)

  const panelResize = usePanelResize({
    initialWidth: 50,
    minLeft: DEFAULT_MIN_LEFT_PX,
    minRight: DEFAULT_MIN_RIGHT_PX,
    storageKey: STORAGE_KEYS.LEFT_PANEL_WIDTH,
    isReversed: isLayoutSwapped
  })

  const isAiSurfaceMounted = useAiSurfaceMount()

  const closeUpdateNotice = useCallback(() => setIsUpdateNoticeVisible(false), [])
  const closeFocusMode = useCallback(() => setFocusMode(null), [setFocusMode])

  const updateNotice = useMemo(
    () => ({
      isVisible: isUpdateNoticeVisible,
      close: closeUpdateNotice
    }),
    [isUpdateNoticeVisible, closeUpdateNotice]
  )

  const focus = useMemo(
    () => ({
      mode: focusMode,
      close: closeFocusMode
    }),
    [focusMode, closeFocusMode]
  )

  return {
    hasUpdateAvailable,
    updateInfo,
    isLayoutSwapped,
    isAiSurfaceMounted,
    panelResize,
    updateNotice,
    focus
  }
}
