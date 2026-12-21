import {
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { useLocalStorage } from './useLocalStorage'

/**
 * Panel-resize geometry.
 *
 * This was `constants/panelResize.ts` (the body class) plus
 * `hooks/panelResize/panelResizeUtils.ts` (the bounds arithmetic) — three files
 * and two directories for one hook, where the constants module had exactly one
 * consumer, the utils module, which itself had exactly one consumer, this file.
 * The hook and its arithmetic are now one unit, well inside the 650-line hook
 * limit.
 */
/** Set on `document.body` synchronously while divider drag runs (before React state updates). */
const PANEL_RESIZING_BODY_CLASS = 'panel-resizing'

/** Width of the divider column; matches `.panel-resizer` in `_resizer.css`. */
export const DEFAULT_RESIZER_WIDTH = 10
/** Minimum widths shared with `PanelResizer` so its ARIA bounds match drag math. */
export const DEFAULT_MIN_LEFT_PX = 300
export const DEFAULT_MIN_RIGHT_PX = 400
const WIDTH_CHANGE_THRESHOLD = 0.3

function setBodyResizingState(isResizing: boolean) {
  if (typeof document === 'undefined') return
  if (isResizing) {
    document.body.classList.add(PANEL_RESIZING_BODY_CLASS)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  } else {
    document.body.classList.remove(PANEL_RESIZING_BODY_CLASS)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }
}

export function calculatePanelBounds(
  containerWidth: number,
  resizerWidth: number,
  minLeft: number,
  minRight: number
) {
  // The divider is a real 10px column now, not a 48px dock rail. No extra
  // minimum is imposed: the layout and the drag math must agree on the same
  // width, otherwise the panel edge and the pointer drift apart.
  const effectiveResizerWidth = Math.max(0, resizerWidth)
  const maxAvailable = Math.max(0, containerWidth - effectiveResizerWidth)
  const safeMinLeft = Math.min(minLeft, maxAvailable)
  const safeMaxLeft = Math.max(safeMinLeft, containerWidth - minRight - effectiveResizerWidth)
  return { effectiveResizerWidth, safeMinLeft, safeMaxLeft }
}

function clampPanelWidthPx(widthPx: number, safeMinLeft: number, safeMaxLeft: number): number {
  return Math.max(safeMinLeft, Math.min(widthPx, safeMaxLeft))
}

function clampPanelPercentage(
  currentPercentage: number,
  containerWidth: number,
  safeMinLeft: number,
  safeMaxLeft: number
): number {
  const desiredWidthPx = (currentPercentage / 100) * containerWidth
  const clampedWidthPx = clampPanelWidthPx(desiredWidthPx, safeMinLeft, safeMaxLeft)
  return containerWidth > 0 ? (clampedWidthPx / containerWidth) * 100 : currentPercentage
}

export interface PanelContainerRect {
  left: number
  right: number
  width: number
}

/**
 * The panels are sized as a percentage of the flex container's *content box*,
 * while pointer coordinates are viewport-relative. Measuring the parent (and
 * removing its horizontal padding) keeps min-width clamps and drag deltas in
 * the same coordinate space; using `window.innerWidth` made the outer gutter
 * count as panel width, so a 300px minimum rendered as ~290px.
 */
/**
 * Horizontal padding of the panel container. The container's padding is stable
 * between layout changes, so pointer-move measurements reuse it instead of
 * forcing `getComputedStyle` on every frame. Resize notifications clear it.
 */
const panelPaddingCache = new WeakMap<HTMLElement, { left: number; right: number }>()

export function invalidatePanelContainerMeasurement(parent: HTMLElement | null): void {
  if (parent) panelPaddingCache.delete(parent)
}

export function measurePanelContainer(parent: HTMLElement | null): PanelContainerRect | null {
  if (!parent || typeof window === 'undefined') return null

  const rect = parent.getBoundingClientRect()
  let padding = panelPaddingCache.get(parent)
  if (!padding) {
    const style = window.getComputedStyle(parent)
    padding = {
      left: Number.parseFloat(style.paddingLeft) || 0,
      right: Number.parseFloat(style.paddingRight) || 0
    }
    panelPaddingCache.set(parent, padding)
  }
  const width = Math.max(0, rect.width - padding.left - padding.right)

  return {
    left: rect.left + padding.left,
    right: rect.right - padding.right,
    width
  }
}

function getPanelContainerWidth(parent: HTMLElement | null): number {
  const measured = measurePanelContainer(parent)
  if (measured) return measured.width
  return typeof window !== 'undefined' ? window.innerWidth : 1200
}

interface UsePanelResizeOptions {
  initialWidth?: number
  minLeft?: number
  minRight?: number
  storageKey: string
  isReversed?: boolean
  resizerWidth?: number
}

interface UsePanelResizeReturn {
  leftPanelWidth: number
  setLeftPanelWidth: Dispatch<SetStateAction<number>>
  isResizing: boolean
  handlePointerDown: (e: ReactPointerEvent) => void
  handlePointerMove: (e: ReactPointerEvent) => void
  handlePointerUp: (e: ReactPointerEvent) => void
  handleLostPointerCapture: (e: ReactPointerEvent) => void
  nudgeLeftPanelWidth: (deltaPx: number) => void
  leftPanelRef: RefObject<HTMLElement | null>
  resizerRef: RefObject<HTMLElement | null>
}

export function usePanelResize({
  initialWidth = 50,
  minLeft = DEFAULT_MIN_LEFT_PX,
  minRight = DEFAULT_MIN_RIGHT_PX,
  storageKey,
  isReversed = false,
  resizerWidth = DEFAULT_RESIZER_WIDTH
}: UsePanelResizeOptions): UsePanelResizeReturn {
  const [leftPanelWidth, setLeftPanelWidth] = useLocalStorage<number>(storageKey, initialWidth)
  const [isResizing, setIsResizing] = useState<boolean>(false)
  const leftPanelRef = useRef<HTMLElement | null>(null)
  const [containerWidth, setContainerWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200
  )
  const containerRafRef = useRef<number | null>(null)
  const resizeObserverRef = useRef<ResizeObserver | null>(null)
  const observedParentRef = useRef<HTMLElement | null>(null)

  const applyContainerWidth = useCallback(() => {
    const nextWidth = getPanelContainerWidth(leftPanelRef.current?.parentElement ?? null)
    setContainerWidth((previous) => (Math.abs(previous - nextWidth) < 0.5 ? previous : nextWidth))
  }, [])

  const handleContainerWidthUpdate = useCallback(() => {
    if (containerRafRef.current !== null) cancelAnimationFrame(containerRafRef.current)
    containerRafRef.current = requestAnimationFrame(() => {
      containerRafRef.current = null
      const parent = leftPanelRef.current?.parentElement
      if (parent) panelPaddingCache.delete(parent)
      applyContainerWidth()
    })
  }, [applyContainerWidth])

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return

    // Measure before the first paint: the initial state uses window.innerWidth,
    // which includes the workspace gutter. A deferred measurement would let the
    // first paint (and its width transition) land on a slightly wrong width.
    applyContainerWidth()
    window.addEventListener('resize', handleContainerWidthUpdate)

    return () => {
      window.removeEventListener('resize', handleContainerWidthUpdate)
      if (containerRafRef.current !== null) {
        cancelAnimationFrame(containerRafRef.current)
        containerRafRef.current = null
      }
    }
  }, [applyContainerWidth, handleContainerWidthUpdate])

  // The left panel can be conditionally rendered, so its ref may be null on the
  // first commit. Re-check after every render and attach the observer as soon
  // as the parent element exists.
  useLayoutEffect(() => {
    const parent =
      typeof ResizeObserver !== 'undefined' ? (leftPanelRef.current?.parentElement ?? null) : null
    if (parent === observedParentRef.current) return
    resizeObserverRef.current?.disconnect()
    resizeObserverRef.current = null
    observedParentRef.current = parent
    if (!parent) return
    const observer = new ResizeObserver(handleContainerWidthUpdate)
    observer.observe(parent)
    resizeObserverRef.current = observer
  })

  useEffect(() => {
    return () => {
      resizeObserverRef.current?.disconnect()
      resizeObserverRef.current = null
      observedParentRef.current = null
    }
  }, [])

  const { effectiveResizerWidth, safeMinLeft, safeMaxLeft } = calculatePanelBounds(
    containerWidth,
    resizerWidth,
    minLeft,
    minRight
  )

  const clampedPercentage = clampPanelPercentage(
    leftPanelWidth,
    containerWidth,
    safeMinLeft,
    safeMaxLeft
  )

  const resizerRef = useRef<HTMLElement | null>(null)
  const pointerCaptureRef = useRef<{ element: HTMLElement; pointerId: number } | null>(null)
  const pendingWidthRef = useRef<number>(clampedPercentage)
  const startWidthRef = useRef<number>(clampedPercentage)
  const isResizingRef = useRef<boolean>(false)
  const rafIdRef = useRef<number | null>(null)
  const leftPanelWidthRef = useRef(clampedPercentage)
  leftPanelWidthRef.current = clampedPercentage

  // Any render during a drag (a window resize updating the container width, an
  // app-level state change) re-applies the committed percentage as the style
  // prop. The pending width lives only in a ref + direct DOM write, so restore
  // it after that commit; otherwise the panel can jump back mid-drag.
  useLayoutEffect(() => {
    const node = leftPanelRef.current
    if (!isResizingRef.current || !node) return

    const width = getPanelContainerWidth(node.parentElement)
    const bounds = calculatePanelBounds(width, effectiveResizerWidth, minLeft, minRight)
    const nextWidth = clampPanelPercentage(
      pendingWidthRef.current,
      width,
      bounds.safeMinLeft,
      bounds.safeMaxLeft
    )
    pendingWidthRef.current = nextWidth
    node.style.width = `${nextWidth}%`
  })

  const endResize = useCallback(() => {
    if (!isResizingRef.current) return
    isResizingRef.current = false
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }

    setBodyResizingState(false)
    resizerRef.current?.classList.remove('dragging')

    const capture = pointerCaptureRef.current
    pointerCaptureRef.current = null
    if (capture) {
      try {
        capture.element.releasePointerCapture(capture.pointerId)
      } catch {
        // The element may already be detached.
      }
    }

    const finalWidth = pendingWidthRef.current
    const widthDiff = Math.abs(finalWidth - startWidthRef.current)
    setIsResizing(false)

    if (widthDiff + Number.EPSILON >= WIDTH_CHANGE_THRESHOLD) {
      setLeftPanelWidth(finalWidth)
    } else {
      // Snap visual width back to the committed value to avoid DOM/style desync
      // when the drag was below threshold (pendingWidth was rendered via direct
      // style.width but not persisted).
      if (leftPanelRef.current) {
        leftPanelRef.current.style.width = `${leftPanelWidthRef.current}%`
      }
    }
  }, [setLeftPanelWidth])

  const handlePointerDown = useCallback((e: ReactPointerEvent) => {
    // Only the primary button starts a drag; right/middle click must keep
    // their native menu/autoscroll behavior instead of entering resize mode.
    if (typeof e.button === 'number' && e.button !== 0) return
    e.preventDefault()
    isResizingRef.current = true
    setBodyResizingState(true)
    setIsResizing(true)
    resizerRef.current?.classList.add('dragging')

    const captureTarget = e.currentTarget as HTMLElement
    try {
      captureTarget.setPointerCapture(e.pointerId)
      pointerCaptureRef.current = { element: captureTarget, pointerId: e.pointerId }
    } catch {
      // Degrades gracefully if element detached
    }

    pendingWidthRef.current = leftPanelWidthRef.current
    startWidthRef.current = leftPanelWidthRef.current
  }, [])

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent) => {
      if (!isResizingRef.current) return

      const container =
        measurePanelContainer(leftPanelRef.current?.parentElement ?? null) ??
        ({
          left: 0,
          right: window.innerWidth,
          width: window.innerWidth
        } satisfies PanelContainerRect)
      const bounds = calculatePanelBounds(container.width, effectiveResizerWidth, minLeft, minRight)
      // The drag handle is centred on the divider. Subtracting half of its
      // width turns the pointer position into the panel edge, so grabbing the
      // handle does not jump the panel by ~24px on the first move (the
      // reversed branch already did this).
      const newWidthPx = isReversed
        ? container.right - e.clientX - effectiveResizerWidth / 2
        : e.clientX - container.left - effectiveResizerWidth / 2

      const clampedWidthPxVal = clampPanelWidthPx(
        newWidthPx,
        bounds.safeMinLeft,
        bounds.safeMaxLeft
      )
      const percentage = container.width > 0 ? (clampedWidthPxVal / container.width) * 100 : 50
      pendingWidthRef.current = percentage

      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
      }
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null
        if (leftPanelRef.current) {
          leftPanelRef.current.style.width = `${percentage}%`
        }
      })
    },
    [effectiveResizerWidth, isReversed, minLeft, minRight]
  )

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent) => {
      const capture = pointerCaptureRef.current
      pointerCaptureRef.current = null
      if (capture) {
        try {
          capture.element.releasePointerCapture(e.pointerId)
        } catch {
          // Safe to ignore
        }
      }
      endResize()
    },
    [endResize]
  )

  const handleLostPointerCapture = useCallback(() => {
    endResize()
  }, [endResize])

  const nudgeLeftPanelWidth = useCallback(
    (deltaPx: number) => {
      const currentContainerWidth = getPanelContainerWidth(
        leftPanelRef.current?.parentElement ?? null
      )
      const bounds = calculatePanelBounds(
        currentContainerWidth,
        effectiveResizerWidth,
        minLeft,
        minRight
      )
      const currentPx = (leftPanelWidthRef.current / 100) * currentContainerWidth
      const nextPx = clampPanelWidthPx(currentPx + deltaPx, bounds.safeMinLeft, bounds.safeMaxLeft)
      const nextPercentage = currentContainerWidth > 0 ? (nextPx / currentContainerWidth) * 100 : 50
      const diff = Math.abs(nextPercentage - leftPanelWidthRef.current)
      if (diff + Number.EPSILON < WIDTH_CHANGE_THRESHOLD) return
      leftPanelWidthRef.current = nextPercentage
      setLeftPanelWidth(nextPercentage)
    },
    [minLeft, minRight, effectiveResizerWidth, setLeftPanelWidth]
  )

  const endResizeRef = useRef(endResize)
  endResizeRef.current = endResize

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      if (isResizingRef.current) {
        endResizeRef.current()
      }
      setBodyResizingState(false)
    }
  }, [])

  /**
   * Window-level safety net for a drag React never got to hear about.
   *
   * `endResize` is otherwise only reachable from React's `onPointerUp` /
   * `onLostPointerCapture` on the drag area, and neither is guaranteed: a
   * pointer cancelled by the browser (a competing drag, a context menu, a
   * devtools gesture), released while focus sat in another window, or lost
   * because the captured element went away mid-drag all end the gesture without
   * a React event. A missed end is not cosmetic — it leaves `isResizing` true,
   * which is what pins `pointer-events: none` onto the AI panel and keeps
   * `cursor: col-resize` / `user-select: none` on the body.
   *
   * Window-level rather than on the drag area on purpose: the panel it resizes
   * is, during the drag, being covered by a `WebContentsView` composited above
   * the DOM, and a native view swallows the pointer events aimed at anything
   * beneath it. These listeners are also idempotent against the React ones —
   * `endResize` returns immediately once `isResizingRef` is false.
   */
  useEffect(() => {
    const handleResizeEnd = () => {
      if (isResizingRef.current) endResizeRef.current()
    }

    window.addEventListener('pointerup', handleResizeEnd)
    window.addEventListener('pointercancel', handleResizeEnd)
    window.addEventListener('blur', handleResizeEnd)

    return () => {
      window.removeEventListener('pointerup', handleResizeEnd)
      window.removeEventListener('pointercancel', handleResizeEnd)
      window.removeEventListener('blur', handleResizeEnd)
    }
  }, [])

  return useMemo(
    () => ({
      leftPanelWidth: clampedPercentage,
      setLeftPanelWidth,
      isResizing,
      handlePointerDown,
      handlePointerMove,
      handlePointerUp,
      handleLostPointerCapture,
      nudgeLeftPanelWidth,
      leftPanelRef,
      resizerRef
    }),
    [
      clampedPercentage,
      setLeftPanelWidth,
      isResizing,
      handlePointerDown,
      handlePointerMove,
      handlePointerUp,
      handleLostPointerCapture,
      nudgeLeftPanelWidth
    ]
  )
}
