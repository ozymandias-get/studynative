import { MoreHorizontalIcon } from '@hugeicons/core-free-icons'
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import { createPortal } from 'react-dom'

import { ToolbarButton } from './ToolbarButton'

interface TabOverflowMenuShellProps {
  /** Controlled open state; the owner keeps the source of truth. */
  isOpen: boolean
  onToggleOpen: () => void
  /** Trigger tooltip text; owners reuse the same string as the dialog aria-label. */
  label: string
  triggerRef: RefObject<HTMLButtonElement | null>
  /** Wrapper row element, for the owner's outside-click detection. */
  wrapperRef?: RefObject<HTMLDivElement | null>
  /** Placement decided by `useTabOverflowMenu` in the owner. */
  placement: 'top' | 'bottom'
  /** Owner identifier used by outside-click guards to recognise the portal. */
  menuId?: string
  triggerSize?: ComponentProps<typeof ToolbarButton>['size']
  tooltipSide?: ComponentProps<typeof ToolbarButton>['tooltipSide']
  /**
   * The open surface element, built by the owner. The surface component
   * (MenuSurface) lives in the app layer above shared, so this shell owns
   * only the trigger and placement chrome around it, never the surface
   * recipe, width, or surface-specific keyboard handling.
   */
  children: ReactNode
}

/**
 * Controlled shell for a tab-strip overflow menu: the "more tabs" trigger
 * and the surface placement below/above the strip. Open-state ownership,
 * outside-click/Escape handling, native-view occlusion, the surface itself
 * and the tab rows stay with the owner (AI and PDF strips), because those
 * parts genuinely differ between the two.
 */
export function TabOverflowMenuShell({
  isOpen,
  onToggleOpen,
  label,
  triggerRef,
  wrapperRef,
  placement,
  menuId,
  triggerSize,
  tooltipSide,
  children
}: TabOverflowMenuShellProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [portalStyle, setPortalStyle] = useState<{
    top?: number
    bottom?: number
    left?: number
    right?: number
  } | null>(null)

  useLayoutEffect(() => {
    if (!isOpen) {
      setPortalStyle(null)
      return
    }
    const updatePlacement = () => {
      const trigger = triggerRef.current
      if (!trigger || typeof window === 'undefined') return
      const rect = trigger.getBoundingClientRect()
      const margin = 8
      const viewportWidth = window.innerWidth
      const isRtl =
        document.documentElement.dir === 'rtl' ||
        window.getComputedStyle(document.documentElement).direction === 'rtl'
      const menuWidth = menuRef.current?.offsetWidth ?? 0
      let horizontal: { left?: number; right?: number }
      if (menuWidth > 0) {
        const preferredLeft = isRtl ? rect.left : rect.right - menuWidth
        const maxLeft = Math.max(margin, viewportWidth - menuWidth - margin)
        horizontal = { left: Math.min(Math.max(margin, preferredLeft), maxLeft) }
      } else if (isRtl) {
        horizontal = { left: Math.max(margin, rect.left) }
      } else {
        horizontal = { right: Math.max(margin, viewportWidth - rect.right) }
      }
      const vertical =
        placement === 'top'
          ? { bottom: Math.max(margin, window.innerHeight - rect.top + margin) }
          : { top: rect.bottom + margin }
      const next = { ...vertical, ...horizontal }
      setPortalStyle((previous) =>
        previous &&
        previous.top === next.top &&
        previous.bottom === next.bottom &&
        previous.left === next.left &&
        previous.right === next.right
          ? previous
          : next
      )
    }
    updatePlacement()
    window.addEventListener('resize', updatePlacement)
    window.addEventListener('scroll', updatePlacement, true)
    return () => {
      window.removeEventListener('resize', updatePlacement)
      window.removeEventListener('scroll', updatePlacement, true)
    }
  }, [isOpen, placement, portalStyle, triggerRef])

  return (
    <div ref={wrapperRef} className="relative ms-auto shrink-0">
      <ToolbarButton
        ref={triggerRef}
        icon={MoreHorizontalIcon}
        size={triggerSize}
        tooltip={label}
        tooltipSide={tooltipSide}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={onToggleOpen}
      />

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            data-tab-overflow-menu={menuId}
            className="z-popover fixed"
            style={
              portalStyle
                ? { ...portalStyle, maxWidth: 'calc(100vw - 16px)' }
                : { visibility: 'hidden' }
            }
          >
            {children}
          </div>,
          document.body
        )}
    </div>
  )
}
