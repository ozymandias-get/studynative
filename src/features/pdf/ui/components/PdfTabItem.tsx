import {
  IconButton,
  TabPill,
  TabPillIcon,
  TabPillLabel,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { TAB_ACTIVE_CLASS, TAB_IDLE_CLASS } from '@shared/ui/tabStripChrome'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'

import type { PdfTab } from '../../hooks/types'
import type { PdfTabActions } from './pdfTabStripUtils'

type PdfTabDropSide = 'before' | 'after'

interface PdfTabItemProps extends PdfTabActions {
  tab: PdfTab
  isActive: boolean
  /** This pill is the one being dragged by the pointer. */
  isDragging: boolean
  /** Where the dragged pill would be inserted relative to this one, or null. */
  dropSide: PdfTabDropSide | null
  /** Dragging only makes sense while more than one tab is visible. */
  canDrag?: boolean
  buttonRef?: (el: HTMLButtonElement | null, tabId: string) => void
}

function PdfTabItem({
  tab,
  isActive,
  isDragging,
  dropSide,
  getTabLabel,
  getTabIcon,
  tr,
  onSetActiveTab,
  onCloseTab,
  onOpenContextMenu,
  canDrag = true,
  buttonRef
}: PdfTabItemProps) {
  const label = getTabLabel(tab)
  const labelRef = useRef<HTMLSpanElement>(null)
  const [isLabelTruncated, setIsLabelTruncated] = useState(false)
  const closeLabel = `${tr('tab_close', 'Close')}: ${label}`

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

  // Stable per-tab ref callback (memo-safe: identity depends only on the
  // stable `buttonRef` and the immutable `tab.id`).
  const handleButtonRef = useCallback(
    (el: HTMLButtonElement | null) => buttonRef?.(el, tab.id),
    [buttonRef, tab.id]
  )

  const handleActivate = useCallback(() => onSetActiveTab(tab.id), [onSetActiveTab, tab.id])

  const handleClose = useCallback(() => {
    onCloseTab(tab.id)
  }, [onCloseTab, tab.id])

  // Long file names shrink within the measured capacity instead of pushing the
  // add/overflow controls out of the row.
  return (
    <div
      className={`group relative min-w-0 ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''} ${
        isDragging ? 'opacity-45' : ''
      } ${
        dropSide === 'before'
          ? 'before:bg-accent before:absolute before:inset-y-1 before:-start-0.5 before:z-10 before:w-0.5 before:rounded-full'
          : ''
      } ${
        dropSide === 'after'
          ? 'after:bg-accent after:absolute after:inset-y-1 after:-end-0.5 after:z-10 after:w-0.5 after:rounded-full'
          : ''
      }`}
      data-pdf-tab=""
      data-tab-id={tab.id}
      draggable={canDrag}
    >
      <Tooltip disabled={!isLabelTruncated}>
        <TooltipTrigger asChild>
          <TabPill
            key={tab.id}
            ref={handleButtonRef}
            isActive={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={handleActivate}
            onAuxClick={(event) => {
              if (event.button !== 1) return
              event.preventDefault()
              handleClose()
            }}
            onContextMenu={(event) => onOpenContextMenu(event, tab.id)}
            aria-label={label}
            withControls
            className={isActive ? TAB_ACTIVE_CLASS : TAB_IDLE_CLASS}
          >
            <TabPillIcon>{getTabIcon(tab)}</TabPillIcon>
            <TabPillLabel ref={labelRef} isActive={isActive} data-pdf-tab-label="">
              {label}
            </TabPillLabel>
          </TabPill>
        </TooltipTrigger>
        <TooltipContent side="top">{label}</TooltipContent>
      </Tooltip>

      {/* Not hover-only: the pill's `pr-10` (40px) reserves 4px inset + this
          24px button + 12px clearance, so the label never reaches the control
          while the tab strip's capacity estimate keeps that reserve available. */}
      <Tooltip>
        <TooltipTrigger asChild>
          <IconButton
            type="button"
            size="compact"
            variant="ghost"
            aria-label={closeLabel}
            onClick={handleClose}
            className={`text-muted hover:bg-danger/10 hover:text-danger motion-normal absolute inset-y-0 end-1 z-10 my-auto rounded-md border-0 bg-transparent p-0 transition-opacity focus-visible:opacity-100 ${
              isActive
                ? 'opacity-80 hover:opacity-100'
                : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:opacity-100 motion-reduce:opacity-100 pointer-coarse:opacity-100'
            }`}
          >
            <AppIcon icon={Cancel01Icon} size={14} />
          </IconButton>
        </TooltipTrigger>
        <TooltipContent side="top">{closeLabel}</TooltipContent>
      </Tooltip>
    </div>
  )
}

export default memo(PdfTabItem)
