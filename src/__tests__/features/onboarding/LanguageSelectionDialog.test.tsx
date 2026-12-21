import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockSetLanguage = vi.fn().mockResolvedValue(undefined)
const mockCompleteOnboarding = vi.fn()
const languageState = {
  language: 'en',
  isOnboardingDone: false,
  languages: {
    en: {
      code: 'en',
      name: 'English',
      nativeName: 'English',
      flag: '🇬🇧',
      dir: 'ltr' as const
    },
    tr: { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', flag: '🇹🇷', dir: 'ltr' as const }
  },
  setLanguage: mockSetLanguage,
  completeOnboarding: mockCompleteOnboarding
}

vi.mock('@shared/stores/languageStore', () => ({
  LANGUAGES: {
    en: { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr' },
    tr: { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', dir: 'ltr' }
  },
  useLanguage: Object.assign(
    (selector?: (state: typeof languageState) => unknown) =>
      selector ? selector(languageState) : languageState,
    {
      getState: () => ({ completeOnboarding: mockCompleteOnboarding, setLanguage: mockSetLanguage })
    }
  )
}))

import { LanguageSelectionDialog } from '@features/onboarding/ui/LanguageSelectionDialog'

describe('LanguageSelectionDialog', () => {
  beforeEach(() => {
    languageState.isOnboardingDone = false
    mockSetLanguage.mockReset().mockResolvedValue(undefined)
    mockCompleteOnboarding.mockClear()
  })

  it('renders two language options and gates continue on a selection', async () => {
    render(<LanguageSelectionDialog />)

    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    expect(screen.getAllByText('English')).toHaveLength(2)
    expect(screen.getByText('Türkçe')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()

    fireEvent.click(screen.getByText('Türkçe'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Devam Et' })).toBeEnabled())
  })

  it('moves the selection with arrow keys and enables the continue button', async () => {
    render(<LanguageSelectionDialog />)
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(2)

    radios[0].focus()
    fireEvent.keyDown(radios[0], { key: 'ArrowDown' })

    expect(radios[1]).toBeChecked()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Devam Et' })).toBeEnabled())
  })

  it('saves the selected language and completes onboarding on continue', async () => {
    render(<LanguageSelectionDialog />)
    fireEvent.click(screen.getByText('Türkçe'))
    const continueButton = await screen.findByRole('button', { name: 'Devam Et' })
    fireEvent.click(continueButton)

    await waitFor(() => {
      expect(mockSetLanguage).toHaveBeenCalledWith('tr')
      expect(mockCompleteOnboarding).toHaveBeenCalled()
    })
  })

  it('disables continue while saving and ignores a second click', async () => {
    let resolveLanguage: (() => void) | undefined
    mockSetLanguage.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveLanguage = resolve
        })
    )
    render(<LanguageSelectionDialog />)
    fireEvent.click(screen.getByText('Türkçe'))
    const continueButton = await screen.findByRole('button', { name: 'Devam Et' })

    fireEvent.click(continueButton)
    fireEvent.click(continueButton)

    expect(mockSetLanguage).toHaveBeenCalledTimes(1)
    expect(continueButton).toBeDisabled()
    expect(continueButton).toHaveAttribute('aria-busy', 'true')

    resolveLanguage?.()
    await waitFor(() => expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1))
  })

  // The dialog is the app's only entry gate, so it has to be unmountable: a
  // user who has already onboarded must not see it flash on every cold start.
  it('renders nothing once onboarding is done', () => {
    languageState.isOnboardingDone = true
    const { container } = render(<LanguageSelectionDialog />)
    expect(container.innerHTML).toBe('')
  })
})
