import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'

interface TabStripDropTarget {
  tabId: string
  /** True when the pointer is on the right half of the target tab. */
  placeAfter: boolean
}

interface UseTabStripReorderOptions {
  /** Called once on drop with the dragged tab, the tab it landed on and the side. */
  onReorder: (draggedId: string, targetId: string, placeAfter: boolean) => void
}

/** Attribute every draggable pill carries; the row handlers resolve it from the event. */
export const TAB_DRAG_ID_ATTR = 'data-tab-id'

function findTabElement(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null
  return target.closest<HTMLElement>(`[${TAB_DRAG_ID_ATTR}]`)
}

/**
 * Drag-to-reorder for tab strips.
 *
 * The handlers live on the tablist row, not on every pill: drag events bubble,
 * so the row can resolve the pill from `data-tab-id` and the pills stay plain
 * memo-friendly children. HTML5 drag and drop is enough here — the strip only
 * moves an existing pill within its own list, so there is no need for pointer
 * capture, auto-scroll or a custom drag preview.
 *
 * The half of the target pill the pointer is over decides the insertion side,
 * which makes a short drag land exactly where the user let go instead of always
 * pushing the tab forward.
 */
export function useTabStripReorder({ onReorder }: UseTabStripReorderOptions) {
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<TabStripDropTarget | null>(null)
  const draggedIdRef = useRef<string | null>(null)
  const dropTargetRef = useRef<TabStripDropTarget | null>(null)

  const handleDragEnd = useCallback(() => {
    draggedIdRef.current = null
    dropTargetRef.current = null
    setDraggedId(null)
    setDropTarget(null)
  }, [])

  useEffect(() => {
    // A drag can end outside the strip (or its pill can be removed mid-drag)
    // without the row's `dragend` ever firing. Reset both the refs and state.
    window.addEventListener('dragend', handleDragEnd)
    return () => {
      window.removeEventListener('dragend', handleDragEnd)
      draggedIdRef.current = null
      dropTargetRef.current = null
    }
  }, [handleDragEnd])

  const handleDragStart = useCallback((event: DragEvent<HTMLElement>) => {
    const tabId = findTabElement(event.target)?.getAttribute(TAB_DRAG_ID_ATTR)
    if (!tabId) return
    draggedIdRef.current = tabId
    setDraggedId(tabId)
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
      // Some platforms refuse to start a drag without a payload.
      event.dataTransfer.setData('text/plain', tabId)
    }
  }, [])

  const handleDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    const active = draggedIdRef.current
    if (!active) return
    const tabEl = findTabElement(event.target)
    if (!tabEl) {
      if (dropTargetRef.current) {
        dropTargetRef.current = null
        setDropTarget(null)
      }
      return
    }

    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'

    const tabId = tabEl.getAttribute(TAB_DRAG_ID_ATTR) ?? ''
    if (!tabId || tabId === active) {
      // Hovering back over the dragged pill cancels any previous drop target
      // indicator; otherwise a later drop would reorder against the old target.
      if (dropTargetRef.current) {
        dropTargetRef.current = null
        setDropTarget(null)
      }
      return
    }
    const rect = tabEl.getBoundingClientRect()
    const isRtl =
      typeof document !== 'undefined' &&
      (document.documentElement.dir === 'rtl' || window.getComputedStyle(tabEl).direction === 'rtl')
    const middle = rect.left + rect.width / 2
    // In RTL the next tab sits to the left, so the "after" half is the left one.
    const isPlaceAfter = isRtl ? event.clientX < middle : event.clientX > middle
    const current = dropTargetRef.current
    if (current?.tabId === tabId && current.placeAfter === isPlaceAfter) return
    const next = { tabId, placeAfter: isPlaceAfter }
    dropTargetRef.current = next
    setDropTarget(next)
  }, [])

  const handleDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      const active = draggedIdRef.current
      if (!active) return
      event.preventDefault()
      event.stopPropagation()
      const target = dropTargetRef.current
      if (target && active !== target.tabId) {
        onReorder(active, target.tabId, target.placeAfter)
      }
      handleDragEnd()
    },
    [onReorder, handleDragEnd]
  )

  const handleDragLeave = useCallback((event: DragEvent<HTMLElement>) => {
    const related = event.relatedTarget
    if (related instanceof Node && event.currentTarget.contains(related)) return
    if (!dropTargetRef.current) return
    dropTargetRef.current = null
    setDropTarget(null)
  }, [])

  const rowDragHandlers = useMemo(
    () => ({
      onDragStart: handleDragStart,
      onDragOver: handleDragOver,
      onDrop: handleDrop,
      onDragLeave: handleDragLeave,
      onDragEnd: handleDragEnd
    }),
    [handleDragStart, handleDragOver, handleDrop, handleDragLeave, handleDragEnd]
  )

  return { draggedId, dropTarget, rowDragHandlers }
}
