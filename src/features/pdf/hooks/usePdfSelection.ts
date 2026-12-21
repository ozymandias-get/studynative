import { useCallback, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { isSamePdfPath } from '../lib/pdfPathIdentity'
import { usePdfTabStore } from '../store/usePdfTabStore'
import type { UsePdfSelectionReturn } from './types'
import { usePdfOpenActions } from './usePdfOpenActions'
import { useReadingProgressPersistence } from './useReadingProgressPersistence'

export function usePdfSelection(): UsePdfSelectionReturn {
  const { pdfTabs, activePdfTabId } = usePdfTabStore(
    useShallow((s) => ({
      pdfTabs: s.pdfTabs,
      activePdfTabId: s.activePdfTabId
    }))
  )
  const {
    setActivePdfTab: rawSetActivePdfTab,
    openPdfInTab,
    closePdfTab,
    addEmptyPdfTab,
    goToPdfHome,
    openGoogleDriveTab,
    movePdfTab
  } = usePdfTabStore.getState()

  const activePdfTab = useMemo(() => {
    if (!activePdfTabId) return null
    return pdfTabs.find((tab) => tab.id === activePdfTabId) || null
  }, [pdfTabs, activePdfTabId])
  const pdfFile = activePdfTab?.kind === 'drive' ? null : activePdfTab?.file || null

  const {
    recentReadingInfo,
    recentReadingInfoRef,
    getLastReadingInfo,
    getRecentReadingInfo,
    updateReadingProgress,
    upsertLastReadingInfo,
    recordPdfOpened,
    flushPendingReadingProgress,
    clearLastReading,
    restoreRecentReading
  } = useReadingProgressPersistence()

  const { handleSelectPdf, handlePdfDrop, resumeLastPdf } = usePdfOpenActions({
    openPdfInTab,
    upsertLastReadingInfo,
    recordPdfOpened,
    flushPendingReadingProgress,
    recentReadingInfoRef
  })

  // Provide enhanced setActivePdfTab that triggers history timestamp updates
  // Uses usePdfTabStore.getState() to read live state instead of closure
  // variables, preventing stale reads when closePdfTab + setActivePdfTab
  // both fire in the same event tick (e.g. event propagation edge case).
  const setActivePdfTab = useCallback(
    (tabId: string) => {
      const { activePdfTabId: currentActiveId, pdfTabs: currentTabs } = usePdfTabStore.getState()
      if (currentActiveId === tabId) return
      rawSetActivePdfTab(tabId)
      const tab = currentTabs.find((t) => t.id === tabId)
      if (tab?.file?.path && tab?.file?.name) {
        updateReadingProgress({
          path: tab.file.path,
          lastOpenedAt: Date.now()
        })
      }
    },
    [rawSetActivePdfTab, updateReadingProgress]
  )

  const activeTabInitialPage = useMemo(() => {
    if (!activePdfTabId) return undefined
    if (activePdfTab?.kind !== 'pdf' || !activePdfTab?.file) return undefined

    const file = activePdfTab.file
    if (file.path) {
      const existing = recentReadingInfo.find((entry) => isSamePdfPath(entry.path, file.path))
      return existing?.page
    }
    return undefined
  }, [activePdfTabId, activePdfTab, recentReadingInfo])

  return useMemo(
    () => ({
      pdfFile,
      pdfTabs,
      activePdfTab,
      activePdfTabId,
      setActivePdfTab,
      closePdfTab,
      movePdfTab,
      handleSelectPdf,
      handlePdfDrop,
      updateReadingProgress,
      resumeLastPdf,
      getLastReadingInfo,
      getRecentReadingInfo,
      clearLastReading,
      restoreRecentReading,
      addEmptyPdfTab,
      openGoogleDriveTab,
      activeTabInitialPage,
      openPdfInTab,
      upsertLastReadingInfo,
      recordPdfOpened,
      goToPdfHome,
      recentReadingInfo
    }),
    [
      pdfFile,
      pdfTabs,
      activePdfTab,
      activePdfTabId,
      setActivePdfTab,
      closePdfTab,
      movePdfTab,
      handleSelectPdf,
      handlePdfDrop,
      updateReadingProgress,
      resumeLastPdf,
      getLastReadingInfo,
      getRecentReadingInfo,
      clearLastReading,
      restoreRecentReading,
      addEmptyPdfTab,
      openGoogleDriveTab,
      activeTabInitialPage,
      openPdfInTab,
      upsertLastReadingInfo,
      recordPdfOpened,
      goToPdfHome,
      recentReadingInfo
    ]
  )
}
