import { MenuItem, MenuSeparator, MenuSurface } from '@app/components/ui/menu'
import { useMenuKeyboardNavigation } from '@app/components/ui/useMenuKeyboardNavigation'
import { fitMenuElementToViewport } from '@shared/lib/menuPosition'
import { AppIcon, type IconSvgElement } from '@ui/components/Icons'

import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useDismissLayer } from '../hooks/useDismissLayer'

export interface MenuItem {
  label: string
  icon?: IconSvgElement
  onClick: () => void
  shortcut?: string
  danger?: boolean
  separator?: boolean
  disabled?: boolean
}

interface ContextMenuProps {
  x: number
  y: number
  items: MenuItem[]
  onClose: () => void
  /** Optional element that receives focus again when the menu closes. */
  triggerRef?: RefObject<HTMLElement | null>
  /** Optional bounding container (e.g. PDF panel) so the menu never slips under a sibling native WebContentsView. */
  boundsRef?: RefObject<HTMLElement | null>
}

function ContextMenu({ x, y, items, onClose, triggerRef, boundsRef }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [adjustedPosition, setAdjustedPosition] = useState({ x, y })
  const [isReady, setIsReady] = useState(false)

  const setMenuRef = useMenuKeyboardNavigation(menuRef, { onClose, triggerRef })

  // Mounted only while the menu is shown (the parent renders it
  // conditionally), so the layer is open for this component's whole lifetime.
  // Scroll/resize also dismiss: the anchor point stops meaning anything once
  // the page under it moves. Escape stays with the menu's own keyboard
  // handler above, not a document listener.
  useDismissLayer({
    isOpen: true,
    getContainer: () => menuRef.current,
    onDismiss: onClose,
    dismissOnScroll: true,
    dismissOnResize: true
  })

  useEffect(() => {
    const preventDefault = (e: Event) => e.preventDefault()
    const menuNode = menuRef.current
    menuNode?.addEventListener('contextmenu', preventDefault)

    return () => {
      menuNode?.removeEventListener('contextmenu', preventDefault)
    }
  }, [onClose])

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (menu) {
      // One shared collision rule (12px margin) instead of a bespoke 10px
      // clamp: a menu never touches the window frame. The layout box is used
      // rather than getBoundingClientRect(), whose scale transform is still
      // 0.95 while the menu enters.
      let { left, top } = fitMenuElementToViewport(menu, x, y)

      // Clamp to the PDF panel bounds when provided so the menu never extends
      // past the split divider underneath the native AI WebContentsView.
      const boundsEl = boundsRef?.current
      if (boundsEl) {
        const bounds = boundsEl.getBoundingClientRect()
        if (bounds.width > 0 && bounds.height > 0) {
          const margin = 8
          const menuWidth = menu.offsetWidth
          const menuHeight = menu.offsetHeight
          const maxLeft = Math.max(bounds.left + margin, bounds.right - menuWidth - margin)
          const maxTop = Math.max(bounds.top + margin, bounds.bottom - menuHeight - margin)
          left = Math.min(Math.max(left, bounds.left + margin), maxLeft)
          top = Math.min(Math.max(top, bounds.top + margin), maxTop)
        }
      }

      setAdjustedPosition({ x: Math.round(left), y: Math.round(top) })
      setIsReady(true)
    }
  }, [x, y, boundsRef])

  return createPortal(
    <div
      ref={setMenuRef}
      className={`z-popover fixed origin-top-left rtl:origin-top-right ${isReady ? '' : 'opacity-0'}`}
      style={{
        top: adjustedPosition.y,
        left: adjustedPosition.x
      }}
    >
      <MenuSurface className="custom-scrollbar max-h-[70dvh] min-w-[200px] overflow-y-auto overscroll-contain">
        {items.map((item, index) => {
          if (item.separator) {
            // eslint-disable-next-line react/no-array-index-key -- Static menu items, stable order
            return <MenuSeparator key={index} />
          }

          const Icon = item.icon

          return (
            <MenuItem
              // eslint-disable-next-line react/no-array-index-key -- Static menu items, stable order
              key={index}
              danger={item.danger}
              disabled={item.disabled}
              shortcut={item.shortcut}
              icon={
                Icon && (
                  <AppIcon
                    icon={Icon}
                    size={16}
                    className={`motion-normal transition-colors ${
                      item.disabled
                        ? 'text-muted'
                        : item.danger
                          ? 'text-danger'
                          : 'text-muted group-hover:text-foreground'
                    }`}
                  />
                )
              }
              onClick={(e) => {
                if (item.disabled) return
                e.stopPropagation()
                item.onClick()
                onClose()
              }}
              className="group"
            >
              {item.label}
            </MenuItem>
          )
        })}
      </MenuSurface>
    </div>,
    document.body
  )
}

export default ContextMenu
