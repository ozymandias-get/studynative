import { Search01Icon } from '@hugeicons/core-free-icons'
import { AppIcon } from '@shared/ui/components/icons/AppIcon'
import { render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'

describe('AppIcon accessibility contract', () => {
  it('hides an icon that has no accessible name', () => {
    render(<AppIcon icon={Search01Icon} data-testid="icon" />)

    const icon = screen.getByTestId('icon')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon).not.toHaveAttribute('role')
  })

  it('keeps an icon with aria-label visible and exposes it as an image', () => {
    render(<AppIcon icon={Search01Icon} aria-label="Search" data-testid="icon" />)

    const icon = screen.getByTestId('icon')
    expect(icon).not.toHaveAttribute('aria-hidden')
    expect(icon).toHaveAttribute('role', 'img')
    expect(icon).toHaveAccessibleName('Search')
  })

  it('keeps an icon labelled by another element visible', () => {
    render(
      <>
        <span id="icon-name">Search documents</span>
        <AppIcon icon={Search01Icon} aria-labelledby="icon-name" data-testid="icon" />
      </>
    )

    const icon = screen.getByTestId('icon')
    expect(icon).not.toHaveAttribute('aria-hidden')
    expect(icon).toHaveAttribute('role', 'img')
    expect(icon).toHaveAccessibleName('Search documents')
  })

  it('honours an explicit aria-hidden value', () => {
    const { rerender } = render(
      <AppIcon icon={Search01Icon} aria-label="Search" aria-hidden data-testid="icon" />
    )
    expect(screen.getByTestId('icon')).toHaveAttribute('aria-hidden', 'true')

    rerender(<AppIcon icon={Search01Icon} aria-hidden={false} data-testid="icon" />)
    expect(screen.getByTestId('icon')).toHaveAttribute('aria-hidden', 'false')
  })

  it('treats an empty aria-label as no name', () => {
    render(<AppIcon icon={Search01Icon} aria-label="   " data-testid="icon" />)

    const icon = screen.getByTestId('icon')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon).not.toHaveAttribute('role')
  })

  it('uses the shared default stroke width and allows an explicit override', () => {
    const { rerender } = render(<AppIcon icon={Search01Icon} data-testid="icon" />)

    expect(screen.getByTestId('icon')).toHaveAttribute('stroke-width', '1.8')

    rerender(<AppIcon icon={Search01Icon} strokeWidth={1.5} data-testid="icon" />)
    expect(screen.getByTestId('icon')).toHaveAttribute('stroke-width', '1.5')
  })

  it('forwards the SVG ref and arbitrary SVG attributes', () => {
    const ref = createRef<SVGSVGElement>()
    render(
      <AppIcon
        ref={ref}
        icon={Search01Icon}
        data-testid="icon"
        className="text-muted"
        style={{ color: 'red' }}
        focusable="false"
      />
    )

    const icon = screen.getByTestId('icon')
    expect(ref.current).toBe(icon)
    expect(icon).toHaveClass('text-muted')
    expect(icon).toHaveStyle({ color: 'rgb(255, 0, 0)' })
    expect(icon).toHaveAttribute('focusable', 'false')
  })
})
