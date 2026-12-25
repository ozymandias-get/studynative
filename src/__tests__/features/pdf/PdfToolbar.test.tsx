import { reactI18nextMockFactory } from '../../reactI18nextMock'

import PdfToolbar from '@features/pdf/ui/components/PdfToolbar'
import { usePdfSearchStore } from '@features/pdf/ui/hooks/usePdfSearchStore'

import { TooltipProvider } from '@shared/ui/components/primitives'

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { stubResizeObserver } from '../../resizeObserverTestUtils'

beforeEach(() => {
  usePdfSearchStore.setState(usePdfSearchStore.getInitialState(), true)
  usePdfSearchStore.setState({ isOpen: true })
})

vi.mock('react-i18next', () => reactI18nextMockFactory())

const ZoomIn = ({ children }: any) => children({ onClick: vi.fn() })
const ZoomOut = ({ children }: any) => children({ onClick: vi.fn() })
const CurrentScale = ({ children }: any) => children({ scale: 1.25 })

interface PdfFileLike {
  path: string
  name: string
  streamUrl?: string
  size?: number
}

interface Overrides {
  pdfFile?: PdfFileLike | null
  panMode?: boolean
  onTogglePanMode?: () => void
  onReload?: () => void
  highlight?: Mock<(keyword: string) => void>
  clearHighlights?: Mock<() => void>
  autoSend?: boolean
  onToggleAutoSend?: () => void
}

/**
 * Every toolbar test renders the same 14-prop component, so the defaults live
 * here once. The previous version copy-pasted the whole block five times, which
 * is how `pdf-toolbar-reload` and the search wiring drifted apart unnoticed.
 */
function renderToolbar(overrides: Overrides = {}) {
  const props = {
    pdfFile: overrides.pdfFile ?? null,
    panMode: overrides.panMode ?? false,
    onTogglePanMode: overrides.onTogglePanMode ?? vi.fn(),
    currentPage: 2,
    totalPages: 61,
    onPreviousPage: vi.fn(),
    onNextPage: vi.fn(),
    highlight: overrides.highlight ?? vi.fn<(keyword: string) => void>(),
    clearHighlights: overrides.clearHighlights ?? vi.fn<() => void>(),
    ZoomIn,
    ZoomOut,
    CurrentScale,
    onJumpToPage: vi.fn(),
    onReload: overrides.onReload ?? vi.fn(),
    autoSend: overrides.autoSend ?? false,
    onToggleAutoSend: overrides.onToggleAutoSend ?? vi.fn()
  }

  const draw = () => (
    <TooltipProvider>
      <PdfToolbar {...(props as React.ComponentProps<typeof PdfToolbar>)} />
    </TooltipProvider>
  )

  const view = render(draw())

  return {
    ...view,
    props,
    /** Apply new overrides to an already-mounted toolbar. */
    update(next: Overrides) {
      Object.assign(props, next)
      view.rerender(draw())
    },
    /** Swap the open document, the way a tab switch does. */
    setPdfFile(next: PdfFileLike | null) {
      props.pdfFile = next
      view.rerender(draw())
    }
  }
}

/*
 * Not tested on purpose: the AI quick-bar (text / image / area send buttons and
 * the mode toggle). Those controls moved to the selection menu, and their
 * `data-testid`s no longer exist anywhere under `src/`. A test that asserts a
 * removed feature is still absent only fails if someone re-adds the exact same
 * identifiers, so it guarded nothing.
 */

describe('PdfToolbar', () => {
  it('renders the pan-mode toggle, reports clicks and mirrors the pressed state', () => {
    const onTogglePanMode = vi.fn()
    const { getByTestId, queryByLabelText, update } = renderToolbar({ onTogglePanMode })

    // The tool palette only appears when the reader asks for it.
    expect(queryByLabelText('pdf_tools')).not.toBeInTheDocument()

    const panButton = getByTestId('pan-mode-button')
    expect(panButton).toBeInTheDocument()
    expect(panButton).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(panButton)
    expect(onTogglePanMode).toHaveBeenCalledTimes(1)

    // Pressed state follows the prop, not the click: the toolbar mirrors what
    // the viewer decided, it does not own it.
    update({ panMode: true })
    expect(getByTestId('pan-mode-button')).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders the auto-send toggle and reports changes', () => {
    const onToggleAutoSend = vi.fn()
    const { getByTestId, update } = renderToolbar({ autoSend: false, onToggleAutoSend })

    expect(getByTestId('ai-auto-send-pill')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'auto_send_off' }))
    expect(onToggleAutoSend).toHaveBeenCalledTimes(1)

    update({ autoSend: true })
    expect(screen.getByRole('switch', { name: 'auto_send_on' })).toBeInTheDocument()
  })

  it('keeps reload as an independent viewer control', () => {
    const onReload = vi.fn()
    const { getByTestId } = renderToolbar({ onReload })

    fireEvent.click(getByTestId('pdf-toolbar-reload'))

    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('keeps the secondary tools reachable from the compact menu', () => {
    const onReload = vi.fn()
    const onTogglePanMode = vi.fn()
    const { getByTestId } = renderToolbar({ onReload, onTogglePanMode })

    fireEvent.click(getByTestId('pdf-toolbar-more'))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    const panItem = screen.getByRole('menuitemcheckbox', { name: 'pdf_pan_mode' })
    expect(panItem).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(panItem)
    expect(onTogglePanMode).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(getByTestId('pdf-toolbar-more'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'ctx_reload' }))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('moves focus into the compact menu and cycles it with the keyboard', () => {
    const { getByTestId } = renderToolbar()

    const trigger = getByTestId('pdf-toolbar-more')
    fireEvent.click(trigger)

    const items = [
      ...screen
        .getByRole('menu')
        .querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]')
    ]
    expect(items[0]).toHaveFocus()

    fireEvent.keyDown(items[0], { key: 'ArrowDown' })
    expect(items[1]).toHaveFocus()

    fireEvent.keyDown(items[1], { key: 'ArrowDown' })
    expect(items[0]).toHaveFocus()

    fireEvent.keyDown(items[0], { key: 'End' })
    expect(items[items.length - 1]).toHaveFocus()

    fireEvent.keyDown(items[items.length - 1], { key: 'Home' })
    expect(items[0]).toHaveFocus()
  })

  it('returns focus to the trigger when Escape closes the compact menu', () => {
    const { getByTestId } = renderToolbar()

    const trigger = getByTestId('pdf-toolbar-more')
    fireEvent.click(trigger)
    expect(screen.getByRole('menu')).toBeInTheDocument()

    const firstItem = screen
      .getByRole('menu')
      .querySelector<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]')!
    fireEvent.keyDown(firstItem, { key: 'Escape' })

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('handles Escape in one layer and does not leak it to outer listeners', () => {
    const { getByTestId } = renderToolbar()
    const documentKeyDown = vi.fn()
    document.addEventListener('keydown', documentKeyDown)

    fireEvent.click(getByTestId('pdf-toolbar-more'))
    const firstItem = screen
      .getByRole('menu')
      .querySelector<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]')!
    fireEvent.keyDown(firstItem, { key: 'Escape' })

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(documentKeyDown).not.toHaveBeenCalled()

    document.removeEventListener('keydown', documentKeyDown)
  })

  it('opens the compact menu below the trigger when there is no room above', () => {
    const rectSpy = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        if (this.getAttribute('data-testid') === 'pdf-toolbar-more') {
          return { top: 4, bottom: 24, left: 2, right: 22, width: 20, height: 20 } as DOMRect
        }
        if (this.getAttribute('data-slot') === 'menu-surface') {
          return { top: 0, bottom: 0, left: 0, right: 0, width: 192, height: 100 } as DOMRect
        }
        return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 } as DOMRect
      })

    try {
      const { getByTestId } = renderToolbar()
      fireEvent.click(getByTestId('pdf-toolbar-more'))

      const menu = screen.getByRole('menu')
      expect(menu.parentElement).toBe(document.body)
      expect(menu).toHaveClass('fixed')
      expect(Number.parseFloat(menu.style.top)).toBeGreaterThan(24)
      // The trigger sits near the left edge, so a left-aligned menu is fully
      // on screen; right-aligning it to the trigger would hang it off-window.
      expect(Number.parseFloat(menu.style.left)).toBe(8)
    } finally {
      rectSpy.mockRestore()
    }
  })

  it('flips the compact menu to its right edge only when it would overflow the window', () => {
    const rectSpy = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        if (this.getAttribute('data-testid') === 'pdf-toolbar-more') {
          return { top: 100, bottom: 120, left: 900, right: 920, width: 20, height: 20 } as DOMRect
        }
        if (this.getAttribute('data-slot') === 'menu-surface') {
          return { top: 0, bottom: 0, left: 0, right: 0, width: 192, height: 100 } as DOMRect
        }
        return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 } as DOMRect
      })

    try {
      const { getByTestId } = renderToolbar()
      fireEvent.click(getByTestId('pdf-toolbar-more'))

      const menu = screen.getByRole('menu')
      expect(Number.parseFloat(menu.style.left)).toBe(728)
    } finally {
      rectSpy.mockRestore()
    }
  })

  describe('narrow toolbar zoom hand-off', () => {
    let resizeObserver: ReturnType<typeof stubResizeObserver> | undefined

    afterEach(() => {
      resizeObserver?.restore()
      resizeObserver = undefined
    })

    function emitWidth(width: number) {
      act(() => {
        resizeObserver?.notify([{ contentRect: { width } } as ResizeObserverEntry])
      })
    }

    function installResizeObserver() {
      resizeObserver = stubResizeObserver()
      resizeObserver.install()
    }

    it('closes the portalled menu when the pane expands and hides its trigger', () => {
      installResizeObserver()
      usePdfSearchStore.setState({ isOpen: false })
      renderToolbar()
      emitWidth(584)
      const trigger = screen.getByTestId('pdf-toolbar-more')
      fireEvent.click(trigger)
      expect(screen.getByRole('menu')).toBeInTheDocument()
      emitWidth(800)
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })

    it('keeps search accessible in a split pane without losing the query on expansion', () => {
      installResizeObserver()
      usePdfSearchStore.setState({ isOpen: false })
      renderToolbar()
      emitWidth(584)
      fireEvent.click(screen.getByTestId('pdf-toolbar-search-open'))
      const input = screen.getByPlaceholderText('search_placeholder')
      expect(input).toHaveFocus()
      fireEvent.change(input, { target: { value: 'chapter' } })
      emitWidth(1000)
      expect(screen.getByPlaceholderText('search_placeholder')).toHaveValue('chapter')
      expect(screen.getByPlaceholderText('search_placeholder')).toHaveFocus()
    })

    it('skips covered controls during compact search and returns focus on Escape', async () => {
      installResizeObserver()
      usePdfSearchStore.setState({ isOpen: false })
      renderToolbar()
      emitWidth(584)
      fireEvent.click(screen.getByTestId('pdf-toolbar-search-open'))
      const input = screen.getByPlaceholderText('search_placeholder')
      expect(input.closest('[inert]')).toBeNull()
      expect(screen.getByTestId('pdf-toolbar-more').closest('[inert]')).not.toBeNull()
      expect(screen.getByLabelText('prev_page').closest('[inert]')).not.toBeNull()
      fireEvent.keyDown(input, { key: 'Escape' })
      await waitFor(() => expect(screen.getByTestId('pdf-toolbar-search-open')).toHaveFocus())
      expect(screen.getByLabelText('prev_page').closest('[inert]')).toBeNull()
    })

    it.each([
      [419, true],
      [420, false],
      [421, false]
    ])('at %ipx moves zoom into the compact menu: %s', (width, isNarrow) => {
      installResizeObserver()
      const { getByTestId } = renderToolbar()
      emitWidth(width)

      fireEvent.click(getByTestId('pdf-toolbar-more'))

      // The scale stays visible in both layouts as a clickable preset trigger.
      expect(screen.getAllByText('125%').length).toBeGreaterThan(0)
      expect(screen.getByRole('button', { name: 'zoom_level' })).toBeInTheDocument()

      if (isNarrow) {
        expect(screen.getByRole('menuitem', { name: 'zoom_out' })).toBeInTheDocument()
        expect(screen.getByRole('menuitem', { name: 'zoom_in' })).toBeInTheDocument()
        expect(screen.queryByLabelText('zoom_out')).not.toBeInTheDocument()
        // The compact menu, auto-send pill and page navigation stay reachable
        // while the narrow search field is open.
        expect(screen.getByLabelText('prev_page')).toBeInTheDocument()
        expect(screen.getByTestId('ai-auto-send-pill')).toBeInTheDocument()
      } else {
        expect(screen.queryByRole('menuitem', { name: 'zoom_out' })).not.toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'zoom_in' })).not.toBeInTheDocument()
        expect(screen.getByLabelText('zoom_out')).toBeInTheDocument()
        expect(screen.getByLabelText('zoom_in')).toBeInTheDocument()
        expect(screen.getByLabelText('prev_page')).toBeInTheDocument()
      }
    })
  })

  describe('viewer with no legacy renderer branch', () => {
    it('focuses the inline search box when the shared store opens it', async () => {
      renderToolbar()

      act(() => usePdfSearchStore.setState({ isOpen: false }))
      const input = screen.getByPlaceholderText('search_placeholder')
      input.blur()
      expect(input).not.toHaveFocus()

      act(() => usePdfSearchStore.getState().open())

      await waitFor(() => expect(input).toHaveFocus())
    })

    it('clears the highlights when the search input is emptied', async () => {
      const highlight = vi.fn<(keyword: string) => void>()
      const clearHighlights = vi.fn<() => void>()
      renderToolbar({ highlight, clearHighlights })

      const input = screen.getByPlaceholderText('search_placeholder')
      fireEvent.change(input, { target: { value: 'thermodynamics' } })
      await waitFor(() =>
        expect(highlight).toHaveBeenCalledWith('thermodynamics', {
          caseSensitive: false,
          wholeWord: false
        })
      )
      expect(clearHighlights).not.toHaveBeenCalled()

      fireEvent.click(screen.getByLabelText('clear'))

      // Emptying the field is an explicit clear: no 300 ms debounce window in
      // which the old highlights remain visible.
      expect(clearHighlights).toHaveBeenCalledTimes(1)
      expect(highlight).toHaveBeenCalledTimes(1)
      expect(screen.getByPlaceholderText('search_placeholder')).toHaveValue('')
    })

    it('keeps the query in the shared store so overlapping toolbars agree', () => {
      renderToolbar()

      fireEvent.change(screen.getByPlaceholderText('search_placeholder'), {
        target: { value: 'entropy' }
      })

      expect(usePdfSearchStore.getState().keyword).toBe('entropy')
    })

    it('does not carry a pending search into the next document', async () => {
      const highlight = vi.fn<(keyword: string) => void>()
      const clearHighlights = vi.fn<() => void>()
      const { setPdfFile } = renderToolbar({
        highlight,
        clearHighlights,
        pdfFile: { path: '/docs/first.pdf', name: 'first.pdf' }
      })

      fireEvent.change(screen.getByPlaceholderText('search_placeholder'), {
        target: { value: 'thermodynamics' }
      })
      expect(highlight).not.toHaveBeenCalled()

      setPdfFile({ path: '/docs/second.pdf', name: 'second.pdf' })
      await waitFor(() => expect(clearHighlights).toHaveBeenCalled())

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 400))
      })
      expect(highlight).not.toHaveBeenCalled()
    })

    it('resets the search when the same path opens different content', async () => {
      const clearHighlights = vi.fn<() => void>()
      const { setPdfFile } = renderToolbar({
        clearHighlights,
        pdfFile: { path: '/docs/same.pdf', name: 'same.pdf', streamUrl: 'blob:one' }
      })

      fireEvent.change(screen.getByPlaceholderText('search_placeholder'), {
        target: { value: 'thermodynamics' }
      })
      expect(usePdfSearchStore.getState().keyword).toBe('thermodynamics')

      // Same path, new stream (the file was regenerated or re-opened).
      setPdfFile({ path: '/docs/same.pdf', name: 'same.pdf', streamUrl: 'blob:two' })

      await waitFor(() => expect(clearHighlights).toHaveBeenCalled())
      expect(usePdfSearchStore.getState().keyword).toBe('')
    })

    it('keeps two viewers with different documents from sharing one query', async () => {
      const propsFor = (path: string, streamUrl: string) =>
        ({
          pdfFile: { path, name: path, streamUrl },
          panMode: false,
          onTogglePanMode: vi.fn(),
          currentPage: 1,
          totalPages: 5,
          onPreviousPage: vi.fn(),
          onNextPage: vi.fn(),
          onJumpToPage: vi.fn(),
          highlight: vi.fn(),
          clearHighlights: vi.fn(),
          ZoomIn,
          ZoomOut,
          CurrentScale,
          autoSend: false,
          onToggleAutoSend: vi.fn()
        }) as React.ComponentProps<typeof PdfToolbar>
      const drawTwo = (first: string, second: string) => (
        <TooltipProvider>
          <PdfToolbar {...propsFor(first, 'blob:a')} />
          <PdfToolbar {...propsFor(second, 'blob:b')} />
        </TooltipProvider>
      )

      const { rerender } = render(drawTwo('/docs/a.pdf', '/docs/b.pdf'))

      const inputs = screen.getAllByPlaceholderText('search_placeholder')
      expect(inputs).toHaveLength(2)

      fireEvent.change(inputs[0], { target: { value: 'lupus' } })

      // Document B no longer mirrors document A's query.
      expect(usePdfSearchStore.getState().ownerId).toContain('/docs/a.pdf')
      await waitFor(() => {
        expect(inputs[0]).toHaveValue('lupus')
        expect(inputs[1]).toHaveValue('')
      })

      rerender(drawTwo('/docs/a.pdf', '/docs/b.pdf'))
    })
  })
})
