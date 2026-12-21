import AppEffects from '@app/effects/AppEffects'
import { useAppearance } from '@shared/stores/appearanceStore'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

const root = document.documentElement

function renderEffects() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AppEffects />
    </QueryClientProvider>
  )
}

describe('AppEffects legacy storage cleanup', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('removes leftover keys from removed features on mount', () => {
    window.localStorage.setItem('ocr-storage', JSON.stringify({ state: { config: {} } }))
    window.localStorage.setItem('useCustomPdfEngine', 'true')
    window.localStorage.setItem('unrelated-key', 'keep-me')

    renderEffects()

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
    window.localStorage.setItem('appLanguage', '"tr"')
    window.localStorage.setItem('appearance-storage', '{}')

    renderEffects()

    expect(window.localStorage.getItem('has_seen_tour_v1')).toBeNull()
    expect(window.localStorage.getItem('tutorial-storage')).toBeNull()
    expect(window.localStorage.getItem('appLanguage')).toBe('"tr"')
    expect(window.localStorage.getItem('appearance-storage')).toBe('{}')
  })

  it('runs the legacy cleanup only once per profile', () => {
    window.localStorage.setItem('ocr-storage', 'old')
    const { unmount } = renderEffects()
    expect(window.localStorage.getItem('ocr-storage')).toBeNull()
    unmount()

    window.localStorage.setItem('ocr-storage', 'recreated-later')
    renderEffects()

    expect(window.localStorage.getItem('ocr-storage')).toBe('recreated-later')
  })
})

describe('AppEffects theme color variables', () => {
  beforeEach(() => {
    window.localStorage.clear()
    for (const property of [
      '--accent',
      '--accent-foreground',
      '--selection-color-strong',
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

    renderEffects()

    expect(root.style.getPropertyValue('--accent')).toBe('#000080')
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('#f4f4f5')
    expect(root.style.getPropertyValue('--selection-color-source')).toBe('#00ff00')
    expect(root.style.getPropertyValue('--selection-color-strong')).toBe('rgba(0, 255, 0, 0.7)')
    expect(root.style.getPropertyValue('--link')).toBe('')
    expect(root.style.getPropertyValue('--selection-color-ink')).toBe('')
  })

  it('recomputes accent foreground for light colors and leaves selection unchanged', () => {
    useAppearance.setState({
      selectionColor: '#ff00ff',
      accentColor: '#000080'
    })
    renderEffects()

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
