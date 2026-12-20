import { reactI18nextMockFactory } from '../../reactI18nextMock'

import PdfZoomControls from '@features/pdf/ui/components/PdfZoomControls'

import { TooltipProvider } from '@shared/ui/components/primitives'

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => reactI18nextMockFactory())

const makeZoomButton = (scale?: number) =>
  function ZoomButton({
    children
  }: {
    children: (props: { onClick: () => void; scale?: number }) => React.ReactNode
  }) {
    return children({ onClick: vi.fn(), scale })
  }

const ZoomButton = makeZoomButton()

const CurrentScale = ({ children }: { children: (props: { scale: number }) => React.ReactNode }) =>
  children({ scale: 1.25 })

describe('PdfZoomControls', () => {
  it('opens the zoom preset popover from the percentage badge', () => {
    render(
      <TooltipProvider>
        <PdfZoomControls ZoomIn={ZoomButton} ZoomOut={ZoomButton} CurrentScale={CurrentScale} />
      </TooltipProvider>
    )

    const percentage = screen.getByRole('button', { name: 'zoom_level' })
    expect(percentage).toHaveTextContent('125%')

    fireEvent.click(percentage)
    expect(screen.getByRole('menuitemcheckbox', { name: 'fit_page' })).toBeInTheDocument()
    expect(screen.getByRole('menuitemcheckbox', { name: 'fit_width' })).toBeInTheDocument()
  })

  it('shows the limit tooltip on a disabled zoom button', async () => {
    const ZoomOutAtMin = makeZoomButton(0.1)
    render(
      <TooltipProvider delayDuration={0}>
        <PdfZoomControls ZoomIn={ZoomButton} ZoomOut={ZoomOutAtMin} CurrentScale={CurrentScale} />
      </TooltipProvider>
    )

    const button = screen.getByRole('button', { name: 'zoom_min_reached' })
    const wrapper = button.closest('[data-app-tooltip-trigger]') as HTMLElement
    fireEvent.pointerDown(document.body)
    fireEvent.pointerEnter(wrapper)

    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('zoom_min_reached'))
  })
})
