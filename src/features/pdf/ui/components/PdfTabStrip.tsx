import { TabCloseContextMenu } from '@app/components/ui/tab-close-context-menu'
import { useAppearance } from '@app/providers'
import { useTabStripReorder, useTabStripRoving } from '@shared/hooks'
import { TabStripHomeButton, ToolbarButton } from '@shared/ui/components/primitives'
import {
  TAB_STRIP_BAR_CLASS,
  TAB_STRIP_DIVIDER_CLASS,
  TAB_STRIP_ROW_CLASS
} from '@shared/ui/tabStripChrome'
import { AppIcon } from '@ui/components/Icons'

import { Maximize02Icon, PlusSignIcon } from '@hugeicons/core-free-icons'
import {
  memo,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import type { PdfTab } from '../../hooks/types'
import { useDismissLayer } from '../hooks/useDismissLayer'
import OverflowMenu from './OverflowMenu'
import PdfTabItem from './PdfTabItem'
import type { ContextMenuState, PdfTabActions } from './pdfTabStripUtils'
import {
  computeTabVisibility,
  getDesiredPdfTabWidth,
  getMaxVisibleTabs,
  getPdfTabStripChromeWidth,
  resolveVisiblePdfTabCount
} from './pdfTabStripUtils'
import { usePdfTabStripDerived } from './usePdfTabStripDerived'
import { getResizeObserverInlineSize } from './usePdfViewerLayout'

interface PdfTabStripProps {
  tabs: PdfTab[]
  activeTabId: string
  onSetActiveTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onMoveTab: (tabId: string, targetId: string, placeAfter: boolean) => void
  onAddTab: () => void
  onHome?: () => void
}

const MaximizeToolbarIcon = ({ className }: { className?: string }) => (
  <AppIcon icon={Maximize02Icon} size={16} className={className} />
)

const AddToolbarIcon = ({ className }: { className?: string }) => (
  <AppIcon icon={PlusSignIcon} size={16} className={className} />
)

function getRowContentWidth(row: HTMLElement): number {
  const style = window.getComputedStyle(row)
  return (
    row.clientWidth -
    (Number.parseFloat(style.paddingLeft) || 0) -
    (Number.parseFloat(style.paddingRight) || 0)
  )
}

function PdfTabStrip({
  tabs,
  activeTabId,
  onSetActiveTab,
  onCloseTab,
  onMoveTab,
  onAddTab,
  onHome
}: PdfTabStripProps) {
  const { t, getTabLabel, getTabIcon, isPdfHomeActive } = usePdfTabStripDerived(tabs, activeTabId)
  const focusMode = useAppearance((s) => s.focusMode)
  const toggleFocusMode = useAppearance((s) => s.toggleFocusMode)
  const rowRef = useRef<HTMLDivElement>(null)
  const contextMenuRef = useRef<HTMLDivElement | null>(null)
  const contextMenuTriggerRef = useRef<HTMLElement | null>(null)
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [maxVisibleTabs, setMaxVisibleTabs] = useState(3)
  const previousTabCountRef = useRef(tabs.length)

  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeTabId) ?? null,
    [tabs, activeTabId]
  )
  // Same rule the removed dock's PDF focus tool used: a real file or a Drive
  // tab can enter focus; an empty placeholder tab cannot.
  const isFocusable = Boolean(activeTab && (activeTab.file || activeTab.kind === 'drive'))
  const handleTogglePdfFocus = useCallback(() => {
    if (isFocusable) toggleFocusMode('pdf')
  }, [isFocusable, toggleFocusMode])

  // Closing a tab unmounts the focused close/pill button. If the browser drops
  // focus to the body, move it to the newly active tab instead of leaving the
  // strip without a focus target.
  useEffect(() => {
    const previousCount = previousTabCountRef.current
    previousTabCountRef.current = tabs.length
    if (tabs.length >= previousCount) return

    const active = document.activeElement
    if (active && active !== document.body && active.isConnected) return

    const activePill = rowRef.current?.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"]'
    )
    if (activePill) {
      activePill.focus()
      return
    }
    // The last tab closed and the strip itself unmounted: move focus to the
    // empty-state primary action instead of leaving it on the body.
    if (tabs.length === 0) {
      document.querySelector<HTMLElement>('[data-pdf-empty-cta]')?.focus()
    }
  }, [tabs.length])

  const getInitialCapacity = useCallback(
    (width: number) => {
      // Reserve the overflow button only when there really will be an
      // overflow: before it is rendered it consumes no row space.
      const withoutOverflow = getMaxVisibleTabs(width, !!onHome, { hasOverflow: false })
      return tabsRef.current.length > withoutOverflow
        ? getMaxVisibleTabs(width, !!onHome, { hasOverflow: true })
        : withoutOverflow
    },
    [onHome]
  )

  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const width = getResizeObserverInlineSize(entries)
      if (width > 0) {
        setMaxVisibleTabs(getInitialCapacity(width))
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [getInitialCapacity])

  // Opening, closing or renaming a tab changes how much room the pills need.
  // Reset to the width-based estimate; the measurement pass below trims it.
  const tabContentSignature = tabs
    .map((tab) => `${tab.id}:${tab.title ?? ''}:${tab.file?.name ?? ''}`)
    .join('|')
  const lastTabContentSignatureRef = useRef(tabContentSignature)
  useLayoutEffect(() => {
    if (lastTabContentSignatureRef.current === tabContentSignature) return
    lastTabContentSignatureRef.current = tabContentSignature

    const row = rowRef.current
    const width = row ? getRowContentWidth(row) : 0
    if (width > 0) setMaxVisibleTabs(getInitialCapacity(width))
  }, [getInitialCapacity, tabContentSignature])

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row || row.clientWidth <= 0) return

    const renderedTabs = [...row.querySelectorAll<HTMLElement>('[data-pdf-tab]')]
    if (renderedTabs.length === 0 && maxVisibleTabs > 0) return

    // `clientWidth` includes the row's horizontal padding; the ResizeObserver
    // path measures the content box, so remove the padding here too.
    const contentWidth = getRowContentWidth(row)
    const hasOverflow = tabs.length > renderedTabs.length
    const available = contentWidth - getPdfTabStripChromeWidth(!!onHome, hasOverflow)
    const tabWidths = renderedTabs.map((tab) => {
      const label = tab.querySelector<HTMLElement>('[data-pdf-tab-label]')
      const clippedText = label ? Math.max(0, label.scrollWidth - label.clientWidth) : 0
      return getDesiredPdfTabWidth(tab.offsetWidth, clippedText)
    })

    const next = resolveVisiblePdfTabCount({
      current: maxVisibleTabs,
      tabWidths,
      availableWidth: available,
      hasOverflow
    })
    if (next !== maxVisibleTabs) setMaxVisibleTabs(next)
  }, [maxVisibleTabs, tabs, activeTabId, onHome])

  const { visibleTabs, overflowTabs } = useMemo(
    () => computeTabVisibility(tabs, activeTabId, maxVisibleTabs),
    [tabs, activeTabId, maxVisibleTabs]
  )

  const { draggedId, dropTarget, rowDragHandlers } = useTabStripReorder({ onReorder: onMoveTab })

  const { setTabButtonRef, handleRowKeyDown } = useTabStripRoving({
    visibleTabs,
    activeTabId,
    onSetActiveTab
  })

  const handleOpenContextMenu = useCallback((event: ReactMouseEvent, tabId: string) => {
    event.preventDefault()
    event.stopPropagation()

    contextMenuTriggerRef.current =
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null

    // The menu measures itself and clamps to the viewport, so translated or
    // scaled menus cannot overflow.
    setContextMenu({
      tabId,
      x: event.clientX,
      y: event.clientY
    })
  }, [])

  // The menu is a portal rendered by `TabContextMenu`, addressed by id rather
  // than a ref this strip owns, so the container is resolved per press.
  useDismissLayer({
    isOpen: contextMenu !== null,
    getContainer: () => document.getElementById('tab-context-menu'),
    onDismiss: () => setContextMenu(null)
  })

  if (!tabs || tabs.length === 0) return null

  const contextMenuTab = contextMenu ? tabs.find((tab) => tab.id === contextMenu.tabId) : undefined

  // The action bundle both the visible pills and the overflow menu carry.
  const tabActions: PdfTabActions = {
    getTabLabel,
    getTabIcon,
    onSetActiveTab,
    onCloseTab,
    onOpenContextMenu: handleOpenContextMenu
  }

  return (
    <div className={TAB_STRIP_BAR_CLASS}>
      <div ref={rowRef} className={TAB_STRIP_ROW_CLASS} {...rowDragHandlers}>
        {onHome && (
          <>
            <TabStripHomeButton
              isActive={isPdfHomeActive}
              size="compact"
              tooltip={t('pdf_home')}
              onClick={onHome}
            />
            {tabs.length > 0 && <div className={TAB_STRIP_DIVIDER_CLASS} aria-hidden />}
          </>
        )}
        <div
          role="tablist"
          aria-label={t('pdf_tablist_label', { defaultValue: 'PDF tabs' })}
          className="flex min-w-0 flex-1 items-center gap-1.5"
          onKeyDown={handleRowKeyDown}
        >
          {visibleTabs.map((tab) => (
            <PdfTabItem
              key={tab.id}
              tab={tab}
              isActive={tab.id === activeTabId}
              isDragging={draggedId === tab.id}
              canDrag={visibleTabs.length > 1}
              dropSide={
                dropTarget?.tabId === tab.id ? (dropTarget.placeAfter ? 'after' : 'before') : null
              }
              {...tabActions}
              buttonRef={setTabButtonRef}
            />
          ))}
        </div>

        {overflowTabs.length > 0 && <OverflowMenu overflowTabs={overflowTabs} {...tabActions} />}

        {focusMode !== 'pdf' && (
          <div className="flex shrink-0">
            {/* Same top-edge rule as the AI strip: keep the bubble in the DOM
                strip band instead of asking it to flip over the content. */}
            <ToolbarButton
              icon={MaximizeToolbarIcon}
              tooltip={isFocusable ? t('pdf_focus') : t('pdf_focus_no_doc')}
              tooltipSide="left"
              tooltipAvoidCollisions={false}
              size="compact"
              disabled={!isFocusable}
              onClick={handleTogglePdfFocus}
            />
          </div>
        )}

        <div className="flex shrink-0">
          <ToolbarButton
            icon={AddToolbarIcon}
            tooltip={t('add_pdf')}
            tooltipSide="left"
            tooltipAvoidCollisions={false}
            size="compact"
            onClick={onAddTab}
          />
        </div>
      </div>

      <TabCloseContextMenu
        contextMenu={contextMenu}
        tabId={contextMenuTab?.id}
        contextMenuRef={contextMenuRef}
        triggerRef={contextMenuTriggerRef}
        closeLabel={t('tab_close', { defaultValue: 'Close' })}
        occlusionTarget="pdf"
        id="tab-context-menu"
        onCloseTab={onCloseTab}
        onDismiss={() => setContextMenu(null)}
      />
    </div>
  )
}

export default memo(PdfTabStrip)
