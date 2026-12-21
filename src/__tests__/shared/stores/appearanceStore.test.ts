/**
 * Tests for src/shared/stores/appearanceStore.ts
 *
 * Zustand store with persist middleware. Controls UI appearance:
 * panel layout, selection colour and focus mode.
 */
import { useAppearance } from '@shared/stores/appearanceStore'

import { beforeEach, describe, expect, it } from 'vitest'

const DEFAULT_ACCENT_COLOR = '#7b84ff'
const initialAccentColor = useAppearance.getState().accentColor

beforeEach(() => {
  window.localStorage.clear()
  useAppearance.persist.clearStorage()
  useAppearance.setState({
    selectionColor: '#EAB308',
    accentColor: DEFAULT_ACCENT_COLOR,
    isLayoutSwapped: false,
    focusMode: null
  })
})

/**
 * Starts from a settled adapter and a known fixture. Any earlier `setState`
 * leaves a debounced pending write that `getItem` prefers over disk, so
 * rehydrate once, then `clearStorage` (which also drops the pending entry)
 * before writing the payload the case wants to load.
 */
const rehydrateWith = async (state: Record<string, unknown>) => {
  await useAppearance.persist.rehydrate()
  window.localStorage.clear()
  useAppearance.persist.clearStorage()
  window.localStorage.setItem('appearance-storage', JSON.stringify({ state, version: 0 }))
  await useAppearance.persist.rehydrate()
}

describe('appearanceStore', () => {
  describe('removed background settings', () => {
    // The ambient glow was removed with its settings. `merge` used to spread the
    // whole persisted entry over the current state, which re-hydrated `bgMode`
    // and `bgSolidColor` as untyped properties nothing reads — keeping a removed
    // feature alive in memory on every install that had ever saved them.
    beforeEach(async () => {
      // The debounced adapter's `getItem` prefers a *pending* write over what is
      // on disk (see `storeUtils`), so any `setState` left a queued write that
      // would shadow the fixture written below. Rehydrating once flushes that
      // queue and starts each case from a known-settled storage.
      await useAppearance.persist.rehydrate()
      window.localStorage.clear()
      useAppearance.persist.clearStorage()
    })

    const persistEntry = (extra: Record<string, unknown>) =>
      window.localStorage.setItem(
        'appearance-storage',
        JSON.stringify({
          state: {
            selectionColor: '#ff0000',
            isLayoutSwapped: true,
            visibleTools: {},
            visibleModels: {},
            ...extra
          },
          version: 0
        })
      )

    it('does not re-hydrate the removed background settings', async () => {
      persistEntry({ bgMode: 'ambient', bgSolidColor: '#123456' })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state).not.toHaveProperty('bgMode')
      expect(state).not.toHaveProperty('bgSolidColor')
    })

    it('does not re-hydrate the removed theme preference', async () => {
      persistEntry({ theme: 'light', themeMode: 'light' })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state).not.toHaveProperty('theme')
      expect(state).not.toHaveProperty('themeMode')
      expect(state.accentColor).toBe(DEFAULT_ACCENT_COLOR)
    })

    it('still re-hydrates the settings that remain', async () => {
      persistEntry({ bgMode: 'solid', bgSolidColor: '#123456' })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state.selectionColor).toBe('#ff0000')
      expect(state.isLayoutSwapped).toBe(true)
    })

    it('ignores the removed dock opacity, scale and icon-limit values', async () => {
      persistEntry({
        bottomBarOpacity: 0.15,
        bottomBarScale: 1.3,
        bottomBarMaxIcons: 42
      })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state).not.toHaveProperty('bottomBarOpacity')
      expect(state).not.toHaveProperty('bottomBarScale')
      expect(state).not.toHaveProperty('bottomBarMaxIcons')
      // The rest of the profile is preserved.
      expect(state.selectionColor).toBe('#ff0000')
      expect(state.isLayoutSwapped).toBe(true)
    })

    it('does not re-hydrate the removed dock tool and model visibility maps', async () => {
      persistEntry({
        visibleTools: { 'tool-gemini-web': false },
        visibleModels: { poe: false }
      })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state).not.toHaveProperty('visibleTools')
      expect(state).not.toHaveProperty('visibleModels')
      expect(state.selectionColor).toBe('#ff0000')
      expect(state.isLayoutSwapped).toBe(true)
    })
  })

  describe('accent color', () => {
    it('defaults to the existing theme accent hex', () => {
      expect(initialAccentColor).toBe(DEFAULT_ACCENT_COLOR)
    })

    it('updates the accent color without touching the selection color', () => {
      useAppearance.getState().setAccentColor('#00aaff')

      const state = useAppearance.getState()
      expect(state.accentColor).toBe('#00aaff')
      expect(state.selectionColor).toBe('#EAB308')
    })

    it('rejects an invalid accent color at runtime', () => {
      useAppearance.getState().setAccentColor('#00aaff')
      useAppearance.getState().setAccentColor('not-a-hex-color')

      expect(useAppearance.getState().accentColor).toBe('#00aaff')
    })

    it('re-hydrates a persisted accentColor and keeps selectionColor separate', async () => {
      await rehydrateWith({
        selectionColor: '#00ff00',
        accentColor: '#123456',
        isLayoutSwapped: true
      })

      const state = useAppearance.getState()
      expect(state.accentColor).toBe('#123456')
      expect(state.selectionColor).toBe('#00ff00')
      expect(state.isLayoutSwapped).toBe(true)
    })

    it('rejects an invalid persisted accentColor and keeps the current value', async () => {
      await rehydrateWith({ accentColor: 'not-a-hex-color' })

      expect(useAppearance.getState().accentColor).toBe(DEFAULT_ACCENT_COLOR)
    })

    it('rejects an invalid persisted selectionColor and keeps the current value', async () => {
      await rehydrateWith({ selectionColor: 'blue' })

      expect(useAppearance.getState().selectionColor).toBe('#EAB308')
    })

    it('keeps accepting persisted 4- and 8-digit hex colors', async () => {
      await rehydrateWith({ selectionColor: '#abcd', accentColor: '#12345678' })

      const state = useAppearance.getState()
      expect(state.selectionColor).toBe('#abcd')
      expect(state.accentColor).toBe('#12345678')
    })
  })

  describe('layout swap', () => {
    it('sets the layout swap', () => {
      useAppearance.getState().setIsLayoutSwapped(true)
      expect(useAppearance.getState().isLayoutSwapped).toBe(true)

      useAppearance.getState().setIsLayoutSwapped(false)
      expect(useAppearance.getState().isLayoutSwapped).toBe(false)
    })
  })

  describe('focus mode', () => {
    it('stays transient across hydration', async () => {
      await rehydrateWith({ focusMode: 'pdf' })

      expect(useAppearance.getState().focusMode).toBeNull()
    })

    it('sets, clears and toggles focus mode', () => {
      useAppearance.getState().setFocusMode('pdf')
      expect(useAppearance.getState().focusMode).toBe('pdf')

      useAppearance.getState().setFocusMode('ai')
      expect(useAppearance.getState().focusMode).toBe('ai')

      useAppearance.getState().setFocusMode(null)
      expect(useAppearance.getState().focusMode).toBeNull()

      useAppearance.getState().toggleFocusMode('pdf')
      expect(useAppearance.getState().focusMode).toBe('pdf')

      useAppearance.getState().toggleFocusMode('pdf')
      expect(useAppearance.getState().focusMode).toBeNull()
    })
  })
})
