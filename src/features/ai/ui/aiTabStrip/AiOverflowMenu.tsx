import { MenuSurface } from '@app/components/ui/menu'
import type { Tab } from '@app/providers/ai-context'
import { useNativeViewOcclusion, useTabOverflowMenu } from '@shared/hooks'
import {
  IconButton,
  TabOverflowMenuShell,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'
import {
  memo,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState
} from 'react'

interface AiOverflowMenuProps {
  overflowTabs: Tab[]
  overflowRef: RefObject<HTMLDivElement | null>
  isOverflowOpen: boolean
  tr: (key: string, fallback: string) => string
  getTabLabel: (tab: Tab) => string
  getIconKey: (tab: Tab) => string
  /** Tabs whose native session is cold or sleeping. */
  sleepingTabIds?: ReadonlySet<string>
  onToggleOpen: () => void
  /** Explicitly close the menu; kept for callers, closing a row no longer uses it. */
  onCloseMenu?: () => void
  onSelectTab: (tabId: string) => void
  onContextMenu: (event: ReactMouseEvent, tabId: string) => void
  onCloseTab: (tabId: string) => void
}

interface AiOverflowTabRowProps {
  tab: Tab
  label: string
  iconKey: string
  isSleeping: boolean
  tr: (key: string, fallback: string) => string
  onSelect: (tabId: string) => void
  onContextMenu: (event: ReactMouseEvent, tabId: string) => void
  onClose: (tabId: string) => void
}

function AiOverflowTabRow({
  tab,
  label,
  iconKey,
  isSleeping,
  tr,
  onSelect,
  onContextMenu,
  onClose
}: AiOverflowTabRowProps) {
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

  const spokenStatus = isSleeping ? tr('tab_status_sleeping', 'Sleeping') : null
  const accessibleLabel =
    spokenStatus && !label.includes(spokenStatus) ? `${label}, ${spokenStatus}` : label
  const closeLabel = `${tr('tab_close', 'Close tab')}: ${label}`
  const icon = getAiIcon(iconKey)

  return (
    <div
      role="group"
      aria-label={accessibleLabel}
      className="group hover:bg-default flex min-h-8 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors"
      onContextMenu={(event) => onContextMenu(event, tab.id)}
    >
      <Tooltip disabled={!isLabelTruncated}>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-ai-overflow-tab=""
            className="focus-visible:ring-focus text-foreground flex min-w-0 flex-1 items-center gap-2 rounded-md text-start transition-colors focus-visible:ring-2 focus-visible:outline-none"
            onClick={() => onSelect(tab.id)}
            aria-label={accessibleLabel}
          >
            <span className="text-muted group-hover:text-foreground relative flex shrink-0 items-center transition-colors">
              {icon || <span className="text-sn-10 font-bold uppercase">{label.charAt(0)}</span>}
              {isSleeping && (
                <span
                  aria-hidden
                  data-ai-overflow-status="sleeping"
                  className="ring-surface group-hover:ring-default bg-warning absolute -end-1 -bottom-1 size-1.5 rounded-full ring-2"
                />
              )}
            </span>
            <span
              ref={labelRef}
              className="text-sn-12 text-foreground min-w-0 flex-1 truncate font-medium"
            >
              {label}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{accessibleLabel}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <IconButton
            type="button"
            size="compact"
            variant="ghost"
            aria-label={closeLabel}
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
        <TooltipContent side="bottom">{closeLabel}</TooltipContent>
      </Tooltip>
    </div>
  )
}

function AiOverflowMenu({
  overflowTabs,
  overflowRef,
  isOverflowOpen,
  tr,
  getTabLabel,
  getIconKey,
  sleepingTabIds,
  onToggleOpen,
  onSelectTab,
  onContextMenu,
  onCloseTab
}: AiOverflowMenuProps) {
  const { surfaceRef, triggerRef, menuPlacement, menuMaxHeight } =
    useTabOverflowMenu(isOverflowOpen)

  // Unlike a context menu, a long tab list cannot fit in the strip band. It is
  // anchored under the AI panel's own chrome, so its only visible place is above
  // the managed view; release that view for the open period and restore it
  // immediately on close. Other menu surfaces do not register here.
  useNativeViewOcclusion(isOverflowOpen, 'ai')

  if (overflowTabs.length === 0) {
    return null
  }

  const moreLabel = tr('tab_more', 'More tabs')

  return (
    <TabOverflowMenuShell
      wrapperRef={overflowRef}
      triggerRef={triggerRef}
      isOpen={isOverflowOpen}
      onToggleOpen={onToggleOpen}
      label={moreLabel}
      menuId="ai"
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
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
            if (event.key !== 'Home' && event.key !== 'End') return
          }
          const buttons = [
            ...event.currentTarget.querySelectorAll<HTMLElement>('[data-ai-overflow-tab]')
          ]
          if (buttons.length === 0) return
          event.preventDefault()
          event.stopPropagation()
          if (event.key === 'Home') {
            buttons[0]?.focus()
            return
          }
          if (event.key === 'End') {
            buttons[buttons.length - 1]?.focus()
            return
          }
          const currentIndex = buttons.indexOf(document.activeElement as HTMLElement)
          const delta = event.key === 'ArrowDown' ? 1 : -1
          const nextIndex =
            currentIndex === -1
              ? delta > 0
                ? 0
                : buttons.length - 1
              : (currentIndex + delta + buttons.length) % buttons.length
          buttons[nextIndex]?.focus()
        }}
      >
        {overflowTabs.map((tab) => (
          <AiOverflowTabRow
            key={tab.id}
            tab={tab}
            label={getTabLabel(tab)}
            iconKey={getIconKey(tab)}
            isSleeping={sleepingTabIds?.has(tab.id) ?? false}
            tr={tr}
            onSelect={onSelectTab}
            onContextMenu={onContextMenu}
            onClose={onCloseTab}
          />
        ))}
      </MenuSurface>
    </TabOverflowMenuShell>
  )
}

export default memo(AiOverflowMenu)
