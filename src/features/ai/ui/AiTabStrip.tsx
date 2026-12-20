import { useAppearance } from '@app/providers'
import {
  useAiContentHostActions,
  useAiContentPresence,
  useAiSites,
  useAiTabActions,
  useAiTabsSliceState
} from '@app/providers/ai-context'
import { useTabStripReorder, useTabStripRoving } from '@shared/hooks'
import { TabStripHomeButton, ToolbarButton } from '@shared/ui/components/primitives'
import {
  TAB_STRIP_BAR_CLASS,
  TAB_STRIP_DIVIDER_CLASS,
  TAB_STRIP_ROW_CLASS
} from '@shared/ui/tabStripChrome'
import { AppIcon } from '@ui/components/Icons'

import { Maximize02Icon, PinIcon, RefreshIcon, Settings02Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { createPinnedAiProject, savePinnedAiProject } from '../lib/pinnedProjects'
import AiOverflowMenu from './aiTabStrip/AiOverflowMenu'
import AiTabContextMenu from './aiTabStrip/AiTabContextMenu'
import AiTabStripIconButton from './aiTabStrip/AiTabStripIconButton'
import AiVisibleTabButton from './aiTabStrip/AiVisibleTabButton'
import PinAiProjectDialog from './aiTabStrip/PinAiProjectDialog'
import { useAiTabStripState } from './aiTabStrip/useAiTabStripState'

interface AiTabStripProps {
  showHome?: boolean
  onShowHome?: () => void
  onHideHome?: () => void
  /** Last known URL per tab; used by the pin dialog when the view is not live. */
  getTabUrl: (tabId: string, modelId: string) => string | undefined
  /** Tabs whose native session is cold or has been put to sleep. */
  sleepingTabIds?: ReadonlySet<string>
  /** Tabs that currently own a live session in memory. */
  aliveTabIds?: ReadonlySet<string>
  onOpenSettings: (tab?: string) => void
}

function SettingsToolbarIcon({ className }: { className?: string }) {
  return <AppIcon icon={Settings02Icon} size={16} className={className} />
}

function FocusToolbarIcon({ className }: { className?: string }) {
  return <AppIcon icon={Maximize02Icon} size={16} className={className} />
}

function AiTabStrip({
  showHome: isShowingHome,
  onShowHome,
  onHideHome,
  getTabUrl,
  sleepingTabIds,
  aliveTabIds,
  onOpenSettings
}: AiTabStripProps) {
  const { tabs, activeTabId } = useAiTabsSliceState()
  const focusMode = useAppearance((s) => s.focusMode)
  const toggleFocusMode = useAppearance((s) => s.toggleFocusMode)
  const aiSites = useAiSites()
  const { hasActiveContent } = useAiContentPresence()
  const { setActiveTab, closeTab, moveTab } = useAiTabActions()
  const { reloadActiveContent } = useAiContentHostActions()
  const { t } = useTranslation()
  const [isPinOpen, setIsPinOpen] = useState(false)
  const [pinTabId, setPinTabId] = useState('')
  const hasFocusControl = focusMode !== 'ai'
  const { refs, state, helpers, actions } = useAiTabStripState({
    tabs,
    activeTabId,
    aiSites,
    t,
    hasPin: true,
    hasSettings: true,
    hasFocus: hasFocusControl
  })
  const { rowRef } = refs
  const { draggedId, dropTarget, rowDragHandlers } = useTabStripReorder({ onReorder: moveTab })

  const handleSelectTab = useCallback(
    (tabId: string) => {
      setActiveTab(tabId)
      onHideHome?.()
    },
    [setActiveTab, onHideHome]
  )

  // The AI pill nests its close control, so a key pressed there must not
  // navigate the strip; the shared roving helper owns the rest of the contract.
  const getTabElement = useCallback(
    (tabId: string) => {
      const escapedId =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(tabId)
          : tabId.replaceAll(/["\\\n\r]/g, (character) => `\\${character}`)
      return (
        rowRef.current?.querySelector<HTMLElement>(`[data-tab-id="${escapedId}"] [data-ai-tab]`) ??
        null
      )
    },
    [rowRef]
  )
  const rovingActiveTabId =
    activeTabId && state.visibleTabs.some((tab) => tab.id === activeTabId)
      ? activeTabId
      : (state.visibleTabs[0]?.id ?? activeTabId)
  const { handleRowKeyDown } = useTabStripRoving({
    visibleTabs: state.visibleTabs,
    activeTabId: rovingActiveTabId,
    onSetActiveTab: handleSelectTab,
    requireDirectTabTarget: true,
    getTabElement
  })

  const handleOverflowSelectTab = useCallback(
    (tabId: string) => {
      handleSelectTab(tabId)
      actions.setIsOverflowOpen(false)
    },
    [handleSelectTab, actions]
  )

  const handleToggleOverflow = useCallback(() => {
    actions.setIsOverflowOpen((isOverflowOpen: boolean) => !isOverflowOpen)
  }, [actions])

  const handleCloseOverflow = useCallback(() => {
    actions.setIsOverflowOpen(false)
  }, [actions])

  const getIconKey = useCallback(
    (tab: (typeof tabs)[number]) => aiSites[tab.modelId]?.icon || tab.modelId,
    [aiSites]
  )

  const handleDismissContextMenu = useCallback(() => {
    actions.setContextMenu(null)
  }, [actions])

  const handleOpenPin = useCallback(() => {
    setPinTabId(activeTabId || tabs[0]?.id || '')
    setIsPinOpen(true)
  }, [activeTabId, tabs])

  const handleSavePin = useCallback((input: { modelId: string; name: string; url: string }) => {
    const project = createPinnedAiProject(input.modelId, input.name, input.url)
    if (project) savePinnedAiProject(project)
  }, [])

  const handleOpenSettings = useCallback(() => {
    onOpenSettings()
  }, [onOpenSettings])

  const handleToggleFocus = useCallback(() => {
    toggleFocusMode('ai')
  }, [toggleFocusMode])

  return (
    <div className={TAB_STRIP_BAR_CLASS}>
      <div ref={refs.rowRef} className={TAB_STRIP_ROW_CLASS} {...rowDragHandlers}>
        <TabStripHomeButton
          isActive={isShowingHome}
          size="compact"
          tooltip={t('ai_home.home')}
          tooltipSide="top"
          onClick={onShowHome}
        />

        <AiTabStripIconButton
          icon={RefreshIcon}
          disabled={Boolean(isShowingHome) || tabs.length === 0 || !hasActiveContent}
          title={t('ai_home.refresh_page')}
          tooltipSide="top"
          onClick={reloadActiveContent}
        />

        <AiTabStripIconButton
          icon={PinIcon}
          disabled={tabs.length === 0}
          title={t('ai_home.pin_project')}
          tooltipSide="top"
          onClick={handleOpenPin}
        />

        {state.visibleTabs.length > 0 && <div className={TAB_STRIP_DIVIDER_CLASS} aria-hidden />}

        <div
          role="tablist"
          aria-label={helpers.tr('ai_tablist_label', 'AI tabs')}
          className="flex min-w-0 flex-1 items-center gap-1.5"
          onKeyDown={handleRowKeyDown}
        >
          {state.visibleTabs.map((tab) => (
            <AiVisibleTabButton
              key={tab.id}
              tab={tab}
              label={helpers.getTabLabel(tab)}
              isActive={!isShowingHome && tab.id === activeTabId}
              isTabStop={tab.id === rovingActiveTabId}
              isDragging={draggedId === tab.id}
              dropSide={
                dropTarget?.tabId === tab.id ? (dropTarget.placeAfter ? 'after' : 'before') : null
              }
              tr={helpers.tr}
              iconKey={aiSites[tab.modelId]?.icon || tab.modelId}
              isSleeping={sleepingTabIds?.has(tab.id) ?? false}
              isAlive={aliveTabIds?.has(tab.id) ?? false}
              canDrag={state.visibleTabs.length > 1}
              onSelect={handleSelectTab}
              onContextMenu={actions.handleOpenContextMenu}
              onClose={closeTab}
            />
          ))}
        </div>

        <AiOverflowMenu
          overflowTabs={state.overflowTabs}
          overflowRef={refs.overflowRef}
          isOverflowOpen={state.isOverflowOpen}
          tr={helpers.tr}
          getTabLabel={helpers.getTabLabel}
          getIconKey={getIconKey}
          sleepingTabIds={sleepingTabIds}
          onToggleOpen={handleToggleOverflow}
          onCloseMenu={handleCloseOverflow}
          onSelectTab={handleOverflowSelectTab}
          onContextMenu={actions.handleOpenContextMenu}
          onCloseTab={closeTab}
        />

        <div className="flex shrink-0">
          {/* Mirror the PDF focus control at the right edge: the tooltip opens
              into the strip band instead of asking to flip over the content. */}
          <ToolbarButton
            icon={SettingsToolbarIcon}
            tooltip={t('settings')}
            tooltipSide="left"
            tooltipAvoidCollisions={false}
            size="compact"
            onClick={handleOpenSettings}
          />
        </div>

        {hasFocusControl && (
          <div className="flex shrink-0">
            <ToolbarButton
              icon={FocusToolbarIcon}
              tooltip={t('ai_focus')}
              tooltipSide="left"
              tooltipAvoidCollisions={false}
              size="compact"
              onClick={handleToggleFocus}
            />
          </div>
        )}
      </div>

      <AiTabContextMenu
        contextMenu={state.contextMenu}
        contextMenuTab={state.contextMenuTab}
        tabsCount={tabs.length}
        contextMenuRef={refs.contextMenuRef}
        triggerRef={refs.contextMenuTriggerRef}
        tr={helpers.tr}
        onCloseTab={closeTab}
        onDismiss={handleDismissContextMenu}
      />

      {typeof document !== 'undefined' &&
        createPortal(
          <PinAiProjectDialog
            isOpen={isPinOpen}
            onClose={() => setIsPinOpen(false)}
            tabs={tabs}
            initialTabId={pinTabId}
            aiSites={aiSites}
            getTabUrl={getTabUrl}
            onSave={handleSavePin}
          />,
          document.body
        )}
    </div>
  )
}

export default memo(AiTabStrip)
