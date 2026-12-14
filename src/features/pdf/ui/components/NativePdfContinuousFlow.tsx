import { TextLayer } from 'pdfjs-dist'
import { type CSSProperties, memo, useEffect, useMemo, useRef, useState } from 'react'

import { releaseCanvasGpuMemory } from '../../capture/useCanvasGpuCleanup'
import { isRenderCancelled } from '../../engine'
import type { NativePdfEngineHandle } from '../../native/useNativePdfEngine'

interface NativePdfContinuousFlowProps {
  engine: NativePdfEngineHandle
  totalPages: number
  currentPage: number
  scale: number
  pageWidth: number
  pageHeight: number
  pageUserUnit: number
  documentKey: string
  jumpToPage: (page: number) => void
}

/** Number of neighbouring pages rendered above and below the active page. */
const RENDER_OVERSCAN = 2

function totalScaleFactorStyle(scale: number, userUnit: number): CSSProperties {
  return { '--total-scale-factor': String(scale * userUnit) } as CSSProperties
}

interface ContinuousPdfPageProps {
  engine: NativePdfEngineHandle
  pageNumber: number
  scale: number
  pageUserUnit: number
  estimatedWidth: number
  estimatedHeight: number
  documentKey: string
  isRendered: boolean
}

const ContinuousPdfPage = memo(function ContinuousPdfPage({
  engine,
  pageNumber,
  scale,
  pageUserUnit,
  estimatedWidth,
  estimatedHeight,
  documentKey,
  isRendered
}: ContinuousPdfPageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const textLayerRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  useEffect(() => {
    if (!isRendered) return
    const canvas = canvasRef.current
    const textLayerEl = textLayerRef.current
    if (!canvas || !textLayerEl) return

    let isCancelled = false
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null
    let textLayer: TextLayer | null = null

    const run = async () => {
      try {
        const liveEngine = engine()
        if (!liveEngine) return
        const page = await liveEngine.manager.getPage(pageNumber)
        if (isCancelled || !page) return

        const viewport = page.getViewport({ scale })
        const cssWidth = Math.max(1, Math.floor(viewport.width))
        const cssHeight = Math.max(1, Math.floor(viewport.height))
        setSize((prev) =>
          prev && prev.w === cssWidth && prev.h === cssHeight ? prev : { w: cssWidth, h: cssHeight }
        )

        const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr))
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr))
        canvas.style.width = `${cssWidth}px`
        canvas.style.height = `${cssHeight}px`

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

        const textContent = await page.getTextContent()
        if (isCancelled) return
        textLayerEl.replaceChildren()
        textLayer = new TextLayer({
          textContentSource: textContent,
          container: textLayerEl,
          viewport
        })
        await textLayer.render()
      } catch (err) {
        if (isCancelled || isRenderCancelled(err)) return
        // Best-effort per-page render; keep viewer usable for other pages.
      }
    }

    void run()

    return () => {
      isCancelled = true
      try {
        renderTask?.cancel()
      } catch {
        // best-effort
      }
      try {
        textLayer?.cancel()
      } catch {
        // best-effort
      }
      textLayerEl.replaceChildren()
      releaseCanvasGpuMemory(canvas)
    }
  }, [documentKey, engine, isRendered, pageNumber, scale])

  const boxWidth = size?.w ?? estimatedWidth
  const boxHeight = size?.h ?? estimatedHeight

  return (
    <div
      data-native-pdf-page={pageNumber}
      className="ring-border shadow-overlay bg-surface-secondary/30 relative shrink-0 ring-1"
      style={{
        ...totalScaleFactorStyle(scale, pageUserUnit),
        width: boxWidth,
        height: boxHeight
      }}
    >
      {isRendered && (
        <>
          <canvas ref={canvasRef} data-native-pdf-canvas className="block" />
          <div
            ref={textLayerRef}
            data-native-pdf-text-layer
            data-native-pdf-text-page={pageNumber}
          />
          <div data-native-pdf-annotation-layer />
          <div data-native-pdf-search-layer />
        </>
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
  pageWidth,
  pageHeight,
  pageUserUnit,
  documentKey,
  jumpToPage
}: NativePdfContinuousFlowProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [visiblePage, setVisiblePage] = useState(currentPage)
  const lastReportedPageRef = useRef(currentPage)
  const isProgrammaticScrollRef = useRef(false)
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const estimatedWidth = Math.max(1, Math.round(pageWidth * scale))
  const estimatedHeight = Math.max(1, Math.round(pageHeight * scale))

  const pageNumbers = useMemo(
    () => Array.from({ length: Math.max(0, totalPages) }, (_, index) => index + 1),
    [totalPages]
  )

  // Sync external page jumps (toolbar, thumbnail rail, keyboard shortcuts) into scroll position.
  useEffect(() => {
    setVisiblePage(currentPage)
    if (lastReportedPageRef.current === currentPage) return
    lastReportedPageRef.current = currentPage

    const scrollEl = scrollRef.current
    if (!scrollEl) return
    const target = scrollEl.querySelector<HTMLElement>(`[data-native-pdf-page="${currentPage}"]`)
    if (!target || typeof target.scrollIntoView !== 'function') return

    isProgrammaticScrollRef.current = true
    target.scrollIntoView({ block: 'start' })
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current)
    programmaticTimerRef.current = setTimeout(() => {
      isProgrammaticScrollRef.current = false
      programmaticTimerRef.current = null
    }, 180)
  }, [currentPage])

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current)
    }
  }, [])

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

        let bestPage = lastReportedPageRef.current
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
      className="pdf-canvas-container bg-surface flex flex-col items-center gap-4 overflow-auto py-4"
    >
      {pageNumbers.map((pageNumber) => (
        <ContinuousPdfPage
          key={pageNumber}
          engine={engine}
          pageNumber={pageNumber}
          scale={scale}
          pageUserUnit={pageUserUnit}
          estimatedWidth={estimatedWidth}
          estimatedHeight={estimatedHeight}
          documentKey={documentKey}
          isRendered={pageNumber >= minRendered && pageNumber <= maxRendered}
        />
      ))}
    </div>
  )
}

export default memo(NativePdfContinuousFlow)
