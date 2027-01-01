import { useCaptureScreen } from '@platform/electron/api/useSystemApi'

import { useToastActions } from '@app/providers'
import { trapTabFocusInContainer, useNativeViewOcclusion } from '@shared/hooks'
import { Logger } from '@shared/lib/logger'
import { cn } from '@shared/lib/uiUtils'

import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import type { CaptureRect } from '../types'

const MIN_SELECTION_SIZE = 20

/** Stable zero point: a fresh object here would re-render for nothing. */
const SELECTION_ORIGIN: Point = { x: 0, y: 0 }

interface Point {
  x: number
  y: number
}

interface ScreenshotToolProps {
  isActive: boolean
  onCapture: (image: string, rect: CaptureRect) => void
  onClose: () => void
}

function getSelectionRect(start: Point, end: Point): CaptureRect {
  return {
    left: Math.min(start.x, end.x),
    top: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y)
  }
}

function ScreenshotTool({ isActive, onCapture, onClose }: ScreenshotToolProps) {
  const { t } = useTranslation()
  const { showError } = useToastActions()
  const [isSelecting, setIsSelecting] = useState(false)
  const [startPos, setStartPos] = useState<Point>(SELECTION_ORIGIN)
  const [endPos, setEndPos] = useState<Point>(SELECTION_ORIGIN)
  /**
   * The selection surface hides native views so the dim mask and crosshair are
   * visible over the AI/Drive page. Once the rectangle is committed, those
   * views must come back *before* the actual screen capture, or the captured
   * image would show the placeholder instead of the page the user selected.
   */
  const [isCapturing, setIsCapturing] = useState(false)
  const captureEpochRef = useRef(0)
  const overlayRef = useRef<HTMLDivElement>(null)
  // Drag state mirrored into refs: the window-level listeners below run outside
  // React's render closure and must see the pointer position of the current
  // event, not the one from the render that attached them.
  const isSelectingRef = useRef(false)
  const pointerActiveRef = useRef(false)
  const lastMoveEventRef = useRef<Event | null>(null)
  const startPosRef = useRef<Point>(SELECTION_ORIGIN)
  const endPosRef = useRef<Point>(SELECTION_ORIGIN)
  // useId can contain characters that are awkward inside `url(#…)`; keep the
  // fragment identifier to a safe alphabet.
  const maskId = `shot-mask-${useId().replaceAll(/[^a-zA-Z0-9_-]/g, '')}`
  const { mutateAsync: captureScreenMutation } = useCaptureScreen()

  // The crop surface is a fixed, full-window DOM layer. Managed WebContentsViews
  // composite above the DOM, so they have to step out while the selection is
  // drawn. Only the PDF-side native view (Google Drive) shares the region being
  // cropped: the AI panel stays visible so the page you are sending to does not
  // blank to a dark shell while you choose the area.
  useNativeViewOcclusion(isActive && !isCapturing, 'pdf')

  const resetSelection = useCallback(() => {
    captureEpochRef.current += 1
    isSelectingRef.current = false
    pointerActiveRef.current = false
    startPosRef.current = SELECTION_ORIGIN
    endPosRef.current = SELECTION_ORIGIN
    setIsCapturing(false)
    setIsSelecting(false)
    setStartPos(SELECTION_ORIGIN)
    setEndPos(SELECTION_ORIGIN)
    if (overlayRef.current) {
      overlayRef.current.style.display = ''
    }
  }, [])

  useEffect(
    () => () => {
      captureEpochRef.current += 1
    },
    []
  )

  const beginSelection = useCallback((point: Point) => {
    isSelectingRef.current = true
    startPosRef.current = point
    endPosRef.current = point
    setIsSelecting(true)
    setStartPos(point)
    setEndPos(point)
  }, [])

  const updateSelection = useCallback((point: Point) => {
    if (!isSelectingRef.current) return
    endPosRef.current = point
    setEndPos(point)
  }, [])

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    pointerActiveRef.current = true
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      // Pointer capture can fail if the pointer is already released.
    }
    beginSelection({ x: e.clientX, y: e.clientY })
  }

  const handleMouseDown = (e: ReactMouseEvent) => {
    if (pointerActiveRef.current || e.button !== 0) return
    e.preventDefault()
    beginSelection({ x: e.clientX, y: e.clientY })
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    lastMoveEventRef.current = e.nativeEvent
    updateSelection({ x: e.clientX, y: e.clientY })
  }

  const handleMouseMove = (e: ReactMouseEvent) => {
    if (pointerActiveRef.current) return
    lastMoveEventRef.current = e.nativeEvent
    updateSelection({ x: e.clientX, y: e.clientY })
  }

  const performCapture = useCallback(
    async (rect: CaptureRect) => {
      const captureEpoch = ++captureEpochRef.current
      setIsCapturing(true)
      if (overlayRef.current) {
        overlayRef.current.style.display = 'none'
      }

      // Two frames: React commits the occlusion release, then the native host
      // publishes its visibility on the next frame. Capturing earlier would
      // photograph the empty placeholder the overlay was covering.
      await new Promise((resolve) =>
        requestAnimationFrame(() => {
          requestAnimationFrame(resolve)
        })
      )
      if (captureEpochRef.current !== captureEpoch) return

      try {
        const croppedImage = await captureScreenMutation({
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        })
        if (captureEpochRef.current !== captureEpoch) return

        if (croppedImage) {
          try {
            await onCapture(croppedImage, rect)
          } catch (innerError) {
            Logger.error('[ScreenshotTool] onCapture error:', innerError)
            if (captureEpochRef.current === captureEpoch) {
              showError('toast_capture_failed')
            }
          }
        } else {
          Logger.warn('[ScreenshotTool] Empty capture result')
          showError('toast_capture_failed')
        }
        if (captureEpochRef.current === captureEpoch) {
          onClose()
        }
      } catch (error) {
        Logger.error('[ScreenshotTool] Capture error:', error)
        if (captureEpochRef.current === captureEpoch) {
          showError('toast_capture_failed')
          onClose()
        }
      } finally {
        if (captureEpochRef.current === captureEpoch) {
          setIsCapturing(false)
        }
      }
    },
    [captureScreenMutation, onCapture, onClose, showError]
  )

  /**
   * The drag ends on the window, not on the overlay.
   *
   * `mouseup` is only delivered to the element under the pointer; releasing the
   * button outside the window (or a system `pointercancel`) never reached the
   * overlay, so the half-drawn rectangle stayed on screen and the tool could not
   * be used again. Both end events are bound here for the duration of the drag;
   * the first one wins, the second is a no-op.
   */
  useEffect(() => {
    if (!isSelecting) return

    const finishSelection = (point?: Point) => {
      if (!isSelectingRef.current) return
      if (point) {
        endPosRef.current = point
        setEndPos(point)
      }
      isSelectingRef.current = false
      pointerActiveRef.current = false
      setIsSelecting(false)

      const rect = getSelectionRect(startPosRef.current, endPosRef.current)
      if (rect.width < MIN_SELECTION_SIZE || rect.height < MIN_SELECTION_SIZE) {
        resetSelection()
        showError('toast_capture_selection_too_small')
        onClose()
        return
      }

      void performCapture(rect)
    }

    const handleRelease = (event: { clientX: number; clientY: number }) => {
      finishSelection({ x: event.clientX, y: event.clientY })
    }
    const handleMove = (event: MouseEvent | PointerEvent) => {
      if (lastMoveEventRef.current === event) return
      if (pointerActiveRef.current && event.type === 'mousemove') return
      updateSelection({ x: event.clientX, y: event.clientY })
    }
    // Pointer cancel / window blur: discard the half-drawn rectangle, close
    // the tool and tell the user instead of silently leaving it frozen.
    const handleCancel = () => {
      resetSelection()
      showError('toast_capture_cancelled')
      onClose()
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('pointerup', handleRelease)
    window.addEventListener('mouseup', handleRelease)
    window.addEventListener('pointercancel', handleCancel)
    window.addEventListener('blur', handleCancel)

    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('pointerup', handleRelease)
      window.removeEventListener('mouseup', handleRelease)
      window.removeEventListener('pointercancel', handleCancel)
      window.removeEventListener('blur', handleCancel)
    }
  }, [isSelecting, onClose, performCapture, resetSelection, showError, updateSelection])

  // Closing the tool discards an in-progress rectangle; otherwise the next
  // activation paints the previous drag for one frame.
  useEffect(() => {
    if (isActive) return
    resetSelection()
  }, [isActive, resetSelection])

  useEffect(() => {
    if (!isActive) return

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    overlayRef.current?.focus({ preventScroll: true })

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        trapTabFocusInContainer(e, overlayRef.current)
        if (!e.defaultPrevented) {
          e.preventDefault()
          overlayRef.current?.focus({ preventScroll: true })
        }
        return
      }
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      resetSelection()
      onClose()
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true })
    }
  }, [isActive, onClose, resetSelection])

  if (!isActive) return null

  const selectionRect = getSelectionRect(startPos, endPos)
  const hasSelection = isSelecting && selectionRect.width > 0 && selectionRect.height > 0
  const isSelectionNearBottom =
    typeof window !== 'undefined' &&
    selectionRect.top + selectionRect.height > window.innerHeight - 48
  const isSelectionNearTop = typeof window !== 'undefined' && selectionRect.top < 48
  const indicatorHorizontalClass =
    typeof window !== 'undefined' && selectionRect.left < 72
      ? 'at-left'
      : typeof window !== 'undefined' &&
          window.innerWidth - (selectionRect.left + selectionRect.width) < 72
        ? 'at-right'
        : undefined

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('screenshot_select_area')}
      tabIndex={-1}
      data-escape-owned=""
      ref={overlayRef}
      className="screenshot-overlay touch-none focus-visible:outline-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
    >
      {hasSelection && (
        <>
          {/* One masked layer instead of four dim rectangles: adjacent boxes
              used to leave 1px seams at fractional device-pixel positions. */}
          <svg
            className="screenshot-dim"
            aria-hidden="true"
            focusable="false"
            width="100%"
            height="100%"
          >
            <defs>
              <mask id={maskId} maskUnits="userSpaceOnUse">
                <rect x="0" y="0" width="100%" height="100%" fill="white" />
                <rect
                  x={selectionRect.left}
                  y={selectionRect.top}
                  width={selectionRect.width}
                  height={selectionRect.height}
                  fill="black"
                />
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill="black"
              fillOpacity={0.6}
              mask={`url(#${maskId})`}
            />
          </svg>

          <div
            className="screenshot-selection"
            style={{
              left: selectionRect.left,
              top: selectionRect.top,
              width: selectionRect.width,
              height: selectionRect.height
            }}
          >
            <div
              dir="ltr"
              className={cn(
                'screenshot-size-indicator tabular-nums',
                isSelectionNearTop && isSelectionNearBottom && 'inside',
                isSelectionNearBottom && !isSelectionNearTop && 'above',
                isSelectionNearTop && !isSelectionNearBottom && 'below',
                indicatorHorizontalClass
              )}
            >
              {Math.round(selectionRect.width)} × {Math.round(selectionRect.height)}
            </div>
          </div>
        </>
      )}

      {!isSelecting && (
        <div className="screenshot-esc-hint" role="status" aria-live="polite">
          {t('cancel_with_esc')}
        </div>
      )}
    </div>
  )
}

export default ScreenshotTool
