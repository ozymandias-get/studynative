import {
  DEFAULT_MIN_LEFT_PX,
  DEFAULT_MIN_RIGHT_PX,
  DEFAULT_RESIZER_WIDTH
} from '@shared/hooks/usePanelResize'

import {
  forwardRef,
  type KeyboardEvent as ReactKeyboardEvent,
  memo,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

/** Fixed pixel step for keyboard-driven resizing (ArrowLeft/ArrowRight). */
const RESIZE_KEY_STEP_PX = 32
/** Larger step used with Shift+Arrow. */
const RESIZE_KEY_LARGE_STEP_PX = RESIZE_KEY_STEP_PX * 4

interface PanelResizerProps {
  panelWidthPercent: number
  isResizeReversed?: boolean
  minLeftPx?: number
  minRightPx?: number
  resizerWidthPx?: number
  onPointerDown?: (event: ReactPointerEvent) => void
  onPointerMove?: (event: ReactPointerEvent) => void
  onPointerUp?: (event: ReactPointerEvent) => void
  onLostPointerCapture?: (event: ReactPointerEvent) => void
  onDoubleClick?: () => void
  /** Keyboard resize: ArrowLeft/ArrowRight nudge by this pixel delta. */
  onKeyboardResize?: (deltaPx: number) => void
}

/**
 * The single, full-height divider between the PDF and AI panels.
 *
 * It replaces the old floating dock rail: the hit area is the narrow column
 * itself and both the small centred grip and the optional guide are drawn by
 * pseudo-elements, so no extra DOM sits in the middle of the workspace.
 * Pointer capture, keyboard resizing, reset-on-double-click and ARIA separator
 * semantics all live here; the arithmetic stays in `usePanelResize`.
 */
const PanelResizer = memo(
  forwardRef<HTMLDivElement, PanelResizerProps>(function PanelResizer(
    {
      panelWidthPercent,
      isResizeReversed = false,
      minLeftPx = DEFAULT_MIN_LEFT_PX,
      minRightPx = DEFAULT_MIN_RIGHT_PX,
      resizerWidthPx = DEFAULT_RESIZER_WIDTH,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onLostPointerCapture,
      onDoubleClick,
      onKeyboardResize
    },
    forwardedRef
  ) {
    const { t } = useTranslation()
    const nodeRef = useRef<HTMLDivElement | null>(null)
    const [viewportWidth, setViewportWidth] = useState(() =>
      typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1200
    )

    const setNodeRef = useCallback(
      (node: HTMLDivElement | null) => {
        nodeRef.current = node
        if (typeof forwardedRef === 'function') forwardedRef(node)
        else if (forwardedRef) forwardedRef.current = node
      },
      [forwardedRef]
    )

    useEffect(() => {
      if (typeof window === 'undefined') return

      const measureContainerWidth = () => {
        const parent = nodeRef.current?.parentElement
        if (!parent) {
          return window.innerWidth > 0 ? window.innerWidth : 1200
        }
        const rect = parent.getBoundingClientRect()
        const style = window.getComputedStyle(parent)
        const paddingX =
          (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
        const contentWidth = rect.width - paddingX
        if (contentWidth > 0) return contentWidth
        return window.innerWidth > 0 ? window.innerWidth : 1200
      }

      const handleResize = () => {
        const nextWidth = measureContainerWidth()
        if (nextWidth > 0) setViewportWidth(nextWidth)
      }
      handleResize()
      window.addEventListener('resize', handleResize)

      const parent = nodeRef.current?.parentElement
      const observer =
        parent && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null
      if (parent && observer) observer.observe(parent)

      return () => {
        window.removeEventListener('resize', handleResize)
        observer?.disconnect()
      }
    }, [])

    const safeViewportWidth = Math.max(1, viewportWidth)
    const effectiveResizerWidth = Math.max(0, resizerWidthPx)
    const safeMinLeft = Math.min(minLeftPx, Math.max(0, safeViewportWidth - effectiveResizerWidth))
    const safeMaxLeft = Math.max(
      safeMinLeft,
      safeViewportWidth - minRightPx - effectiveResizerWidth
    )
    const minPercent = Math.round((safeMinLeft / safeViewportWidth) * 100)
    const maxPercent = Math.round((safeMaxLeft / safeViewportWidth) * 100)

    const handleKeyDown = useCallback(
      (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (
          event.key !== 'ArrowLeft' &&
          event.key !== 'ArrowRight' &&
          event.key !== 'Home' &&
          event.key !== 'End' &&
          event.key !== 'Enter'
        ) {
          return
        }
        event.preventDefault()
        if (event.key === 'Enter') {
          onDoubleClick?.()
          return
        }
        if (event.key === 'Home' || event.key === 'End') {
          const currentLeftPx = (panelWidthPercent / 100) * safeViewportWidth
          const targetLeftPx = event.key === 'Home' ? safeMinLeft : safeMaxLeft
          onKeyboardResize?.(targetLeftPx - currentLeftPx)
          return
        }
        const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
        const direction = (isResizeReversed ? -1 : 1) * (isRtl ? -1 : 1)
        const step = event.shiftKey ? RESIZE_KEY_LARGE_STEP_PX : RESIZE_KEY_STEP_PX
        onKeyboardResize?.(event.key === 'ArrowLeft' ? -step * direction : step * direction)
      },
      [
        isResizeReversed,
        onDoubleClick,
        onKeyboardResize,
        panelWidthPercent,
        safeMaxLeft,
        safeMinLeft,
        safeViewportWidth
      ]
    )

    return (
      <div
        ref={setNodeRef}
        role="separator"
        aria-label={t('resize')}
        aria-orientation="vertical"
        aria-valuemin={minPercent}
        aria-valuemax={maxPercent}
        aria-valuenow={Math.round(panelWidthPercent)}
        aria-valuetext={`${Math.round(panelWidthPercent)}%`}
        aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Home End Enter"
        tabIndex={0}
        className="panel-resizer focus-visible:outline-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onLostPointerCapture={onLostPointerCapture}
        onDoubleClick={onDoubleClick}
        onKeyDown={handleKeyDown}
      />
    )
  })
)

PanelResizer.displayName = 'PanelResizer'

export default PanelResizer
