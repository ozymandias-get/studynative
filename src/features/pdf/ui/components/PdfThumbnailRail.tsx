import { releaseCanvasGpuMemory } from '@features/pdf/capture/useCanvasGpuCleanup'
import type { NativePdfController } from '@features/pdf/native/useNativePdfController'
import { usePdfViewerPreferencesStore } from '@features/pdf/store/usePdfViewerPreferencesStore'

import { cn } from '@shared/lib/uiUtils'
import { IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { ScrollShadow, Skeleton } from '@heroui/react'
import { Cancel01Icon, File01Icon, RefreshIcon } from '@hugeicons/core-free-icons'
import {
  type CSSProperties,
  memo,
  type UIEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'

/** Logical width the page is rasterised at; CSS scales it down to the rail. */
const THUMBNAIL_RENDER_WIDTH = 144
/** Fixed row height keeps virtualized positioning deterministic. */
const THUMBNAIL_ROW_HEIGHT = 208
const VIRTUAL_OVERSCAN_ROWS = 2
const FALLBACK_VIEWPORT_HEIGHT = 480

interface PdfThumbnailRailProps {
  controller: NativePdfController
  t: (key: string) => string
  onClose?: () => void
}

/**
 * Lazily rendered page thumbnail. The observer defers the PDF.js render until
 * the tile is actually near the viewport, so opening a 500-page document does
 * not start 500 renders at once.
 */
const PdfThumbnail = memo(function PdfThumbnail({
  pageNumber,
  isActive,
  renderPageThumbnail,
  onSelect,
  label,
  errorLabel,
  retryLabel
}: {
  pageNumber: number
  isActive: boolean
  renderPageThumbnail: NativePdfController['renderPageThumbnail']
  onSelect: (page: number) => void
  label: string
  errorLabel: string
  retryLabel: string
}) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isVisible, setIsVisible] = useState(false)
  const [hasRendered, setHasRendered] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)
  const [retryToken, setRetryToken] = useState(0)

  useEffect(() => {
    const node = buttonRef.current
    if (!node) return
    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '160px 0px' }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!isVisible) return
    const canvas = canvasRef.current
    if (!canvas) return
    let isCancelled = false
    const controller = new AbortController()
    void renderPageThumbnail(pageNumber, canvas, THUMBNAIL_RENDER_WIDTH, controller.signal)
      .then(() => {
        if (!isCancelled) {
          setHasRendered(true)
          setHasFailed(false)
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setHasRendered(false)
          setHasFailed(true)
        }
      })
    return () => {
      isCancelled = true
      controller.abort()
      releaseCanvasGpuMemory(canvas)
    }
  }, [isVisible, pageNumber, renderPageThumbnail, retryToken])

  const handleRetry = useCallback(() => {
    setHasFailed(false)
    setHasRendered(false)
    setRetryToken((token) => token + 1)
  }, [])

  return (
    <div className="relative h-full w-full shrink-0">
      <WithTooltip label={hasFailed ? errorLabel : undefined}>
        <button
          ref={buttonRef}
          type="button"
          onClick={() => onSelect(pageNumber)}
          aria-label={label}
          aria-current={isActive ? 'page' : undefined}
          data-testid={`pdf-thumbnail-${pageNumber}`}
          data-active={isActive ? 'true' : undefined}
          className={cn(
            'group focus-visible:ring-focus motion-normal flex h-full w-full cursor-pointer flex-col items-center gap-1 rounded-lg border p-1.5 transition-[background-color,border-color] focus-visible:ring-2 focus-visible:outline-none',
            hasFailed && 'pb-8',
            isActive
              ? 'border-accent/50 bg-surface-secondary ring-accent/25 ring-1'
              : 'hover:border-border hover:bg-surface-secondary border-transparent'
          )}
        >
          <span className="bg-surface relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-sm shadow-[var(--surface-shadow)]">
            {!hasRendered && !hasFailed && (
              <Skeleton aria-hidden className="absolute inset-0 rounded-sm" />
            )}
            {hasFailed ? (
              <span className="text-muted flex flex-col items-center gap-1 px-1 text-center">
                <AppIcon icon={File01Icon} size={20} />
                <span className="text-sn-10 line-clamp-2 leading-tight">{errorLabel}</span>
              </span>
            ) : (
              <canvas
                ref={canvasRef}
                className="block h-auto max-h-full w-auto max-w-full object-contain"
                aria-hidden
              />
            )}
          </span>
          <span
            className={cn(
              'text-sn-10 tabular-nums transition-colors',
              isActive ? 'text-accent font-semibold' : 'text-muted'
            )}
          >
            {pageNumber}
          </span>
        </button>
      </WithTooltip>
      {hasFailed && (
        <WithTooltip label={`${retryLabel} — ${label}`}>
          <button
            type="button"
            onClick={handleRetry}
            aria-label={`${retryLabel} — ${label}`}
            className="border-border bg-overlay text-foreground hover:bg-default focus-visible:ring-focus shadow-overlay text-sn-10 absolute inset-x-1 bottom-1 inline-flex h-6 cursor-pointer items-center justify-center gap-1 rounded-md border px-1.5 font-medium focus-visible:ring-2 focus-visible:outline-none"
          >
            <AppIcon icon={RefreshIcon} size={12} />
            <span className="truncate">{retryLabel}</span>
          </button>
        </WithTooltip>
      )}
    </div>
  )
})

const PdfThumbnailRail = memo(function PdfThumbnailRail({
  controller,
  t,
  onClose
}: PdfThumbnailRailProps) {
  const { totalPages, currentPage, jumpToPage, documentKey, renderPageThumbnail } = controller
  const toggleThumbnailRailPreference = usePdfViewerPreferencesStore(
    (state) => state.toggleThumbnailRail
  )
  const handleClose = onClose ?? toggleThumbnailRailPreference
  const listRef = useRef<HTMLDivElement>(null)
  const headerTitleRef = useRef<HTMLSpanElement>(null)
  const scrollTopRef = useRef(0)
  const scrollFrameRef = useRef<number | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(FALLBACK_VIEWPORT_HEIGHT)
  const [isHeaderTitleTruncated, setIsHeaderTitleTruncated] = useState(false)

  useLayoutEffect(() => {
    const element = headerTitleRef.current
    if (!element) return
    const measure = () => {
      const next = element.scrollWidth > element.clientWidth
      setIsHeaderTitleTruncated((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [t])

  const handleSelect = useCallback((page: number) => jumpToPage(page), [jumpToPage])

  useEffect(() => {
    const node = listRef.current
    if (!node) return
    const updateViewport = () => {
      setViewportHeight(node.clientHeight > 0 ? node.clientHeight : FALLBACK_VIEWPORT_HEIGHT)
    }
    updateViewport()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateViewport)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  // Keep the active page in view, whichever way the user navigated. If the
  // virtualized window does not contain it yet, scroll the list so it mounts.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const active = list.querySelector<HTMLElement>('[data-active="true"]')
    if (active) {
      active.scrollIntoView({ block: 'nearest' })
      return
    }
    const targetTop = Math.max(0, (currentPage - 1) * THUMBNAIL_ROW_HEIGHT)
    const currentTop = scrollTopRef.current
    const isWindowedOut =
      targetTop < currentTop || targetTop + THUMBNAIL_ROW_HEIGHT > currentTop + viewportHeight
    if (isWindowedOut) {
      const nextTop = Math.max(0, targetTop - viewportHeight / 3)
      scrollTopRef.current = nextTop
      setScrollTop(nextTop)
      list.scrollTop = nextTop
    }
  }, [currentPage, documentKey, viewportHeight])

  const startIndex = Math.max(
    0,
    Math.floor(scrollTop / THUMBNAIL_ROW_HEIGHT) - VIRTUAL_OVERSCAN_ROWS
  )
  const endIndex = Math.min(
    totalPages,
    Math.ceil((scrollTop + viewportHeight) / THUMBNAIL_ROW_HEIGHT) + VIRTUAL_OVERSCAN_ROWS
  )
  const visiblePageNumbers: number[] = []
  for (let index = startIndex; index < endIndex; index += 1) {
    visiblePageNumbers.push(index + 1)
  }

  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    // Track every event immediately, but only re-render the virtual window once
    // per frame so fast wheel/drag scrolling stays smooth.
    scrollTopRef.current = event.currentTarget.scrollTop
    if (scrollFrameRef.current !== null) return
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = null
      setScrollTop(scrollTopRef.current)
    })
  }, [])

  useEffect(
    () => () => {
      if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current)
    },
    []
  )

  const pageLabel = t('page')
  const errorLabel = t('page_load_failed')
  const retryLabel = t('try_again')
  const safeTotalPages = Number.isFinite(totalPages) ? Math.max(0, Math.trunc(totalPages)) : 0

  return (
    <aside
      aria-label={t('pdf_thumbnails')}
      data-testid="pdf-thumbnail-rail"
      className="border-border bg-surface relative flex h-full min-h-0 w-[clamp(7rem,30%,9.75rem)] shrink-0 flex-col overflow-hidden border-e shadow-[var(--surface-shadow)]"
    >
      <div className="border-border flex shrink-0 items-center justify-between gap-1 border-b px-2 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <WithTooltip label={isHeaderTitleTruncated ? t('pdf_thumbnails') : undefined}>
            <span
              ref={headerTitleRef}
              className="text-sn-11 text-foreground min-w-0 truncate font-semibold"
            >
              {t('pdf_thumbnails')}
            </span>
          </WithTooltip>
          <span className="text-sn-10 text-muted shrink-0 tabular-nums">
            {currentPage} / {safeTotalPages}
          </span>
        </div>
        <WithTooltip label={t('close')}>
          <IconButton
            type="button"
            size="compact"
            variant="ghost"
            onClick={handleClose}
            aria-label={t('close')}
            className="text-muted hover:bg-default hover:text-foreground shrink-0 rounded-md"
          >
            <AppIcon icon={Cancel01Icon} size={14} />
          </IconButton>
        </WithTooltip>
      </div>
      <ScrollShadow
        ref={listRef}
        size={20}
        onScroll={handleScroll}
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
        style={{ '--scroll-shadow-scrollbar-size': '5px' } as CSSProperties}
      >
        <div
          className="relative w-full"
          style={{ height: `${safeTotalPages * THUMBNAIL_ROW_HEIGHT}px` }}
          data-testid="pdf-thumbnail-virtual-list"
        >
          {visiblePageNumbers.map((pageNumber) => (
            <div
              key={`${documentKey}:${pageNumber}`}
              className="absolute inset-x-0"
              style={{
                top: `${(pageNumber - 1) * THUMBNAIL_ROW_HEIGHT}px`,
                height: `${THUMBNAIL_ROW_HEIGHT}px`
              }}
            >
              <PdfThumbnail
                pageNumber={pageNumber}
                isActive={pageNumber === currentPage}
                renderPageThumbnail={renderPageThumbnail}
                onSelect={handleSelect}
                label={`${pageLabel} ${pageNumber}`}
                errorLabel={errorLabel}
                retryLabel={retryLabel}
              />
            </div>
          ))}
        </div>
      </ScrollShadow>
    </aside>
  )
})

PdfThumbnailRail.displayName = 'PdfThumbnailRail'

export default PdfThumbnailRail
