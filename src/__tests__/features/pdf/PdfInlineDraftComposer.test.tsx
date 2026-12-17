import PdfInlineDraftComposer from '@features/pdf/ui/components/PdfInlineDraftComposer'

import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key
  })
}))

function renderComposer(
  overrides: Partial<React.ComponentProps<typeof PdfInlineDraftComposer>> = {}
) {
  const props: React.ComponentProps<typeof PdfInlineDraftComposer> = {
    top: 120,
    left: 160,
    requestId: 1,
    onAddToDraft: vi.fn(),
    onSendToAi: vi.fn(),
    onClose: vi.fn(),
    ...overrides
  }
  const view = render(<PdfInlineDraftComposer {...props} />)
  return { ...view, props }
}

afterEach(() => {
  localStorage.clear()
})

describe('PdfInlineDraftComposer', () => {
  it('adds to draft only when clicking the Add button', () => {
    const { props } = renderComposer()

    fireEvent.click(screen.getByTestId('pdf-selection-draft'))
    expect(props.onAddToDraft).toHaveBeenCalledWith(undefined)
    expect(props.onSendToAi).not.toHaveBeenCalled()
  })

  it('adds to draft with typed instruction and selected quick preset when clicking Add', () => {
    const { props } = renderComposer()

    fireEvent.click(screen.getByTestId('pdf-inline-preset-explain'))
    const input = screen.getByTestId('pdf-inline-draft-input')
    fireEvent.change(input, { target: { value: '  3 maddede anlat  ' } })
    fireEvent.click(screen.getByTestId('pdf-selection-draft'))

    expect(props.onAddToDraft).toHaveBeenCalledWith('ai_preset_explain_value\n\n3 maddede anlat')
    expect(props.onSendToAi).not.toHaveBeenCalled()
  })

  it('sends directly to AI on Enter, Ctrl/Cmd+Enter, or Send button click without adding to draft', () => {
    const { props } = renderComposer()

    const input = screen.getByTestId('pdf-inline-draft-input')
    fireEvent.change(input, { target: { value: 'Kısa özet çıkar' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(props.onSendToAi).toHaveBeenCalledWith('Kısa özet çıkar')
    expect(props.onAddToDraft).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true })
    fireEvent.click(screen.getByTestId('pdf-selection-send'))
    expect(props.onSendToAi).toHaveBeenCalledTimes(3)
    expect(props.onAddToDraft).not.toHaveBeenCalled()
  })

  it('includes the keyboard shortcuts in the send and close accessible names', () => {
    renderComposer()

    expect(screen.getByTestId('pdf-selection-send')).toHaveAccessibleName('send_to_ai (Enter)')
    expect(screen.getByTestId('pdf-inline-composer-close')).toHaveAccessibleName(
      'ai_send_dismiss (Esc)'
    )
  })

  it('allows Shift+Enter for newline and ignores Enter during IME composition', () => {
    const { props } = renderComposer()
    const input = screen.getByTestId('pdf-inline-draft-input')

    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true, keyCode: 229 })

    expect(props.onAddToDraft).not.toHaveBeenCalled()
    expect(props.onSendToAi).not.toHaveBeenCalled()
  })

  it('opens secondary presets overflow menu and closes it on first Escape before closing composer', () => {
    const { props } = renderComposer()

    fireEvent.click(screen.getByTestId('pdf-inline-presets-more'))
    expect(screen.getByTestId('pdf-inline-presets-menu')).toBeInTheDocument()

    // First Escape closes overflow menu only
    fireEvent.keyDown(screen.getByTestId('pdf-inline-draft-composer'), { key: 'Escape' })
    expect(screen.queryByTestId('pdf-inline-presets-menu')).not.toBeInTheDocument()
    expect(props.onClose).not.toHaveBeenCalled()

    // Second Escape closes the composer
    fireEvent.keyDown(screen.getByTestId('pdf-inline-draft-composer'), { key: 'Escape' })
    expect(props.onClose).toHaveBeenCalledTimes(1)
  })

  it('prevents duplicate submissions while working and preserves input on error', () => {
    const onSendToAi = vi.fn()
    const onAddToDraft = vi.fn()
    const { rerender } = renderComposer({ onSendToAi, onAddToDraft, feedback: 'idle' })

    const input = screen.getByTestId('pdf-inline-draft-input')
    fireEvent.change(input, { target: { value: 'Bunu unutma' } })

    rerender(
      <PdfInlineDraftComposer
        top={120}
        left={160}
        requestId={1}
        feedback="working"
        onAddToDraft={onAddToDraft}
        onSendToAi={onSendToAi}
        onClose={vi.fn()}
      />
    )

    fireEvent.click(screen.getByTestId('pdf-selection-send'))
    fireEvent.click(screen.getByTestId('pdf-selection-draft'))
    expect(onSendToAi).not.toHaveBeenCalled()
    expect(onAddToDraft).not.toHaveBeenCalled()

    rerender(
      <PdfInlineDraftComposer
        top={120}
        left={160}
        requestId={1}
        feedback="error"
        onAddToDraft={onAddToDraft}
        onSendToAi={onSendToAi}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByTestId('pdf-selection-menu-feedback')).toBeInTheDocument()
    expect(screen.getByTestId('pdf-inline-draft-input')).toHaveValue('Bunu unutma')
  })

  it('resets transient instruction and preset when a new selection requestId arrives', () => {
    const { rerender } = renderComposer({ requestId: 1 })

    const input = screen.getByTestId('pdf-inline-draft-input')
    fireEvent.change(input, { target: { value: 'Eski talimat' } })
    fireEvent.click(screen.getByTestId('pdf-inline-preset-explain'))
    expect(input).toHaveValue('Eski talimat')

    rerender(
      <PdfInlineDraftComposer
        top={140}
        left={180}
        requestId={2}
        onAddToDraft={vi.fn()}
        onSendToAi={vi.fn()}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByTestId('pdf-inline-draft-input')).toHaveValue('')
    expect(screen.getByTestId('pdf-inline-preset-explain')).toHaveAttribute('aria-pressed', 'false')
  })

  it('stops keyboard event propagation so PDF viewer shortcuts do not trigger while typing', () => {
    const parentKeyDown = vi.fn()
    render(
      <div onKeyDown={parentKeyDown}>
        <PdfInlineDraftComposer
          top={120}
          left={160}
          requestId={1}
          onAddToDraft={vi.fn()}
          onSendToAi={vi.fn()}
          onClose={vi.fn()}
        />
      </div>
    )

    fireEvent.keyDown(screen.getByTestId('pdf-inline-draft-input'), { key: ' ' })
    expect(parentKeyDown).not.toHaveBeenCalled()
  })
})
