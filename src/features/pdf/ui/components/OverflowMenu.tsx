import { MenuSurface } from '@app/components/ui/menu'
import { useNativeViewOcclusion, useTabOverflowMenu } from '@shared/hooks'
import {
  IconButton,
  TabOverflowMenuShell,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PdfTab } from '../../hooks/types'
import { useDismissLayer } from '../hooks/useDismissLayer'
import type { PdfTabActions } from './pdfTabStripUtils'

interface OverflowMenuProps extends PdfTabActions {
  overflowTabs: PdfTab[]
}

interface OverflowTabRowProps extends PdfTabActions {
  tab: PdfTab
  onSelect: (tabId: string) => void
  onClose: (tabId: string) => void
}

function OverflowTabRow({
  tab,
  getTabLabel,
  getTabIcon,
  onOpenContextMenu,
  onSelect,
  onClose
}: OverflowTabRowProps) {
  const { t } = useTranslation()
  const label = getTabLabel(tab)
  const labelRef = useRef<HTMLSpanElement>(null)
  const [isLabelTruncated, setIsLabelTruncated] = useState(false)

  useLayoutEffect(() => {
    const labelElement = labelRef.current
    if (!labelElement) return
    const measure = () => {
      const next = labelElement.scrollWidth > labelElement.clientWidth
      setIsLabelTruncated((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(labelElement)
    return () => observer.disconnect()
  }, [label])

  return (
    <div
      role="group"
      aria-label={label}
      className="group hover:bg-default flex min-h-8 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors"
      onContextMenu={(event) => onOpenContextMenu(event, tab.id)}
    >
      <Tooltip disabled={!isLabelTruncated}>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-overflow-tab=""
            className="focus-visible:ring-focus text-foreground flex min-w-0 flex-1 items-center gap-2 rounded-md text-start transition-colors focus-visible:ring-2 focus-visible:outline-none"
            onClick={() => onSelect(tab.id)}
            aria-label={label}
          >
            <span className="text-muted group-hover:text-foreground flex shrink-0 items-center transition-colors [&>svg]:h-3.5 [&>svg]:w-3.5">
              {getTabIcon(tab)}
            </span>
            <span
              ref={labelRef}
              className="text-sn-12 text-foreground min-w-0 flex-1 truncate font-medium"
            >
              {label}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <IconButton
            type="button"
            size="compact"
            variant="ghost"
            aria-label={`${t('tab_close', { defaultValue: 'Close tab' })}: ${label}`}
            className="text-muted hover:bg-danger/10 hover:text-danger size-7 shrink-0 rounded-md opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100 pointer-coarse:opacity-100"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onClose(tab.id)
            }}
          >
            <AppIcon icon={Cancel01Icon} size={14} />
          </IconButton>
        </TooltipTrigger>
        <TooltipContent side="bottom">{`${t('tab_close', { defaultValue: 'Close tab' })}: ${label}`}</TooltipContent>
      </Tooltip>
    </div>
  )
}

function OverflowMenu({
  overflowTabs,
  getTabLabel,
  getTabIcon,
  onSetActiveTab,
  onCloseTab,
  onOpenContextMenu
}: OverflowMenuProps) {
  const { t } = useTranslation()
  const overflowRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const { surfaceRef, triggerRef, menuPlacement, menuMaxHeight } = useTabOverflowMenu(isOpen)

  // The list is anchored in the PDF tab strip and can extend over the Drive
  // page's native view. Only the PDF pane steps aside for it; the AI pane and
  // the rest of the app keep their layers.
  useNativeViewOcclusion(isOpen, 'pdf')

  const closeAndRestoreFocus = useCallback(() => {
    setIsOpen(false)
    triggerRef.current?.focus()
  }, [triggerRef])

  // Outside `mousedown` closes; Escape is captured on `window` (inside the
  // hook) so it runs before React Aria's global tooltip handler, which stops
  // keydown propagation at `document` while a tooltip is open (the focused
  // tab button is itself a tooltip trigger).
  useDismissLayer({
    isOpen,
    getContainer: () => [
      overflowRef.current,
      document.querySelector<HTMLElement>('[data-tab-overflow-menu="pdf"]')
    ],
    onDismiss: () => setIsOpen(false),
    onEscape: closeAndRestoreFocus
  })

  const handleSelectTab = useCallback(
    (tabId: string) => {
      onSetActiveTab(tabId)
      setIsOpen(false)
    },
    [onSetActiveTab]
  )

  const moreLabel = t('tab_more', { defaultValue: 'More tabs' })

  return (
    <TabOverflowMenuShell
      wrapperRef={overflowRef}
      triggerRef={triggerRef}
      isOpen={isOpen}
      onToggleOpen={() => setIsOpen((isPreviousOpen) => !isPreviousOpen)}
      label={moreLabel}
      menuId="pdf"
      placement={menuPlacement}
      triggerSize="compact"
      tooltipSide="bottom"
    >
      <MenuSurface
        ref={surfaceRef}
        role="dialog"
        aria-label={moreLabel}
        className="custom-scrollbar w-[min(300px,calc(100vw-16px))] min-w-[240px] overflow-y-auto overscroll-contain"
        style={{ maxHeight: menuMaxHeight }}
        onKeyDown={(event) => {
          // The dialog sits inside the tablist row, whose roving handler
          // owns ArrowLeft/ArrowRight/Home/End — keep those keys local.
          if (
            event.key === 'ArrowLeft' ||
            event.key === 'ArrowRight' ||
            event.key === 'Home' ||
            event.key === 'End'
          ) {
            event.stopPropagation()
            if (event.key === 'Home' || event.key === 'End') {
              const buttons = [
                ...event.currentTarget.querySelectorAll<HTMLElement>('[data-overflow-tab]')
              ]
              if (buttons.length > 0) {
                event.preventDefault()
                buttons[event.key === 'Home' ? 0 : buttons.length - 1]?.focus()
              }
            }
            return
          }
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          const buttons = [
            ...event.currentTarget.querySelectorAll<HTMLElement>('[data-overflow-tab]')
          ]
          if (buttons.length === 0) return
          const currentIndex = buttons.indexOf(document.activeElement as HTMLElement)
          const delta = event.key === 'ArrowDown' ? 1 : -1
          const nextIndex =
            currentIndex === -1
              ? delta > 0
                ? 0
                : buttons.length - 1
              : (currentIndex + delta + buttons.length) % buttons.length
          event.preventDefault()
          event.stopPropagation()
          buttons[nextIndex]?.focus()
        }}
      >
        {overflowTabs.map((tab) => (
          <OverflowTabRow
            key={tab.id}
            tab={tab}
            getTabLabel={getTabLabel}
            getTabIcon={getTabIcon}
            onSetActiveTab={onSetActiveTab}
            onCloseTab={onCloseTab}
            onOpenContextMenu={onOpenContextMenu}
            onSelect={handleSelectTab}
            onClose={onCloseTab}
          />
        ))}
      </MenuSurface>
    </TabOverflowMenuShell>
  )
}

export default memo(OverflowMenu)
