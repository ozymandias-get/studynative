import { usePdfResizeRefit } from '@features/pdf/viewport/usePdfResizeRefit'

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { stubResizeObserver } from '../../../resizeObserverTestUtils'

describe('usePdfResizeRefit', () => {
  let resizeObserver: ReturnType<typeof stubResizeObserver>

  beforeEach(() => {
    vi.useFakeTimers()
    resizeObserver = stubResizeObserver()
    resizeObserver.install()

    // The production hook wraps the refit in requestAnimationFrame so the
    // browser has time to compute layout after the debounce. In jsdom there
    // is no real layout pipeline, so run the callback synchronously once
    // the debounce timer has fired.
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0)
      return 0
    })
  })

  afterEach(() => {
    resizeObserver.restore()
  })

  // Three triggers, one policy: nothing refits until 150ms have passed with no
  // further trigger, and then it refits exactly once, to scale 1.
  it.each([
    ['repeated ResizeObserver notifications', false, false],
    ['a panel resize that has finished', false, true],
    ['the document becoming ready with no resize at all', true, false]
  ])('debounces %s into a single refit', (_label, startsDisabled, panelIsResizing) => {
    const zoomTo = vi.fn<(scale: unknown) => void>()
    const containerRef = { current: document.createElement('div') }

    const { rerender } = renderHook(
      ({ enabled, isPanelResizing }: { enabled: boolean; isPanelResizing: boolean }) =>
        usePdfResizeRefit(containerRef, zoomTo, enabled, isPanelResizing),
      { initialProps: { enabled: !startsDisabled, isPanelResizing: panelIsResizing } }
    )

    // Whatever the trigger, waiting longer than the debounce on its own must not
    // refit: the hook refits on a *settled* measurement, not on a timer alone.
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(zoomTo).not.toHaveBeenCalled()

    if (startsDisabled) {
      rerender({ enabled: true, isPanelResizing: false })
    } else {
      // A still-active panel resize holds the refit back until the drag ends.
      act(() => {
        resizeObserver.notify()
        resizeObserver.notify()
        resizeObserver.notify()
      })
      rerender({ enabled: true, isPanelResizing: false })
    }

    act(() => {
      vi.advanceTimersByTime(149)
    })
    expect(zoomTo).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(zoomTo).toHaveBeenCalledTimes(1)
    expect(zoomTo).toHaveBeenCalledWith(1)
  })

  it('refits to the caller numeric fallback', () => {
    // The viewer passes its own fallback because its fit scale is a computed
    // number rather than a viewer keyword. Same debounce, same debounced
    // window — only the refit target differs.
    const zoomTo = vi.fn<(scale: unknown) => void>()
    const containerRef = { current: document.createElement('div') }

    renderHook(() => usePdfResizeRefit(containerRef, zoomTo, true, false, null, undefined, 1))

    act(() => {
      resizeObserver.notify()
      vi.advanceTimersByTime(150)
    })

    expect(zoomTo).toHaveBeenCalledTimes(1)
    expect(zoomTo).toHaveBeenCalledWith(1)
  })

  it('prefers the fit scale over the fallback when one is known', () => {
    const zoomTo = vi.fn<(scale: unknown) => void>()
    const containerRef = { current: document.createElement('div') }

    renderHook(() => usePdfResizeRefit(containerRef, zoomTo, true, false, 1.67, undefined, 1))

    act(() => {
      resizeObserver.notify()
      vi.advanceTimersByTime(150)
    })

    expect(zoomTo).toHaveBeenCalledWith(1.67)
  })

  it('ignores resize notifications smaller than 2px on both axes', () => {
    const zoomTo = vi.fn<(scale: unknown) => void>()
    const containerRef = { current: document.createElement('div') }
    const fireResize = (width: number, height: number) => {
      resizeObserver.notify([{ contentRect: { width, height } } as ResizeObserverEntry])
    }

    renderHook(() => usePdfResizeRefit(containerRef, zoomTo, true, false, 1))

    act(() => {
      fireResize(800, 600)
      vi.advanceTimersByTime(150)
    })
    expect(zoomTo).toHaveBeenCalledTimes(1)

    // A sub-2px jitter (DPI rounding / window move noise) must not schedule
    // another refit, even though the observer callback fired.
    act(() => {
      fireResize(801, 600)
      vi.advanceTimersByTime(200)
    })
    expect(zoomTo).toHaveBeenCalledTimes(1)

    // A real change still refits after the debounce.
    act(() => {
      fireResize(820, 600)
      vi.advanceTimersByTime(150)
    })
    expect(zoomTo).toHaveBeenCalledTimes(2)
  })

  it('skips zoomTo when the resolved fit scale already matches current scale', () => {
    const zoomTo = vi.fn<(scale: unknown) => void>()
    const containerRef = { current: document.createElement('div') }

    renderHook(() => usePdfResizeRefit(containerRef, zoomTo, true, false, 1.67, undefined, 1, 1.67))

    act(() => {
      resizeObserver.notify([{ contentRect: { width: 800, height: 600 } } as ResizeObserverEntry])
      vi.advanceTimersByTime(150)
    })

    expect(zoomTo).not.toHaveBeenCalled()
  })
})
