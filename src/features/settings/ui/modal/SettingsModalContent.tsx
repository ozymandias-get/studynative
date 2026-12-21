import { SettingsTabIcon } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { ScrollShadow, Skeleton } from '@heroui/react'
import { Settings02Icon } from '@hugeicons/core-free-icons'
import {
  type CSSProperties,
  memo,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { SETTINGS_TAB_COMPONENTS } from './settingsTabComponents'
import {
  getSettingsTabPanelId,
  getSettingsTabTriggerId,
  SETTINGS_MODAL_MAIN_PANEL_ID,
  type SettingsTabId
} from './settingsTabDefinitions'

interface SettingsModalContentProps {
  activeTab: SettingsTabId | null
  onClose: () => void
  setActiveTab: (id: string) => void
}

/**
 * Loading placeholder shaped like a settings tab: a compact intro strip and
 * three section cards. Matching the real rhythm means switching to a lazy tab
 * settles into place instead of collapsing to a single spinner.
 */
function SettingsTabSkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-busy="true" aria-label={t('loading')} className="space-y-4 pb-4">
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3.5 w-40 max-w-full rounded-full" />
          <Skeleton className="h-2.5 w-72 max-w-full rounded-full" />
        </div>
      </div>
      {[0, 1, 2].map((row) => (
        <div key={row} className="border-border bg-surface space-y-4 rounded-2xl border p-4">
          <Skeleton className="h-3 w-32 max-w-full rounded-full" />
          <Skeleton className="h-8 w-full rounded-lg" />
          <div className="flex gap-3">
            <Skeleton className="h-8 flex-1 rounded-lg" />
            <Skeleton className="h-8 w-24 shrink-0 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  )
}

const TabPanel = memo(function TabPanel({
  tabId,
  isActive,
  onClose,
  setActiveTab
}: {
  tabId: SettingsTabId
  isActive: boolean
  onClose: () => void
  setActiveTab: (id: string) => void
}) {
  const TabComponent = SETTINGS_TAB_COMPONENTS[tabId]
  return (
    <div
      id={getSettingsTabPanelId(tabId)}
      role="tabpanel"
      aria-labelledby={getSettingsTabTriggerId(tabId)}
      aria-hidden={!isActive}
      inert={!isActive ? true : undefined}
      style={{ display: isActive ? 'block' : 'none' }}
    >
      {/* Once a tab has been visited it stays mounted (hidden, inert) so
          drafts and local form state survive switching away and back. */}
      <Suspense fallback={<SettingsTabSkeleton />}>
        <TabComponent onClose={onClose} setActiveTab={setActiveTab} />
      </Suspense>
    </div>
  )
})

export default memo(function SettingsModalContent({
  activeTab,
  onClose,
  setActiveTab
}: SettingsModalContentProps) {
  const { t } = useTranslation()
  const [visitedTabs, setVisitedTabs] = useState<Set<SettingsTabId>>(
    () => new Set(activeTab ? [activeTab] : [])
  )
  const scrollRef = useRef<HTMLDivElement>(null)
  const scrollPositionsRef = useRef<Partial<Record<SettingsTabId, number>>>({})
  const previousActiveTabRef = useRef<SettingsTabId | null>(activeTab)

  // Tabs share one scroll container. Remember each visited tab's scroll offset
  // so returning to it lands where the user left off, while a first visit
  // starts at the top.
  useLayoutEffect(() => {
    const container = scrollRef.current
    const previousTab = previousActiveTabRef.current
    if (container && previousTab && previousTab !== activeTab) {
      scrollPositionsRef.current[previousTab] = container.scrollTop
    }
    previousActiveTabRef.current = activeTab
    if (!container) return
    container.scrollTop = activeTab ? (scrollPositionsRef.current[activeTab] ?? 0) : 0
  }, [activeTab])

  useEffect(() => {
    if (!activeTab) return
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev
      const next = new Set(prev)
      next.add(activeTab)
      return next
    })
  }, [activeTab])

  const visitedTabsList = useMemo(() => {
    const list = [...visitedTabs]
    if (activeTab && !visitedTabs.has(activeTab)) list.push(activeTab)
    return list
  }, [activeTab, visitedTabs])

  return (
    <div
      id={SETTINGS_MODAL_MAIN_PANEL_ID}
      className="bg-background flex min-w-0 flex-1 flex-col overflow-hidden"
    >
      <ScrollShadow
        ref={scrollRef}
        className="custom-scrollbar min-h-0 flex-1 overflow-x-hidden px-4 py-4 sm:px-6 sm:py-5 md:px-7 md:py-5 lg:px-8"
        size={32}
        style={{ '--scroll-shadow-scrollbar-size': '5px' } as CSSProperties}
      >
        {visitedTabsList.length === 0 || !activeTab ? (
          <div
            key="empty"
            className="animate-surface-in flex h-full min-h-[300px] items-center justify-center"
          >
            <div className="border-border bg-surface relative flex w-full max-w-sm flex-col items-center gap-3.5 rounded-2xl border px-6 py-7 text-center">
              <SettingsTabIcon>
                <AppIcon icon={Settings02Icon} className="h-5 w-5" />
              </SettingsTabIcon>
              <p className="text-sn-13 text-foreground font-semibold">
                {t('select_setting_from_list')}
              </p>
            </div>
          </div>
        ) : (
          <div
            // A single stable key: keying by tab would remount the whole
            // container and throw away the state we just kept mounted.
            key="tabs"
            className="@container mx-auto w-full max-w-3xl 2xl:max-w-4xl"
          >
            {visitedTabsList.map((tabId) => (
              <TabPanel
                key={tabId}
                tabId={tabId}
                isActive={activeTab === tabId}
                onClose={onClose}
                setActiveTab={setActiveTab}
              />
            ))}
          </div>
        )}
      </ScrollShadow>
    </div>
  )
})
