import { BlurFade } from '@app/components/ui/blur-fade'
import { MagicCard } from '@app/components/ui/magic-card'
import { Logger } from '@shared/lib/logger'
import { cn } from '@shared/lib/uiUtils'
import {
  Button,
  IconBadge,
  IconButton,
  ListItemCard,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  WithTooltip
} from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Delete02Icon, File01Icon, FolderOpenIcon, PlayIcon } from '@hugeicons/core-free-icons'
import {
  type KeyboardEvent as ReactKeyboardEvent,
  memo,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'

import { isSamePdfPath } from '../../../lib/pdfPathIdentity'
import { formatRelativeTime, getProgressRatio } from './pdfPlaceholderUtils'
import type { RecentItemCommonProps, RecentItemView } from './types'

interface PdfRecentListItemProps extends RecentItemCommonProps {
  item: RecentItemView
  activePdfPath: string | undefined
  isInvalid: boolean
  canClear: boolean
  index?: number
}

const RecentFileIcon = ({ className }: { className?: string }) => (
  <AppIcon icon={File01Icon} size={20} className={className} />
)

const RELATIVE_TIME_TICK_MS = 60_000

function PdfRecentListItem({
  item,
  activePdfPath,
  isInvalid,
  t,
  language,
  onResume,
  onRelink,
  onRemove,
  canClear,
  index = 0
}: PdfRecentListItemProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [isTitleTruncated, setIsTitleTruncated] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const syncClock = () => setNow(Date.now())
    const interval = window.setInterval(syncClock, RELATIVE_TIME_TICK_MS)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncClock()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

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
  }, [item.name])

  const resumeItem = useCallback(() => {
    void onResume(item)['catch']((error: unknown) => {
      Logger.error('Failed to resume PDF:', item.path, error)
    })
  }, [item, onResume])

  const relinkItem = useCallback(() => {
    void onRelink?.(item)
  }, [item, onRelink])

  const handleRemove = useCallback(
    (e: ReactMouseEvent<HTMLButtonElement>) => {
      e.preventDefault()
      e.stopPropagation()
      // Belt and braces for the card's own resume handler: the card also
      // ignores clicks that originate inside a button, and React Aria stops
      // its press click from bubbling. A native stop covers a stray listener
      // that is still registered on the same node.
      const native = e.nativeEvent as unknown as { stopImmediatePropagation?: () => void }
      native.stopImmediatePropagation?.()
      onRemove(item)
    },
    [item, onRemove]
  )

  const handleRemovePointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
  }, [])

  const handleCardClick = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      // Guard: ignore clicks that originated from a button (delete/relink/resume)
      if ((e.target as HTMLElement).closest('button')) return
      resumeItem()
    },
    [resumeItem]
  )

  const handleResumeButtonClick = useCallback(
    (e: ReactMouseEvent<HTMLButtonElement>) => {
      e.stopPropagation()
      resumeItem()
    },
    [resumeItem]
  )

  const handleRelinkButtonClick = useCallback(
    (e: ReactMouseEvent<HTMLButtonElement>) => {
      e.stopPropagation()
      relinkItem()
    },
    [relinkItem]
  )

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        resumeItem()
      }
      if (event.key === 'Delete') {
        if (!canClear) return
        event.preventDefault()
        event.stopPropagation()
        onRemove(item)
      }
    },
    [resumeItem, item, onRemove, canClear]
  )

  const pageMeta = `${t('page')} ${item.page}${item.totalPages ? ` / ${item.totalPages}` : ''}`
  const progress = getProgressRatio(item.page, item.totalPages)
  const progressPercent = Math.round(progress * 100)
  const openedMeta = item.lastOpenedAt
    ? formatRelativeTime(item.lastOpenedAt, language, now)
    : t('last_opened_unknown')
  const shouldShowProgress = !isInvalid && item.totalPages > 0 && Number.isFinite(progress)
  const isActive = !!activePdfPath && isSamePdfPath(item.path, activePdfPath)
  const showsInlineRemove = isInvalid && !onRelink && canClear

  const interactionProps = isInvalid
    ? {}
    : {
        role: 'button' as const,
        tabIndex: 0,
        onClick: handleCardClick,
        onKeyDown: handleKeyDown,
        'aria-label': `${t('continue_reading')}: ${item.name}`
      }

  return (
    <BlurFade delay={Math.min(index, 6) * 0.04} className="@container w-full">
      <MagicCard
        className={cn(
          'w-full overflow-hidden rounded-xl',
          isInvalid
            ? 'border-danger/30 hover:border-danger/45'
            : 'border-border/80 hover:border-border-secondary',
          isActive && 'ring-accent/30 ring-1'
        )}
      >
        <ListItemCard
          active={isActive}
          className={cn(
            // The outer MagicCard owns the hover surface and border. The inner
            // card stays transparent so a second background cannot be lighter
            // than the outer one (dark `default` is brighter than
            // `surface-secondary`) and the transition does not restart.
            'group relative overflow-hidden rounded-xl border border-transparent bg-transparent p-0 shadow-none',
            isInvalid && 'text-foreground bg-danger/5 hover:bg-danger/5'
          )}
          interactive={false}
        >
          {!isInvalid && (
            <span
              aria-hidden
              className="motion-normal ease-standard pointer-events-none absolute inset-0 opacity-0 transition-opacity [--recent-glow-x:1.75rem] group-focus-within/magic:opacity-100 group-hover/magic:opacity-100 motion-reduce:hidden rtl:[--recent-glow-x:calc(100%_-_1.75rem)]"
              style={{
                background:
                  'radial-gradient(150px circle at var(--recent-glow-x) 50%, color-mix(in oklch, var(--accent) 12%, transparent), transparent 72%)'
              }}
            />
          )}

          {isActive && (
            <span
              aria-hidden
              className="motion-slow bg-accent absolute inset-y-2 start-0 w-0.5 rounded-full"
            />
          )}

          <div className="relative flex w-full items-center gap-3 p-3">
            {/* The clickable area is a sibling of the action buttons, not their
                ancestor: no interactive control is nested inside role=button. */}
            <div
              {...interactionProps}
              className={`pdf-recent-item flex min-w-0 flex-1 items-center gap-3 rounded-lg ${
                isInvalid
                  ? ''
                  : 'focus-visible:ring-focus cursor-pointer focus-visible:ring-2 focus-visible:outline-none'
              }`}
            >
              <IconBadge
                icon={RecentFileIcon}
                variant={isInvalid ? 'danger' : isActive ? 'primary' : 'ghost'}
                size="md"
                className={cn(
                  'motion-normal ease-standard shrink-0 transition-[color,background-color,border-color]',
                  // Neutral/active cards get a slightly stronger file glyph on
                  // hover or keyboard focus. Invalid and active variants already
                  // carry status colour and must not be repainted.
                  !isInvalid &&
                    !isActive &&
                    'group-hover/magic:text-foreground group-focus-within/magic:text-foreground'
                )}
              />

              <div className="min-w-0 flex-1">
                <Tooltip disabled={!isTitleTruncated}>
                  <TooltipTrigger asChild>
                    <h3
                      ref={titleRef}
                      className="text-sn-13 text-foreground truncate font-semibold"
                    >
                      {item.name}
                    </h3>
                  </TooltipTrigger>
                  <TooltipContent side="top">{item.name}</TooltipContent>
                </Tooltip>
                <div
                  className={`text-sn-12 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 font-normal ${isInvalid ? 'text-danger' : 'text-muted'}`}
                >
                  {shouldShowProgress ? (
                    <span
                      className="text-sn-10 border-border/80 bg-default/70 text-muted inline-flex items-center rounded-full border px-2 py-0.5 font-semibold whitespace-nowrap tabular-nums"
                      data-testid="pdf-recent-progress-label"
                    >
                      {t('pdf_page_progress', {
                        page: String(item.page),
                        total: String(item.totalPages),
                        percent: String(progressPercent)
                      })}
                    </span>
                  ) : (
                    <span className="whitespace-nowrap">{pageMeta}</span>
                  )}
                  <span className="min-w-0 truncate">{openedMeta}</span>
                </div>
                {isInvalid && (
                  <>
                    <div className="text-sn-12 text-danger mt-1.5">{t('recent_invalid_hint')}</div>
                    <div
                      dir="ltr"
                      className="text-sn-11 text-muted mt-0.5 break-all"
                      data-testid="pdf-recent-invalid-path"
                    >
                      {item.path}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {isInvalid ? (
                onRelink ? (
                  <WithTooltip label={t('choose_new_location')}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleRelinkButtonClick}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      className="text-foreground motion-normal hover:bg-success-soft hover:text-success ease-standard transition-colors"
                      aria-label={t('choose_new_location')}
                    >
                      <AppIcon icon={FolderOpenIcon} size={14} />
                      <span className="text-sn-12 hidden @min-[440px]:inline">
                        {t('choose_new_location_short')}
                      </span>
                    </Button>
                  </WithTooltip>
                ) : showsInlineRemove ? (
                  <WithTooltip label={t('remove_from_history')}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleRemove}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      className="text-muted hover:bg-danger/10 hover:text-danger"
                      aria-label={t('remove_from_history')}
                    >
                      <AppIcon icon={Delete02Icon} size={14} />
                      <span className="text-sn-12 hidden @min-[440px]:inline">
                        {t('remove_from_history')}
                      </span>
                    </Button>
                  </WithTooltip>
                ) : null
              ) : (
                <WithTooltip label={t('continue_reading')}>
                  <IconButton
                    type="button"
                    size="compact"
                    variant="ghost"
                    onClick={handleResumeButtonClick}
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="text-muted motion-normal group-hover/magic:text-foreground group-focus-within/magic:text-foreground hover:bg-default hover:text-foreground ease-standard shrink-0 rounded-md transition-[color,background-color]"
                    aria-label={t('continue_reading')}
                  >
                    <AppIcon icon={PlayIcon} size={14} />
                  </IconButton>
                </WithTooltip>
              )}

              {canClear && !showsInlineRemove && (
                <WithTooltip label={t('remove_from_history')}>
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="compact"
                    onClick={handleRemove}
                    onPointerDown={handleRemovePointerDown}
                    onMouseDown={(e: React.MouseEvent<HTMLButtonElement>) => e.stopPropagation()}
                    className="text-muted/70 motion-normal hover:bg-danger/10 hover:text-danger focus-visible:ring-focus ease-standard opacity-40 transition-[opacity,background-color,color] group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100 pointer-coarse:opacity-100"
                    aria-label={t('remove_from_history')}
                  >
                    <AppIcon icon={Delete02Icon} size={14} />
                  </IconButton>
                </WithTooltip>
              )}
            </div>
          </div>

          {shouldShowProgress && (
            <div
              aria-hidden
              className="bg-default/60 absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
            >
              <div
                className="h-full transition-[width] duration-300"
                style={{
                  width: `${Math.min(100, progressPercent)}%`,
                  backgroundColor: 'color-mix(in oklch, var(--accent) 75%, transparent)'
                }}
              />
            </div>
          )}
        </ListItemCard>
      </MagicCard>
    </BlurFade>
  )
}

export default memo(PdfRecentListItem)
