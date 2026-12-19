import { MenuItem, MenuSurface } from '@app/components/ui/menu'
import { useMenuKeyboardNavigation } from '@app/components/ui/useMenuKeyboardNavigation'
import { cn } from '@shared/lib/uiUtils'
import { IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import {
  HandGripIcon,
  Layout01Icon,
  MoreHorizontalIcon,
  RefreshIcon,
  SidebarLeftIcon,
  SquareIcon,
  ZoomInIcon,
  ZoomOutIcon
} from '@hugeicons/core-free-icons'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import {
  isPdfZoomAtMaxScale,
  isPdfZoomAtMinScale,
  PDF_ZOOM_PRESET_PERCENTS,
  pdfZoomPercent
} from '../../constants/pdfZoom'
import { useDismissLayer } from '../hooks/useDismissLayer'
import type { CurrentScaleComponent, ZoomComponent } from './PdfZoomControls'

export const PDF_TOOLBAR_IDLE_CLASS =
  'border border-transparent text-muted hover:bg-surface-secondary hover:text-foreground'

/** Gap between the compact menu and its trigger, in pixels. */
const MENU_GAP = 8

interface PdfToolbarCompactMenuProps {
  thumbnailRailOpen: boolean
  onToggleThumbnailRail?: () => void
  wheelPageTurnEnabled: boolean
  onToggleWheelPageTurn?: () => void
  panMode: boolean
  onTogglePanMode: () => void
  onReload?: () => void
  isNarrowToolbar: boolean
  ZoomIn: ZoomComponent
  ZoomOut: ZoomComponent
  CurrentScale: CurrentScaleComponent
}

interface MenuPosition {
  top: number
  left: number
  maxHeight: number
}

/**
 * The narrow-toolbar overflow menu.
 *
 * Below ~560 px the secondary controls move here instead of disappearing:
 * page navigation, zoom and search stay inline. The trigger, positioning and
 * keyboard behaviour live together so the parent toolbar is only a layout.
 * The surface portals to the document body so ancestor `overflow-hidden`
 * panels cannot clip it.
 */
function PdfToolbarCompactMenu({
  thumbnailRailOpen: isThumbnailRailOpen,
  onToggleThumbnailRail,
  wheelPageTurnEnabled: isWheelPageTurnEnabled,
  onToggleWheelPageTurn,
  panMode: isPanMode,
  onTogglePanMode,
  onReload,
  isNarrowToolbar,
  ZoomIn,
  ZoomOut,
  CurrentScale
}: PdfToolbarCompactMenuProps) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const close = useCallback((shouldReturnFocus = false) => {
    setIsOpen(false)
    if (shouldReturnFocus) triggerRef.current?.focus()
  }, [])

  // Shared ARIA menu keyboard contract: first item on open, arrow/Home/End
  // movement, Escape and focus restoration. The toolbar menu cycles at the
  // ends like a menu button, while the shared context-menu default does not.
  const setMenuRef = useMenuKeyboardNavigation(menuRef, {
    onClose: () => close(true),
    triggerRef,
    wrap: true
  })

  // Position before paint so the portalled menu never flashes at the wrong edge.
  useLayoutEffect(() => {
    if (!isOpen) {
      setMenuPosition(null)
      return
    }

    const updatePlacement = () => {
      const trigger = triggerRef.current
      const menu = menuRef.current
      if (!trigger || !menu) return

      const triggerRect = trigger.getBoundingClientRect()
      const menuRect = menu.getBoundingClientRect()
      const menuWidth = menuRect.width || menu.offsetWidth || 192
      const menuHeight = menuRect.height || menu.offsetHeight || 0
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      const margin = 8
      const spaceAbove = Math.max(0, triggerRect.top - MENU_GAP - margin)
      const spaceBelow = Math.max(0, viewportHeight - triggerRect.bottom - MENU_GAP - margin)
      const openAbove = menuHeight <= 0 || spaceAbove >= menuHeight || spaceAbove > spaceBelow

      const rawTop = openAbove
        ? triggerRect.top - MENU_GAP - menuHeight
        : triggerRect.bottom + MENU_GAP
      const maxTop = Math.max(margin, viewportHeight - menuHeight - margin)
      const top = Math.min(Math.max(margin, rawTop), maxTop)

      const overflowsRight = triggerRect.left + menuWidth + MENU_GAP > viewportWidth
      const canFlipToRightEdge = triggerRect.right - menuWidth >= margin
      const rawLeft =
        overflowsRight && canFlipToRightEdge ? triggerRect.right - menuWidth : triggerRect.left
      const maxLeft = Math.max(margin, viewportWidth - menuWidth - margin)
      const left = Math.min(Math.max(margin, rawLeft), maxLeft)

      const availableHeight = Math.max(96, openAbove ? spaceAbove : spaceBelow)
      setMenuPosition({
        top,
        left,
        maxHeight: Math.min(Math.round(viewportHeight * 0.7), availableHeight)
      })
    }

    updatePlacement()
    window.addEventListener('resize', updatePlacement)
    return () => window.removeEventListener('resize', updatePlacement)
  }, [isOpen, isNarrowToolbar])

  // Outside `pointerdown` dismisses. Escape is deliberately NOT bound here:
  // it is handled only by the menu's React handler above, because a document
  // listener would let the same key also close the surrounding layer.
  useDismissLayer({
    isOpen,
    getContainer: () => [containerRef.current, menuRef.current],
    onDismiss: close,
    eventType: 'pointerdown',
    dismissWhenContainerMissing: true
  })

  return (
    <div ref={containerRef} className="relative @min-[560px]:hidden">
      <WithTooltip label={t('pdf_more_tools')}>
        <IconButton
          ref={triggerRef}
          type="button"
          variant="ghost"
          size="compact"
          onClick={() => setIsOpen((isPreviousOpen) => !isPreviousOpen)}
          aria-label={t('pdf_more_tools')}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          className={cn(PDF_TOOLBAR_IDLE_CLASS, 'motion-normal transition-colors')}
          data-testid="pdf-toolbar-more"
        >
          <AppIcon icon={MoreHorizontalIcon} size={14} />
        </IconButton>
      </WithTooltip>
      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <MenuSurface
            ref={setMenuRef}
            className={cn(
              'z-dropdown custom-scrollbar fixed w-[min(12rem,calc(100vw_-_1rem))] overflow-y-auto overscroll-contain',
              !menuPosition && 'invisible'
            )}
            style={{
              top: menuPosition?.top ?? -9999,
              left: menuPosition?.left ?? -9999,
              maxHeight: menuPosition?.maxHeight
            }}
          >
            {onToggleThumbnailRail && (
              <MenuItem
                icon={<AppIcon icon={SidebarLeftIcon} size={16} />}
                checked={isThumbnailRailOpen}
                onClick={() => {
                  onToggleThumbnailRail()
                  close(true)
                }}
              >
                {t('pdf_thumbnails')}
              </MenuItem>
            )}
            {onToggleWheelPageTurn && (
              <MenuItem
                icon={
                  isWheelPageTurnEnabled ? (
                    <AppIcon icon={SquareIcon} size={16} />
                  ) : (
                    <AppIcon icon={Layout01Icon} size={16} />
                  )
                }
                checked={isWheelPageTurnEnabled}
                onClick={() => {
                  onToggleWheelPageTurn()
                  close(true)
                }}
              >
                {isWheelPageTurnEnabled ? t('pdf_page_mode') : t('pdf_flow_mode')}
              </MenuItem>
            )}
            <MenuItem
              icon={<AppIcon icon={HandGripIcon} size={16} />}
              checked={isPanMode}
              onClick={() => {
                onTogglePanMode()
                close(true)
              }}
            >
              {t('pdf_pan_mode')}
            </MenuItem>
            {onReload && (
              <MenuItem
                icon={<AppIcon icon={RefreshIcon} size={16} />}
                onClick={() => {
                  onReload()
                  close(true)
                }}
              >
                {t('ctx_reload')}
              </MenuItem>
            )}
            {/* Below 420px the inline zoom group is hidden so search keeps usable
                width; the same actions stay reachable here. */}
            {isNarrowToolbar && (
              <>
                <div role="separator" className="bg-default mx-1.5 my-1 h-px" />
                <ZoomOut>
                  {(zoomProps) => {
                    const isAtMinScale = isPdfZoomAtMinScale(zoomProps.scale)
                    return (
                      <MenuItem
                        icon={<AppIcon icon={ZoomOutIcon} size={16} />}
                        disabled={isAtMinScale}
                        onClick={() => {
                          if (isAtMinScale) return
                          zoomProps.onClick()
                        }}
                      >
                        {isAtMinScale ? t('zoom_min_reached') : t('zoom_out')}
                      </MenuItem>
                    )
                  }}
                </ZoomOut>
                <ZoomIn>
                  {(zoomProps) => {
                    const isAtMaxScale = isPdfZoomAtMaxScale(zoomProps.scale)
                    return (
                      <MenuItem
                        icon={<AppIcon icon={ZoomInIcon} size={16} />}
                        disabled={isAtMaxScale}
                        onClick={() => {
                          if (isAtMaxScale) return
                          zoomProps.onClick()
                        }}
                      >
                        {isAtMaxScale ? t('zoom_max_reached') : t('zoom_in')}
                      </MenuItem>
                    )
                  }}
                </ZoomIn>
              </>
            )}
            {isNarrowToolbar && (
              <CurrentScale>
                {(scaleProps) => {
                  const pct = pdfZoomPercent(scaleProps.scale)
                  const fitMode = scaleProps.fitMode ?? null
                  return (
                    <>
                      <div role="separator" className="bg-default mx-1.5 my-1 h-px" />
                      {PDF_ZOOM_PRESET_PERCENTS.map((preset) => {
                        const isActive = pct === preset && fitMode === null
                        return (
                          <MenuItem
                            key={preset}
                            checked={isActive}
                            disabled={!scaleProps.zoomTo}
                            className={
                              isActive ? 'text-accent bg-default font-semibold' : undefined
                            }
                            onClick={() => {
                              if (!scaleProps.zoomTo) return
                              scaleProps.zoomTo(preset / 100)
                              close(true)
                            }}
                          >
                            {preset}%
                          </MenuItem>
                        )
                      })}
                      <MenuItem
                        checked={fitMode === 'fitWidth'}
                        disabled={!scaleProps.fitWidth}
                        className={
                          fitMode === 'fitWidth'
                            ? 'text-accent bg-default font-semibold'
                            : undefined
                        }
                        onClick={() => {
                          if (!scaleProps.fitWidth) return
                          scaleProps.fitWidth()
                          close(true)
                        }}
                      >
                        {t('fit_width')}
                      </MenuItem>
                      <MenuItem
                        checked={fitMode === 'fitPage'}
                        disabled={!scaleProps.fitPage}
                        className={
                          fitMode === 'fitPage' ? 'text-accent bg-default font-semibold' : undefined
                        }
                        onClick={() => {
                          if (!scaleProps.fitPage) return
                          scaleProps.fitPage()
                          close(true)
                        }}
                      >
                        {t('fit_page')}
                      </MenuItem>
                    </>
                  )
                }}
              </CurrentScale>
            )}
          </MenuSurface>,
          document.body
        )}
    </div>
  )
}

export default PdfToolbarCompactMenu
