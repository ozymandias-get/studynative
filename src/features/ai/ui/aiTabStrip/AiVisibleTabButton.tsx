import type { Tab } from '@app/providers/ai-context'
import {
  IconButton,
  TabPillContainer,
  TabPillIcon,
  TabPillLabel,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { TAB_ACTIVE_CLASS, TAB_IDLE_CLASS } from '@shared/ui/tabStripChrome'
import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'
import {
  memo,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  useState
} from 'react'

type AiTabDropSide = 'before' | 'after'

interface AiVisibleTabButtonProps {
  tab: Tab
  label: string
  isActive: boolean
  /** This pill is the one being dragged by the pointer. */
  isDragging: boolean
  /** Where the dragged pill would be inserted relative to this one, or null. */
  dropSide: AiTabDropSide | null
  tr: (key: string, fallback: string) => string
  iconKey?: string
  /** Explicit session signal; callers that do not know it omit it. */
  isSleeping?: boolean
  /** The tab still owns a live session in memory even while another tab is active. */
  isAlive?: boolean
  /**
   * Roving tab stop. Defaults to the active tab; the strip can keep an inactive
   * tab in the tab order while AI Home is showing so the tablist stays reachable.
   */
  isTabStop?: boolean
  /** Dragging only makes sense while more than one tab is visible. */
  canDrag?: boolean
  onSelect: (tabId: string) => void
  onContextMenu: (event: ReactMouseEvent, tabId: string) => void
  onClose: (tabId: string) => void
}

function AiVisibleTabButton({
  tab,
  label,
  isActive,
  isDragging,
  dropSide,
  tr,
  iconKey,
  isSleeping = false,
  isAlive = false,
  isTabStop: shouldBeTabStop,
  canDrag = true,
  onSelect,
  onContextMenu,
  onClose
}: AiVisibleTabButtonProps) {
  const tabId = tab.id
  const isTabStop = shouldBeTabStop ?? isActive
  const labelRef = useRef<HTMLSpanElement>(null)
  const [isLabelTruncated, setIsLabelTruncated] = useState(false)

  // Icons resolve asynchronously from the model registry. Once a tab has shown
  // its real logo, keep that node mounted while a reload re-resolves, so the
  // pill never flickers back to the letter fallback between sessions.
  const iconLookupKey = iconKey || tab.modelId
  const liveIcon = getAiIcon(iconLookupKey)
  const lastIconRef = useRef(liveIcon)
  if (liveIcon) lastIconRef.current = liveIcon
  const tabIcon = liveIcon ?? lastIconRef.current

  const handleClick = useCallback(() => onSelect(tabId), [onSelect, tabId])
  const handleContextMenu = useCallback(
    (event: ReactMouseEvent) => onContextMenu(event, tabId),
    [onContextMenu, tabId]
  )
  const handleAuxClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (event.button !== 1) return
      event.preventDefault()
      onClose(tabId)
    },
    [onClose, tabId]
  )
  const handleClose = useCallback(() => onClose(tabId), [onClose, tabId])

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

  // The corner dot is decorative and colour-only; a sleeping or in-memory tab
  // has to say so in its accessible name too. Skips the suffix when the label
  // already contains it.
  const spokenStatus = isSleeping
    ? tr('tab_status_sleeping', 'Sleeping')
    : !isActive && isAlive
      ? tr('tab_status_alive', 'In memory')
      : null
  const accessibleLabel =
    spokenStatus && !label.includes(spokenStatus) ? `${label}, ${spokenStatus}` : label
  const statusKind = isSleeping ? 'sleeping' : isActive ? 'active' : isAlive ? 'alive' : null
  const closeLabel = `${tr('tab_close', 'Close')}: ${label}`

  // The close control is a sibling of the tab, not a child: a button nested in
  // `role="tab"` is invalid interactive nesting and screen readers cannot reach
  // it reliably. The wrapper keeps the drag identity and the insertion marker;
  // the pill always reserves the control's space (`pr-10`), so hovering never
  // widens it and the button never paints over the label.
  const dropMarker =
    dropSide === 'before'
      ? 'before:bg-accent before:absolute before:inset-y-1 before:-start-0.5 before:z-10 before:w-0.5 before:rounded-full'
      : dropSide === 'after'
        ? 'after:bg-accent after:absolute after:inset-y-1 after:-end-0.5 after:z-10 after:w-0.5 after:rounded-full'
        : ''

  return (
    <div
      data-tab-id={tab.id}
      draggable={canDrag}
      className={`group relative min-w-0 ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''} ${
        isDragging ? 'opacity-45' : ''
      } ${dropMarker}`}
    >
      <Tooltip disabled={!isLabelTruncated}>
        <TooltipTrigger asChild>
          <TabPillContainer
            isActive={isActive}
            data-ai-tab=""
            className={isActive ? TAB_ACTIVE_CLASS : TAB_IDLE_CLASS}
            onClick={handleClick}
            onAuxClick={handleAuxClick}
            onContextMenu={handleContextMenu}
            onKeyDown={(event: React.KeyboardEvent<HTMLDivElement>) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onSelect(tabId)
              }
            }}
            // Roving tabindex: the active pill is the strip's single tab stop.
            // `AiTabStrip` moves focus with Arrow/Home/End.
            tabIndex={isTabStop ? 0 : -1}
            aria-label={accessibleLabel}
          >
            <span className="relative flex shrink-0 items-center justify-center">
              <TabPillIcon>
                {tabIcon || (
                  <span className="text-sn-10 font-bold uppercase">{label.charAt(0)}</span>
                )}
              </TabPillIcon>
              {statusKind && (
                <span
                  aria-hidden
                  data-ai-tab-status={statusKind}
                  className={`absolute -end-1 -bottom-1 size-1.5 rounded-full ring-2 ${
                    isActive ? 'ring-surface-tertiary' : 'ring-surface group-hover:ring-default'
                  } ${
                    statusKind === 'sleeping'
                      ? 'bg-warning'
                      : statusKind === 'active'
                        ? 'bg-success'
                        : 'bg-success/50'
                  }`}
                />
              )}
            </span>

            <TabPillLabel ref={labelRef} isActive={isActive} data-ai-tab-label="">
              {label}
            </TabPillLabel>
          </TabPillContainer>
        </TooltipTrigger>
        <TooltipContent side="top">{accessibleLabel}</TooltipContent>
      </Tooltip>

      <div className="absolute end-1 top-1/2 z-10 flex -translate-y-1/2 items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton
              type="button"
              size="compact"
              variant="ghost"
              aria-label={closeLabel}
              onClick={handleClose}
              className={`text-muted hover:bg-danger/10 hover:text-danger motion-normal rounded-md border-0 bg-transparent p-0 transition-opacity focus-visible:opacity-100 ${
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
    </div>
  )
}

export default memo(AiVisibleTabButton)
