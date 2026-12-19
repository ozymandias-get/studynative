/**
 * ResizeObserver-based refit: debounces container resize events and
 * fits to the fit scale when resize settles. Prevents refit spam during
 * panel resizing and uses a cooldown to avoid flood.
 */
import {
  PDF_NAVIGATION_LOCK_MS,
  PDF_RESIZE_REFIT_DEBOUNCE_MS
} from '@features/pdf/constants/pdfZoom'

import { type RefObject, useCallback, useEffect, useRef } from 'react'

type ZoomTo = (scale: number) => void

const RESIZE_OBSERVER_COOLDOWN_MS = 300

/**
 * Scale to refit to when the container has settled but no fit scale is known.
 *
 * Only reachable if the container resizes before the first page has been measured
 * — behind the loading state in practice. It is a plain number because the scale
 * domain is numeric: there is no `SpecialZoomLevel.PageWidth`-style keyword on this
 * runtime to ask for a fit by name, so a refit either uses the measured fit scale
 * or this one, and the caller passes its own so the value is never a guess.
 */
const DEFAULT_FALLBACK_SCALE = 1

export function usePdfResizeRefit(
  containerRef: RefObject<HTMLElement | null>,
  zoomTo: ZoomTo,
  isEnabled: boolean,
  isPanelResizing: boolean,
  fitScale?: number | null,
  lastNavigationTimeRef?: { readonly current: number },
  fallbackScale: number = DEFAULT_FALLBACK_SCALE,
  currentScale?: number | null
) {
  const zoomToRef = useRef(zoomTo)
  const enabledRef = useRef(isEnabled)
  const isPanelResizingRef = useRef(isPanelResizing)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rafIdRef = useRef<number | null>(null)
  const previousPanelResizingRef = useRef(isPanelResizing)
  const previousEnabledRef = useRef(isEnabled)
  const resizeObserverCooldownRef = useRef(false)
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fitScaleRef = useRef(fitScale ?? null)
  const fallbackScaleRef = useRef(fallbackScale)
  const currentScaleRef = useRef<number | null>(currentScale ?? null)
  const lastObservedSizeRef = useRef<{ width: number; height: number } | null>(null)
  const scheduleRefitRef = useRef<() => void>(() => {})

  zoomToRef.current = zoomTo
  enabledRef.current = isEnabled
  isPanelResizingRef.current = isPanelResizing
  fitScaleRef.current = fitScale ?? null
  fallbackScaleRef.current = fallbackScale
  currentScaleRef.current = currentScale ?? null

  /** The scale a settled refit lands on: the fit scale when known, else the fallback. */
  const resolveRefitScale = useCallback(() => fitScaleRef.current ?? fallbackScaleRef.current, [])

  /**
   * Commit the settled refit target unless it already matches the live scale.
   *
   * Quantization already pins fit scales to 1 % buckets, so landing on the same
   * value would trigger a redundant render and canvas work for no visual change.
   */
  const commitRefit = useCallback(() => {
    const target = resolveRefitScale()
    const current = currentScaleRef.current
    if (
      typeof current === 'number' &&
      Number.isFinite(current) &&
      Math.abs(target - current) < 1e-4
    ) {
      return
    }
    zoomToRef.current(target)
  }, [resolveRefitScale])

  /** Milliseconds left in the page-navigation lock, or `0` when it is not running. */
  const navigationLockRemainingMs = useCallback(() => {
    if (!lastNavigationTimeRef || lastNavigationTimeRef.current <= 0) return 0
    const elapsed = Date.now() - lastNavigationTimeRef.current
    if (elapsed < 0) return 0
    return elapsed < PDF_NAVIGATION_LOCK_MS ? PDF_NAVIGATION_LOCK_MS - elapsed : 0
  }, [lastNavigationTimeRef])

  const clearPendingRefit = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    if (rafIdRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }
    if (cooldownTimerRef.current !== null) {
      clearTimeout(cooldownTimerRef.current)
      cooldownTimerRef.current = null
      // Clearing the timer without the flag would leave the ResizeObserver
      // disabled forever: its callback returns while the flag says "cooldown".
      resizeObserverCooldownRef.current = false
    }
  }, [])

  const scheduleRefit = useCallback(() => {
    clearPendingRefit()

    // A refit requested inside the page-navigation lock window is deferred by
    // the remaining lock time instead of dropped. Dropping it here used to
    // leave the page at the old fit scale when a drag ended within 500 ms of a
    // page turn, because the observer cooldown swallowed the final resize.
    const lockRemainingMs = navigationLockRemainingMs()
    if (lockRemainingMs > 0) {
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null
        scheduleRefitRef.current()
      }, lockRemainingMs)
      return
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null

      if (!enabledRef.current || isPanelResizingRef.current || !containerRef.current) {
        return
      }

      // Wait for the next frame so the browser has computed the final
      // container size. Focus overlays animate in, async layout can
      // settle after the timer fires — zooming to the pre-frame size
      // would lock the PDF at a stale (often smaller) scale.
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        rafIdRef.current = window.requestAnimationFrame(() => {
          rafIdRef.current = null
          if (!enabledRef.current || isPanelResizingRef.current || !containerRef.current) {
            return
          }
          commitRefit()
        })
      } else {
        commitRefit()
      }
    }, PDF_RESIZE_REFIT_DEBOUNCE_MS)
  }, [clearPendingRefit, commitRefit, containerRef, navigationLockRemainingMs])
  scheduleRefitRef.current = scheduleRefit

  useEffect(() => {
    if (!isEnabled) {
      clearPendingRefit()
      previousPanelResizingRef.current = isPanelResizing
      previousEnabledRef.current = false
      return
    }

    const hasBeenPanelResizing = previousPanelResizingRef.current
    const hasBeenEnabled = previousEnabledRef.current
    previousPanelResizingRef.current = isPanelResizing
    previousEnabledRef.current = true

    if (isPanelResizing) {
      clearPendingRefit()
      resizeObserverCooldownRef.current = false
      return
    }

    // Schedule a refit whenever we transition from "no document" to
    // "document ready". The ResizeObserver below will also fire with the
    // initial size, but on the first paint the container is often still
    // settling (focus overlays animate in, async layout, etc.) so the
    // observer's first reading can be stale or zero. Forcing a refit
    // here guarantees the fit scale kicks in even if the observer's initial
    // callback never lands.
    if (!hasBeenEnabled) {
      scheduleRefit()
      return
    }

    if (hasBeenPanelResizing) {
      resizeObserverCooldownRef.current = true
      scheduleRefit()

      cooldownTimerRef.current = setTimeout(() => {
        cooldownTimerRef.current = null
        resizeObserverCooldownRef.current = false
      }, RESIZE_OBSERVER_COOLDOWN_MS)
    }
  }, [clearPendingRefit, isEnabled, isPanelResizing, scheduleRefit])

  useEffect(() => {
    if (!isEnabled) {
      return
    }

    const element = containerRef.current
    if (!element || typeof ResizeObserver === 'undefined') {
      return
    }

    const resizeObserver = new ResizeObserver((entries) => {
      // Fully passive during drag — no timer setup, no refit scheduling.
      // Drag-end refit is handled by the isPanelResizing transition effect.
      if (isPanelResizingRef.current) return
      if (resizeObserverCooldownRef.current) return

      // Skip during page navigation — layout is in flux from pages being
      // mounted/unmounted. The container size hasn't actually changed.
      if (navigationLockRemainingMs() > 0) return

      // A resize smaller than 2 CSS px on both axes is DPI rounding or window
      // move noise, not a real layout change. Keeping a previous measurement
      // here stops the observer from scheduling a refit (and a render) for it.
      const rect = entries?.[0]?.contentRect
      if (rect && Number.isFinite(rect.width) && Number.isFinite(rect.height)) {
        const previous = lastObservedSizeRef.current
        lastObservedSizeRef.current = { width: rect.width, height: rect.height }
        if (
          previous &&
          Math.abs(rect.width - previous.width) < 2 &&
          Math.abs(rect.height - previous.height) < 2
        ) {
          return
        }
      }

      scheduleRefit()
    })

    resizeObserver.observe(element)

    return () => {
      resizeObserver.disconnect()
      clearPendingRefit()
    }
  }, [clearPendingRefit, containerRef, isEnabled, scheduleRefit, navigationLockRemainingMs])
}
