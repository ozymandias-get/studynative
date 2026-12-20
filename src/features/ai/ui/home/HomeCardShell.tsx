import { MagicCard } from '@app/components/ui/magic-card'
import { cn } from '@shared/lib/uiUtils'
import {
  Button,
  IconButton,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Delete02Icon } from '@hugeicons/core-free-icons'
import {
  memo,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useRef,
  useState
} from 'react'

import {
  HOME_CARD_BODY_BUTTON_CLASS,
  HomeCardAccentGlow,
  HomeCardIconTile
} from './homeCardPrimitives'

function isTruncated(element: HTMLElement | null): boolean {
  return element !== null && element.scrollWidth > element.clientWidth
}

interface HomeCardShellProps {
  accent: string
  icon: ReactNode | null
  fallback: ReactNode
  title: string
  titleAccessory: ReactNode
  metaIcon: ReactNode
  metaText: string
  metaTitle?: string
  /** Extra line shown in the card tooltip (for example an exact timestamp). */
  accessoryTitle?: string
  openLabel: string
  removeLabel: string
  openAttribute: 'data-pinned-open' | 'data-recent-open'
  index: number
  onOpen: () => void
  onRemove: (event: MouseEvent<HTMLButtonElement>, index: number) => void
}

/**
 * The card shape shared by pinned projects and recent work. Both sections show
 * the same accent tile, title row, metadata line and remove affordance; keeping
 * one shell means the two lists cannot drift in hover, focus or alignment.
 */
const HomeCardShell = memo(function HomeCardShell({
  accent,
  icon,
  fallback,
  title,
  titleAccessory,
  metaIcon,
  metaText,
  metaTitle,
  accessoryTitle,
  openLabel,
  removeLabel,
  openAttribute,
  index,
  onOpen,
  onRemove
}: HomeCardShellProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const metaRef = useRef<HTMLSpanElement>(null)
  const [truncated, setTruncated] = useState({ title: false, meta: false })

  const measureTruncation = useCallback(() => {
    const next = {
      title: isTruncated(titleRef.current),
      meta: isTruncated(metaRef.current)
    }
    setTruncated((previous) =>
      previous.title === next.title && previous.meta === next.meta ? previous : next
    )
  }, [])

  useLayoutEffect(() => {
    measureTruncation()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measureTruncation)
    if (titleRef.current) observer.observe(titleRef.current)
    if (metaRef.current) observer.observe(metaRef.current)
    return () => observer.disconnect()
  }, [measureTruncation, title, metaText, metaTitle])

  const showsMetaTitle = Boolean(metaTitle && metaTitle !== metaText)
  const tooltipMeta = showsMetaTitle ? (metaTitle as string) : metaText
  const hasTitleTooltip = truncated.title
  const hasMetaTooltip = showsMetaTitle || truncated.meta
  const hasAccessoryTooltip = Boolean(accessoryTitle)
  const hasTooltip = hasTitleTooltip || hasMetaTooltip || hasAccessoryTooltip

  return (
    <div className="group relative rounded-xl">
      <div className="h-full">
        <MagicCard className="h-full rounded-xl">
          <div className="relative">
            <Tooltip disabled={!hasTooltip}>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  {...{ [openAttribute]: '' }}
                  onClick={onOpen}
                  aria-label={openLabel}
                  className={cn(HOME_CARD_BODY_BUTTON_CLASS, 'gap-3')}
                >
                  <HomeCardAccentGlow accent={accent} />
                  <HomeCardIconTile accent={accent} icon={icon} fallback={fallback} />

                  <div className="relative min-w-0 flex-1">
                    <div className="flex min-w-0 items-center justify-between gap-1.5">
                      <h3
                        ref={titleRef}
                        className="text-sn-13 text-foreground min-w-0 flex-1 truncate font-semibold"
                      >
                        {title}
                      </h3>
                      {titleAccessory}
                    </div>
                    <p className="text-sn-11 text-muted mt-0.5 flex min-w-0 items-center gap-1.5">
                      {metaIcon}
                      <span ref={metaRef} data-home-card-meta="" className="truncate">
                        {metaText}
                      </span>
                    </p>
                  </div>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">
                <span className="flex flex-col gap-0.5">
                  {hasTitleTooltip && <span>{title}</span>}
                  {hasMetaTooltip && <span>{tooltipMeta}</span>}
                  {hasAccessoryTooltip && <span>{accessoryTitle}</span>}
                </span>
              </TooltipContent>
            </Tooltip>

            {/* The remove affordance shares the right gutter reserved by the
                open button and reveals on card hover or keyboard focus, like
                the recent-PDF rows. */}
            <Tooltip>
              <TooltipTrigger asChild>
                <IconButton
                  type="button"
                  size="compact"
                  variant="ghost"
                  onClick={(event) => onRemove(event, index)}
                  aria-label={removeLabel}
                  className="text-muted hover:bg-danger/10 hover:text-danger motion-normal focus-visible:ring-focus absolute end-2 top-1/2 -translate-y-1/2 opacity-40 transition-[opacity,color,background-color] group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100 pointer-coarse:opacity-100"
                >
                  <AppIcon icon={Delete02Icon} size={14} />
                </IconButton>
              </TooltipTrigger>
              <TooltipContent side="top">{removeLabel}</TooltipContent>
            </Tooltip>
          </div>
        </MagicCard>
      </div>
    </div>
  )
})

export default HomeCardShell
