import SettingsNavItem from '@features/settings/ui/shared/SettingsNavItem'

import { Settings02Icon } from '@hugeicons/core-free-icons'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

describe('SettingsNavItem', () => {
  it('shows the label tooltip on hover in the compact rail', async () => {
    const label = 'Extension and site sessions'
    render(
      <SettingsNavItem
        label={label}
        icon={Settings02Icon}
        tabId="site-sessions"
        isActive={false}
        onSelect={vi.fn()}
        compact
      />
    )
    const button = screen.getByRole('button', { name: label })

    fireEvent.pointerDown(document.body)
    fireEvent.pointerEnter(button)

    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent(label))
    expect(screen.getByRole('tooltip')).toHaveAttribute('data-placement', 'right')
  })

  it('does not show a redundant tooltip in the expanded rail when the label fits', () => {
    const label = 'Short label'
    render(
      <SettingsNavItem
        label={label}
        icon={Settings02Icon}
        tabId="prompts"
        isActive={false}
        onSelect={vi.fn()}
      />
    )
    const button = screen.getByRole('button', { name: label })

    fireEvent.pointerDown(document.body)
    fireEvent.pointerEnter(button)

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
