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
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  isPdfZoomAtMaxScale,
  isPdfZoomAtMinScale,
  PDF_ZOOM_PRESET_PERCENTS
} from '../../constants/pdfZoom'
import { useDismissLayer } from '../hooks/useDismissLayer'
import type { CurrentScaleComponent, ZoomComponent } from './PdfZoomControls'

export const PDF_TOOLBAR_IDLE_CLASS =
  'border border-transparent text-muted hover:bg-surface-secondary hover:text-foreground'

type MenuVertical = 'top' | 'bottom'
type MenuHorizontal = 'left' | 'right'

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

/**
 * The narrow-toolbar overflow menu.
 *
 * Below ~560 px the secondary controls move here instead of disappearing:
 * page navigation, zoom and search stay inline. The trigger, positioning and
 * keyboard behaviour live together so the parent toolbar is only a layout.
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
  const [vertical, setVertical] = useState<MenuVertical>('top')
  const [horizontal, setHorizontal] = useState<MenuHorizontal>('left')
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

  // Keep the menu inside the visible toolbar band: positioning on open.
  useEffect(() => {
    if (!isOpen) return
    const menu = menuRef.current

    // Keep the menu inside the visible toolbar band: prefer opening upward,
    // but flip below the trigger (and to the other edge horizontally) when the
    // available space is too small. jsdom reports zero sizes, in which case the
    // defaults stay in place.
    const trigger = triggerRef.current
    if (trigger && menu) {
      const triggerRect = trigger.getBoundingClientRect()
      const menuRect = menu.getBoundingClientRect()
      const spaceAbove = triggerRect.top
      const spaceBelow = window.innerHeight - triggerRect.bottom
      const nextVertical: MenuVertical =
        menuRect.height <= 0
          ? 'top'
          : spaceAbove >= menuRect.height + MENU_GAP || spaceAbove > spaceBelow
            ? 'top'
            : 'bottom'

      // The menu is left-aligned by default. Flip it to the right edge of the
      // trigger only when the left-aligned box would cross the right edge of
      // the window: the trigger sits near the *left* edge in this toolbar, so
      // a right-aligned menu would hang off-screen instead of fixing anything.
      const spaceToRight = window.innerWidth - triggerRect.left
      const isOverflowingRight = menuRect.width > 0 && spaceToRight < menuRect.width + MENU_GAP
      const canFlipLeft = triggerRect.right - menuRect.width - MENU_GAP >= 0
      setVertical(nextVertical)
      setHorizontal(isOverflowingRight && canFlipLeft ? 'right' : 'left')
    }
  }, [isOpen])

  // Outside `pointerdown` dismisses. Escape is deliberately NOT bound here:
  // it is handled only by the menu's React handler above, because a document
  // listener would let the same key also close the surrounding layer.
  useDismissLayer({
    isOpen,
    getContainer: () => containerRef.current,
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
      {isOpen && (
        <MenuSurface
          ref={setMenuRef}
          className={cn(
            'z-dropdown custom-scrollbar absolute max-h-[70dvh] w-[min(12rem,calc(100vw_-_1rem))] overflow-y-auto overscroll-contain',
            vertical === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
            horizontal === 'left' ? 'start-0' : 'end-0'
          )}
        >
          {onToggleThumbnailRail && (
            <MenuItem
              icon={<AppIcon icon={SidebarLeftIcon} size={16} />}
              aria-pressed={isThumbnailRailOpen}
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
              aria-pressed={isWheelPageTurnEnabled}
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
            aria-pressed={isPanMode}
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
                      close(true)
                    }}
                  >
                    {isAtMinScale ? t('zoom_min_reached') : t('zoom_out')}
                  </MenuItem>
                )
              }}
            </ZoomOut>
          )}
          {isNarrowToolbar && (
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
                      close(true)
                    }}
                  >
                    {isAtMaxScale ? t('zoom_max_reached') : t('zoom_in')}
                  </MenuItem>
                )
              }}
            </ZoomIn>
          )}
          {isNarrowToolbar && (
            <CurrentScale>
              {(scaleProps) => (
                <>
                  <div role="separator" className="bg-default mx-1.5 my-1 h-px" />
                  {PDF_ZOOM_PRESET_PERCENTS.map((preset) => (
                    <MenuItem
                      key={preset}
                      onClick={() => {
                        scaleProps.zoomTo?.(preset / 100)
                        close(true)
                      }}
                    >
                      {preset}%
                    </MenuItem>
                  ))}
                  <MenuItem
                    onClick={() => {
                      scaleProps.fitWidth?.()
                      close(true)
                    }}
                  >
                    {t('fit_width')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      scaleProps.fitPage?.()
                      close(true)
                    }}
                  >
                    {t('fit_page')}
                  </MenuItem>
                </>
              )}
            </CurrentScale>
          )}
        </MenuSurface>
      )}
    </div>
  )
}

export default PdfToolbarCompactMenu
