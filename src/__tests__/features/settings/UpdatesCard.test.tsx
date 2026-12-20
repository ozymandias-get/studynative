import UpdatesCard from '@features/settings/ui/about/UpdatesCard'

import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'

describe('UpdatesCard', () => {
  const createProps = (overrides: Partial<ComponentProps<typeof UpdatesCard>> = {}) => ({
    updateStatus: 'idle' as const,
    updateInfo: null,
    t: (key: string) => key,
    checkForUpdates: vi.fn(async () => undefined),
    openReleasesPage: vi.fn(async () => undefined),
    ...overrides
  })

  it('does not claim the latest version before a check has finished', () => {
    render(<UpdatesCard {...createProps()} />)

    expect(screen.getByText('update_not_checked')).toBeInTheDocument()
    expect(screen.queryByText('you_have_latest')).not.toBeInTheDocument()
  })

  it('disables the check action while checking and never starts a duplicate request', () => {
    const props = createProps({ updateStatus: 'checking' })
    render(<UpdatesCard {...props} />)

    expect(screen.getByText('checking_updates')).toBeInTheDocument()
    expect(screen.getAllByRole('status')).toHaveLength(1)

    const button = screen.getByRole('button', { name: /check_for_updates/i })
    expect(button).toBeDisabled()
    fireEvent.click(button)

    expect(props.checkForUpdates).not.toHaveBeenCalled()
  })

  it('shows the latest status and keeps the refresh action callable', () => {
    const props = createProps({ updateStatus: 'latest' })
    render(<UpdatesCard {...props} />)

    expect(screen.getByText('you_have_latest')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /check_for_updates/i }))

    expect(props.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('shows the available version and opens the releases page', () => {
    const props = createProps({
      updateStatus: 'available',
      updateInfo: { available: true, version: '2.0.0', releaseName: 'Launch Notes' }
    })

    render(<UpdatesCard {...props} />)

    expect(screen.getByText('2.0.0')).toBeInTheDocument()
    expect(screen.getByText('Launch Notes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /check_for_updates/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /download_from_github/i }))
    expect(props.openReleasesPage).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /check_for_updates/i }))
    expect(props.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('does not show a release notes toggle for notes that fit', () => {
    render(
      <UpdatesCard
        {...createProps({
          updateStatus: 'available',
          updateInfo: {
            available: true,
            version: '2.0.0',
            releaseName: 'Launch Notes',
            releaseNotes: 'Short notes'
          }
        })}
      />
    )

    expect(screen.getByText('Short notes')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /release_notes_show_more/ })
    ).not.toBeInTheDocument()
  })

  it('offers expanding release notes only when the clamped text overflows', () => {
    const originalScrollHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'scrollHeight'
    )
    const originalClientHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'clientHeight'
    )
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.tagName === 'P' ? 96 : 0
      }
    })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.tagName === 'P' ? 32 : 0
      }
    })

    try {
      render(
        <UpdatesCard
          {...createProps({
            updateStatus: 'available',
            updateInfo: {
              available: true,
              version: '2.0.0',
              releaseName: 'Launch Notes',
              releaseNotes: 'Long release notes that overflow three lines'
            }
          })}
        />
      )

      const toggle = screen.getByRole('button', { name: /release_notes_show_more/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')

      fireEvent.click(toggle)
      expect(screen.getByRole('button', { name: /release_notes_show_less/ })).toHaveAttribute(
        'aria-expanded',
        'true'
      )
    } finally {
      if (originalScrollHeight) {
        Object.defineProperty(HTMLElement.prototype, 'scrollHeight', originalScrollHeight)
      } else {
        delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight
      }
      if (originalClientHeight) {
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight)
      } else {
        delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
      }
    }
  })

  it('shows an error status without hiding the retry action', () => {
    const props = createProps({ updateStatus: 'error' })
    render(<UpdatesCard {...props} />)

    expect(screen.getByText('update_error')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /check_for_updates/i }))

    expect(props.checkForUpdates).toHaveBeenCalledTimes(1)
  })
})
