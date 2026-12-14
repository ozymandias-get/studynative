import type { NativePdfEngineHandle } from '@features/pdf/native/useNativePdfEngine'
import NativePdfContinuousFlow from '@features/pdf/ui/components/NativePdfContinuousFlow'

import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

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
