import type { PdfTab } from '@features/pdf/hooks/types'

import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { File01Icon } from '@hugeicons/core-free-icons'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

export function usePdfTabStripDerived(tabs: PdfTab[], activeTabId: string) {
  const { t } = useTranslation()

  const getTabLabel = useCallback(
    (tab: PdfTab) => tab.title || tab.file?.name || t('new_tab_title', { defaultValue: 'New Tab' }),
    [t]
  )

  const getTabIcon = useCallback((tab: PdfTab) => {
    if (tab.kind === 'drive') {
      return (
        getAiIcon('gdrive') || (
          <AppIcon icon={File01Icon} size={14} className="text-muted shrink-0" />
        )
      )
    }
    return <AppIcon icon={File01Icon} size={14} className="text-muted shrink-0" />
  }, [])

  const pdfHomeTabId = useMemo(() => {
    if (!tabs || tabs.length === 0) return ''
    const landing = tabs.find((tab) => !tab.file && tab.kind !== 'drive')
    return landing?.id ?? ''
  }, [tabs])

  const isPdfHomeActive = pdfHomeTabId !== '' && activeTabId === pdfHomeTabId

  return { t, getTabLabel, getTabIcon, isPdfHomeActive }
}
