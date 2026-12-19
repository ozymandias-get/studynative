/**
 * Native scale state: one numeric `scale`, clamped, with an explicit fit.
 *
 * ## Why the native path owns its own scale
 *
 * The scale domain is numeric: `zoomTo` is `NumericZoomTo`, `(scale: number) =>
 * void`, and "fit the page" is the number `useFitScale` computed rather than a
 * keyword. The hook therefore holds the number itself rather than asking a
 * viewer package for it.
 *
 * ## Fit is a computation, not a keyword
 *
 * There is no such thing as a numeric scale that means "fit the page" to PDF.js —
 * fit is derived from the page size and the container size. So this hook computes
 * that number (`fitScale`, from the shared `useFitScale`) and applies it as an
 * ordinary scale. No scale keyword crosses into the native engine or its hooks.
 *
 * ## The initial fit runs once per document identity
 *
 * Fit is keyed on `(pdfUrl, reloadKey)` in a ref rather than being a plain effect
 * dependency. That is what prevents the loop
 * `fit → render → resize → new fitScale → fit → …`: the container size is an input
 * to `fitScale`, and applying fit changes the canvas size, which the container
 * observer reports. Re-applying on every `fitScale` value would make the viewer
 * chase its own tail; a completed fit is therefore never re-applied for the same
 * document. Container resizes are a separate lifecycle
 * (`usePdfResizeRefit`), which is the path that is *meant* to refit.
 *
 * Every zoom source goes through the rAF-coalesced channel, so a burst of zoom
 * requests commits at most one effective change per frame.
 */
import { PDF_ZOOM_STEP } from '@features/pdf/constants/pdfZoom'
import { clampPdfScale } from '@features/pdf/native/nativePdfBounds'
import {
  type NumericZoomTo,
  useNativeCoalescedScale
} from '@features/pdf/native/useNativeCoalescedScale'

import { useCallback, useEffect, useRef, useState } from 'react'

interface UseNativePdfScaleStateOptions {
  enabled: boolean
  pdfUrl: string
  reloadKey: number
  /** Shared `useFitScale` output, or `null` while the page size is unknown. */
  fitScale: number | null
}

interface NativePdfScaleHandle {
  /** Effective numeric scale, always within the product's zoom range. */
  scale: number
  /**
   * True while the viewer follows the computed fit-page scale.
   *
   * Manual zoom sources (`zoomIn`, `zoomOut`, `zoomTo`, presets) clear it; `fit()`
   * and the initial document fit set it. The viewer uses it to keep the page box
   * fitted to the container immediately while the debounced render catches up.
   */
  isFitMode: boolean
  /** rAF-coalesced numeric zoom channel — every manual zoom source goes through it. */
  zoomTo: NumericZoomTo
  /**
   * rAF-coalesced zoom to a fit-derived target without leaving fit mode.
   *
   * Used by the resize refit: a settled resize lands on the fit scale, so fit mode
   * must stay true for the next resize to keep scaling instantly.
   */
  zoomToFit: NumericZoomTo
  zoomIn: () => void
  zoomOut: () => void
  /** Return to the current fit scale. No-op while the fit scale is unknown. */
  fit: () => void
}

export function useNativePdfScaleState({
  enabled: isEnabled,
  pdfUrl,
  reloadKey,
  fitScale
}: UseNativePdfScaleStateOptions): NativePdfScaleHandle {
  // `1` is only ever visible before the first fit lands, which is behind the
  // loading state, so it is a placeholder rather than a user-visible default.
  const [scale, setScale] = useState(1)
  const [isFitMode, setIsFitMode] = useState(true)

  const scaleRef = useRef(scale)
  scaleRef.current = scale

  const fitScaleRef = useRef(fitScale)
  fitScaleRef.current = fitScale
  // Latest target queued in the coalesced channel. Two zoomIn/zoomOut calls in
  // the same animation frame must stack on this target, not on the last
  // committed state value (which is still the old scale until the frame flush).
  const pendingScaleRef = useRef<number | null>(null)

  const applyScale = useCallback((next: number) => {
    pendingScaleRef.current = null
    setScale(clampPdfScale(next))
  }, [])

  const coalescedZoomTo = useNativeCoalescedScale(applyScale)
  const queueZoom = useCallback(
    (next: number) => {
      const clamped = clampPdfScale(next)
      pendingScaleRef.current = clamped
      coalescedZoomTo(clamped)
    },
    [coalescedZoomTo]
  )
  const zoomTo = useCallback(
    (next: number) => {
      setIsFitMode(false)
      queueZoom(next)
    },
    [queueZoom]
  )
  const zoomToFit = useCallback(
    (next: number) => {
      setIsFitMode(true)
      queueZoom(next)
    },
    [queueZoom]
  )

  const identity = `${pdfUrl}:${reloadKey}`
  const appliedFitIdentityRef = useRef<string | null>(null)

  useEffect(() => {
    if (!isEnabled) return
    if (fitScale === null) return
    if (appliedFitIdentityRef.current === identity) return
    appliedFitIdentityRef.current = identity
    zoomToFit(fitScale)
  }, [isEnabled, identity, fitScale, zoomToFit])

  const zoomIn = useCallback(() => {
    const baseScale = pendingScaleRef.current ?? scaleRef.current
    zoomTo(clampPdfScale(baseScale + PDF_ZOOM_STEP))
  }, [zoomTo])

  const zoomOut = useCallback(() => {
    const baseScale = pendingScaleRef.current ?? scaleRef.current
    zoomTo(clampPdfScale(baseScale - PDF_ZOOM_STEP))
  }, [zoomTo])

  const fit = useCallback(() => {
    if (fitScaleRef.current === null) return
    zoomToFit(fitScaleRef.current)
  }, [zoomToFit])

  return { scale, isFitMode, zoomTo, zoomToFit, zoomIn, zoomOut, fit }
}
