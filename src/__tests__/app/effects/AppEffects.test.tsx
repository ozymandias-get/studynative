import AppEffects from '@app/effects/AppEffects'
import { useAppearance } from '@shared/stores/appearanceStore'

import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

const root = document.documentElement

describe('AppEffects legacy storage cleanup', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('removes leftover keys from removed features on mount', () => {
    window.localStorage.setItem('ocr-storage', JSON.stringify({ state: { config: {} } }))
    window.localStorage.setItem('useCustomPdfEngine', 'true')
    window.localStorage.setItem('unrelated-key', 'keep-me')

    render(<AppEffects />)

    expect(window.localStorage.getItem('ocr-storage')).toBeNull()
    expect(window.localStorage.getItem('useCustomPdfEngine')).toBeNull()
    expect(window.localStorage.getItem('unrelated-key')).toBe('keep-me')
  })

  it('cleans stale tutorial storage without touching user data', () => {
    window.localStorage.setItem('has_seen_tour_v1', 'true')
    window.localStorage.setItem(
      'tutorial-storage',
      JSON.stringify({ state: { completedTutorials: { general: true }, onboardingDone: true } })
    )
    window.localStorage.setItem('tutorial-completion', '{}')
    window.localStorage.setItem('tutorial-onboarding-done', 'true')
    window.localStorage.setItem('appLanguage', '"tr"')
    window.localStorage.setItem('appearance-storage', '{}')

    render(<AppEffects />)

    expect(window.localStorage.getItem('has_seen_tour_v1')).toBeNull()
    expect(window.localStorage.getItem('tutorial-storage')).toBeNull()
    expect(window.localStorage.getItem('tutorial-completion')).toBeNull()
    expect(window.localStorage.getItem('tutorial-onboarding-done')).toBeNull()
    expect(window.localStorage.getItem('appLanguage')).toBe('"tr"')
    expect(window.localStorage.getItem('appearance-storage')).toBe('{}')
  })
})

describe('AppEffects theme color variables', () => {
  beforeEach(() => {
    window.localStorage.clear()
    for (const property of [
      '--accent',
      '--accent-foreground',
      '--link',
      '--selection-color-strong',
      '--selection-color-ink',
      '--selection-color-source'
    ]) {
      root.style.removeProperty(property)
    }
    useAppearance.setState({
      selectionColor: '#EAB308',
      accentColor: '#7b84ff'
    })
  })

  it('applies accent variables independently from text selection variables', () => {
    useAppearance.setState({
      selectionColor: '#00ff00',
      accentColor: '#000080'
    })

    render(<AppEffects />)

    expect(root.style.getPropertyValue('--accent')).toBe('#000080')
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('#f4f4f5')
    expect(root.style.getPropertyValue('--link')).toBe(
      'color-mix(in oklch, var(--accent) 82%, white)'
    )
    expect(root.style.getPropertyValue('--selection-color-source')).toBe('#00ff00')
    expect(root.style.getPropertyValue('--selection-color-strong')).toBe('rgba(0, 255, 0, 0.7)')
    expect(root.style.getPropertyValue('--selection-color-ink')).toBe('rgba(24, 24, 27, 0.96)')
  })

  it('recomputes accent foreground for light colors and leaves selection unchanged', () => {
    useAppearance.setState({
      selectionColor: '#ff00ff',
      accentColor: '#000080'
    })
    render(<AppEffects />)

    act(() => {
      useAppearance.setState({ accentColor: '#ffff00' })
    })

    expect(root.style.getPropertyValue('--accent')).toBe('#ffff00')
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('#0c0c0e')
    expect(root.style.getPropertyValue('--selection-color-source')).toBe('#ff00ff')

    act(() => {
      useAppearance.setState({ selectionColor: '#123456' })
    })

    expect(root.style.getPropertyValue('--selection-color-source')).toBe('#123456')
    expect(root.style.getPropertyValue('--accent')).toBe('#ffff00')
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('#0c0c0e')
  })
})
