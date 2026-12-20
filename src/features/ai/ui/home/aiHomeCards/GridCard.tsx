import { MagicCard } from '@app/components/ui/magic-card'
import { cn } from '@shared/lib/uiUtils'
import {
  Button,
  IconButton,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { ArrowUpRight01Icon, StarIcon } from '@hugeicons/core-free-icons'
import { type DragEvent, type KeyboardEvent, memo, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { AiSiteMap } from '../../../model/home'
import { safeAiAccentColor } from '../../../model/home'
import {
  HOME_CARD_BODY_BUTTON_CLASS,
  HomeCardAccentGlow,
  HomeCardIconTile
} from '../homeCardPrimitives'

interface GridCardProps {
  isActive: boolean
  isDragging: boolean
  isDropTarget?: boolean
  isFavorite?: boolean
  /** Catalogue entries can be opened to enable them, but stay visually dimmed. */
  isInactive?: boolean
  /** Search results are read-only snapshots; reordering there would mutate the catalogue. */
  isReorderable?: boolean
  itemId: string
  onClick: (itemId: string) => void
  onDragEnd: () => void
  onDragLeave?: (itemId: string, event: DragEvent) => void
  onDragOver: (itemId: string, event: DragEvent) => void
  onDragStart: (itemId: string) => void
  onDrop: (event: DragEvent) => void
  onMove?: (itemId: string, delta: -1 | 1) => void
  onToggleFavorite?: (itemId: string, previousControl?: HTMLElement) => void
  site: NonNullable<AiSiteMap[string]>
}

const GridCard = memo<GridCardProps>(function GridCard({
  isActive,
  isDragging,
  isDropTarget = false,
  isFavorite = false,
  isInactive = false,
  isReorderable = true,
  itemId,
  onClick,
  onDragEnd,
  onDragLeave,
  onDragOver,
  onDragStart,
  onDrop,
  onMove,
  onToggleFavorite,
  site
}: GridCardProps) {
  const { t } = useTranslation()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [isTitleTruncated, setIsTitleTruncated] = useState(false)
  const accent = safeAiAccentColor(site.color)
  const displayName = site.displayName || site.name || itemId
  const favoriteActionLabel = `${t(isFavorite ? 'remove_favorite_model' : 'add_favorite_model')}: ${displayName}`
  const icon = getAiIcon(site.icon || itemId)

  // A missing logo becomes a deliberate monogram, not a bare letter: same
  // gradient/ring language as the rest of the card surfaces.
  const letterFallback = (
    <span
      aria-hidden
      className="border-accent/25 bg-accent/10 text-accent text-sn-13 flex size-full items-center justify-center rounded-[inherit] border font-bold uppercase"
    >
      {displayName.charAt(0)}
    </span>
  )

  useLayoutEffect(() => {
    const titleElement = titleRef.current
    if (!titleElement) return
    const measure = () => {
      const next = titleElement.scrollWidth > titleElement.clientWidth
      setIsTitleTruncated((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(titleElement)
    return () => observer.disconnect()
  }, [displayName])

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!isReorderable || !onMove || !event.altKey || event.ctrlKey || event.metaKey) return
    const isPrevious = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
    const isNext = event.key === 'ArrowRight' || event.key === 'ArrowDown'
    if (!isPrevious && !isNext) return
    event.preventDefault()
    onMove(itemId, isPrevious ? -1 : 1)
    requestAnimationFrame(() => {
      if (buttonRef.current && document.activeElement !== buttonRef.current) {
        buttonRef.current.focus()
      }
    })
  }

  return (
    <div
      role="presentation"
      draggable={isReorderable ? true : undefined}
      onDragStart={isReorderable ? () => onDragStart(itemId) : undefined}
      onDragOver={isReorderable ? (event) => onDragOver(itemId, event) : undefined}
      onDragLeave={isReorderable && onDragLeave ? (event) => onDragLeave(itemId, event) : undefined}
      onDrop={isReorderable ? onDrop : undefined}
      onDragEnd={isReorderable ? onDragEnd : undefined}
      data-inactive={isInactive ? '' : undefined}
      className={cn(isReorderable && 'cursor-grab active:cursor-grabbing')}
      style={{ opacity: isDragging ? 0.4 : 1 }}
    >
      <div className="relative isolate h-full">
        <MagicCard
          className={cn(
            'h-full rounded-xl',
            isDropTarget
              ? 'border-accent/60 bg-surface-secondary ring-accent/70 ring-2'
              : isActive
                ? 'border-border-secondary bg-surface-secondary/60 hover:border-border-tertiary ring-accent/35 ring-1'
                : ''
          )}
        >
          <div className="flex h-full items-center">
            <Tooltip disabled={!isTitleTruncated}>
              <TooltipTrigger asChild>
                <Button
                  ref={buttonRef}
                  type="button"
                  variant="ghost"
                  onClick={() => onClick(itemId)}
                  onKeyDown={handleKeyDown}
                  // Keep the button's accessible name focused on the platform title
                  // while displaying the domain line cleanly below it.
                  aria-label={displayName}
                  // The card that belongs to an open tab is visually marked; name that
                  // state so it is not colour/ring-only.
                  aria-current={isActive ? 'true' : undefined}
                  aria-keyshortcuts={
                    isReorderable && onMove
                      ? 'Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown'
                      : undefined
                  }
                  className={cn(
                    'group',
                    HOME_CARD_BODY_BUTTON_CLASS,
                    'w-auto min-w-0 flex-1',
                    onToggleFavorite ? 'pe-2' : 'pe-3',
                    isReorderable && 'cursor-grab active:cursor-grabbing'
                  )}
                >
                  <HomeCardAccentGlow accent={accent} isActive={isActive} />
                  <div className="relative flex min-w-0 flex-1 items-center gap-3">
                    <span className={cn('shrink-0', isInactive && 'opacity-70')}>
                      <HomeCardIconTile accent={accent} icon={icon} fallback={letterFallback} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <h3
                          ref={titleRef}
                          className="text-sn-13 text-foreground min-w-0 flex-1 truncate font-semibold"
                        >
                          {displayName}
                        </h3>
                        {isInactive && (
                          <span className="text-sn-10 border-border bg-default text-muted shrink-0 rounded-full border px-1.5 py-0.5 font-medium">
                            {t('model_inactive')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Status dot and disclosure arrow stay inside the clickable
                      button body so the full card width opens the platform. */}
                  <div
                    aria-hidden
                    className="pointer-events-none relative z-[1] flex shrink-0 items-center gap-2"
                  >
                    <span className="flex size-2 shrink-0 items-center justify-center">
                      {isActive && <span className="bg-success size-2 rounded-full" />}
                    </span>
                    <div className="text-muted/60 group-hover/magic:text-foreground motion-normal opacity-0 transition-[opacity,color] group-focus-within/magic:opacity-100 group-hover/magic:opacity-100 motion-reduce:opacity-100 pointer-coarse:opacity-100">
                      <AppIcon icon={ArrowUpRight01Icon} size={14} className="rtl:-scale-x-100" />
                    </div>
                  </div>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">{displayName}</TooltipContent>
            </Tooltip>

            {onToggleFavorite && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <IconButton
                    type="button"
                    size="compact"
                    variant="ghost"
                    data-favorite-toggle={itemId}
                    aria-pressed={isFavorite}
                    aria-label={favoriteActionLabel}
                    onClick={(event) => {
                      event.stopPropagation()
                      // Adding or removing a favorite can move the card to another
                      // grid. Only a keyboard-focused control needs its focus handed
                      // to the platform's new star; a pointer click must not pull
                      // focus back later.
                      const previousControl =
                        document.activeElement === event.currentTarget
                          ? event.currentTarget
                          : undefined
                      onToggleFavorite(itemId, previousControl)
                    }}
                    className="text-muted/70 group-hover/magic:text-muted hover:text-foreground hover:bg-default focus-visible:ring-focus motion-normal ms-0.5 me-2 shrink-0 rounded-md transition-colors"
                  >
                    <AppIcon
                      icon={StarIcon}
                      size={14}
                      fill={isFavorite ? 'currentColor' : 'none'}
                      className={isFavorite ? 'text-warning' : undefined}
                    />
                  </IconButton>
                </TooltipTrigger>
                <TooltipContent side="top">{favoriteActionLabel}</TooltipContent>
              </Tooltip>
            )}
          </div>
        </MagicCard>
      </div>
    </div>
  )
})

export default GridCard
