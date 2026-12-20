import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { usePdfTabStore } from '../store/usePdfTabStore'

/**
 * Backwards-compatible hook that returns the PDF tab state with derived
 * `activeTab` and `pdfFile` values, matching the previous useState-based API.
 */
export function usePdfTabState() {
  const { pdfTabs, activePdfTabId } = usePdfTabStore(
    useShallow((s) => ({
      pdfTabs: s.pdfTabs,
      activePdfTabId: s.activePdfTabId
    }))
  )
  const {
    setActivePdfTab,
    openPdfInTab,
    closePdfTab,
    addEmptyPdfTab,
    goToPdfHome,
    openGoogleDriveTab,
    movePdfTab
  } = usePdfTabStore.getState()

  const activeTab = useMemo(() => {
    if (!activePdfTabId) return null
    return pdfTabs.find((tab) => tab.id === activePdfTabId) || null
  }, [pdfTabs, activePdfTabId])

  const pdfFile = activeTab?.kind === 'drive' ? null : activeTab?.file || null

  return {
    pdfTabs,
    activePdfTabId,
    activePdfTab: activeTab,
    pdfFile,
    setActivePdfTab,
    openPdfInTab,
    closePdfTab,
    addEmptyPdfTab,
    goToPdfHome,
    openGoogleDriveTab,
    movePdfTab
  }
}
