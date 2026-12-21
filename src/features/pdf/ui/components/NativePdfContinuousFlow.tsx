import { Button } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { AlertCircleIcon, RefreshIcon } from '@hugeicons/core-free-icons'
import { type PDFPageProxy, TextLayer } from 'pdfjs-dist'
import {
  type CSSProperties,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { releaseCanvasGpuMemory } from '../../capture/useCanvasGpuCleanup'
import { isRenderCancelled } from '../../engine'
import { prefersReducedMotion } from '../../native/nativePdfReducedMotion'
import {
  findNativePdfSearchHighlights,
  findNativeSearchPageBox,
  findNativeSearchTextLayer,
  renderNativePdfSearchHighlights
} from '../../native/nativePdfSearch'
import { useNativePdfAnnotationLayer } from '../../native/useNativePdfAnnotationLayer'
import type { NativePdfDocumentStatus } from '../../native/useNativePdfDocument'
import type { NativePdfEngineHandle } from '../../native/useNativePdfEngine'
import type { NativePdfSearchQuery } from '../../native/useNativePdfSearch'

interface NativePdfContinuousFlowProps {
  engine: NativePdfEngineHandle
  totalPages: number
  currentPage: number
  scale: number
  /** Fit scale used immediately for CSS box sizing while the debounced render catches up. */
  fitScale?: number | null
  /** True while the visible scale follows fit mode (page or width). */
  isFitMode?: boolean
  pageWidth: number
  pageHeight: number
  pageUserUnit: number
  documentKey: string
  jumpToPage: (page: number) => void
  /** Document status; annotation layers mount only while it is `ready`. */
  status?: NativePdfDocumentStatus
  /** Active toolbar search query, applied to every rendered page. */
  searchQuery?: NativePdfSearchQuery
  /** Page-local active search match for navigation highlighting. */
  activeMatch?: { pageNumber: number; matchIndex: number } | null
  /** Reports a rendered page's match count into the controller's total. */
  onPageMatchCountChange?: (pageNumber: number, count: number) => void
  errorLabel?: string
  retryLabel?: string
}

/** Number of neighbouring pages rendered above and below the active page. */
const RENDER_OVERSCAN = 2

/** Non-active pages wait briefly after a zoom change so the active page renders first. */
const SECONDARY_PAGE_RENDER_DELAY_MS = 120

const EMPTY_SEARCH_QUERY: NativePdfSearchQuery = {
  keyword: '',
  caseSensitive: false,
  wholeWord: false
}

/** Window in which IntersectionObserver reports are treated as our own scroll. */
const PROGRAMMATIC_SCROLL_SETTLE_MS = 180

interface ContinuousScrollAnchor {
  pageNumber: number
  ratio: number
  basis: 'page' | 'container'
}

function pageTopWithin(scrollEl: HTMLElement, pageEl: HTMLElement): number {
  const scrollRect = scrollEl.getBoundingClientRect()
  const pageRect = pageEl.getBoundingClientRect()
  return pageRect.height > 0 ? pageRect.top - scrollRect.top + scrollEl.scrollTop : pageEl.offsetTop
}

function pageHeightOf(pageEl: HTMLElement): number {
  const rectHeight = pageEl.getBoundingClientRect().height
  return rectHeight > 0 ? rectHeight : pageEl.offsetHeight
}

function captureScrollAnchor(
  scrollEl: HTMLElement,
  pageNumber: number
): ContinuousScrollAnchor | null {
  const pageEl = scrollEl.querySelector<HTMLElement>(`[data-native-pdf-page="${pageNumber}"]`)
  if (!pageEl) return null
  const pageHeight = pageHeightOf(pageEl)
  if (pageHeight > 0) {
    const offsetInPage = scrollEl.scrollTop - pageTopWithin(scrollEl, pageEl)
    return { pageNumber, ratio: offsetInPage / pageHeight, basis: 'page' }
  }
  const scrollHeight = scrollEl.scrollHeight
  return {
    pageNumber,
    ratio: scrollHeight > 0 ? scrollEl.scrollTop / scrollHeight : 0,
    basis: 'container'
  }
}

function restoreScrollAnchor(scrollEl: HTMLElement, anchor: ContinuousScrollAnchor): void {
  const pageEl = scrollEl.querySelector<HTMLElement>(
    `[data-native-pdf-page="${anchor.pageNumber}"]`
  )
  const pageHeight = pageEl ? pageHeightOf(pageEl) : 0
  let target: number
  if (anchor.basis === 'page' && pageEl && pageHeight > 0) {
    target = pageTopWithin(scrollEl, pageEl) + anchor.ratio * pageHeight
  } else if (scrollEl.scrollHeight > 0) {
    target = anchor.ratio * scrollEl.scrollHeight
  } else {
    return
  }
  if (!Number.isFinite(target)) return
  const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight
  if (maxScroll > 0) target = Math.min(target, maxScroll)
  scrollEl.scrollTop = Math.max(0, target)
}

type ContinuousTextContent = Awaited<ReturnType<PDFPageProxy['getTextContent']>>

function totalScaleFactorStyle(scale: number, userUnit: number): CSSProperties {
  return { '--total-scale-factor': String(scale * userUnit) } as CSSProperties
}

interface ContinuousPdfPageProps {
  engine: NativePdfEngineHandle
  pageNumber: number
  scale: number
  displayScale: number
  pageUserUnit: number
  estimatedWidth: number
  estimatedHeight: number
  documentKey: string
  isRendered: boolean
  isPriority: boolean
  status: NativePdfDocumentStatus
  jumpToPage: (page: number) => void
  searchQuery: NativePdfSearchQuery
  activeMatchIndex?: number | null
  errorLabel: string
  retryLabel: string
  onPageMatchCountChange?: (pageNumber: number, count: number) => void
}

const ContinuousPdfPage = memo(function ContinuousPdfPage({
  engine,
  pageNumber,
  scale,
  displayScale,
  pageUserUnit,
  estimatedWidth,
  estimatedHeight,
  documentKey,
  isRendered,
  isPriority,
  status,
  jumpToPage,
  searchQuery,
  activeMatchIndex,
  errorLabel,
  retryLabel,
  onPageMatchCountChange
}: ContinuousPdfPageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const isPriorityRef = useRef(isPriority)
  isPriorityRef.current = isPriority
  const lastRenderScaleRef = useRef<number | null>(null)
  const textLayerRef = useRef<HTMLDivElement | null>(null)
  const annotationLayerRef = useRef<HTMLDivElement | null>(null)
  const searchLayerRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState<{
    w: number
    h: number
    userUnit: number
    scale: number
  } | null>(null)
  const [hasRendered, setHasRendered] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  const [retryToken, setRetryToken] = useState(0)
  const [isTextLayerReady, setIsTextLayerReady] = useState(false)
  const scaleRef = useRef(scale)
  scaleRef.current = scale
  /**
   * One `getTextContent()` lookup per page identity, reused across zooms. The
   * cache is keyed by document identity as well as page so a reload cannot
   * resurrect the previous document's text.
   */
  const textContentCacheRef = useRef<{
    documentKey: string
    pageNumber: number
    promise: Promise<ContinuousTextContent>
  } | null>(null)
  /** The live PDF.js text layer, updated on zoom instead of rebuilt. */
  const liveTextLayerRef = useRef<{
    documentKey: string
    pageNumber: number
    layer: TextLayer
    page: PDFPageProxy
  } | null>(null)

  useNativePdfAnnotationLayer({
    enabled: isRendered && status === 'ready',
    engine,
    status,
    annotationLayerRef,
    documentKey,
    currentPage: pageNumber,
    scale,
    jumpToPage
  })

  // Canvas rendering owns only the pixels. Its cleanup may cancel and release
  // the canvas on zoom, while the text layer below survives and is updated.
  useEffect(() => {
    setHasRendered(false)
    setRenderError(null)
  }, [documentKey, pageNumber])

  const handleRetryRender = useCallback(() => {
    setRenderError(null)
    setRetryToken((token) => token + 1)
  }, [])

  useEffect(() => {
    if (!isRendered) {
      lastRenderScaleRef.current = scale
      return
    }
    const canvas = canvasRef.current
    if (!canvas) return
    const engineInstance = engine()
    if (!engineInstance) return

    let isCancelled = false
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null
    let startTimer: ReturnType<typeof setTimeout> | null = null
    const previousScale = lastRenderScaleRef.current
    lastRenderScaleRef.current = scale
    const isZoomChange = previousScale !== null && previousScale !== scale

    const run = async () => {
      try {
        setRenderError(null)
        const page = await engineInstance.manager.getPage(pageNumber)
        if (isCancelled || !page) return
        const viewport = page.getViewport({ scale })
        const cssWidth = Math.max(1, Math.floor(viewport.width))
        const cssHeight = Math.max(1, Math.floor(viewport.height))
        const rawUserUnit = (viewport as { userUnit?: number }).userUnit
        const userUnit =
          typeof rawUserUnit === 'number' && Number.isFinite(rawUserUnit) && rawUserUnit > 0
            ? rawUserUnit
            : pageUserUnit
        setSize((prev) =>
          prev &&
          prev.w === cssWidth &&
          prev.h === cssHeight &&
          prev.userUnit === userUnit &&
          prev.scale === scale
            ? prev
            : { w: cssWidth, h: cssHeight, userUnit, scale }
        )

        const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr))
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr))

        const ctx = canvas.getContext('2d')
        if (ctx) {
          const task = page.render({
            canvas,
            canvasContext: ctx,
            viewport,
            ...(dpr !== 1 ? { transform: [dpr, 0, 0, dpr, 0, 0] } : {})
          })
          renderTask = task
          await task.promise
          if (isCancelled) return
          canvas.setAttribute('data-native-pdf-canvas-page', String(pageNumber))
        }
        setHasRendered(true)
      } catch (err) {
        if (isCancelled || isRenderCancelled(err)) return
        setRenderError(err instanceof Error ? err.message : String(err))
      }
    }

    if (isZoomChange && !isPriorityRef.current) {
      startTimer = setTimeout(() => {
        startTimer = null
        if (!isCancelled) void run()
      }, SECONDARY_PAGE_RENDER_DELAY_MS)
    } else {
      void run()
    }

    return () => {
      isCancelled = true
      if (startTimer !== null) clearTimeout(startTimer)
      try {
        renderTask?.cancel()
      } catch {
        // best-effort
      }
      releaseCanvasGpuMemory(canvas)
    }
  }, [documentKey, engine, isRendered, pageNumber, pageUserUnit, retryToken, scale])

  // Text layer: built once per page/document, not rebuilt for every zoom step.
  // The PDF.js text geometry is scale-independent; zoom calls `layer.update()`
  // through the effect below instead of cancelling and re-streaming the layer.
  useEffect(() => {
    if (!isRendered) return
    const container = textLayerRef.current
    if (!container) return
    const engineInstance = engine()
    if (!engineInstance) return

    let isCancelled = false
    let layer: TextLayer | null = null
    container.replaceChildren()
    setIsTextLayerReady(false)

    const run = async () => {
      try {
        const page = await engineInstance.manager.getPage(pageNumber)
        if (isCancelled || !page) return

        const cached = textContentCacheRef.current
        const hasCached =
          cached !== null && cached.documentKey === documentKey && cached.pageNumber === pageNumber
        let textContentPromise: Promise<ContinuousTextContent>
        if (hasCached && cached) {
          textContentPromise = cached.promise
        } else {
          textContentPromise = page.getTextContent()
          textContentCacheRef.current = {
            documentKey,
            pageNumber,
            promise: textContentPromise
          }
          // A rejected lookup must not be reused; only real text is cached.
          void textContentPromise.catch(() => {
            if (textContentCacheRef.current?.promise === textContentPromise) {
              textContentCacheRef.current = null
            }
          })
        }

        const textContent = await textContentPromise
        if (isCancelled) return

        // Read the scale after the awaits so a zoom during the lookup builds at
        // the latest one.
        const scaleAtBuild = scaleRef.current
        const viewport = page.getViewport({ scale: scaleAtBuild })
        layer = new TextLayer({ textContentSource: textContent, container, viewport })
        liveTextLayerRef.current = { documentKey, pageNumber, layer, page }
        await layer.render()
        if (isCancelled) return

        if (scaleRef.current !== scaleAtBuild) {
          layer.update({ viewport: page.getViewport({ scale: scaleRef.current }) })
        }
        setIsTextLayerReady(true)
      } catch (error) {
        if (isCancelled) return
        if (error instanceof Error && error.name === 'AbortException') return
        // Best-effort per-page text layer; the page stays readable without it.
      }
    }

    void run()

    return () => {
      isCancelled = true
      if (liveTextLayerRef.current?.layer === layer) {
        liveTextLayerRef.current = null
      }
      try {
        layer?.cancel()
      } catch {
        // best-effort
      }
      layer = null
      container.replaceChildren()
      setIsTextLayerReady(false)
    }
  }, [documentKey, engine, isRendered, pageNumber])

  // Zoom: update the existing text layer instead of rebuilding it.
  useEffect(() => {
    const live = liveTextLayerRef.current
    if (!live || live.documentKey !== documentKey || live.pageNumber !== pageNumber) return
    try {
      live.layer.update({ viewport: live.page.getViewport({ scale }) })
    } catch {
      // A layer torn down mid-update is a normal supersession outcome.
    }
  }, [documentKey, pageNumber, scale])

  // Search highlights are page-local: each rendered page measures its own text
  // runs and reports its match count to the controller.
  useEffect(() => {
    const layer = searchLayerRef.current
    if (!layer) return
    const keyword = searchQuery.keyword

    const clearLayer = (reportZero: boolean) => {
      layer.replaceChildren()
      if (reportZero) onPageMatchCountChange?.(pageNumber, 0)
    }

    if (!isRendered || !isTextLayerReady || !keyword.trim()) {
      clearLayer(true)
      return
    }

    const pageBox = findNativeSearchPageBox(layer)
    const textLayer = findNativeSearchTextLayer(layer)
    if (!pageBox || !textLayer) {
      clearLayer(true)
      return
    }

    try {
      const { matches, highlights } = findNativePdfSearchHighlights({
        keyword,
        pageNumber,
        pageBox,
        textLayer,
        caseSensitive: searchQuery.caseSensitive,
        wholeWord: searchQuery.wholeWord
      })
      renderNativePdfSearchHighlights(layer, highlights, {
        keyword,
        reducedMotion: prefersReducedMotion(),
        activeMatchIndex
      })
      onPageMatchCountChange?.(pageNumber, matches.length)
    } catch {
      layer.replaceChildren()
      onPageMatchCountChange?.(pageNumber, 0)
    }

    return () => {
      layer.replaceChildren()
      onPageMatchCountChange?.(pageNumber, 0)
    }
  }, [
    activeMatchIndex,
    documentKey,
    isRendered,
    isTextLayerReady,
    onPageMatchCountChange,
    pageNumber,
    scale,
    searchQuery,
    size?.h,
    size?.userUnit,
    size?.w
  ])

  const effectiveUserUnit = size?.userUnit ?? pageUserUnit
  const renderedScale = size?.scale ?? scale
  const displayRatio = renderedScale > 0 ? displayScale / renderedScale : 1
  const boxWidth = size ? Math.max(1, Math.round(size.w * displayRatio)) : estimatedWidth
  const boxHeight = size ? Math.max(1, Math.round(size.h * displayRatio)) : estimatedHeight

  return (
    <div
      data-native-pdf-page={pageNumber}
      className="ring-border shadow-overlay bg-surface-secondary/30 relative mx-auto shrink-0 ring-1"
      style={{
        ...totalScaleFactorStyle(displayScale, effectiveUserUnit),
        width: boxWidth,
        height: boxHeight
      }}
    >
      {isRendered && (
        <>
          <canvas
            ref={canvasRef}
            data-native-pdf-canvas
            className="block"
            style={{ width: boxWidth, height: boxHeight }}
          />
          <div
            ref={textLayerRef}
            data-native-pdf-text-layer
            data-native-pdf-text-page={pageNumber}
          />
          <div ref={annotationLayerRef} data-native-pdf-annotation-layer />
          <div ref={searchLayerRef} data-native-pdf-search-layer />
        </>
      )}
      {!hasRendered && !renderError && (
        <div
          aria-hidden
          className="bg-surface/60 text-muted absolute inset-0 flex items-center justify-center"
        >
          <span className="text-sn-11 font-medium tabular-nums">{pageNumber}</span>
        </div>
      )}
      {renderError && (
        <div
          role="alert"
          className="bg-surface/95 custom-scrollbar absolute inset-0 flex justify-center overflow-y-auto overscroll-contain p-3 text-center"
        >
          <div className="m-auto flex max-w-md flex-col items-center gap-2">
            <AppIcon icon={AlertCircleIcon} size={20} className="text-danger shrink-0" />
            <span className="text-sn-12 text-foreground font-medium">{errorLabel}</span>
            <span className="text-sn-11 text-muted max-w-full leading-snug break-words">
              {renderError}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={handleRetryRender}>
              <AppIcon icon={RefreshIcon} size={14} />
              <span>{retryLabel}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  )
})

/**
 * Virtualized vertical page stack for continuous-flow mode (`isWheelPageTurnEnabled === false`).
 *
 * All `totalPages` slots are laid out vertically so native scrolling flows smoothly across
 * pages, while only `[activePage - 2 .. activePage + 2]` mount canvases and text layers.
 */
function NativePdfContinuousFlow({
  engine,
  totalPages,
  currentPage,
  scale,
  fitScale = null,
  isFitMode = false,
  pageWidth,
  pageHeight,
  pageUserUnit,
  documentKey,
  jumpToPage,
  status = 'ready',
  searchQuery = EMPTY_SEARCH_QUERY,
  activeMatch = null,
  onPageMatchCountChange,
  errorLabel = 'pdf_load_error',
  retryLabel = 'try_again'
}: NativePdfContinuousFlowProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [visiblePage, setVisiblePage] = useState(currentPage)
  // Starts unset so the first effect always scrolls the initial/resumed page
  // into view. Without that initial scroll, a page > 1 opens with scrollTop = 0
  // and the IntersectionObserver reports page 1, resetting the viewer.
  const lastReportedPageRef = useRef<number | null>(null)
  const currentPageRef = useRef(currentPage)
  currentPageRef.current = currentPage
  const isProgrammaticScrollRef = useRef(false)
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scrollAnchorRef = useRef<ContinuousScrollAnchor | null>(null)
  const previousScaleRef = useRef(scale)

  const beginProgrammaticScroll = useCallback(() => {
    isProgrammaticScrollRef.current = true
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current)
    programmaticTimerRef.current = setTimeout(() => {
      isProgrammaticScrollRef.current = false
      programmaticTimerRef.current = null
    }, PROGRAMMATIC_SCROLL_SETTLE_MS)
  }, [])

  const displayScale = (isFitMode ? fitScale : null) ?? scale
  const estimatePageSize = (size: number): number => {
    const scaled = size * displayScale
    if (!Number.isFinite(scaled) || scaled <= 0) return 1
    return Math.max(1, Math.round(scaled))
  }
  const estimatedWidth = estimatePageSize(pageWidth)
  const estimatedHeight = estimatePageSize(pageHeight)

  const pageNumbers = useMemo(
    () => Array.from({ length: Math.max(0, totalPages) }, (_, index) => index + 1),
    [totalPages]
  )

  // A new document may start on the same page number as the previous one; its
  // first scroll must still run, so forget the old reported page.
  useEffect(() => {
    lastReportedPageRef.current = null
  }, [documentKey])

  // Sync external page jumps (toolbar, thumbnail rail, keyboard shortcuts) into scroll position.
  useEffect(() => {
    setVisiblePage(currentPage)
    if (lastReportedPageRef.current === currentPage) return
    lastReportedPageRef.current = currentPage

    const scrollEl = scrollRef.current
    if (!scrollEl) return
    const target = scrollEl.querySelector<HTMLElement>(`[data-native-pdf-page="${currentPage}"]`)
    if (!target || typeof target.scrollIntoView !== 'function') return

    beginProgrammaticScroll()
    target.scrollIntoView({ block: 'start' })
    scrollAnchorRef.current = captureScrollAnchor(scrollEl, currentPage)
  }, [beginProgrammaticScroll, currentPage, documentKey])

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current)
    }
  }, [])

  // Scroll anchoring on zoom/resize: the page stack changes height when scale
  // changes, which shifts scrollTop and makes IntersectionObserver think another
  // page is now the centre. Restore the active page's proportional offset in the
  // same layout phase that applies the new scale, with IO briefly suppressed.
  useLayoutEffect(() => {
    const scrollEl = scrollRef.current
    if (!scrollEl) return
    if (previousScaleRef.current !== scale) {
      previousScaleRef.current = scale
      beginProgrammaticScroll()
      const anchor = scrollAnchorRef.current
      if (anchor) restoreScrollAnchor(scrollEl, anchor)
    }
    scrollAnchorRef.current = captureScrollAnchor(
      scrollEl,
      lastReportedPageRef.current ?? currentPageRef.current
    )
  }, [beginProgrammaticScroll, currentPage, documentKey, scale, totalPages, visiblePage])

  const handleScroll = () => {
    const scrollEl = scrollRef.current
    if (!scrollEl) return
    scrollAnchorRef.current = captureScrollAnchor(
      scrollEl,
      lastReportedPageRef.current ?? currentPageRef.current
    )
  }

  // Track which page occupies the viewport center while the user scrolls.
  useEffect(() => {
    const scrollEl = scrollRef.current
    if (!scrollEl || typeof IntersectionObserver !== 'function') return

    const ratios = new Map<number, number>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const raw = entry.target.getAttribute('data-native-pdf-page')
          const pageNum = raw ? Number.parseInt(raw, 10) : NaN
          if (!Number.isFinite(pageNum)) continue
          if (entry.isIntersecting) ratios.set(pageNum, entry.intersectionRatio)
          else ratios.delete(pageNum)
        }

        if (ratios.size === 0 || isProgrammaticScrollRef.current) return

        let bestPage = lastReportedPageRef.current ?? currentPageRef.current
        let bestRatio = -1
        for (const [pageNum, ratio] of ratios) {
          if (ratio > bestRatio) {
            bestRatio = ratio
            bestPage = pageNum
          }
        }

        if (bestPage !== lastReportedPageRef.current) {
          lastReportedPageRef.current = bestPage
          setVisiblePage(bestPage)
          jumpToPage(bestPage)
        }
      },
      {
        root: scrollEl,
        threshold: [0, 0.25, 0.5, 0.75, 1]
      }
    )

    const pageNodes = scrollEl.querySelectorAll<HTMLElement>('[data-native-pdf-page]')
    for (const node of pageNodes) observer.observe(node)

    return () => observer.disconnect()
  }, [documentKey, jumpToPage, totalPages])

  const minRendered = Math.max(1, visiblePage - RENDER_OVERSCAN)
  const maxRendered = Math.min(totalPages, visiblePage + RENDER_OVERSCAN)

  return (
    <div
      ref={scrollRef}
      data-native-pdf-scroll
      data-native-pdf-continuous="true"
      className="pdf-canvas-container bg-surface custom-scrollbar flex flex-col items-start gap-4 overflow-auto py-4"
      onScroll={handleScroll}
    >
      {pageNumbers.map((pageNumber) => (
        <ContinuousPdfPage
          key={pageNumber}
          engine={engine}
          pageNumber={pageNumber}
          scale={scale}
          displayScale={displayScale}
          pageUserUnit={pageUserUnit}
          estimatedWidth={estimatedWidth}
          estimatedHeight={estimatedHeight}
          documentKey={documentKey}
          isRendered={pageNumber >= minRendered && pageNumber <= maxRendered}
          isPriority={pageNumber === visiblePage}
          status={status}
          jumpToPage={jumpToPage}
          searchQuery={searchQuery}
          activeMatchIndex={activeMatch?.pageNumber === pageNumber ? activeMatch.matchIndex : null}
          errorLabel={errorLabel}
          retryLabel={retryLabel}
          onPageMatchCountChange={onPageMatchCountChange}
        />
      ))}
    </div>
  )
}

export default memo(NativePdfContinuousFlow)
