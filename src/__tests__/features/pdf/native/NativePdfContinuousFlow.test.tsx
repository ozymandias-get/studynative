import type { NativePdfEngineHandle } from '@features/pdf/native/useNativePdfEngine'
import NativePdfContinuousFlow from '@features/pdf/ui/components/NativePdfContinuousFlow'

import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
})

function createMockEngine(): NativePdfEngineHandle {
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({
      width: 600 * scale,
      height: 800 * scale
    }),
    render: () => ({
      cancel: vi.fn(),
      promise: Promise.resolve()
    }),
    getTextContent: () => Promise.resolve({ items: [], styles: {} })
  }
  return (() => ({
    manager: {
      getPage: vi.fn().mockResolvedValue(page)
    }
  })) as unknown as NativePdfEngineHandle
}

describe('NativePdfContinuousFlow', () => {
  it('stacks all page slots vertically and virtualizes canvases around the active page', () => {
    const engine = createMockEngine()
    const { container } = render(
      <NativePdfContinuousFlow
        engine={engine}
        totalPages={10}
        currentPage={5}
        scale={1}
        pageWidth={600}
        pageHeight={800}
        pageUserUnit={1}
        documentKey="doc::1"
        jumpToPage={vi.fn()}
      />
    )

    const scroll = container.querySelector('[data-native-pdf-scroll]')
    expect(scroll).toHaveAttribute('data-native-pdf-continuous', 'true')

    const pages = container.querySelectorAll('[data-native-pdf-page]')
    expect(pages).toHaveLength(10)

    // Only pages 3..7 (5 ± 2) should mount canvases
    const canvases = container.querySelectorAll('[data-native-pdf-canvas]')
    expect(canvases).toHaveLength(5)
    expect(
      container.querySelector('[data-native-pdf-page="1"] [data-native-pdf-canvas]')
    ).toBeNull()
    expect(
      container.querySelector('[data-native-pdf-page="5"] [data-native-pdf-canvas]')
    ).not.toBeNull()
    expect(
      container.querySelector('[data-native-pdf-page="10"] [data-native-pdf-canvas]')
    ).toBeNull()
  })

  it('preserves active page scroll position across scale changes without jumping pages', () => {
    const engine = createMockEngine()
    const jumpToPage = vi.fn()
    const observerCallbacks: IntersectionObserverCallback[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class IntersectionObserver {
        constructor(callback: IntersectionObserverCallback) {
          observerCallbacks.push(callback)
        }

        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )

    const pageHeight = 800
    const gap = 16
    let layoutScale = 1
    const pageTop = (pageNumber: number) => (pageNumber - 1) * (pageHeight * layoutScale + gap)

    const { container, rerender } = render(
      <NativePdfContinuousFlow
        engine={engine}
        totalPages={6}
        currentPage={3}
        scale={1}
        pageWidth={600}
        pageHeight={pageHeight}
        pageUserUnit={1}
        documentKey="doc::1"
        jumpToPage={jumpToPage}
      />
    )

    const scroll = container.querySelector<HTMLElement>('[data-native-pdf-scroll]')!
    const pageNodes = [...container.querySelectorAll<HTMLElement>('[data-native-pdf-page]')]
    for (const pageNode of pageNodes) {
      const pageNumber = Number(pageNode.getAttribute('data-native-pdf-page'))
      Object.defineProperty(pageNode, 'offsetTop', {
        configurable: true,
        get: () => pageTop(pageNumber)
      })
      Object.defineProperty(pageNode, 'offsetHeight', {
        configurable: true,
        get: () => pageHeight * layoutScale
      })
    }

    let scrollTop = pageTop(3) + 0.25 * pageHeight
    Object.defineProperty(scroll, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value
      }
    })

    fireEvent.scroll(scroll)

    layoutScale = 2
    rerender(
      <NativePdfContinuousFlow
        engine={engine}
        totalPages={6}
        currentPage={3}
        scale={2}
        pageWidth={600}
        pageHeight={pageHeight}
        pageUserUnit={1}
        documentKey="doc::1"
        jumpToPage={jumpToPage}
      />
    )

    // Same page, same proportional offset inside it, at the new page height.
    expect(scrollTop).toBeCloseTo(pageTop(3) + 0.25 * pageHeight * 2, 5)

    // While the programmatic scroll suppression is active, an IO report that
    // prefers another page must not trigger jumpToPage.
    const observer = observerCallbacks.at(-1)!
    const otherPage = container.querySelector<HTMLElement>('[data-native-pdf-page="5"]')!
    act(() => {
      observer(
        [
          {
            target: otherPage,
            isIntersecting: true,
            intersectionRatio: 1
          } as unknown as IntersectionObserverEntry
        ],
        {} as IntersectionObserver
      )
    })

    expect(jumpToPage).not.toHaveBeenCalled()
  })

  it('scrolls the target page into view when currentPage changes externally', () => {
    const engine = createMockEngine()
    const { container, rerender } = render(
      <NativePdfContinuousFlow
        engine={engine}
        totalPages={6}
        currentPage={1}
        scale={1}
        pageWidth={600}
        pageHeight={800}
        pageUserUnit={1}
        documentKey="doc::1"
        jumpToPage={vi.fn()}
      />
    )

    const page4 = container.querySelector('[data-native-pdf-page="4"]') as HTMLElement
    const scrollIntoView = vi.fn()
    page4.scrollIntoView = scrollIntoView

    rerender(
      <NativePdfContinuousFlow
        engine={engine}
        totalPages={6}
        currentPage={4}
        scale={1}
        pageWidth={600}
        pageHeight={800}
        pageUserUnit={1}
        documentKey="doc::1"
        jumpToPage={vi.fn()}
      />
    )

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  })
})
