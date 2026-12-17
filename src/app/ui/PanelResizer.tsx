import {
  forwardRef,
  type KeyboardEvent as ReactKeyboardEvent,
  memo,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

/** Fixed pixel step for keyboard-driven resizing (ArrowLeft/ArrowRight). */
const RESIZE_KEY_STEP_PX = 32
/** Mirrors `usePanelResize` defaults so the separator advertises real bounds. */
const DEFAULT_MIN_LEFT_PX = 300
const DEFAULT_MIN_RIGHT_PX = 400
const DEFAULT_RESIZER_WIDTH_PX = 10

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
      resizerWidthPx = DEFAULT_RESIZER_WIDTH_PX,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onLostPointerCapture,
      onDoubleClick,
      onKeyboardResize
    },
    ref
  ) {
    const { t } = useTranslation()
    const [viewportWidth, setViewportWidth] = useState(() =>
      typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1200
    )

    useEffect(() => {
      if (typeof window === 'undefined') return
      const handleResize = () => {
        if (window.innerWidth > 0) setViewportWidth(window.innerWidth)
      }
      handleResize()
      window.addEventListener('resize', handleResize)
      return () => window.removeEventListener('resize', handleResize)
    }, [])

    const effectiveResizerWidth = Math.max(0, resizerWidthPx)
    const safeMinLeft = Math.min(minLeftPx, Math.max(0, viewportWidth - effectiveResizerWidth))
    const safeMaxLeft = Math.max(safeMinLeft, viewportWidth - minRightPx - effectiveResizerWidth)
    const minPercent = Math.round((safeMinLeft / viewportWidth) * 100)
    const maxPercent = Math.round((safeMaxLeft / viewportWidth) * 100)

    const handleKeyDown = useCallback(
      (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home') return
        event.preventDefault()
        if (event.key === 'Home') {
          onDoubleClick?.()
          return
        }
        const direction = isResizeReversed ? -1 : 1
        onKeyboardResize?.(
          event.key === 'ArrowLeft'
            ? -RESIZE_KEY_STEP_PX * direction
            : RESIZE_KEY_STEP_PX * direction
        )
      },
      [isResizeReversed, onDoubleClick, onKeyboardResize]
    )

    return (
      <div
        ref={ref}
        role="separator"
        aria-label={t('resize')}
        aria-orientation="vertical"
        aria-valuemin={minPercent}
        aria-valuemax={maxPercent}
        aria-valuenow={Math.round(panelWidthPercent)}
        aria-keyshortcuts="ArrowLeft ArrowRight Home"
        tabIndex={0}
        className="panel-resizer"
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
